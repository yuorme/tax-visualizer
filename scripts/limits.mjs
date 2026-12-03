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
  const usage = w => windowUsage(w?.used_percentage, w?.resets_at);
  return { five_hour: usage(data?.five_hour), seven_day: usage(data?.seven_day) };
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

export async function printLimits(json = false) {
  const claude = claudeLimits();
  const weekly = await codexWeekly();
  const models = newestModels();
  if (json) {
    console.log(JSON.stringify({ claude, codex: { weekly, models } }));
    return;
  }
  const display = w => (w ? `${w.used_percentage}% (resets ${new Date(w.resets_at * 1000).toISOString()})` : "unknown");
  console.log(`Claude five-hour: ${display(claude.five_hour)}\nClaude seven-day: ${display(claude.seven_day)}`);
  console.log(
    `Codex weekly: ${display(weekly)}\nCodex models: Sol ${models.sol ?? "unknown"}, Astra ${models.astra ?? "unknown"}`,
  );
}

if (import.meta.main) await printLimits(process.argv.includes("--json"));
