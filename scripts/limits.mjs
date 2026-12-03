import fs from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";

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
  return { used_percentage: reset * 1000 <= Date.now() ? 0 : percentage, resets_at: reset };
}

export function claudeLimits() {
  const data = readJson(join(home, ".claude/rate-limits.json"));
  const five = data?.five_hour;
  const seven = data?.seven_day;
  // The status line omits the five-hour window after reset until usage resumes.
  const omitted =
    data !== null && typeof data === "object" && !Array.isArray(data) && !Object.hasOwn(data, "five_hour");
  return {
    five_hour: omitted ? { used_percentage: 0, resets_at: null } : windowUsage(five?.used_percentage, five?.resets_at),
    seven_day: windowUsage(seven?.used_percentage, seven?.resets_at),
  };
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
      if (w) weekly = windowUsage(w.used_percent, w.resets_at);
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

export function displayWindow(w) {
  if (!w) return "unknown";
  if (w.resets_at === null) return `${w.used_percentage}%`;
  return `${w.used_percentage}% (resets ${new Date(w.resets_at * 1000).toISOString()})`;
}

export async function printLimits(json = false) {
  const claude = claudeLimits();
  const weekly = await codexWeekly();
  const models = newestModels();
  if (json) {
    console.log(JSON.stringify({ claude, codex: { weekly, models } }));
    return;
  }
  console.log(
    `Claude five-hour: ${displayWindow(claude.five_hour)}\nClaude seven-day: ${displayWindow(claude.seven_day)}`,
  );
  console.log(
    `Codex weekly: ${displayWindow(weekly)}\nCodex models: Sol ${models.sol ?? "unknown"}, Astra ${models.astra ?? "unknown"}`,
  );
}

if (import.meta.main) await printLimits(process.argv.includes("--json"));
