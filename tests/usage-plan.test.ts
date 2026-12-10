import assert from "node:assert/strict";
import { test } from "node:test";
import type { FreeReset, Job, Plan, Slot } from "../scripts/usage-plan.d.mts";
import {
  allocationOrder,
  assignJobs,
  blockReason,
  buildPoolsPlan,
  claudeFloor,
  claudeStop,
  creditVeto,
  freeResetPlan,
  jobCost,
  jobDeadline,
  median,
  mergeArchive,
  pacingRate,
  parseJobs,
  planDefaults,
  plannerChoice,
  poolPlan,
  quotaAtRisk,
  reviewReserve,
  reviewStats,
  slotBurns,
  validateJob,
  windowBurnStats,
  windowSec,
  workerPool,
} from "../scripts/usage-plan.mjs";

const W = windowSec;
const R = 2_000_000_000; // weekly reset (seconds)
const hour = 3600;
const day = 24 * hour;
type Pool = "claude" | "codex" | "gemini";
type Window = { used_percentage: number; resets_at: number | null } | null;

// One pool's plan at `nowSec` with its weekly window `used` and `left` seconds to reset.
function pool(
  name: Pool,
  used: number,
  left: number,
  extra: {
    nowSec?: number;
    fiveHour?: Window;
    freeResets?: FreeReset[];
    jobs?: Job[];
    archive?: Slot[];
    credits?: Record<string, unknown> | null;
  } = {},
) {
  const nowSec = extra.nowSec ?? R - left;
  return poolPlan({
    pool: name,
    weekly: { used_percentage: used, resets_at: nowSec + left },
    nowSec,
    defaults: planDefaults.pools[name],
    ...extra,
  });
}

// A whole plan from pool plans and the Claude five-hour reading (default orchestrator floor).
function plan(pools: Partial<Record<Pool, Plan>>, claudeFive: Window = null, nowSec = R - 6 * day) {
  const all = {
    claude: pools.claude ?? { pool: "claude", known: false, credit_veto: null },
    codex: pools.codex ?? { pool: "codex", known: false, credit_veto: null },
    gemini: pools.gemini ?? { pool: "gemini", known: false, credit_veto: null },
  } as Record<Pool, Plan>;
  return buildPoolsPlan({
    pools: all,
    claude_orchestrator: claudeFloor({ fiveHour: claudeFive, nowSec }),
    claude_five_hour_resets_at: claudeFive?.resets_at ?? null,
    claude_five_hour_used: claudeFive?.used_percentage ?? null,
  });
}

const geminiFive = (used: number, nowSec = R - 6 * day): Window => ({ used_percentage: used, resets_at: nowSec + W });

test("median handles odd, even and empty lists", () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 3, 2]), 2.5);
  assert.equal(median([]), null);
});

test("slot burns use 5h slots anchored on the weekly reset and the median of active windows", () => {
  const samples = [
    { at: R - 10 * W, used: 10, resets_at: R },
    { at: R - 9 * W, used: 15, resets_at: R },
    { at: R - 8 * W, used: 15, resets_at: R },
    { at: R - 7 * W, used: 25, resets_at: R },
    { at: R - 6 * W, used: 28, resets_at: R },
  ];
  const slots = slotBurns(samples, R);
  assert.deepEqual(
    slots.map(s => [s.start, s.burn, s.gap]),
    [
      [R - 10 * W, 5, false],
      [R - 9 * W, 0, false],
      [R - 8 * W, 10, false],
      [R - 7 * W, 3, false],
    ],
  );
  const stats = windowBurnStats(slots, planDefaults.pools.codex);
  assert.equal(stats.source, "history");
  assert.equal(stats.burn_per_active_window, 5); // median of 5, 10, 3; the idle slot is excluded
  assert.equal(stats.active_share, 0.75);
});

test("a window is active from 0.5 points of burn; smaller rises count as idle", () => {
  const slot = (burn: number, i: number) => ({ start: R - (10 - i) * W, end: R - (9 - i) * W, burn, gap: false });
  const stats = windowBurnStats([0.5, 0.5, 0.5, 0.3].map(slot), planDefaults.pools.codex);
  assert.equal(stats.source, "history");
  assert.equal(stats.windows_measured, 3);
  assert.equal(stats.active_share, 0.75); // 0.3 is idle noise, not an active window
});

test("slot burns interpolate inside a window and skip slots the observations do not bracket", () => {
  const samples = [
    { at: R - 10 * W + hour, used: 10, resets_at: R },
    { at: R - 8 * W - hour, used: 20, resets_at: R },
  ];
  // No slot lies fully inside the observed span: [R-10W, R-9W) starts too early, [R-9W, R-8W) ends too late.
  assert.deepEqual(slotBurns(samples, R), []);
  const longer = [...samples, { at: R - 7 * W, used: 22, resets_at: R }];
  // Both rises sit in gaps longer than one window (8h and 6h), so neither slot can be placed.
  assert.deepEqual(
    slotBurns(longer, R).map(s => s.gap),
    [true, true],
  );
  const slots = slotBurns(longer, R, { maxGapSec: 10 * hour });
  assert.equal(slots.length, 2);
  // u(R-9W) = 10 + 4h * 10/8h = 15; u(R-8W) = 20 + 1h * 2/6h = 20.333
  assert.equal(slots[0].burn, 5.333);
  assert.ok(slots.every(s => !s.gap));
});

test("history gaps longer than one window are not counted as burn of any slot they cover", () => {
  const samples = [
    { at: R - 10 * W, used: 10, resets_at: R },
    { at: R - 7 * W, used: 40, resets_at: R }, // 30 points over three windows: placement unknown
    { at: R - 6 * W, used: 44, resets_at: R },
  ];
  const slots = slotBurns(samples, R);
  assert.deepEqual(
    slots.map(s => s.gap),
    [true, true, true, false],
  );
  const stats = windowBurnStats(slots, planDefaults.pools.codex);
  assert.equal(stats.source, "default"); // one usable active window is too few
  assert.equal(stats.burn_per_active_window, planDefaults.pools.codex.burn_per_active_window);
  // A flat gap (no rise) is fine: nothing needs placing.
  const flat = slotBurns(
    [
      { at: R - 10 * W, used: 10, resets_at: R },
      { at: R - 7 * W, used: 10, resets_at: R },
    ],
    R,
  );
  assert.ok(flat.every(s => !s.gap && s.burn === 0));
});

test("the window archive survives a weekly reset and drops entries older than 14 days", () => {
  const now = R;
  const oldWeek = [
    { start: now - 20 * day, end: now - 20 * day + W, burn: 9, gap: false },
    { start: now - 3 * day, end: now - 3 * day + W, burn: 4, gap: false },
  ];
  // After the reset the new week's samples start over; its fresh slots merge with the archive.
  const fresh = [{ start: now - 2 * day, end: now - 2 * day + W, burn: 6, gap: false }];
  const merged = mergeArchive(oldWeek, fresh, now);
  assert.deepEqual(
    merged.map(e => e.burn),
    [4, 6],
  );
  // Re-merging the same slot replaces it rather than duplicating it.
  const again = mergeArchive(merged, [{ ...fresh[0], burn: 7 }], now);
  assert.deepEqual(
    again.map(e => e.burn),
    [4, 7],
  );
  assert.deepEqual(mergeArchive("corrupt", [], now), []);
});

