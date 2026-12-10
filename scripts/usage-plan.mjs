// Deterministic quota planning from usage history: per-5h-window burn, spend-down, dynamic review
// reserves, deadline pacing, the Claude orchestrator floor, the pooled worker budget (Codex + Gemini), credit
// vetoes and per-job assignment. Pure functions only; scripts/limits.mjs supplies the readings, history archive
// and measured job log.
import fs from "node:fs";

export const windowSec = 5 * 3600;
const dayHours = 24;
const archiveAgeSec = 14 * 86400;
const maxArchiveEntries = 80;
const lookbackSec = 7 * 86400;
const minActiveWindows = 3;
const minReviewsForRate = 3;
const minLogSpanHours = 24;
const activeBurnThreshold = 0.5;
const minWindowsLeft = 1;
// A free reset is used once its expiry is within one 5h window and the pool has used anything: the orchestrator
// may not look again before it expires, and an expired reset is a full window lost.
const freeResetUseLeadSec = windowSec;
// Expiring pools whose deadlines fall within one window of each other are equally urgent; Codex is the default.
const urgencyTieHours = 5;
// Reset times within this many seconds of each other are one reset seen through jitter.
export const resetToleranceSec = 300;
// Plan prices are monthly; one weekly window is 12/52 of a month.
const weeksPerMonth = 52 / 12;

// Worker pools do the coding and reviewing; Claude orchestrates and takes worker jobs only from spare capacity
// that would otherwise expire.
export const workerPools = ["codex", "gemini"];

// Defaults used until the history and job log hold enough measurements. Weekly costs are % of each pool's weekly
// window; _5h costs are % of its five-hour window. Plan sizes are monthly USD and convert % to plan dollars.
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
      review_cost_5h: 10,
      job_cost_5h: 25,
    },
    claude: {
      weekly_key: "claude_seven_day",
      plan_usd: 20,
      burn_per_active_window: 4,
      active_share: 0.6,
      reviews_per_day: 0,
      review_cost: 3,
      job_cost: 4,
      review_cost_5h: 10,
      job_cost_5h: 10,
    },
    gemini: {
      weekly_key: "gemini_seven_day",
      plan_usd: 20,
      burn_per_active_window: 10,
      active_share: 0.5,
      reviews_per_day: 0,
      review_cost: 4,
      job_cost: 8,
      review_cost_5h: 20,
      job_cost_5h: 30,
    },
  },
  claude: { orchestrator_5h: 25, orchestrator_margin_5h: 5, safety_5h: 95 },
};

export const freeResetRules = {
  claude: "restores usage without moving the weekly reset; counted as capacity when it expires before the reset",
  codex: "moves the weekly reset to 7 days from use; use only near 0 remaining before a sustained work block",
  gemini: "anchor behaviour unverified; use when blocked and re-read reset_time",
};

const round = (value, digits = 2) =>
  value === null || value === undefined ? null : Math.round(value * 10 ** digits) / 10 ** digits;

// Usage, job costs and every charge are settled to a millionth of a point, and dollar headroom is compared at the
// same precision, so floating-point residue left by fractional costs is never quota (99.8% used plus a 0.2-point
// job is a full window) and never hides quota (three 0.1-point jobs fit in 0.3 points).
const settle = value => Math.round(value * 1e6) / 1e6;

export const usdPerPct = planUsd => planUsd / weeksPerMonth / 100;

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

