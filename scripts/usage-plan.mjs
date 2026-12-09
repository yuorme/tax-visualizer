// Deterministic quota planning from usage history: per-5h-window burn, spend-down, dynamic review
// reserves, per-window pacing, the Claude orchestrator floor and pool allocation order. Pure functions only;
// scripts/limits.mjs supplies the readings, history archive and measured job log.
import fs from "node:fs";

export const windowSec = 5 * 3600;
const dayHours = 24;
const archiveAgeSec = 14 * 86400;
const maxArchiveEntries = 80;
const jobLookbackSec = 7 * 86400;
const minActiveWindows = 3;
const minReviewsForRate = 3;
const minLogSpanHours = 24;
const activeBurnThreshold = 0.5;
const minWindowsLeft = 1;

// Defaults used until the history and job log hold enough measurements. Percentages are of each pool's weekly
// window unless named _5h. Plan sizes are monthly USD and only weight pools against each other.
export const planDefaults = {
  pools: {
    codex: {
      weekly_key: "codex_weekly",
      plan_usd: 200,
      burn_per_active_window: 8,
      active_share: 0.6,
      reviews_per_day: 1.2,
      review_cost: 2,
      job_cost: 6,
    },
    claude: {
      weekly_key: "claude_seven_day",
      plan_usd: 20,
      burn_per_active_window: 4,
      active_share: 0.6,
      reviews_per_day: 0,
      review_cost: 3,
      job_cost: 4,
    },
    gemini: {
      weekly_key: "gemini_seven_day",
      plan_usd: 20,
      burn_per_active_window: 10,
      active_share: 0.5,
      reviews_per_day: 0,
      review_cost: 4,
      job_cost: 8,
    },
  },
  claude: { orchestrator_5h: 25, orchestrator_margin_5h: 5, safety_5h: 95, job_cost_5h: 10 },
};

export const freeResetRules = {
  claude: "restores usage without moving the weekly reset; use when blocked",
  codex: "moves the weekly reset to 7 days from use; use only near 0 remaining before a sustained work block",
  gemini: "anchor behaviour unverified; use when blocked and re-read reset_time",
};

const round = (value, digits = 2) => (value === null ? null : Math.round(value * 10 ** digits) / 10 ** digits);

export function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

// Weekly usage at time t, interpolated linearly between observations; null outside the observed span.
export function usageAt(samples, t) {
  if (!samples.length || t < samples[0].at || t > samples.at(-1).at) return null;
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1];
    const b = samples[i];
    if (t <= b.at) return b.at === a.at ? b.used : a.used + ((b.used - a.used) * (t - a.at)) / (b.at - a.at);
  }
  return samples.at(-1).used;
}

// Burn per 5h slot of one weekly window, slots anchored on its reset time. A slot counts only when the
// observations bracket it; a rise inside a gap longer than one window cannot be placed, so the slot is marked gap.
export function slotBurns(samples, resetsAt, { maxGapSec = windowSec } = {}) {
  if (!Number.isFinite(resetsAt) || samples.length < 2) return [];
  const first = samples[0].at;
  const last = samples.at(-1).at;
  const slots = [];
  for (let k = Math.ceil((resetsAt - last) / windowSec); ; k++) {
    const end = resetsAt - k * windowSec;
    const start = end - windowSec;
    if (start < first) break;
    if (end > last) continue;
    let gap = false;
    for (let i = 1; i < samples.length; i++) {
      const a = samples[i - 1];
      const b = samples[i];
      if (b.at <= start || a.at >= end) continue;
      if (b.used > a.used && b.at - a.at > maxGapSec) gap = true;
    }
    const burn = Math.max(0, usageAt(samples, end) - usageAt(samples, start));
    slots.push({ start, end, burn: round(burn, 3), gap });
  }
  return slots.reverse();
}

