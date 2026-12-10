import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { type TestContext, test } from "node:test";

function fixture(t: TestContext) {
  const home = mkdtempSync(join(tmpdir(), "tax-burn-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const write = (name: string, contents: string) => {
    const path = join(home, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, contents);
    return path;
  };
  const now = Math.floor(Date.now() / 1000);
  const env: NodeJS.ProcessEnv = { ...process.env, TAX_LIMITS_HOME: home };
  delete env.TAX_LIMITS_CLAUDE;
  delete env.TAX_LIMITS_AGY;
  delete env.CLAUDE_AGENTS_ACTIVE;
  delete env.CI;

  const setClaude = (fiveUsed: number, fiveReset: number, sevenUsed: number, sevenReset: number, at = now) =>
    write(
      ".claude/rate-limits.json",
      JSON.stringify({
        updated: at,
        source_at: at,
        five_hour: { used_percentage: fiveUsed, resets_at: fiveReset, source_at: at },
        seven_day: { used_percentage: sevenUsed, resets_at: sevenReset, source_at: at },
      }),
    );

  const setCodex = (usedPercent: number, resetsAt: number) =>
    write(
      ".codex/sessions/rollout-1.jsonl",
      JSON.stringify({
        payload: {
          rate_limits: { secondary: { used_percent: usedPercent, window_minutes: 10080, resets_at: resetsAt } },
        },
      }),
    );

  const mockAgy = (code: string) => {
    env.TAX_LIMITS_AGY = write("mock-agy", `#!/usr/bin/env node\n${code}\n`);
    chmodSync(env.TAX_LIMITS_AGY, 0o700);
    env.PATH = `${dirname(process.execPath)}:${env.PATH ?? ""}`;
  };

  const runLimits = (args: string[] = [], atSec?: number, extraRequire?: string, cleanEnv = false) => {
    const nodeArgs: string[] = [];
    if (atSec !== undefined) {
      nodeArgs.push("--require", write("clock.cjs", `Date.now = () => ${Math.round(atSec * 1000)};`));
    }
    if (extraRequire) nodeArgs.push("--require", extraRequire);
    const runEnv = { ...env };
    if (cleanEnv) {
      delete runEnv.NODE_TEST_CONTEXT;
      delete runEnv.npm_lifecycle_event;
    }
    return execFileSync(
      process.execPath,
      [...nodeArgs, resolve(import.meta.dirname, "../scripts/limits.mjs"), ...args],
      {
        env: runEnv,
        encoding: "utf8",
        timeout: 5000,
      },
    ).trim();
  };

  const readHistory = () => JSON.parse(readFileSync(join(home, ".claude/rate-limits-history.json"), "utf8"));

  return { home, now, env, write, setClaude, setCodex, mockAgy, runLimits, readHistory };
}

function agyPayload(
  fiveRemaining: number,
  fiveResetIso: string | null,
  weeklyRemaining: number,
  weeklyResetIso: string | null,
  claudeThreeP?: {
    fiveRemaining: number;
    fiveResetIso: string | null;
    weeklyRemaining: number;
    weeklyResetIso: string | null;
  },
) {
  const groups = [
    {
      name: "Gemini Models",
      buckets: [
        {
          id: "gemini-weekly",
          window: "weekly",
          remaining_fraction: weeklyRemaining,
          ...(weeklyResetIso ? { reset_time: weeklyResetIso } : {}),
        },
        {
          id: "gemini-5h",
          window: "5h",
          remaining_fraction: fiveRemaining,
          ...(fiveResetIso ? { reset_time: fiveResetIso } : {}),
        },
      ],
    },
  ];
  if (claudeThreeP) {
    groups.push({
      name: "Claude and GPT models",
      buckets: [
        {
          id: "3p-weekly",
          window: "weekly",
          remaining_fraction: claudeThreeP.weeklyRemaining,
          ...(claudeThreeP.weeklyResetIso ? { reset_time: claudeThreeP.weeklyResetIso } : {}),
        },
        {
          id: "3p-5h",
          window: "5h",
          remaining_fraction: claudeThreeP.fiveRemaining,
          ...(claudeThreeP.fiveResetIso ? { reset_time: claudeThreeP.fiveResetIso } : {}),
        },
      ],
    });
  }
  return JSON.stringify({
    status: "SUCCESS",
    command: {
      name: "usage",
      data: { groups },
    },
  });
}

test("limits normalizes Gemini and Agy Claude groups and handles missing reset_time", t => {
  const f = fixture(t);
  const fiveReset = f.now + 3 * 3600;
  const weeklyReset = f.now + 5 * 86400;
  f.setClaude(20, fiveReset, 10, weeklyReset);
  f.setCodex(35, weeklyReset);
  const payload = agyPayload(0.3391, new Date(fiveReset * 1000).toISOString(), 1, null, {
    fiveRemaining: 0.75,
    fiveResetIso: new Date(fiveReset * 1000).toISOString(),
    weeklyRemaining: 1,
    weeklyResetIso: null,
  });
  f.mockAgy(`console.log(${JSON.stringify(payload)});`);

  const output = JSON.parse(f.runLimits(["--json"], f.now));
  assert.deepEqual(output.gemini, {
    five_hour: { used_percentage: 66.09, resets_at: fiveReset },
    seven_day: { used_percentage: 0, resets_at: null },
    unknown_reasons: {},
  });
  assert.deepEqual(output.agy_claude, {
    five_hour: { used_percentage: 25, resets_at: fiveReset },
    seven_day: { used_percentage: 0, resets_at: null },
    unknown_reasons: {},
  });

  const text = f.runLimits([], f.now);
  assert.match(text, /Gemini five-hour: 66\.09% \(resets /);
  assert.match(text, /Gemini seven-day: 0%\n/);
  assert.match(text, /Agy Claude five-hour: 25% \(resets /);
  assert.match(text, /Agy Claude seven-day: 0%\n/);

  // Stubbing the agy runner directly fails soft on thrown errors and parses valid data without spawning.
  const limitsUrl = new URL("../scripts/limits.mjs", import.meta.url).href;
  const stubbed = JSON.parse(
    execFileSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `import { agyLimits } from ${JSON.stringify(limitsUrl)};
         const ok = await agyLimits(undefined, async () => ({ ok: true, data: ${payload} }));
         const fail = await agyLimits(undefined, async () => { throw new Error("boom"); });
         console.log(JSON.stringify({ ok, fail }));`,
      ],
      { env: f.env, encoding: "utf8", timeout: 5000 },
    ),
  );
  assert.equal(stubbed.ok.agy_claude.five_hour?.used_percentage, 25);
  assert.equal(stubbed.fail.gemini.five_hour, null);
  assert.equal(stubbed.fail.agy_claude.five_hour, null);
  assert.equal(stubbed.fail.agy_claude.unknown_reasons.five_hour, "agy usage failed");
});

test("limits reports Gemini unknown without crashing on missing binary, failures, bad JSON, or timeout", t => {
  const f = fixture(t);
  f.setClaude(10, f.now + 3600, 5, f.now + 86400);

  // Missing ~/.local/bin/agy and missing agy on PATH (without TAX_LIMITS_AGY)
  const emptyBin = join(f.home, "empty-bin");
  mkdirSync(emptyBin, { recursive: true });
  const origPath = f.env.PATH;
  f.env.PATH = emptyBin;
  const missingOut = JSON.parse(f.runLimits(["--json"], f.now, undefined, true));
  assert.equal(missingOut.gemini.five_hour, null);
  assert.match(missingOut.gemini.unknown_reasons.five_hour, /agy is not on PATH or missing/);
  f.env.PATH = origPath;

  for (const [code, pattern] of [
    ["process.exit(1);", /agy usage failed \(exit 1\)/],
    ['console.log("{bad json");', /invalid JSON/],
    ['console.log(JSON.stringify({ status: "ERROR" }));', /agy usage returned no quota data/],
    [
      `console.log(${JSON.stringify(
        agyPayload(0.5, new Date((f.now - 10) * 1000).toISOString(), 1.5, null, {
          fiveRemaining: 0.5,
          fiveResetIso: new Date((f.now - 10) * 1000).toISOString(),
          weeklyRemaining: 1.5,
          weeklyResetIso: null,
        }),
      )});`,
      /stale after reset/,
    ],
  ] as const) {
    f.mockAgy(code);
    const json = JSON.parse(f.runLimits(["--json"], f.now));
    assert.equal(json.gemini.five_hour, null);
    assert.match(json.gemini.unknown_reasons.five_hour, pattern);
    assert.equal(json.agy_claude.five_hour, null);
    assert.match(json.agy_claude.unknown_reasons.five_hour, pattern);
    assert.doesNotMatch(json.agy_claude.unknown_reasons.five_hour, /Gemini/);
    const text = f.runLimits([], f.now);
    assert.match(text, /Gemini five-hour: unknown \(/);
  }

  // CI skip wording should be pool-neutral on both gemini and agy_claude.
  f.env.CI = "true";
  const ciOut = JSON.parse(f.runLimits(["--json"], f.now));
  assert.equal(ciOut.gemini.unknown_reasons.five_hour, "agy check skipped in CI");
  assert.equal(ciOut.agy_claude.unknown_reasons.five_hour, "agy check skipped in CI");
  delete f.env.CI;

  // Timeout check (shorten 10s agy timeout via AbortSignal.timeout preload)
  const shortTimeout = f.write(
    "short-agy-timeout.cjs",
    `const timeout = AbortSignal.timeout;
     AbortSignal.timeout = ms => timeout(ms === 10_000 ? 300 : ms);`,
  );
  f.mockAgy("setInterval(() => {}, 1000);");
  const timedOut = JSON.parse(f.runLimits(["--json"], f.now, shortTimeout));
  assert.equal(timedOut.gemini.five_hour, null);
  assert.match(timedOut.gemini.unknown_reasons.five_hour, /timed out/);
});

test("burn rate computes %/h, projection at reset, runs_dry, and uses recent span", t => {
  const f = fixture(t);
  const t0 = f.now;
  const fiveReset = t0 + 4 * 3600;
  const geminiWeeklyReset = t0 + 5 * 86400;
  const agyClaudeWeeklyReset = t0 + 6 * 86400;

  f.mockAgy(`
    const rem = Number(process.env.MOCK_GEM_REM ?? "0.8");
    const agyClaudeRem = Number(process.env.MOCK_3P_REM ?? "0.9");
    console.log(JSON.stringify({
      status: "SUCCESS",
      command: {
        name: "usage",
        data: {
          groups: [
            {
              name: "Gemini Models",
              buckets: [
                {
                  id: "gemini-weekly",
                  window: "weekly",
                  remaining_fraction: 0.9,
                  reset_time: ${JSON.stringify(new Date(geminiWeeklyReset * 1000).toISOString())},
                },
                {
                  id: "gemini-5h",
                  window: "5h",
                  remaining_fraction: rem,
                  reset_time: ${JSON.stringify(new Date(fiveReset * 1000).toISOString())},
                },
              ],
            },
            {
              name: "Claude and GPT models",
              buckets: [
                {
                  id: "3p-weekly",
                  window: "weekly",
                  remaining_fraction: 0.95,
                  reset_time: ${JSON.stringify(new Date(agyClaudeWeeklyReset * 1000).toISOString())},
                },
                {
                  id: "3p-5h",
                  window: "5h",
                  remaining_fraction: agyClaudeRem,
                  reset_time: ${JSON.stringify(new Date(fiveReset * 1000).toISOString())},
                },
              ],
            },
          ],
        },
      },
    }));
  `);

  // Reading 1 at t0: no prior span
  f.setClaude(10, fiveReset, 10, geminiWeeklyReset, t0);
  f.setCodex(20, geminiWeeklyReset);
  f.env.MOCK_GEM_REM = "0.8"; // 20% used
  f.env.MOCK_3P_REM = "0.9"; // 10% used
  let out = JSON.parse(f.runLimits(["--json"], t0));
  assert.equal(out.burn.claude.five_hour.burn_rate_per_hour, null);
  assert.equal(out.burn.claude.five_hour.projected_at_reset, null);
  assert.equal(out.burn.claude.five_hour.runs_dry, null);

  // Reading 2 just 5s later with identical values: ignored, still no burn rate
  out = JSON.parse(f.runLimits(["--json"], t0 + 5));
  assert.equal(out.burn.claude.five_hour.samples, 1);
  assert.equal(out.burn.claude.five_hour.burn_rate_per_hour, null);

  // Reading 3 at t0 + 3h (1h left until fiveReset): slow burn earlier (10% -> 20% in 3h)
  const t1 = t0 + 3 * 3600;
  f.setClaude(20, fiveReset, 13, geminiWeeklyReset, t1);
  f.setCodex(23, geminiWeeklyReset);
  f.env.MOCK_GEM_REM = "0.7"; // 30% used
  f.env.MOCK_3P_REM = "0.8"; // 20% used
  f.runLimits(["--json"], t1);

  // Reading 4 at t0 + 3.5h (0.5h left): rapid recent spike on Claude (20% -> 70% in 0.5h = 100%/h)
  // Because target span for 5h windows is 2h, it uses t1 (0.5h ago) instead of t0 (3.5h ago).
  const t2 = t0 + 3.5 * 3600;
  f.setClaude(70, fiveReset, 14, geminiWeeklyReset, t2);
  f.setCodex(23.5, geminiWeeklyReset);
  f.env.MOCK_GEM_REM = "0.65"; // 35% used (30 -> 35 in 0.5h = 10%/h, 0.5h left => proj 40%, ok)
  f.env.MOCK_3P_REM = "0.7"; // 30% used (20 -> 30 in 0.5h = 20%/h, 0.5h left => proj 40%, ok)
  out = JSON.parse(f.runLimits(["--json"], t2));

  assert.equal(out.burn.claude.five_hour.burn_rate_per_hour, 100);
  assert.equal(out.burn.claude.five_hour.span_minutes, 30);
  assert.equal(out.burn.claude.five_hour.projected_at_reset, 120);
  assert.equal(out.burn.claude.five_hour.runs_dry, true);

  assert.equal(out.burn.gemini.five_hour.burn_rate_per_hour, 10);
  assert.equal(out.burn.gemini.five_hour.projected_at_reset, 40);
  assert.equal(out.burn.gemini.five_hour.runs_dry, false);

  assert.equal(out.burn.agy_claude.five_hour.burn_rate_per_hour, 20);
  assert.equal(out.burn.agy_claude.five_hour.projected_at_reset, 40);
  assert.equal(out.burn.agy_claude.five_hour.runs_dry, false);
  assert.equal(out.burn.gemini.seven_day.resets_at, geminiWeeklyReset);
  assert.equal(out.burn.agy_claude.seven_day.resets_at, agyClaudeWeeklyReset);
  assert.ok(out.burn.agy_claude.seven_day.hours_to_reset - out.burn.gemini.seven_day.hours_to_reset > 23);

  // Weekly window span target is 24h, so t0 -> t2 (3.5h) uses t0: Codex 20 -> 23.5 in 3.5h = 1%/h
  assert.equal(out.burn.codex.weekly.burn_rate_per_hour, 1);
  // A linear 1%/h would project ~140%; without three measured active windows there is no weekly projection.
  assert.equal(out.burn.codex.weekly.projected_at_reset, null);
  assert.equal(out.burn.codex.weekly.runs_dry, null);
  assert.equal(out.burn.codex.weekly.projection_basis, "default");

  const text = f.runLimits([], t2);
  assert.match(text, /Claude five-hour: 70% \(resets .*\) \| 0\.5h left \| 100\.0%\/h, proj 120% \(DRY\)/);
  assert.match(text, /Gemini five-hour: 35% \(resets .*\) \| 0\.5h left \| 10\.0%\/h, proj 40% \(ok\)/);
  assert.match(text, /Agy Claude five-hour: 30% \(resets .*\) \| 0\.5h left \| 20\.0%\/h, proj 40% \(ok\)/);
  // Weekly projections come only from measured 5h-window burn, never the 1%/h slope of a few hours.
  assert.match(text, /Codex weekly: 23\.5% \(resets .*\) \| 4\.9d left \| 1\.0%\/h, no window history\n/);
});

test("burn history resets on usage drop (Claude free reset) and reset-time jump (Codex free reset)", t => {
  const f = fixture(t);
  const t0 = f.now;
  const claudeWeeklyReset = t0 + 4 * 86400;
  const codexWeeklyReset = t0 + 3 * 86400;

  // Initial readings at t0 and t0 + 1h
  f.setClaude(50, t0 + 4 * 3600, 80, claudeWeeklyReset, t0);
  f.setCodex(90, codexWeeklyReset);
  f.runLimits(["--json"], t0);

  const t1 = t0 + 3600;
  f.setClaude(70, t0 + 4 * 3600, 85, claudeWeeklyReset, t1);
  f.setCodex(95, codexWeeklyReset);
  let out = JSON.parse(f.runLimits(["--json"], t1));
  assert.equal(out.burn.claude.seven_day.burn_rate_per_hour, 5);
  assert.equal(out.burn.codex.weekly.burn_rate_per_hour, 5);

  // Minor reset-time jitter (+/- 60s) should NOT clear history
  const t2 = t1 + 1800;
  f.setClaude(75, t0 + 4 * 3600 + 45, 87, claudeWeeklyReset - 30, t2);
  f.setCodex(97, codexWeeklyReset + 60);
  out = JSON.parse(f.runLimits(["--json"], t2));
  assert.equal(out.burn.claude.seven_day.reset_detected, false);
  assert.equal(out.burn.codex.weekly.reset_detected, false);
  assert.equal(out.burn.codex.weekly.samples, 3);

  // Free reset:
  // - Claude restores usage (87% -> 0%) WITHOUT moving claudeWeeklyReset
  // - Codex restores usage (97% -> 0%) AND moves codexWeeklyReset to t3 + 7 days
  const t3 = t2 + 600;
  const newCodexReset = t3 + 7 * 86400;
  f.setClaude(0, t3 + 5 * 3600, 0, claudeWeeklyReset, t3);
  f.setCodex(0, newCodexReset);
  out = JSON.parse(f.runLimits(["--json"], t3));
  assert.equal(out.burn.claude.seven_day.reset_detected, true);
  assert.equal(out.burn.claude.seven_day.samples, 1);
  assert.equal(out.burn.claude.seven_day.burn_rate_per_hour, null);
  assert.equal(out.burn.codex.weekly.reset_detected, true);
  assert.equal(out.burn.codex.weekly.samples, 1);
  assert.equal(out.burn.codex.weekly.resets_at, newCodexReset);

  // Even without a usage drop, a reset-time jump > 5 min alone resets history
  const t4 = t3 + 3600;
  f.setCodex(10, newCodexReset);
  f.runLimits(["--json"], t4);
  const t5 = t4 + 600;
  f.setCodex(10, newCodexReset + 3600);
  out = JSON.parse(f.runLimits(["--json"], t5));
  assert.equal(out.burn.codex.weekly.reset_detected, true);
  assert.equal(out.burn.codex.weekly.samples, 1);
  assert.equal(f.readHistory().codex_weekly.length, 1);
});

test("corrupt burn history file recovers cleanly without crashing", t => {
  const f = fixture(t);
  f.write(".claude/rate-limits-history.json", "{corrupt");
  f.setClaude(25, f.now + 3600, 10, f.now + 86400);
  const out = JSON.parse(f.runLimits(["--json"], f.now));
  assert.equal(out.burn.claude.five_hour.used_percentage, 25);
  assert.equal(out.burn.claude.five_hour.samples, 1);
});

test("expired Codex weekly reset zeroes usage, clears resets_at, and avoids repeated reset_detected", t => {
  const f = fixture(t);
  f.setClaude(10, f.now + 3600, 5, f.now + 86400);
  f.setCodex(80, f.now - 3600);
  f.mockAgy(`console.log(${JSON.stringify(agyPayload(0.9, null, 1, null))});`);

  const first = JSON.parse(f.runLimits(["--json"], f.now));
  assert.deepEqual(first.codex.weekly, { used_percentage: 0, resets_at: null });
  assert.equal(first.burn.codex.weekly.hours_to_reset, null);
  assert.equal(first.burn.codex.weekly.reset_detected, false);

  const text = f.runLimits([], f.now);
  assert.match(text, /Codex weekly: 0%\n/);
  assert.doesNotMatch(text, /0\.0h left/);

  const second = JSON.parse(f.runLimits(["--json"], f.now + 120));
  assert.equal(second.burn.codex.weekly.reset_detected, false);
});

test("unchanged polls coalesce flat plateaus without evicting the burn baseline", t => {
  const f = fixture(t);
  const t0 = f.now;
  const t1 = t0 + 4 * 3600;
  const weeklyReset = t0 + 5 * 86400;
  const limitsUrl = new URL("../scripts/limits.mjs", import.meta.url).href;

  const result = JSON.parse(
    execFileSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `import { updateBurnHistory } from ${JSON.stringify(limitsUrl)};
         const claude = { five_hour: null, seven_day: null };
         const gemini = { five_hour: null, seven_day: null };
         const agy_claude = { five_hour: null, seven_day: null };
         const snap = (used, resets_at) => ({
           claude,
           codex: { weekly: { used_percentage: used, resets_at } },
           gemini,
           agy_claude,
         });
         updateBurnHistory(snap(20, ${weeklyReset}), ${t0 * 1000});
         updateBurnHistory(snap(50, ${weeklyReset}), ${t1 * 1000});
         let last;
         for (let i = 1; i <= 105; i++) {
           last = updateBurnHistory(snap(50, ${weeklyReset}), (${t1} + i * 15) * 1000);
         }
         console.log(JSON.stringify(last.codex.weekly));`,
      ],
      { env: f.env, encoding: "utf8", timeout: 5000 },
    ),
  );

  assert.equal(f.readHistory().codex_weekly.length, 3);
  assert.equal(result.samples, 3);
  assert.ok(result.burn_rate_per_hour > 6);
  // Weekly projections wait for measured 5h windows; the slope above shows the baseline survived.
  assert.equal(result.projection_basis, "default");
  assert.equal(result.projected_at_reset, null);
});

