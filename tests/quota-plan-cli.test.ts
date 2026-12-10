// Fix round 3 regressions for the quota planner, built from the round-3 reviewer's CLI scenarios: each case runs
// `scripts/limits.mjs --json --jobs` against a fixture home with a fixed clock.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { type TestContext, test } from "node:test";

const H = 3600;
const D = 24 * H;
const iso = (sec: number) => new Date(sec * 1000).toISOString();
const cli = resolve(import.meta.dirname, "../scripts/limits.mjs");
type Pool = "claude" | "codex" | "gemini";
const job = (id: string, kind: string, ...eligible: Pool[]) => ({ id, kind, eligible });

function fixture(t: TestContext) {
  const home = mkdtempSync(join(tmpdir(), "tax-quota-r3-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const now = Math.floor(Date.now() / 1000);
  const write = (rel: string, data: string) => {
    const file = join(home, rel);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, data);
    return file;
  };
  // A Claude probe that always fails, so --refresh cannot replace the status reading.
  const failingProbe = write("no-claude", "#!/bin/sh\nexit 1\n");
  chmodSync(failingProbe, 0o700);
  const setClaude = (five: number, week: number, at = now, fiveReset = now + 4 * H) =>
    write(
      ".claude/rate-limits.json",
      JSON.stringify({
        updated: at,
        source_at: at,
        five_hour: { used_percentage: five, resets_at: fiveReset, source_at: at },
        seven_day: { used_percentage: week, resets_at: now + 6 * D, source_at: at },
      }),
    );
  const setGemini = (
    five: number,
    week: number,
    fiveReset: number | null = now + 5 * H,
    weekReset: number | null = now + 6 * D,
  ) => {
    const bucket = (id: string, used: number, at: number | null) => ({
      id,
      remaining_fraction: (100 - used) / 100,
      ...(at === null ? {} : { reset_time: iso(at) }),
    });
    const body = {
      status: "SUCCESS",
      command: {
        data: {
          groups: [
            {
              name: "Gemini Models",
              buckets: [bucket("gemini-5h", five, fiveReset), bucket("gemini-weekly", week, weekReset)],
            },
          ],
        },
      },
    };
    chmodSync(write("agy", `#!/bin/sh\nprintf '%s\\n' '${JSON.stringify(body)}'\n`), 0o700);
  };
  // One rollout record: weekly window, optional five-hour window (reset may be null) and a credits balance.
  const codexLine = (
    at: number,
    week: number,
    weekReset: number,
    five?: number,
    fiveReset?: number | null,
    balance = 10,
  ) =>
    JSON.stringify({
      timestamp: iso(at),
      payload: {
        rate_limits: {
          secondary: { used_percent: week, window_minutes: 10080, resets_at: weekReset },
          primary: five === undefined ? null : { used_percent: five, window_minutes: 300, resets_at: fiveReset },
          credits: { has_credits: true, unlimited: false, balance: String(balance) },
        },
      },
    });
  const writeCodex = (...lines: string[]) => write(".codex/sessions/rollout-1.jsonl", `${lines.join("\n")}\n`);
  const read = (jobs: object[], at = now, ...flags: string[]) => {
    const clock = write("clock.cjs", `Date.now = () => ${at * 1000};`);
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      TAX_LIMITS_HOME: home,
      TAX_LIMITS_CLAUDE: failingProbe,
      TAX_LIMITS_AGY: join(home, "agy"),
    };
    delete env.CI;
    delete env.CLAUDE_AGENTS_ACTIVE;
    return JSON.parse(
      execFileSync(process.execPath, ["--require", clock, cli, "--json", "--jobs", JSON.stringify(jobs), ...flags], {
        env,
        encoding: "utf8",
        timeout: 10_000,
      }),
    );
  };
  return { home, now, write, setClaude, setGemini, codexLine, writeCodex, read };
}