test("blocker 6: reset-time jitter within tolerance merges into the archived window instead of duplicating it", () => {
  const archived = [
    { start: R - 3 * W, end: R - 2 * W, burn: 6, gap: false },
    { start: R - 2 * W, end: R - W, burn: 9, gap: false },
  ];
  // The same two slots seen one second later after the reset time jittered, with flat usage since.
  const jittered = archived.map(s => ({ ...s, start: s.start + 1, end: s.end + 1 }));
  const merged = mergeArchive(archived, jittered, R, "start", { tolerance: 300 });
  assert.deepEqual(
    merged.map(s => [s.start, s.burn]),
    [
      [R - 3 * W, 6],
      [R - 2 * W, 9],
    ],
  );
  assert.equal(windowBurnStats(merged, planDefaults.pools.codex).source, "default"); // still two windows, not three
  // Claude five-hour peaks: four jittered readings of one window are one peak, the highest.
  type Peak = { resets_at: number; peak: number };
  let peaks: Peak[] = [];
  for (const [i, peak] of [30, 60, 40, 50].entries()) {
    peaks = mergeArchive<Peak>(peaks, [{ resets_at: R + i, peak }], R + W, "resets_at", {
      tolerance: 300,
      combine: (old, fresh) => ({ ...fresh, peak: Math.max(old.peak, fresh.peak) }),
    });
  }
  assert.deepEqual(peaks, [{ resets_at: R, peak: 60 }]);
});

test("spend-down is remaining minus expected burn from the window median", () => {
  const archive = [3, 5, 7, 0].map((burn, i) => ({ start: R - (20 - i) * W, end: R - (19 - i) * W, burn, gap: false }));
  const p = pool("claude", 40, 50 * hour, { archive }); // 10 windows left
  assert.equal(p.source, "history");
  assert.equal(p.windows_left, 10);
  // median 5 * active share 0.75 * 10 windows = 37.5 expected; 60 remaining => 22.5 would expire
  assert.equal(p.expected_burn, 37.5);
  assert.equal(p.spend_down, 22.5);
  assert.equal(p.projected_at_reset, 77.5);
  assert.equal(p.target_per_window, 6);
  // Default burn is not a measurement: no weekly projection before history.
  assert.equal(pool("claude", 40, 50 * hour).projected_at_reset, null);
});

test("Codex review reserve is exactly 16.4 points with six days left and 4.4 with one day left", () => {
  const six = pool("codex", 50, 6 * day);
  const one = pool("codex", 50, day);
  // 1.2 reviews/day × 6 days × 2 points + one review of margin; 1.2 × 1 × 2 + 2.
  assert.equal(six.review_reserve, 16.4);
  assert.equal(one.review_reserve, 4.4);
  assert.equal(six.headroom, 33.6);
  assert.equal(one.headroom, 45.6);
  assert.equal(reviewReserve({ remaining: 3, hoursToReset: 144, reviewsPerDay: 1.2, reviewCost: 2 }), 3);
  assert.equal(reviewReserve({ remaining: 50, hoursToReset: 144, reviewsPerDay: 0, reviewCost: 2 }), 0);
});

test("Gemini blocker 2: expected burn is uncapped, so spend-down can go negative and stays honest", () => {
  // 0% used, 7 days left: default burn 8 × 0.6 × 33.6 windows = 161.28 > 100 remaining.
  const fresh = pool("codex", 0, 7 * day);
  assert.equal(fresh.expected_burn, 161.28);
  assert.equal(fresh.spend_down, -61.28);
  assert.equal(fresh.expiring, 0);
  // A negative spend-down still paces work by target and headroom: Codex leads the coding order.
  const p = plan({ codex: fresh });
  assert.deepEqual(p.order.code, ["codex"]);
  assert.equal(fresh.target_per_window, 2.98); // 100 / 33.6 windows
  // Claude 80% used, six days left, one anchor-keeping free reset expiring before the reset:
  // 20 + 100 − 4 × 0.6 × 28.8 = 50.88, not the 100 a capped burn reported.
  const claude = pool("claude", 80, 6 * day, {
    freeResets: [{ provider: "claude", remaining: 1, expires_at: R - day, anchor_effect: "keeps" }],
  });
  assert.equal(claude.spend_down, 50.88);
});

test("expiring quota is capped by headroom plus free-reset capacity", () => {
  // Measured burn of 0.5 per window, every window active: 0.5 × 28.8 = 14.4 expected, spend-down 35.6.
  const archive = [0.5, 0.5, 0.5].map((burn, i) => ({
    start: R - (40 - i) * W,
    end: R - (39 - i) * W,
    burn,
    gap: false,
  }));
  const p = pool("codex", 50, 6 * day, { archive });
  assert.equal(p.spend_down, 35.6);
  assert.equal(p.expiring, 33.6); // headroom, since 16.4 is held for reviews
});

test("review rate and cost come from the job log once it has enough entries", () => {
  const nowSec = R;
  const jobs = parseJobs(
    [
      JSON.stringify({ at: nowSec - 3 * day, pool: "codex", kind: "code", model: "gpt-6.2-sol", pct_week: 5 }),
      JSON.stringify({ at: nowSec - 2 * day, pool: "codex", kind: "review", model: "gpt-6.2-sol", pct_week: 1 }),
      "{ truncated",
      JSON.stringify({ at: nowSec - day, pool: "codex", kind: "review", model: "gpt-6.2-sol", pct_week: 3 }),
      JSON.stringify({ at: nowSec - hour, pool: "codex", kind: "review", model: "gpt-6.2-sol", pct_week: 2 }),
    ].join("\n"),
  );
  assert.equal(jobs.length, 4);
  const stats = reviewStats(jobs, "codex", nowSec, planDefaults.pools.codex);
  assert.equal(stats.rate_source, "log");
  assert.equal(stats.reviews_per_day, 1); // 3 reviews over the 3-day log span
  assert.equal(stats.review_cost, 2);
  const fresh = reviewStats(jobs.slice(0, 2), "codex", nowSec, planDefaults.pools.codex);
  assert.equal(fresh.rate_source, "default");
  assert.equal(fresh.cost_source, "log");
  assert.throws(() => validateJob({ pool: "codex", kind: "nap", model: "x" }, nowSec), /kind/);
  assert.throws(() => validateJob({ pool: "codex", kind: "review", model: "x", pct_week: -1 }, nowSec), /pct_week/);
  assert.equal(validateJob({ pool: "codex", kind: "review", model: "x" }, nowSec).at, nowSec);
});

test("job costs come from the last seven days of the log, weekly and five-hour, per kind", () => {
  const jobs = [
    { at: R - day, pool: "claude", kind: "code", model: "opus", pct_week: 12, pct_5h: 18 },
    { at: R - 2 * day, pool: "claude", kind: "review", model: "opus", pct_week: 3, pct_5h: 20 },
    { at: R - 9 * day, pool: "claude", kind: "code", model: "opus", pct_week: 40, pct_5h: 90 }, // too old
  ];
  assert.equal(jobCost(jobs, "claude", R, 4), 12);
  assert.equal(jobCost(jobs, "claude", R, 10, { field: "pct_5h" }), 18);
  assert.equal(jobCost(jobs, "claude", R, 10, { field: "pct_5h", group: "review" }), 20);
  assert.equal(jobCost([], "claude", R, 4), 4);
  const p = pool("claude", 20, 6 * day, { nowSec: R, jobs });
  assert.equal(p.job_cost, 12);
  assert.equal(p.review_cost_5h, 20);
  // Until planner runs are logged they cost a review; once logged, their own median, apart from coding.
  assert.equal(p.plan_cost, 3);
  assert.equal(p.plan_cost_5h, 20);
  const planned = [...jobs, { at: R - hour, pool: "claude", kind: "plan", model: "haiku", pct_week: 0.5, pct_5h: 2 }];
  const q = pool("claude", 20, 6 * day, { nowSec: R, jobs: planned });
  assert.equal(q.plan_cost, 0.5);
  assert.equal(q.plan_cost_5h, 2);
  assert.equal(q.job_cost, 12); // planner runs no longer enter the coding median
  assert.equal(q.job_cost_5h, 18);
});