// Merge fresh entries into the archive by key, so completed windows survive weekly resets. Keys within
// `tolerance` seconds of an archived key are the same window seen through reset-time jitter: the archived key is
// kept and `combine(archived, fresh)` decides the stored entry.
export function mergeArchive(
  archive,
  fresh,
  nowSec,
  keyField = "start",
  { tolerance = 0, combine = (_old, entry) => entry } = {},
) {
  const entries = [];
  for (const entry of Array.isArray(archive) ? archive : []) {
    if (entry && Number.isFinite(entry[keyField])) entries.push(entry);
  }
  for (const entry of fresh) {
    const i = entries.findIndex(old => Math.abs(old[keyField] - entry[keyField]) <= tolerance);
    if (i < 0) entries.push(entry);
    else entries[i] = { ...combine(entries[i], entry), [keyField]: entries[i][keyField] };
  }
  return entries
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
// Reviews, planner runs and coding work (code, fix, data) are measured and charged apart.
const jobGroup = kind => (kind === "review" || kind === "plan" ? kind : "code");
// Coding work is paced against each worker's window budget; reviews and planner runs are not.
const isPaced = kind => jobGroup(kind) === "code";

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

const recentJobs = (jobs, nowSec) => jobs.filter(job => job.at <= nowSec && job.at >= nowSec - lookbackSec);

export function reviewStats(jobs, pool, nowSec, defaults) {
  const recent = recentJobs(jobs, nowSec);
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

// Median logged cost of one group of jobs on one pool over the last seven days, or the fallback. `field` is
// pct_week (weekly window) or pct_5h (five-hour window); `group` is review, plan or code (code, fix and data).
export function jobCost(jobs, pool, nowSec, fallback, { field = "pct_week", group = "code" } = {}) {
  const costs = recentJobs(jobs, nowSec)
    .filter(job => job.pool === pool && jobGroup(job.kind) === group)
    .map(job => job[field])
    .filter(Number.isFinite);
  return costs.length ? median(costs) : fallback;
}

// Review need: reviews expected before reset at the measured rate and cost, plus one review of margin. Uncapped,
// so the worker pool can hold one member's need in another member's quota.
export function reviewNeed({ hoursToReset, reviewsPerDay, reviewCost }) {
  if (hoursToReset === null) return null;
  return ((reviewsPerDay * hoursToReset) / dayHours) * reviewCost + (reviewsPerDay > 0 ? reviewCost : 0);
}

// Review reserve: the review need this pool's own quota can hold.
export function reviewReserve({ remaining, hoursToReset, reviewsPerDay, reviewCost }) {
  if (remaining === null || hoursToReset === null) return null;
  return Math.min(remaining, reviewNeed({ hoursToReset, reviewsPerDay, reviewCost }));
}

// Pacing against every deadline: each anchor-keeping free reset must find the current budget spent by its expiry
// (cumulative budget remaining + 100 per earlier reset), and everything must be spent by the weekly reset. The
// rate is the highest of those requirements, floored at one window per deadline. Returns weekly % per hour.
export function pacingRate({ remaining, hoursToReset, expiryHours = [] }) {
  const minHours = minWindowsLeft * (windowSec / 3600);
  let cumulative = remaining;
  let rate = 0;
  for (const hours of [...expiryHours].sort((a, b) => a - b)) {
    rate = Math.max(rate, cumulative / Math.max(minHours, hours));
    cumulative += 100;
  }
  return Math.max(rate, cumulative / Math.max(minHours, hoursToReset));
}

// Quota at risk at each deadline at the pool's typical pace: every counted free-reset expiry, then the weekly
// reset. Budgets run in sequence (remaining, then 100 per reset); what one budget leaves unspent at its deadline
// is lost there, and a shortfall is covered from the next budget. The first budget keeps the review reserve and
// the last is capped like spend-down.
export function quotaAtRisk({ remaining, headroom, burnPerHour, hoursToReset, expiryHours = [] }) {
  const deadlines = [...expiryHours].sort((a, b) => a - b);
  const result = [];
  let budget = remaining;
  let cap = headroom;
  let shortfall = 0;
  let previous = 0;
  for (const hours of [...deadlines, hoursToReset]) {
    const left = budget - shortfall - burnPerHour * Math.max(0, hours - previous);
    result.push({ hours: round(hours), at_risk: round(Math.max(0, Math.min(left, cap))) });
    shortfall = Math.max(0, -left);
    previous = Math.max(previous, hours);
    budget = 100;
    cap = 100;
  }
  return result;
}

// The first deadline whose quota at risk covers a job of `cost` weekly points: the deadline that job saves.
export function jobDeadline(entry, cost) {
  const found = (entry?.expiring_deadlines ?? []).find(d => d.at_risk > 0 && d.at_risk >= cost);
  return found ? found.hours : null;
}

// Free resets from the user's inventory, evaluated per entry. Only an anchor-keeping reset that expires before
// the weekly reset adds capacity (a full window). A re-anchoring reset (Codex) never does; an unknown anchor adds
// none until verified. A reset is used when the weekly window cannot fit a review, or when it is about to expire
// with anything used. A five-hour stop alone never spends a weekly reset: that window comes back within hours.
export function freeResetPlan({ entries = [], pool, resetsAt, nowSec, remaining, reviewCost }) {
  const own = entries
    .filter(entry => entry.provider === pool && entry.remaining > 0)
    .filter(entry => entry.expires_at === null || entry.expires_at > nowSec)
    .sort((a, b) => (a.expires_at ?? Infinity) - (b.expires_at ?? Infinity));
  const count = own.reduce((sum, entry) => sum + entry.remaining, 0);
  if (!count) return { free_resets: 0, free_reset_capacity: 0, free_reset_expiries: [], use_free_reset_now: false };
  const counted = own.filter(
    entry =>
      entry.anchor_effect === "keeps" &&
      entry.expires_at !== null &&
      (resetsAt === null || entry.expires_at <= resetsAt),
  );
  const expiries = counted.flatMap(entry => Array(entry.remaining).fill(entry.expires_at));
  const used = 100 - remaining;
  const exhausted = remaining < reviewCost;
  const useNow = own.some(entry => {
    const imminent = entry.expires_at !== null && entry.expires_at - nowSec <= freeResetUseLeadSec && used > 0;
    if (imminent) return true;
    if (entry.anchor_effect === "re-anchors") {
      return exhausted && resetsAt !== null && resetsAt - nowSec >= 86400;
    }
    return exhausted;
  });
  return {
    free_resets: count,
    free_reset_expires_at: own[0].expires_at,
    free_reset_anchors: [...new Set(own.map(entry => entry.anchor_effect))],
    free_reset_capacity: expiries.length * 100,
    free_reset_expiries: expiries,
    use_free_reset_now: useNow,
  };
}

// Credit veto: purchased credits are never planned. Any window at 100%, a provider flag that it is drawing, or a
// falling credit balance means new work there would draw on them.
export function creditVeto({ credits, weeklyUsed, fiveHourUsed }) {
  if (credits?.drawing === true) return "drawing credits";
  if (Number.isFinite(credits?.spent_in_session) && credits.spent_in_session > 0) return "credit balance falling";
  if (weeklyUsed >= 100) return "weekly window at 100%";
  if (Number.isFinite(fiveHourUsed) && fiveHourUsed >= 100) return "five-hour window at 100%";
  return null;
}

// The window whose reset lifts a credit veto: weekly at 100%, else five-hour at 100%, else (a falling balance
// with no window full) whichever window resets next.
function vetoWindow(entry) {
  if (entry.used >= 100) return "weekly";
  if (Number.isFinite(entry.five_hour_used) && entry.five_hour_used >= 100) return "five_hour";
  return "next";
}

// The reset the current 5h slots are anchored on: the first reading of this window, when the latest reading is
// the same reset seen through jitter. Matches the archive's anchor in scripts/limits.mjs.
function canonicalReset(samples, resetsAt) {
  const first = samples.find(
    s => Number.isFinite(s?.resets_at) && Math.abs(s.resets_at - resetsAt) <= resetToleranceSec,
  );
  return first ? first.resets_at : resetsAt;
}

function refreshExpiring(entry, usdPerPctValue) {
  const first = entry.expiring_deadlines.find(d => d.at_risk > 0);
  entry.expiring = first ? first.at_risk : 0;
  entry.deadline_hours = first ? first.hours : null;
  entry.expiring_usd_per_hour = round(first ? (first.at_risk * usdPerPctValue) / Math.max(1, first.hours) : 0, 4);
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
  credits = null,
}) {
  if (!weekly) return { pool, known: false, credit_veto: creditVeto({ credits }) };
  const used = weekly.used_percentage;
  const remaining = Math.max(0, settle(100 - used));
  const hoursToReset = weekly.resets_at === null ? null : Math.max(0, (weekly.resets_at - nowSec) / 3600);
  const stats = windowBurnStats(archive, defaults);
  const review = reviewStats(jobs, pool, nowSec, defaults);
  const fiveHourUsed = fiveHour?.used_percentage ?? null;
  const resets = freeResetPlan({
    entries: freeResets,
    pool,
    resetsAt: weekly.resets_at,
    nowSec,
    remaining,
    reviewCost: review.review_cost,
  });
  const base = {
    pool,
    known: true,
    worker: workerPools.includes(pool),
    used,
    remaining,
    weekly_resets_at: weekly.resets_at,
    plan_usd: defaults.plan_usd,
    usd_per_pct: round(usdPerPct(defaults.plan_usd), 4),
    ...stats,
    ...review,
    job_cost: jobCost(jobs, pool, nowSec, defaults.job_cost),
    review_cost_5h: jobCost(jobs, pool, nowSec, defaults.review_cost_5h, { field: "pct_5h", group: "review" }),
    job_cost_5h: jobCost(jobs, pool, nowSec, defaults.job_cost_5h, { field: "pct_5h" }),
    // Planner runs are measured on their own; until logged they cost what a review costs.
    plan_cost: jobCost(jobs, pool, nowSec, review.review_cost, { group: "plan" }),
    five_hour_used: fiveHourUsed,
    five_hour_resets_at: fiveHour?.resets_at ?? null,
    credit_veto: creditVeto({ credits, weeklyUsed: used, fiveHourUsed }),
    free_reset_rule: freeResetRules[pool],
    ...resets,
  };
  base.plan_cost_5h = jobCost(jobs, pool, nowSec, base.review_cost_5h, { field: "pct_5h", group: "plan" });
  if (hoursToReset === null) {
    // Unused window: the reset is anchored at first use, so the full week is ahead.
    return {
      ...base,
      hours_to_reset: null,
      windows_left: null,
      review_need: 0,
      review_reserve: 0,
      headroom: remaining,
      spend_down: 0,
      expiring: 0,
      expiring_deadlines: [],
      deadline_hours: null,
      expiring_usd_per_hour: 0,
      window_budget_left: null,
      window_ends_at: null,
    };
  }
  const windowsLeft = hoursToReset / 5;
  const capacity = resets.free_reset_capacity;
  const burnPerHour = (stats.burn_per_active_window * stats.active_share) / (windowSec / 3600);
  // Uncapped: a value above `remaining` means the pool runs dry before reset at its typical pace.
  const expectedBurn = burnPerHour * hoursToReset;
  const need = reviewNeed({ hoursToReset, reviewsPerDay: review.reviews_per_day, reviewCost: review.review_cost });
  const reserve = Math.min(remaining, need);
  const spendDown = remaining + capacity - expectedBurn;
  const headroom = remaining - reserve;
  const expiryHours = resets.free_reset_expiries.map(at => Math.max(0, (at - nowSec) / 3600));
  const deadlines = quotaAtRisk({ remaining, headroom, burnPerHour, hoursToReset, expiryHours });
  // Pace from the start of the current slot so this window's spend is charged once; slots hang off the window's
  // canonical reset so reset-time jitter cannot move the slot start.
  const anchor = canonicalReset(samples, weekly.resets_at);
  const slotStart = anchor - Math.ceil((anchor - nowSec) / windowSec) * windowSec;
  const startUsage = usageAt(samples, slotStart);
  const paceFrom = startUsage === null ? nowSec : slotStart;
  const paceRemaining = startUsage === null ? remaining : Math.max(0, 100 - startUsage);
  const rate = pacingRate({
    remaining: paceRemaining,
    hoursToReset: (anchor - paceFrom) / 3600,
    expiryHours: resets.free_reset_expiries.map(at => Math.max(0, (at - paceFrom) / 3600)),
  });
  const targetPerWindow = rate * (windowSec / 3600);
  const windowSpent = startUsage === null ? null : Math.max(0, used - startUsage);
  const entry = {
    ...base,
    hours_to_reset: round(hoursToReset),
    windows_left: round(windowsLeft),
    expected_burn: round(expectedBurn),
    // A weekly projection from default burn would be a guess: report none until history is measured.
    projected_at_reset: stats.source === "history" ? round(used + expectedBurn) : null,
    spend_down: round(spendDown),
    review_need: round(need),
    review_reserve: round(reserve),
    headroom: round(headroom),
    expiring_deadlines: deadlines,
    target_per_window: round(targetPerWindow),
    // Hours the current remaining quota should last at the paced rate: with one anchor-keeping free reset
    // and an unused window this is half the time to reset.
    pacing_hours: rate > 0 ? round(remaining / rate) : null,
    window_spent: round(windowSpent),
    window_budget_left: windowSpent === null ? null : round(targetPerWindow - windowSpent),
    window_ends_at: slotStart + windowSec,
  };
  refreshExpiring(entry, usdPerPct(defaults.plan_usd));
  return entry;
}

// The worker pool (Codex + Gemini) planned as one budget in plan dollars: weekly % × monthly plan USD × 12/52.
// Members are the known worker pools without a credit veto. The review reserve is pooled: the members' summed
// review need, held in whatever the pool has left, so one member's quota may hold another's reviews. Each
// provider's own windows still gate admission.

// The worker pool's totals in plan dollars, unrounded: admission compares these; only the report rounds them.
function workerTotals(pools, names = workerPools) {
  const members = names.filter(name => pools[name]?.known && !pools[name].credit_veto);
  // A worker vetoed only until its five-hour reset returns within the week: its review demand stays in the reserve.
  // Its quota is not spendable now, so the members hold whatever part of its need its own quota cannot.
  const returning = names.filter(
    name => pools[name]?.known && pools[name].credit_veto && vetoWindow(pools[name]) === "five_hour",
  );
  const sum = field => members.reduce((total, name) => total + (pools[name][field] ?? 0) * pools[name].usd_per_pct, 0);
  const remaining = sum("remaining");
  // A returning worker's own quota holds what it can of its reviews; the members hold the rest.
  const shortfall = returning.reduce(
    (total, name) =>
      total + Math.max(0, (pools[name].review_need ?? 0) - pools[name].remaining) * pools[name].usd_per_pct,
    0,
  );
  const need = sum("review_need") + shortfall;
  const reserve = Math.min(remaining, need);
  return { members, sum, remaining, need, reserve, headroom: remaining - reserve };
}

export function workerPool(pools, names = workerPools) {
  const { members, sum, remaining, need, reserve, headroom } = workerTotals(pools, names);
  const paced = members.length > 0 && members.every(name => Number.isFinite(pools[name].window_budget_left));
  return {
    members,
    unit: "plan_usd",
    remaining_usd: round(remaining),
    budget_usd: round(remaining + sum("free_reset_capacity")),
    expected_burn_usd: round(sum("expected_burn")),
    spend_down_usd: round(sum("spend_down")),
    expiring_usd: round(sum("expiring")),
    review_need_usd: round(need),
    review_reserve_usd: round(reserve),
    headroom_usd: round(headroom),
    target_usd_per_window: round(sum("target_per_window")),
    window_budget_left_usd: paced ? round(sum("window_budget_left")) : null,
  };
}

// Orchestrator floor: median Claude 5h peak per completed window in the last seven days minus logged Claude
// subagent jobs, plus margin. Subagents may start while current 5h use + job cost stays under the safety stop
// minus the floor still needed.
export function claudeFloor({ fiveHour, peaks = [], jobs = [], nowSec, defaults = planDefaults.claude }) {
  const usage = peaks
    .filter(
      peak =>
        Number.isFinite(peak.resets_at) &&
        peak.resets_at <= nowSec &&
        peak.resets_at >= nowSec - lookbackSec &&
        peak.peak > 0,
    )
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
  const result = {
    orchestrator_5h: round(orchestrator),
    floor_5h: round(floor),
    source: measured ? "history" : "default",
    windows_measured: usage.length,
    safety_5h: defaults.safety_5h,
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

// A job's weekly and five-hour cost, settled like the usage it is charged to (a median of two logged costs can
// carry residue of its own).
const jobCosts = (entry, kind) => {
  const group = jobGroup(kind);
  const settled = (week, five) => ({
    week: Number.isFinite(week) ? settle(week) : week,
    five: Number.isFinite(five) ? settle(five) : five,
  });
  if (group === "review") return settled(entry.review_cost, entry.review_cost_5h);
  if (group === "plan") {
    return settled(entry.plan_cost ?? entry.review_cost, entry.plan_cost_5h ?? entry.review_cost_5h);
  }
  return settled(entry.job_cost, entry.job_cost_5h);
};

// Why a pool cannot take one job now and which window's reset lifts it, or null when it can. Checks Claude's
// global stop, the credit veto, the job's cost against every window the pool has, for Claude the orchestrator
// floor and spare capacity, and for workers the pooled review reserve and the current window's pacing budget.
function blockInfo(plan, pool, kind) {
  const entry = plan.pools[pool];
  if (plan.stop) return { reason: plan.stop.reason, window: "stop" };
  if (!entry?.known) return { reason: "weekly window unknown", window: null };
  if (entry.credit_veto) return { reason: entry.credit_veto, window: vetoWindow(entry) };
  const cost = jobCosts(entry, kind);
  // Hard caps apply to the charged state too: a window that earlier jobs in the batch fill admits nothing more,
  // even a job whose logged cost there is zero.
  if (entry.remaining <= 0 || entry.remaining < cost.week) {
    return { reason: "weekly window cannot fit the job", window: "weekly" };
  }
  if (pool === "claude") {
    const room = plan.claude_orchestrator?.room_5h;
    if (room === null || room === undefined) return { reason: "Claude five-hour unknown", window: null };
    if (room <= 0 || room < cost.five) {
      return { reason: "Claude five-hour room is kept for the orchestrator", window: "five_hour" };
    }
    // Planner runs are orchestration; worker jobs only use Claude quota that would otherwise expire.
    if (kind !== "plan" && jobDeadline(entry, cost.week) === null) {
      return { reason: "no spare Claude quota that would expire", window: "weekly" };
    }
    return null;
  }
  if (entry.five_hour_used === null) {
    if (pool === "gemini") return { reason: "five-hour window unknown", window: null };
  } else if (entry.five_hour_used >= 100 || entry.five_hour_used + cost.five > 100) {
    return { reason: "five-hour window cannot fit the job", window: "five_hour" };
  }
  // Reviews may spend the pooled review reserve and planner runs are orchestration; other work keeps it.
  if (isPaced(kind) && settle(workerTotals(plan.pools).headroom - cost.week * entry.usd_per_pct) < 0) {
    return { reason: "worker pool review reserve", window: "reserve" };
  }
  // Pacing: coding starts while the current window's paced budget has anything left.
  if (isPaced(kind) && Number.isFinite(entry.window_budget_left) && entry.window_budget_left <= 0) {
    return { reason: "pacing budget for this window is spent", window: "pacing" };
  }
  return null;
}

export function blockReason(plan, pool, kind = "code") {
  return blockInfo(plan, pool, kind)?.reason ?? null;
}

// Pool order for one kind of job among the pools AGENTS.md makes eligible. Pools whose quota at risk covers the
// job come first, by the first deadline the job can save: the earliest such deadline opens a band one window
// wide, ordered workers before Claude and Codex before Gemini, and the next band starts at the earliest deadline
// left. Pools with nothing expiring follow, Codex first. The result does not depend on the order of `eligible`.
export function allocationOrder(plan, { kind = "code", eligible = jobPools } = {}) {
  const rank = pool => ["codex", "gemini", "claude"].indexOf(pool);
  const byRank = (a, b) => rank(a) - rank(b);
  const ready = [...new Set(eligible)].filter(pool => blockReason(plan, pool, kind) === null);
  const deadline = pool => jobDeadline(plan.pools[pool], jobCosts(plan.pools[pool], kind).week);
  let expiring = ready.filter(pool => deadline(pool) !== null);
  const order = [];
  while (expiring.length) {
    const earliest = Math.min(...expiring.map(deadline));
    const band = expiring.filter(pool => deadline(pool) - earliest <= urgencyTieHours).sort(byRank);
    order.push(...band);
    expiring = expiring.filter(pool => !band.includes(pool));
  }
  return [...order, ...ready.filter(pool => deadline(pool) === null).sort(byRank)];
}

// When a blocked pool next gains capacity: the reset of the window that blocks it. Null when the blocking window
// is unknown, so the orchestrator re-reads rather than waiting on a guess.
function nextCapacityAt(plan, pool, kind) {
  const entry = plan.pools[pool];
  const info = blockInfo(plan, pool, kind);
  if (info?.window === "stop") return Number.isFinite(plan.stop.until) ? plan.stop.until : null;
  if (!entry?.known || info === null) return null;
  const finite = value => (Number.isFinite(value) ? value : null);
  const five = finite(pool === "claude" ? plan.claude_five_hour_resets_at : entry.five_hour_resets_at);
  const weekly = finite(entry.weekly_resets_at);
  switch (info.window) {
    case "stop":
      return finite(plan.stop.until);
    case "weekly":
      return weekly;
    case "five_hour":
      return five;
    case "pacing":
      return finite(entry.window_ends_at);
    case "reserve":
      return reserveWakeAt(plan);
    case "next": {
      const times = [five, weekly].filter(value => value !== null);
      return times.length ? Math.min(...times) : null;
    }
    default:
      return null;
  }
}

// The pooled reserve frees up at the first reset that adds worker headroom: any worker's weekly reset, or the
// moment a credit-vetoed worker's veto lifts and its quota rejoins the pool.
function reserveWakeAt(plan) {
  const times = workerPools.flatMap(name => {
    const entry = plan.pools[name];
    if (!entry?.known) return [];
    const lift = entry.credit_veto ? nextCapacityAt(plan, name, "review") : null;
    return [entry.weekly_resets_at, lift].filter(Number.isFinite);
  });
  return times.length ? Math.min(...times) : null;
}

function charge(plan, pool, kind) {
  const entry = plan.pools[pool];
  const cost = jobCosts(entry, kind);
  entry.remaining = Math.max(0, settle(entry.remaining - cost.week));
  // Only reviews spend the review need; coding never shrinks it.
  if (kind === "review") entry.review_need = Math.max(0, (entry.review_need ?? 0) - cost.week);
  entry.review_reserve = Math.min(entry.review_need ?? 0, entry.remaining);
  entry.headroom = entry.remaining - entry.review_reserve;
  if (Array.isArray(entry.expiring_deadlines)) {
    // Spending now lowers the quota at risk at every later deadline.
    for (const d of entry.expiring_deadlines) d.at_risk = Math.max(0, d.at_risk - cost.week);
    refreshExpiring(entry, entry.usd_per_pct);
  }
  if (Number.isFinite(entry.window_budget_left))
    entry.window_budget_left = settle(entry.window_budget_left - cost.week);
  if (pool === "claude") plan.claude_orchestrator.room_5h = settle(plan.claude_orchestrator.room_5h - cost.five);
  else if (entry.five_hour_used !== null) {
    entry.five_hour_used = settle(entry.five_hour_used + cost.five);
    // A fresh five-hour window is anchored by its first use.
    if (entry.five_hour_resets_at === null && Number.isFinite(plan.now_sec)) {
      entry.five_hour_resets_at = plan.now_sec + windowSec;
    }
  }
  plan.workers = workerPool(plan.pools);
}

// A pending job's kind and the pools it may use. Planner runs are Claude's planner subagent, so only Claude takes
// one whatever pools the entry lists; logged planner runs on other pools still count in measured costs.
function jobSpec(job) {
  const kind = jobKinds.includes(job?.kind) ? job.kind : "code";
  const eligible = Array.isArray(job?.eligible) ? job.eligible.filter(pool => jobPools.includes(pool)) : jobPools;
  return { kind, eligible: kind === "plan" ? eligible.filter(pool => pool === "claude") : eligible };
}

// Batches up to this many later jobs are searched exactly when scoring a placement.
const exactSearchJobs = 6;

// The most of `jobs` that can start from `state`, where a job that some pool can take always starts there. The
// search tries every pool for each flexible job, so a provider-only job later in the batch keeps its slot when
// flexible jobs can go elsewhere. Longer batches are scored greedily, the jobs with the fewest pools first.
function maxStarted(state, jobs) {
  if (!jobs.length) return 0;
  if (jobs.length > exactSearchJobs) {
    const trial = structuredClone(state);
    const specs = jobs.map(jobSpec).sort((a, b) => a.eligible.length - b.eligible.length);
    return specs.filter(({ kind, eligible }) => {
      const pool = allocationOrder(trial, { kind, eligible })[0];
      if (pool) charge(trial, pool, kind);
      return Boolean(pool);
    }).length;
  }
  const [job, ...rest] = jobs;
  const { kind, eligible } = jobSpec(job);
  const order = allocationOrder(state, { kind, eligible });
  if (!order.length) return maxStarted(state, rest);
  let best = 0;
  for (const candidate of order) {
    const trial = structuredClone(state);
    charge(trial, candidate, kind);
    best = Math.max(best, 1 + maxStarted(trial, rest));
    if (best === jobs.length) break;
  }
  return best;
}

function placeJob(state, job, rest) {
  const { kind, eligible } = jobSpec(job);
  const order = allocationOrder(state, { kind, eligible });
  // Among the pools that can take a job, prefer the one that lets the most later jobs start, then (for coding)
  // one that still holds its own review need, so a provider-only review is not stranded; ties keep the order.
  let pool = order[0] ?? null;
  if (order.length > 1) {
    let best = -1;
    for (const candidate of order) {
      const trial = structuredClone(state);
      charge(trial, candidate, kind);
      const started = maxStarted(trial, rest);
      const entry = trial.pools[candidate];
      const keeps = !isPaced(kind) || entry.remaining >= (entry.review_need ?? 0) ? 1 : 0;
      if (started * 2 + keeps > best) {
        best = started * 2 + keeps;
        pool = candidate;
      }
    }
  }
  if (pool) {
    const cost = jobCosts(state.pools[pool], kind);
    charge(state, pool, kind);
    return { id: job?.id ?? null, kind, pool, cost_week: cost.week, cost_5h: cost.five, action: "start now" };
  }
  const times = eligible.map(name => nextCapacityAt(state, name, kind)).filter(Number.isFinite);
  const waitUntil = times.length ? new Date(Math.min(...times) * 1000).toISOString() : null;
  return { id: job?.id ?? null, kind, pool: null, wait_until: waitUntil, action: waitUntil ? "wait" : "hold" };
}

function runJobs(state, jobs) {
  return jobs.map((job, i) => placeJob(state, job, jobs.slice(i + 1)));
}

// Assign pending jobs in order, charging each job's cost to every window of its pool before the next one. The
// planner's own run is charged first. jobs: [{ id, kind, eligible?: pools }]. A job no pool can take gets the
// earliest time an eligible pool frees up.
export function assignJobs(plan, jobs = [], { planner = plan.planner } = {}) {
  const state = structuredClone(plan);
  if (jobPools.includes(planner) && blockReason(state, planner, "plan") === null) {
    charge(state, planner, "plan");
  }
  return runJobs(state, jobs);
}

// The planner is Claude's planner subagent on Haiku (Sonnet when Haiku is unavailable); `direct` means the
// orchestrator applies the plan itself.
export const plannerModels = { claude: "haiku", fallback: "sonnet" };

// Which planner runs: Claude's planner subagent when the orchestrator floor, weekly window and credit state allow,
// else direct. With pending jobs, a planner run that would hold back any job that starts on the direct path is
// skipped: the orchestrator goes direct rather than stall ready work.
export function plannerChoice(plan, jobs = []) {
  if (blockReason(plan, "claude", "plan") !== null) return "direct";
  if (!jobs.length) return "claude";
  const direct = assignJobs(plan, jobs, { planner: "direct" });
  const delegated = assignJobs(plan, jobs, { planner: "claude" });
  return direct.every((a, i) => !a.pool || delegated[i].pool) ? "claude" : "direct";
}

// CLAUDE.md's global stop: at Claude five-hour 100% (extra usage) nothing new starts on any pool; from the 95%
// safety stop, merges and finished results only. Both lift at the five-hour reset.
export function claudeStop({ fiveHourUsed, resetsAt, safety = planDefaults.claude.safety_5h }) {
  if (!Number.isFinite(fiveHourUsed)) return null;
  const until = Number.isFinite(resetsAt) ? resetsAt : null;
  if (fiveHourUsed >= 100)
    return { reason: "Claude five-hour at 100% (extra usage): start nothing on any pool", until };
  if (fiveHourUsed >= safety) {
    return { reason: "Claude five-hour at the 95% stop: merges and finished results only", until };
  }
  return null;
}

// The stop when the current Claude five-hour reading is unknown: the last observation, however old, still holds
// until its reset. Only a valid newer reading (which the caller passes as the current one) or the reset lifts it.
export function lastReadingStop(last, nowSec) {
  if (!last || !Number.isFinite(last.resets_at) || !(last.resets_at > nowSec)) return null;
  const stop = claudeStop({ fiveHourUsed: last.used_percentage, resetsAt: last.resets_at });
  if (!stop) return null;
  const age = Number.isFinite(last.age_minutes) ? `${last.age_minutes} min old` : "of unknown age";
  return { ...stop, reason: `${stop.reason} (last reading ${age}; holds until reset or a valid newer reading)` };
}

export function buildPoolsPlan({
  pools,
  claude_orchestrator,
  claude_five_hour_resets_at = null,
  claude_five_hour_used = null,
  claude_last_five_hour = null,
  now_sec = null,
  jobs = [],
}) {
  const plan = { pools, claude_orchestrator, claude_five_hour_resets_at, now_sec };
  const stop =
    claude_five_hour_used === null
      ? lastReadingStop(claude_last_five_hour, now_sec)
      : claudeStop({ fiveHourUsed: claude_five_hour_used, resetsAt: claude_five_hour_resets_at });
  if (stop) plan.stop = stop;
  plan.workers = workerPool(pools);
  plan.vetoes = Object.fromEntries(
    Object.entries(pools)
      .filter(([, entry]) => entry.credit_veto)
      .map(([pool, entry]) => [pool, entry.credit_veto]),
  );
  plan.order = { code: allocationOrder(plan, { kind: "code" }), review: allocationOrder(plan, { kind: "review" }) };
  plan.planner = plannerChoice(plan, jobs);
  plan.planner_model = plan.planner === "claude" ? plannerModels.claude : null;
  if (jobs.length) plan.assignments = assignJobs(plan, jobs);
  return plan;
}
