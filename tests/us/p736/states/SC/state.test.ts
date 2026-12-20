import test from "node:test";
import { context } from "../../../../../scripts/us/acceptance/batch.ts";
import { acceptsRun, scoreCase } from "../../../../../scripts/us/acceptance/compare.ts";
import { guardInput, type StateAssertions, stateAssertions } from "../../../../../scripts/us/acceptance/guard.ts";
import { readEvidence } from "../../../../../scripts/us/acceptance/scope.ts";

const assert: StateAssertions = stateAssertions("SC");

test("SC launch worksheets check SC1040 credits and the supplemental homestead bill", () => {
  const {
    result: { tables },
    cases,
  } = assert.preview(context());
  const evidence = readEvidence("SC");

  assert.equal(cases.length, 30);
  for (const sample of cases) {
    const { profile, tenure, seniorResidence } = sample.input;
    const id = `SC/${profile}/${tenure}`;
    const sheet = tables.hand.get(id);
    const capture = tables.oracle.get(id);
    assert.ok(capture, id);
    guardInput(sample, capture);
    assert.ok(sheet, id);
    const { incomeTax } = sample.result;
    assert.equal(incomeTax.status, "complete", id);
    assert.ok(sheet["state-income"]?.trim(), id);
    assert.check(id);

    const { nonrefundableCredits, refundableCredits } = incomeTax.value.stateTaxes[0];
    for (const program of ["sc-capped-eitc", "sc-dependent-care", "sc-two-wage-earner"]) {
      assert.ok(sheet[program]?.trim(), `${id} ${program}`);
      assert.equal(nonrefundableCredits.find(c => c.programId === program)?.amount ?? 0, Number(sheet[program]), id);
    }
    assert.equal(sheet["state-refund"], "0.0000", id);
    assert.equal(
      refundableCredits.reduce((n, credit) => n + credit.amount, 0),
      0,
      id,
    );
    assert.equal(sheet["sc-homestead-supplement"], seniorResidence && tenure === "owner" ? "150.0000" : "0.0000", id);

    if (id === "SC/single-senior-retired/owner") {
      assert.equal(sheet.property, "1350.0000");
      assert.equal(acceptsRun(scoreCase(sample, tables, evidence)), true);
      // Retain only the base $50,000 exemption as a wrong-line control.
      const baseOnly = { ...tables, hand: new Map(tables.hand).set(id, { ...sheet, property: "1500.0000" }) };
      assert.equal(acceptsRun(scoreCase(sample, baseOnly, evidence)), false);
    }
  }
});