test("blocker 2: a job is admitted only when its cost fits every window of the pool", () => {
  const now = R - 6 * day;
  const gemini = (weeklyUsed: number, five: Window) => pool("gemini", weeklyUsed, 6 * day, { fiveHour: five });
  // Gemini with 0.5 points of five-hour left, unknown five-hour, or 0.5 points of weekly left: no job fits.
  assert.match(String(blockReason(plan({ gemini: gemini(50, geminiFive(99.5)) }), "gemini", "code")), /five-hour/);
  assert.match(String(blockReason(plan({ gemini: gemini(50, geminiFive(99.5)) }), "gemini", "review")), /five-hour/);
  assert.match(String(blockReason(plan({ gemini: gemini(50, null) }), "gemini", "code")), /unknown/);
  assert.match(String(blockReason(plan({ gemini: gemini(99.5, geminiFive(10)) }), "gemini", "review")), /weekly/);
  assert.equal(blockReason(plan({ gemini: gemini(50, geminiFive(10)) }), "gemini", "code"), null);
  // Claude at 51% five-hour with a 65% ceiling (14 points of room): a review measured at 20 points of five-hour
  // does not fit, even though a 10-point coding job would.
  const jobs = [{ at: now - day, pool: "claude", kind: "review", model: "opus", pct_5h: 20 }];
  const claude = pool("claude", 20, 6 * day, {
    jobs,
    freeResets: [{ provider: "claude", remaining: 1, expires_at: R - day, anchor_effect: "keeps" }],
  });
  const p = plan({ claude }, { used_percentage: 51, resets_at: now + W });
  assert.equal(p.claude_orchestrator.job_ceiling_5h, 65);
  assert.match(String(blockReason(p, "claude", "review")), /orchestrator/);
  assert.equal(blockReason(p, "claude", "code"), null);
  // Each assigned job is charged to both windows before the next: 45% + 30 fits, 75% + 30 does not.
  const assigned = assignJobs(plan({ gemini: gemini(20, geminiFive(45)) }), [
    { id: "a", kind: "code", eligible: ["gemini"] },
    { id: "b", kind: "code", eligible: ["gemini"] },
  ]);
  assert.equal(assigned[0].pool, "gemini");
  assert.equal(assigned[1].pool, null);
  assert.equal(assigned[1].wait_until, new Date((now + W) * 1000).toISOString());
});

test("blocker 1: purchased credits are a hard veto in the plan, including planner launches", () => {
  assert.equal(creditVeto({ credits: { drawing: true }, weeklyUsed: 10 }), "drawing credits");
  assert.equal(creditVeto({ credits: { spent_in_session: 1 }, weeklyUsed: 10 }), "credit balance falling");
  assert.equal(creditVeto({ credits: null, weeklyUsed: 100 }), "weekly window at 100%");
  assert.equal(creditVeto({ credits: null, weeklyUsed: 50, fiveHourUsed: 100 }), "five-hour window at 100%");
  assert.equal(creditVeto({ credits: { drawing: false, spent_in_session: 0 }, weeklyUsed: 50 }), null);
  // Codex at 100% five-hour and 50% weekly with a falling balance: vetoed, never ordered.
  const codex = pool("codex", 50, day, {
    fiveHour: { used_percentage: 100, resets_at: R - day + W },
    credits: { known: true, drawing: true, spent_in_session: 1 },
  });
  const gemini = pool("gemini", 20, day, { fiveHour: geminiFive(10, R - day) });
  const p = plan({ codex, gemini }, null, R - day);
  assert.deepEqual(p.vetoes, { codex: "drawing credits" });
  assert.deepEqual(p.order.code, ["gemini"]);
  assert.deepEqual(p.order.review, ["gemini"]);
  // Claude drawing on extra usage is vetoed for planner runs as well.
  const claude = pool("claude", 20, 6 * day, { credits: { drawing: true } });
  const vetoed = plan({ claude }, { used_percentage: 10, resets_at: R - 6 * day + W });
  assert.equal(plannerChoice(vetoed), "direct");
});

test("blocker 3: with no planner pool available the orchestrator applies the plan directly", () => {
  const now = R - 6 * day;
  const gemini = pool("gemini", 20, 6 * day, { fiveHour: geminiFive(100) });
  const codex = pool("codex", 50, day, { nowSec: now });
  // Claude at 66% with the whole five-hour window left: ceiling 65, room −1.
  const p = plan({ codex, gemini, claude: pool("claude", 20, 6 * day) }, { used_percentage: 66, resets_at: now + W });
  assert.equal(p.claude_orchestrator.room_5h, -1);
  assert.equal(p.planner, "direct");
  assert.deepEqual(p.order.code, ["codex"]);
  assert.deepEqual(p.order.review, ["codex"]);
  // The Claude planner fallback is gated on its five-hour room, weekly window and credits.
  const roomy = { used_percentage: 20, resets_at: now + W };
  assert.equal(plan({ gemini, claude: pool("claude", 20, 6 * day) }, roomy).planner, "claude");
  assert.equal(plan({ gemini, claude: pool("claude", 100, 6 * day) }, roomy).planner, "direct");
  // User decision 2026-12-10: Claude (Haiku) plans; Gemini never does, so a free Gemini pool alone means direct.
  const geminiOnly = plan({ gemini: pool("gemini", 20, 6 * day, { fiveHour: geminiFive(10) }) }, roomy);
  assert.equal(geminiOnly.planner, "direct");
  assert.equal(geminiOnly.planner_model, null);
  assert.equal(plan({ gemini, claude: pool("claude", 20, 6 * day) }, roomy).planner_model, "haiku");
});

test("blocker 4: quota that expires sooner unused is routed first; Codex leads among equally urgent pools", () => {
  const now = R - 6 * day;
  // Codex 50% used, six days left: nothing expires at its pace (spend-down < 0).
  const codex = pool("codex", 50, 6 * day);
  assert.ok(codex.spend_down < 0);
  // Gemini 44% used, its week resets in a day: 56 − 10 × 0.5 × 4.8 = 32 points expire unused.
  const gemini = pool("gemini", 44, day, { nowSec: now, fiveHour: geminiFive(10) });
  assert.equal(gemini.expiring, 32);
  assert.equal(gemini.deadline_hours, 24);
  assert.deepEqual(plan({ codex, gemini }).order.code, ["gemini", "codex"]);
  // Both expiring with deadlines within one window of each other: Codex is the default.
  const codexSoon = pool("codex", 30, day + 2 * hour, { nowSec: now });
  assert.ok(codexSoon.expiring > 0);
  assert.deepEqual(plan({ codex: codexSoon, gemini }).order.code, ["codex", "gemini"]);
  // A Claude free reset expiring in 30 minutes is far more urgent than one expiring in four days.
  const claudeWith = (expiresIn: number) =>
    pool("claude", 20, 6 * day, {
      freeResets: [{ provider: "claude", remaining: 1, expires_at: now + expiresIn, anchor_effect: "keeps" }],
    });
  const soon = claudeWith(30 * 60);
  const later = claudeWith(4 * day);
  assert.equal(soon.target_per_window, 80); // all 80 points within the one-window floor before the expiry
  assert.equal(later.target_per_window, 6.25); // (80 + 100) / 28.8 windows
  assert.equal(soon.use_free_reset_now, true);
  assert.equal(later.use_free_reset_now, false);
  assert.ok(soon.expiring_usd_per_hour > later.expiring_usd_per_hour);
});

