import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { parse } from "yaml";
import { data } from "../../../scripts/us/test-fixtures/south-central-credits.ts";

const directory = path.join(import.meta.dirname, "inputs");
const manifest = JSON.parse(fs.readFileSync(path.join(directory, "imports.json"), "utf8"));
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

test("production loader validates all selected credit collections and source references", () => {
  assert.equal(data.year, 2026);
  assert.equal(data.jurisdictions.length, 6);
  assert.match(manifest.commit, /^[a-f0-9]{40}$/);
  assert.equal(manifest.sourceRegistry, "tests/us/p4-sc/sources.yaml");
  assert.equal(hash(data.federal), manifest.federal.sha256);
});

for (const projection of manifest.projections) {
  test(`collector projection retains its original credit subtrees: ${projection.sourcePath}`, () => {
    const column = parse(fs.readFileSync(path.join(directory, projection.target), "utf8"));
    const selection = { income: column.incomeTax.credits, housing: column.housingCredits };
    for (const supplement of manifest.supplements) {
      for (const program of selection.income.programs ?? []) {
        if (program.program !== supplement.program) continue;
        assert.equal(program.params[supplement.key].value, supplement.value);
        assert.equal(program.params[supplement.key].unit, supplement.unit);
        assert.deepEqual(program.params[supplement.key].evidence.sources, supplement.sources);
        delete program.params[supplement.key];
      }
    }
    assert.equal(hash(selection), projection.selectionSha256);
    assert.match(projection.sourceSha256, /^[a-f0-9]{64}$/);
  });
}
