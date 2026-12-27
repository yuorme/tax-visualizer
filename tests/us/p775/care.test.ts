import assert from "node:assert/strict";
import test from "node:test";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { input as stageInput, complete as value } from "../p6c-sc/helpers.ts";
import { child, complete, household, incomplete, year } from "../p414-south-central/production.ts";
import golden from "./golden.json" with { type: "json" };
import recipients from "./recipient-golden.json" with { type: "json" };

const calculate = createStateCreditCalculator({ federalData: year.federal });
function filed(state: "AR" | "LA", income: number, lines: Record<string, number>, ages = [8]) {
  const input = stageInput(
    {
      id: "filed care",
      jurisdiction: `US-${state}`,
      status: "head-of-household",
      childAges: ages,
      income,
      tax: 999,
      expected: {},
      net: 0,
    },
    year,
  );
  assert.equal(input.federal.pass, "final");
  input.federal.lines.taxBeforeCredits = 1500;
  input.federal.lines.additionalLines = lines;
  input.schedule.returnLines = { arLine28: income };
  return input;
}

test("Louisiana computes the unreduced credit from filed line 6 at $25,000, including whole-dollar ties", () => {
  for (const [basis, expected] of [
    [3000, golden.louisiana.filedBasis],
    [10, golden.louisiana.halfDollarBasis],
  ]) {
    const lines: Record<string, number> = { careExpenseBasis: basis, dependentCareCredit: 0 };
    const input = filed("LA", 25000, lines);
    input.filingUnit.dependentCare = { persons: [{ personId: "child-0", ageAtCare: 8, netExpenses: 3000 }] };
    assert.equal(value(calculate(input)).returnLines["credit:la-dependent-care:refundable:applied"], expected);
    delete lines.dependentCareCredit;
    assert.equal(value(calculate(input)).returnLines["credit:la-dependent-care:refundable:applied"], expected);
  }
  const mixed = filed("LA", 25000, { careExpenseBasis: 3000 }, [8, 20]);
  assert.equal(calculate(mixed).status, "incomplete");
});

test("Louisiana filed line 6 needs the recipient even with one claimed child and one federal care recipient", () => {
  const s = household("US-LA", {
    status: "head-of-household",
    wages: [25000],
    dependents: [child(8, { id: "child-0" })],
  });
  const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) };
  for (const [person, expected] of [
    [{ personId: "child-0", ageAtCare: 8, netExpenses: 3000 }, recipients.child],
    [
      { personId: "parent", ageAtCare: 70, incapableOfSelfCare: true, residenceTestMet: true, netExpenses: 3000 },
      recipients.parent,
    ],
  ] as const) {
    s.filingUnit.dependentCare = { persons: [person] };
    const result = complete(s, data);
    const { careQualifyingPersons, careExpenseBasis, dependentCareCredit } = result.income.federal.additionalLines;
    assert.deepEqual(
      { careQualifyingPersons, careExpenseBasis, dependentCareCredit },
      { careQualifyingPersons: person.personId === "parent" ? 2 : 1, careExpenseBasis: 3000, dependentCareCredit: 86 },
    );
    assert.equal(result.credit("la-dependent-care:refundable"), expected);
    const input = filed("LA", 25000, { careQualifyingPersons, careExpenseBasis, dependentCareCredit });
    input.filingUnit.dependentCare = s.filingUnit.dependentCare;
    assert.equal(value(calculate(input)).returnLines["credit:la-dependent-care:refundable:applied"], expected);
    delete input.filingUnit.dependentCare;
    const unknown = calculate(input);
    assert.equal(unknown.status, "incomplete");
    assert.ok(unknown.gaps.some(g => g.path === recipients.missing && g.reason.includes("under 13")));
  }
  const partial = filed("LA", 25000, { careQualifyingPersons: 2, careExpenseBasis: 3000 });
  partial.filingUnit.dependentCare = { persons: [{ personId: "child-0", ageAtCare: 8, netExpenses: 0 }] };
  assert.equal(calculate(partial).status, "incomplete");
  const unpaid = filed("LA", 25000, { careQualifyingPersons: 1, careExpenseBasis: 3000 });
  unpaid.filingUnit.dependentCare = partial.filingUnit.dependentCare;
  assert.equal(value(calculate(unpaid)).returnLines["credit:la-dependent-care:refundable:applied"], 0);
  const noChild = filed("LA", 25000, { careExpenseBasis: 3000 }, [70]);
  assert.equal(value(calculate(noChild)).returnLines["credit:la-dependent-care:refundable:applied"], recipients.parent);
});

test("Louisiana includes a possible five-star award when a filed recipient is unnamed", () => {
  const input = filed("LA", 15000, { careQualifyingPersons: 2, careExpenseBasis: 40 }, [5]);
  input.filingUnit.dependents[0].laCertifiedCareStars = 5;
  const unpaid = { personId: "parent", ageAtCare: 70, incapableOfSelfCare: true, netExpenses: 0 };
  for (const [recipient, ordinary, workforce] of [
    [{ personId: "child-0", ageAtCare: 5, netExpenses: 40 }, 10, 20],
    [{ ...unpaid, personId: "other-parent", netExpenses: 40 }, 0, 0],
  ] as const) {
    input.filingUnit.dependentCare = { persons: [unpaid, recipient] };
    const lines = value(calculate(input)).returnLines;
    assert.equal(lines["credit:la-dependent-care:refundable:applied"], ordinary);
    assert.equal(lines["credit:la-workforce-child-care:refundable:applied"], workforce);
  }
  input.filingUnit.dependentCare = { persons: [unpaid] };
  const partial = calculate(input);
  assert.equal(partial.status, "incomplete");
  assert.ok(partial.gaps.some(g => g.path === recipients.missing && g.reason.includes("/issues/669")));
});

