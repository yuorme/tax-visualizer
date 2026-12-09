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
// Reviews and planner runs are light jobs; the rest cost a coding job.
const isLight = kind => kind === "review" || kind === "plan";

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

// Median logged cost of one kind of job on one pool over the last seven days, or the fallback. `field` is
// pct_week (weekly window) or pct_5h (five-hour window); review selects reviews, otherwise every other kind.
export function jobCost(jobs, pool, nowSec, fallback, { field = "pct_week", review = false } = {}) {
  const costs = recentJobs(jobs, nowSec)
    .filter(job => job.pool === pool && (job.kind === "review") === review)
    .map(job => job[field])
    .filter(Number.isFinite);
  return costs.length ? median(costs) : fallback;
}

// Review reserve: reviews expected before reset at the measured rate and cost, plus one review of margin.
export function reviewReserve({ remaining, hoursToReset, reviewsPerDay, reviewCost }) {
  if (remaining === null || hoursToReset === null) return null;
  const expected = (reviewsPerDay * hoursToReset) / dayHours;
  return Math.min(remaining, expected * reviewCost + (reviewsPerDay > 0 ? reviewCost : 0));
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

// Free resets from the user's inventory, evaluated per entry. Only an anchor-keeping reset that expires before
// the weekly reset adds capacity (a full window). A re-anchoring reset (Codex) never does; an unknown anchor adds
// none until verified. Any reset is used when the pool is blocked, or when it is about to expire unused.
export function freeResetPlan({ entries = [], pool, resetsAt, nowSec, remaining, reviewCost, fiveHourUsed, safety5h }) {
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
  const blocked = remaining <= 0 || (Number.isFinite(fiveHourUsed) && fiveHourUsed >= safety5h);
  const useNow = own.some(entry => {
    const imminent = entry.expires_at !== null && entry.expires_at - nowSec <= freeResetUseLeadSec && used > 0;
    if (imminent) return true;
    if (entry.anchor_effect === "re-anchors") {
      return remaining < reviewCost && resetsAt !== null && resetsAt - nowSec >= 86400;
    }
    return blocked;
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
  safety5h = planDefaults.claude.safety_5h,
}) {
  if (!weekly) return { pool, known: false, credit_veto: creditVeto({ credits }) };
  const used = weekly.used_percentage;
  const remaining = Math.max(0, 100 - used);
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
    fiveHourUsed,
    safety5h,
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
    review_cost_5h: jobCost(jobs, pool, nowSec, defaults.review_cost_5h, { field: "pct_5h", review: true }),
    job_cost_5h: jobCost(jobs, pool, nowSec, defaults.job_cost_5h, { field: "pct_5h" }),
    five_hour_used: fiveHourUsed,
    five_hour_resets_at: fiveHour?.resets_at ?? null,
    credit_veto: creditVeto({ credits, weeklyUsed: used, fiveHourUsed }),
    free_reset_rule: freeResetRules[pool],
    ...resets,
  };
  if (hoursToReset === null) {
    // Unused window: the reset is anchored at first use, so the full week is ahead.
    return {
      ...base,
      hours_to_reset: null,
      windows_left: null,
      review_reserve: 0,
      headroom: remaining,
      spend_down: 0,
      expiring: 0,
      deadline_hours: null,
      expiring_usd_per_hour: 0,
    };
  }
  const windowsLeft = hoursToReset / 5;
  const capacity = resets.free_reset_capacity;
  // Uncapped: a value above `remaining` means the pool runs dry before reset at its typical pace.
  const expectedBurn = stats.burn_per_active_window * stats.active_share * windowsLeft;
  const reserve = reviewReserve({
    remaining,
    hoursToReset,
    reviewsPerDay: review.reviews_per_day,
    reviewCost: review.review_cost,
  });
  const spendDown = remaining + capacity - expectedBurn;
  const headroom = remaining - reserve;
  const expiring = Math.max(0, Math.min(spendDown, headroom + capacity));
  const expiryHours = resets.free_reset_expiries.map(at => Math.max(0, (at - nowSec) / 3600));
  // Unused quota is first lost at the earliest counted free-reset expiry, otherwise at the weekly reset.
  const deadlineHours = expiring > 0 ? Math.min(hoursToReset, ...expiryHours) : null;
  // Pace from the start of the current slot so this window's spend is charged once.
  const slotStart = weekly.resets_at - Math.ceil((weekly.resets_at - nowSec) / windowSec) * windowSec;
  const startUsage = usageAt(samples, slotStart);
  const paceFrom = startUsage === null ? nowSec : slotStart;
  const paceRemaining = startUsage === null ? remaining : Math.max(0, 100 - startUsage);
  const rate = pacingRate({
    remaining: paceRemaining,
    hoursToReset: (weekly.resets_at - paceFrom) / 3600,
    expiryHours: resets.free_reset_expiries.map(at => Math.max(0, (at - paceFrom) / 3600)),
  });
  const targetPerWindow = rate * (windowSec / 3600);
  const windowSpent = startUsage === null ? null : Math.max(0, used - startUsage);
  return {
    ...base,
    hours_to_reset: round(hoursToReset),
    windows_left: round(windowsLeft),
    expected_burn: round(expectedBurn),
    // A weekly projection from default burn would be a guess: report none until history is measured.
    projected_at_reset: stats.source === "history" ? round(used + expectedBurn) : null,
    spend_down: round(spendDown),
    review_reserve: round(reserve),
    headroom: round(headroom),
    expiring: round(expiring),
    deadline_hours: round(deadlineHours),
    expiring_usd_per_hour: round(
      deadlineHours === null ? 0 : (expiring * usdPerPct(defaults.plan_usd)) / Math.max(1, deadlineHours),
      4,
    ),
    target_per_window: round(targetPerWindow),
    // Hours the current remaining quota should last at the paced rate: with one anchor-keeping free reset
    // and an unused window this is half the time to reset.
    pacing_hours: rate > 0 ? round(remaining / rate) : null,
    window_spent: round(windowSpent),
    window_budget_left: windowSpent === null ? null : round(targetPerWindow - windowSpent),
  };
}

// The worker pool (Codex + Gemini) planned as one budget in plan dollars: weekly % × monthly plan USD × 12/52.
// Members are the known worker pools without a credit veto. Each provider's own windows still gate admission;
// this sums what the pool can spend.
export function workerPool(pools, names = workerPools) {
  const members = names.filter(name => pools[name]?.known && !pools[name].credit_veto);
  const sum = field =>
    round(
      members.reduce((total, name) => total + (pools[name][field] ?? 0) * pools[name].usd_per_pct, 0),
      2,
    );
  const capacity = round(
    members.reduce((total, name) => total + pools[name].free_reset_capacity * pools[name].usd_per_pct, 0),
  );
  const remaining = sum("remaining");
  const reserve = sum("review_reserve");
  return {
    members,
    unit: "plan_usd",
    remaining_usd: remaining,
    budget_usd: round(remaining + capacity),
    expected_burn_usd: sum("expected_burn"),
    spend_down_usd: sum("spend_down"),
    expiring_usd: sum("expiring"),
    review_reserve_usd: reserve,
    headroom_usd: round(remaining - reserve),
    target_usd_per_window: sum("target_per_window"),
    window_budget_left_usd: members.every(name => pools[name].window_budget_left !== null)
      ? sum("window_budget_left")
      : null,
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

const jobCosts = (entry, kind) =>
  isLight(kind)
    ? { week: entry.review_cost, five: entry.review_cost_5h }
    : { week: entry.job_cost, five: entry.job_cost_5h };

// Why a pool cannot take one job now, or null when it can. Checks the job's cost against every window the pool
// has, the credit veto, the pooled review reserve and, for Claude, the orchestrator floor and spare capacity.
export function blockReason(plan, pool, kind = "code") {
  const entry = plan.pools[pool];
  if (!entry?.known) return "weekly window unknown";
  if (entry.credit_veto) return entry.credit_veto;
  const cost = jobCosts(entry, kind);
  if (entry.remaining < cost.week) return "weekly window cannot fit the job";
  if (pool === "claude") {
    const room = plan.claude_orchestrator?.room_5h;
    if (room === null || room === undefined) return "Claude five-hour unknown";
    if (room < cost.five) return "Claude five-hour room is kept for the orchestrator";
    // Planner runs are orchestration; worker jobs only use Claude quota that would otherwise expire.
    if (kind !== "plan" && entry.expiring < cost.week) return "no spare Claude quota that would expire";
    return null;
  }
  if (pool === "gemini" && entry.five_hour_used === null) return "five-hour window unknown";
  if (entry.five_hour_used !== null && entry.five_hour_used + cost.five > 100)
    return "five-hour window cannot fit the job";
  // Reviews may spend the pooled review reserve; other work keeps it.
  if (kind !== "review" && (plan.workers?.headroom_usd ?? 0) < cost.week * entry.usd_per_pct) {
    return "worker pool review reserve";
  }
  return null;
}

// Pool order for one kind of job among the pools AGENTS.md makes eligible. Pools with quota that will expire
// unused come first, earliest deadline first; deadlines within one window tie, and ties go to workers before
// Claude, Codex before Gemini. Pools with nothing expiring follow, Codex first.
export function allocationOrder(plan, { kind = "code", eligible = jobPools } = {}) {
  const rank = pool => ["codex", "gemini", "claude"].indexOf(pool);
  const ready = eligible.filter(pool => blockReason(plan, pool, kind) === null);
  return ready.sort((a, b) => {
    const da = plan.pools[a].deadline_hours;
    const db = plan.pools[b].deadline_hours;
    const ea = da !== null && da !== undefined && plan.pools[a].expiring >= jobCosts(plan.pools[a], kind).week;
    const eb = db !== null && db !== undefined && plan.pools[b].expiring >= jobCosts(plan.pools[b], kind).week;
    if (ea !== eb) return ea ? -1 : 1;
    if (ea && Math.abs(da - db) > urgencyTieHours) return da - db;
    return rank(a) - rank(b);
  });
}

// When a blocked pool next gains capacity: its five-hour reset when that window blocks, else its weekly reset.
function nextCapacityAt(plan, pool, kind) {
  const entry = plan.pools[pool];
  const reason = blockReason(plan, pool, kind);
  if (!entry?.known || reason === null) return null;
  const five = pool === "claude" ? plan.claude_five_hour_resets_at : entry.five_hour_resets_at;
  if (/five-hour/.test(reason) && Number.isFinite(five)) return five;
  return Number.isFinite(entry.weekly_resets_at) ? entry.weekly_resets_at : null;
}

function charge(plan, pool, kind) {
  const entry = plan.pools[pool];
  const cost = jobCosts(entry, kind);
  entry.remaining = Math.max(0, entry.remaining - cost.week);
  if (kind === "review") entry.review_reserve = Math.max(0, (entry.review_reserve ?? 0) - cost.week);
  entry.review_reserve = Math.min(entry.review_reserve ?? 0, entry.remaining);
  entry.headroom = entry.remaining - entry.review_reserve;
  entry.expiring = Math.max(0, (entry.expiring ?? 0) - cost.week);
  if (pool === "claude") plan.claude_orchestrator.room_5h -= cost.five;
  else if (entry.five_hour_used !== null) entry.five_hour_used += cost.five;
  plan.workers = workerPool(plan.pools);
}

// Assign pending jobs in order, charging each job's cost to every window of its pool before the next one.
// jobs: [{ id, kind, eligible?: pools }]. A job no pool can take gets the earliest time an eligible pool frees up.
export function assignJobs(plan, jobs = []) {
  const state = structuredClone(plan);
  return jobs.map(job => {
    const kind = jobKinds.includes(job?.kind) ? job.kind : "code";
    const eligible = Array.isArray(job?.eligible) ? job.eligible.filter(pool => jobPools.includes(pool)) : jobPools;
    const pool = allocationOrder(state, { kind, eligible })[0] ?? null;
    if (pool) {
      const cost = jobCosts(state.pools[pool], kind);
      charge(state, pool, kind);
      return { id: job?.id ?? null, kind, pool, cost_week: cost.week, cost_5h: cost.five, action: "start now" };
    }
    const times = eligible.map(name => nextCapacityAt(state, name, kind)).filter(Number.isFinite);
    const waitUntil = times.length ? new Date(Math.min(...times) * 1000).toISOString() : null;
    return { id: job?.id ?? null, kind, pool: null, wait_until: waitUntil, action: waitUntil ? "wait" : "hold" };
  });
}

// Which planner runs: Gemini (agy) when it can take a light job, else Claude's planner subagent when the
// orchestrator floor, weekly window and credit state allow, else the orchestrator applies this plan directly.
export function plannerChoice(plan) {
  if (blockReason(plan, "gemini", "plan") === null) return "gemini";
  if (blockReason(plan, "claude", "plan") === null) return "claude";
  return "direct";
}

export function buildPoolsPlan({ pools, claude_orchestrator, claude_five_hour_resets_at = null, jobs = [] }) {
  const plan = { pools, claude_orchestrator, claude_five_hour_resets_at };
  plan.workers = workerPool(pools);
  plan.vetoes = Object.fromEntries(
    Object.entries(pools)
      .filter(([, entry]) => entry.credit_veto)
      .map(([pool, entry]) => [pool, entry.credit_veto]),
  );
  plan.order = { code: allocationOrder(plan, { kind: "code" }), review: allocationOrder(plan, { kind: "review" }) };
  plan.planner = plannerChoice(plan);
  if (jobs.length) plan.assignments = assignJobs(plan, jobs);
  return plan;
}