test("free resets are evaluated per entry: only anchor-keeping resets add capacity, in any inventory order", () => {
  const nowSec = R - 6 * day;
  const base = { pool: "claude", resetsAt: R, nowSec, reviewCost: 3 };
  const keeps = { provider: "claude", remaining: 1, expires_at: R - day, anchor_effect: "keeps" };
  const unknown = { provider: "claude", remaining: 1, expires_at: R - day, anchor_effect: "unknown" };
  const reanchor = { provider: "claude", remaining: 1, expires_at: null, anchor_effect: "re-anchors" };
  assert.equal(freeResetPlan({ ...base, entries: [unknown], remaining: 80 }).free_reset_capacity, 0);
  assert.equal(freeResetPlan({ ...base, entries: [keeps, unknown], remaining: 80 }).free_reset_capacity, 100);
  // A keeps reset that outlives the weekly window is not expiring quota this week.
  const outlives = { ...keeps, expires_at: R + day };
  assert.equal(freeResetPlan({ ...base, entries: [outlives], remaining: 80 }).free_reset_capacity, 0);
  // Mixed entries give the same answer in either order.
  for (const remaining of [0, 50]) {
    const a = freeResetPlan({ ...base, entries: [reanchor, keeps], remaining });
    const b = freeResetPlan({ ...base, entries: [keeps, reanchor], remaining });
    assert.equal(a.use_free_reset_now, b.use_free_reset_now);
    assert.equal(a.use_free_reset_now, remaining === 0);
  }
  // Weekly exhausted means less than one review left: use it now.
  assert.equal(freeResetPlan({ ...base, entries: [keeps], remaining: 2 }).use_free_reset_now, true);
  assert.equal(freeResetPlan({ ...base, entries: [keeps], remaining: 3 }).use_free_reset_now, false);
  // Codex re-anchors to +7d: never capacity, used only near empty with a long wait ahead.
  const codex = (remaining: number, resetsAt: number) =>
    freeResetPlan({
      entries: [{ provider: "codex", remaining: 1, expires_at: null, anchor_effect: "re-anchors" }],
      pool: "codex",
      resetsAt,
      nowSec,
      remaining,
      reviewCost: 2,
    });
  assert.equal(codex(1, R).free_reset_capacity, 0);
  assert.equal(codex(1, R).use_free_reset_now, true);
  assert.equal(codex(30, R).use_free_reset_now, false);
  assert.equal(codex(1, nowSec + 5 * hour).use_free_reset_now, false);
});

test("Gemini blocker 4: an expiring anchor-keeping reset is paced and valued against its expiry", () => {
  const now = R - 6 * day;
  const reset = (expiresAt: number) => [
    { provider: "claude", remaining: 1, expires_at: expiresAt, anchor_effect: "keeps" },
  ];
  // 20% used, weekly reset in six days, the free reset expires in 24 hours: 80 points by then, 180 by the reset.
  const p = pool("claude", 20, 6 * day, { freeResets: reset(now + day) });
  assert.equal(p.target_per_window, 16.67); // max(80 / 24h, 180 / 144h) × 5h
  assert.equal(p.deadline_hours, 24);
  assert.equal(p.expiring_usd_per_hour, round4((p.expiring * 20 * 12) / 5200 / 24));
  // One hour before expiry at 60% used: use it now, or 60 points of a full window are lost.
  const late = pool("claude", 60, 5 * day + hour, { nowSec: now + 23 * hour, freeResets: reset(now + day) });
  assert.equal(late.use_free_reset_now, true);
});

function round4(value: number) {
  return Math.round(value * 1e4) / 1e4;
}

test("user example (2026-12-09): a free reset expiring before the natural reset halves the pacing horizon", () => {
  const now = Date.parse("2026-12-09T11:05:00Z") / 1000;
  const weeklyReset = Date.parse("2026-12-16T01:00:00Z") / 1000;
  const expires = Date.parse("2026-12-15T00:00:00Z") / 1000;
  const freeResets = [{ provider: "claude", remaining: 1, expires_at: expires, anchor_effect: "keeps" }];
  const at = (used: number, withReset: boolean) =>
    pool("claude", used, weeklyReset - now, { nowSec: now, freeResets: withReset ? freeResets : [] });
  // Unused window: two weekly budgets before the natural reset, so the current one should last half the time.
  assert.equal(at(0, false).pacing_hours, 157.92);
  assert.equal(at(0, true).pacing_hours, 78.96);
  // Today's 22%: 78 + 100 points over 157.9 h, so 5.64 points per window and the 78 last 69.2 h.
  const today = at(22, true);
  assert.equal(today.free_reset_capacity, 100);
  assert.equal(today.target_per_window, 5.64);
  assert.equal(today.pacing_hours, 69.2);
  assert.equal(at(22, false).target_per_window, 2.47);
  // Each counted reset must find the earlier budget spent by its expiry.
  assert.equal(pacingRate({ remaining: 80, hoursToReset: 144, expiryHours: [24] }), 80 / 24);
});

test("blocker 5: pacing charges the current window once, from a slot-start baseline", () => {
  // Last slot started at R − 5h with 95% used; an hour in, 97%.
  const samples = [
    { at: R - W, used: 95, resets_at: R },
    { at: R - 4 * hour, used: 97, resets_at: R },
  ];
  const p = poolPlan({
    pool: "codex",
    weekly: { used_percentage: 97, resets_at: R },
    samples,
    nowSec: R - 4 * hour,
    defaults: planDefaults.pools.codex,
  });
  assert.equal(p.target_per_window, 5);
  assert.equal(p.window_spent, 2);
  assert.equal(p.window_budget_left, 3);
  // Under one window left with no slot-start reading: the target floors at one window, not 1h of a 5h window.
  const short = pool("codex", 90, hour);
  assert.equal(short.target_per_window, 10);
  assert.equal(short.window_spent, null);
});

test("the worker pool sums Codex and Gemini in plan dollars", () => {
  const now = R - day;
  const codex = pool("codex", 50, day);
  const gemini = pool("gemini", 44, day, { nowSec: now, fiveHour: geminiFive(10, now) });
  const w = workerPool({ codex, gemini } as Record<string, Plan>);
  assert.deepEqual(w.members, ["codex", "gemini"]);
  assert.equal(w.unit, "plan_usd");
  // $200/month Codex: 50 × 200 × 12 / 5200 = 23.08; $20 Gemini: 56 × 20 × 12 / 5200 = 2.58.
  assert.equal(w.remaining_usd, 25.66);
  assert.equal(w.review_reserve_usd, 2.03); // Codex's 4.4 points
  assert.equal(w.headroom_usd, 23.63);
  // The reserve is held by the pool, uncapped by any one member: Codex at 90% needs 16.4 points ($7.57) of
  // reviews but holds only $4.62, so Gemini's $3.69 holds the rest. Pool headroom is 8.31 − 7.57 = $0.74: a
  // $2.77 Codex job does not fit, a $0.37 Gemini job does.
  const tight = pool("codex", 90, 6 * day);
  assert.equal(tight.headroom, 0);
  assert.equal(tight.review_need, 16.4);
  const roomyGemini = pool("gemini", 20, 6 * day, { fiveHour: geminiFive(10) });
  const both = plan({ codex: tight, gemini: roomyGemini });
  assert.equal(both.workers.review_reserve_usd, 7.57);
  assert.equal(both.workers.headroom_usd, 0.74);
  assert.deepEqual(both.order.code, ["gemini"]);
  assert.deepEqual(plan({ codex: tight }).order.code, []);
  assert.deepEqual(plan({ codex: tight }).order.review, ["codex"]);
});

