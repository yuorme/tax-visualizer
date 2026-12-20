import { readFileSync } from "node:fs";
import test from "node:test";
import { acceptsRun, captures, parseTable, scoreCase, selected } from "../../../../../scripts/us/acceptance/compare.ts";
import {
  guardedCases,
  guardInput,
  type StateAssertions,
  stateAssertions,
} from "../../../../../scripts/us/acceptance/guard.ts";
import { readEvidence } from "../../../../../scripts/us/acceptance/scope.ts";

const assert: StateAssertions = stateAssertions("MA");

test("MA launch worksheets reconcile Form 1, Schedule CB and separate leave charges", () => {
  const states = new Set(["MA"]);
  const tables = selected(captures(), states);
  tables.hand = parseTable(readFileSync(new URL("hand.csv", import.meta.url), "utf8"));
  const evidence = readEvidence("MA");
  const cases = guardedCases(states);
  assert.equal(cases.length, 30);

  for (const sample of cases) {
    const { input, result } = sample;
    const id = `MA/${input.profile}/${input.tenure}`;
    const sheet = tables.hand.get(id);
    const pe = tables.oracle.get(id);
    assert.ok(sheet && pe, id);
    guardInput(sample, pe);
    assert.equal(input.county, null, id);
    const cell = (field: string) => {
      assert.match(sheet[field] ?? "", /^-?\d+\.\d{4}$/, `${id} ${field}`);
      return Number(sheet[field]);
    };
    const { tax, incomeTax } = result;
    assert.equal(tax.status, "complete", id);
    assert.equal(incomeTax.status, "complete", id);
    const state = incomeTax.value.stateTaxes[0];
    const lines = [
      ["sales", "sales"],
      ["property", "property"],
      ["federal_gasoline", "federal-gasoline"],
      ["state_gasoline", "state-gasoline"],
      ["county-income", "county-income"],
      ["city-income", "city-income"],
      ["ma-pfml-family", "ma-pfml-family"],
      ["ma-pfml-medical", "ma-pfml-medical"],
      ["state-income", "state-income"],
    ];
    let expected = 0;
    for (const [field, lineId] of lines) {
      const charge: (typeof tax.lines)[number] | undefined = tax.lines.find(entry => entry.id === lineId);
      assert.ok(charge, `${id} ${lineId}`);
      assert.ok(assert.within(charge.amount ?? 0, cell(field), 0.01), `${id} ${field}`);
      expected += cell(field);
    }
    const workerPrograms = tax.lines.filter(l => l.category === "employee-payroll" && l.jurisdiction === "US-MA");
    assert.deepEqual(workerPrograms.map(l => l.id).sort(), ["ma-pfml-family", "ma-pfml-medical"], id);
    assert.equal(cell("ma-ui-worker-zero"), 0, id);

    const awards = [...state.refundableCredits, ...state.nonrefundableCredits];
    for (const field of [
      "ma-low-income",
      "ma-earned-income",
      "ma-child-family",
      "ma-conservation-land-donation",
      "ma-community-investment",
      "ma-residential-improvement-credits",
      "ma-senior-circuit-breaker",
    ]) {
      assert.equal(awards.find(award => award.programId === field)?.amount ?? 0, cell(field), `${id} ${field}`);
    }
    assert.equal(
      state.refundableCredits.reduce((sum, credit) => sum + credit.amount, 0),
      cell("state-refund"),
      id,
    );
    // State net tax already includes CB, Child and Family, and EITC.
    for (const field of [
      "income_tax",
      "employee_social_security_tax",
      "employee_medicare_tax",
      "additional_medicare_tax",
    ])
      expected += Number(pe[field]);
    assert.ok(assert.atMost(tax.netYearlyTax, expected, 15), id);

    if (id === "MA/single-senior-retired/renter") {
      assert.equal(cell("ma-senior-circuit-breaker"), 1556);
      assert.ok(acceptsRun(scoreCase(sample, tables, evidence)));
      const missing = new Map(tables.hand).set(id, { ...sheet, "county-income": "" });
      assert.ok(!acceptsRun(scoreCase(sample, { ...tables, hand: missing }, evidence)));
    }
  }
});
