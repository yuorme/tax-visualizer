import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { parse } from "yaml";
import { deriveDriving } from "../../../scripts/us/derive/driving.ts";
import { deriveHousing } from "../../../scripts/us/derive/housing.ts";
import { deriveIrsSpending } from "../../../scripts/us/derive/irs-spending.ts";
import { deriveLocalIncome } from "../../../scripts/us/derive/local-income.ts";
import { readPinned } from "../../../scripts/us/derive/shared.ts";
import { jurisdictionDataSchema, sourcesSchema } from "../../../src/us/data/schema.ts";

const root = path.resolve(import.meta.dirname, "../../..");
const inputDirectory = path.join(import.meta.dirname, "inputs");
test("all 40 checked-in derivation inputs reproduce their data with matching source hashes", () => {
  const files = fs.readdirSync(inputDirectory).filter(f => /\.json(?:\.fixture)?$/.test(f));
  assert.equal(files.length, 40);
  for (const file of files) {
    const input = readPinned(path.join(inputDirectory, file));
    const state = jurisdictionDataSchema.parse(
      parse(fs.readFileSync(path.join(root, `data/us/2026/midwest/${file.slice(0, 2)}.yaml`), "utf8")),
    );
    const kind = file.slice(3).replace(/\.json(?:\.fixture)?$/, "");
    if (kind === "driving") {
      const { gasoline: _, ...driving } = state.driving;
      assert.deepEqual(driving, deriveDriving(input).driving, file);
    } else if (kind === "housing") assert.deepEqual(state.housing, deriveHousing(input).housing, file);
    else if (kind === "irs-spending")
      assert.deepEqual(state.sales.spending, deriveIrsSpending(input).sales.spending, file);
    else {
      assert.equal(kind, "local-income");
      assert.deepEqual(state.localIncome, deriveLocalIncome(input).localIncome, file);
    }
  }
});

test("regional source registry has a retained nonempty publication for every ID", () => {
  const sources = sourcesSchema.parse(parse(fs.readFileSync(path.join(import.meta.dirname, "sources.yaml"), "utf8")));
  for (const id of Object.keys(sources)) {
    assert.ok(id.startsWith("p4-mw-"));
    const text = fs.readFileSync(path.join(root, `docs/verification/2026/sources/${id}.txt`), "utf8");
    assert.ok(text.length > 300, id);
    assert.ok(text.includes(`URL: ${sources[id].url}`), id);
  }
});