test("targeted burn edge cases: partial drop, unused-to-active agy, single-sample 100%, backward clock", t => {
  // 1. Partial usage drop (87% -> 10%) without reset_time change
  {
    const f = fixture(t);
    const reset = f.now + 4 * 86400;
    f.setClaude(10, f.now + 3600, 87, reset, f.now);
    f.runLimits(["--json"], f.now);
    f.setClaude(10, f.now + 3600, 10, reset, f.now + 1800);
    const out = JSON.parse(f.runLimits(["--json"], f.now + 1800));
    assert.equal(out.burn.claude.seven_day.reset_detected, true);
    assert.equal(out.burn.claude.seven_day.samples, 1);
    assert.equal(out.burn.claude.seven_day.burn_rate_per_hour, null);
  }

  // 2. Unused -> active agy transition (resets_at: null, used: 0 -> resets_at != null, used > 0)
  {
    const f = fixture(t);
    f.setClaude(10, f.now + 3600, 5, f.now + 86400, f.now);
    f.mockAgy(`console.log(${JSON.stringify(agyPayload(1, null, 1, null))});`);
    f.runLimits(["--json"], f.now);

    const t1 = f.now + 3600;
    const gemReset = new Date((t1 + 5 * 3600) * 1000).toISOString();
    f.setClaude(10, f.now + 3600, 5, f.now + 86400, t1);
    f.mockAgy(`console.log(${JSON.stringify(agyPayload(0.8, gemReset, 1, null))});`);
    const out = JSON.parse(f.runLimits(["--json"], t1));
    assert.equal(out.burn.gemini.five_hour.reset_detected, true);
    assert.equal(out.burn.gemini.five_hour.samples, 1);
    assert.equal(out.burn.gemini.five_hour.burn_rate_per_hour, null);
  }

  // 3. Single-sample 100% (DRY) with and without resets_at, plus multi-sample resets_at === null consistency
  {
    const f = fixture(t);
    f.setClaude(100, f.now + 3600, 10, f.now + 86400, f.now);
    f.mockAgy(`console.log(${JSON.stringify(agyPayload(0, null, 1, null))});`);
    const out1 = JSON.parse(f.runLimits(["--json"], f.now));
    assert.equal(out1.burn.claude.five_hour.samples, 1);
    assert.equal(out1.burn.claude.five_hour.runs_dry, true);
    assert.equal(out1.burn.claude.five_hour.projected_at_reset, 100);
    assert.equal(out1.burn.gemini.five_hour.samples, 1);
    assert.equal(out1.burn.gemini.five_hour.runs_dry, true);
    assert.equal(out1.burn.gemini.five_hour.projected_at_reset, null);

    const text1 = f.runLimits([], f.now);
    assert.match(text1, /Claude five-hour: 100% \(resets .*\) \| 1\.0h left \| DRY/);
    assert.match(text1, /Gemini five-hour: 100% \| DRY/);

    const t1 = f.now + 120;
    f.setClaude(100, f.now + 3600, 10, f.now + 86400, t1);
    const out2 = JSON.parse(f.runLimits(["--json"], t1));
    assert.equal(out2.burn.gemini.five_hour.samples, 2);
    assert.equal(out2.burn.gemini.five_hour.runs_dry, true);
    assert.equal(out2.burn.gemini.five_hour.projected_at_reset, null);
    assert.match(f.runLimits([], t1), /Gemini five-hour: 100% \| 0\.0%\/h \(DRY\)/);
  }

  // 4. Backward clock step (curr.at < prev.at)
  {
    const f = fixture(t);
    const t1 = f.now + 3600;
    const reset = f.now + 4 * 3600;
    f.setClaude(20, reset, 10, f.now + 86400, t1);
    f.runLimits(["--json"], t1);
    f.setClaude(20, reset, 10, f.now + 86400, f.now);
    const out = JSON.parse(f.runLimits(["--json"], f.now));
    assert.equal(out.burn.claude.five_hour.reset_detected, true);
    assert.equal(out.burn.claude.five_hour.samples, 1);
    assert.equal(out.burn.claude.five_hour.burn_rate_per_hour, null);
  }

  // 5. Projected 99.5 <= p < 100 never formats as "proj 100% (ok)"
  {
    const f = fixture(t);
    const t0 = f.now;
    const t1 = t0 + 3600;
    const reset = t0 + 5 * 3600; // 4h left at t1
    f.setClaude(10, reset, 5, t0 + 86400, t0);
    f.mockAgy(`console.log(${JSON.stringify(agyPayload(0.016, new Date(reset * 1000).toISOString(), 1, null))});`);
    f.runLimits(["--json"], t0);
    f.setClaude(10, reset, 5, t0 + 86400, t1);
    f.mockAgy(`console.log(${JSON.stringify(agyPayload(0.0136, new Date(reset * 1000).toISOString(), 1, null))});`);
    const out = JSON.parse(f.runLimits(["--json"], t1));
    assert.ok(Math.abs(out.burn.gemini.five_hour.projected_at_reset - 99.6) < 1e-9);
    assert.equal(out.burn.gemini.five_hour.runs_dry, false);
    const text = f.runLimits([], t1);
    assert.match(text, /Gemini five-hour: 98\.64% \(resets .*\) \| 4\.0h left \| 0\.2%\/h, proj 99% \(ok\)/);
  }
});

