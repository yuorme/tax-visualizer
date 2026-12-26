import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { type TestContext, test } from "node:test";
import { assertShardCoverage, discoverTests, planShards, readTimings, shardNames } from "../scripts/test-shards.ts";

test("each scope assigns every discovered Node test file exactly once", () => {
  for (const scope of ["shared", "ca", "us"]) {
    const files = discoverTests(process.cwd(), scope);
    const assigned = planShards(files).flatMap(shard => shard.files);
    assert.deepEqual(assigned.sort(), files.toSorted(), scope);
    assert.equal(new Set(assigned).size, assigned.length, scope);
  }
});

test("the longest measured files run in separate, deterministic shards and new files are assigned", () => {
  const longest = [...readTimings()]
    .sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1))
    .slice(0, shardNames.length)
    .map(([file]) => file);
  const files = [...longest, "tests/nested/new.test.ts", "tests/other.test.ts"];
  const plan = planShards(files);
  assert.deepEqual(plan, planShards(files.toReversed()));
  assert.deepEqual(
    plan.map(shard => shard.files[0]),
    longest,
  );
  assert.deepEqual(plan.flatMap(shard => shard.files).sort(), files.toSorted());
});

test("shards balance measured time rather than file counts", () => {
  // Weights 2n down to 1 pair up so that every shard measures 2n + 1 seconds.
  const n = shardNames.length;
  const timings = new Map(Array.from({ length: 2 * n }, (_, index) => [`tests/f${index}.test.ts`, index + 1]));
  const plan = planShards([...timings.keys()], timings);
  assert.deepEqual(
    plan.map(shard => shard.name),
    shardNames,
  );
  for (const shard of plan) {
    assert.equal(shard.files.length, 2, shard.name);
    assert.equal(shard.estimatedSeconds, 2 * n + 1, shard.name);
  }
});