test("round 3 blocker 1: Claude's global stop holds through a failed refresh until reset or a valid newer reading", t => {
  const f = fixture(t);
  // 97% observed 16 minutes ago, reset four hours out, and the forced refresh fails.
  f.setClaude(97, 10, f.now - 16 * 60);
  f.setGemini(20, 20);
  const stale = f.read([job("work", "code", "gemini")], f.now, "--refresh");
  assert.equal(stale.claude.five_hour, null);
  assert.match(stale.plan.stop.reason, /95% stop.*last reading 16 min old/);
  assert.equal(stale.plan.stop.until, f.now + 4 * H);
  assert.equal(stale.plan.planner, "direct");
  assert.deepEqual(
    stale.plan.assignments.map((a: { pool: string | null; wait_until: string }) => [a.pool, a.wait_until]),
    [[null, iso(f.now + 4 * H)]],
  );
  // The same reading after its reset proves nothing: no stop.
  f.setClaude(97, 10, f.now - 16 * 60, f.now - 60);
  assert.equal(f.read([job("work", "code", "gemini")], f.now, "--refresh").plan.stop, undefined);
  // A future-dated reading (after a backward clock step) proves nothing either.
  f.setClaude(97, 10, f.now + 10 * 60);
  assert.equal(f.read([job("work", "code", "gemini")], f.now, "--refresh").plan.stop, undefined);
  // A valid newer reading below 95% lifts it.
  f.setClaude(40, 10);
  const fresh = f.read([job("work", "code", "gemini")]);
  assert.equal(fresh.plan.stop, undefined);
  assert.equal(fresh.plan.assignments[0].pool, "gemini");
});

test("round 3 follow-up: the CLI stops at exactly 95% Claude five-hour, not only above it", t => {
  const f = fixture(t);
  f.setGemini(20, 20);
  f.setClaude(95, 10);
  const exact = f.read([job("work", "code", "gemini")]);
  assert.match(exact.plan.stop.reason, /95% stop/);
  assert.equal(exact.plan.assignments[0].wait_until, iso(f.now + 4 * H));
  f.setClaude(94.9, 10);
  assert.equal(f.read([job("work", "code", "gemini")]).plan.stop, undefined);
});

test("round 3 blocker 2: a balance drop after a passed reset still vetoes Codex, measured from the first block after it", t => {
  const f = fixture(t);
  const shortReset = f.now + H;
  f.setClaude(30, 100, f.now + 2 * H, f.now + 5 * H);
  // The five-hour row expires at shortReset; two later weekly-only rows report balance 10, then 9.
  f.writeCodex(
    f.codexLine(shortReset - 60, 95, f.now + 6 * D, 100, shortReset, 10),
    f.codexLine(shortReset + 50, 95, f.now + 6 * D, undefined, undefined, 10),
    f.codexLine(shortReset + 700, 95, f.now + 6 * D, undefined, undefined, 9),
  );
  const later = f.read([job("review", "review", "codex")], f.now + 2 * H);
  assert.equal(later.credits.codex.spent_in_session, 1);
  assert.equal(later.credits.codex.drawing, true);
  assert.equal(later.plan.vetoes.codex, "drawing credits");
  assert.equal(later.plan.assignments[0].pool, null);
  // Control: a draw before the reset (10 -> 9 before shortReset) is still cleared by it.
  f.writeCodex(
    f.codexLine(shortReset - 120, 95, f.now + 6 * D, 100, shortReset, 10),
    f.codexLine(shortReset - 60, 95, f.now + 6 * D, 100, shortReset, 9),
    f.codexLine(shortReset + 700, 95, f.now + 6 * D, undefined, undefined, 9),
  );
  const cleared = f.read([job("review", "review", "codex")], f.now + 2 * H);
  assert.equal(cleared.credits.codex.spent_in_session, 0);
  assert.equal(cleared.plan.vetoes.codex, undefined);
  assert.equal(cleared.plan.assignments[0].pool, "codex");
});

test("round 3 blocker 2: a 100% Codex five-hour window with a null reset keeps its usage and vetoes", t => {
  const f = fixture(t);
  f.setClaude(30, 100, f.now + 2 * H, f.now + 5 * H);
  f.writeCodex(f.codexLine(f.now, 15, f.now + 6 * D, 100, null, 9));
  const out = f.read([job("work", "code", "codex")], f.now + 2 * H);
  assert.deepEqual(out.codex.five_hour, { used_percentage: 100, resets_at: null });
  assert.equal(out.plan.pools.codex.five_hour_used, 100);
  assert.equal(out.plan.vetoes.codex, "drawing credits");
  // The blocking window's reset is unknown: hold and re-read, never a guessed wait.
  assert.equal(out.plan.assignments[0].pool, null);
  assert.equal(out.plan.assignments[0].action, "hold");
});