test("elapsed reset without usage drop or large reset jump triggers reset_detected", t => {
  const f = fixture(t);
  const t0 = f.now;
  const limitsUrl = new URL("../scripts/limits.mjs", import.meta.url).href;
  const out = JSON.parse(
    execFileSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `import { updateBurnHistory } from ${JSON.stringify(limitsUrl)};
         const empty = { five_hour: null, seven_day: null };
         const snap = resets_at => ({
           claude: empty,
           codex: { weekly: { used_percentage: 50, resets_at } },
           gemini: empty,
           agy_claude: empty,
         });
         updateBurnHistory(snap(${t0 + 100}), ${t0 * 1000});
         const second = updateBurnHistory(snap(${t0 + 300}), ${(t0 + 200) * 1000});
         console.log(JSON.stringify(second.codex.weekly));`,
      ],
      { env: f.env, encoding: "utf8", timeout: 5000 },
    ),
  );
  assert.equal(out.reset_detected, true);
  assert.equal(out.samples, 1);
  assert.equal(out.burn_rate_per_hour, null);
});

test("cached Claude observations use source_at for burn and poll time for time left", t => {
  const f = fixture(t);
  const t0 = f.now;
  const reset = t0 + 3600; // 49m left when polled at t0 + 660
  f.setClaude(40, reset, 10, t0 + 86400, t0);
  f.runLimits(["--json"], t0);

  // Observed 2m after t0, polled 11m after t0 (within 15m maxClaudeAgeMs)
  f.setClaude(41, reset, 10, t0 + 86400, t0 + 120);
  const out = JSON.parse(f.runLimits(["--json"], t0 + 660));
  assert.equal(out.burn.claude.five_hour.burn_rate_per_hour, 30);
  assert.equal(out.burn.claude.five_hour.span_minutes, 2);
  assert.ok(Math.abs(out.burn.claude.five_hour.hours_to_reset - 49 / 60) < 0.01);
  assert.equal(out.burn.claude.five_hour.projected_at_reset, 65.5);
});

