import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  appendFileSync,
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
import { setTimeout as sleep } from "node:timers/promises";

export const claudeWindowKeys = ["five_hour", "seven_day"];
export const claudeLimitsPath = join(process.env.TAX_LIMITS_HOME ?? homedir(), ".claude/rate-limits.json");
export const minuteMs = 60_000;
export const maxClaudeAgeMs = 15 * minuteMs;
const idleClaudeProbeIntervalMs = 10 * minuteMs;
const agentsPath = join(dirname(claudeLimitsPath), "rate-limits-agents.json");
const probeDir = join(dirname(claudeLimitsPath), "rate-limits-probes");
const probeLogPath = join(probeDir, "log.jsonl");
const maxProbeLogBytes = 16 * 1024;
const readingsDir = join(dirname(claudeLimitsPath), "rate-limits-readings");
const readingName = /^(\d+)-[\da-f-]+\.json$/;
const cooldownMs = 2 * minuteMs;
const agentsLifetimeMs = 60 * minuteMs;
const probeTimeoutMs = 60_000;
const probeCleanupMs = 200;
const hookTimeoutCooldownMs = 5_000;
const hookTimeoutReason = "Claude probe timed out in the hook";
const probeCancelledReason = "Claude probe was cancelled";

export function readJson(path) {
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
  if (!activeAgents) return idleClaudeProbeIntervalMs;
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
  let overage = null;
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
    const info = event.rate_limit_info ?? {};
    // Extra usage (purchased credits): the event reports its state but no balance.
    if (typeof info.overageStatus === "string" || typeof info.isUsingOverage === "boolean") {
      overage = {
        status: typeof info.overageStatus === "string" ? info.overageStatus : null,
        using: typeof info.isUsingOverage === "boolean" ? info.isUsingOverage : null,
        disabled_reason: typeof info.overageDisabledReason === "string" ? info.overageDisabledReason : null,
        source_at,
      };
    }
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
  if (Object.keys(windows).length) return { windows, overage };
  return {
    reason: sawEvent
      ? "Claude probe returned no valid rate-limit windows"
      : "Claude probe returned no rate_limit_event",
  };
}