test("the timings file holds only positive durations", t => {
  const root = mkdtempSync(join(tmpdir(), "tax-test-shards-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const path = join(root, "timings.json");
  for (const seconds of [0, -1, "5", null]) {
    writeFileSync(path, JSON.stringify({ "tests/a.test.ts": seconds }));
    assert.throws(() => readTimings(path), /Invalid test timing for tests\/a\.test\.ts/);
  }
  assert.ok(readTimings().size > 0);
});

test("the timings file must be an object of file paths to seconds", t => {
  const root = mkdtempSync(join(tmpdir(), "tax-test-shards-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const path = join(root, "timings.json");
  for (const contents of ["[]", "[1, 2]", "5", "true", "null", '"tests/a.test.ts"']) {
    writeFileSync(path, contents);
    assert.throws(() => readTimings(path), /expected an object of file paths to seconds/, contents);
  }
});

// A test process can't start nested Node test runs, so each refresh runs in its own process.
const refreshDriver = `import { writeFileSync } from "node:fs";
import { Readable } from "node:stream";
const [script, files, mode] = process.argv.slice(2);
const { measureTimings } = await import(script);
const write = (path, data) => {
  writeFileSync(path, data.slice(0, 5));
  throw Object.assign(new Error("File too large"), { code: "EFBIG" });
};
const options = { output: "timings.json", concurrency: 2, log: () => {} };
if (mode === "fail-write") options.write = write;
if (mode === "frozen-clock") options.now = () => 0;
// Runs that end with only some of the summaries a complete, passing file run reports.
const partialRuns = {
  "no-summary": [],
  "file-summary-only": [{ file: "tests/pass.test.ts", success: true }],
  "overall-summary-only": [{ success: true }],
  "file-passed-overall-failed": [{ file: "tests/pass.test.ts", success: true }, { success: false }],
  "file-failed-overall-passed": [{ file: "tests/pass.test.ts", success: false }, { success: true }],
};
if (mode in partialRuns) {
  options.runFile = () => {
    const stream = new Readable({ read() {} });
    setImmediate(() => {
      for (const summary of partialRuns[mode]) stream.emit("test:summary", summary);
      stream.push(null);
    });
    return stream;
  };
}
await measureTimings(files ? files.split(",") : [], options);
`;

function timingsFixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "tax-test-timings-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, "tests"));
  writeFileSync(join(root, "tests/pass.test.ts"), 'import { test } from "node:test";\ntest("passes", () => {});\n');
  writeFileSync(
    join(root, "tests/fail.test.ts"),
    'import { test } from "node:test";\ntest("fails", () => {\n  throw new Error("expected");\n});\n',
  );
  writeFileSync(join(root, "tests/refresh.mjs"), refreshDriver);
  const output = join(root, "timings.json");
  const previous = '{\n  "tests/old.test.ts": 7\n}\n';
  writeFileSync(output, previous);
  const refresh = (files: string[], mode = "") => {
    const { NODE_TEST_CONTEXT: _, ...env } = process.env;
    const script = new URL("../scripts/test-shards.ts", import.meta.url).href;
    const args = ["tests/refresh.mjs", script, files.join(","), mode];
    return spawnSync(process.execPath, args, { cwd: root, env, encoding: "utf8" });
  };
  const unchanged = () => {
    assert.equal(readFileSync(output, "utf8"), previous);
    assert.deepEqual(readdirSync(root).sort(), ["tests", "timings.json"]);
  };
  return { root, output, refresh, unchanged };
}

test("a timings refresh with a failing test file exits nonzero and keeps the previous file", t => {
  const { refresh, unchanged } = timingsFixture(t);
  const result = refresh(["tests/pass.test.ts", "tests/fail.test.ts"]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Timings not written\. Failing test files:\ntests\/fail\.test\.ts\n/);
  unchanged();
});

test("a timings refresh whose write fails exits nonzero and keeps the previous file", t => {
  const { refresh, unchanged } = timingsFixture(t);
  const result = refresh(["tests/pass.test.ts"], "fail-write");
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /File too large/);
  unchanged();
});

test("a passing timings refresh replaces the file, storing at least a tenth of a second per file", t => {
  const { root, output, refresh } = timingsFixture(t);
  // The frozen clock measures zero seconds, which readTimings would reject.
  const result = refresh(["tests/pass.test.ts"], "frozen-clock");
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(readFileSync(output, "utf8")), { "tests/pass.test.ts": 0.1 });
  assert.deepEqual(readdirSync(root).sort(), ["tests", "timings.json"]);
});

test("a timings refresh with no test files exits nonzero and keeps the previous file", t => {
  const { refresh, unchanged } = timingsFixture(t);
  const result = refresh([]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Timings not written\. No test files were found\./);
  unchanged();
});

test("a timings refresh needs both the file's and the overall summary, each successful", t => {
  const failing = /Timings not written\. Failing test files:\ntests\/pass\.test\.ts\n/;
  const unreported =
    /Timings not written\. tests\/pass\.test\.ts reported no test results; files must use node:test and run to the end\n/;
  for (const [mode, message] of [
    ["no-summary", failing],
    ["file-summary-only", failing],
    ["overall-summary-only", unreported],
    ["file-passed-overall-failed", failing],
    ["file-failed-overall-passed", failing],
  ] as const) {
    const { refresh, unchanged } = timingsFixture(t);
    const result = refresh(["tests/pass.test.ts"], mode);
    assert.notEqual(result.status, 0, mode);
    assert.match(result.stderr, message, mode);
    unchanged();
  }
});

// A scratch repository holding a copy of the script, its installed packages and the given test files.
function scratchRepository(t: TestContext, tests: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), "tax-test-timings-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const repo = join(import.meta.dirname, "..");
  for (const dir of ["scripts", "tests/nested"]) mkdirSync(join(root, dir), { recursive: true });
  copyFileSync(join(repo, "scripts/test-shards.ts"), join(root, "scripts/test-shards.ts"));
  symlinkSync(join(repo, "node_modules"), join(root, "node_modules"), "dir");
  for (const [file, source] of Object.entries(tests)) writeFileSync(join(root, file), source);
  const output = join(root, "scripts/test-shard-timings.json");
  const previous = '{\n  "tests/old.test.ts": 7\n}\n';
  writeFileSync(output, previous);
  const timings = (cwd = root) => {
    const { NODE_TEST_CONTEXT: _, ...env } = process.env;
    const script = join(root, "scripts/test-shards.ts");
    return spawnSync(process.execPath, [script, "timings"], { cwd, env, encoding: "utf8" });
  };
  return { root, output, previous, timings };
}