test("burn JSON exposes unrounded projected_at_reset above 99.6", t => {
  const f = fixture(t);
  const t0 = f.now;
  const t1 = t0 + 3600;
  const reset = t0 + 5 * 3600; // 4h left at t1
  f.setClaude(10, reset, 5, t0 + 86400, t0);
  f.mockAgy(`console.log(${JSON.stringify(agyPayload(0.0161, new Date(reset * 1000).toISOString(), 1, null))});`);
  f.runLimits(["--json"], t0);
  f.setClaude(10, reset, 5, t0 + 86400, t1);
  f.mockAgy(`console.log(${JSON.stringify(agyPayload(0.0136, new Date(reset * 1000).toISOString(), 1, null))});`);
  const out = JSON.parse(f.runLimits(["--json"], t1));
  assert.ok(out.burn.gemini.five_hour.projected_at_reset > 99.63);
  assert.ok(out.burn.gemini.five_hour.projected_at_reset < 99.65);
  assert.equal(out.burn.gemini.five_hour.runs_dry, false);
  assert.match(f.runLimits([], t1), /proj 99% \(ok\)/);
});

test("reset-time jitter coalesces flat plateaus and preserves the latest reset", t => {
  const f = fixture(t);
  const t0 = f.now;
  const t1 = t0 + 4 * 3600;
  const weeklyReset = t0 + 5 * 86400;
  const limitsUrl = new URL("../scripts/limits.mjs", import.meta.url).href;

  const result = JSON.parse(
    execFileSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `import { updateBurnHistory } from ${JSON.stringify(limitsUrl)};
         const empty = { five_hour: null, seven_day: null };
         const snap = (used, resets_at) => ({
           claude: empty,
           codex: { weekly: { used_percentage: used, resets_at } },
           gemini: empty,
           agy_claude: empty,
         });
         updateBurnHistory(snap(20, ${weeklyReset}), ${t0 * 1000});
         updateBurnHistory(snap(50, ${weeklyReset}), ${t1 * 1000});
         let last;
         for (let i = 1; i <= 105; i++) {
           const jitter = i === 105 ? 2 : i % 2 === 0 ? 1 : -1;
           last = updateBurnHistory(snap(50, ${weeklyReset} + jitter), (${t1} + i * 15) * 1000);
         }
         const sub10 = updateBurnHistory(snap(50, ${weeklyReset} + 3), (${t1} + 105 * 15 + 5) * 1000);
         console.log(JSON.stringify({ last: last.codex.weekly, sub10: sub10.codex.weekly }));`,
      ],
      { env: f.env, encoding: "utf8", timeout: 5000 },
    ),
  );

  assert.equal(f.readHistory().codex_weekly.length, 3);
  assert.equal(result.last.samples, 3);
  assert.equal(result.last.burn_rate_per_hour, 6.76);
  assert.equal(result.last.resets_at, weeklyReset + 2);
  assert.equal(result.sub10.samples, 3);
  assert.equal(result.sub10.resets_at, weeklyReset + 3);
});