export function writeJsonAtomically(path, data, exclusive = false) {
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

function storeWindows(windows, overage) {
  mkdirSync(readingsDir, { recursive: true, mode: 0o700 });
  const now = Date.now();
  const source_at = Math.max(...Object.values(windows).map(window => window.source_at));
  const path = join(readingsDir, `${now}-${randomUUID()}.json`);
  // Each probe commits its own observation. Readers can merge without a shared writer lock.
  writeJsonAtomically(path, { ...windows, ...(overage ? { overage } : {}), updated: now / 1000, source_at });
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
  const timeout = AbortSignal.timeout(probeTimeoutMs);
  const stop = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const env = { ...process.env };
  delete env.CLAUDECODE; // The usage guard can launch this from a Claude Code session.
  const probe = spawn(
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
    { cwd: tmpdir(), env, detached: true, stdio: ["ignore", "pipe", "pipe"] },
  );
  const { promise: exit, resolve } = Promise.withResolvers();
  let spawnError;
  probe.once("error", error => {
    spawnError = error.code;
  });
  probe.once("close", (code, terminatingSignal) => resolve(terminatingSignal ?? code ?? spawnError ?? null));
  probe.stderr.resume();
  let cleanup;
  const abort = () => {
    if (probe.pid) {
      try {
        // A child can keep the group alive after the probe process exits.
        process.kill(-probe.pid, "SIGKILL");
      } catch (error) {
        if (error.code !== "ESRCH") probe.kill("SIGKILL");
      }
    }
    probe.stdout.destroy();
    probe.stderr.destroy();
    probe.unref();
    // Allow the OS to report the real exit status without holding up the hook.
    cleanup = setTimeout(() => resolve(probe.signalCode ?? probe.exitCode), probeCleanupMs);
  };
  stop.addEventListener("abort", abort, { once: true });
  if (stop.aborted) abort();
  const parsed = parseWindows(probe.stdout)
    .catch(() => ({ reason: "Claude probe failed" }))
    .finally(() => probe.stdout.resume());
  const exitStatus = await exit;
  const result = exitStatus === 0 && !stop.aborted ? await parsed : null;
  stop.removeEventListener("abort", abort);
  clearTimeout(cleanup);
  if (signal?.aborted) {
    const reason = signal.reason?.name === "TimeoutError" ? hookTimeoutReason : probeCancelledReason;
    return { reason, exit: exitStatus };
  }
  if (timeout.aborted) return { reason: "Claude probe timed out", exit: exitStatus };
  if (spawnError === "ENOENT") {
    return { reason: "claude is not on PATH or the configured executable is missing", exit: exitStatus };
  }
  if (!result) return { reason: "Claude probe failed", exit: exitStatus };

  const { windows, overage, reason } = result;
  if (reason) return { reason, exit: exitStatus };
  try {
    storeWindows(windows, overage);
  } catch {
    return { reason: "Claude probe could not save its rate-limit reading", exit: exitStatus };
  }
  return {
    reason: claudeWindowKeys.every(key => windows[key])
      ? null
      : "Claude probe returned only one valid rate-limit window",
    exit: exitStatus,
  };
}

function probeLogArchives() {
  const slots = readdirSync(probeDir)
    .flatMap(name => {
      const match = /^log\.(\d+)\.jsonl$/.exec(name);
      return match ? [Number(match[1])] : [];
    })
    .sort((a, b) => b - a);
  return slots.map(slot => join(probeDir, `log.${slot}.jsonl`));
}

function appendProbeOutcome(slot, outcome) {
  try {
    if (statSync(probeLogPath, { throwIfNoEntry: false })?.size >= maxProbeLogBytes) {
      try {
        // A unique archive name keeps concurrent rotations from overwriting one another.
        renameSync(probeLogPath, join(probeDir, `log.${slot}.jsonl`));
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
      for (const old of probeLogArchives().slice(2)) rmSync(old, { force: true });
    }
    appendFileSync(probeLogPath, `${JSON.stringify({ at: new Date().toISOString(), slot, ...outcome })}\n`, {
      mode: 0o600,
    });
  } catch {
    // A failed diagnostic write does not change the outcome of the probe.
  }
}

export function readClaudeProbeLog() {
  const recent = [];
  try {
    for (const path of [probeLogPath, ...probeLogArchives()]) {
      try {
        const lines = readFileSync(path, "utf8").trim().split("\n").filter(Boolean);
        recent.unshift(...lines.slice(-(3 - recent.length)));
      } catch {
        // A log can rotate between listing and reading.
      }
      if (recent.length === 3) break;
    }
  } catch {
    // The probe directory may not exist yet.
  }
  return recent;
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
      const elapsed = started_at - lastStart;
      const cooldown = last?.reason === hookTimeoutReason ? hookTimeoutCooldownMs : intervalMs;
      if (!force && last?.reason !== probeCancelledReason && elapsed < cooldown) {
        if (last?.pending && elapsed < probeTimeoutMs + probeCleanupMs) {
          return { pendingClaim: lastPath, reason: recent };
        }
        return { reason: last?.reason ?? recent };
      }

      // All callers that see the same latest attempt contend for the same next
      // filename, even if their wall clocks disagree about the current time.
      const slot = latest + 1;
      const claim = join(probeDir, `${slot}.json`);
      try {
        writeJsonAtomically(claim, { started_at, pending: true }, true);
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
      return { claim, started_at, slot };
    }
    return { reason: recent };
  } catch (error) {
    return { error: `Claude probe could not reserve a refresh (${error.code ?? "filesystem error"})` };
  }
}

export async function waitForClaudeRefresh(claim, signal) {
  try {
    while (!signal.aborted) {
      const attempt = readJson(claim);
      // A completed claim is published after its reading is saved.
      if (attempt && !attempt.pending) return attempt.reason;
      await sleep(50, undefined, { signal });
    }
  } catch (error) {
    if (error.name !== "AbortError") throw error;
  }
  return "Claude probe did not finish before the hook deadline";
}

export async function refreshReservedClaudeLimits({ claim, started_at, slot }, signal) {
  const outcome = await refreshClaudeLimits(signal);
  try {
    writeJsonAtomically(claim, { started_at, reason: outcome.reason });
  } catch {
    // A failed status write does not change the outcome of the probe.
  }
  appendProbeOutcome(slot, outcome);
  return outcome.reason;
}