test("the timings command measures the repository's tests when run from a subdirectory", t => {
  const { root, output, timings } = scratchRepository(t, {
    "tests/pass.test.ts": 'import { test } from "node:test";\ntest("passes", () => {});\n',
  });
  const result = timings(join(root, "tests/nested"));
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual([...readTimings(output).keys()], ["tests/pass.test.ts"]);
});

test("the timings command treats a test file that exits early with code 0 as failing", t => {
  // The exit skips the failing test, and the runner still reports an overall success for the file.
  const { output, previous, timings } = scratchRepository(t, {
    "tests/pass.test.ts": 'import { test } from "node:test";\ntest("passes", () => {});\n',
    "tests/exit.test.ts": [
      'import { test } from "node:test";',
      'test("exits", () => {\n  process.exit(0);\n});',
      'test("fails", () => {\n  throw new Error("skipped by the exit");\n});',
      "",
    ].join("\n"),
  });
  const result = timings();
  assert.notEqual(result.status, 0);
  assert.match(
    result.stderr,
    /Timings not written\. tests\/exit\.test\.ts reported no test results; files must use node:test and run to the end\n/,
  );
  assert.equal(readFileSync(output, "utf8"), previous);
});

test("unmeasured files weigh the mean measured file", () => {
  const timings = new Map([
    ["tests/a.test.ts", 90],
    ["tests/b.test.ts", 20],
    ["tests/c.test.ts", 10],
  ]);
  const plan = planShards(["tests/new.test.ts"], timings);
  assert.deepEqual(plan.map(shard => shard.estimatedSeconds).filter(Boolean), [40]);
});