// Merge fresh slots into the archive by start time, so completed windows survive weekly resets.
export function mergeArchive(archive, fresh, nowSec, keyField = "start") {
  const byKey = new Map();
  for (const entry of Array.isArray(archive) ? archive : []) {
    if (entry && Number.isFinite(entry[keyField])) byKey.set(entry[keyField], entry);
  }
  for (const entry of fresh) byKey.set(entry[keyField], entry);
  return [...byKey.values()]
    .filter(entry => entry[keyField] >= nowSec - archiveAgeSec)
    .sort((a, b) => a[keyField] - b[keyField])
    .slice(-maxArchiveEntries);
}

export function windowBurnStats(slots, defaults) {
  const usable = slots.filter(slot => !slot.gap);
  const active = usable.filter(slot => slot.burn >= activeBurnThreshold);
  if (active.length < minActiveWindows) {
    return {
      burn_per_active_window: defaults.burn_per_active_window,
      active_share: defaults.active_share,
      windows_measured: active.length,
      source: "default",
    };
  }
  return {
    burn_per_active_window: median(active.map(slot => slot.burn)),
    active_share: active.length / usable.length,
    windows_measured: active.length,
    source: "history",
  };
}

export function parseJobs(text) {
  const jobs = [];
  for (const line of String(text ?? "").split("\n")) {
    if (!line.trim()) continue;
    try {
      const job = JSON.parse(line);
      if (job && typeof job === "object" && Number.isFinite(job.at) && typeof job.pool === "string") jobs.push(job);
    } catch {
      // Skip a partly written line.
    }
  }
  return jobs;
}

export function readJobs(path) {
  try {
    return parseJobs(fs.readFileSync(path, "utf8"));
  } catch {
    return [];
  }
}

export const jobKinds = ["review", "code", "fix", "data", "plan"];
export const jobPools = ["claude", "codex", "gemini"];

export function validateJob(job, nowSec) {
  if (!job || typeof job !== "object") throw new Error("Job must be a JSON object.");
  if (!jobPools.includes(job.pool)) throw new Error(`Job pool must be one of ${jobPools.join(", ")}.`);
  if (!jobKinds.includes(job.kind)) throw new Error(`Job kind must be one of ${jobKinds.join(", ")}.`);
  if (typeof job.model !== "string" || !job.model) throw new Error("Job model is required.");
  for (const field of ["tokens", "pct_week", "pct_5h"]) {
    if (job[field] !== undefined && !(Number.isFinite(job[field]) && job[field] >= 0)) {
      throw new Error(`Job ${field} must be a nonnegative number.`);
    }
  }
  return { at: Number.isFinite(job.at) ? job.at : nowSec, ...job, effort: job.effort ?? null };
}

export function reviewStats(jobs, pool, nowSec, defaults) {
  const recent = jobs.filter(job => job.at <= nowSec && job.at >= nowSec - jobLookbackSec);
  const reviews = recent.filter(job => job.pool === pool && job.kind === "review");
  const costs = reviews.map(job => job.pct_week).filter(Number.isFinite);
  const logStart = Math.min(...recent.map(job => job.at));
  const spanHours = Number.isFinite(logStart) ? (nowSec - logStart) / 3600 : 0;
  const rateMeasured = reviews.length >= minReviewsForRate && spanHours >= minLogSpanHours;
  return {
    reviews_per_day: rateMeasured ? (reviews.length / spanHours) * dayHours : defaults.reviews_per_day,
    review_cost: costs.length ? median(costs) : defaults.review_cost,
    rate_source: rateMeasured ? "log" : "default",
    cost_source: costs.length ? "log" : "default",
  };
}

export function jobCost(jobs, pool, nowSec, fallback) {
  const costs = jobs
    .filter(job => job.pool === pool && job.kind !== "review" && job.at >= nowSec - jobLookbackSec)
    .map(job => job.pct_week)
    .filter(Number.isFinite);
  return costs.length ? median(costs) : fallback;
}

// Review reserve: reviews expected before reset at the measured rate and cost, plus one review of margin.
export function reviewReserve({ remaining, hoursToReset, reviewsPerDay, reviewCost }) {
  if (remaining === null || hoursToReset === null) return null;
  const expected = (reviewsPerDay * hoursToReset) / dayHours;
  return Math.min(remaining, expected * reviewCost + (reviewsPerDay > 0 ? reviewCost : 0));
}

