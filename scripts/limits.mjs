import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { setTimeout as sleep } from "node:timers/promises";
import {
  activeClaudeAgents,
  canProbeClaude,
  claudeLimitsPath,
  claudeProbeInterval,
  claudeWindowKeys,
  maxClaudeAgeMs,
  minuteMs,
  readClaudeProbeLog,
  readClaudeProbeReadings,
  readJson,
  recordClaudeAgents,
  refreshReservedClaudeLimits,
  reserveClaudeRefresh,
  writeJsonAtomically,
} from "./refresh-limits.mjs";

const home = process.env.TAX_LIMITS_HOME ?? homedir();
const historyPath = join(dirname(claudeLimitsPath), "rate-limits-history.json");
const historyLockPath = `${historyPath}.lock`;
const historyObsDir = join(dirname(claudeLimitsPath), "rate-limits-history-obs");
const lockSleepView = new Int32Array(new SharedArrayBuffer(4));
const claudeObservedAt = new WeakMap();
const claudeValidUntil = new WeakMap();
const codexObservedAt = new WeakMap();
const agyTimeoutMs = 10_000;
const minBurnSpanSec = 60;
const resetJumpToleranceSec = 300;
const usageDropTolerance = 0.05;
const maxHistorySamples = 100;
const burnTargetSpanSec = { five_hour: 2 * 3600, seven_day: 24 * 3600, weekly: 24 * 3600 };
const maxHistoryAgeSec = { five_hour: 12 * 3600, seven_day: 8 * 86400, weekly: 8 * 86400 };

function windowUsage(percentage, reset) {
  if (!Number.isFinite(percentage) || !Number.isFinite(reset) || Number.isNaN(new Date(reset * 1000).getTime())) {
    return null;
  }
  return { used_percentage: percentage, resets_at: reset };
}

function timestampAge(timestamp, now) {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return null;
  return now - Math.round(timestamp * 1000);
}

function assessClaudeReading(data, now) {
  const updatedAge = timestampAge(data?.updated, now);
  // The status line can rewrite an old reading without a new API response.
  const sourceAge = timestampAge(data?.source_at, now);
  let fileReason;
  if (data === null) fileReason = "rate-limits.json is missing or unreadable";
  else if (updatedAge === null) fileReason = "updated timestamp is missing or invalid";
  else if (updatedAge > maxClaudeAgeMs) fileReason = "status file is stale";
  else if (sourceAge === null) fileReason = "source_at timestamp is missing or invalid";
  else if (sourceAge > maxClaudeAgeMs) fileReason = "source reading is stale";

  const windows = {};
  for (const key of claudeWindowKeys) {
    const window = data?.[key];
    const age = timestampAge(window?.source_at, now);
    const usage = windowUsage(window?.used_percentage, window?.resets_at);
    const future = window != null && (updatedAge < 0 || sourceAge < 0 || age < 0);
    let reason = future ? "reading is from the future after a backward clock step" : fileReason;
    if (!reason) {
      if (window == null) reason = `${key} window is missing`;
      else if (age === null) reason = `${key} source_at is missing or invalid`;
      else if (age > maxClaudeAgeMs) reason = `${key} reading is stale`;
      else if (!usage) reason = `${key} window is invalid`;
    }
    // A future timestamp takes precedence over every other reading of this window.
    let rank = age;
    if (future) rank = -Infinity;
    else if (reason) rank = Infinity;
    // A reset invalidates an older observation of the same window as well.
    if (!reason && usage.resets_at * 1000 <= now) reason = `${key} reading is stale after reset`;
    const readingAge = Math.max(updatedAge, sourceAge, age);
    windows[key] = {
      rank,
      age,
      sourceAt: window?.source_at ?? null,
      updatedAge: updatedAge < 0 ? null : updatedAge,
      readingAge,
      validUntil: !reason && usage ? Math.min(usage.resets_at * 1000, now - readingAge + maxClaudeAgeMs) : null,
      usage,
      reason,
    };
  }
  return windows;
}

