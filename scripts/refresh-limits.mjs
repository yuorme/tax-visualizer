import { execFile, spawn } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

export const claudeWindowKeys = ["five_hour", "seven_day"];
export const claudeLimitsPath = join(process.env.TAX_LIMITS_HOME ?? homedir(), ".claude/rate-limits.json");
const probeDir = join(dirname(claudeLimitsPath), "rate-limits-probes");
const cooldownMs = 5 * 60_000;

export function canProbeClaude() {
  if (process.env.CI && process.env.CI !== "false") return false;
  const testing = process.env.NODE_TEST_CONTEXT || process.env.npm_lifecycle_event === "test";
  return !testing || Boolean(process.env.TAX_LIMITS_CLAUDE);
}

async function parseWindows(output) {
  const windows = {};
  let sawEvent = false;
  for await (const line of createInterface({ input: output, crlfDelay: Infinity })) {
    if (!line.trim()) continue;
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      return { reason: "Claude probe returned malformed JSON" };
    }
    if (event?.type === "result" && event.is_error) return { reason: "Claude probe failed" };
    if (event?.type !== "rate_limit_event") continue;
    sawEvent = true;
    const source_at = Math.floor(Date.now() / 1000);
    for (const key of claudeWindowKeys) {
      const { utilization, resetsAt } = event.rate_limit_info?.unifiedWindows?.[key] ?? {};
      if (
        Number.isFinite(utilization) &&
        utilization >= 0 &&
        utilization <= 1 &&
        Number.isSafeInteger(resetsAt) &&
        resetsAt > source_at &&
        Number.isFinite(new Date(resetsAt * 1000).getTime())
      ) {
        windows[key] = { used_percentage: utilization * 100, resets_at: resetsAt, source_at };
      }
    }
  }
  if (Object.keys(windows).length) return { windows };
  return {
    reason: sawEvent
      ? "Claude probe returned no valid rate-limit windows"
      : "Claude probe returned no rate_limit_event",
  };
}

function writeJsonAtomically(path, data) {
  const temp = mkdtempSync(join(dirname(path), ".rate-limits-"));
  try {
    const staged = join(temp, "reading.json");
    writeFileSync(staged, `${JSON.stringify(data)}\n`, { mode: 0o600 });
    renameSync(staged, path);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

function mergeWindows(windows) {
  mkdirSync(dirname(claudeLimitsPath), { recursive: true, mode: 0o700 });
  let previous;
  try {
    previous = JSON.parse(readFileSync(claudeLimitsPath, "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT" && !(error instanceof SyntaxError)) throw error;
  }
  const updated = Math.floor(Date.now() / 1000);
  const sourceAt = Math.max(...Object.values(windows).map(window => window.source_at));
  const merged = { ...previous, updated, source_at: sourceAt };
  for (const key of claudeWindowKeys) {
    const incoming = windows[key];
    const oldSource = previous?.[key]?.source_at;
    if (incoming && !(Number.isFinite(oldSource) && oldSource > incoming.source_at)) merged[key] = incoming;
    const source = merged[key]?.source_at;
    if (Number.isFinite(source) && source <= updated) merged.source_at = Math.max(merged.source_at, source);
  }
  writeJsonAtomically(claudeLimitsPath, merged);
}

export async function refreshClaudeLimits() {
  if (!canProbeClaude()) return null;
  const env = { ...process.env };
  delete env.CLAUDECODE; // The usage guard can launch this from a Claude Code session.
  const { promise: exit, resolve } = Promise.withResolvers();
  const probe = execFile(
    env.TAX_LIMITS_CLAUDE || "claude",
    [
      "-p",
      "--model",
      "haiku",
      "--output-format",
      "stream-json",
      "--verbose",
      "--tools",
      "",
      "--strict-mcp-config",
      "--setting-sources",
      "",
      "--settings",
      '{"disableAllHooks":true}',
      "--no-session-persistence",
      "--",
      "hi",
    ],
    {
      cwd: tmpdir(),
      env,
      timeout: 60_000,
      killSignal: "SIGKILL",
    },
    error => resolve(error),
  );
  probe.stdin.end();
  const parsed = parseWindows(probe.stdout).catch(() => ({ reason: "Claude probe failed" }));
  const error = await exit;
  if (error?.code === "ENOENT") return "claude is not on PATH or the configured executable is missing";
  if (error?.killed && error.signal === "SIGKILL") return "Claude probe timed out";
  if (error) return "Claude probe failed";

  const { windows, reason } = await parsed;
  if (reason) return reason;
  try {
    mergeWindows(windows);
  } catch {
    return "Claude probe could not update rate-limits.json";
  }
  return claudeWindowKeys.every(key => windows[key]) ? null : "Claude probe returned only one valid rate-limit window";
}

export function startClaudeRefresh() {
  if (!canProbeClaude()) return null;
  // Each interval has one exclusive claim. Check the previous interval for the
  // rolling cooldown when two requests fall on different sides of a boundary.
  const interval = Math.floor(Date.now() / cooldownMs);
  try {
    mkdirSync(probeDir, { recursive: true, mode: 0o700 });
    for (const slot of [interval, interval - 1]) {
      const path = join(probeDir, `${slot}.json`);
      const stat = statSync(path, { throwIfNoEntry: false });
      if (stat && Date.now() - stat.mtimeMs < cooldownMs) {
        const { reason } = JSON.parse(readFileSync(path, "utf8") || "{}");
        return reason ?? "Claude probe already requested in the past five minutes";
      }
    }
    const claim = join(probeDir, `${interval}.json`);
    writeFileSync(claim, "{}", { flag: "wx", mode: 0o600 });
    if (Math.floor(Date.now() / cooldownMs) !== interval) {
      // A request in the new interval could already have checked this claim.
      rmSync(claim);
      return startClaudeRefresh();
    }
    for (const name of readdirSync(probeDir)) {
      if (/^\d+\.json$/.test(name) && Number.parseInt(name, 10) < interval - 1) {
        rmSync(join(probeDir, name), { force: true });
      }
    }
    const worker = spawn(process.execPath, [fileURLToPath(import.meta.url), String(interval)], {
      detached: true,
      stdio: "ignore",
    });
    worker.on("error", () => {});
    worker.unref();
    return "Claude probe started in the background";
  } catch (error) {
    if (error.code === "EEXIST") return "Claude probe already requested in the past five minutes";
    return "Claude probe could not reserve a refresh";
  }
}

if (import.meta.main && /^\d+$/.test(process.argv[2])) {
  const reason = await refreshClaudeLimits();
  if (reason) writeJsonAtomically(join(probeDir, `${process.argv[2]}.json`), { reason });
}