test("interleaved and delayed burn history updates do not overwrite newer samples", t => {
  const f = fixture(t);
  const t0 = f.now;
  const t1 = t0 + 1800;
  const reset = t0 + 4 * 3600;
  const limitsUrl = new URL("../scripts/limits.mjs", import.meta.url).href;

  // 1. Delayed older observation (curr.at < prev.at with nowSec >= prev.at) folds chronologically.
  const folded = JSON.parse(
    execFileSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `import { updateBurnHistory } from ${JSON.stringify(limitsUrl)};
         const empty = { five_hour: null, seven_day: null };
         const snap = (used, source_at) => ({
           claude: { five_hour: { used_percentage: used, resets_at: ${reset}, source_at }, seven_day: null },
           codex: { weekly: null },
           gemini: empty,
           agy_claude: empty,
         });
         updateBurnHistory(snap(50, ${t1}), ${t1 * 1000});
         const out = updateBurnHistory(snap(40, ${t0}), ${(t1 + 60) * 1000});
         console.log(JSON.stringify(out.claude.five_hour));`,
      ],
      { env: f.env, encoding: "utf8", timeout: 5000 },
    ),
  );
  assert.equal(folded.samples, 2);
  assert.equal(folded.used_percentage, 50);
  assert.equal(folded.burn_rate_per_hour, 20);
  assert.equal(folded.reset_detected, false);

  // 2. Re-entrant write pause falls back to pending obs and merges on the next read.
  const f2 = fixture(t);
  const historyFile = join(f2.home, ".claude/rate-limits-history.json");
  const t2 = f2.now + 3600;
  f2.setClaude(40, f2.now + 7200, 10, f2.now + 86400, f2.now);
  f2.runLimits(["--json"], f2.now);
  const pauseHook = f2.write(
    "pause-history.cjs",
    `
    const fs = require("node:fs");
    const { execFileSync } = require("node:child_process");
    const rename = fs.renameSync;
    let triggered = false;
    Date.now = () => ${t2 * 1000};
    fs.renameSync = (from, to) => {
      if (!triggered && to === ${JSON.stringify(historyFile)}) {
        triggered = true;
        fs.writeFileSync(
          ${JSON.stringify(join(f2.home, ".claude/rate-limits.json"))},
          JSON.stringify({
            updated: ${t2 + 120},
            source_at: ${t2 + 120},
            five_hour: { used_percentage: 60, resets_at: ${f2.now + 7200}, source_at: ${t2 + 120} },
            seven_day: { used_percentage: 10, resets_at: ${f2.now + 86400}, source_at: ${t2 + 120} },
          }),
        );
        execFileSync(
          process.execPath,
          [
            "--require",
            ${JSON.stringify(f2.write("newer-clock.cjs", `Date.now = () => ${(t2 + 120) * 1000};`))},
            ${JSON.stringify(resolve(import.meta.dirname, "../scripts/limits.mjs"))},
            "--json",
          ],
          { env: process.env, timeout: 5000 },
        );
      }
      return rename(from, to);
    };
    require("node:module").syncBuiltinESMExports();
    `,
  );
  f2.setClaude(50, f2.now + 7200, 10, f2.now + 86400, t2);
  f2.runLimits(["--json"], undefined, pauseHook);
  f2.setClaude(60, f2.now + 7200, 10, f2.now + 86400, t2 + 120);
  const merged = JSON.parse(f2.runLimits(["--json"], t2 + 180));
  assert.equal(merged.burn.claude.five_hour.used_percentage, 60);
  assert.equal(merged.burn.claude.five_hour.samples, 3);
});