function readClaudeLimits() {
  const status = readJson(claudeLimitsPath);
  const readings = readClaudeProbeReadings();
  const unreadable = readings.includes(null);
  const probeEnabled = canProbeClaude();
  const now = Date.now();
  const windows = assessClaudeReading(status, now);
  for (const reading of readings) {
    if (reading === null) continue;
    const candidates = assessClaudeReading(reading, now);
    for (const key of claudeWindowKeys) {
      if (!reading[key]) continue;
      const current = windows[key];
      const candidate = candidates[key];
      if (
        candidate.rank < current.rank ||
        (current.rank === Infinity && candidate.age !== null && (current.age === null || candidate.age < current.age))
      ) {
        windows[key] = candidate;
      }
    }
  }
  const updatedAge = Math.min(...claudeWindowKeys.map(key => windows[key].updatedAge ?? Infinity));
  const claude = {
    five_hour: null,
    seven_day: null,
    updated_age_minutes: Number.isFinite(updatedAge) ? Math.floor(updatedAge / minuteMs) : null,
    unknown_reasons: {},
  };
  const observed = {};
  const validUntil = {};
  for (const key of claudeWindowKeys) {
    const window = windows[key];
    if (unreadable) claude.unknown_reasons[key] = "a Claude probe observation is unreadable";
    else if (probeEnabled && window.rank === Infinity) {
      claude.unknown_reasons[key] =
        `no Claude probe reading for ${key} in the last ${maxClaudeAgeMs / minuteMs} minutes`;
    } else if (window.reason) claude.unknown_reasons[key] = window.reason;
    else {
      claude[key] = window.usage;
      observed[key] = window.sourceAt;
      validUntil[key] = window.validUntil;
    }
  }
  claudeObservedAt.set(claude, observed);
  claudeValidUntil.set(claude, validUntil);
  return { claude, windows, now };
}

export function claudeLimits() {
  return readClaudeLimits().claude;
}

export function claudeRefreshState() {
  const { claude, windows, now } = readClaudeLimits();
  const count = activeClaudeAgents(now);
  const intervalMs = claudeProbeInterval(count, claude.five_hour?.used_percentage);
  const overdue = [];
  const dueInMs = Math.min(
    ...claudeWindowKeys.map(key => {
      if (!claude[key]) return 0;
      const remainingMs = intervalMs - windows[key].readingAge;
      // Idle readings remain usable up to the age limit even when a refresh is due.
      if (count && remainingMs <= 0) overdue.push(key);
      return Math.max(0, Math.min(remainingMs, claude[key].resets_at * 1000 - now));
    }),
  );
  return { claude, intervalMs, dueInMs, overdue };
}

export function claudeRefreshResult({ claude, overdue }, reason) {
  for (const key of overdue) {
    claude[key] = null;
    claude.unknown_reasons[key] = `${key} reading is overdue`;
  }
  if (reason) {
    const unknown = Object.keys(claude.unknown_reasons);
    if (!unknown.length) claude.refresh_error = reason;
    for (const key of unknown) claude.unknown_reasons[key] += `. ${reason}`;
  }
  return claude;
}

async function codexWeekly() {
  const cwd = join(home, ".codex/sessions");
  let newest;
  let newestTime = -Infinity;
  let weekly = null;
  let observedAt = null;
  try {
    for (const file of fs.globSync("**/rollout-*.jsonl", { cwd })) {
      const path = join(cwd, file);
      const stat = fs.statSync(path, { throwIfNoEntry: false });
      if (stat?.isFile() && stat.mtimeMs > newestTime) {
        newest = path;
        newestTime = stat.mtimeMs;
      }
    }
    if (!newest) return null;
    const lines = createInterface({ input: fs.createReadStream(newest), crlfDelay: Infinity });
    for await (const line of lines) {
      if (!line.includes('"rate_limits"')) continue;
      let parsed;
      try {
        parsed = JSON.parse(line);
      } catch {
        continue; // The session may still be writing its last record.
      }
      const limits = parsed?.payload?.rate_limits;
      const w = [limits?.primary, limits?.secondary].find(w => w?.window_minutes === 10080);
      if (w) {
        weekly = windowUsage(w.used_percent, w.resets_at);
        const ts = Date.parse(parsed?.timestamp);
        observedAt = Number.isFinite(ts) && ts > 0 ? ts / 1000 : null;
        if (weekly && weekly.resets_at * 1000 <= Date.now()) {
          weekly.used_percentage = 0;
          weekly.resets_at = null;
          observedAt = null;
        }
      }
    }
  } catch {
    return null;
  }
  if (weekly && observedAt !== null) codexObservedAt.set(weekly, observedAt);
  return weekly;
}