test("test discovery matches the whole suite's recursive TypeScript test glob", t => {
  const root = mkdtempSync(join(tmpdir(), "tax-test-shards-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const canada = ["tests/root.test.ts", "tests/nested/new file.test.ts"];
  const us = ["tests/us/nested/new.test.ts"];
  const both = ["tests/local.test.ts", "tests/us/nested/adapter.test.ts"];
  const matching = [...canada, ...us, ...both];
  for (const file of [...matching, "tests/helper.ts", "tests/smoke.test.mjs", "tests/node_modules/ignored.test.ts"]) {
    const path = join(root, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, "");
  }
  writeFileSync(join(root, both[0]), 'await import("./us/helper.ts");');
  writeFileSync(join(root, "tests/us/helper.ts"), "export const value = 1;");
  writeFileSync(join(root, both[1]), 'import "./bridge.ts";');
  writeFileSync(join(root, "tests/us/nested/bridge.ts"), 'export * from "../../helper.ts";');
  assert.deepEqual(discoverTests(root).sort(), matching.toSorted());
  for (const [scope, expected] of [
    ["ca", canada],
    ["us", us],
  ] as const) {
    const plan = planShards(discoverTests(root, scope));
    assert.deepEqual(plan.flatMap(shard => shard.files).sort(), [...expected, ...both].sort());
  }
});

test("an untimed file still runs and the shard reports its missing weight and duration", t => {
  const { root } = scratchRepository(t, {
    "tests/new.test.ts": [
      'import { test } from "node:test";',
      "Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200);",
      'test("new", () => {});',
    ].join("\n"),
  });
  const { NODE_TEST_CONTEXT: _, ...env } = process.env;
  const script = join(root, "scripts/test-shards.ts");
  const result = spawnSync(process.execPath, [script, shardNames[0]], { cwd: root, env, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stderr, /::warning file=tests\/new\.test\.ts::Missing timing/);
  const timing = result.stdout.match(/(\d+\.\d)s tests\/new\.test\.ts/);
  assert.ok(timing && Number(timing[1]) >= 0.2, result.stdout);
});

test("empty selections and unfilled shards skip without invoking Node test discovery", t => {
  const root = mkdtempSync(join(tmpdir(), "tax-test-shards-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, "tests/us"), { recursive: true });
  writeFileSync(join(root, "tests/us/fail.test.ts"), 'throw new Error("must not run");');
  const script = join(import.meta.dirname, "../scripts/test-shards.ts");
  for (const [name, scope] of [
    ["all", "ca"],
    ["node-tests-2", "us"],
  ]) {
    const out = execFileSync(process.execPath, [script, name, scope], { cwd: root, encoding: "utf8" });
    assert.match(out, /0 test files/);
  }
});

test("computed URL imports keep the P2 adapter and its callers in both countries' shards", t => {
  const root = mkdtempSync(join(tmpdir(), "tax-test-shards-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const adapter = "tests/us/p2/adapter.test.ts";
  const caller = "tests/us/p2/caller.test.ts";
  const reverse = "tests/reverse.test.ts";
  mkdirSync(join(root, "tests/us/p2"), { recursive: true });
  writeFileSync(join(root, adapter), 'await import(new URL("../../../src/canada/results.ts", import.meta.url).href);');
  writeFileSync(join(root, caller), 'import "./adapter.test.ts";');
  writeFileSync(join(root, reverse), 'await import(new URL("./us/p2/helper.ts", import.meta.url).href);');
  writeFileSync(join(root, "tests/us/p2/us-only.test.ts"), "");
  writeFileSync(join(root, "tests/ca-only.test.ts"), "");
  for (const [scope, countryOnly] of [
    ["us", "tests/us/p2/us-only.test.ts"],
    ["ca", "tests/ca-only.test.ts"],
  ]) {
    const shards = planShards(discoverTests(root, scope));
    assert.deepEqual(shards.flatMap(shard => shard.files).sort(), [adapter, caller, reverse, countryOnly].sort());
  }
});

test("the coverage guard detects an omitted file", () => {
  assert.throws(() => assertShardCoverage(["a", "b", "c"], [["a"], ["b"]]), /Unassigned Node test files:\nc/);
});

test("the coverage guard detects a duplicate that masks an omitted file", () => {
  assert.throws(() => assertShardCoverage(["a", "b"], [["a"], ["a"]]), /Unexpected or duplicate Node test file: a/);
});

test("the coverage guard rejects files outside the test suite and empty shards", () => {
  assert.throws(() => assertShardCoverage(["a"], [["a", "b"]]), /Unexpected or duplicate Node test file: b/);
  assert.throws(() => assertShardCoverage(["a", "b"], [["a", "b"], []]), /Empty Node test shard/);
});

test("committed timings are sorted and keep each scope balanced across all shards", () => {
  const timings = readTimings();
  const keys = [...timings.keys()];
  assert.deepEqual(keys, keys.toSorted(), "scripts/test-shard-timings.json keys should be sorted");
  const unmeasured = [...timings.values()].reduce((sum, s) => sum + s, 0) / timings.size;
  for (const scope of ["shared", "us", "ca"]) {
    const files = discoverTests(process.cwd(), scope);
    const plan = planShards(files, timings);
    assert.equal(plan.length, shardNames.length, scope);
    const estimates = plan.map(shard => shard.estimatedSeconds);
    const spread = Math.max(...estimates) - Math.min(...estimates);
    // LPT greedy scheduling keeps the spread within the mean unmeasured weight (and < 1s when all files are timed).
    assert.ok(spread <= unmeasured, `${scope} shard spread ${spread.toFixed(1)}s exceeded ${unmeasured.toFixed(1)}s`);
  }
});