test("round 3 blocker 3: a batch that fills Codex's five-hour window admits no zero-cost review after it", t => {
  const f = fixture(t);
  f.setClaude(30, 100);
  f.writeCodex(f.codexLine(f.now, 40, f.now + 6 * D, 75, f.now + H));
  // A logged Codex review that moved the five-hour window by zero points.
  f.write(
    ".claude/rate-limits-jobs.jsonl",
    `${JSON.stringify({ at: f.now - 60, pool: "codex", kind: "review", model: "fixture", pct_week: 2, pct_5h: 0 })}\n`,
  );
  const { plan } = f.read([job("work", "code", "codex"), job("review", "review", "codex")]);
  assert.equal(plan.pools.codex.five_hour_used, 75);
  assert.deepEqual(
    plan.assignments.map((a: { pool: string | null; cost_5h?: number; wait_until?: string }) => [
      a.pool,
      a.cost_5h ?? a.wait_until,
    ]),
    [
      ["codex", 25],
      [null, iso(f.now + H)],
    ],
  );
});

test("round 3 blocker 4: no planner run takes the only slot a pending review needs", t => {
  const f = fixture(t);
  // Codex and Claude vetoed; Gemini at 95% weekly can take the one 4-point review, and Gemini never plans.
  f.setClaude(30, 100);
  f.writeCodex(f.codexLine(f.now, 100, f.now + 6 * D));
  f.setGemini(0, 95);
  const { plan } = f.read([job("review", "review", "gemini")]);
  assert.equal(plan.planner, "direct");
  assert.equal(plan.assignments[0].pool, "gemini");
  // Claude with room for its planner run: Haiku plans.
  f.setClaude(30, 20);
  const roomy = f.read([job("review", "review", "gemini")]).plan;
  assert.equal(roomy.planner, "claude");
  assert.equal(roomy.planner_model, "haiku");
  assert.equal(roomy.assignments[0].pool, "gemini");
});

test("round 3 blocker 5: flexible coding goes to the pool that keeps a queued Codex-only review runnable", t => {
  const f = fixture(t);
  f.setClaude(30, 100);
  // Codex 94% weekly with a day left: its last 6 points fit either the coding job or the review, not both.
  f.writeCodex(f.codexLine(f.now, 94, f.now + D, 5, f.now + H));
  f.setGemini(20, 20);
  const { plan } = f.read([job("code", "code", "codex", "gemini"), job("review", "review", "codex")]);
  assert.deepEqual(
    plan.assignments.map((a: { pool: string | null }) => a.pool),
    ["gemini", "codex"],
  );
  // With no review queued, coding still leaves Codex's own review need in place.
  const alone = f.read([job("code", "code", "codex", "gemini")]).plan;
  assert.equal(alone.assignments[0].pool, "gemini");
});

test("round 3 blocker 5: a reserve-blocked job wakes at the next worker reset that restores shared headroom", t => {
  const f = fixture(t);
  f.setClaude(30, 100);
  // Codex 85% with six days left holds its review need; Gemini at 85% resets in one hour.
  f.writeCodex(f.codexLine(f.now, 85, f.now + 6 * D, 5, f.now + 2 * H));
  f.setGemini(90, 85, f.now + 5 * H, f.now + H);
  const before = f.read([job("work", "code", "codex")]);
  assert.equal(before.plan.assignments[0].pool, null);
  assert.equal(before.plan.assignments[0].wait_until, iso(f.now + H));
  // Replaying Gemini's reset: the same job starts.
  f.setGemini(90, 0, f.now + 5 * H, null);
  const after = f.read([job("work", "code", "codex")], f.now + H + 60);
  assert.equal(after.plan.assignments[0].pool, "codex");
});