function newestModels() {
  const models = readJson(join(home, ".codex/models_cache.json"))?.models;
  const slugs = (Array.isArray(models) ? models : [])
    .map(model => model?.slug)
    .filter(slug => /^gpt-\d+(?:\.\d+)*-(sol|astra)$/.test(slug))
    .sort((a, b) => b.localeCompare(a, "en", { numeric: true }));
  return Object.fromEntries(["sol", "astra"].map(family => [family, slugs.find(s => s.endsWith(family)) ?? null]));
}

export function canProbeGemini() {
  if (process.env.CI && process.env.CI !== "false") return false;
  const testing = process.env.NODE_TEST_CONTEXT || process.env.npm_lifecycle_event === "test";
  return !testing || Boolean(process.env.TAX_LIMITS_AGY);
}

function agyCommand() {
  if (process.env.TAX_LIMITS_AGY) return process.env.TAX_LIMITS_AGY;
  const localAgy = join(home, ".local/bin/agy");
  return fs.existsSync(localAgy) ? localAgy : "agy";
}

function agyUnknown(reason) {
  return { five_hour: null, seven_day: null, unknown_reasons: { five_hour: reason, seven_day: reason } };
}

function parseAgyBucket(bucket, label, key, now) {
  if (!bucket || typeof bucket !== "object") return { reason: `${label} ${key} window is missing` };
  const remaining = bucket.remaining_fraction;
  if (!Number.isFinite(remaining) || remaining < 0 || remaining > 1) {
    return { reason: `${label} ${key} remaining_fraction is invalid` };
  }
  const used = Math.round(Math.min(100, Math.max(0, (1 - remaining) * 100)) * 100) / 100;
  let resetsAt = null;
  if (bucket.reset_time != null && bucket.reset_time !== "") {
    const ms = Date.parse(bucket.reset_time);
    if (!Number.isFinite(ms)) return { reason: `${label} ${key} reset_time is invalid` };
    resetsAt = Math.floor(ms / 1000);
    if (resetsAt * 1000 <= now) return { reason: `${label} ${key} reading is stale after reset` };
  }
  return { usage: { used_percentage: used, resets_at: resetsAt } };
}

const agyGroupSpecs = {
  gemini: {
    label: "gemini",
    groupName: "Gemini Models",
    bucketIds: ["gemini-5h", "gemini-weekly"],
    windows: [
      ["five_hour", b => b?.id === "gemini-5h" || b?.window === "5h"],
      ["seven_day", b => b?.id === "gemini-weekly" || b?.window === "weekly"],
    ],
  },
  agy_claude: {
    label: "agy_claude",
    groupName: "Claude and GPT models",
    bucketIds: ["3p-5h", "3p-weekly"],
    windows: [
      ["five_hour", b => b?.id === "3p-5h" || b?.window === "5h"],
      ["seven_day", b => b?.id === "3p-weekly" || b?.window === "weekly"],
    ],
  },
};