// Free resets from the user's inventory. One that keeps the weekly anchor and expires before the weekly reset
// is a full window of quota that expires unused unless work is scheduled for it.
export function freeResetPlan({ entries = [], pool, resetsAt, nowSec, remaining, reviewCost, fiveHourUsed, safety5h }) {
  const own = entries.filter(entry => entry.provider === pool && entry.remaining > 0);
  const count = own.reduce((sum, entry) => sum + entry.remaining, 0);
  if (!count) return { free_resets: 0, free_reset_capacity: 0, use_free_reset_now: false };
  const expiries = own.map(entry => entry.expires_at).filter(Number.isFinite);
  const expiresAt = expiries.length ? Math.min(...expiries) : null;
  const anchor = own[0].anchor_effect;
  const expiring = own
    .filter(entry => entry.anchor_effect !== "re-anchors")
    .filter(entry => entry.expires_at !== null && (resetsAt === null || entry.expires_at <= resetsAt))
    .reduce((sum, entry) => sum + entry.remaining, 0);
  const blocked = remaining <= 0 || (Number.isFinite(fiveHourUsed) && fiveHourUsed >= safety5h);
  const useNow =
    anchor === "re-anchors" ? remaining < reviewCost && resetsAt !== null && resetsAt - nowSec >= 86400 : blocked;
  return {
    free_resets: count,
    free_reset_expires_at: expiresAt,
    free_reset_anchor: anchor,
    free_reset_capacity: expiring * 100,
    use_free_reset_now: useNow,
  };
}

export function poolPlan({
  pool,
  weekly,
  samples = [],
  archive = [],
  jobs = [],
  nowSec,
  defaults,
  freeResets = [],
  fiveHour = null,
  safety5h = planDefaults.claude.safety_5h,
}) {
  if (!weekly) return { pool, known: false };
  const used = weekly.used_percentage;
  const remaining = Math.max(0, 100 - used);
  const hoursToReset = weekly.resets_at === null ? null : Math.max(0, (weekly.resets_at - nowSec) / 3600);
  const stats = windowBurnStats(archive, defaults);
  const review = reviewStats(jobs, pool, nowSec, defaults);
  const cost = jobCost(jobs, pool, nowSec, defaults.job_cost);
  const resets = freeResetPlan({
    entries: freeResets,
    pool,
    resetsAt: weekly.resets_at,
    nowSec,
    remaining,
    reviewCost: review.review_cost,
    fiveHourUsed: fiveHour?.used_percentage,
    safety5h,
  });
  const base = {
    pool,
    known: true,
    used,
    remaining,
    plan_usd: defaults.plan_usd,
    ...stats,
    ...review,
    job_cost: cost,
    free_reset_rule: freeResetRules[pool],
    ...resets,
  };
  if (hoursToReset === null) {
    // Unused window: the reset is anchored at first use, so the full week is ahead.
    return { ...base, hours_to_reset: null, windows_left: null, review_reserve: 0, headroom: remaining };
  }
  const windowsLeft = hoursToReset / 5;
  const expectedBurn = Math.min(remaining, stats.burn_per_active_window * stats.active_share * windowsLeft);
  const reserve = reviewReserve({
    remaining,
    hoursToReset,
    reviewsPerDay: review.reviews_per_day,
    reviewCost: review.review_cost,
  });
  // A free reset that keeps the anchor and expires before the weekly reset adds a window of expiring quota.
  const spendDown = remaining + resets.free_reset_capacity - expectedBurn;
  const headroom = remaining - reserve;
  const expiring = Math.max(0, Math.min(spendDown, headroom + resets.free_reset_capacity));
  const targetPerWindow = (remaining + resets.free_reset_capacity) / Math.max(minWindowsLeft, windowsLeft);
  const slotStart = weekly.resets_at - Math.ceil((weekly.resets_at - nowSec) / windowSec) * windowSec;
  const startUsage = usageAt(samples, slotStart);
  const windowSpent = startUsage === null ? null : Math.max(0, used - startUsage);
  return {
    ...base,
    hours_to_reset: round(hoursToReset),
    windows_left: round(windowsLeft),
    expected_burn: round(expectedBurn),
    projected_at_reset: round(used + expectedBurn),
    spend_down: round(spendDown),
    review_reserve: round(reserve),
    headroom: round(headroom),
    expiring: round(expiring),
    expiring_usd_per_hour: round(((expiring / 100) * defaults.plan_usd) / Math.max(1, hoursToReset), 4),
    target_per_window: round(targetPerWindow),
    window_spent: round(windowSpent),
    window_budget_left: windowSpent === null ? null : round(targetPerWindow - windowSpent),
  };
}