test("round 3 blocker 6: a Claude overage flag from before a confirmed reset no longer vetoes Claude", t => {
  const f = fixture(t);
  const previous = f.now - 2 * 60;
  const oldReset = f.now - 60;
  // Fresh status: the five-hour window reset to 0%; a two-minute-old probe saw 100% and overage in use.
  f.setClaude(0, 10, f.now, f.now + 5 * H);
  const overage = (fiveReset: number) => ({
    updated: previous,
    source_at: previous,
    five_hour: { used_percentage: 100, resets_at: fiveReset, source_at: previous },
    overage: { using: true, status: "allowed", source_at: previous },
  });
  const observation = f.write(
    `.claude/rate-limits-readings/${previous * 1000}-abcdef.json`,
    JSON.stringify(overage(oldReset)),
  );
  const claudeJob = job("work", "plan", "claude");
  const out = f.read([claudeJob]);
  assert.equal(out.claude.five_hour.used_percentage, 0);
  assert.equal(out.credits.claude.drawing, false);
  assert.equal(out.plan.vetoes.claude, undefined);
  assert.equal(out.plan.assignments[0].pool, "claude");
  // Control: the same flag bound to the current window (same reset) still vetoes.
  f.setClaude(40, 10, f.now, f.now + 5 * H);
  writeFileSync(observation, JSON.stringify(overage(f.now + 5 * H)));
  const drawing = f.read([claudeJob]);
  assert.equal(drawing.credits.claude.drawing, true);
  assert.equal(drawing.plan.vetoes.claude, "drawing credits");
  assert.equal(drawing.plan.assignments[0].wait_until, iso(f.now + 5 * H));
  // A flag read with a window whose reset is still ahead, while the current reading shows another reset: a reset
  // (for example a free one) came in between, so the flag no longer applies.
  writeFileSync(observation, JSON.stringify(overage(f.now + 30 * 60)));
  assert.equal(f.read([claudeJob]).credits.claude.drawing, false);
});

test("round 3 blocker 7: a newer metadata-only rollout falls back to the most recent quota observation", t => {
  const f = fixture(t);
  // The Dec 12 wake: Codex weekly at 100% and drawing until its reset.
  const reset = f.now + H;
  f.writeCodex(
    f.codexLine(f.now, 100, reset, undefined, undefined, 1758.19),
    f.codexLine(f.now + 60, 100, reset, undefined, undefined, 1729.62),
  );
  f.setClaude(20, 10, reset - 60, reset + H);
  const codexJob = job("work", "code", "codex");
  const before = f.read([codexJob], reset - 60);
  assert.equal(before.plan.vetoes.codex, "drawing credits");
  assert.equal(before.plan.assignments[0].wait_until, iso(reset));
  const after = f.read([codexJob], reset + 60);
  assert.equal(after.plan.assignments[0].pool, "codex");
  // A newer session that has written only its metadata.
  const meta = f.write(".codex/sessions/rollout-2.jsonl", `${JSON.stringify({ type: "session_meta" })}\n`);
  utimesSync(meta, reset, reset);
  utimesSync(join(f.home, ".codex/sessions/rollout-1.jsonl"), f.now + 60, f.now + 60);
  const hidden = f.read([codexJob], reset + 60);
  assert.deepEqual(hidden.codex.weekly, { used_percentage: 0, resets_at: null });
  assert.equal(hidden.plan.assignments[0].pool, "codex");
  assert.equal(f.read([codexJob], reset - 60).plan.vetoes.codex, "drawing credits");
});

// Round 4 regressions, from the round-4 reviewer's CLI scenarios.
type Assignment = { pool: string | null; wait_until?: string };
const pools = (plan: { assignments: Assignment[] }) => plan.assignments.map(a => a.pool);

// A Claude probe observation of the five-hour window, saved as the refresh helper saves it.
function writeProbe(f: ReturnType<typeof fixture>, at: number, five: number, reset: number, tag: string) {
  return f.write(
    `.claude/rate-limits-readings/${at * 1000}-${tag}.json`,
    JSON.stringify({
      updated: at,
      source_at: at,
      five_hour: { used_percentage: five, resets_at: reset, source_at: at },
    }),
  );
}

