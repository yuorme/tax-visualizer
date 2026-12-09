import assert from "node:assert/strict";
import { test } from "node:test";
import {
  allocationOrder,
  claudeFloor,
  freeResetPlan,
  median,
  mergeArchive,
  parseJobs,
  planDefaults,
  poolPlan,
  reviewReserve,
  reviewStats,
  slotBurns,
  validateJob,
  windowBurnStats,
  windowSec,
} from "../scripts/usage-plan.mjs";

const W = windowSec;
const R = 2_000_000_000; // weekly reset (seconds)
const hour = 3600;
const day = 24 * hour;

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

test("spend-down is remaining minus expected burn from the window median", () => {
  const archive = [3, 5, 7, 0].map((burn, i) => ({ start: R - (20 - i) * W, end: R - (19 - i) * W, burn, gap: false }));
  const nowSec = R - 50 * hour; // 10 windows left
  const plan = poolPlan({
    pool: "claude",
    weekly: { used_percentage: 40, resets_at: R },
    archive,
    nowSec,
    defaults: planDefaults.pools.claude,
  });
  assert.equal(plan.source, "history");
  assert.equal(plan.windows_left, 10);
  // median 5 * active share 0.75 * 10 windows = 37.5 expected; 60 remaining => 22.5 would expire
  assert.equal(plan.expected_burn, 37.5);
  assert.equal(plan.spend_down, 22.5);
  assert.equal(plan.projected_at_reset, 77.5);
  assert.equal(plan.target_per_window, 6);
});

