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
export const minuteMs = 60_000;
export const maxClaudeAgeMs = 10 * minuteMs;
const agentsPath = join(dirname(claudeLimitsPath), "rate-limits-agents.json");
const probeDir = join(dirname(claudeLimitsPath), "rate-limits-probes");
const cooldownMs = 2 * minuteMs;
const agentsLifetimeMs = 60 * minuteMs;

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

export function recordClaudeAgents(args) {
  const flag = args.lastIndexOf("--claude-agents");
  const value = flag < 0 ? process.env.CLAUDE_AGENTS_ACTIVE : (args[flag + 1] ?? "");
  if (value === undefined) return;
  const count = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(count)) {
    throw new Error("Expected a nonnegative integer for --claude-agents or CLAUDE_AGENTS_ACTIVE.");
  }
  mkdirSync(dirname(agentsPath), { recursive: true, mode: 0o700 });
  writeJsonAtomically(agentsPath, { count, updated_at: Date.now() });
}

export function activeClaudeAgents(now) {
  const record = readJson(agentsPath);
  const age = now - record?.updated_at;
  if (
    Number.isFinite(record?.updated_at) &&
    age >= 0 &&
    age < agentsLifetimeMs &&
    Number.isSafeInteger(record.count) &&
    record.count >= 0
  ) {
    return record.count;
  }
  return 0;
}

export function claudeProbeInterval(activeAgents, fiveHourUsed) {
  if (!activeAgents) return maxClaudeAgeMs;
  if (fiveHourUsed == null || fiveHourUsed >= 80) return cooldownMs;
  return (fiveHourUsed >= 50 ? 3 : 5) * minuteMs;
}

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

export async function refreshClaudeLimits(signal) {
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
      signal,
    },
    error => resolve(error),
  );
  probe.stdin.end();
  const parsed = parseWindows(probe.stdout).catch(() => ({ reason: "Claude probe failed" }));
  const error = await exit;
  if (signal?.aborted) return null;
  if (error?.code === "ENOENT") return "claude is not on PATH or the configured executable is missing";
  if (error?.killed && error.signal === "SIGKILL") return "Claude probe timed out";
  if (error) return "Claude probe failed";

  const { windows, reason } = await parsed;
  if (signal?.aborted) return null;
  if (reason) return reason;
  try {
    mergeWindows(windows);
  } catch {
    return "Claude probe could not update rate-limits.json";
  }
  return claudeWindowKeys.every(key => windows[key]) ? null : "Claude probe returned only one valid rate-limit window";
}

export function reserveClaudeRefresh(intervalMs) {
  if (!canProbeClaude()) return {};
  // Each interval has one exclusive claim. Check the previous interval for the
  // rolling cooldown, and look further back when the adaptive interval is longer.
  const now = Date.now();
  const slot = Math.floor(now / cooldownMs);
  const oldest = Math.floor((now - intervalMs) / cooldownMs);
  const recent = `Claude probe already requested in the past ${intervalMs / minuteMs} minutes`;
  try {
    mkdirSync(probeDir, { recursive: true, mode: 0o700 });
    for (let attempt = slot; attempt >= oldest; attempt--) {
      const path = join(probeDir, `${attempt}.json`);
      const stat = statSync(path, { throwIfNoEntry: false });
      if (!stat) continue;
      const record = readJson(path);
      if (now - (record?.started_at ?? stat.mtimeMs) < intervalMs) return { reason: record?.reason ?? recent };
    }
    const claim = join(probeDir, `${slot}.json`);
    const started_at = Date.now();
    writeFileSync(claim, JSON.stringify({ started_at }), { flag: "wx", mode: 0o600 });
    if (Math.floor(Date.now() / cooldownMs) !== slot) {
      // A request in the new interval could already have checked this claim.
      rmSync(claim);
      return reserveClaudeRefresh(intervalMs);
    }
    const keepFrom = Math.floor((started_at - maxClaudeAgeMs) / cooldownMs);
    for (const name of readdirSync(probeDir)) {
      if (/^\d+\.json$/.test(name) && Number.parseInt(name, 10) < keepFrom) {
        rmSync(join(probeDir, name), { force: true });
      }
    }
    return { claim, started_at, slot };
  } catch (error) {
    return { reason: error.code === "EEXIST" ? recent : "Claude probe could not reserve a refresh" };
  }
}

export function startClaudeRefresh(intervalMs) {
  const { claim, reason, slot } = reserveClaudeRefresh(intervalMs);
  if (!claim) return reason;
  const worker = spawn(process.execPath, [fileURLToPath(import.meta.url), String(slot)], {
    detached: true,
    stdio: "ignore",
  });
  worker.on("error", () => {});
  worker.unref();
  return "Claude probe started in the background";
}

export async function refreshReservedClaudeLimits({ claim, started_at }, signal) {
  const reason = await refreshClaudeLimits(signal);
  if (reason) {
    try {
      writeJsonAtomically(claim, { started_at, reason });
    } catch {
      // A failed status write does not change the outcome of the probe.
    }
  }
  return reason;
}

if (import.meta.main && /^\d+$/.test(process.argv[2])) {
  const claim = join(probeDir, `${process.argv[2]}.json`);
  const record = readJson(claim);
  if (record) await refreshReservedClaudeLimits({ claim, started_at: record.started_at });
}