test("Claude orchestrates first: worker jobs only from spare quota that would otherwise expire", () => {
  const now = R - 6 * day;
  const five = { used_percentage: 20, resets_at: now + W };
  // 60% used, six days left: its quota runs out before reset at its pace, so none is spare.
  const busy = pool("claude", 60, 6 * day);
  assert.equal(busy.expiring, 0);
  assert.deepEqual(plan({ claude: busy }, five).order.code, []);
  assert.equal(plan({ claude: busy }, five).planner, "claude"); // planning is orchestration, not a worker job
  // A free reset expiring before the reset is spare quota: Claude takes worker jobs, and ranks ahead of a ready
  // worker with nothing expiring (Codex at 50% with six days left runs dry at its pace).
  const spare = pool("claude", 60, 6 * day, {
    freeResets: [{ provider: "claude", remaining: 1, expires_at: R - day, anchor_effect: "keeps" }],
  });
  assert.ok(spare.expiring > 0);
  assert.deepEqual(plan({ claude: spare, codex: pool("codex", 50, 6 * day) }, five).order.code, ["claude", "codex"]);
  assert.deepEqual(allocationOrder(plan({ claude: spare }, five), { kind: "code", eligible: ["codex"] }), []);
});

test("the Claude orchestrator floor is measured per 5h window over seven days and shrinks as the window runs out", () => {
  const now = R;
  const peaks = [
    { resets_at: now - 8 * day, peak: 95 }, // older than seven days: ignored
    { resets_at: now - 3 * W, peak: 40 },
    { resets_at: now - 2 * W, peak: 50 },
    { resets_at: now - W, peak: 60 },
    { resets_at: now + W, peak: 99 }, // current window: not completed, ignored
  ];
  const jobs = [{ at: now - 2 * W - hour, pool: "claude", kind: "review", model: "opus", pct_5h: 10 }];
  const full = claudeFloor({ fiveHour: { used_percentage: 20, resets_at: now + W }, peaks, jobs, nowSec: now });
  assert.equal(full.source, "history");
  assert.equal(full.windows_measured, 3);
  assert.equal(full.orchestrator_5h, 40); // 40, 50 - 10, 60 -> median 40
  assert.equal(full.floor_5h, 45);
  assert.equal(full.job_ceiling_5h, 50);
  assert.equal(full.room_5h, 30);
  const half = claudeFloor({ fiveHour: { used_percentage: 20, resets_at: now + W / 2 }, peaks, jobs, nowSec: now });
  assert.equal(half.job_ceiling_5h, 72.5);
  const fresh = claudeFloor({ fiveHour: { used_percentage: 20, resets_at: now + W }, peaks: [], nowSec: now });
  assert.equal(fresh.source, "default");
  assert.equal(fresh.floor_5h, 30);
  assert.equal(fresh.job_ceiling_5h, 65);
});

// Fix round 2 (Sol and Neon round-2 verdicts on 21f5a3ef).
const iso = (sec: number) => new Date(sec * 1000).toISOString();
const usd = (p: Plan, a: { pool: string | null; cost_week?: number }) =>
  a.pool ? (a.cost_week ?? 0) * p.pools[a.pool].usd_per_pct : 0;
const codeJobs = (n: number, eligible?: Pool[]) =>
  Array.from({ length: n }, (_, i) => ({ id: `#${i}`, kind: "code", ...(eligible ? { eligible } : {}) }));
// Measured burn: three active 5h slots of `burn` weekly points each, every slot active.
const measured = (burn: number) =>
  [0, 1, 2].map(i => ({ start: R - (40 - i) * W, end: R - (39 - i) * W, burn, gap: false }));

test("round 2 priority 2: coding never spends the pooled review reserve, which is carried uncapped", () => {
  const now = R - 6 * day;
  const gemini = pool("gemini", 20, 6 * day, { fiveHour: geminiFive(10) });
  // Neon: Codex 80% ($9.23 left, 16.4 points = $7.57 of reviews) + Gemini 20% ($3.69): $5.36 headroom.
  const p80 = plan({ codex: pool("codex", 80, 6 * day), gemini });
  assert.equal(p80.workers.review_reserve_usd, 7.57);
  assert.equal(p80.workers.headroom_usd, 5.36);
  // Claude is unknown here, so the plan is applied directly and no planner run is charged.
  assert.equal(p80.planner, "direct");
  const a80 = assignJobs(p80, codeJobs(6));
  const spent80 = a80.reduce((sum, a) => sum + usd(p80, a), 0);
  assert.ok(spent80 <= 5.36, `spent ${spent80}`);
  assert.ok(p80.workers.remaining_usd - spent80 >= 7.57);
  // Round 3: coding goes to Gemini while it can, because Codex's 20 points barely hold its own 16.4-point review
  // need; Codex takes coding only once Gemini's five-hour window is full.
  assert.deepEqual(
    a80.map(a => a.pool),
    ["gemini", "gemini", "gemini", "codex", null, null],
  );
  // Sol: Codex 90% ($4.62 left) + Gemini 20% / 10% five-hour: the $7.57 need is not clipped to Codex's $4.62.
  const p90 = plan({ codex: pool("codex", 90, 6 * day), gemini });
  const a90 = assignJobs(p90, codeJobs(4));
  assert.ok(!a90.some(a => a.pool === "codex"));
  const spent90 = a90.reduce((sum, a) => sum + usd(p90, a), 0);
  assert.ok(p90.workers.remaining_usd - spent90 >= 7.57);
  // Reviews do spend it: Codex at 90% still takes reviews.
  const reviews = assignJobs(p90, [
    { id: "r1", kind: "review", eligible: ["codex"] },
    { id: "r2", kind: "review", eligible: ["codex"] },
  ]);
  assert.deepEqual(
    reviews.map(a => a.pool),
    ["codex", "codex"],
  );
  assert.equal(now, R - 6 * day);
});

test("round 2: each assigned job is charged to the weekly window too (M5) and Codex five-hour fit is checked (M7)", () => {
  // Codex 96% weekly: two 2-point reviews fit, a third does not, and it waits for the weekly reset.
  const codex = pool("codex", 96, day);
  const reviews = assignJobs(plan({ codex }, null, R - day), [
    { id: "a", kind: "review" },
    { id: "b", kind: "review" },
    { id: "c", kind: "review" },
  ]);
  assert.deepEqual(
    reviews.map(a => [a.pool, a.wait_until ?? null]),
    [
      ["codex", null],
      ["codex", null],
      [null, iso(R)],
    ],
  );
  // Codex five-hour at 80% with weekly room: a 25-point job overflows it and waits for the five-hour reset.
  const now = R - 6 * day;
  const busy = pool("codex", 50, 6 * day, { fiveHour: { used_percentage: 80, resets_at: now + hour } });
  const p = plan({ codex: busy });
  assert.equal(blockReason(p, "codex", "code"), "five-hour window cannot fit the job");
  assert.equal(blockReason(p, "codex", "review"), null);
  assert.equal(assignJobs(p, codeJobs(1))[0].wait_until, iso(now + hour));
});

