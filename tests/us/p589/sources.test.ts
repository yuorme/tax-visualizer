import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { type TestContext } from "node:test";
import { stringify } from "yaml";
import { loadYear } from "../../../src/us/data/load.ts";

const fixtureRoot = path.join(import.meta.dirname, "../p3/inputs");

function copyFixture(t: TestContext) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "us-p589-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.cpSync(fixtureRoot, root, { recursive: true });
  return root;
}

test("the 2026 single-file fixture loads identically with no sources directory or an empty one", t => {
  const root = copyFixture(t);
  const before = loadYear(2026, root);
  // Pin the pre-split result for frozen inputs so new production sources can be added independently.
  assert.equal(
    createHash("sha256").update(JSON.stringify(before)).digest("hex"),
    "d8154e1966c871e6aa4a1742de2e82b3fbc7ec7f802ed041dd1d305111ed084d",
  );
  fs.mkdirSync(path.join(root, "2026/sources"));
  assert.deepEqual(loadYear(2026, root), before);
});

test("two regional files merge in filename order and their ids resolve in evidence", t => {
  const root = copyFixture(t);
  const before = loadYear(2026, root);
  const source = before.sources.fixture;
  const yearDir = path.join(root, "2026");
  const regionalDir = path.join(yearDir, "sources");
  fs.mkdirSync(regionalDir);
  fs.writeFileSync(path.join(yearDir, "sources.yaml"), stringify({ national: source }));
  fs.writeFileSync(path.join(regionalDir, "northeast.yaml"), stringify({ northeast: source }));
  // The original fixture cites this id, now defined in a regional file.
  fs.writeFileSync(path.join(regionalDir, "midwest.yaml"), stringify({ fixture: source }));
  fs.writeFileSync(path.join(regionalDir, "README.md"), "Source file notes");

  const merged = loadYear(2026, root);
  assert.deepEqual(merged, { ...before, sources: { national: source, fixture: source, northeast: source } });
  assert.deepEqual(Object.keys(merged.sources), ["national", "fixture", "northeast"]);
});

test("duplicate ids name both files, including when both are regional", t => {
  const root = copyFixture(t);
  const yearDir = path.join(root, "2026");
  const regionalDir = path.join(yearDir, "sources");
  const source = loadYear(2026, root).sources.fixture;
  fs.mkdirSync(regionalDir);
  fs.writeFileSync(path.join(regionalDir, "northeast.yaml"), stringify({ fixture: source }));
  assert.throws(() => loadYear(2026, root), {
    message: /duplicate source id "fixture".*sources\.yaml.*northeast\.yaml/,
  });

  fs.writeFileSync(path.join(yearDir, "sources.yaml"), stringify({ national: source }));
  fs.writeFileSync(path.join(regionalDir, "midwest.yaml"), stringify({ fixture: source }));
  assert.throws(() => loadYear(2026, root), {
    message: /duplicate source id "fixture".*midwest\.yaml.*northeast\.yaml/,
  });
});
