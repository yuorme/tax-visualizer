import assert from "node:assert/strict";
import test from "node:test";
import { launchCases } from "../../../scripts/us/acceptance/cases.ts";
import { acceptsRun, comparisons, readTable } from "../../../scripts/us/acceptance/compare.ts";

test("Indiana includes both CT-40 calculations on the verified senior parcel", () => {
  const id = "IN/mfj-senior-working/owner";
  const sample = [...launchCases()].find(({ input }) => [input.state, input.profile, input.tenure].join("/") === id);
  const sheet = readTable("hand").get(id);
  const row = readTable("policyengine").get(id);
  assert.ok(sample && sheet && row);
  const statewide = readTable("midwest-policyengine");
  const run = (cells = sheet) => {
    const result = comparisons(new Map([[id, row]]), new Map([[id, cells]]), [sample], statewide).next().value;
    assert.ok(result);
    return result;
  };
  assert.equal(sheet["in-acs-property-before-relief"], "1956.3457");
  assert.equal(sheet.property, "1905.3000");
  assert.equal(sheet["county-income"], "802.0000");
  assert.equal(sheet["default-county-income"], "878.4955");
  assert.ok(acceptsRun(run()));
  for (const field of ["property", "county-income", "default-county-income"])
    assert.ok(!acceptsRun(run({ ...sheet, [field]: "" })));
});