test("round 2 priority 3: a credit or five-hour veto waits for the window that blocks, not the weekly reset", () => {
  const now = R - 6 * day;
  const fiveFull = { used_percentage: 100, resets_at: now + 30 * 60 };
  // Gemini 100% five-hour, 20% weekly: drawing credits until the five-hour reset 30 minutes out.
  const gemini = pool("gemini", 20, 6 * day, { fiveHour: fiveFull, credits: { drawing: true } });
  const g = assignJobs(plan({ gemini }), codeJobs(1, ["gemini"]));
  assert.equal(g[0].wait_until, iso(now + 30 * 60));
  // Codex 100% five-hour, 50% weekly, balance falling: the same.
  const codex = pool("codex", 50, 6 * day, { fiveHour: fiveFull, credits: { drawing: true, spent_in_session: 1 } });
  assert.equal(assignJobs(plan({ codex }), codeJobs(1, ["codex"]))[0].wait_until, iso(now + 30 * 60));
  // A falling balance with no window full: re-check at the earlier of the two resets.
  const falling = pool("codex", 50, 6 * day, {
    fiveHour: { used_percentage: 40, resets_at: now + 2 * hour },
    credits: { spent_in_session: 1 },
  });
  assert.equal(assignJobs(plan({ codex: falling }), codeJobs(1, ["codex"]))[0].wait_until, iso(now + 2 * hour));
  // Weekly at 100%: the weekly reset.
  const weekly = pool("codex", 100, 6 * day, { fiveHour: { used_percentage: 10, resets_at: now + hour } });
  assert.equal(assignJobs(plan({ codex: weekly }), codeJobs(1, ["codex"]))[0].wait_until, iso(R));
  // Blocked only by an unknown Gemini five-hour window: hold and re-read, never a guessed weekly wait.
  const unknown = pool("gemini", 20, 6 * day, { fiveHour: null });
  const held = assignJobs(plan({ gemini: unknown }), codeJobs(1, ["gemini"]))[0];
  assert.equal(held.wait_until, null);
  assert.equal(held.action, "hold");
});

test("round 2 priority 4: batch admission charges the planner first and anchors a fresh five-hour window", () => {
  const now = R - 6 * day;
  // Sol: Claude at 50% five-hour with a 65% ceiling has 15 points of room. The Claude planner (10) runs first,
  // so a 10-point Claude job no longer fits and waits for the five-hour reset.
  const claude = pool("claude", 20, 6 * day, {
    freeResets: [{ provider: "claude", remaining: 1, expires_at: R - day, anchor_effect: "keeps" }],
  });
  const p = plan({ claude }, { used_percentage: 50, resets_at: now + W });
  assert.equal(p.claude_orchestrator.room_5h, 15);
  assert.equal(p.planner, "claude");
  assert.deepEqual(p.order.code, ["claude"]);
  const a = assignJobs(p, codeJobs(1, ["claude"]));
  assert.equal(a[0].pool, null);
  assert.equal(a[0].wait_until, iso(now + W));
  // Without the planner charge the job would fit: the planner is what fills the room.
  assert.equal(assignJobs(p, codeJobs(1, ["claude"]), { planner: "direct" })[0].pool, "claude");
  // Round 3 blocker 4: given the pending job, the plan skips the planner run and goes direct, so the job starts.
  const withJobs = buildPoolsPlan({
    pools: { ...p.pools },
    claude_orchestrator: claudeFloor({ fiveHour: { used_percentage: 50, resets_at: now + W }, nowSec: now }),
    claude_five_hour_resets_at: now + W,
    claude_five_hour_used: 50,
    jobs: codeJobs(1, ["claude"]),
  });
  assert.equal(withJobs.planner, "direct");
  assert.equal(withJobs.assignments[0].pool, "claude");
  assert.equal(plannerChoice(p, codeJobs(1, ["claude"])), "direct");
  // A planner run that holds nothing back still runs.
  assert.equal(plannerChoice(p, codeJobs(1, ["codex"])), "claude");
  // Codex's five-hour window just reset: fresh (0%, anchored at first use) is not absent. Four 25-point jobs fill
  // it and the fifth waits five hours from the first start.
  const fresh = (fiveHour: Window) =>
    buildPoolsPlan({
      pools: {
        codex: pool("codex", 0, 7 * day, { nowSec: now, fiveHour }),
        claude: { pool: "claude", known: false, credit_veto: null },
        gemini: { pool: "gemini", known: false, credit_veto: null },
      },
      claude_orchestrator: claudeFloor({ fiveHour: null, nowSec: now }),
      now_sec: now,
      jobs: codeJobs(5, ["codex"]),
    });
  assert.deepEqual(
    fresh({ used_percentage: 0, resets_at: null }).assignments.map((x: { pool: string | null }) => x.pool),
    ["codex", "codex", "codex", "codex", null],
  );
  assert.equal(fresh({ used_percentage: 0, resets_at: null }).assignments[4].wait_until, iso(now + W));
  assert.equal(fresh(null).assignments.filter((x: { pool: string | null }) => x.pool).length, 5);
});

test("round 2 priority 4: Claude's global stop holds every pool until the Claude five-hour reset", () => {
  const now = R - 6 * day;
  const codex = pool("codex", 50, 6 * day, { fiveHour: { used_percentage: 10, resets_at: now + hour } });
  const gemini = pool("gemini", 20, 6 * day, { fiveHour: geminiFive(10) });
  for (const [used, reason] of [
    [100, /100%.*start nothing on any pool/],
    [96, /95% stop: merges and finished results only/],
  ] as const) {
    const p = plan({ codex, gemini }, { used_percentage: used, resets_at: now + 2 * hour });
    assert.match(p.stop.reason, reason);
    assert.deepEqual(p.order, { code: [], review: [] });
    assert.equal(p.planner, "direct");
    const a = assignJobs(p, [...codeJobs(1), { id: "r", kind: "review" }]);
    assert.deepEqual(
      a.map(x => [x.pool, x.wait_until]),
      [
        [null, iso(now + 2 * hour)],
        [null, iso(now + 2 * hour)],
      ],
    );
  }
  assert.equal(plan({ codex, gemini }, { used_percentage: 94, resets_at: now + 2 * hour }).stop, undefined);
  assert.equal(claudeStop({ fiveHourUsed: null, resetsAt: null }), null);
});

test("round 2 priority 4: coding on the direct path is paced by the current window's budget", () => {
  const now = R - 6 * day;
  const slotStart = R - 29 * W; // one hour before now
  const codexAt = (usedNow: number) =>
    poolPlan({
      pool: "codex",
      weekly: { used_percentage: usedNow, resets_at: R },
      samples: [
        { at: slotStart, used: 50, resets_at: R },
        { at: now, used: usedNow, resets_at: R },
      ],
      nowSec: now,
      defaults: planDefaults.pools.codex,
    });
  // 50 points from the slot start over 145 h: 1.72 points per window. 8 spent already: coding waits for the next
  // slot, reviews still start.
  const spent = codexAt(58);
  assert.equal(spent.target_per_window, 1.72);
  assert.equal(spent.window_budget_left, -6.28);
  assert.equal(spent.window_ends_at, slotStart + W);
  const p = plan({ codex: spent });
  assert.equal(blockReason(p, "codex", "code"), "pacing budget for this window is spent");
  assert.equal(blockReason(p, "codex", "review"), null);
  assert.equal(assignJobs(p, codeJobs(1))[0].wait_until, iso(slotStart + W));
  // One point spent: one job starts in this window and the next waits for the next slot.
  const a = assignJobs(plan({ codex: codexAt(51) }), codeJobs(2));
  assert.deepEqual(
    a.map(x => [x.pool, x.wait_until ?? null]),
    [
      ["codex", null],
      [null, iso(slotStart + W)],
    ],
  );
});

