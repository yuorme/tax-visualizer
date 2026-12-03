import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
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