// Orchestrator floor: median Claude 5h peak per completed window minus logged Claude subagent jobs, plus margin.
// Subagents may start while current 5h use + job cost stays under the safety stop minus the floor still needed.
export function claudeFloor({ fiveHour, peaks = [], jobs = [], nowSec, defaults = planDefaults.claude }) {
  const usage = peaks
    .filter(peak => Number.isFinite(peak.resets_at) && peak.resets_at <= nowSec && peak.peak > 0)
    .map(peak => {
      const start = peak.resets_at - windowSec;
      const subagents = jobs
        .filter(job => job.pool === "claude" && job.at >= start && job.at < peak.resets_at)
        .reduce((sum, job) => sum + (Number.isFinite(job.pct_5h) ? job.pct_5h : 0), 0);
      return Math.max(0, peak.peak - subagents);
    });
  const measured = usage.length >= minActiveWindows;
  const orchestrator = measured ? median(usage) : defaults.orchestrator_5h;
  const floor = Math.min(defaults.safety_5h, orchestrator + defaults.orchestrator_margin_5h);
  const jobCost5h = jobs
    .filter(job => job.pool === "claude" && job.kind !== "review" && Number.isFinite(job.pct_5h))
    .map(job => job.pct_5h);
  const result = {
    orchestrator_5h: round(orchestrator),
    floor_5h: round(floor),
    source: measured ? "history" : "default",
    windows_measured: usage.length,
    safety_5h: defaults.safety_5h,
    job_cost_5h: jobCost5h.length ? median(jobCost5h) : defaults.job_cost_5h,
  };
  if (!fiveHour || fiveHour.resets_at === null) return { ...result, job_ceiling_5h: null, room_5h: null };
  const fractionLeft = Math.min(1, Math.max(0, (fiveHour.resets_at - nowSec) / windowSec));
  const ceiling = defaults.safety_5h - floor * fractionLeft;
  return {
    ...result,
    job_ceiling_5h: round(ceiling),
    room_5h: round(ceiling - fiveHour.used_percentage),
  };
}

function hasCapacity(plan, pool, kind, claude) {
  const entry = plan[pool];
  if (!entry?.known) return false;
  const cost = kind === "review" ? entry.review_cost : entry.job_cost;
  if (pool === "claude") {
    if (claude?.room_5h === null || claude?.room_5h === undefined || claude.room_5h < claude.job_cost_5h) return false;
  }
  // Reviews may spend the review reserve; other work keeps it.
  return (kind === "review" ? entry.remaining : entry.headroom) >= cost;
}

// Pool order for one kind of job among the pools AGENTS.md makes eligible. Codex leads whenever it has capacity
// beyond its reserve; the rest follow by expiring quota value per hour to reset, then plan size.
export function allocationOrder(plan, { kind = "code", eligible = jobPools, claude, fiveHour = {} } = {}) {
  const ready = eligible.filter(pool => hasCapacity(plan, pool, kind, claude) && (fiveHour[pool] ?? 0) < 100);
  return ready.sort((a, b) => {
    if (a === "codex") return -1;
    if (b === "codex") return 1;
    const value = pool => plan[pool].expiring_usd_per_hour ?? 0;
    return value(b) - value(a) || plan[b].plan_usd - plan[a].plan_usd;
  });
}