test("printLimits revalidates Claude readings after async probes cross reset", t => {
  const f = fixture(t);
  const t0 = f.now;
  const reset = t0 + 10;
  f.setClaude(100, reset, 5, t0 + 86400, t0);
  const limitsUrl = new URL("../scripts/limits.mjs", import.meta.url).href;

  const out = JSON.parse(
    execFileSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `import { claudeLimits, printLimits } from ${JSON.stringify(limitsUrl)};
         let nowMs = ${t0 * 1000};
         Date.now = () => nowMs;
         const claude = claudeLimits();
         const fetchAgy = async () => {
           nowMs = ${(reset + 5) * 1000};
           return { ok: true, data: ${agyPayload(0.8, new Date((reset + 3600) * 1000).toISOString(), 1, null)} };
         };
         await printLimits(true, claude, undefined, fetchAgy);`,
      ],
      { env: f.env, encoding: "utf8", timeout: 5000 },
    ),
  );
  assert.equal(out.claude.five_hour, null);
  assert.equal(out.claude.unknown_reasons.five_hour, "five_hour reading is stale after reset");
  assert.equal(out.burn.claude.five_hour, null);
});

test("limits reports credits, the free-reset inventory, the plan and weekly archive across a reset", t => {
  const f = fixture(t);
  const fiveReset = f.now + 3 * 3600;
  const weeklyReset = f.now + 6 * 86400;
  f.setClaude(20, fiveReset, 10, weeklyReset);
  // Codex rollout: weekly exhausted and the credit balance falling, so new work draws on purchased credits.
  const rateLine = (balance: string) =>
    JSON.stringify({
      timestamp: new Date(f.now * 1000).toISOString(),
      payload: {
        rate_limits: {
          primary: { used_percent: 100, window_minutes: 10080, resets_at: weeklyReset },
          secondary: null,
          credits: { has_credits: true, unlimited: false, balance },
        },
      },
    });
  f.write(".codex/sessions/rollout-1.jsonl", `${rateLine("1758.19")}\n${rateLine("1729.62")}\n`);
  f.write(
    `.claude/rate-limits-readings/${f.now * 1000}-0a.json`,
    JSON.stringify({
      five_hour: { used_percentage: 20, resets_at: fiveReset, source_at: f.now },
      seven_day: { used_percentage: 10, resets_at: weeklyReset, source_at: f.now },
      overage: { status: "rejected", using: false, disabled_reason: "org_level_disabled", source_at: f.now },
      updated: f.now,
      source_at: f.now,
    }),
  );
  f.write(
    ".claude/rate-limits-free-resets.json",
    JSON.stringify([
      {
        provider: "claude",
        remaining: 1,
        expires_at: new Date((f.now + 5 * 86400) * 1000).toISOString(),
        anchor_effect: "keeps",
      },
      { provider: "gemini", remaining: 1, expires_at: new Date((f.now + 86400) * 1000).toISOString() },
      { provider: "codex", remaining: 1, expires_at: null, anchor_effect: "re-anchors" },
      { provider: "codex", remaining: 1, expires_at: 1_900_000_000 },
      { provider: "nobody", remaining: 1 },
      { provider: "gemini", remaining: 1, expires_at: "2000-01-01T00:00:00Z" },
    ]),
  );

  const out = JSON.parse(f.runLimits(["--json"], f.now));
  assert.deepEqual(out.credits.codex, {
    known: true,
    has_credits: true,
    unlimited: false,
    balance: 1729.62,
    spent_in_session: 28.57,
    drawing: true,
  });
  assert.deepEqual(out.credits.claude, {
    known: true,
    balance: null,
    overage_status: "rejected",
    disabled_reason: "org_level_disabled",
    drawing: false,
  });
  assert.equal(out.credits.gemini.known, false);
  assert.match(out.credits.gemini.reason, /no credit balance/);
  // Unknown providers, non-string expiries and expired entries are dropped; a missing anchor_effect reads as
  // unknown, and an unknown anchor adds no capacity.
  assert.deepEqual(
    out.free_resets.entries.map((e: { provider: string; anchor_effect: string }) => [e.provider, e.anchor_effect]),
    [
      ["claude", "keeps"],
      ["gemini", "unknown"],
      ["codex", "re-anchors"],
    ],
  );
  assert.equal(out.plan.pools.claude.free_resets, 1);
  assert.equal(out.plan.pools.claude.free_reset_capacity, 100);
  assert.equal(out.plan.pools.codex.remaining, 0);
  // Codex is at 100% with a falling balance: a hard veto, not just a table flag. Gemini is unknown here, so only
  // Claude's spare capacity that would otherwise expire (its free reset) can take work.
  assert.deepEqual(out.plan.vetoes, { codex: "drawing credits" });
  assert.deepEqual(out.plan.order.code, ["claude"]);
  assert.equal(out.plan.planner, "claude");
  assert.equal(out.plan.claude_orchestrator.source, "default");
  assert.equal(out.burn.codex.weekly.projection_basis, "default");
  const text = f.runLimits([], f.now);
  assert.match(text, /Credits: Claude extra usage rejected \| Codex balance 1729\.62 DRAWING \| Gemini not exposed/);
  assert.match(text, /Plan claude: 90\.0% left, 28\.8 windows .* free resets 1/);
  assert.match(text, /Plan VETO codex: drawing credits; start nothing new there/);
  const assigned = JSON.parse(
    f.runLimits(
      ["--json", "--jobs", '[{"id":"#1","kind":"code","eligible":["codex"]},{"id":"#2","kind":"review"}]'],
      f.now,
    ),
  );
  assert.deepEqual(
    assigned.plan.assignments.map((a: { id: string; pool: string | null; wait_until?: string }) => [
      a.id,
      a.pool,
      a.wait_until ?? null,
    ]),
    [
      ["#1", null, new Date(weeklyReset * 1000).toISOString()],
      ["#2", "claude", null],
    ],
  );
  assert.throws(() => f.runLimits(["--json", "--jobs", '[{"kind":"nap"}]'], f.now), /kind/);

  // Missing or corrupt files fail soft.
  f.write(".claude/rate-limits-free-resets.json", "{ not json");
  f.write(".codex/sessions/rollout-1.jsonl", "");
  const soft = JSON.parse(f.runLimits(["--json"], f.now));
  assert.equal(soft.free_resets.known, false);
  assert.match(soft.free_resets.reason, /not valid JSON/);
  assert.equal(soft.credits.codex.known, false);

  // Completed 5h slots are archived and survive a weekly reset that clears the samples.
  f.setCodex(10, weeklyReset);
  f.runLimits(["--json"], f.now);
  f.setCodex(20, weeklyReset);
  f.runLimits(["--json"], f.now + 5 * 3600);
  f.setCodex(30, weeklyReset);
  f.runLimits(["--json"], f.now + 10 * 3600);
  // Slots end at weeklyReset - k * 5h, i.e. now + 4h, now + 9h: one slot is fully observed (10 -> 30 linear).
  assert.deepEqual(
    f.readHistory().archive.codex_weekly.map((s: { burn: number }) => s.burn),
    [10],
  );
  f.setCodex(0, weeklyReset + 7 * 86400);
  f.runLimits(["--json"], f.now + 10 * 3600 + 60);
  const history = f.readHistory();
  assert.equal(history.codex_weekly.length, 1);
  assert.equal(history.archive.codex_weekly.length, 1);
});