test("round 2: deadline bands are grouped from the earliest deadline, whatever the eligible order", () => {
  const now = R - 6 * day;
  // Claude's free reset expires in 20 h, Gemini's week ends in 24 h and Codex's in 28 h; all have quota at risk.
  const claude = pool("claude", 20, 6 * day, {
    freeResets: [{ provider: "claude", remaining: 1, expires_at: now + 20 * hour, anchor_effect: "keeps" }],
  });
  const gemini = pool("gemini", 44, day, { nowSec: now, fiveHour: geminiFive(10) });
  const codex = pool("codex", 30, 28 * hour, { nowSec: now });
  assert.deepEqual([claude.deadline_hours, gemini.deadline_hours, codex.deadline_hours], [20, 24, 28]);
  const p = plan({ claude, gemini, codex }, { used_percentage: 20, resets_at: now + W });
  const orders = new Set<string>();
  for (const eligible of [
    ["claude", "gemini", "codex"],
    ["codex", "gemini", "claude"],
    ["gemini", "claude", "codex"],
    ["codex", "claude", "gemini"],
  ] as Pool[][]) {
    orders.add(allocationOrder(p, { kind: "code", eligible }).join(" > "));
  }
  // Band one: Claude (20 h) and Gemini (24 h), workers first; Codex (28 h) is more than a window later.
  assert.deepEqual([...orders], ["gemini > claude > codex"]);
});

test("round 2: quota at risk is computed at each deadline, so an early free-reset expiry is not hidden", () => {
  const now = R - 6 * day;
  const reset = [{ provider: "claude", remaining: 1, expires_at: now + day, anchor_effect: "keeps" }];
  // Sol: 20% used, measured 2 points per hour, reset expiring in 24 h: 80 − 48 = 32 points lost at the expiry,
  // although the full week burns more than 180.
  const sol = pool("claude", 20, 6 * day, { archive: measured(10), freeResets: reset });
  assert.ok(sol.spend_down < 0);
  assert.deepEqual(sol.expiring_deadlines, [
    { hours: 24, at_risk: 32 },
    { hours: 144, at_risk: 0 },
  ]);
  assert.equal(sol.expiring, 32);
  assert.equal(sol.deadline_hours, 24);
  const p = plan({ claude: sol, codex: pool("codex", 50, 6 * day) }, { used_percentage: 20, resets_at: now + W });
  assert.equal(blockReason(p, "claude", "code"), null);
  assert.deepEqual(p.order.code, ["claude", "codex"]);
  // Neon: 80 left, 6.5 points per window, the same expiry: 80 − 31.2 = 48.8 lost at 24 h.
  const neon = pool("claude", 20, 6 * day, { archive: measured(6.5), freeResets: reset });
  assert.equal(neon.expiring, 48.8);
  assert.equal(neon.deadline_hours, 24);
  // A shortfall before one deadline is covered from the next budget.
  assert.deepEqual(quotaAtRisk({ remaining: 10, headroom: 10, burnPerHour: 1, hoursToReset: 100, expiryHours: [20] }), [
    { hours: 20, at_risk: 0 },
    { hours: 100, at_risk: 10 },
  ]);
  // Spending lowers the risk at every later deadline.
  const charged = assignJobs(p, codeJobs(1, ["claude"]), { planner: "direct" });
  assert.equal(charged[0].pool, "claude");
});

test("round 2: Claude takes worker jobs only when the risk at some deadline covers the job (M6)", () => {
  const now = R - 6 * day;
  // 80 points left, default burn 0.48 points per hour, 159.375 h to reset: 3.5 points at risk.
  const claude = pool("claude", 20, 159.375 * hour, { nowSec: now });
  assert.equal(claude.expiring, 3.5);
  assert.equal(jobDeadline(claude, 4), null);
  assert.equal(jobDeadline(claude, 3), 159.38);
  const p = plan({ claude }, { used_percentage: 20, resets_at: now + W });
  assert.equal(blockReason(p, "claude", "code"), "no spare Claude quota that would expire");
  assert.equal(blockReason(p, "claude", "review"), null);
  // Each job spends the quota at risk: 79 − 0.48 × 150 = 7 points cover one 4-point job, not two.
  const seven = pool("claude", 21, 150 * hour, { nowSec: now });
  assert.equal(seven.expiring, 7);
  const a = assignJobs(plan({ claude: seven }, { used_percentage: 20, resets_at: now + W }), codeJobs(2), {
    planner: "direct",
  });
  assert.deepEqual(
    a.map(x => x.pool),
    ["claude", null],
  );
});

test("round 2: a free reset is spent on weekly exhaustion or imminent expiry, never on a five-hour stop", () => {
  const now = R - 6 * day;
  const later = [{ provider: "claude", remaining: 1, expires_at: R - day, anchor_effect: "keeps" }];
  // Claude at 20% weekly and 96% five-hour: the five-hour window returns within hours; keep the weekly reset.
  const claude = pool("claude", 20, 6 * day, { fiveHour: { used_percentage: 96, resets_at: now + hour } });
  assert.equal(claude.use_free_reset_now, false);
  assert.equal(pool("claude", 20, 6 * day, { freeResets: later }).use_free_reset_now, false);
  // Gemini at 96% five-hour is not under Claude's 95% safety stop either.
  const gemini = pool("gemini", 20, 6 * day, {
    fiveHour: geminiFive(96),
    freeResets: [{ provider: "gemini", remaining: 1, expires_at: R - day, anchor_effect: "unknown" }],
  });
  assert.equal(gemini.use_free_reset_now, false);
  // Imminent expiry (M4): used anything → use it; an unused window loses nothing by letting it lapse.
  const soon = [{ provider: "claude", remaining: 1, expires_at: now + hour, anchor_effect: "keeps" }];
  assert.equal(pool("claude", 1, 6 * day, { freeResets: soon }).use_free_reset_now, true);
  assert.equal(pool("claude", 0, 6 * day, { freeResets: soon }).use_free_reset_now, false);
});

test("round 2: a one-second backward reset shift keeps the canonical slot anchor", () => {
  const samples = [
    { at: R - W, used: 95, resets_at: R },
    { at: R - 4 * hour, used: 97, resets_at: R },
  ];
  const p = poolPlan({
    pool: "codex",
    weekly: { used_percentage: 97, resets_at: R - 1 },
    samples,
    nowSec: R - 4 * hour,
    defaults: planDefaults.pools.codex,
  });
  assert.equal(p.target_per_window, 5);
  assert.equal(p.window_budget_left, 3);
  assert.equal(p.window_ends_at, R);
});

test("round 2: the worker pool reports no window budget unless every member has one", () => {
  assert.equal(workerPool({}).window_budget_left_usd, null);
  const unused = poolPlan({
    pool: "codex",
    weekly: { used_percentage: 0, resets_at: null },
    nowSec: R,
    defaults: planDefaults.pools.codex,
  });
  assert.equal(workerPool({ codex: unused } as Record<string, Plan>).window_budget_left_usd, null);
});

test("round 3 blocker 3: a weekly window or Claude room filled by the batch admits no zero-cost job", () => {
  const now = R - 6 * day;
  const at = now - 60;
  // Codex at 96% weekly: coding costs 4 weekly points, reviews 0. The coding job fills the window to 100%.
  const jobs = [
    { at, pool: "codex", kind: "code", model: "m", pct_week: 4 },
    { at, pool: "codex", kind: "review", model: "m", pct_week: 0 },
  ] as Job[];
  const codex = pool("codex", 96, 6 * day, { jobs });
  assert.equal(codex.job_cost, 4);
  assert.equal(codex.review_cost, 0);
  const p = plan({ codex });
  assert.equal(blockReason(p, "codex", "review"), null);
  const a = assignJobs(p, [...codeJobs(1, ["codex"]), { id: "r", kind: "review", eligible: ["codex"] }]);
  assert.deepEqual(
    a.map(x => [x.pool, x.wait_until ?? null]),
    [
      ["codex", null],
      [null, iso(R)],
    ],
  );
  // Claude's room spent to zero by the batch: a job logged at zero five-hour points still waits.
  const claudeJobs = [{ at, pool: "claude", kind: "review", model: "m", pct_week: 1, pct_5h: 0 }] as Job[];
  const claude = pool("claude", 20, 6 * day, {
    jobs: claudeJobs,
    freeResets: [{ provider: "claude", remaining: 1, expires_at: R - day, anchor_effect: "keeps" }],
  });
  const c = plan({ claude }, { used_percentage: 50, resets_at: now + W });
  c.claude_orchestrator.room_5h = 0;
  assert.equal(blockReason(c, "claude", "review"), "Claude five-hour room is kept for the orchestrator");
});

