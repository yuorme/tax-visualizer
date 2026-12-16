import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { launchCases } from "../../../../../scripts/us/acceptance/cases.ts";
import { acceptsRun, captures, parseTable, scoreCase, selected } from "../../../../../scripts/us/acceptance/compare.ts";
import { readEvidence } from "../../../../../scripts/us/acceptance/scope.ts";

test("NC launch worksheets check the D-400 and the AV-9 exclusion for both tenures", () => {
  const states = new Set(["NC"]);
  const cases = [...launchCases(states)];
  const tables = selected(captures(), states);
  tables.hand = parseTable(readFileSync(new URL("hand.csv", import.meta.url), "utf8"));
  const evidence = readEvidence("NC");

  assert.equal(cases.length, 30);
  for (const sample of cases) {
    const { profile, tenure, seniorResidence } = sample.input;
    const id = `NC/${profile}/${tenure}`;
    const sheet = tables.hand.get(id);
    assert.ok(sheet, id);
    const { tax, incomeTax } = sample.result;
    assert.equal(incomeTax.status, "complete", id);
    const stateTax = tax.lines.find(line => line.id === "state-income");
    assert.ok(sheet["state-income"]?.trim(), id);
    assert.equal(stateTax?.amount, Number(sheet["state-income"]), id);
    assert.equal(sheet["state-refund"], "0.0000", id);
    assert.equal(
      incomeTax.value.stateTaxes[0].refundableCredits.reduce((n, credit) => n + credit.amount, 0),
      0,
      id,
    );
    assert.equal(sheet["nc-circuit-breaker-deferred"], "0.0000", id);
    assert.equal(
      sheet["nc-homestead-tax-excluded"],
      seniorResidence && tenure === "owner" ? "1500.0000" : "0.0000",
      id,
    );

    if (id === "NC/single-senior-retired/owner") {
      assert.equal(sheet.property, "1500.0000");
      assert.equal(acceptsRun(scoreCase(sample, tables, evidence)), true);
      // An explicit zero is required even though the actual employee premium is zero.
      const missing = {
        ...tables,
        hand: new Map(tables.hand).set(id, { ...sheet, "nc-employee-program-default": "" }),
      };
      assert.equal(acceptsRun(scoreCase(sample, missing, evidence)), false);
    }
  }
});