test("round 4 blocker 1: a future-dated probe cannot erase the last valid observation's stop", t => {
  const f = fixture(t);
  // 97% observed 16 minutes ago, reset four hours out, and the forced refresh fails.
  f.setClaude(97, 10, f.now - 16 * 60);
  f.setGemini(20, 20);
  const pending = [job("worker", "code", "gemini")];
  writeProbe(f, f.now + 60, 20, f.now + 4 * H, "aaaaaa");
  const out = f.read(pending, f.now, "--refresh");
  assert.equal(out.claude.five_hour, null);
  assert.match(out.plan.stop.reason, /95% stop.*last reading 16 min old/);
  assert.equal(out.plan.stop.until, f.now + 4 * H);
  assert.deepEqual(
    out.plan.assignments.map((a: Assignment) => [a.pool, a.wait_until]),
    [[null, iso(f.now + 4 * H)]],
  );
  // A probe whose file timestamp alone is future-dated proves nothing either, though its reading looks newest.
  f.write(
    `.claude/rate-limits-readings/${(f.now - 60) * 1000}-cccccc.json`,
    JSON.stringify({
      updated: f.now + 60,
      source_at: f.now - 60,
      five_hour: { used_percentage: 20, resets_at: f.now + 4 * H, source_at: f.now - 60 },
    }),
  );
  assert.match(f.read(pending, f.now, "--refresh").plan.stop.reason, /95% stop/);
  // A valid observation newer than the stop still lifts it, with the future-dated probes present.
  writeProbe(f, f.now - 5 * 60, 40, f.now + 4 * H, "bbbbbb");
  assert.equal(f.read(pending, f.now, "--refresh").plan.stop, undefined);
});

test("round 4 blocker 2: a newer weekly-only rollout keeps the older unreset five-hour window and credit draw", t => {
  const f = fixture(t);
  f.setClaude(30, 100);
  const pending = [job("codex-only", "review", "codex")];
  // Older rollout: five-hour at 100% with an hour to reset, balance falling from 10 to 9.
  const older = f.writeCodex(
    f.codexLine(f.now - 120, 40, f.now + 6 * D, 100, f.now + H, 10),
    f.codexLine(f.now - 60, 40, f.now + 6 * D, 100, f.now + H, 9),
  );
  const newerRollout = (five: number | undefined, week: number, balance: number) => {
    const file = f.write(
      ".codex/sessions/rollout-2.jsonl",
      `${f.codexLine(f.now - 30, week, f.now + 6 * D, five, five === undefined ? undefined : f.now + H, balance)}\n`,
    );
    utimesSync(file, f.now - 30, f.now - 30);
    utimesSync(older, f.now - 60, f.now - 60);
  };
  newerRollout(undefined, 40, 9);
  const out = f.read(pending);
  assert.deepEqual(out.codex.five_hour, { used_percentage: 100, resets_at: f.now + H });
  assert.equal(out.credits.codex.spent_in_session, 1);
  assert.equal(out.plan.vetoes.codex, "drawing credits");
  assert.deepEqual(
    out.plan.assignments.map((a: Assignment) => [a.pool, a.wait_until]),
    [[null, iso(f.now + H)]],
  );
  // The draw alone, with the older five-hour window not full, still vetoes: the baseline is carried forward.
  f.writeCodex(f.codexLine(f.now - 60, 40, f.now + 6 * D, 50, f.now + H, 10));
  newerRollout(undefined, 40, 9);
  const draw = f.read(pending);
  assert.equal(draw.codex.five_hour.used_percentage, 50);
  assert.equal(draw.credits.codex.spent_in_session, 1);
  assert.equal(draw.plan.vetoes.codex, "drawing credits");
  // A weekly reset between the rollouts ends the older baseline: the balance it saw says nothing about now.
  newerRollout(undefined, 5, 9);
  const reset = f.read(pending);
  assert.equal(reset.credits.codex.spent_in_session, 0);
  assert.equal(reset.plan.vetoes.codex, undefined);
  assert.equal(reset.plan.assignments[0].pool, "codex");
  // A reset inside the newer rollout (an unused weekly window re-anchored early) also ends the older baseline,
  // though its last window alone does not show one.
  f.writeCodex(f.codexLine(f.now - 60, 0, f.now + 6 * D, 50, f.now + H, 10));
  const inside = f.write(
    ".codex/sessions/rollout-2.jsonl",
    `${[
      f.codexLine(f.now - 50, 0, f.now + 6 * D, undefined, undefined, 10),
      f.codexLine(f.now - 40, 3, f.now + 6 * D, undefined, undefined, 10),
      f.codexLine(f.now - 30, 0, f.now + 7 * D, undefined, undefined, 9),
    ].join("\n")}\n`,
  );
  utimesSync(inside, f.now - 30, f.now - 30);
  utimesSync(older, f.now - 60, f.now - 60);
  const insideReset = f.read(pending);
  assert.equal(insideReset.codex.five_hour.used_percentage, 50);
  assert.equal(insideReset.credits.codex.spent_in_session, 0);
  assert.equal(insideReset.plan.assignments[0].pool, "codex");
  // An older five-hour window whose reset has passed is not carried.
  f.writeCodex(f.codexLine(f.now - 60, 40, f.now + 6 * D, 100, f.now - 10, 9));
  newerRollout(undefined, 40, 9);
  const passed = f.read(pending);
  assert.equal(passed.codex.five_hour, null);
  assert.equal(passed.plan.assignments[0].pool, "codex");
  // A newer rollout that holds both windows is read on its own, as before.
  f.writeCodex(f.codexLine(f.now - 60, 40, f.now + 6 * D, 100, f.now + H, 10));
  newerRollout(20, 40, 10);
  const full = f.read(pending);
  assert.equal(full.codex.five_hour.used_percentage, 20);
  assert.equal(full.plan.assignments[0].pool, "codex");
});