test("weekly projection uses the median of measured 5h windows once three are active", t => {
  const f = fixture(t);
  const weeklyReset = f.now + 6 * 86400; // slot ends fall at now + 4h + k * 5h
  for (const [step, used] of [0, 4, 6, 14, 18].entries()) {
    f.setCodex(used, weeklyReset);
    f.runLimits(["--json"], f.now + step * 5 * 3600);
  }
  f.setCodex(20, weeklyReset);
  const at = f.now + 20 * 3600 + 60;
  const out = JSON.parse(f.runLimits(["--json"], at));
  // Linear slots: [4h,9h] 4 * 0.2 + 2 * 0.8 = 2.4, [9h,14h] 2 * 0.2 + 8 * 0.8 = 6.8, [14h,19h] 8 * 0.2 + 4 * 0.8 = 4.8
  assert.deepEqual(
    f.readHistory().archive.codex_weekly.map((s: { burn: number }) => s.burn),
    [2.4, 6.8, 4.8],
  );
  assert.equal(out.burn.codex.weekly.projection_basis, "history");
  assert.equal(out.plan.pools.codex.burn_per_active_window, 4.8);
  const windowsLeft = (weeklyReset - at) / (5 * 3600);
  assert.ok(Math.abs(out.burn.codex.weekly.projected_at_reset - (20 + 4.8 * windowsLeft)) < 1e-6);
});

test("blocker 1: Codex draws credits on five-hour exhaustion or a falling balance, not on pre-reset drops", t => {
  const f = fixture(t);
  const weeklyReset = f.now + 3 * 86400;
  const line = (five: number, weekly: number, balance: string) =>
    JSON.stringify({
      timestamp: new Date(f.now * 1000).toISOString(),
      payload: {
        rate_limits: {
          primary: { used_percent: five, window_minutes: 300, resets_at: f.now + 3600 },
          secondary: { used_percent: weekly, window_minutes: 10080, resets_at: weeklyReset },
          credits: { has_credits: true, unlimited: false, balance },
        },
      },
    });
  // Five-hour at 100%, weekly at 50%, balance 10 -> 9.
  f.write(".codex/sessions/rollout-1.jsonl", `${line(90, 50, "10")}\n${line(100, 50, "9")}\n`);
  const out = JSON.parse(f.runLimits(["--json"], f.now));
  assert.equal(out.codex.five_hour.used_percentage, 100);
  assert.equal(out.credits.codex.drawing, true);
  assert.equal(out.plan.vetoes.codex, "drawing credits");
  assert.ok(!out.plan.order.code.includes("codex"));
  assert.ok(!out.plan.order.review.includes("codex"));
  // The balance fell before the five-hour window reset and has been flat since: not drawing now.
  f.write(
    ".codex/sessions/rollout-1.jsonl",
    `${line(99, 50, "10")}\n${line(99, 50, "9")}\n${line(5, 51, "9")}\n${line(8, 52, "9")}\n`,
  );
  const after = JSON.parse(f.runLimits(["--json"], f.now));
  assert.equal(after.credits.codex.spent_in_session, 0);
  assert.equal(after.credits.codex.drawing, false);
  assert.equal(after.plan.vetoes.codex, undefined);
  assert.deepEqual(after.plan.order.code, ["codex"]);
});

test("blocker 6: reset-time jitter keeps one archive slot per window and one Claude peak per 5h window", t => {
  const f = fixture(t);
  const weeklyReset = f.now + 6 * 86400; // slot ends fall at now + 4h + k * 5h
  const fiveReset = f.now + 4 * 3600;
  const limitsUrl = new URL("../scripts/limits.mjs", import.meta.url).href;
  const out = JSON.parse(
    execFileSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `import { updateBurnHistory } from ${JSON.stringify(limitsUrl)};
         const none = { five_hour: null, seven_day: null };
         const snap = (used, reset, five, fiveReset) => ({
           claude: { five_hour: five === null ? null : { used_percentage: five, resets_at: fiveReset }, seven_day: null },
           codex: { weekly: { used_percentage: used, resets_at: reset } },
           gemini: none,
           agy_claude: none,
         });
         const h = 3600;
         // Two real slots (burns 6 and 9), then flat usage read with a reset one second later each poll.
         for (const [step, used] of [0, 6, 15, 15].entries()) {
           updateBurnHistory(snap(used, ${weeklyReset}, null), (${f.now} + 4 * h + step * 5 * h) * 1000);
         }
         let last;
         for (let i = 1; i <= 4; i++) {
           last = updateBurnHistory(snap(15, ${weeklyReset} + i, null), (${f.now} + 19 * h + i * 60) * 1000);
         }
         // Four jittered readings of one Claude 5h window.
         for (const [i, five] of [30, 40, 40, 40].entries()) {
           updateBurnHistory(snap(15, ${weeklyReset}, five, ${fiveReset} + i), (${f.now} + i * 60) * 1000);
         }
         console.log(JSON.stringify(last.codex.weekly));`,
      ],
      { env: f.env, encoding: "utf8", timeout: 5000 },
    ),
  );
  const archive = f.readHistory().archive;
  assert.deepEqual(
    archive.codex_weekly.map((s: { burn: number }) => s.burn),
    [6, 9, 0],
  );
  // Two active windows plus an idle one: still not enough history for a projection.
  assert.equal(out.projection_basis, "default");
  assert.equal(out.projected_at_reset, null);
  assert.deepEqual(archive.claude_five_hour_peaks, [{ resets_at: fiveReset, peak: 40 }]);
});

test("a stale empty history lock is recovered instead of blocking history writes", t => {
  const f = fixture(t);
  const lock = f.write(".claude/rate-limits-history.json.lock", "");
  utimesSync(lock, f.now - 60, f.now - 60);
  f.setCodex(10, f.now + 86400);
  f.runLimits(["--json"]);
  assert.equal(f.readHistory().codex_weekly.length, 1);
});

test("--log-job appends a validated job to the measured cost log", t => {
  const f = fixture(t);
  const job = '{"pool":"codex","kind":"review","model":"gpt-6.2-sol","effort":"high","pct_week":1.5}';
  const logged = JSON.parse(f.runLimits(["--log-job", job]));
  assert.equal(logged.pool, "codex");
  assert.ok(Number.isFinite(logged.at));
  const lines = readFileSync(join(f.home, ".claude/rate-limits-jobs.jsonl"), "utf8").trim().split("\n");
  assert.equal(lines.length, 1);
  assert.throws(() => f.runLimits(["--log-job", '{"pool":"aws","kind":"review","model":"x"}']), /pool/);
});

// Fix round 2: one rollout record with Codex five-hour and weekly windows and an optional credits block.
function codexLine(
  atSec: number,
  five: [number, number] | null,
  weekly: [number, number] | null,
  balance: string | null,
) {
  return JSON.stringify({
    timestamp: new Date(atSec * 1000).toISOString(),
    payload: {
      rate_limits: {
        primary: five ? { used_percent: five[0], window_minutes: 300, resets_at: five[1] } : null,
        secondary: weekly ? { used_percent: weekly[0], window_minutes: 10080, resets_at: weekly[1] } : null,
        ...(balance === null ? {} : { credits: { has_credits: true, unlimited: false, balance } }),
      },
    },
  });
}

