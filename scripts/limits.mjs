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
import {
  buildPoolsPlan,
  claudeFloor,
  jobKinds,
  jobPools,
  mergeArchive,
  planDefaults,
  poolPlan,
  readJobs,
  resetToleranceSec,
  slotBurns,
  validateJob,
  windowBurnStats,
  windowSec,
} from "./usage-plan.mjs";

const home = process.env.TAX_LIMITS_HOME ?? homedir();
const historyPath = join(dirname(claudeLimitsPath), "rate-limits-history.json");
const historyLockPath = `${historyPath}.lock`;
const historyObsDir = join(dirname(claudeLimitsPath), "rate-limits-history-obs");
export const jobsPath = join(dirname(claudeLimitsPath), "rate-limits-jobs.jsonl");
const historyFor = new WeakMap();
const weeklyArchiveKeys = { claude_seven_day: "claude", codex_weekly: "codex", gemini_seven_day: "gemini" };
const lockSleepView = new Int32Array(new SharedArrayBuffer(4));
const claudeObservedAt = new WeakMap();
const claudeValidUntil = new WeakMap();
// The newest Claude five-hour observation whatever its age, kept so the global stop outlives a failed refresh.
const claudeLastFive = new WeakMap();
const codexObservedAt = new WeakMap();
const agyTimeoutMs = 10_000;
const minBurnSpanSec = 60;
const resetJumpToleranceSec = resetToleranceSec;
const staleEmptyLockMs = 2_000;
const usageDropTolerance = 0.05;
const maxHistorySamples = { five_hour: 100, seven_day: 400, weekly: 400 };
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
      future,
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
  // The stop's evidence is chosen on its own: the newest observation that is not future-dated, whatever its age, so
  // a future-dated probe that outranks it as the current reading cannot erase a known stop.
  let lastFive = null;
  const considerLast = five => {
    if (!five.usage || five.future || !Number.isFinite(five.readingAge) || five.readingAge < 0) return;
    if (!lastFive || five.readingAge < lastFive.readingAge) lastFive = five;
  };
  considerLast(windows.five_hour);
  for (const reading of readings) {
    if (reading === null) continue;
    const candidates = assessClaudeReading(reading, now);
    if (reading.five_hour) considerLast(candidates.five_hour);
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
  // A stale or overdue reading still proves the stop until its reset; a future-dated one proves nothing.
  if (lastFive) {
    claudeLastFive.set(claude, { ...lastFive.usage, age_minutes: Math.floor(lastFive.readingAge / minuteMs) });
  }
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

// Codex rate_limits carry a credits block: has_credits, unlimited and balance (a decimal string). `first` is the
// first block after the newest window reset in the rollout, so a balance drop from before a reset is not counted.
export function codexCredits(first, last, windows = {}) {
  if (!last || typeof last !== "object") return { known: false, reason: "no credits block in the newest rollout" };
  const balance = Number.parseFloat(last.balance);
  const startBalance = Number.parseFloat(first?.balance);
  const known = typeof last.has_credits === "boolean";
  if (!known) return { known: false, reason: "credits block has no has_credits flag" };
  const spent =
    Number.isFinite(balance) && Number.isFinite(startBalance) ? Math.round((startBalance - balance) * 100) / 100 : null;
  const full = [windows.weekly, windows.five_hour].some(w => w && w.used_percentage >= 100);
  return {
    known: true,
    has_credits: last.has_credits,
    unlimited: last.unlimited === true,
    balance: Number.isFinite(balance) ? balance : null,
    spent_in_session: spent,
    // A window is exhausted while the account holds credits, or the balance is falling: new work draws on them.
    drawing: Boolean((full && last.has_credits && last.unlimited !== true) || (spent !== null && spent > 0)),
  };
}

const codexWindowMinutes = { weekly: 10080, five_hour: 300 };

// A Codex window keeps its known usage when the reset is missing: a 100% window with no reset is still full.
function codexWindowUsage(percentage, reset) {
  if (reset === null || reset === undefined) {
    return Number.isFinite(percentage) ? { used_percentage: percentage, resets_at: null } : null;
  }
  return windowUsage(percentage, reset);
}

// A rollout record starts a new window when usage drops, the reset time jumps forward on a window that was in use,
// or the previous reset time has passed by the record's own timestamp.
export function codexWindowReset(prev, curr, recordAtSec) {
  if (!prev || !curr) return false;
  if (curr.used_percentage < prev.used_percentage - usageDropTolerance) return true;
  if (prev.resets_at === null) return false;
  if (Number.isFinite(recordAtSec) && prev.resets_at <= recordAtSec) return true;
  return prev.used_percentage > 0 && curr.resets_at !== null && curr.resets_at - prev.resets_at > resetJumpToleranceSec;
}

// Windows whose reset has passed by `nowMs` are fresh: unused, with the reset anchored at first use. Credit spending
// recorded before such a reset says nothing about now, so the credit baseline moves to the latest block. Applied at
// read time and again after the async probes return.
export function expireCodexWindows(reading, nowMs) {
  let reset = false;
  for (const key of Object.keys(codexWindowMinutes)) {
    const w = reading[key];
    if (w && w.resets_at !== null && w.resets_at * 1000 <= nowMs) {
      codexObservedAt.delete(w);
      reading[key] = { used_percentage: 0, resets_at: null };
      reset = true;
    }
  }
  if (reset && reading.credits) reading.credits = { ...reading.credits, first: reading.credits.last };
  return reading;
}

// Rollouts tried, newest first: a newer session may hold only metadata, with no quota record yet.
const maxRolloutsTried = 20;

// One rollout's last weekly and five-hour windows, plus its credits blocks since the newest window reset. `lastAt` is
// its last quota record and `resetSeen` says whether a window reset inside it.
async function readRollout(path) {
  const windows = { weekly: null, five_hour: null };
  let observedAt = null;
  let lastAt = null;
  let resetSeen = false;
  let firstCredits = null;
  let lastCredits = null;
  const lines = createInterface({ input: fs.createReadStream(path), crlfDelay: Infinity });
  for await (const line of lines) {
    if (!line.includes('"rate_limits"')) continue;
    let parsed;
    try {
      parsed = JSON.parse(line);
    } catch {
      continue; // The session may still be writing its last record.
    }
    const limits = parsed?.payload?.rate_limits;
    const ts = Date.parse(parsed?.timestamp);
    const recordAt = Number.isFinite(ts) && ts > 0 ? ts / 1000 : null;
    if (recordAt !== null) lastAt = recordAt;
    for (const [key, minutes] of Object.entries(codexWindowMinutes)) {
      // A record past a window's reset starts a fresh window and credit baseline even when it omits that window,
      // so a draw after the reset is measured from the first block after it.
      const prev = windows[key];
      if (recordAt !== null && prev && prev.resets_at !== null && prev.resets_at <= recordAt) {
        windows[key] = { used_percentage: 0, resets_at: null };
        firstCredits = null;
        resetSeen = true;
        if (key === "weekly") observedAt = null;
      }
      const w = [limits?.primary, limits?.secondary].find(w => w?.window_minutes === minutes);
      if (!w) continue;
      const usage = codexWindowUsage(w.used_percent, w.resets_at);
      // A reset starts a new credit baseline even when this record carries no credits block.
      if (codexWindowReset(windows[key], usage, recordAt)) {
        firstCredits = null;
        resetSeen = true;
      }
      windows[key] = usage;
      if (key === "weekly") observedAt = recordAt;
    }
    if (limits?.credits && typeof limits.credits === "object") {
      firstCredits ??= limits.credits;
      lastCredits = limits.credits;
    }
  }
  return { windows, observedAt, lastAt, resetSeen, firstCredits, lastCredits };
}

// The most recent rollout with a quota window: its windows and credits blocks since its newest window reset. A newer
// rollout may omit a window: each one it omits is carried forward from the newest older rollout that holds it while
// that window's reset is still ahead. When no reset separates the rollouts, the older credit baseline is carried
// too, so a draw seen there still counts.
export async function codexReading() {
  const empty = { weekly: null, five_hour: null, credits: { first: null, last: null } };
  const cwd = join(home, ".codex/sessions");
  const nowMs = Date.now();
  let files;
  try {
    files = fs
      .globSync("**/rollout-*.jsonl", { cwd })
      .map(file => {
        const path = join(cwd, file);
        const stat = fs.statSync(path, { throwIfNoEntry: false });
        return stat?.isFile() ? { path, mtimeMs: stat.mtimeMs } : null;
      })
      .filter(Boolean)
      .sort((a, b) => b.mtimeMs - a.mtimeMs)
      .slice(0, maxRolloutsTried);
  } catch {
    return empty;
  }
  const keys = Object.keys(codexWindowMinutes);
  let merged = null;
  for (const { path, mtimeMs } of files) {
    if (merged) {
      // A rollout last written longer ago than every missing window's length holds no unreset window.
      const missing = keys.filter(key => !merged.windows[key]);
      if (!missing.length) break;
      if (mtimeMs < nowMs - Math.max(...missing.map(key => codexWindowMinutes[key])) * minuteMs) break;
    }
    let rollout;
    try {
      rollout = await readRollout(path);
    } catch {
      continue;
    }
    const { windows, observedAt, lastAt, resetSeen, firstCredits, lastCredits } = rollout;
    if (!windows.weekly && !windows.five_hour) continue;
    if (!merged) {
      merged = {
        windows: { ...windows },
        observedAt,
        lastAt,
        linked: !resetSeen,
        first: firstCredits,
        last: lastCredits,
      };
      continue;
    }
    // No reset separates this older rollout from the newer ones when every window both hold continues.
    const linked =
      merged.linked &&
      keys.every(
        key =>
          !windows[key] || !merged.windows[key] || !codexWindowReset(windows[key], merged.windows[key], merged.lastAt),
      );
    for (const key of keys) {
      const w = windows[key];
      if (merged.windows[key] || !w || w.resets_at === null || w.resets_at * 1000 <= nowMs) continue;
      merged.windows[key] = w;
      if (key === "weekly") merged.observedAt = observedAt;
    }
    if (linked && firstCredits) merged.first = firstCredits;
    merged.last ??= lastCredits;
    merged.linked = linked && !resetSeen;
  }
  if (!merged) return empty;
  const { windows, observedAt, first, last } = merged;
  if (windows.weekly && observedAt !== null) codexObservedAt.set(windows.weekly, observedAt);
  return expireCodexWindows({ ...windows, credits: { first, last } }, nowMs);
}

function claudeCredits(nowMs = Date.now(), claude = {}) {
  // Probe readings keep the rate_limit_event overage fields; the status line exposes none, and no balance exists.
  const full = [claude.five_hour, claude.seven_day].some(w => w && w.used_percentage >= 100);
  // An overage observation is bound to the windows it was read with: once one of them has reset, or a current
  // reading shows a different reset, it says nothing about now.
  const bound = r =>
    claudeWindowKeys.every(key => {
      const w = r[key];
      if (!w || !Number.isFinite(w.resets_at)) return true;
      if (w.resets_at * 1000 <= nowMs) return false;
      const current = claude[key];
      return !current || Math.abs(current.resets_at - w.resets_at) <= resetToleranceSec;
    });
  const readings = readClaudeProbeReadings().filter(r => {
    const age = nowMs - r?.overage?.source_at * 1000;
    return Number.isFinite(age) && age >= 0 && age <= maxClaudeAgeMs && bound(r);
  });
  const newest = readings.sort((a, b) => b.overage.source_at - a.overage.source_at)[0]?.overage;
  if (!newest) return { known: false, reason: "no recent Claude probe reading with overage fields", drawing: full };
  return {
    known: true,
    balance: null,
    overage_status: newest.status,
    disabled_reason: newest.disabled_reason,
    // Extra usage in use, or a window at 100%: treated as drawing so no new work starts.
    drawing: newest.using === true || full,
  };
}

function geminiCredits(gemini = {}) {
  const settings = readJson(join(home, ".gemini/antigravity-cli/settings.json"));
  return {
    known: false,
    reason: "agy usage --json exposes no credit balance or overage state",
    use_g1_credits: typeof settings?.useG1Credits === "boolean" ? settings.useG1Credits : null,
    // No balance is exposed, so a window at 100% counts as drawing.
    drawing: [gemini.five_hour, gemini.seven_day].some(w => w && w.used_percentage >= 100),
  };
}

export const freeResetsPath = join(dirname(claudeLimitsPath), "rate-limits-free-resets.json");
const anchorEffects = ["keeps", "re-anchors", "unknown"];

// User-maintained inventory: [{ provider, remaining, expires_at, anchor_effect }]; providers expose no count.
export function readFreeResets(path = freeResetsPath, nowMs = Date.now()) {
  let text;
  try {
    text = fs.readFileSync(path, "utf8");
  } catch {
    return { known: false, reason: "no free-reset inventory file", entries: [] };
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return { known: false, reason: "free-reset inventory is not valid JSON", entries: [] };
  }
  const list = Array.isArray(data) ? data : data?.resets;
  if (!Array.isArray(list)) return { known: false, reason: "free-reset inventory is not a list", entries: [] };
  const entries = [];
  for (const item of list) {
    const expires = typeof item?.expires_at === "string" ? Date.parse(item.expires_at) : null;
    if (
      !["claude", "codex", "gemini"].includes(item?.provider) ||
      (item.expires_at != null && typeof item.expires_at !== "string") ||
      !Number.isInteger(item.remaining) ||
      item.remaining < 0 ||
      (expires !== null && !Number.isFinite(expires))
    ) {
      continue;
    }
    if (expires !== null && expires <= nowMs) continue;
    entries.push({
      provider: item.provider,
      remaining: item.remaining,
      expires_at: expires === null ? null : Math.floor(expires / 1000),
      anchor_effect: anchorEffects.includes(item.anchor_effect) ? item.anchor_effect : "unknown",
    });
  }
  return { known: true, entries };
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

// Completed 5h slots of each weekly window and the peak of each Claude 5h window, kept across resets. Reset times
// jitter by up to resetJumpToleranceSec between readings of one window, so slots are anchored on the window's
// first reset reading and archive keys within that tolerance are one entry.
export function updateArchive(previous, history, nowSec) {
  const prev = previous && typeof previous === "object" && !Array.isArray(previous) ? previous : {};
  const archive = {};
  const tolerance = resetJumpToleranceSec;
  for (const key of Object.keys(weeklyArchiveKeys)) {
    const samples = history[key] ?? [];
    const anchor = samples.find(s => Number.isFinite(s.resets_at))?.resets_at;
    archive[key] = mergeArchive(prev[key], slotBurns(samples, anchor), nowSec, "start", {
      tolerance,
      combine: (old, fresh) => ({ ...fresh, end: old.end }),
    });
  }
  const five = history.claude_five_hour ?? [];
  const reset = five.at(-1)?.resets_at;
  const peak = Number.isFinite(reset)
    ? [{ resets_at: reset, peak: Math.max(...five.filter(s => sameReset(s.resets_at, reset)).map(s => s.used)) }]
    : [];
  archive.claude_five_hour_peaks = mergeArchive(prev.claude_five_hour_peaks, peak, nowSec, "resets_at", {
    tolerance,
    combine: (old, fresh) => ({ ...fresh, peak: Math.max(old.peak, fresh.peak) }),
  });
  return archive;
}

// Weekly projections come from the median burn of active 5h windows, not the latest hours' slope.
function applyWindowProjections(burn, archive, nowSec) {
  for (const [key, pool] of Object.entries(weeklyArchiveKeys)) {
    const window = pool === "codex" ? burn.codex.weekly : burn[pool].seven_day;
    if (!window) continue;
    if (window.resets_at === null) {
      window.projection_basis = null;
      continue;
    }
    const stats = windowBurnStats(archive[key], planDefaults.pools[pool]);
    window.projection_basis = stats.source;
    if (stats.source !== "history") {
      // Until three active windows are measured, a weekly projection would be a guess: report none.
      window.projected_at_reset = null;
      window.runs_dry = window.used_percentage >= 100 ? true : null;
      continue;
    }
    const windowsLeft = Math.max(0, window.resets_at - nowSec) / windowSec;
    const projected = window.used_percentage + stats.burn_per_active_window * stats.active_share * windowsLeft;
    window.projected_at_reset = projected;
    window.runs_dry = window.used_percentage >= 100 || projected >= 100;
  }
  const agyWeekly = burn.agy_claude.seven_day;
  if (agyWeekly) {
    // Report-only pool: no window history is planned for it, so no weekly projection.
    agyWeekly.projected_at_reset = null;
    agyWeekly.runs_dry = agyWeekly.used_percentage >= 100;
    agyWeekly.projection_basis = null;
  }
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
        if (!Number.isInteger(pid)) {
          // The holder writes its pid right after creating the lock; an empty lock older than that is stale.
          const stat = fs.statSync(historyLockPath, { throwIfNoEntry: false });
          if (stat && Date.now() - stat.mtimeMs > staleEmptyLockMs) {
            fs.rmSync(historyLockPath, { force: true });
            continue;
          }
        } else if (pid > 0) {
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
          samples = res.samples.slice(-maxHistorySamples[kind]);
          if (item.isCurr) resetDetected = res.resetDetected;
        }
      } else if (curr) {
        const res = foldBurnSample(samples, curr, nowSec);
        samples = res.samples.slice(-maxHistorySamples[kind]);
        resetDetected = res.resetDetected;
      }
      if (samples.length) nextHistory[key] = samples;
      if (curr) burn[provider][slot] = computeWindowBurn(samples, kind, nowSec, resetDetected);
    }
    const archive = updateArchive(prevHistory.archive, nextHistory, nowSec);
    nextHistory.archive = archive;
    applyWindowProjections(burn, archive, nowSec);
    historyFor.set(burn, nextHistory);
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
      const basis = burn.projection_basis
        ? `; ${burn.projection_basis === "history" ? "window median" : "default"}`
        : "";
      parts.push(
        `${burn.burn_rate_per_hour.toFixed(1)}%/h, proj ${projPct}% (${burn.runs_dry ? "DRY" : "ok"}${basis})`,
      );
    } else {
      const pending = burn.projection_basis === "default" ? ", no window history" : "";
      parts.push(`${burn.burn_rate_per_hour.toFixed(1)}%/h${burn.runs_dry ? " (DRY)" : ""}${pending}`);
    }
  } else if (burn.projected_at_reset !== null && burn.projection_basis === "history") {
    // First sample after a reset: no slope yet, but the window median still projects the week.
    const projPct = burn.runs_dry
      ? burn.projected_at_reset.toFixed(0)
      : Math.min(99, Math.round(burn.projected_at_reset));
    parts.push(`proj ${projPct}% (${burn.runs_dry ? "DRY" : "ok"}; window median)`);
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

export async function printLimits(
  json = false,
  claude = claudeLimits(),
  signal,
  fetchAgyUsage = runAgyUsage,
  pendingJobs = [],
) {
  const [reading, { gemini, agy_claude }] = await Promise.all([codexReading(), agyLimits(signal, fetchAgyUsage)]);
  if (signal?.aborted) return;
  const now = Date.now();
  revalidateClaude(claude, now);
  expireCodexWindows(reading, now);
  const weekly = reading.weekly;
  const codexFive = reading.five_hour;
  revalidateAgyGroup(gemini, "gemini", now);
  revalidateAgyGroup(agy_claude, "agy_claude", now);
  const models = newestModels();
  const codex = { weekly, five_hour: codexFive, models };
  const burn = updateBurnHistory({ claude, codex, gemini, agy_claude }, now);
  const free_resets = readFreeResets(freeResetsPath, now);
  const credits = {
    claude: claudeCredits(now, claude),
    codex: codexCredits(reading.credits.first, reading.credits.last, { weekly, five_hour: codexFive }),
    gemini: geminiCredits(gemini),
  };
  const plan = buildPlan(
    { claude, codex, gemini },
    historyFor.get(burn),
    readJobs(jobsPath),
    free_resets,
    now / 1000,
    credits,
    pendingJobs,
  );
  if (json) {
    console.log(JSON.stringify({ claude, codex, gemini, agy_claude, burn, plan, credits, free_resets }));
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
  if (codexFive) console.log(`Codex five-hour: ${displayWindow(codexFive)}`);
  console.log(
    `Codex weekly: ${displayWindow(weekly, undefined, burn.codex.weekly)}\n` +
      `Codex models: Sol ${models.sol ?? "unknown"}, Astra ${models.astra ?? "unknown"}\n` +
      `Gemini five-hour: ${gem5}\n` +
      `Gemini seven-day: ${gem7}\n` +
      `Agy Claude five-hour: ${agy5}\n` +
      `Agy Claude seven-day: ${agy7}`,
  );
  for (const line of planLines(plan)) console.log(line);
  console.log(`Credits: ${creditsLine(credits)}`);
}

export function buildPlan({ claude, codex, gemini }, history, jobs, freeResets, nowSec, credits = {}, pending = []) {
  const archive = history?.archive ?? {};
  const weekly = { claude: claude.seven_day, codex: codex.weekly, gemini: gemini.seven_day };
  const fiveHour = { claude: claude.five_hour, codex: codex.five_hour ?? null, gemini: gemini.five_hour };
  const entries = freeResets?.entries ?? [];
  const pools = {};
  for (const [key, pool] of Object.entries(weeklyArchiveKeys)) {
    pools[pool] = poolPlan({
      pool,
      weekly: weekly[pool],
      samples: history?.[key] ?? [],
      archive: archive[key] ?? [],
      jobs,
      nowSec,
      defaults: planDefaults.pools[pool],
      freeResets: entries,
      fiveHour: fiveHour[pool],
      credits: credits[pool],
    });
  }
  const orchestrator = claudeFloor({ fiveHour: claude.five_hour, peaks: archive.claude_five_hour_peaks, jobs, nowSec });
  return buildPoolsPlan({
    pools,
    claude_orchestrator: orchestrator,
    claude_five_hour_resets_at: claude.five_hour?.resets_at ?? null,
    claude_five_hour_used: claude.five_hour?.used_percentage ?? null,
    claude_last_five_hour: claude.five_hour ? null : (claudeLastFive.get(claude) ?? null),
    now_sec: nowSec,
    jobs: pending,
  });
}

const fixed = (value, digits = 1) => (value === null || value === undefined ? "?" : value.toFixed(digits));

export function planLines(plan) {
  const lines = [];
  if (plan.stop) {
    const until = plan.stop.until === null ? "" : ` until ${new Date(plan.stop.until * 1000).toISOString()}`;
    lines.push(`Plan STOP: ${plan.stop.reason}${until}`);
  }
  for (const [pool, veto] of Object.entries(plan.vetoes ?? {})) {
    lines.push(`Plan VETO ${pool}: ${veto}; start nothing new there (purchased credits are never planned)`);
  }
  for (const [pool, p] of Object.entries(plan.pools)) {
    if (!p.known) {
      lines.push(`Plan ${pool}: unknown`);
      continue;
    }
    const resets = p.free_resets ? ` | free resets ${p.free_resets}${p.use_free_reset_now ? " (use now)" : ""}` : "";
    if (p.hours_to_reset === null) {
      lines.push(`Plan ${pool}: ${fixed(p.remaining)}% left, weekly window not started${resets}`);
      continue;
    }
    lines.push(
      `Plan ${pool}: ${fixed(p.remaining)}% left, ${fixed(p.windows_left)} windows | burn ` +
        `${fixed(p.burn_per_active_window)}%/active window (${p.source}) | spend-down ${fixed(p.spend_down)}% | ` +
        `review reserve ${fixed(p.review_reserve)}% | target ${fixed(p.target_per_window)}%/window${resets}`,
    );
  }
  const w = plan.workers;
  lines.push(
    `Plan workers (${w.members.join(" + ") || "none"}, plan $): ${fixed(w.remaining_usd, 2)} left | ` +
      `spend-down ${fixed(w.spend_down_usd, 2)} | reserve ${fixed(w.review_reserve_usd, 2)} | ` +
      `target ${fixed(w.target_usd_per_window, 2)}/window`,
  );
  const o = plan.claude_orchestrator;
  lines.push(
    `Plan Claude floor: orchestrator ${fixed(o.floor_5h)}% of 5h (${o.source}), job ceiling ` +
      `${fixed(o.job_ceiling_5h)}% | order code ${plan.order.code.join(" > ") || "none"}, ` +
      `review ${plan.order.review.join(" > ") || "none"} | planner ${plan.planner}` +
      (plan.planner_model ? ` (${plan.planner_model})` : "") +
      // Without the pending jobs the choice cannot see a job the planner's run would hold back.
      (plan.planner === "claude" && !plan.assignments ? "; confirm with --jobs before launching" : ""),
  );
  for (const a of plan.assignments ?? []) {
    const action = a.pool
      ? `${a.pool}, start now`
      : a.wait_until
        ? `wait until ${a.wait_until}`
        : "hold (blocking window unknown; re-read limits)";
    lines.push(`Plan job ${a.id ?? "?"} (${a.kind}): ${action}`);
  }
  return lines;
}

export function creditsLine(credits) {
  const claude = credits.claude.known
    ? `Claude extra usage ${credits.claude.overage_status ?? "?"}${credits.claude.drawing ? " DRAWING" : ""}`
    : `Claude unknown${credits.claude.drawing ? " DRAWING" : ""}`;
  const codex = credits.codex.known
    ? `Codex balance ${credits.codex.balance?.toFixed(2) ?? "?"}${credits.codex.drawing ? " DRAWING" : ""}`
    : "Codex unknown";
  const g1 =
    credits.gemini.use_g1_credits === null ? "" : `, G1 credits ${credits.gemini.use_g1_credits ? "on" : "off"}`;
  return `${claude} | ${codex} | Gemini not exposed${g1}${credits.gemini.drawing ? " DRAWING" : ""}`;
}

// --jobs '<json array>': pending jobs [{ id, kind, eligible? }] for plan.assignments.
export function parsePendingJobs(text) {
  let jobs;
  try {
    jobs = JSON.parse(text ?? "");
  } catch {
    throw new Error("--jobs expects a JSON array.");
  }
  if (!Array.isArray(jobs)) throw new Error("--jobs expects a JSON array.");
  for (const job of jobs) {
    if (!job || typeof job !== "object" || !jobKinds.includes(job.kind)) {
      throw new Error(`Each job needs a kind: ${jobKinds.join(", ")}.`);
    }
    if (job.eligible !== undefined && !(Array.isArray(job.eligible) && job.eligible.every(p => jobPools.includes(p)))) {
      throw new Error(`Job eligible must list pools from ${jobPools.join(", ")}.`);
    }
  }
  return jobs;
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
  const jobsFlag = args.indexOf("--jobs");
  const pending = jobsFlag >= 0 ? parsePendingJobs(args[jobsFlag + 1]) : [];
  await printLimits(json, claudeRefreshResult(state, reason), signal, runAgyUsage, pending);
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

// Append one finished job's measured cost to the gitignored job log the planner calibrates from.
export function logJob(text, path = jobsPath, nowMs = Date.now()) {
  let job;
  try {
    job = JSON.parse(text ?? "");
  } catch {
    throw new Error("--log-job expects a JSON object.");
  }
  const entry = validateJob(job, nowMs / 1000);
  fs.mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  fs.appendFileSync(path, `${JSON.stringify(entry)}\n`, { mode: 0o600 });
  return entry;
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const logFlag = args.indexOf("--log-job");
  if (logFlag >= 0) {
    try {
      console.log(JSON.stringify(logJob(args[logFlag + 1])));
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
    }
  }
  try {
    if (logFlag < 0) recordClaudeAgents(args);
    if (args.includes("--jobs")) parsePendingJobs(args[args.indexOf("--jobs") + 1]);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
  if (!process.exitCode && logFlag < 0) {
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
