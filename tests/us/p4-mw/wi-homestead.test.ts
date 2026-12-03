import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parse } from "yaml";
import { programSetSchema } from "../../../src/us/data/schema.ts";

interface Band {
  fields: Record<"from" | "through-exclusive" | "amount", { value: number }>;
}

const wi = parse(readFileSync(new URL("../../../data/us/2026/midwest/WI.yaml", import.meta.url), "utf8"));
const housing = wi.housingCredits;
const index = housing.programs.findIndex((p: { program: string }) => p.program === "wi-homestead-tables");
assert.notEqual(index, -1);
const tables: Record<"table-a" | "table-b", Band[]> = housing.programs[index].params;

function lookup(bands: Band[], value: number) {
  const matches = bands.filter(({ fields }) => fields.from.value <= value && value < fields["through-exclusive"].value);
  assert.equal(matches.length, 1, `expected one band for ${value}`);
  return matches[0].fields.amount.value;
}

test("Wisconsin 2026 Schedule H gives $404 at $8,000 household income and $500 property tax", () => {
  const incomeAmount = lookup(tables["table-a"], 8000); // page 25, line 17
  assert.equal(incomeAmount, 0);
  assert.equal(lookup(tables["table-b"], 500 - incomeAmount), 404); // page 26, line 19
  assert.equal(lookup(tables["table-b"], 260), 212);
  assert.equal(lookup(tables["table-b"], 749), 596);
  assert.equal(lookup(tables["table-b"], 750), 604);
});

test("Wisconsin homestead validation rejects overlaps and gaps in either table", () => {
  const schema = programSetSchema("housing-credit");
  schema.parse(housing);
  for (const key of ["table-a", "table-b"] as const) {
    for (const delta of [-1, 1]) {
      const changed = structuredClone(housing);
      const bands: Band[] = changed.programs[index].params[key];
      bands[3].fields.from.value += delta;
      const result = schema.safeParse(changed);
      assert.equal(result.success, false, `${key}, boundary shift ${delta}`);
      assert.deepEqual(result.error?.issues[0].path, ["programs", index, "params", key, 3, "fields", "from"]);
    }
  }
});
