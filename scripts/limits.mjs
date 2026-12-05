import fs from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { canProbeClaude, claudeLimitsPath, claudeWindowKeys, refreshClaudeLimits } from "./refresh-limits.mjs";

const home = process.env.TAX_LIMITS_HOME ?? homedir();
const minuteMs = 60_000;
const maxClaudeAgeMs = 10 * minuteMs;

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
  const age = now - timestamp * 1000;
  return age >= 0 ? age : null;
}

export function claudeLimits() {
  const data = readJson(claudeLimitsPath);
  const now = Date.now();
  const updatedAge = timestampAge(data?.updated, now);
  // The status line can rewrite an old reading without a new API response.
  const sourceAge = timestampAge(data?.source_at, now);
  let fileReason;
  if (data === null) fileReason = "rate-limits.json is missing or unreadable";
  else if (updatedAge === null) fileReason = "updated timestamp is missing or invalid";
  else if (updatedAge > maxClaudeAgeMs) fileReason = "status file is stale";
  else if (sourceAge === null) fileReason = "source_at timestamp is missing or invalid";
  else if (sourceAge > maxClaudeAgeMs) fileReason = "source reading is stale";

  const result = {
    five_hour: null,
    seven_day: null,
    updated_age_minutes: updatedAge === null ? null : Math.floor(updatedAge / minuteMs),
    unknown_reasons: {},
  };
  for (const key of claudeWindowKeys) {
    const window = data?.[key];
    const age = timestampAge(window?.source_at, now);
    const usage = windowUsage(window?.used_percentage, window?.resets_at);
    let reason = fileReason;
    if (!reason) {
      if (window == null) reason = `${key} window is missing`;
      else if (age === null) reason = `${key} source_at is missing or invalid`;
      else if (age > maxClaudeAgeMs) reason = `${key} reading is stale`;
      else if (!usage) reason = `${key} window is invalid`;
      else if (usage.resets_at * 1000 <= now) reason = `${key} reading is stale after reset`;
    }
    if (reason) result.unknown_reasons[key] = reason;
    else result[key] = usage;
  }
  return result;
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

if (import.meta.main) {
  let claude = claudeLimits();
  if (canProbeClaude() && (process.argv.includes("--refresh") || claudeWindowKeys.some(key => !claude[key]))) {
    const reason = await refreshClaudeLimits();
    claude = claudeLimits();
    if (reason) {
      const unknown = Object.keys(claude.unknown_reasons);
      if (!unknown.length) claude.refresh_error = reason;
      for (const key of unknown) {
        claude.unknown_reasons[key] += `. ${reason}`;
      }
    }
  }
  await printLimits(process.argv.includes("--json"), claude);
}