// Logged Codex jobs that set the measured costs: each entry is [kind, pct_week, pct_5h].
function logCodexJobs(f: ReturnType<typeof fixture>, ...entries: [string, number, number][]) {
  f.write(
    ".claude/rate-limits-jobs.jsonl",
    entries
      .map(([kind, week, five]) =>
        JSON.stringify({ at: f.now - 60, pool: "codex", kind, model: "fixture", pct_week: week, pct_5h: five }),
      )
      .join("\n") + "\n",
  );
}

test("round 4 blocker 3: a fractional review that fills Codex weekly admits no zero-cost job after it", t => {
  const f = fixture(t);
  f.setClaude(30, 100);
  f.writeCodex(f.codexLine(f.now, 99.8, f.now + D, 25, f.now + H));
  logCodexJobs(f, ["review", 0.2, 0], ["code", 0, 0]);
  const { plan } = f.read([job("last-review", "review", "codex"), job("zero", "code", "codex")]);
  assert.equal(plan.pools.codex.remaining, 0.2);
  assert.deepEqual(
    plan.assignments.map((a: Assignment) => [a.pool, a.wait_until]),
    [
      ["codex", undefined],
      [null, iso(f.now + D)],
    ],
  );
});

test("round 4 blocker 6: admission uses unrounded worker headroom, so an exact-fit coding job starts", t => {
  const f = fixture(t);
  f.setClaude(30, 100);
  // Codex 97% weekly with six days left and no review need: a 3-point job fits exactly ($1.3845 of $1.3845).
  f.writeCodex(f.codexLine(f.now, 97, f.now + 6 * D, 20, f.now + H));
  logCodexJobs(f, ["review", 0, 10], ["code", 3, 25]);
  const { plan } = f.read([job("exact-fit", "code", "codex")]);
  assert.equal(plan.pools.codex.remaining, 3);
  assert.equal(plan.pools.codex.review_need, 0);
  assert.equal(plan.workers.headroom_usd, 1.38); // Displayed rounded.
  assert.equal(plan.assignments[0].pool, "codex");
  // A hundredth of a point more no longer fits and waits.
  logCodexJobs(f, ["review", 0, 10], ["code", 3.01, 25]);
  assert.equal(f.read([job("over", "code", "codex")]).plan.assignments[0].pool, null);
});