test("round 2 priority 1: an elapsed weekly or five-hour reset clears the Codex credit draw at read time", t => {
  const f = fixture(t);
  // Weekly at 100% while the balance fell 1758.19 -> 1729.62; the weekly window then resets.
  const weeklyReset = f.now + 3600;
  f.write(
    ".codex/sessions/rollout-1.jsonl",
    [
      codexLine(f.now, null, [100, weeklyReset], "1758.19"),
      codexLine(f.now, null, [100, weeklyReset], "1729.62"),
      "",
    ].join("\n"),
  );
  assert.equal(JSON.parse(f.runLimits(["--json"], f.now)).plan.vetoes.codex, "drawing credits");
  const after = JSON.parse(f.runLimits(["--json"], weeklyReset + 60));
  assert.deepEqual(after.codex.weekly, { used_percentage: 0, resets_at: null });
  assert.equal(after.credits.codex.spent_in_session, 0);
  assert.equal(after.credits.codex.drawing, false);
  assert.equal(after.plan.vetoes.codex, undefined);
  assert.ok(after.plan.order.code.includes("codex"));
  // Five-hour at 100% with weekly at 50% and the balance 10 -> 9; 60 s after the five-hour reset the window is
  // fresh (0%, anchored at first use), not absent, and nothing is drawing.
  const fiveReset = f.now + 3600;
  const weekly: [number, number] = [50, f.now + 3 * 86400];
  f.write(
    ".codex/sessions/rollout-1.jsonl",
    [codexLine(f.now, [90, fiveReset], weekly, "10"), codexLine(f.now, [100, fiveReset], weekly, "9"), ""].join("\n"),
  );
  assert.equal(JSON.parse(f.runLimits(["--json"], f.now)).plan.vetoes.codex, "drawing credits");
  const fresh = JSON.parse(f.runLimits(["--json"], fiveReset + 60));
  assert.deepEqual(fresh.codex.five_hour, { used_percentage: 0, resets_at: null });
  assert.equal(fresh.credits.codex.drawing, false);
  assert.equal(fresh.plan.pools.codex.five_hour_used, 0);
  assert.equal(fresh.plan.vetoes.codex, undefined);
});

test("round 2 priority 1: in-rollout resets restart the credit baseline without credits or a usage drop", t => {
  const f = fixture(t);
  const t1 = f.now + 3600;
  const weekly: [number, number] = [50, f.now + 3 * 86400];
  const run = (lines: string[], at = t1 + 600) => {
    f.write(".codex/sessions/rollout-1.jsonl", `${lines.join("\n")}\n`);
    return JSON.parse(f.runLimits(["--json"], at)).credits.codex;
  };
  // The reset record carries no credits block: the next block is the new baseline.
  const noCredits = run([
    codexLine(f.now, [100, t1], weekly, "10"),
    codexLine(f.now + 60, [100, t1], weekly, "9"),
    codexLine(t1 + 60, [5, t1 + 5 * 3600], weekly, null),
    codexLine(t1 + 120, [8, t1 + 5 * 3600], weekly, "9"),
  ]);
  assert.equal(noCredits.spent_in_session, 0);
  assert.equal(noCredits.drawing, false);
  // Usage flat across the reset: the reset time jumped forward on a window in use.
  const jumped = run([
    codexLine(f.now, [60, t1], weekly, "10"),
    codexLine(f.now + 60, [60, t1], weekly, "9"),
    codexLine(f.now + 120, [60, t1 + 5 * 3600], weekly, "9"),
  ]);
  assert.equal(jumped.spent_in_session, 0);
  // Usage and reset time flat (jitter only), but the record is past the previous reset; read before the new reset.
  const elapsed = run(
    [
      codexLine(f.now, [60, t1], weekly, "10"),
      codexLine(f.now + 60, [60, t1], weekly, "9"),
      codexLine(t1 + 10, [60, t1 + 250], weekly, "9"),
    ],
    t1 + 100,
  );
  assert.equal(elapsed.spent_in_session, 0);
  // Control: the same draw with no reset is still a falling balance.
  const control = run([
    codexLine(f.now, [60, t1 + 3600], weekly, "10"),
    codexLine(f.now + 60, [60, t1 + 3600], weekly, "9"),
  ]);
  assert.equal(control.spent_in_session, 1);
  assert.equal(control.drawing, true);
});

test("round 2 priority 1: printLimits clears the credit draw when the async probes cross a Codex reset", t => {
  const f = fixture(t);
  const t0 = f.now;
  const reset = t0 + 10;
  const weekly: [number, number] = [50, t0 + 3 * 86400];
  f.write(
    ".codex/sessions/rollout-1.jsonl",
    [codexLine(t0, [90, reset], weekly, "10"), codexLine(t0, [100, reset], weekly, "9"), ""].join("\n"),
  );
  const limitsUrl = new URL("../scripts/limits.mjs", import.meta.url).href;
  const out = JSON.parse(
    execFileSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `import { printLimits } from ${JSON.stringify(limitsUrl)};
         let nowMs = ${t0 * 1000};
         Date.now = () => nowMs;
         const claude = { five_hour: null, seven_day: null, unknown_reasons: {}, updated_age_minutes: null };
         const fetchAgy = async () => {
           // The rollout is read first; the reset passes while the probe is still out.
           await new Promise(resolve => setTimeout(resolve, 300));
           nowMs = ${(reset + 5) * 1000};
           return { ok: false, reason: "offline" };
         };
         await printLimits(true, claude, undefined, fetchAgy);`,
      ],
      { env: f.env, encoding: "utf8", timeout: 5000 },
    ),
  );
  assert.deepEqual(out.codex.five_hour, { used_percentage: 0, resets_at: null });
  assert.equal(out.credits.codex.spent_in_session, 0);
  assert.equal(out.credits.codex.drawing, false);
  assert.equal(out.plan.vetoes.codex, undefined);
});

test("round 2 priorities 3 and 4: the CLI waits on the blocking window and prints Claude's global stop", t => {
  const f = fixture(t);
  const fiveReset = f.now + 1800;
  const weekly: [number, number] = [50, f.now + 6 * 86400];
  // Codex five-hour at 100% and drawing, weekly at 50% resetting in six days: wait 30 minutes, not six days.
  f.write(
    ".codex/sessions/rollout-1.jsonl",
    [codexLine(f.now, [90, fiveReset], weekly, "10"), codexLine(f.now, [100, fiveReset], weekly, "9"), ""].join("\n"),
  );
  f.setClaude(20, f.now + 3 * 3600, 10, f.now + 6 * 86400);
  const jobs = '[{"id":"#1","kind":"code","eligible":["codex"]},{"id":"#2","kind":"code","eligible":["gemini"]}]';
  const out = JSON.parse(f.runLimits(["--json", "--jobs", jobs], f.now));
  assert.equal(out.plan.vetoes.codex, "drawing credits");
  assert.equal(out.plan.assignments[0].wait_until, new Date(fiveReset * 1000).toISOString());
  // Gemini is unknown here (no agy): hold and re-read rather than a guessed wait.
  assert.equal(out.plan.assignments[1].action, "hold");
  const text = f.runLimits(["--jobs", jobs], f.now);
  assert.match(text, /Plan job #2 \(code\): hold \(blocking window unknown; re-read limits\)/);
  assert.doesNotMatch(text, /wait until \?/);
  // Claude five-hour at 100%: the plan stops every pool until the Claude reset.
  f.setClaude(100, f.now + 3 * 3600, 10, f.now + 6 * 86400);
  const stopped = JSON.parse(f.runLimits(["--json", "--jobs", jobs], f.now));
  assert.match(stopped.plan.stop.reason, /start nothing on any pool/);
  assert.equal(stopped.plan.planner, "direct");
  assert.equal(stopped.plan.assignments[0].wait_until, new Date((f.now + 3 * 3600) * 1000).toISOString());
  assert.match(f.runLimits([], f.now), /Plan STOP: Claude five-hour at 100% \(extra usage\): start nothing/);
});