export async function runAgyUsage(signal) {
  if (!canProbeGemini()) {
    const reason =
      process.env.CI && process.env.CI !== "false" ? "agy check skipped in CI" : "agy check skipped in tests";
    return { ok: false, reason };
  }
  const timeout = AbortSignal.timeout(agyTimeoutMs);
  const stop = signal ? AbortSignal.any([signal, timeout]) : timeout;
  let child;
  try {
    child = spawn(agyCommand(), ["usage", "--json"], {
      cwd: tmpdir(),
      env: process.env,
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (error) {
    return { ok: false, reason: error?.code === "ENOENT" ? "agy is not on PATH or missing" : "agy failed to start" };
  }
  let stdout = "";
  let spawnError;
  child.stdout.setEncoding("utf8").on("data", chunk => {
    if (stdout.length < 256 * 1024) stdout += chunk;
  });
  child.stderr.resume();
  const { promise: exit, resolve } = Promise.withResolvers();
  child.once("error", error => {
    spawnError = error.code;
  });
  child.once("close", (code, terminatingSignal) => resolve(terminatingSignal ?? code ?? spawnError ?? null));
  let cleanup;
  const abort = () => {
    if (child.pid) {
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch (error) {
        if (error.code !== "ESRCH") child.kill("SIGKILL");
      }
    }
    child.stdout.destroy();
    child.stderr.destroy();
    child.unref();
    cleanup = setTimeout(() => resolve(child.signalCode ?? child.exitCode), 200);
  };
  stop.addEventListener("abort", abort, { once: true });
  if (stop.aborted) abort();
  const status = await exit;
  stop.removeEventListener("abort", abort);
  clearTimeout(cleanup);
  if (signal?.aborted) return { ok: false, reason: "agy check was cancelled" };
  if (timeout.aborted) return { ok: false, reason: "agy usage timed out" };
  if (spawnError === "ENOENT") return { ok: false, reason: "agy is not on PATH or missing" };
  if (status !== 0) return { ok: false, reason: `agy usage failed (exit ${status})` };

  try {
    return { ok: true, data: JSON.parse(stdout) };
  } catch {
    return { ok: false, reason: "agy usage returned invalid JSON" };
  }
}

function parseAgyGroup(groups, spec, now) {
  const group =
    groups.find(g => g?.name === spec.groupName) ??
    groups.find(g => Array.isArray(g?.buckets) && g.buckets.some(b => spec.bucketIds.includes(b?.id)));
  const buckets = Array.isArray(group?.buckets) ? group.buckets : null;
  if (!buckets) return agyUnknown(`agy usage returned no ${spec.groupName} group`);
  const parsed = { five_hour: null, seven_day: null, unknown_reasons: {} };
  for (const [key, match] of spec.windows) {
    const res = parseAgyBucket(buckets.find(match), spec.label, key, now);
    if (res.usage) parsed[key] = res.usage;
    else parsed.unknown_reasons[key] = res.reason;
  }
  return parsed;
}

export async function agyLimits(signal, fetchAgyUsage = runAgyUsage) {
  let result;
  try {
    result = await fetchAgyUsage(signal);
  } catch {
    result = { ok: false, reason: "agy usage failed" };
  }
  if (!result?.ok) {
    const reason = result?.reason ?? "agy usage failed";
    return { gemini: agyUnknown(reason), agy_claude: agyUnknown(reason) };
  }
  const groups = result.data?.command?.data?.groups;
  if (result.data?.status !== "SUCCESS" || !Array.isArray(groups)) {
    const reason = "agy usage returned no quota data";
    return { gemini: agyUnknown(reason), agy_claude: agyUnknown(reason) };
  }
  const now = Date.now();
  return {
    gemini: parseAgyGroup(groups, agyGroupSpecs.gemini, now),
    agy_claude: parseAgyGroup(groups, agyGroupSpecs.agy_claude, now),
  };
}

export async function geminiLimits(signal, fetchAgyUsage = runAgyUsage) {
  return (await agyLimits(signal, fetchAgyUsage)).gemini;
}

export function isWindowReset(prev, curr) {
  if (!prev) return false;
  if (curr.at < prev.at) return true;
  if (curr.used < prev.used - usageDropTolerance) return true;
  if (curr.used === 0 && prev.used > 0) return true;
  if (prev.resets_at !== null && prev.resets_at <= curr.at) return true;
  if (prev.resets_at === null && curr.resets_at !== null && prev.used === 0) return true;
  if (prev.resets_at !== null && curr.resets_at === null) return true;
  if (
    prev.resets_at !== null &&
    curr.resets_at !== null &&
    Math.abs(curr.resets_at - prev.resets_at) > resetJumpToleranceSec
  ) {
    return true;
  }
  return false;
}

export function computeWindowBurn(samples, kind, nowSec, resetDetected = false) {
  const curr = samples.at(-1);
  if (!curr) return null;
  const hoursToReset = curr.resets_at !== null ? Math.max(0, (curr.resets_at - nowSec) / 3600) : null;
  const eligible = samples.slice(0, -1).filter(s => curr.at - s.at >= minBurnSpanSec);
  let burnRate = null;
  let projectedAtReset = hoursToReset !== null && curr.used >= 100 ? 100 : null;
  let runsDry = curr.used >= 100 ? true : curr.resets_at === null ? false : null;
  let spanMinutes = null;
  if (eligible.length) {
    const target = burnTargetSpanSec[kind] ?? 24 * 3600;
    const within = eligible.filter(s => curr.at - s.at <= target);
    const base = within.length ? within[0] : eligible.at(-1);
    const dtHours = (curr.at - base.at) / 3600;
    const rate = Math.max(0, curr.used - base.used) / dtHours;
    burnRate = Math.round(rate * 100) / 100;
    spanMinutes = Math.round((curr.at - base.at) / 60);
    if (hoursToReset !== null) {
      const projected = curr.used + rate * hoursToReset;
      runsDry = curr.used >= 100 || projected >= 100;
      projectedAtReset = projected;
    } else {
      projectedAtReset = null;
      runsDry = curr.used >= 100;
    }
  }
  return {
    used_percentage: curr.used,
    resets_at: curr.resets_at,
    hours_to_reset: hoursToReset !== null ? Math.round(hoursToReset * 100) / 100 : null,
    burn_rate_per_hour: burnRate,
    projected_at_reset: projectedAtReset,
    runs_dry: runsDry,
    span_minutes: spanMinutes,
    samples: samples.length,
    reset_detected: resetDetected,
  };
}

function sameReset(a, b) {
  if (a === b) return true;
  return a !== null && b !== null && Math.abs(a - b) <= resetJumpToleranceSec;
}

function samePlateau(a, b) {
  return Boolean(a && b && a.used === b.used && sameReset(a.resets_at, b.resets_at));
}

function validSample(s, oldestAt) {
  return (
    s &&
    typeof s === "object" &&
    Number.isFinite(s.at) &&
    s.at >= oldestAt &&
    Number.isFinite(s.used) &&
    (s.resets_at === null || Number.isFinite(s.resets_at))
  );
}

function appendBurnSample(existing, curr) {
  const prev = existing.at(-1);
  if (!prev) return { samples: [curr], resetDetected: false };
  if (isWindowReset(prev, curr)) return { samples: [curr], resetDetected: true };
  if (samePlateau(prev, curr)) {
    if (curr.at - prev.at < 10) {
      // Keep prev.at so rapid polls cannot slide timestamps, while keeping the latest reset time.
      const samples =
        curr.resets_at === prev.resets_at
          ? existing
          : [...existing.slice(0, -1), { ...prev, resets_at: curr.resets_at }];
      return { samples, resetDetected: false };
    }
    if (samePlateau(existing.at(-2), prev) && samePlateau(existing.at(-2), curr)) {
      // Coalesce flat plateaus to first + latest so polling never evicts older change points.
      return { samples: [...existing.slice(0, -1), curr], resetDetected: false };
    }
  }
  return { samples: [...existing, curr], resetDetected: false };
}

function foldBurnSample(existing, curr, nowSec) {
  const prev = existing.at(-1);
  if (prev && curr.at < prev.at && nowSec >= prev.at) {
    // Delayed older observation: merge chronologically without discarding newer samples.
    const merged = [...existing, curr].sort((a, b) => a.at - b.at);
    let samples = [];
    for (const sample of merged) {
      samples = appendBurnSample(samples, sample).samples;
    }
    return { samples, resetDetected: false };
  }
  return appendBurnSample(existing, curr);
}

function acquireHistoryLock() {
  const deadline = performance.now() + 500;
  while (true) {
    try {
      const fd = fs.openSync(historyLockPath, "wx", 0o600);
      try {
        fs.writeFileSync(fd, `${process.pid}\n`);
      } finally {
        fs.closeSync(fd);
      }
      return true;
    } catch (error) {
      if (error.code !== "EEXIST") return false;
      try {
        const pid = Number.parseInt(fs.readFileSync(historyLockPath, "utf8"), 10);
        if (Number.isInteger(pid) && pid > 0) {
          try {
            process.kill(pid, 0);
          } catch (killErr) {
            if (killErr.code === "ESRCH") {
              fs.rmSync(historyLockPath, { force: true });
              continue;
            }
          }
        }
      } catch {
        // Lock file may have just been released or not yet populated.
      }
      if (performance.now() >= deadline) return false;
      Atomics.wait(lockSleepView, 0, 0, 10);
    }
  }
}

function readPendingHistoryObs() {
  const files = [];
  const byKey = {};
  try {
    for (const name of fs.readdirSync(historyObsDir)) {
      if (!name.endsWith(".json")) continue;
      const path = join(historyObsDir, name);
      const data = readJson(path);
      if (!data?.observations || typeof data.observations !== "object") continue;
      files.push(path);
      for (const [key, sample] of Object.entries(data.observations)) {
        byKey[key] ??= [];
        byKey[key].push(sample);
      }
    }
  } catch {
    // Pending observation directory may not exist yet.
  }
  return { files, byKey };
}

function observedSampleAt(provider, slot, window, snapshots, observedAt, nowSec) {
  const raw =
    observedAt?.[provider]?.[slot] ??
    (provider === "claude"
      ? claudeObservedAt.get(snapshots.claude)?.[slot]
      : provider === "codex"
        ? codexObservedAt.get(window)
        : null) ??
    window.source_at;
  return Number.isFinite(raw) && raw > 0 && raw <= nowSec ? raw : nowSec;
}

export function updateBurnHistory(snapshots, nowMs = Date.now(), observedAt = {}) {
  const nowSec = nowMs / 1000;
  try {
    fs.mkdirSync(dirname(historyPath), { recursive: true, mode: 0o700 });
  } catch {
    // History persistence is best-effort so read-only environments still report current limits.
  }
  const locked = acquireHistoryLock();
  try {
    const raw = readJson(historyPath);
    const prevHistory = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    const pending = readPendingHistoryObs();
    const nextHistory = {};
    const currentObs = {};
    const burn = {
      claude: { five_hour: null, seven_day: null },
      codex: { weekly: null },
      gemini: { five_hour: null, seven_day: null },
      agy_claude: { five_hour: null, seven_day: null },
    };
    const entries = [
      ["claude_five_hour", "claude", "five_hour", snapshots.claude?.five_hour, "five_hour"],
      ["claude_seven_day", "claude", "seven_day", snapshots.claude?.seven_day, "seven_day"],
      ["codex_weekly", "codex", "weekly", snapshots.codex?.weekly, "weekly"],
      ["gemini_five_hour", "gemini", "five_hour", snapshots.gemini?.five_hour, "five_hour"],
      ["gemini_seven_day", "gemini", "seven_day", snapshots.gemini?.seven_day, "seven_day"],
      ["agy_claude_five_hour", "agy_claude", "five_hour", snapshots.agy_claude?.five_hour, "five_hour"],
      ["agy_claude_seven_day", "agy_claude", "seven_day", snapshots.agy_claude?.seven_day, "seven_day"],
    ];
    for (const [key, provider, slot, window, kind] of entries) {
      const oldestAt = nowSec - (maxHistoryAgeSec[kind] ?? 8 * 86400);
      let samples = Array.isArray(prevHistory[key]) ? prevHistory[key].filter(s => validSample(s, oldestAt)) : [];
      const pendingForKey = (pending.byKey[key] ?? []).filter(s => validSample(s, oldestAt));
      const curr = window
        ? {
            at: observedSampleAt(provider, slot, window, snapshots, observedAt, nowSec),
            used: window.used_percentage,
            resets_at: window.resets_at,
          }
        : null;
      if (curr) currentObs[key] = curr;
      let resetDetected = false;
      if (pendingForKey.length) {
        const queued = [
          ...pendingForKey.map(s => ({ s, isCurr: false })),
          ...(curr ? [{ s: curr, isCurr: true }] : []),
        ];
        queued.sort((a, b) => a.s.at - b.s.at);
        for (const item of queued) {
          const res = foldBurnSample(samples, item.s, nowSec);
          samples = res.samples.slice(-maxHistorySamples);
          if (item.isCurr) resetDetected = res.resetDetected;
        }
      } else if (curr) {
        const res = foldBurnSample(samples, curr, nowSec);
        samples = res.samples.slice(-maxHistorySamples);
        resetDetected = res.resetDetected;
      }
      if (samples.length) nextHistory[key] = samples;
      if (curr) burn[provider][slot] = computeWindowBurn(samples, kind, nowSec, resetDetected);
    }
    try {
      if (locked) {
        writeJsonAtomically(historyPath, nextHistory);
        for (const path of pending.files) fs.rmSync(path, { force: true });
      } else if (Object.keys(currentObs).length) {
        fs.mkdirSync(historyObsDir, { recursive: true, mode: 0o700 });
        writeJsonAtomically(join(historyObsDir, `${nowMs}-${randomUUID()}.json`), { observations: currentObs });
      }
    } catch {
      // History persistence is best-effort so read-only environments still report current limits.
    }
    return burn;
  } finally {
    if (locked) fs.rmSync(historyLockPath, { force: true });
  }
}

export function displayWindow(w, reason, burn) {
  if (!w) return reason ? `unknown (${reason})` : "unknown";
  const base =
    w.resets_at === null
      ? `${w.used_percentage}%`
      : `${w.used_percentage}% (resets ${new Date(w.resets_at * 1000).toISOString()})`;
  if (!burn) return base;
  const parts = [];
  if (burn.hours_to_reset !== null) {
    parts.push(
      burn.hours_to_reset >= 48
        ? `${(burn.hours_to_reset / 24).toFixed(1)}d left`
        : `${burn.hours_to_reset.toFixed(1)}h left`,
    );
  }
  if (burn.burn_rate_per_hour !== null) {
    if (burn.projected_at_reset !== null) {
      const projPct = burn.runs_dry
        ? burn.projected_at_reset.toFixed(0)
        : Math.min(99, Math.round(burn.projected_at_reset));
      parts.push(`${burn.burn_rate_per_hour.toFixed(1)}%/h, proj ${projPct}% (${burn.runs_dry ? "DRY" : "ok"})`);
    } else {
      parts.push(`${burn.burn_rate_per_hour.toFixed(1)}%/h${burn.runs_dry ? " (DRY)" : ""}`);
    }
  } else if (burn.runs_dry === true) {
    parts.push("DRY");
  }
  return parts.length ? `${base} | ${parts.join(" | ")}` : base;
}

function revalidateClaude(claude, now) {
  const validUntil = claudeValidUntil.get(claude);
  for (const key of claudeWindowKeys) {
    const usage = claude[key];
    if (!usage) continue;
    if (usage.resets_at * 1000 <= now) {
      claude[key] = null;
      claude.unknown_reasons[key] = `${key} reading is stale after reset`;
    } else if (validUntil?.[key] != null && now > validUntil[key]) {
      claude[key] = null;
      claude.unknown_reasons[key] = `${key} reading is stale`;
    }
  }
}

function revalidateAgyGroup(group, label, now) {
  for (const key of claudeWindowKeys) {
    const usage = group[key];
    if (usage && usage.resets_at !== null && usage.resets_at * 1000 <= now) {
      group[key] = null;
      group.unknown_reasons[key] = `${label} ${key} reading is stale after reset`;
    }
  }
}

export async function printLimits(json = false, claude = claudeLimits(), signal, fetchAgyUsage = runAgyUsage) {
  const [weekly, { gemini, agy_claude }] = await Promise.all([codexWeekly(), agyLimits(signal, fetchAgyUsage)]);
  if (signal?.aborted) return;
  const now = Date.now();
  revalidateClaude(claude, now);
  if (weekly && weekly.resets_at !== null && weekly.resets_at * 1000 <= now) {
    weekly.used_percentage = 0;
    weekly.resets_at = null;
    codexObservedAt.delete(weekly);
  }
  revalidateAgyGroup(gemini, "gemini", now);
  revalidateAgyGroup(agy_claude, "agy_claude", now);
  const models = newestModels();
  const codex = { weekly, models };
  const burn = updateBurnHistory({ claude, codex, gemini, agy_claude }, now);
  if (json) {
    console.log(JSON.stringify({ claude, codex, gemini, agy_claude, burn }));
    return;
  }
  console.log(
    `Claude five-hour: ${displayWindow(claude.five_hour, claude.unknown_reasons.five_hour, burn.claude.five_hour)}\n` +
      `Claude seven-day: ${displayWindow(claude.seven_day, claude.unknown_reasons.seven_day, burn.claude.seven_day)}`,
  );
  if (claude.updated_age_minutes !== null) console.log(`Claude status: updated ${claude.updated_age_minutes} min ago`);
  if (claude.refresh_error) console.log(`Claude refresh: ${claude.refresh_error}`);
  const gem5 = displayWindow(gemini.five_hour, gemini.unknown_reasons.five_hour, burn.gemini.five_hour);
  const gem7 = displayWindow(gemini.seven_day, gemini.unknown_reasons.seven_day, burn.gemini.seven_day);
  const agy5 = displayWindow(agy_claude.five_hour, agy_claude.unknown_reasons.five_hour, burn.agy_claude.five_hour);
  const agy7 = displayWindow(agy_claude.seven_day, agy_claude.unknown_reasons.seven_day, burn.agy_claude.seven_day);
  console.log(
    `Codex weekly: ${displayWindow(weekly, undefined, burn.codex.weekly)}\n` +
      `Codex models: Sol ${models.sol ?? "unknown"}, Astra ${models.astra ?? "unknown"}\n` +
      `Gemini five-hour: ${gem5}\n` +
      `Gemini seven-day: ${gem7}\n` +
      `Agy Claude five-hour: ${agy5}\n` +
      `Agy Claude seven-day: ${agy7}`,
  );
}

async function showLimits(args, signal) {
  let state = claudeRefreshState();
  let reason;
  const force = args.includes("--refresh");
  if (canProbeClaude() && (force || state.dueInMs === 0)) {
    const reservation = reserveClaudeRefresh(state.intervalMs, force);
    reason = reservation.claim
      ? await refreshReservedClaudeLimits(reservation, signal)
      : (reservation.error ?? reservation.reason);
    if (signal.aborted) return;
    state = claudeRefreshState();
  }
  const json = args.includes("--json");
  await printLimits(json, claudeRefreshResult(state, reason), signal);
  if (signal.aborted) return;
  if (!json) {
    for (const outcome of readClaudeProbeLog()) console.log(`Claude probe: ${outcome}`);
  }
}

async function watchLimits() {
  if (!canProbeClaude()) return;
  const stop = new AbortController();
  const abort = () => stop.abort();
  process.on("SIGINT", abort);
  process.on("SIGTERM", abort);
  const { signal } = stop;
  try {
    while (!signal.aborted) {
      const { intervalMs, dueInMs } = claudeRefreshState();
      if (dueInMs === 0) {
        const reservation = reserveClaudeRefresh(intervalMs);
        if (reservation.error) {
          console.warn(reservation.error);
          await sleep(intervalMs, undefined, { signal });
          continue;
        }
        if (reservation.claim) {
          const reason = await refreshReservedClaudeLimits(reservation, signal);
          if (signal.aborted) break;
          const next = claudeRefreshState();
          const claude = claudeRefreshResult(next);
          const percentage = window => (window ? `${window.used_percentage}%` : "unknown");
          const status = `five-hour ${percentage(claude.five_hour)} | seven-day ${percentage(claude.seven_day)}`;
          const error = reason ? ` (${reason})` : "";
          console.log(
            `${new Date(Date.now()).toISOString()} | ${status}${error} | next ${next.intervalMs / minuteMs} min`,
          );
          continue;
        }
      }
      // Recheck the shared state so a new agent count can shorten a pending wait.
      await sleep(Math.min(dueInMs || 5_000, 5_000), undefined, { signal });
    }
  } catch (error) {
    if (!signal.aborted || error.name !== "AbortError") throw error;
  } finally {
    process.off("SIGINT", abort);
    process.off("SIGTERM", abort);
  }
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  try {
    recordClaudeAgents(args);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
  if (!process.exitCode) {
    if (args.includes("--watch")) {
      await watchLimits();
    } else {
      const stop = new AbortController();
      const interrupt = () => stop.abort(130);
      const terminate = () => stop.abort(143);
      process.on("SIGINT", interrupt);
      process.on("SIGTERM", terminate);
      try {
        await showLimits(args, stop.signal);
      } finally {
        process.off("SIGINT", interrupt);
        process.off("SIGTERM", terminate);
        if (stop.signal.aborted) process.exitCode = stop.signal.reason;
      }
    }
  }
}
