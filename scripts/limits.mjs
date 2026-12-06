import fs from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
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
  recordClaudeAgents,
  refreshReservedClaudeLimits,
  reserveClaudeRefresh,
} from "./refresh-limits.mjs";

const home = process.env.TAX_LIMITS_HOME ?? homedir();

function readJson(path) {
  try {
    return JSON.parse(fs.readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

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
    windows[key] = {
      rank,
      age,
      updatedAge: updatedAge < 0 ? null : updatedAge,
      readingAge: Math.max(updatedAge, sourceAge, age),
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
  for (const key of claudeWindowKeys) {
    const window = windows[key];
    if (unreadable) claude.unknown_reasons[key] = "a Claude probe observation is unreadable";
    else if (probeEnabled && window.rank === Infinity) {
      claude.unknown_reasons[key] =
        `no Claude probe reading for ${key} in the last ${maxClaudeAgeMs / minuteMs} minutes`;
    } else if (window.reason) claude.unknown_reasons[key] = window.reason;
    else claude[key] = window.usage;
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

async function codexWeekly() {
  const cwd = join(home, ".codex/sessions");
  let newest;
  let newestTime = -Infinity;
  let weekly = null;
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
      let limits;
      try {
        limits = JSON.parse(line)?.payload?.rate_limits;
      } catch {
        continue; // The session may still be writing its last record.
      }
      const w = [limits?.primary, limits?.secondary].find(w => w?.window_minutes === 10080);
      if (w) {
        weekly = windowUsage(w.used_percent, w.resets_at);
        if (weekly && weekly.resets_at * 1000 <= Date.now()) weekly.used_percentage = 0;
      }
    }
  } catch {
    return null;
  }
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

export function displayWindow(w, reason) {
  if (!w) return reason ? `unknown (${reason})` : "unknown";
  if (w.resets_at === null) return `${w.used_percentage}%`;
  return `${w.used_percentage}% (resets ${new Date(w.resets_at * 1000).toISOString()})`;
}

export async function printLimits(json = false, claude = claudeLimits()) {
  const weekly = await codexWeekly();
  const models = newestModels();
  if (json) {
    console.log(JSON.stringify({ claude, codex: { weekly, models } }));
    return;
  }
  console.log(
    `Claude five-hour: ${displayWindow(claude.five_hour, claude.unknown_reasons.five_hour)}\n` +
      `Claude seven-day: ${displayWindow(claude.seven_day, claude.unknown_reasons.seven_day)}`,
  );
  if (claude.updated_age_minutes !== null) console.log(`Claude status: updated ${claude.updated_age_minutes} min ago`);
  if (claude.refresh_error) console.log(`Claude refresh: ${claude.refresh_error}`);
  console.log(
    `Codex weekly: ${displayWindow(weekly)}\nCodex models: Sol ${models.sol ?? "unknown"}, Astra ${models.astra ?? "unknown"}`,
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
  await printLimits(json, claudeRefreshResult(state, reason));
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
