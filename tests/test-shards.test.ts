import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { assertShardCoverage, discoverTests, planShards } from "../scripts/test-shards.ts";

test("the longest files run in separate, deterministic shards and new files are assigned", () => {
  const longest = ["tests/invariants.test.ts", "tests/golden-features.test.ts", "tests/quebec-pension-search.test.ts"];
  const files = [...longest, "tests/nested/new.test.ts", "tests/other.test.ts"];
  const plan = planShards(files);
  assert.deepEqual(plan, planShards(files.toReversed()));
  assert.deepEqual(
    plan.map(shard => shard.files[0]),
    longest,
  );
  assert.deepEqual(plan.flatMap(shard => shard.files).sort(), files.toSorted());
});

test("test discovery matches the whole suite's recursive TypeScript test glob", t => {
  const root = mkdtempSync(join(tmpdir(), "tax-test-shards-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const matching = ["tests/root.test.ts", "tests/nested/new file.test.ts"];
  for (const file of [...matching, "tests/helper.ts", "tests/smoke.test.mjs", "tests/node_modules/ignored.test.ts"]) {
    const path = join(root, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, "");
  }
  assert.deepEqual(discoverTests(root).sort(), matching.toSorted());
});

test("the coverage guard detects an omitted file", () => {
  assert.throws(() => assertShardCoverage(["a", "b", "c"], [["a"], ["b"]]), /Unassigned Node test files:\nc/);
});

test("the coverage guard detects a duplicate that masks an omitted file", () => {
  assert.throws(() => assertShardCoverage(["a", "b"], [["a"], ["a"]]), /Unexpected or duplicate Node test file: a/);
});

test("the coverage guard rejects files outside the test suite and empty shards", () => {
  assert.throws(() => assertShardCoverage(["a"], [["a", "b"]]), /Unexpected or duplicate Node test file: b/);
  assert.throws(() => assertShardCoverage(["a"], [["a"], []]), /Empty Node test shard/);
});