test("round 3 follow-up: at a known Claude stop, an unknown worker waits for the stop's reset instead of holding", () => {
  const now = R - 6 * day;
  const p = plan({}, { used_percentage: 96, resets_at: now + 2 * hour });
  assert.equal(blockReason(p, "codex", "code"), p.stop.reason);
  const a = assignJobs(p, codeJobs(1, ["codex"]));
  assert.equal(a[0].action, "wait");
  assert.equal(a[0].wait_until, iso(now + 2 * hour));
});

test("round 3 follow-up: a worker vetoed until its five-hour reset keeps the review need its own quota cannot hold", () => {
  const now = R - 6 * day;
  const gemini = pool("gemini", 20, 6 * day, { fiveHour: geminiFive(10) });
  // Codex 90% weekly, six days left: 10 points hold 10 of its 16.4-point need; 6.4 points ($2.95) fall to Gemini.
  const fiveVetoed = pool("codex", 90, 6 * day, {
    fiveHour: { used_percentage: 100, resets_at: now + hour },
    credits: { drawing: true },
  });
  const p = plan({ codex: fiveVetoed, gemini });
  assert.deepEqual(p.workers.members, ["gemini"]);
  assert.equal(p.workers.review_need_usd, 2.95);
  // Gemini $3.696 (80 points at $0.0462) less $2.9536 (6.4 at $0.4615), rounded once for display.
  assert.equal(p.workers.headroom_usd, 0.74);
  // A weekly veto lasts until the weekly reset: its demand leaves the pool with it.
  const weeklyVetoed = pool("codex", 100, 6 * day, { fiveHour: { used_percentage: 10, resets_at: now + hour } });
  assert.equal(plan({ codex: weeklyVetoed, gemini }).workers.review_need_usd, 0);
});

test("round 3 blocker 5: the pooled reserve also wakes when a vetoed worker's veto lifts", () => {
  const now = R - 6 * day;
  // Codex 85% with six days left holds its whole 15 points for reviews; Gemini, at 100% five-hour, rejoins in an hour.
  const codex = pool("codex", 85, 6 * day, { fiveHour: { used_percentage: 5, resets_at: now + 2 * hour } });
  const gemini = pool("gemini", 20, 6 * day, {
    fiveHour: { used_percentage: 100, resets_at: now + hour },
    credits: { drawing: true },
  });
  const p = plan({ codex, gemini });
  assert.equal(blockReason(p, "codex", "code"), "worker pool review reserve");
  assert.equal(assignJobs(p, codeJobs(1, ["codex"]))[0].wait_until, iso(now + hour));
});

// Round 4 blocker 3: usage, costs and charges are settled to a millionth of a point, so floating-point residue
// neither admits a job into a full window nor holds back one that fits. Each case fails if one settle is removed.
const codexReviews = (used: number, reviews: [number, number][], five = 10) => {
  const now = R - 6 * day;
  const jobs = reviews.map(([week, fiveCost]) => ({
    at: now - 60,
    pool: "codex",
    kind: "review",
    model: "fixture",
    pct_week: week,
    pct_5h: fiveCost,
  }));
  return plan({
    codex: pool("codex", used, 6 * day, { jobs, fiveHour: { used_percentage: five, resets_at: now + hour } }),
  });
};
const startedReviews = (p: Plan, n: number) =>
  assignJobs(
    p,
    Array.from({ length: n }, (_, i) => ({ id: `r${i}`, kind: "review", eligible: ["codex"] })),
    { planner: "direct" },
  ).map(a => a.pool);

test("round 4 blocker 3: settled usage and costs fit exactly, and a full window admits nothing", () => {
  // 100 − 99.9 is 0.0999…94 unsettled: a 0.1-point review still fits.
  assert.deepEqual(startedReviews(codexReviews(99.9, [[0.1, 0]]), 2), ["codex", null]);
  // 0.3 − 0.1 − 0.1 leaves 0.0999…98 unsettled: all three 0.1-point reviews fit, the fourth waits.
  assert.deepEqual(startedReviews(codexReviews(99.7, [[0.1, 0]]), 4), ["codex", "codex", "codex", null]);
  // The median of 0.1 and 0.2 is 0.15000000000000002 unsettled: it fits the 0.15 points left.
  assert.deepEqual(
    startedReviews(
      codexReviews(99.85, [
        [0.1, 0],
        [0.2, 0],
      ]),
      2,
    ),
    ["codex", null],
  );
  // Five-hour 90% plus 0.2-point reviews passes 100 early unsettled: fifty fit, the fifty-first waits.
  const five = startedReviews(codexReviews(50, [[0, 0.2]], 90), 51);
  assert.equal(five.filter(Boolean).length, 50);
  assert.equal(five[50], null);
});

test("round 4 blocker 3: pacing budget and Claude room are charged at the same precision", () => {
  const now = R - 6 * day;
  const p = plan({ codex: pool("codex", 50, 6 * day, { fiveHour: { used_percentage: 10, resets_at: now + hour } }) });
  Object.assign(p.pools.codex, { job_cost: 0.01, job_cost_5h: 0, review_need: 0, window_budget_left: 0.1 });
  // 0.1 less ten 0.01 charges leaves 1e-17 unsettled: the eleventh job waits for the next slot.
  const paced = assignJobs(p, codeJobs(11, ["codex"]), { planner: "direct" });
  assert.equal(paced.filter(a => a.pool).length, 10);
  assert.equal(paced[10].wait_until, iso(p.pools.codex.window_ends_at));
  const planJobs = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ id: `p${i}`, kind: "plan", eligible: ["claude"] }));
  const roomRuns = (room: number, cost: number, n: number) => {
    const c = plan({ claude: pool("claude", 50, 6 * day) }, { used_percentage: 10, resets_at: now + 2 * hour });
    Object.assign(c.pools.claude, { plan_cost: 0, plan_cost_5h: cost });
    c.claude_orchestrator.room_5h = room;
    return assignJobs(c, planJobs(n), { planner: "direct" }).map(a => a.pool);
  };
  // 0.3 − 0.1 − 0.1 leaves 0.0999…98 unsettled: the third 0.1-point run still fits, the fourth waits.
  assert.deepEqual(roomRuns(0.3, 0.1, 4), ["claude", "claude", "claude", null]);
  // A five-hour cost from a median of 0.1 and 0.2 (0.15000000000000002) fits 0.15 points of room.
  assert.deepEqual(roomRuns(0.15, (0.1 + 0.2) / 2, 2), ["claude", null]);
});

test("round 4 blocker 6: worker headroom is compared unrounded at the same precision", () => {
  const now = R - 6 * day;
  const p = plan({ codex: pool("codex", 50, 6 * day, { fiveHour: { used_percentage: 10, resets_at: now + hour } }) });
  // $0.13845 left less $0.04615 held for reviews: a 0.2-point ($0.0923) job fits exactly, though the float
  // difference is 1e-17 short.
  Object.assign(p.pools.codex, { remaining: 0.3, review_need: 0.1, job_cost: 0.2, job_cost_5h: 0 });
  Object.assign(p.pools.codex, { window_budget_left: 10 });
  assert.equal(blockReason(p, "codex", "code"), null);
  p.pools.codex.job_cost = 0.20001;
  assert.equal(blockReason(p, "codex", "code"), "worker pool review reserve");
});