test("Codex review reserve is large with 6 days left and about one review with 1 day left", () => {
  const defaults = planDefaults.pools.codex;
  const at = (days: number) =>
    poolPlan({
      pool: "codex",
      weekly: { used_percentage: 50, resets_at: R },
      nowSec: R - days * day,
      defaults,
    });
  const six = at(6);
  const one = at(1);
  assert.equal(six.review_cost, 2);
  assert.ok(six.review_reserve >= 14 && six.review_reserve <= 17, `6d reserve ${six.review_reserve}`);
  assert.ok(one.review_reserve >= defaults.review_cost && one.review_reserve <= 2.5 * defaults.review_cost);
  assert.ok(one.headroom > six.headroom + 10);
  assert.equal(reviewReserve({ remaining: 3, hoursToReset: 144, reviewsPerDay: 1.2, reviewCost: 2 }), 3);
  assert.equal(reviewReserve({ remaining: 50, hoursToReset: 144, reviewsPerDay: 0, reviewCost: 2 }), 0);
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

test("allocation puts Codex first while it has headroom, then pools by expiring value per hour", () => {
  const pools = {
    codex: { known: true, remaining: 60, headroom: 44, review_cost: 2, job_cost: 6, plan_usd: 200 },
    claude: { known: true, remaining: 80, headroom: 80, review_cost: 3, job_cost: 4, plan_usd: 20 },
    gemini: { known: true, remaining: 70, headroom: 70, review_cost: 4, job_cost: 8, plan_usd: 20 },
  } as Record<string, Record<string, number | boolean>>;
  pools.claude.expiring_usd_per_hour = 0.05;
  pools.gemini.expiring_usd_per_hour = 0.2;
  const claude = { room_5h: 40, job_cost_5h: 10 };
  assert.deepEqual(allocationOrder(pools, { kind: "code", claude }), ["codex", "gemini", "claude"]);
  // Codex headroom below one job: coders move on, but reviews may still spend the review reserve.
  pools.codex.headroom = 4;
  assert.deepEqual(allocationOrder(pools, { kind: "code", claude }), ["gemini", "claude"]);
  assert.deepEqual(allocationOrder(pools, { kind: "review", claude }), ["codex", "gemini", "claude"]);
  // Claude needs 5h room above its orchestrator floor; Gemini needs 5h room; eligibility is the caller's.
  assert.deepEqual(allocationOrder(pools, { kind: "code", claude: { room_5h: 5, job_cost_5h: 10 } }), ["gemini"]);
  assert.deepEqual(allocationOrder(pools, { kind: "code", claude, fiveHour: { gemini: 100 } }), ["claude"]);
  assert.deepEqual(allocationOrder(pools, { kind: "review", claude, eligible: ["claude", "gemini"] }), [
    "gemini",
    "claude",
  ]);
  // A pool at 100% weekly (drawing on credits) never gets work.
  pools.codex.remaining = 0;
  pools.codex.headroom = 0;
  assert.ok(!allocationOrder(pools, { kind: "review", claude }).includes("codex"));
});

test("the Claude orchestrator floor is measured per 5h window and shrinks as the window runs out", () => {
  const now = R;
  const peaks = [
    { resets_at: now - 3 * W, peak: 40 },
    { resets_at: now - 2 * W, peak: 50 },
    { resets_at: now - W, peak: 60 },
    { resets_at: now + W, peak: 99 }, // current window: not completed, ignored
  ];
  const jobs = [{ at: now - 2 * W - hour, pool: "claude", kind: "review", model: "opus", pct_5h: 10 }];
  const full = claudeFloor({ fiveHour: { used_percentage: 20, resets_at: now + W }, peaks, jobs, nowSec: now });
  assert.equal(full.source, "history");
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

test("free resets: an anchor-keeping reset expiring before the weekly reset is quota to schedule", () => {
  const nowSec = R - 6 * day;
  const claudeReset = [{ provider: "claude", remaining: 1, expires_at: R - day, anchor_effect: "keeps" }];
  const plan = poolPlan({
    pool: "claude",
    weekly: { used_percentage: 20, resets_at: R },
    nowSec,
    defaults: planDefaults.pools.claude,
    freeResets: claudeReset,
    fiveHour: { used_percentage: 50, resets_at: nowSec + W },
  });
  assert.equal(plan.free_resets, 1);
  assert.equal(plan.free_reset_capacity, 100);
  assert.equal(plan.use_free_reset_now, false);
  const without = poolPlan({
    pool: "claude",
    weekly: { used_percentage: 20, resets_at: R },
    nowSec,
    defaults: planDefaults.pools.claude,
  });
  assert.equal(plan.spend_down - without.spend_down, 100);
  // Blocked by the 5h safety stop during a work block: use it now.
  const blocked = freeResetPlan({
    entries: claudeReset,
    pool: "claude",
    resetsAt: R,
    nowSec,
    remaining: 80,
    reviewCost: 3,
    fiveHourUsed: 96,
    safety5h: 95,
  });
  assert.equal(blocked.use_free_reset_now, true);
  // A reset that outlives the weekly window is not expiring quota this week.
  const later = freeResetPlan({
    entries: [{ provider: "claude", remaining: 1, expires_at: R + day, anchor_effect: "keeps" }],
    pool: "claude",
    resetsAt: R,
    nowSec,
    remaining: 80,
    reviewCost: 3,
    fiveHourUsed: 10,
    safety5h: 95,
  });
  assert.equal(later.free_reset_capacity, 0);
  // Codex re-anchors to +7d: never counted as capacity, used only near empty with a long wait ahead.
  const codex = (remaining: number, resetsAt: number) =>
    freeResetPlan({
      entries: [{ provider: "codex", remaining: 1, expires_at: null, anchor_effect: "re-anchors" }],
      pool: "codex",
      resetsAt,
      nowSec,
      remaining,
      reviewCost: 2,
      fiveHourUsed: undefined,
      safety5h: 95,
    });
  assert.equal(codex(1, R).free_reset_capacity, 0);
  assert.equal(codex(1, R).use_free_reset_now, true);
  assert.equal(codex(30, R).use_free_reset_now, false);
  assert.equal(codex(1, nowSec + 5 * hour).use_free_reset_now, false);
});
