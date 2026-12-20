import { readFileSync } from "node:fs";
import test from "node:test";
import { acceptsRun, captures, parseTable, scoreCase, selected } from "../../../../../scripts/us/acceptance/compare.ts";
import {
  guardedCases,
  guardInput,
  requiredColumn,
  type StateAssertions,
  stateAssertions,
} from "../../../../../scripts/us/acceptance/guard.ts";
import { readEvidence } from "../../../../../scripts/us/acceptance/scope.ts";

const assert: StateAssertions = stateAssertions("NC");

test("NC launch worksheets check the D-400 and the AV-9 exclusion for both tenures", () => {
  const states = new Set(["NC"]);
  const cases = guardedCases(states);
  const tables = selected(captures(), states);
  tables.hand = parseTable(readFileSync(new URL("hand.csv", import.meta.url), "utf8"));
  const evidence = readEvidence("NC");

  const column = requiredColumn("NC", "state-income");
  assert.equal(cases.length, 30);
  for (const sample of cases) {
    const { profile, tenure, seniorResidence } = sample.input;
    const id = `NC/${profile}/${tenure}`;
    const sheet = tables.hand.get(id);
    const capture = tables.oracle.get(id);
    assert.ok(capture, id);
    guardInput(sample, capture);
    assert.ok(sheet, id);
    const { tax, incomeTax } = sample.result;
    assert.equal(incomeTax.status, "complete", id);
    const stateTax = tax.lines.find(line => line.id === "state-income");
    assert.ok(sheet["state-income"]?.trim(), id);
    column.check(id, stateTax?.amount, Number(sheet["state-income"]));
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
  column.verify();
});