test("round 4 blocker 5: two flexible reviews leave the Codex five-hour slot to a Codex-only review", t => {
  const f = fixture(t);
  f.setClaude(30, 100);
  f.setGemini(60, 20);
  // Codex five-hour at 90% fits one 10-point review; Gemini fits both flexible ones.
  f.writeCodex(f.codexLine(f.now, 94, f.now + D, 90, f.now + H));
  const codexOnly = job("codex-only", "review", "codex");
  const flex = (id: string) => job(id, "review", "codex", "gemini");
  assert.deepEqual(pools(f.read([flex("flex1"), flex("flex2"), codexOnly]).plan), ["gemini", "gemini", "codex"]);
  // Placement does not depend on where the provider-only job sits.
  assert.deepEqual(pools(f.read([flex("flex1"), codexOnly, flex("flex2")]).plan), ["gemini", "codex", "gemini"]);
  // With no Codex-only job queued, the first flexible review still goes to Codex first.
  assert.deepEqual(pools(f.read([flex("flex1"), flex("flex2")]).plan), ["codex", "gemini"]);
  // The search is exact, not fewest-pools-first: here every job may use both pools, but Gemini's five-hour window
  // fits two reviews and no coding job, so the reviews go to Gemini and the coding job keeps Codex's slot.
  f.write(
    ".claude/rate-limits-jobs.jsonl",
    `${(
      [
        ["codex", "review", 10],
        ["codex", "code", 10],
        ["gemini", "review", 10],
        ["gemini", "code", 50],
      ] as const
    )
      .map(([p, kind, five]) =>
        JSON.stringify({ at: f.now - 60, pool: p, kind, model: "fixture", pct_week: 1, pct_5h: five }),
      )
      .join("\n")}\n`,
  );
  f.writeCodex(f.codexLine(f.now, 50, f.now + 6 * D, 90, f.now + H));
  const mixed = f.read([flex("flex1"), flex("flex2"), job("code", "code", "codex", "gemini")]).plan;
  assert.deepEqual(pools(mixed), ["gemini", "gemini", "codex"]);
  f.writeCodex(f.codexLine(f.now, 94, f.now + D, 90, f.now + H));
  f.write(".claude/rate-limits-jobs.jsonl", "");
  // Past six later jobs the score is greedy, fewest pools first: five Claude-only reviews (Claude is vetoed) behind
  // the Codex-only one still leave it its slot.
  const claudeOnly = Array.from({ length: 5 }, (_, i) => job(`claude-${i}`, "review", "claude"));
  assert.deepEqual(pools(f.read([flex("flex1"), flex("flex2"), codexOnly, ...claudeOnly]).plan), [
    "gemini",
    "gemini",
    "codex",
    ...claudeOnly.map(() => null),
  ]);
});

test("round 4 blocker 4: the preflight with pending jobs keeps Haiku off the only Claude slot", async t => {
  const f = fixture(t);
  const { planLines } = await import(new URL("../scripts/limits.mjs", import.meta.url).href);
  const plannerLine = (plan: object) => (planLines(plan) as string[]).find(line => line.includes("| planner "));
  // Claude 50% five-hour leaves about 15 points of room: one 10-point run, planner or review, not both.
  f.setClaude(50, 20, f.now, f.now + 5 * H);
  const pending = [job("claude-only", "review", "claude")];
  // Without the pending jobs the preflight cannot see the review, which is why CLAUDE.md passes them; the text
  // output says to confirm.
  const blind = f.read([]).plan;
  assert.equal(blind.planner, "claude");
  assert.match(plannerLine(blind) ?? "", /planner claude \(haiku\); confirm with --jobs before launching$/);
  const preflight = f.read(pending).plan;
  assert.match(plannerLine(preflight) ?? "", /planner direct$/);
  assert.equal(preflight.stop, undefined);
  assert.equal(preflight.planner, "direct");
  assert.equal(preflight.planner_model, null);
  assert.equal(preflight.assignments[0].pool, "claude");
  // At the stop the preflight says so before any planner run: direct, and every job waits.
  f.setClaude(96, 20, f.now, f.now + 5 * H);
  const stopped = f.read(pending).plan;
  assert.match(stopped.stop.reason, /95% stop/);
  assert.equal(stopped.planner, "direct");
  assert.equal(stopped.assignments[0].wait_until, iso(f.now + 5 * H));
});

test("round 4 follow-up: an explicit planner job never starts on Gemini or Codex", t => {
  const f = fixture(t);
  f.setClaude(30, 100);
  f.setGemini(20, 20);
  f.writeCodex(f.codexLine(f.now, 20, f.now + 6 * D, 5, f.now + H));
  const out = f.read([job("explicit-planner", "plan", "gemini", "codex")]);
  assert.equal(out.plan.assignments[0].pool, null);
  assert.equal(out.plan.assignments[0].action, "hold");
  // Listed with Claude, the planner job goes to Claude.
  f.setClaude(30, 20);
  assert.equal(f.read([job("planner", "plan", "gemini", "claude")]).plan.assignments[0].pool, "claude");
});
