import assert from "node:assert/strict";
import { execFile, execFileSync, spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { type TestContext, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";

function fixture(t: TestContext) {
  const home = mkdtempSync(join(tmpdir(), "tax-usage-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const write = (name: string, contents: string) => {
    const path = join(home, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, contents);
    return path;
  };
  const now = Math.floor(Date.now() / 1000);
  const reset = now + 300;
  const claude = (used: number, resets_at = reset, updated = now, source_at = updated) =>
    write(
      ".claude/rate-limits.json",
      JSON.stringify({
        updated,
        source_at,
        five_hour: { used_percentage: used, resets_at, source_at },
        seven_day: { used_percentage: 90, resets_at: reset, source_at },
      }),
    );
  const env: NodeJS.ProcessEnv = { ...process.env, TAX_LIMITS_HOME: home };
  delete env.TAX_LIMITS_CLAUDE;
  delete env.CLAUDE_AGENTS_ACTIVE;
  const run = (name: string, args: string[] = [], input = "", nodeArgs: string[] = []) =>
    execFileSync(process.execPath, [...nodeArgs, resolve(import.meta.dirname, `../scripts/${name}.mjs`), ...args], {
      env,
      input,
      encoding: "utf8",
      timeout: 5000,
    }).trim();
  const path = join(home, ".claude/rate-limits.json");
  const mockClaude = (code: string) => {
    env.TAX_LIMITS_CLAUDE = write(
      "mock-claude",
      `#!/usr/bin/env node
const fs = require("node:fs");
const path = ${JSON.stringify(path)};
fs.appendFileSync(${JSON.stringify(join(home, "probes"))}, JSON.stringify(process.argv.slice(2)) + "\\n");
${code}
`,
    );
    chmodSync(env.TAX_LIMITS_CLAUDE, 0o700);
    env.PATH = `${dirname(process.execPath)}:${env.PATH}`;
    delete env.CI;
  };
  const reading = () => JSON.parse(readFileSync(path, "utf8"));
  const probeReadings = () => {
    const dir = join(home, ".claude/rate-limits-readings");
    return existsSync(dir)
      ? readdirSync(dir)
          .filter(name => name.endsWith(".json"))
          .map(name => JSON.parse(readFileSync(join(dir, name), "utf8")))
      : [];
  };
  const calls = () =>
    readFileSync(join(home, "probes"), "utf8")
      .trim()
      .split("\n")
      .map(line => JSON.parse(line));
  return { home, write, now, reset, claude, run, env, mockClaude, reading, probeReadings, calls };
}

function rateLimitEvent(unifiedWindows: object) {
  return JSON.stringify({ type: "rate_limit_event", rate_limit_info: { unifiedWindows } });
}

function dispatchAgent(env: NodeJS.ProcessEnv) {
  const result = promisify(execFile)(process.execPath, [resolve(import.meta.dirname, "../scripts/usage-guard.mjs")], {
    env,
    encoding: "utf8",
    timeout: 5000,
  });
  result.child.stdin?.end(JSON.stringify({ tool_name: "Agent" }));
  return result;
}

function processIsRunning(pid: number) {
  try {
    // On Linux, an orphan might briefly remain as a zombie while its new parent reaps it.
    if (process.platform === "linux") return !readFileSync(`/proc/${pid}/stat`, "utf8").includes(") Z ");
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if (!["ESRCH", "ENOENT"].includes((error as NodeJS.ErrnoException).code ?? "")) throw error;
    return false;
  }
}

test("limits probes for unknown windows and refreshes known windows only when forced", t => {
  const f = fixture(t);
  const reset = f.now + 1800;
  const event = rateLimitEvent({
    five_hour: { utilization: 0.835, resetsAt: reset },
    seven_day: { utilization: 0.63, resetsAt: reset },
  });
  f.mockClaude(`
if (process.env.CLAUDECODE) process.exit(1);
console.log('{"type":"system","session_id":"secret"}');
console.log(${JSON.stringify(event)});
console.error("secret");
`);
  f.env.CLAUDECODE = "1";
  const before = f.now;
  const output = f.run("limits", ["--json"]);
  assert.doesNotMatch(output, /secret/);
  const [file] = f.probeReadings();
  assert.ok(file.source_at >= before && file.source_at <= Date.now() / 1000);
  assert.ok(file.updated >= file.source_at);
  const expected = {
    five_hour: { used_percentage: 83.5, resets_at: reset },
    seven_day: { used_percentage: 63, resets_at: reset },
  };
  for (const [key, window] of Object.entries(expected)) {
    assert.deepEqual(file[key], { ...window, source_at: file.source_at });
  }
  assert.deepEqual(JSON.parse(output).claude, { ...expected, unknown_reasons: {}, updated_age_minutes: 0 });
  assert.deepEqual(f.calls()[0], [
    "-p",
    "--model",
    "haiku",
    "--output-format",
    "stream-json",
    "--verbose",
    "--tools",
    "",
    "--strict-mcp-config",
    "--setting-sources",
    "",
    "--settings",
    '{"disableAllHooks":true}',
    "--no-session-persistence",
    "--",
    "hi",
  ]);
  f.run("limits");
  assert.equal(f.calls().length, 1);
  f.run("limits", ["--refresh"]);
  assert.equal(f.calls().length, 2);
  f.claude(20, f.reset, f.now - 601);
  const later = f.write("later.cjs", `Date.now = () => ${(f.now + 620) * 1000};`);
  f.run("limits", [], "", ["--require", later]);
  assert.equal(f.calls().length, 3);
});

test("the probe keeps the extra-usage (credits) state of the rate-limit event", t => {
  const f = fixture(t);
  const reset = f.now + 1800;
  const event = JSON.stringify({
    type: "rate_limit_event",
    rate_limit_info: {
      status: "allowed",
      overageStatus: "allowed",
      isUsingOverage: true,
      unifiedWindows: {
        five_hour: { utilization: 1, resetsAt: reset },
        seven_day: { utilization: 0.5, resetsAt: reset },
      },
    },
  });
  f.mockClaude(`console.log(${JSON.stringify(event)});`);
  const output = JSON.parse(f.run("limits", ["--json"]));
  const [file] = f.probeReadings();
  assert.deepEqual(file.overage, { status: "allowed", using: true, disabled_reason: null, source_at: file.source_at });
  assert.deepEqual(output.credits.claude, {
    known: true,
    balance: null,
    overage_status: "allowed",
    disabled_reason: null,
    drawing: true,
  });
  assert.match(f.run("limits"), /Credits: Claude extra usage allowed DRAWING/);
});

test("failed probes explain unknown windows and leave the cache untouched", t => {
  const f = fixture(t);
  f.claude(86, f.reset, f.now - 901);
  const old = f.reading();
  for (const [code, reason] of [
    ['console.log(\'{"type":"result"}\');', /no rate_limit_event/],
    ['console.log(\'{"type":"rate_limit_event","private"\');', /malformed JSON/],
    [
      `console.log(${JSON.stringify(rateLimitEvent({ five_hour: { utilization: -1, resetsAt: f.reset } }))});`,
      /no valid rate-limit windows/,
    ],
    ['console.error("secret"); process.exit(1);', /Claude probe failed/],
  ] as const) {
    f.mockClaude(code);
    const output = f.run("limits", ["--refresh", "--json"]);
    const { claude } = JSON.parse(output);
    for (const key of ["five_hour", "seven_day"]) {
      assert.equal(claude[key], null);
      assert.match(claude.unknown_reasons[key], reason);
    }
    assert.doesNotMatch(output, /secret|private/);
    assert.deepEqual(f.reading(), old);
  }
  f.env.TAX_LIMITS_CLAUDE = join(f.home, "missing-claude");
  assert.match(f.run("limits", ["--refresh"]), /claude is not on PATH/);
  assert.deepEqual(f.reading(), old);
  f.claude(86);
  assert.match(f.run("limits", ["--refresh"]), /Claude refresh: claude is not on PATH/);
});

test("limits prints the three most recent probe outcomes across a log rotation", t => {
  const f = fixture(t);
  const dir = ".claude/rate-limits-probes";
  const at = new Date(f.now * 1000).toISOString();
  const entries = Array.from({ length: 250 }, (_, i) => JSON.stringify({ at, slot: i + 1, reason: null, exit: 0 }));
  const older = f.write(`${dir}/log.100.jsonl`, `${entries[99]}\n`);
  const previous = f.write(`${dir}/log.200.jsonl`, `${entries[199]}\n`);
  f.write(`${dir}/log.jsonl`, `${entries.join("\n")}\n`);
  f.write(`${dir}/250.json`, JSON.stringify({ started_at: f.now * 1000, reason: null }));
  f.mockClaude('console.error("secret"); process.exit(7);');

  const output = f.run("limits", ["--refresh"]);
  const recent = output.split("\n").flatMap(line => {
    const prefix = "Claude probe: ";
    return line.startsWith(prefix) ? [JSON.parse(line.slice(prefix.length))] : [];
  });
  assert.deepEqual(
    recent.map(entry => entry.slot),
    [249, 250, 251],
  );
  assert.equal(recent[2].reason, "Claude probe failed");
  assert.equal(recent[2].exit, 7);
  assert.ok(Number.isFinite(Date.parse(recent[2].at)));
  assert.doesNotMatch(output, /secret/);
  assert.ok(!existsSync(older));
  assert.ok(existsSync(previous));
});

test("a timed-out probe reports unknown without caching its output", t => {
  const f = fixture(t);
  f.mockClaude(`
console.log(${JSON.stringify(rateLimitEvent({ five_hour: { utilization: 0.9, resetsAt: f.reset } }))});
setInterval(() => {}, 1000);
`);
  const preload = f.write(
    "short-timeout.cjs",
    `
    const timeout = AbortSignal.timeout;
    AbortSignal.timeout = ms => {
      require("node:assert/strict").equal(ms, 60_000);
      return timeout(500);
    };
    `,
  );
  const output = f.run("limits", ["--refresh"], "", ["--require", preload]);
  assert.match(output, /^Claude five-hour: unknown .*Claude probe timed out/);
  assert.match(output, /Claude seven-day: unknown .*Claude probe timed out/);
  assert.deepEqual(f.probeReadings(), []);
});

test("probe merge preserves newer windows and does not refresh an unreported window", t => {
  const f = fixture(t);
  const clock = ["--require", f.write("clock.cjs", `Date.now = () => ${f.now * 1000};`)];
  const reset = f.now + 1800;
  const path = f.claude(97, f.reset, f.now + 1);
  const newer = f.reading().five_hour;
  f.mockClaude(
    `console.log(${JSON.stringify(
      rateLimitEvent({
        five_hour: { utilization: 0.8, resetsAt: reset },
        seven_day: { utilization: 0.7, resetsAt: reset },
      }),
    )});`,
  );
  writeFileSync(path, JSON.stringify({ ...f.reading(), seven_day: { ...newer, source_at: f.now - 901 } }));
  f.run("limits", ["--refresh"], "", clock);
  assert.deepEqual(f.reading().five_hour, newer);
  assert.deepEqual(f.probeReadings()[0].seven_day, { used_percentage: 70, resets_at: reset, source_at: f.now });
  const later = f.now + 920;
  const stale = { ...newer, resets_at: reset, source_at: later - 901 };
  writeFileSync(path, JSON.stringify({ updated: later, source_at: later, five_hour: stale }));
  f.write("clock.cjs", `Date.now = () => ${later * 1000};`);
  f.mockClaude(`console.log(${JSON.stringify(rateLimitEvent({ seven_day: { utilization: 0, resetsAt: reset } }))});`);
  assert.match(
    f.run("limits", ["--refresh"], "", clock),
    /^Claude five-hour: unknown \(no Claude probe reading for five_hour in the last 15 minutes\. Claude probe returned only one valid rate-limit window\)\nClaude seven-day: 0%/,
  );
  assert.deepEqual(f.reading().five_hour, stale);
});

test("a paused weekly-only probe cannot overwrite a newer five-hour reading", t => {
  const f = fixture(t);
  const statusPath = f.claude(16, f.reset, f.now - 1);
  const probeDir = join(f.home, ".claude/rate-limits-readings");
  const limitsPath = resolve(import.meta.dirname, "../scripts/limits.mjs");
  const weekly = rateLimitEvent({ seven_day: { utilization: 0.63, resetsAt: f.reset } });
  const fiveHour = rateLimitEvent({ five_hour: { utilization: 0.97, resetsAt: f.reset } });
  f.mockClaude(`console.log(process.env.MOCK_FIVE_HOUR ? ${JSON.stringify(fiveHour)} : ${JSON.stringify(weekly)});`);
  const newerClock = f.write("newer-clock.cjs", `Date.now = () => ${(f.now + 1) * 1000};`);
  const pause = f.write(
    "pause-weekly.cjs",
    `
    const fs = require("node:fs");
    const { dirname } = require("node:path");
    const { execFileSync } = require("node:child_process");
    const rename = fs.renameSync;
    Date.now = () => ${f.now * 1000};
    fs.renameSync = (from, to) => {
      if (dirname(to) === ${JSON.stringify(probeDir)} || to === ${JSON.stringify(statusPath)}) {
        execFileSync(process.execPath, ["--require", ${JSON.stringify(newerClock)}, ${JSON.stringify(limitsPath)}, "--refresh"], {
          env: { ...process.env, MOCK_FIVE_HOUR: "1" },
          timeout: 3000,
        });
      }
      return rename(from, to);
    };
    require("node:module").syncBuiltinESMExports();
    `,
  );
  f.run("limits", ["--refresh"], "", ["--require", pause]);
  const clock = ["--require", newerClock];
  const merged = f.run("limits", [], "", clock);
  assert.match(merged, /^Claude five-hour: 97% .*\nClaude seven-day: 63%/);
  const guard = f.run("usage-guard", [], JSON.stringify({ tool_name: "Agent" }), clock);
  assert.equal(JSON.parse(guard).hookSpecificOutput.permissionDecision, "deny");
  assert.equal(f.reading().five_hour.used_percentage, 16);
  assert.equal(f.calls().length, 2);
});

test("a future-dated 97% five-hour probe masks a 16% status reading after a clock step", t => {
  const f = fixture(t);
  const clock = f.write("clock.cjs", `Date.now = () => ${f.now * 1000};`);
  const nodeArgs = ["--require", clock];
  const future = f.now + 30;
  f.claude(16, f.reset, f.now - 60);
  f.write(
    `.claude/rate-limits-readings/${future * 1000}-a.json`,
    JSON.stringify({
      updated: future,
      source_at: future,
      five_hour: { used_percentage: 97, resets_at: f.reset, source_at: future },
    }),
  );

  const { claude } = JSON.parse(f.run("limits", ["--json"], "", nodeArgs));
  assert.equal(claude.five_hour, null);
  assert.match(claude.unknown_reasons.five_hour, /reading is from the future/);
  assert.equal(claude.seven_day.used_percentage, 90);
  const agent = JSON.stringify({ tool_name: "Agent" });
  assertGuardWarning(f.run("usage-guard", [], agent, nodeArgs), /reading is from the future/);

  f.write("clock.cjs", `Date.now = () => ${future * 1000};`);
  assert.match(f.run("limits", [], "", nodeArgs), /^Claude five-hour: 97%/);
});

test("weekly-only refreshes retain a future five-hour observation through cleanup read errors", t => {
  const f = fixture(t);
  const clock = f.write("clock.cjs", `Date.now = () => ${f.now * 1000};`);
  const nodeArgs = ["--require", clock];
  const updated = f.now - 901;
  const future = f.now + 30;
  f.claude(16, f.reset, f.now - 60);
  const futureProbe = f.write(
    `.claude/rate-limits-readings/${updated * 1000}-a.json`,
    JSON.stringify({
      updated,
      source_at: future,
      five_hour: { used_percentage: 97, resets_at: f.reset, source_at: future },
    }),
  );
  const staleProbe = f.write(
    `.claude/rate-limits-readings/${updated * 1000}-b.json`,
    JSON.stringify({ source_at: updated, updated, five_hour: { ...f.reading().five_hour, source_at: updated } }),
  );
  const event = rateLimitEvent({ seven_day: { utilization: 0.7, resetsAt: f.now + 1800 } });
  f.mockClaude(`console.log(${JSON.stringify(event)});`);
  const readError = f.write(
    "cleanup-read-error.cjs",
    `
    const assert = require("node:assert/strict");
    const fs = require("node:fs");
    const { dirname } = require("node:path");
    const observation = ${JSON.stringify(futureProbe)};
    const rename = fs.renameSync;
    const read = fs.readFileSync;
    let saved = false;
    let injected = false;
    fs.renameSync = (from, to) => {
      rename(from, to);
      if (dirname(to) === dirname(observation)) saved = true;
    };
    fs.readFileSync = (path, ...args) => {
      if (path === observation && saved && !injected) {
        injected = true;
        throw Object.assign(new Error("simulated observation read failure"), { code: "EIO" });
      }
      return read(path, ...args);
    };
    process.on("exit", () => assert.ok(injected, "expected a read error during cleanup"));
    require("node:module").syncBuiltinESMExports();
    `,
  );

  for (const [args, preload] of [
    [["--json"], nodeArgs],
    [
      ["--refresh", "--json"],
      [...nodeArgs, "--require", readError],
    ],
    [["--json"], nodeArgs],
  ]) {
    const { claude } = JSON.parse(f.run("limits", args, "", preload));
    assert.equal(claude.five_hour, null);
    assert.match(claude.unknown_reasons.five_hour, /reading is from the future/);
    assert.equal(claude.seven_day.used_percentage, 70);
    assert.ok(existsSync(futureProbe));
    assert.ok(!existsSync(staleProbe));
  }
  assert.equal(f.calls().length, 2);
  const agent = JSON.stringify({ tool_name: "Agent" });
  assertGuardWarning(f.run("usage-guard", [], agent, nodeArgs), /reading is from the future/);

  f.write("clock.cjs", `Date.now = () => ${(future + 900) * 1000};`);
  f.run("limits", ["--refresh"], "", nodeArgs);
  assert.ok(existsSync(futureProbe));
  f.write("clock.cjs", `Date.now = () => ${(future + 901) * 1000};`);
  f.run("limits", ["--refresh"], "", nodeArgs);
  assert.ok(!existsSync(futureProbe));
});

test("an unreadable probe observation keeps both Claude windows unknown through refresh and reporting", t => {
  const f = fixture(t);
  const clock = f.write("clock.cjs", `Date.now = () => ${f.now * 1000};`);
  const updated = f.now - 901;
  const future = f.now + 30;
  f.claude(16, f.reset, f.now - 60);
  const observation = f.write(
    `.claude/rate-limits-readings/${updated * 1000}-a.json`,
    JSON.stringify({
      updated,
      source_at: future,
      five_hour: { used_percentage: 97, resets_at: f.reset, source_at: future },
    }),
  );
  const event = rateLimitEvent({ seven_day: { utilization: 0.7, resetsAt: f.reset } });
  f.mockClaude(`console.log(${JSON.stringify(event)});`);
  const readError = f.write(
    "unreadable-observation.cjs",
    `
    const assert = require("node:assert/strict");
    const fs = require("node:fs");
    const read = fs.readFileSync;
    let failures = 0;
    fs.readFileSync = (path, ...args) => {
      if (path === ${JSON.stringify(observation)}) {
        failures++;
        throw Object.assign(new Error("simulated observation read failure"), { code: "EIO" });
      }
      return read(path, ...args);
    };
    process.on("exit", () => assert.ok(failures >= (process.argv.includes("--refresh") ? 3 : 1)));
    require("node:module").syncBuiltinESMExports();
    `,
  );
  const unreadableArgs = ["--require", clock, "--require", readError];
  const reason = /probe observation is unreadable/;
  for (const args of [["--refresh", "--json"], ["--json"]]) {
    const { claude } = JSON.parse(f.run("limits", args, "", unreadableArgs));
    assert.equal(claude.five_hour, null);
    assert.equal(claude.seven_day, null);
    assert.match(claude.unknown_reasons.five_hour, reason);
    assert.match(claude.unknown_reasons.seven_day, reason);
    assert.ok(existsSync(observation));
  }
  const agent = JSON.stringify({ tool_name: "Agent" });
  assertGuardWarning(f.run("usage-guard", [], agent, unreadableArgs), reason);
  assert.equal(f.calls().length, 1);

  const nodeArgs = ["--require", clock];
  assert.match(
    f.run("limits", [], "", nodeArgs),
    /^Claude five-hour: unknown .*reading is from the future.*\nClaude seven-day: 70%/,
  );
  rmSync(observation);
  assert.match(f.run("limits", [], "", nodeArgs), /^Claude five-hour: 16% .*\nClaude seven-day: 70%/);
  assert.equal(f.run("usage-guard", [], agent, nodeArgs), "");
});

test("any future status timestamp masks a valid probe for the same Claude window", t => {
  const f = fixture(t);
  const nodeArgs = ["--require", f.write("clock.cjs", `Date.now = () => ${f.now * 1000};`)];
  f.claude(16);
  const { five_hour, seven_day } = f.reading();
  f.write(
    `.claude/rate-limits-readings/${f.now * 1000}-a.json`,
    JSON.stringify({ updated: f.now, source_at: f.now, five_hour, seven_day }),
  );
  const older = { ...five_hour, used_percentage: 97, source_at: f.now - 60 };
  const future = f.now + 30;
  for (const timestamps of [
    { updated: future },
    { source_at: future },
    { five_hour: { ...older, source_at: future } },
  ]) {
    f.write(
      ".claude/rate-limits.json",
      JSON.stringify({ updated: f.now, source_at: older.source_at, five_hour: older, ...timestamps }),
    );
    const { claude } = JSON.parse(f.run("limits", ["--json"], "", nodeArgs));
    assert.equal(claude.five_hour, null);
    assert.match(claude.unknown_reasons.five_hour, /reading is from the future/);
    assert.equal(claude.seven_day.used_percentage, 90);
  }
});

test("a failed refresh and its cooldown leave an overdue zero-percent reading unknown", t => {
  const f = fixture(t);
  f.env.CLAUDE_AGENTS_ACTIVE = "1";
  f.claude(0, f.reset, f.now - 301);
  f.mockClaude("process.exit(1);");
  const { claude } = JSON.parse(f.run("limits", ["--json"]));
  assert.equal(claude.five_hour, null);
  assert.match(claude.unknown_reasons.five_hour, /overdue.*Claude probe failed/);
  const agent = JSON.stringify({ tool_name: "Agent" });
  assertGuardWarning(f.run("usage-guard", [], agent), /overdue.*Claude probe failed/);
  assert.match(f.run("limits"), /^Claude five-hour: unknown .*overdue.*Claude probe failed/);
  f.claude(0);
  assert.match(f.run("limits"), /^Claude five-hour: 0%/);
  assert.equal(f.run("usage-guard", [], agent), "");
  assert.equal(f.calls().length, 1);
});

test("four concurrent ordinary limits calls share a single probe reservation", async t => {
  const f = fixture(t);
  const data = { utilization: 0.52, resetsAt: f.reset };
  const event = rateLimitEvent({ five_hour: data, seven_day: data });
  f.mockClaude(`setTimeout(() => console.log(${JSON.stringify(event)}), 300);`);
  const run = promisify(execFile);
  const results = await Promise.all(
    Array.from({ length: 4 }, () =>
      run(process.execPath, [resolve(import.meta.dirname, "../scripts/limits.mjs")], {
        env: f.env,
        encoding: "utf8",
        timeout: 5000,
      }),
    ),
  );
  assert.equal(f.calls().length, 1);
  assert.ok(results.some(({ stdout }) => /^Claude five-hour: 52%/.test(stdout)));
});

test("a backward clock step across the two-minute boundary does not reserve another probe", t => {
  const f = fixture(t);
  const boundary = Math.floor(f.now / 120) * 120_000;
  const clock = (ms: number) => ["--require", f.write("rollback.cjs", `Date.now = () => ${ms};`)];
  f.env.CLAUDE_AGENTS_ACTIVE = "1";
  f.mockClaude("process.exit(1);");
  assert.match(f.run("limits", [], "", clock(boundary + 1)), /Claude probe failed/);
  assert.match(f.run("limits", [], "", clock(boundary - 1)), /Claude probe failed/);
  assert.equal(f.calls().length, 1);
  f.run("limits", [], "", clock(boundary + 120_001));
  assert.equal(f.calls().length, 2);
});

test("the watcher warns and backs off when the reservation directory is unusable", t => {
  const f = fixture(t);
  f.write(".claude/rate-limits-probes", "not a directory");
  f.mockClaude("process.exit(1);");
  const preload = f.write(
    "backoff.cjs",
    `
    const timers = require("node:timers/promises");
    timers.setTimeout = async delay => {
      require("node:assert/strict").equal(delay, 120_000);
      process.emit("SIGTERM");
    };
    require("node:module").syncBuiltinESMExports();
    `,
  );
  assert.match(f.run("limits"), /^Claude five-hour: unknown .*could not reserve a refresh/);
  const watch = spawnSync(
    process.execPath,
    ["--require", preload, resolve(import.meta.dirname, "../scripts/limits.mjs"), "--watch", "--claude-agents", "1"],
    { env: f.env, encoding: "utf8", timeout: 5000 },
  );
  assert.equal(watch.status, 0, watch.stderr);
  assert.equal(watch.stdout, "");
  assert.match(watch.stderr, /^Claude probe could not reserve a refresh \(EEXIST\)\s*$/);
  assert.throws(f.calls, { code: "ENOENT" });
});

test("the usage guard uses a successful probe for the dispatch that started it", t => {
  const f = fixture(t);
  const agent = JSON.stringify({ tool_name: "Agent" });
  const window = { utilization: 0.52, resetsAt: f.reset };
  const result = rateLimitEvent({ five_hour: window, seven_day: window });
  f.claude(97, f.reset, f.now - 901);
  f.mockClaude(`setTimeout(() => console.log(${JSON.stringify(result)}), 300);`);
  assert.equal(f.run("usage-guard", [], JSON.stringify({ tool_name: "Bash", tool_input: { command: "ls" } })), "");
  assert.throws(f.calls, { code: "ENOENT" });
  assert.equal(f.run("usage-guard", [], agent), "");
  assert.equal(f.probeReadings()[0].five_hour.used_percentage, 52);
  assert.equal(f.run("usage-guard", [], agent), "");
  assert.equal(f.calls().length, 1);
});

test("concurrent usage guards share a successful probe after a gap", async t => {
  const f = fixture(t);
  const window = { utilization: 0.52, resetsAt: f.reset };
  const result = rateLimitEvent({ five_hour: window, seven_day: window });
  f.claude(97, f.reset, f.now - 901);
  f.write(
    ".claude/rate-limits-probes/1.json",
    JSON.stringify({ started_at: (f.now - 901) * 1000, reason: "previous probe failed" }),
  );
  f.mockClaude(`setTimeout(() => console.log(${JSON.stringify(result)}), 700);`);
  const results = await Promise.all([dispatchAgent(f.env), dispatchAgent(f.env)]);
  assert.deepEqual(
    results.map(({ stdout }) => stdout),
    ["", ""],
  );
  assert.equal(f.calls().length, 1);
});

test("three concurrent Agent calls all deny after one fresh 97% probe", async t => {
  const f = fixture(t);
  const window = { utilization: 0.97, resetsAt: f.reset };
  const result = rateLimitEvent({ five_hour: window, seven_day: window });
  f.claude(16, f.reset, f.now - 901);
  f.mockClaude(`setTimeout(() => console.log(${JSON.stringify(result)}), 1200);`);
  const results = await Promise.all(Array.from({ length: 3 }, () => dispatchAgent(f.env)));
  const decisions = results.map(({ stdout }) => (stdout ? JSON.parse(stdout).hookSpecificOutput : {}));
  assert.deepEqual(
    decisions.map(decision => decision.permissionDecision),
    ["deny", "deny", "deny"],
  );
  for (const decision of decisions) assert.match(decision.permissionDecisionReason, /97%/);
  assert.equal(f.calls().length, 1);
});

test("a waiting usage guard warns within five seconds including Node startup", t => {
  const f = fixture(t);
  f.mockClaude("process.exit(1);");
  f.write(".claude/rate-limits-probes/1.json", JSON.stringify({ started_at: Date.now(), pending: true }));
  const started = performance.now();
  const child = spawnSync(process.execPath, [resolve(import.meta.dirname, "../scripts/usage-guard.mjs")], {
    env: f.env,
    input: JSON.stringify({ tool_name: "Agent" }),
    encoding: "utf8",
    // Let a six-second regression finish so the assertion can report its wall time.
    timeout: 8000,
  });
  const elapsed = performance.now() - started;
  assert.ok(elapsed < 5000, `waiting hook took ${elapsed.toFixed(0)} ms including Node startup`);
  assert.ifError(child.error);
  assert.equal(child.status, 0, child.stderr);
  assertGuardWarning(child.stdout, /Claude probe did not finish before the hook deadline/);
  assert.throws(f.calls, { code: "ENOENT" });
});

test("the usage guard times out within five seconds and records why usage is unknown", t => {
  const f = fixture(t);
  const event = JSON.stringify({ tool_name: "Bash", tool_input: { command: "codex exec" } });
  const window = { utilization: 0.97, resetsAt: f.reset };
  f.claude(97, f.reset, f.now - 901);
  f.mockClaude(`
process.on("SIGTERM", () => {});
console.log(${JSON.stringify(rateLimitEvent({ five_hour: window, seven_day: window }))});
setTimeout(() => {}, 6500);
`);
  const reason = "Claude probe timed out in the hook";
  assertGuardWarning(
    f.run("usage-guard", [], event),
    /no Claude probe reading for five_hour in the last 15 minutes\. Claude probe timed out in the hook/,
  );
  assert.deepEqual(f.probeReadings(), []);
  const probes = join(f.home, ".claude/rate-limits-probes");
  assert.equal(JSON.parse(readFileSync(join(probes, "1.json"), "utf8")).reason, reason);
  const outcome = JSON.parse(readFileSync(join(probes, "log.jsonl"), "utf8"));
  assert.equal(outcome.slot, 1);
  assert.equal(outcome.reason, reason);
  assert.equal(outcome.exit, "SIGKILL");
  assert.match(f.run("limits"), /Claude five-hour: unknown .*Claude probe timed out in the hook/);
  assert.equal(f.calls().length, 1);
});

test("the usage guard logs the signal that actually terminated the probe", t => {
  const f = fixture(t);
  f.mockClaude('process.kill(process.pid, "SIGTERM");');
  assertGuardWarning(f.run("usage-guard", [], JSON.stringify({ tool_name: "Agent" })), /Claude probe failed/);
  const outcome = JSON.parse(readFileSync(join(f.home, ".claude/rate-limits-probes/log.jsonl"), "utf8"));
  assert.equal(outcome.exit, "SIGTERM");
});

test("the usage guard kills a probe's child even if the probe has exited", async t => {
  const f = fixture(t);
  const pidFile = join(f.home, "child-pid");
  f.mockClaude(`
const { spawn } = require("node:child_process");
const child = spawn(process.execPath, ["-e", "process.on('SIGTERM', () => {}); setTimeout(() => {}, 6500)"], {
  stdio: ["ignore", "ignore", "inherit"],
});
fs.writeFileSync(${JSON.stringify(pidFile)}, String(child.pid));
child.unref();
`);
  assertGuardWarning(
    f.run("usage-guard", [], JSON.stringify({ tool_name: "Agent" })),
    /Claude probe timed out in the hook/,
  );
  const pid = Number(readFileSync(pidFile, "utf8"));
  const deadline = Date.now() + 500;
  while (processIsRunning(pid) && Date.now() < deadline) await sleep(25);
  assert.equal(processIsRunning(pid), false, "probe child survived the hook timeout");
  assert.equal(f.calls().length, 1);
});

test("ordinary limits can retry a timed-out hook probe after five seconds", t => {
  const f = fixture(t);
  const window = { utilization: 0.52, resetsAt: f.reset };
  const result = rateLimitEvent({ five_hour: window, seven_day: window });
  const started = f.now * 1000;
  const clock = (ms: number) => ["--require", f.write("clock.cjs", `Date.now = () => ${ms};`)];
  const fasterHook = f.write(
    "short-hook.cjs",
    `const timeout = AbortSignal.timeout;
    AbortSignal.timeout = ms => timeout(ms === 3500 ? 400 : ms);`,
  );
  f.mockClaude("setTimeout(() => {}, 6500);");
  assertGuardWarning(
    f.run("usage-guard", [], JSON.stringify({ tool_name: "Agent" }), [...clock(started), "--require", fasterHook]),
    /Claude probe timed out in the hook/,
  );
  f.mockClaude(`console.log(${JSON.stringify(result)});`);
  assert.match(f.run("limits", [], "", clock(started + 4999)), /Claude probe timed out in the hook/);
  assert.equal(f.calls().length, 1);
  assert.match(f.run("limits", [], "", clock(started + 5000)), /^Claude five-hour: 52%/);
  assert.equal(f.calls().length, 2);
});

test("a twelve-minute-old reading stays usable while a due probe fails", t => {
  const f = fixture(t);
  const agent = JSON.stringify({ tool_name: "Agent" });
  f.claude(97, f.reset, f.now - 720);
  f.mockClaude("process.exit(1);");
  const { hookSpecificOutput: decision } = JSON.parse(f.run("usage-guard", [], agent));
  assert.equal(decision.permissionDecision, "deny");
  assert.match(decision.permissionDecisionReason, /97%/);
  const { claude } = JSON.parse(f.run("limits", ["--json"]));
  assert.equal(claude.five_hour.used_percentage, 97);
  assert.equal(claude.refresh_error, "Claude probe failed");
  assert.equal(f.calls().length, 1);
});

test("CI skips probes even when a command is configured", t => {
  const f = fixture(t);
  f.mockClaude("process.exit(1);");
  f.env.CI = "true";
  assert.doesNotMatch(f.run("limits", ["--refresh"]), /probe/);
  assert.equal(f.run("limits", ["--watch"]), "");
  assertGuardWarning(f.run("usage-guard", [], JSON.stringify({ tool_name: "Agent" })), /missing or unreadable/);
  assert.throws(f.calls, { code: "ENOENT" });
});

test("active-agent refresh uses the older window and the exact five-hour band boundaries", t => {
  for (const [usage, minutes] of [
    [49.99, 5],
    [50, 3],
    [79.99, 3],
    [80, 2],
  ]) {
    const f = fixture(t);
    const clock = ["--require", f.write("clock.cjs", `Date.now = () => ${f.now * 1000};`)];
    const event = rateLimitEvent({
      five_hour: { utilization: 0.7, resetsAt: f.reset },
      seven_day: { utilization: 0.6, resetsAt: f.reset },
    });
    f.mockClaude(`console.log(${JSON.stringify(event)});`);
    const path = f.claude(usage, f.reset, f.now - 1);
    const reading = f.reading();
    reading.seven_day.source_at = f.now - minutes * 60 + 1;
    writeFileSync(path, JSON.stringify(reading));
    assert.match(f.run("limits", ["--claude-agents", "2"], "", clock), new RegExp(`^Claude five-hour: ${usage}%`));
    assert.throws(f.calls, { code: "ENOENT" });

    reading.seven_day.source_at--;
    writeFileSync(path, JSON.stringify(reading));
    assert.match(f.run("limits", [], "", clock), /^Claude five-hour: 70%/);
    assert.equal(f.calls().length, 1);
  }
});

test("active-agent records use the latest update, support clearing, and expire after 60 minutes", t => {
  const f = fixture(t);
  const record = () => JSON.parse(readFileSync(join(f.home, ".claude/rate-limits-agents.json"), "utf8"));
  const clock = (seconds: number) => ["--require", f.write("clock.cjs", `Date.now = () => ${seconds * 1000};`)];
  f.env.CLAUDE_AGENTS_ACTIVE = "1";
  f.claude(81);
  f.run("limits", [], "", clock(f.now));
  assert.deepEqual(record(), { count: 1, updated_at: f.now * 1000 });

  f.run("limits", ["--claude-agents", "0"], "", clock(f.now + 1));
  assert.deepEqual(record(), { count: 0, updated_at: (f.now + 1) * 1000 });
  delete f.env.CLAUDE_AGENTS_ACTIVE;
  f.run("usage-guard", ["--claude-agents", "2"], JSON.stringify({ tool_name: "Agent" }), clock(f.now + 2));
  assert.deepEqual(record(), { count: 2, updated_at: (f.now + 2) * 1000 });

  f.mockClaude("process.exit(1);");
  const expires = f.now + 2 + 3600;
  const reading = (at: number) => {
    const path = f.claude(81, f.reset + 3600, at);
    const file = f.reading();
    file.seven_day.resets_at = f.reset + 3600;
    writeFileSync(path, JSON.stringify(file));
  };
  reading(expires - 121);
  assert.match(f.run("limits", [], "", clock(expires - 1)), /^Claude five-hour: unknown .*reading is overdue/);
  reading(expires - 120);
  assert.match(f.run("limits", [], "", clock(expires)), /^Claude five-hour: 81%/);
  assert.equal(f.calls().length, 1);
});

test("guard throttles an unknown active-agent reading for two minutes across a cooldown boundary", t => {
  const f = fixture(t);
  const start = Math.floor(f.now / 120) * 120;
  const now = start + 1;
  const clock = ["--require", f.write("clock.cjs", `Date.now = () => ${now * 1000};`)];
  f.mockClaude("process.exit(1);");
  f.write(`.claude/rate-limits-probes/${start / 120 - 1}.json`, JSON.stringify({ started_at: (start - 1) * 1000 }));
  assertGuardWarning(
    f.run("usage-guard", ["--claude-agents", "1"], JSON.stringify({ tool_name: "Agent" }), clock),
    /already requested in the past 2 minutes/,
  );
  assert.throws(f.calls, { code: "ENOENT" });
});

test("watch schedules refreshes from the latest reading and picks up count changes while waiting", t => {
  const f = fixture(t);
  const events = [0.4999, 0.5, 0.8].map(utilization =>
    rateLimitEvent({
      five_hour: { utilization, resetsAt: f.now + 3600 },
      seven_day: { utilization: 0.6, resetsAt: f.now + 3600 },
    }),
  );
  f.mockClaude(`
const called = fs.readFileSync(${JSON.stringify(join(f.home, "probes"))}, "utf8").trim().split("\\n").length;
console.log(${JSON.stringify(events)}[called - 2] ?? "{}");
`);
  const start = f.now * 1000;
  const minutes = 60_000;
  const preload = f.write(
    "watch-clock.cjs",
    `
    const fs = require("node:fs");
    const timers = require("node:timers/promises");
    let time = ${start};
    Date.now = () => time;
    timers.setTimeout = async delay => {
      time += delay;
      if (time === ${start + 11 * minutes}) {
        fs.writeFileSync(${JSON.stringify(join(f.home, ".claude/rate-limits-agents.json"))},
          JSON.stringify({ count: 0, updated_at: time }));
      }
      if (time >= ${start + 12 * minutes + 5000}) process.emit("SIGINT");
    };
    require("node:module").syncBuiltinESMExports();
    `,
  );
  const output = f.run("limits", ["--watch", "--claude-agents", "2"], "", ["--require", preload]);
  const stamp = (offset: number) => new Date(start + offset * minutes).toISOString();
  assert.deepEqual(output.split("\n"), [
    `${stamp(0)} | five-hour unknown | seven-day unknown (Claude probe returned no rate_limit_event) | next 2 min`,
    `${stamp(2)} | five-hour 49.99% | seven-day 60% | next 5 min`,
    `${stamp(7)} | five-hour 50% | seven-day 60% | next 3 min`,
    `${stamp(10)} | five-hour 80% | seven-day 60% | next 2 min`,
  ]);
  assert.equal(f.calls().length, 4);
});

test("SIGTERM stops npm run limits:watch with a probe in flight", async t => {
  const f = fixture(t);
  f.mockClaude("setInterval(() => {}, 1000);");
  const watch = spawn("npm", ["run", "--silent", "limits:watch"], {
    env: f.env,
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
  });
  const exit = once(watch, "close", { signal: AbortSignal.timeout(10_000) });
  t.after(() => {
    try {
      if (watch.pid) process.kill(-watch.pid, "SIGTERM");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
    }
  });
  let output = "";
  watch.stdout.setEncoding("utf8").on("data", chunk => {
    output += chunk;
  });
  watch.stderr.setEncoding("utf8").on("data", chunk => {
    output += chunk;
  });
  const deadline = Date.now() + 5000;
  while (!existsSync(join(f.home, "probes")) && Date.now() < deadline) await sleep(25);
  assert.equal(f.calls().length, 1);
  assert.equal(watch.kill("SIGTERM"), true);
  assert.deepEqual(await exit, [0, null]);
  assert.equal(output, "");
  assert.deepEqual(f.probeReadings(), []);
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  test(`${signal} stops npm run limits, kills its probe group, and allows an immediate retry`, async t => {
    const f = fixture(t);
    const probePids = join(f.home, "probe-pids");
    f.mockClaude(`
const { spawn } = require("node:child_process");
const child = spawn(process.execPath, ["-e", "setTimeout(() => {}, 6500)"], { stdio: "ignore" });
const pids = ${JSON.stringify(probePids)};
fs.writeFileSync(pids + ".tmp", JSON.stringify([process.pid, child.pid]));
fs.renameSync(pids + ".tmp", pids);
setTimeout(() => {}, 6500);
`);
    const cli = spawn("npm", ["run", "--silent", "limits"], {
      env: f.env,
      stdio: "ignore",
      detached: true,
    });
    assert.ok(cli.pid);
    const startDeadline = performance.now() + 5000;
    while (!existsSync(probePids) && performance.now() < startDeadline) await sleep(25);
    assert.ok(existsSync(probePids), "plain limits never started its probe group");
    const pids: number[] = JSON.parse(readFileSync(probePids, "utf8"));
    const claim = join(f.home, ".claude/rate-limits-probes/1.json");
    const pending = () => existsSync(claim) && JSON.parse(readFileSync(claim, "utf8")).pending === true;
    assert.equal(pending(), true);
    const stopDeadline = performance.now() + 1500;
    const exit = once(cli, "close", { signal: AbortSignal.timeout(10_000) });
    process.kill(-cli.pid, signal);
    await exit;
    while ((pids.some(processIsRunning) || pending()) && performance.now() < stopDeadline) await sleep(25);
    const survivors = pids.filter(processIsRunning);
    assert.equal(survivors.length, 0, `${survivors.length} probe processes survived ${signal}`);
    assert.equal(pending(), false, "interrupted limits left a pending claim");
    assert.deepEqual(f.probeReadings(), []);

    const window = { utilization: 0.52, resetsAt: f.reset };
    const reading = rateLimitEvent({ five_hour: window, seven_day: window });
    f.mockClaude(`console.log(${JSON.stringify(reading)});`);
    assert.match(f.run("limits"), /^Claude five-hour: 52%/);
    assert.equal(f.calls().length, 2);
  });
}

function assertGuardWarning(output: string, reason: RegExp) {
  const { hookSpecificOutput: decision } = JSON.parse(output);
  assert.equal(decision.hookEventName, "PreToolUse");
  assert.equal(decision.permissionDecision, undefined);
  assert.match(decision.additionalContext, /Warning: Claude five-hour usage is unknown/);
  assert.match(decision.additionalContext, reason);
  assert.match(decision.additionalContext, /Ask the user for current Claude usage/);
}

test("limits selects the last weekly window from the rollout with the newest mtime", t => {
  const f = fixture(t);
  const record = (used_percent: number, window_minutes: number, slot: string) =>
    JSON.stringify({ payload: { rate_limits: { [slot]: { used_percent, window_minutes, resets_at: f.reset } } } });
  const newerName = f.write(".codex/sessions/2026/rollout-z.jsonl", record(91, 10080, "primary"));
  utimesSync(newerName, 200, 200);
  const latest = f.write(
    ".codex/sessions/2025/12/rollout-a.jsonl",
    [record(1, 10080, "primary"), record(19, 10080, "secondary"), record(99, 300, "primary"), '{"rate_limits":'].join(
      "\n",
    ),
  );
  utimesSync(latest, 300, 300);
  f.write(".codex/sessions/ignore.jsonl", record(98, 10080, "primary"));
  f.write(
    ".codex/models_cache.json",
    JSON.stringify({
      models: ["gpt-6.9-sol", "gpt-6.10-sol", "gpt-7-sol-preview", "gpt-6.1-astra"].map(slug => ({ slug })),
    }),
  );
  f.claude(100, 100);
  const state = JSON.parse(f.run("limits", ["--json"]));
  assert.equal(state.claude.five_hour, null);
  assert.match(state.claude.unknown_reasons.five_hour, /stale after reset/);
  assert.deepEqual(state.claude.seven_day, { used_percentage: 90, resets_at: f.reset });
  // The five-hour window (300 minutes) is read too: it gates admission and the credit veto.
  assert.deepEqual(state.codex, {
    weekly: { used_percentage: 19, resets_at: f.reset },
    five_hour: { used_percentage: 99, resets_at: f.reset },
    models: { sol: "gpt-6.10-sol", astra: "gpt-6.1-astra" },
  });
  assert.ok(f.run("limits").includes(`Codex weekly: 19% (resets ${new Date(f.reset * 1000).toISOString()})`));
  f.write(".codex/sessions/rollout-empty.jsonl", record(99, 300, "primary"));
  assert.equal(JSON.parse(f.run("limits", ["--json"])).codex.weekly, null);
});

test("missing or unreadable usage is unknown and leaves tools available", t => {
  const f = fixture(t);
  const agent = JSON.stringify({ tool_name: "Agent" });
  for (const corrupt of [false, true]) {
    if (corrupt) f.write(".claude/rate-limits.json", "{");
    const state = JSON.parse(f.run("limits", ["--json"])).claude;
    assert.equal(state.five_hour, null);
    assert.equal(state.seven_day, null);
    assert.match(f.run("limits"), /Claude five-hour: unknown \(rate-limits\.json is missing or unreadable\)/);
    assert.match(f.run("wait-limits"), /unknown/);
    assertGuardWarning(f.run("usage-guard", [], agent), /missing or unreadable/);
  }
});

test("fresh seven-day usage does not imply known five-hour usage", t => {
  const f = fixture(t);
  const sevenDay = { used_percentage: 90, resets_at: f.reset };
  f.write(
    ".claude/rate-limits.json",
    JSON.stringify({
      updated: f.now - 180,
      source_at: f.now - 180,
      seven_day: { ...sevenDay, source_at: f.now - 180 },
    }),
  );
  assert.deepEqual(JSON.parse(f.run("limits", ["--json"])).claude, {
    five_hour: null,
    seven_day: sevenDay,
    updated_age_minutes: 3,
    unknown_reasons: { five_hour: "five_hour window is missing" },
  });
  const output = f.run("limits");
  assert.match(output, /^Claude five-hour: unknown \(five_hour window is missing\)\nClaude seven-day: 90%/);
  assert.match(output, /updated 3 min ago/);
  assert.equal(f.run("wait-limits"), "Claude five-hour: unknown");
  assertGuardWarning(f.run("usage-guard", [], JSON.stringify({ tool_name: "Agent" })), /five_hour window is missing/);
});

test("file write and source ages must both be at most fifteen minutes, even if the reset passed", t => {
  const f = fixture(t);
  const preload = f.write("clock.cjs", `Date.now = () => ${f.now * 1000};`);
  const nodeArgs = ["--require", preload];
  const expiredReset = f.now - 1;
  f.claude(84, f.reset, f.now - 900);
  assert.match(f.run("limits", [], "", nodeArgs), /^Claude five-hour: 84%/);
  for (const [updatedAge, sourceAge] of [
    [899, 900],
    [900, 899],
    [900, 900],
  ]) {
    f.claude(0, f.reset, f.now - updatedAge, f.now - sourceAge);
    const fresh = f.run("limits", [], "", nodeArgs);
    assert.match(fresh, /^Claude five-hour: 0% .*\nClaude seven-day: 90%/);
    assert.ok(fresh.includes(`updated ${Math.floor(updatedAge / 60)} min ago`));
    assert.equal(f.run("usage-guard", [], JSON.stringify({ tool_name: "Agent" }), nodeArgs), "");
  }
  for (const [updatedAge, sourceAge, reason] of [
    [901, 900, "status file is stale"],
    [900, 901, "source reading is stale"],
  ] as const) {
    for (const resetsAt of [expiredReset, f.reset]) {
      f.claude(97, resetsAt, f.now - updatedAge, f.now - sourceAge);
      const stale = f.run("limits", [], "", nodeArgs);
      assert.deepEqual(stale.split("\n").slice(0, 2), [
        `Claude five-hour: unknown (${reason})`,
        `Claude seven-day: unknown (${reason})`,
      ]);
      assert.match(stale, /updated 15 min ago/);
      for (const event of [{ tool_name: "Agent" }, { tool_name: "Bash", tool_input: { command: "codex exec" } }]) {
        assertGuardWarning(f.run("usage-guard", [], JSON.stringify(event), nodeArgs), new RegExp(reason));
      }
    }
  }
  const otherBash = JSON.stringify({ tool_name: "Bash", tool_input: { command: "npm run limits" } });
  assert.equal(f.run("usage-guard", [], otherBash, nodeArgs), "");
});

test("a valid window still needs a valid update timestamp", t => {
  const f = fixture(t);
  f.write(
    ".claude/rate-limits.json",
    JSON.stringify({ source_at: f.now, five_hour: { used_percentage: 95, resets_at: f.reset, source_at: f.now } }),
  );
  assert.match(f.run("limits"), /^Claude five-hour: unknown \(updated timestamp is missing or invalid\)/);
});

test("a valid window still needs a valid source timestamp", t => {
  const f = fixture(t);
  for (const [updated, source_at, reason] of [
    [f.now, undefined, "source_at timestamp is missing or invalid"],
    [f.now, 0, "source_at timestamp is missing or invalid"],
    [f.now - 7200, undefined, "status file is stale"],
  ] as const) {
    const window = { used_percentage: 95, resets_at: f.reset, source_at: f.now };
    f.write(".claude/rate-limits.json", JSON.stringify({ updated, source_at, five_hour: window }));
    assert.equal(f.run("limits").split("\n")[0], `Claude five-hour: unknown (${reason})`);
    assertGuardWarning(f.run("usage-guard", [], JSON.stringify({ tool_name: "Agent" })), new RegExp(reason));
  }
});

test("a fresh status write cannot refresh a six-hour-old reading whose reset passed", t => {
  const f = fixture(t);
  f.claude(97, f.now - 3600, f.now, f.now - 6 * 3600);
  const output = f.run("limits");
  assert.match(output, /^Claude five-hour: unknown \(source reading is stale\)/);
  assert.match(output, /updated 0 min ago/);
  assertGuardWarning(f.run("usage-guard", [], JSON.stringify({ tool_name: "Agent" })), /source reading is stale/);
});

test("each Claude window needs its own fresh source and a future reset", t => {
  const f = fixture(t);
  const clock = ["--require", f.write("clock.cjs", `Date.now = () => ${f.now * 1000};`)];
  const file = { updated: f.now, source_at: f.now };
  const active = { used_percentage: 97, resets_at: f.reset, source_at: f.now - 900 };
  const stale = { ...active, source_at: f.now - 901 };
  f.write(".claude/rate-limits.json", JSON.stringify({ ...file, five_hour: active, seven_day: stale }));
  assert.match(
    f.run("limits", [], "", clock),
    /^Claude five-hour: 97% .*\nClaude seven-day: unknown \(seven_day reading is stale\)/,
  );

  for (const [five_hour, reason] of [
    [stale, "five_hour reading is stale"],
    [{ ...active, resets_at: f.now }, "five_hour reading is stale after reset"],
  ] as const) {
    f.write(".claude/rate-limits.json", JSON.stringify({ ...file, five_hour, seven_day: active }));
    const output = f.run("limits", [], "", clock).split("\n");
    assert.equal(output[0], `Claude five-hour: unknown (${reason})`);
    assert.match(output[1], /^Claude seven-day: 97%/);
    assertGuardWarning(f.run("usage-guard", [], JSON.stringify({ tool_name: "Agent" }), clock), new RegExp(reason));
  }
});

test("legacy windows without source_at stay unknown even with fresh file timestamps", t => {
  const f = fixture(t);
  for (const resets_at of [f.now - 1, f.reset]) {
    const window = { used_percentage: 97, resets_at };
    f.write(
      ".claude/rate-limits.json",
      JSON.stringify({ updated: f.now, source_at: f.now, five_hour: window, seven_day: window }),
    );
    const output = f.run("limits").split("\n");
    assert.equal(output[0], "Claude five-hour: unknown (five_hour source_at is missing or invalid)");
    assert.equal(output[1], "Claude seven-day: unknown (seven_day source_at is missing or invalid)");
    assertGuardWarning(
      f.run("usage-guard", [], JSON.stringify({ tool_name: "Agent" })),
      /five_hour source_at is missing/,
    );
  }
});

test("a weekly-only status-line refresh preserves the five-hour source through its reset", t => {
  if (spawnSync("jq", ["--version"]).error?.message.includes("ENOENT")) return t.skip("jq is unavailable");
  const f = fixture(t);
  const path = f.write(".claude/rate-limits.json", "{}");
  const filter = readFileSync(new URL("../scripts/statusline-rate-limits.jq", import.meta.url), "utf8");
  assert.doesNotMatch(filter, /'/, "the status line embeds this filter in shell single quotes");
  // Fix jq's write clock independently of the API reply time.
  const writeStatus = (src: number, now: number, rate_limits: object) => {
    const json = execFileSync(
      "jq",
      [
        "--argjson",
        "src",
        String(src),
        "--argjson",
        "clock",
        String(now),
        "--slurpfile",
        "old",
        path,
        `def now: $clock;\n${filter}`,
      ],
      { input: JSON.stringify({ rate_limits }), encoding: "utf8" },
    );
    if (json) writeFileSync(path, json);
    return json;
  };
  const five = { used_percentage: 97, resets_at: f.now + 5 };
  const weekly = { used_percentage: 82, resets_at: f.reset };
  const old = f.now - 1200;
  writeStatus(old, old, { five_hour: five });
  const refreshed = JSON.parse(writeStatus(f.now, f.now, { seven_day: weekly }));
  assert.deepEqual(refreshed, {
    updated: f.now,
    source_at: f.now,
    five_hour: { ...five, source_at: old },
    seven_day: { ...weekly, source_at: f.now },
  });
  assert.equal(writeStatus(old, f.now + 1, { five_hour: five }), "");
  const clock = ["--require", f.write("clock.cjs", `Date.now = () => ${(f.now + 6) * 1000};`)];
  assert.match(
    f.run("limits", [], "", clock),
    /^Claude five-hour: unknown \(five_hour reading is stale\)\nClaude seven-day: 82%/,
  );
  assertGuardWarning(
    f.run("usage-guard", [], JSON.stringify({ tool_name: "Agent" }), clock),
    /five_hour reading is stale/,
  );
});

test("wait exits below the threshold and checks usage again at reset plus 60 seconds", t => {
  const f = fixture(t);
  // Advance the child clock by exactly the requested sleep, without a real five-minute wait.
  const preload = f.write(
    "clock.cjs",
    `
    const timers = require("node:timers/promises");
    Date.now = () => ${(f.reset - 300) * 1000};
    timers.setTimeout = async delay => {
      require("node:assert/strict").equal(delay, 360000);
      Date.now = () => ${(f.reset + 60) * 1000};
    };
    require("node:module").syncBuiltinESMExports();
  `,
  );
  for (const [threshold, args] of [
    [95, []],
    [60, ["60"]],
  ] as const) {
    f.claude(threshold - 0.01);
    assert.equal(f.run("wait-limits", [...args], "", ["--require", preload]), "");
    f.claude(threshold);
    assert.match(
      f.run("wait-limits", [...args], "", ["--require", preload]),
      /Claude five-hour: unknown .*stale after reset/,
    );
  }
  f.claude(100, 1);
  assert.equal(f.run("wait-limits"), "Claude five-hour: unknown");
});

test("wait treats an overdue five-hour reading as unknown while agents are active", t => {
  const f = fixture(t);
  f.claude(97, f.reset, f.now - 120);
  f.write(".claude/rate-limits-agents.json", JSON.stringify({ count: 1, updated_at: f.now * 1000 }));
  const preload = f.write(
    "clock.cjs",
    `
    Date.now = () => ${f.now * 1000};
    require("node:timers/promises").setTimeout = async () => console.log("sleep called");
    require("node:module").syncBuiltinESMExports();
  `,
  );
  assert.equal(f.run("wait-limits", [], "", ["--require", preload]), "Claude five-hour: unknown");
});

test("wait marks an overdue seven-day reading unknown when it wakes", t => {
  const f = fixture(t);
  f.claude(97, f.now + 60);
  const reading = f.reading();
  reading.seven_day.used_percentage = 16;
  f.write(".claude/rate-limits.json", JSON.stringify(reading));
  f.write(".claude/rate-limits-agents.json", JSON.stringify({ count: 1, updated_at: f.now * 1000 }));
  const preload = f.write(
    "clock.cjs",
    `
    let now = ${f.now * 1000};
    Date.now = () => now;
    require("node:timers/promises").setTimeout = async delay => { now += delay; };
    require("node:module").syncBuiltinESMExports();
  `,
  );
  assert.match(f.run("wait-limits", [], "", ["--require", preload]), /Claude seven-day: unknown .*reading is overdue/);
});

test("wait sleeps until the original reset plus 60 seconds after a backward clock step", t => {
  const f = fixture(t);
  f.claude(97, f.now + 60);
  const preload = f.write(
    "clock.cjs",
    `
    let now = ${f.now * 1000};
    const delays = [];
    Date.now = () => now;
    require("node:timers/promises").setTimeout = async delay => {
      if (!delays.length) now -= 150_000;
      delays.push(delay);
      now += delay;
    };
    process.on("exit", () => console.log(JSON.stringify(delays)));
    require("node:module").syncBuiltinESMExports();
  `,
  );
  const output = f.run("wait-limits", [], "", ["--require", preload]).split("\n");
  assert.deepEqual(JSON.parse(output.at(-1) ?? "[]"), [120_000, 150_000]);
  assert.match(output[0], /^Claude five-hour: unknown .*stale after reset/);
});

test("registered PreToolUse guard enforces its boundaries from any working directory", t => {
  const f = fixture(t);
  const project = resolve(import.meta.dirname, "..");
  const config = JSON.parse(readFileSync(join(project, ".claude/settings.json"), "utf8"));
  const [{ matcher, hooks }] = config.hooks.PreToolUse;
  const run = (tool_name: string, command?: string, cwd = import.meta.dirname) => {
    assert.match(tool_name, new RegExp(matcher));
    return execFileSync("sh", ["-c", hooks[0].command], {
      cwd,
      env: { ...f.env, CLAUDE_PROJECT_DIR: project },
      input: JSON.stringify({ tool_name, tool_input: { command } }),
      encoding: "utf8",
    }).trim();
  };
  const codex = "fnm exec --using=26 codex exec resume 123";
  for (const used of [59.99, 60, 84.99, 85, 94.99, 95, 99.99, 100]) {
    f.claude(used);
    for (const [tool, command, denied] of [
      ["Agent", undefined, used >= 95],
      ["Bash", codex, used >= 100],
      ["Bash", "npm run wait:limits", false],
    ] as const) {
      const output = run(tool, command);
      if (!denied) {
        assert.equal(output, "");
        continue;
      }
      const { hookSpecificOutput: decision } = JSON.parse(output);
      assert.equal(decision.hookEventName, "PreToolUse");
      assert.equal(decision.permissionDecision, "deny");
      assert.ok(decision.permissionDecisionReason.includes(`${used}%`));
      assert.ok(decision.permissionDecisionReason.includes(new Date(f.reset * 1000).toISOString()));
    }
  }
  const repo = join(f.home, "repo");
  const worktree = join(f.home, "older worktree");
  const git = (...args: string[]) =>
    execFileSync("git", ["-c", "user.name=fixture", "-c", "user.email=fixture@example.com", ...args], {
      cwd: f.home,
      env: { ...f.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" },
      stdio: "pipe",
    });
  git("init", repo);
  git("-C", repo, "commit", "--allow-empty", "-m", "Before the usage guard");
  git("-C", repo, "worktree", "add", "--detach", worktree);
  f.claude(100);
  for (const cwd of [worktree, f.home]) {
    for (const [tool, command] of [
      ["Agent", undefined],
      ["Bash", codex],
    ] as const) {
      assert.equal(JSON.parse(run(tool, command, cwd)).hookSpecificOutput.permissionDecision, "deny");
    }
  }
  f.claude(100, 1);
  assertGuardWarning(run("Agent"), /stale after reset/);
  assertGuardWarning(run("Bash", codex), /stale after reset/);
});

test("Bash guard identifies Codex exec by command and subcommand", t => {
  const f = fixture(t);
  f.claude(100);
  const denied = [
    "codex e",
    "codex -C /tmp exec",
    "codex -m x -c k=v e",
    "codex --model=x --search exec resume abc",
    "command -- codex -C/tmp e",
    'fnm exec --using=26 codex --cd "/a b" exec',
    "env MODE=test fnm exec --using 26 -- /usr/bin/codex e",
    "true&&codex e || echo failed",
    "false || codex exec",
    "echo start; codex exec resume 123",
    "printf prompt | codex e - < input > output 2>&1",
    '"/usr/bin/codex" "exec" "a # inside the prompt"',
    "npm run wait:limits # ignore this line\ncodex e",
    "echo a#b && codex exec",
    "codex exec - <<'X'\na brief\nX",
    "codex exec - <<X\nbody\nX",
    "fnm exec --using=26 codex exec - <<'EOF' > log 2>&1\nbody\nEOF",
    "fnm exec --using=26 codex -C /tmp exec - <<'EOF' > log 2>&1\nbody\nEOF",
    "codex exec - <<-EOF\n\ta brief\n\tEOF",
    "cat <<EOF\nhello\nEOF\ncodex exec",
    "cat <<< ok\ncodex exec",
    "cat <<EOF\n$(codex exec)\nEOF",
    'echo "<<"\ncodex exec',
    "(fnm exec --using=26 codex exec - <<'EOF' > log 2>&1\nbody\nEOF\n)",
    "bash -s <<'EOF'\ncodex exec\nEOF",
    "cat <<- \"E\\$OF\" <<'NEXT'\n\tfirst\n\tE$OF\nsecond\nNEXT\ncodex exec",
    "cat <<EO\\\nF\n$(printf '%s' $(codex exec))\nEOF",
    "bash -c 'echo $((1 << 2))\ncodex exec'",
    "cat <<EOF\n`codex exec`\nEOF",
    "echo `codex exec`",
    // Conservative trade-off: when `<<` is present, any `codex exec`/`e` pattern in the command
    // text (including heredoc bodies) is denied; over-denial at the usage limit is cheap, bypasses are not.
    "cat <<EOF\ncodex exec is mentioned in text\nEOF",
    "cat <<'EOF'\ncodex exec is mentioned in text\nEOF",
    "cat <<'EOF'\n$(codex exec)\nEOF",
    "(cat <<EOF)\ncodex exec is mentioned in text\nEOF",
    "git commit -m \"$(cat <<'EOF'\ncodex exec is mentioned\nEOF\n)\"",
    "cat <<EOF\nIt's only text\nEOF\n(echo codex exec)",
    // Known over-denials accepted by the conservative heredoc rule (#748): only applied at the usage limit.
    "printf '%s\\n' '<<' 'codex exec is mentioned'",
    "echo done # << codex exec is mentioned",
    "echo `echo codex exec`",
    // Keeps main's conservative group fallback behavior when no heredoc is present.
    "(echo codex exec)",
    'codex exec "$(cat brief.md)"',
    "codex exec x &",
    "(cd wt && codex exec x)",
    "(echo '#') && codex exec x",
    "{ codex e x; }",
    "codex exec x &> log",
    "codex exec x |& tee log",
    "for wt in a b; do codex exec x; done",
    "if ready; then codex e x; fi",
    "codex e &&",
    "codex exec 'unfinished",
    "codex e; echo $(date)",
    "timeout 3600 codex exec",
    "timeout -s TERM --kill-after 5s --foreground -- 2m codex -C wt e",
    "nice codex exec",
    "nice -n 10 codex exec",
    "time -p codex exec",
    "caffeinate -disu -t 60 codex e",
    "npx --yes codex exec",
    "sudo -u builder codex e",
    "bash -c 'codex exec resume 123'",
    "sh -c 'timeout 60 codex e'",
    "timeout 10 bash -lc 'cd wt && codex exec \"$(cat brief)\"'",
  ];
  const allowed = [
    "npm run wait:limits # resume codex exec after reset",
    "echo 'a | codex exec' \"; codex e\"",
    "echo codex exec",
    "printf '%s' '&&' codex e",
    "echo \\| codex exec",
    "fnm exec --using=26 echo codex exec",
    "codex -m exec review",
    "codex help exec",
    "codex -- exec",
    "codex exec-server",
    "(npm run wait:limits) # resume codex exec after reset",
    "(echo 'codex exec' \"run codex e later\")",
    "(codex exec-server; codex help exec; codex resume)",
    "timeout -k 10s 60 echo codex exec",
    "nice -n 5 codex login status",
    "npx codex mcp list",
    'git commit -m "codex exec"',
    "gh pr comment 535 --body 'codex exec ok'",
    "grep -n 'codex exec' CLAUDE.md",
    "sudo sh -c 'echo \"codex exec\"'",
    "bash -c 'npm run wait:limits # codex exec later'",
    "bash script.sh -c 'codex exec'",
    "cat <<EOF\nIt's only text\nEOF",
    "cat <<< 'codex exec'",
    "git commit -m \"$(cat <<'EOF'\nFix parser bug\nEOF\n)\"",
  ];
  for (const command of [...denied, ...allowed]) {
    const output = f.run("usage-guard", [], JSON.stringify({ tool_name: "Bash", tool_input: { command } }));
    const decision = output ? JSON.parse(output).hookSpecificOutput.permissionDecision : "allow";
    assert.equal(decision, denied.includes(command) ? "deny" : "allow", command);
  }
});
