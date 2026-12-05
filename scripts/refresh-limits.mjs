import { execFile, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  linkSync,
  lstatSync,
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
const readingsDir = join(dirname(claudeLimitsPath), "rate-limits-readings");
const readingName = /^(\d+)-[\da-f-]+\.json$/;
const cooldownMs = 2 * minuteMs;
const agentsLifetimeMs = 60 * minuteMs;

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

export function readClaudeProbeReadings() {
  try {
    return readdirSync(readingsDir)
      .filter(name => readingName.test(name))
      .flatMap(name => {
        const path = join(readingsDir, name);
        try {
          return [JSON.parse(readFileSync(path, "utf8"))];
        } catch (error) {
          // Cleanup can remove an observation after the directory was listed.
          if (error.code === "ENOENT" && !lstatSync(path, { throwIfNoEntry: false })) return [];
          return [null];
        }
      });
  } catch (error) {
    return error.code === "ENOENT" ? [] : [null];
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
    const source_at = Date.now() / 1000;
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

function writeJsonAtomically(path, data, exclusive = false) {
  const temp = mkdtempSync(join(dirname(path), ".rate-limits-"));
  try {
    const staged = join(temp, "reading.json");
    writeFileSync(staged, `${JSON.stringify(data)}\n`, { mode: 0o600 });
    if (exclusive) linkSync(staged, path);
    else renameSync(staged, path);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

function storeWindows(windows) {
  mkdirSync(readingsDir, { recursive: true, mode: 0o700 });
  const now = Date.now();
  const source_at = Math.max(...Object.values(windows).map(window => window.source_at));
  const path = join(readingsDir, `${now}-${randomUUID()}.json`);
  // Each probe commits its own observation. Readers can merge without a shared writer lock.
  writeJsonAtomically(path, { ...windows, updated: now / 1000, source_at });
  const oldest = now - maxClaudeAgeMs;
  for (const name of readdirSync(readingsDir)) {
    const stamp = readingName.exec(name)?.[1];
    if (!stamp || Number(stamp) >= oldest) continue;
    const readingPath = join(readingsDir, name);
    const reading = readJson(readingPath);
    // A later refresh can retry an unreadable observation.
    if (reading === null) continue;
    // A clock step between observation and save can make the filename older than the reading.
    const timestamps = [reading.updated, reading.source_at, ...claudeWindowKeys.map(key => reading[key]?.source_at)];
    if (timestamps.some(timestamp => Number.isFinite(timestamp) && Math.round(timestamp * 1000) >= oldest)) continue;
    rmSync(readingPath, { force: true });
  }
}

async function refreshClaudeLimits(signal) {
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
    storeWindows(windows);
  } catch {
    return "Claude probe could not save its rate-limit reading";
  }
  return claudeWindowKeys.every(key => windows[key]) ? null : "Claude probe returned only one valid rate-limit window";
}

function savedClaims() {
  return readdirSync(probeDir)
    .filter(name => /^\d+\.json$/.test(name))
    .map(name => Number.parseInt(name, 10));
}

export function reserveClaudeRefresh(intervalMs, force = false) {
  if (!canProbeClaude()) return {};
  const recent = `Claude probe already requested in the past ${intervalMs / minuteMs} minutes`;
  try {
    mkdirSync(probeDir, { recursive: true, mode: 0o700 });
    for (let retry = 0; retry < 3; retry++) {
      const claims = savedClaims();
      const latest = Math.max(0, ...claims);
      const lastPath = join(probeDir, `${latest}.json`);
      const last = readJson(lastPath);
      const started_at = Date.now();
      const lastStart = last?.started_at ?? statSync(lastPath, { throwIfNoEntry: false })?.mtimeMs;
      if (!force && started_at - lastStart < intervalMs) return { reason: last?.reason ?? recent };

      // All callers that see the same latest attempt contend for the same next
      // filename, even if their wall clocks disagree about the current time.
      const slot = latest + 1;
      const claim = join(probeDir, `${slot}.json`);
      const reason = last?.reason;
      try {
        writeJsonAtomically(claim, { started_at, reason }, true);
      } catch (error) {
        if (error.code !== "EEXIST") throw error;
        continue;
      }
      // A suspended caller can race with cleanup of its obsolete claim.
      if (Math.max(...savedClaims()) > slot) {
        rmSync(claim, { force: true });
        continue;
      }
      for (const old of claims) {
        if (old < latest) rmSync(join(probeDir, `${old}.json`), { force: true });
      }
      return { claim, started_at, slot, reason };
    }
    return { reason: recent };
  } catch (error) {
    return { error: `Claude probe could not reserve a refresh (${error.code ?? "filesystem error"})` };
  }
}

export function startClaudeRefresh(intervalMs) {
  const { claim, reason, error, slot } = reserveClaudeRefresh(intervalMs);
  if (!claim) return error ?? reason;
  const worker = spawn(process.execPath, [fileURLToPath(import.meta.url), String(slot)], {
    detached: true,
    stdio: "ignore",
  });
  worker.on("error", () => {});
  worker.unref();
  return ["Claude probe started in the background", reason].filter(Boolean).join(". ");
}

export async function refreshReservedClaudeLimits({ claim, started_at }, signal) {
  const reason = await refreshClaudeLimits(signal);
  if (!signal?.aborted) {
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
