import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import {
  assertCountryLinkInventory,
  assertE2eShardCoverage,
  countryLinkSpecs,
  discoverCountryLinkFiles,
  e2eFeatureShardNames,
  measureE2eTimings,
  planE2eShards,
  readE2eTimings,
} from "../scripts/e2e-shards.ts";

test("every US e2e spec on disk is registered and assigned to exactly one shard", () => {
  assertCountryLinkInventory();
  const plan = planE2eShards();
  assert.deepEqual(
    plan.map(shard => shard.name),
    [...e2eFeatureShardNames],
  );
  const assigned = plan.flatMap(shard => shard.specs);
  assert.deepEqual(assigned.toSorted(), discoverCountryLinkFiles());
  assert.equal(assigned.length, countryLinkSpecs.length);
  assert.deepEqual(assigned.toSorted(), [...countryLinkSpecs].toSorted());
  // Deterministic regardless of input order.
  assert.deepEqual(plan, planE2eShards([...countryLinkSpecs].toReversed()));
});

test("e2e shards balance measured spec durations using longest-first assignment", () => {
  const timings = new Map([
    ["tests/us/a.mjs", 260],
    ["tests/us/b.mjs", 110],
    ["tests/us/c.mjs", 75],
    ["tests/us/d.mjs", 65],
    ["tests/us/e.mjs", 30],
    ["tests/us/f.mjs", 25],
    ["tests/us/g.mjs", 2],
  ]);
  const plan = planE2eShards([...timings.keys()], timings);
  assert.deepEqual(plan[0].specs, ["tests/us/a.mjs"]);
  assert.equal(plan[0].estimatedSeconds, 260);
  // Remaining 6 specs balance across shards 2 and 3 (~142s and ~165s).
  assert.ok(plan[1].estimatedSeconds < 200);
  assert.ok(plan[2].estimatedSeconds < 200);
  assert.deepEqual(plan.flatMap(shard => shard.specs).toSorted(), [...timings.keys()].toSorted());
});

test("assertE2eShardCoverage rejects missing, duplicated, unexpected, and empty shards", () => {
  const specs = ["a.mjs", "b.mjs", "c.mjs"];
  assert.doesNotThrow(() => assertE2eShardCoverage(specs, [["a.mjs"], ["b.mjs"], ["c.mjs"]]));
  assert.throws(() => assertE2eShardCoverage(specs, [["a.mjs"], ["b.mjs"], []]), /Empty e2e feature shard/);
  assert.throws(() => assertE2eShardCoverage(specs, [["a.mjs"], ["b.mjs"]]), /Unassigned e2e specs:\nc\.mjs/);
  assert.throws(
    () => assertE2eShardCoverage(specs, [["a.mjs", "b.mjs"], ["b.mjs"], ["c.mjs"]]),
    /Unexpected or duplicate e2e spec: b\.mjs/,
  );
  assert.throws(
    () => assertE2eShardCoverage(specs, [["a.mjs"], ["b.mjs"], ["c.mjs", "extra.mjs"]]),
    /Unexpected or duplicate e2e spec: extra\.mjs/,
  );
  assert.throws(() => assertE2eShardCoverage(["a.mjs", "a.mjs"], [["a.mjs"]]), /Duplicate country-link spec: a\.mjs/);
});

test("assertCountryLinkInventory rejects unregistered or missing spec files", t => {
  const root = mkdtempSync(join(tmpdir(), "tax-e2e-shards-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const file of countryLinkSpecs) {
    const full = join(root, file);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, "// stub\n");
  }
  assert.doesNotThrow(() => assertCountryLinkInventory(root));

  const extra = "tests/e2e/us/new/unregistered.mjs";
  mkdirSync(dirname(join(root, extra)), { recursive: true });
  writeFileSync(join(root, extra), "// stub\n");
  assert.throws(
    () => assertCountryLinkInventory(root),
    /Unregistered US e2e spec files:\ntests\/e2e\/us\/new\/unregistered\.mjs/,
  );

  assert.throws(
    () => assertCountryLinkInventory(root, [...countryLinkSpecs, "tests/us/missing.mjs"]),
    /Missing country-link spec on disk: tests\/us\/missing\.mjs/,
  );
});

test("an untimed spec gets the mean measured duration", () => {
  const timings = new Map([
    ["a.mjs", 2],
    ["b.mjs", 8],
  ]);
  const plan = planE2eShards(["a.mjs", "b.mjs", "new.mjs"], timings);
  const shard = plan.find(shard => shard.specs.includes("new.mjs"));
  assert.ok(shard);
  assert.deepEqual(shard.specs, ["new.mjs"]);
  assert.equal(shard.estimatedSeconds, 5);
});

test("readE2eTimings validates positive numeric entries for measured specs", t => {
  const timings = readE2eTimings();
  for (const [spec, seconds] of timings) {
    assert.ok(Number.isFinite(seconds) && seconds > 0, `invalid timing for ${spec}`);
    assert.ok(
      countryLinkSpecs.some(path => path === spec),
      `unknown spec: ${spec}`,
    );
  }
  const root = mkdtempSync(join(tmpdir(), "tax-e2e-timings-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const path = join(root, "timings.json");
  for (const contents of ["[]", "null", "42", '"str"']) {
    writeFileSync(path, contents);
    assert.throws(() => readE2eTimings(path), /expected an object of spec paths to seconds/);
  }
  for (const value of [0, -5, "10", null]) {
    writeFileSync(path, JSON.stringify({ "tests/us/a.mjs": value }));
    assert.throws(() => readE2eTimings(path), /Invalid e2e timing for tests\/us\/a\.mjs/);
  }
});

test("measureE2eTimings writes atomically on success and preserves previous timings on failure", t => {
  const root = mkdtempSync(join(tmpdir(), "tax-e2e-measure-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const output = join(root, "timings.json");
  const previous = '{\n  "tests/us/old.mjs": 10\n}\n';
  writeFileSync(output, previous);

  assert.throws(
    () =>
      measureE2eTimings(["tests/us/a.mjs", "tests/us/fail.mjs"], {
        cwd: root,
        output,
        log: () => {},
        now: () => 0,
        runSpec: spec => ({ status: spec.includes("fail") ? 1 : 0, error: undefined }),
      }),
    /Timings not written\. Failing e2e specs:\ntests\/us\/fail\.mjs/,
  );
  assert.equal(readFileSync(output, "utf8"), previous);
  assert.deepEqual(readdirSync(root), ["timings.json"]);

  let clock = 0;
  measureE2eTimings(["tests/us/b.mjs", "tests/us/a.mjs"], {
    cwd: root,
    output,
    log: () => {},
    now: () => (clock += 1000),
    runSpec: () => ({ status: 0, error: undefined }),
  });
  assert.deepEqual(JSON.parse(readFileSync(output, "utf8")), {
    "tests/us/a.mjs": 1,
    "tests/us/b.mjs": 1,
  });
  assert.deepEqual(readdirSync(root), ["timings.json"]);
});
