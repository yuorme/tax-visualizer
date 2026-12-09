import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
  assert.match(text, /Agy Claude seven-day: 0%\n?$/);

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
    ['console.log(JSON.stringify({ status: "ERROR" }));', /no Gemini quota data/],
    [
      `console.log(${JSON.stringify(agyPayload(0.5, new Date((f.now - 10) * 1000).toISOString(), 1.5, null))});`,
      /stale after reset/,
    ],
  ] as const) {
    f.mockAgy(code);
    const json = JSON.parse(f.runLimits(["--json"], f.now));
    assert.equal(json.gemini.five_hour, null);
    assert.match(json.gemini.unknown_reasons.five_hour, pattern);
    const text = f.runLimits([], f.now);
    assert.match(text, /Gemini five-hour: unknown \(/);
  }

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
  const weeklyReset = t0 + 5 * 86400;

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
                { id: "gemini-weekly", window: "weekly", remaining_fraction: 0.9, reset_time: ${JSON.stringify(new Date(weeklyReset * 1000).toISOString())} },
                { id: "gemini-5h", window: "5h", remaining_fraction: rem, reset_time: ${JSON.stringify(new Date(fiveReset * 1000).toISOString())} },
              ],
            },
            {
              name: "Claude and GPT models",
              buckets: [
                { id: "3p-weekly", window: "weekly", remaining_fraction: 0.95, reset_time: ${JSON.stringify(new Date(weeklyReset * 1000).toISOString())} },
                { id: "3p-5h", window: "5h", remaining_fraction: agyClaudeRem, reset_time: ${JSON.stringify(new Date(fiveReset * 1000).toISOString())} },
              ],
            },
          ],
        },
      },
    }));
  `);

  // Reading 1 at t0: no prior span
  f.setClaude(10, fiveReset, 10, weeklyReset, t0);
  f.setCodex(20, weeklyReset);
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
  f.setClaude(20, fiveReset, 13, weeklyReset, t1);
  f.setCodex(23, weeklyReset);
  f.env.MOCK_GEM_REM = "0.7"; // 30% used
  f.env.MOCK_3P_REM = "0.8"; // 20% used
  f.runLimits(["--json"], t1);

  // Reading 4 at t0 + 3.5h (0.5h left): rapid recent spike on Claude (20% -> 70% in 0.5h = 100%/h)
  // Because target span for 5h windows is 2h, it uses t1 (0.5h ago) instead of t0 (3.5h ago).
  const t2 = t0 + 3.5 * 3600;
  f.setClaude(70, fiveReset, 14, weeklyReset, t2);
  f.setCodex(23.5, weeklyReset);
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

  // Weekly window span target is 24h, so t0 -> t2 (3.5h) uses t0: Codex 20 -> 23.5 in 3.5h = 1%/h
  assert.equal(out.burn.codex.weekly.burn_rate_per_hour, 1);
  assert.equal(out.burn.codex.weekly.runs_dry, true); // 23.5 + 1 * ~116.5h > 100

  const text = f.runLimits([], t2);
  assert.match(text, /Claude five-hour: 70% \(resets .*\) \| 0\.5h left \| 100\.0%\/h, proj 120% \(DRY\)/);
  assert.match(text, /Gemini five-hour: 35% \(resets .*\) \| 0\.5h left \| 10\.0%\/h, proj 40% \(ok\)/);
  assert.match(text, /Agy Claude five-hour: 30% \(resets .*\) \| 0\.5h left \| 20\.0%\/h, proj 40% \(ok\)/);
  assert.match(text, /Codex weekly: 23\.5% \(resets .*\) \| 4\.9d left \| 1\.0%\/h, proj 140% \(DRY\)/);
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