test("Louisiana resolves zero ordinary and workforce awards on either side of the refund cutoff", () => {
  for (const [income, lines, expected] of [
    [50000, { careNetExpenses: 0, careExpenseBasis: 0, careExcludedBenefits: 3000 }, golden.louisiana.reimbursed],
    [25000, { careNetExpenses: 0, dependentCareCredit: 0 }, golden.louisiana.zeroNet],
  ] as const) {
    const input = filed("LA", income, { ...lines }, [5]);
    const ledger = value(calculate(input)).returnLines;
    assert.equal(ledger["credit:la-dependent-care:applied"], expected.ordinary);
    assert.equal(ledger["credit:la-workforce-child-care:applied"], expected.workforce);
  }
});

test("Arkansas zero net expenses and zero wage addition determine both awards without a count", () => {
  const lines = { careNetExpenses: 0 };
  const input = filed("AR", 50000, lines, [5]);
  const ledger = value(calculate(input)).returnLines;
  assert.equal(ledger["credit:ar-dependent-care:ordinary:applied"], golden.arkansas.zeroNet.ordinary);
  assert.equal(ledger["credit:ar-dependent-care:early-childhood:applied"], golden.arkansas.zeroNet.refundable);
  lines.careNetExpenses = 3000;
  assert.equal(calculate(input).status, "incomplete");
});

test("Louisiana child age at service excludes the thirteenth birthday even when federal care continues", () => {
  const s = household("US-LA", { status: "head-of-household", wages: [25000], dependents: [child(13)] });
  const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) };
  for (const row of golden.louisiana.birthday) {
    s.filingUnit.dependentCare = {
      persons: [{ personId: "child-13", ageAtCare: row.ageAtCare, incapableOfSelfCare: true, netExpenses: 3000 }],
    };
    const result = complete(s, data);
    assert.equal(result.income.federal.additionalLines.careTentativeCredit, row.federalTentative);
    assert.equal(result.credit("la-dependent-care:refundable"), row.refundable);
  }
});

function spouses(wages: number[], mortgage = 0, age = 8) {
  const s = household("US-AR", {
    status: "married-filing-jointly",
    wages,
    entries: { annualMortgageInterest: mortgage },
    dependents: [child(age), child(9)],
    tenure: "owner",
    overrides: { annualPropertyBill: 0 },
  });
  s.filingUnit.dependentCare = {
    excludedDependentCareBenefits: 7500,
    persons: s.filingUnit.dependents.map(d => ({ personId: d.id, ageAtCare: d.age, netExpenses: 0 })),
  };
  const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) };
  return { s, data };
}

test("Arkansas prices the full $2,500 W-2 range within a generous CI timing bound", () => {
  const { s, data } = spouses([50000, 50000]);
  const start = performance.now();
  const result = complete(s, data);
  const elapsed = performance.now() - start;
  assert.ok(elapsed < 500, `Unknown Arkansas W-2 split took ${elapsed.toFixed(1)} ms`);
  assert.equal(result.bar.tax.netYearlyTax, golden.arkansas.equalWages.annualTax);
  assert.equal(
    result.income.stateTaxes.reduce((sum, t) => sum + t.netIncomeTax, 0),
    golden.arkansas.equalWages.stateTax,
  );
  assert.equal(result.credit("ar-dependent-care"), golden.arkansas.equalWages.care);
  s.filingUnit.adults[0].grossAnnualWages = 20000;
  s.filingUnit.adults[1].grossAnnualWages = 30000;
  assert.ok(incomplete(s, data).some(g => g.path === golden.arkansas.materialInterior));
});

test("Arkansas itemized spouse shares include the federal Schedule A effect in the $15 range", () => {
  const { s, data } = spouses([14222, 165778], 40000);
  const r = complete(s, data);
  assert.deepEqual(r.income.elections, { federal: "itemized-income-tax", state: "itemized" });
  assert.equal(r.income.estimatedStateLocalIncomeTaxPaid.value, golden.arkansas.itemized.stateTax);
  assert.equal(r.bar.tax.netYearlyTax, golden.arkansas.itemized.annualTax);
  for (const [share, expected] of golden.arkansas.itemized.bounds) {
    s.filingUnit.ar2441 = { firstSpouseWageAddition: share };
    assert.equal(complete(s, data).bar.tax.netYearlyTax, expected);
  }
});

test("Arkansas AR3 rounds the percentage before allocating the itemized deduction", () => {
  const { s, data } = spouses([13780, 166220], 40000);
  assert.ok(incomplete(s, data).some(g => g.path === golden.arkansas.materialInterior));
});

test("Arkansas prices the lower earner and the refundable portion across W-2 splits", () => {
  const { s, data } = spouses([0, 10000], 0, 5);
  const attendance = { approvedDays: 1, otherDays: 0 };
  s.filingUnit.ar2441 = { attendance };
  assert.ok(incomplete(s, data).some(g => g.path === golden.arkansas.materialInterior));
  for (const [share, expected] of golden.arkansas.earnedRefund) {
    s.filingUnit.ar2441 = { firstSpouseWageAddition: share, attendance };
    assert.equal(complete(s, data).credit("ar-dependent-care:early-childhood"), expected);
  }
  s.filingUnit.adults[0].grossAnnualWages = 7500;
  s.filingUnit.adults[1].grossAnnualWages = 7500;
  delete s.filingUnit.ar2441;
  assert.ok(incomplete(s, data).some(g => g.path === golden.arkansas.materialInterior));
});
