import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { input } from "../p6c-sc/helpers.ts";
import { child, complete, household, incomplete, near, year } from "../p414-south-central/production.ts";
import golden from "./claim-facts-golden.json" with { type: "json" };

const ny = "ny-dependent-care-2026";
const city = "nyc-dependent-care-inventory";
const nj = "nj-child-dependent-care";
const me = "me-child-dependent-care";
const adult = "me-adult-dependent-care";
function scenario(home: "US-NY" | "US-NJ" | "US-ME", wages: number[], age = 5, paid = 3000, excluded = 0) {
  const s = household(home, {
    status: wages.length === 1 ? "head-of-household" : "married-filing-jointly",
    wages,
    dependents: [child(age)],
    tenure: "owner",
    overrides: { annualPropertyBill: 0, ...(home === "US-NJ" && { njEmbeddedRelief: 0 }) },
  });
  s.filingUnit.dependentCare = {
    persons: [{ personId: s.filingUnit.dependents[0].id, ageAtCare: age, netExpenses: paid }],
    excludedDependentCareBenefits: excluded,
  };
  return s;
}
type Scenario = ReturnType<typeof scenario>;
const column = (s: Scenario) => ({ ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) });
const result = (s: Scenario) => complete(parseScenario(s), column(s));
const calculate = createStateCreditCalculator({ federalData: year.federal });

test("IT-216 uses the claimant's NYC residence and prorates only the excess over city tax", () => {
  const s = scenario("US-NY", [25000], 3);
  const g = golden.nyCity;
  for (const [residence, expected] of [
    ["full-year", g.fullYear],
    ["nonresident", g.nonresident],
    [{ status: "part-year", cityTax: 100, residentIncomeShare: 0.5 }, g.partYear],
    [{ status: "part-year", cityTax: 0, residentIncomeShare: 0.000449 }, 0],
    [{ status: "part-year", cityTax: g.fullYear }, g.fullYear],
    [{ status: "part-year", residentIncomeShare: 1 }, g.fullYear],
    [{ status: "part-year", cityTax: 0, residentIncomeShare: 0 }, 0],
  ] as const) {
    s.filingUnit.nycCareResidence = residence;
    const r = result(s);
    assert.equal(r.credit(ny), g.state);
    assert.equal(r.credit(city), expected);
  }
  s.filingUnit.nycCareResidence = { status: "part-year", cityTax: 100 };
  assert.ok(incomplete(s, column(s)).some(g => g.path === city && g.reason.includes("/issues/700")));
});

test("NY accepts year-end age for an unlisted recipient and filed IT-216 facts on an old save", () => {
  const s = scenario("US-NY", [50000], 13);
  const p = s.filingUnit.dependentCare?.persons[0];
  assert.ok(p);
  Object.assign(p, { personId: "released", ageAtCare: 12, nyAgeAtYearEnd: 12 });
  assert.equal(result(s).credit(ny), golden.nyBirthday.before);
  p.nyAgeAtYearEnd = 13;
  assert.equal(result(s).credit(ny), golden.nyBirthday.after);
  p.nyAgeAtYearEnd = 11;
  assert.ok(incomplete(s, column(s)).some(g => g.path === ny && g.reason.includes("/issues/700")));
  delete s.filingUnit.dependentCare;
  s.filingUnit.paScheduleDC = { receivedFederalCredit: false, qualifyingExpenses: [3000] };
  s.filingUnit.adults[0].grossAnnualWages = 25000;
  s.filingUnit.dependents = [child(3)];
  s.filingUnit.nyCareWorksheet = { qualifyingPersons: 1, netExpenses: 3000, underFourDependentExpenses: 3000 };
  s.filingUnit.nycCareResidence = "full-year";
  const r = result(s);
  assert.equal(r.credit(ny), golden.nyCity.state);
  assert.equal(r.credit(city), golden.nyCity.fullYear);
  delete s.filingUnit.nyCareWorksheet.underFourDependentExpenses;
  assert.equal(result(s).credit(city), golden.nyCity.fullYear);
  s.filingUnit.nyCareWorksheet = { qualifyingPersons: 0, netExpenses: 0 };
  assert.equal(result(s).credit(ny), 0);
});

test("NY prices a state worksheet without federal lines and bounds an unknown city denominator", () => {
  const s = scenario("US-NY", [25000], 3);
  delete s.filingUnit.dependentCare;
  s.filingUnit.nycCareResidence = "full-year";
  s.filingUnit.nyCareWorksheet = { qualifyingPersons: 2, netExpenses: 6000, underFourDependentExpenses: 3000 };
  assert.equal(result(s).credit(ny), 3150);
  assert.equal(result(s).credit(city), golden.nyCity.fullYear);
  delete s.filingUnit.nyCareWorksheet.underFourDependentExpenses;
  assert.ok(incomplete(s, column(s)).some(g => g.path === city));
  s.filingUnit.nycCareResidence = "nonresident";
  assert.equal(result(s).credit(city), 0);
});

test("NJ adds only the TB-39(R) taxable portion before line 42 and uses all benefits for payroll", () => {
  const s = scenario("US-NJ", [62000], 5, 3000, 1000);
  for (const g of golden.njFunding) {
    s.filingUnit.njTaxableCareBenefits = g.taxableBenefit;
    const r = result(s);
    assert.equal(r.income.stateReturn.bases[0].additions, g.taxableBenefit);
    assert.equal(r.income.stateReturn.bases[0].taxableIncome, g.taxableIncome);
    assert.equal(r.income.federal.additionalLines.dependentCareCredit, 700);
    assert.equal(r.credit(nj), g.credit);
    near(r.tax("nj-temporary-disability"), 119.7, "temporary disability");
  }
  delete s.filingUnit.dependentCare;
  s.filingUnit.paScheduleDC = {
    receivedFederalCredit: false,
    qualifyingExpenses: [3000],
    excludedDependentCareBenefits: 1000,
  };
  const saved = result(s);
  assert.equal(saved.credit(nj), 0);
  assert.equal(saved.income.stateReturn.bases[0].taxableIncome, 60500);
});

test("NJ allocates gross care remuneration at each worker's cap, including when income-tax exempt", () => {
  const s = scenario("US-NJ", [171100, 40000], 5, 0, 1000);
  s.filingUnit.njTaxableCareBenefits = 0;
  for (const g of golden.njPayroll) {
    s.filingUnit.njFirstWorkerExcludedCareBenefits = g.first;
    const r = result(s);
    near(r.tax("nj-temporary-disability"), g.disability, "temporary disability");
    near(r.tax("nj-family-leave"), g.leave, "family leave");
    near(r.tax("nj-unemployment"), g.unemployment, "unemployment");
    near(r.tax("nj-workforce"), g.workforce, "workforce");
  }
  delete s.filingUnit.njFirstWorkerExcludedCareBenefits;
  const bar = calculateHousehold(s, column(s)).results[0];
  assert.equal(bar.tax.eligibleForRanking, false);
  const leave = bar.tax.lines.find(l => l.id === "nj-family-leave");
  assert.equal(leave?.status, "missing");
  assert.match(leave.reason, /issues\/700/);
  for (const wage of [10000, 200000]) {
    for (const worker of s.filingUnit.adults) worker.grossAnnualWages = wage;
    const r = result(s);
    near(r.tax("nj-temporary-disability"), wage === 10000 ? 39.9 : 650.18, "temporary disability");
  }
});

test("NJ detects an interior allocation even when allocating everything to either spouse gives the same tax", () => {
  const s = scenario("US-NJ", [44500, 44500], 5, 0, 1000);
  s.filingUnit.njTaxableCareBenefits = 1000;
  const bar = calculateHousehold(s, column(s)).results[0];
  assert.equal(bar.tax.lines.find(l => l.id === "nj-unemployment")?.status, "missing");
  assert.notEqual(bar.tax.lines.find(l => l.id === "nj-family-leave")?.status, "missing");
  s.filingUnit.njFirstWorkerExcludedCareBenefits = 500;
  near(result(s).tax("nj-unemployment"), 342.72, "unemployment");
  s.filingUnit.njFirstWorkerExcludedCareBenefits = 1000;
  near(result(s).tax("nj-unemployment"), 341.5725, "unemployment");
});

test("Maine prices both entered provider columns on production and saved returns", () => {
  const s = scenario("US-ME", [50000]);
  for (const { regular, star5, award } of golden.meProvider) {
    s.filingUnit.meCareProviderExpenses = { regular, star5 };
    assert.equal(result(s).credit(me), award);
  }
  const tiny = scenario("US-ME", [27000], 5, 4);
  tiny.filingUnit.meCareProviderExpenses = { regular: 3, star5: 1 };
  assert.equal(result(tiny).credit(me), golden.meInterior);
  delete s.filingUnit.dependentCare;
  s.filingUnit.paScheduleDC = { receivedFederalCredit: true, qualifyingExpenses: [3000] };
  assert.equal(result(s).credit(me), 525);
  s.filingUnit.paScheduleDC.receivedFederalCredit = false;
  s.filingUnit.meAdultCareExpenses = [];
  assert.equal(result(s).credit(me), 0);
});

test("Maine prices adult day-care, respite and hospice worksheet amounts outside the federal claim", () => {
  const s = scenario("US-ME", [50000], 24);
  delete s.filingUnit.dependentCare;
  for (const g of golden.meAdultOnly) {
    s.filingUnit.meAdultCareExpenses = g.expenses;
    assert.equal(result(s).credit(adult), g.award);
  }
  s.filingUnit.dependentCare = {
    persons: [{ personId: "child-24", ageAtCare: 24, incapableOfSelfCare: true, netExpenses: 4000 }],
  };
  s.filingUnit.meAdultCareExpenses = [1000];
  const r = result(s);
  assert.equal(r.credit(adult), 88);
  assert.equal(r.credit(me), 263);
});

test("Maine applies each $500 refund ceiling separately on a single return", () => {
  const s = scenario("US-ME", [75000], 5, 6000);
  s.filingUnit.dependents.push(child(6), child(23), child(25));
  s.filingUnit.dependentCare?.persons.push({ personId: "child-6", ageAtCare: 6, netExpenses: 0 });
  s.filingUnit.meCareProviderExpenses = { regular: 0, star5: 6000 };
  s.filingUnit.meAdultCareExpenses = [5000, 2000];
  const r = result(s);
  assert.equal(r.income.federal.additionalLines.dependentCareCredit, 2100);
  const g = golden.meRefunds;
  for (const [id, refund, offset] of [
    [me, g.childRefund, g.childOffset],
    [adult, g.adultRefund, g.adultOffset],
  ] as const) {
    assert.equal(r.line(`credit:${id}:refundable:applied`), refund);
    assert.equal(r.line(`credit:${id}:nonrefundable:applied`), offset);
  }
});

function stage(state: "ME" | "NJ", lines: Record<string, number>, taxable = 50000, tax = 1000) {
  const i = input(
    {
      id: "filed",
      jurisdiction: `US-${state}`,
      income: 50000,
      taxable,
      tax,
      programs: state === "ME" ? [me, adult] : [nj],
      expected: {},
      net: 0,
    },
    year,
  );
  assert.equal(i.federal.pass, "final");
  i.federal.lines.taxBeforeCredits = 2000;
  i.federal.lines.additionalLines = lines;
  return { ...i, federal: i.federal };
}
test("Standalone NJ accepts the W-2 taxable amount with a filed exclusion and no duplicate allocation", () => {
  const i = stage("NJ", { careExcludedBenefits: 7500 });
  i.filingUnit.njTaxableCareBenefits = 2010;
  const base = () =>
    calculateStateBase(
      {
        ...i,
        jurisdictionInputs: { ...i.jurisdictionInputs, njEmbeddedRelief: 0 },
        pass: "final",
        federal: i.federal,
        federalTaxSubtraction: 0,
        elections: { federal: "standard", state: "no-deduction" },
      },
      { federalData: year.federal },
    );
  const r = base();
  assert.equal(r.status, "complete");
  assert.equal(r.value[0].adjustedGrossIncome, 52010);
  i.filingUnit.njTaxableCareBenefits = 7501;
  assert.equal(base().status, "incomplete");
  i.federal.lines.additionalLines = {};
  delete i.filingUnit.njTaxableCareBenefits;
  i.filingUnit.njFirstWorkerExcludedCareBenefits = 0;
  assert.equal(base().status, "complete");
  i.filingUnit.njFirstWorkerExcludedCareBenefits = 1000;
  assert.equal(base().status, "incomplete");
});

test("Partial federal lines settle the state match when the basis, tax limit or rounding decides it", () => {
  for (const state of ["ME", "NJ"] as const) {
    const partials: Record<string, number>[] = [
      { careExpenseBasis: 2000 },
      { careNetExpenses: 4000, careEarnedIncomeLimit: 3000, careQualifyingPersons: 1, careExcludedBenefits: 1000 },
    ];
    for (const lines of partials) {
      const i = stage(state, lines);
      i.filingUnit.meCareProviderExpenses = { regular: 2000, star5: 2000 };
      i.filingUnit.meAdultCareExpenses = [];
      const r = calculate(i);
      assert.equal(r.status, "complete");
      assert.equal(r.value.returnLines[`credit:${state === "ME" ? me : nj}:applied`], state === "ME" ? 263 : 280);
    }
    const zero = stage(state, { careExcludedBenefits: 7500 });
    zero.filingUnit.meAdultCareExpenses = [];
    const r = calculate(zero);
    assert.equal(r.status, "complete");
    assert.equal(r.value.returnLines[`credit:${state === "ME" ? me : nj}:applied`], 0);
  }
  const rounded = stage("NJ", { careQualifyingPersons: 1 }, 150000);
  rounded.federal.lines.taxBeforeCredits = 4;
  const r = calculate(rounded);
  assert.equal(r.status, "complete");
  assert.equal(r.value.returnLines[`credit:${nj}:applied`], 0);
  rounded.federal.lines.taxBeforeCredits = 5;
  assert.equal(calculate(rounded).status, "incomplete");
});

test("Maine rounds interior provider shares independently and restricts excess adult credit to remaining liability", () => {
  const i = stage("ME", { dependentCareCredit: 2, careNetExpenses: 4 }, 50000, 12);
  i.filingUnit.meCareProviderExpenses = { regular: 3, star5: 1 };
  i.filingUnit.meAdultCareExpenses = [6000, 0];
  const r = calculate(i);
  assert.equal(r.status, "complete");
  assert.equal(r.value.returnLines[`credit:${me}:applied`], 2);
  assert.equal(r.value.returnLines[`credit:${adult}:refundable:applied`], 500);
  assert.equal(r.value.returnLines[`credit:${adult}:nonrefundable:applied`], 12);
});

test("Filed exclusions and certified child expenses settle partial standalone returns", () => {
  const n = stage("NJ", { careQualifyingPersons: 1 });
  n.filingUnit.dependentCare = { persons: [], excludedDependentCareBenefits: 3000 };
  const zero = calculate(n);
  assert.equal(zero.status, "complete");
  assert.equal(zero.value.returnLines[`credit:${nj}:applied`], 0);
  const m = stage("ME", { dependentCareCredit: 1050, careQualifyingPersons: 1 });
  m.filingUnit.meCareProviderExpenses = { regular: 500, star5: 3500 };
  const childOnly = calculate(m);
  assert.equal(childOnly.status, "complete");
  assert.equal(childOnly.value.returnLines[`credit:${adult}:applied`], 0);
  assert.equal(childOnly.value.returnLines[`credit:${me}:applied`], 493);
});

test("Standalone earned-income bounds retain the federal liability-limited match with omitted months", () => {
  const i = stage("NJ", {});
  const household = scenario("US-NJ", [24000, 1000]);
  household.filingUnit.dependentCare?.persons.push({
    personId: "adult-1",
    ageAtCare: 40,
    incapableOfSelfCare: true,
    netExpenses: 0,
  });
  i.filingUnit = household.filingUnit;
  i.workers = input(
    {
      id: "workers",
      jurisdiction: "US-NJ",
      status: "married-filing-jointly",
      wages: [24000, 1000],
      income: 25000,
      tax: 0,
      expected: {},
      net: 0,
    },
    year,
  ).workers;
  i.federal.lines.taxBeforeCredits = 81;
  const bounded = calculate(i);
  assert.equal(bounded.status, "complete");
  assert.equal(bounded.value.returnLines[`credit:${nj}:applied`], 32);
  i.federal.lines.taxBeforeCredits = 2000;
  assert.equal(calculate(i).status, "incomplete");
});

test("A sole NY city nonresident needs no state worksheet for the standalone city component", () => {
  const i = input(
    { id: "city", jurisdiction: "US-NY", income: 25000, tax: 0, programs: [city], expected: {}, net: 0 },
    year,
  );
  i.filingUnit.nycCareResidence = "nonresident";
  assert.equal(i.federal.pass, "final");
  i.federal.lines.additionalLines = { careNetExpenses: 3000 };
  const r = calculate(i);
  assert.equal(r.status, "complete");
  assert.equal(r.value.returnLines[`credit:${city}:applied`], 0);
});

test("A standalone IT-216 keeps $525 when Form 2441 omits deemed earnings and basis", () => {
  const i = input(
    {
      id: "IT-216",
      jurisdiction: "US-NY",
      income: 25000,
      status: "married-filing-jointly",
      wages: [24000, 1000],
      tax: 0,
      programs: [ny, city],
      expected: {},
      net: 0,
    },
    year,
  );
  const s = scenario("US-NY", [24000, 1000]);
  s.filingUnit.dependentCare?.persons.push({
    personId: "adult-1",
    ageAtCare: 40,
    incapableOfSelfCare: true,
    netExpenses: 0,
  });
  i.filingUnit = s.filingUnit;
  assert.equal(i.federal.pass, "final");
  i.federal.lines.additionalLines = { dependentCareCredit: 0, careQualifyingPersons: 2, careNetExpenses: 3000 };
  const r = calculate(i);
  assert.equal(r.status, "complete");
  assert.equal(r.value.returnLines[`credit:${ny}:applied`], 525);
});

test("The minimum federal line 3 ceiling covers the entire Maine bill with an unknown person count", () => {
  const i = stage("ME", { careNetExpenses: 1000, careExcludedBenefits: 0, dependentCareCredit: 0 });
  const r = calculate(i);
  assert.equal(r.status, "complete");
  assert.equal(r.value.returnLines[`credit:${adult}:applied`], 0);
  i.federal.lines.additionalLines = { ...i.federal.lines.additionalLines, careNetExpenses: 5000 };
  assert.equal(calculate(i).status, "incomplete");
});

test("Maine requests reconciliation for inconsistent provider amounts", () => {
  const s = scenario("US-ME", [50000]);
  s.filingUnit.meCareProviderExpenses = { regular: 1500, star5: 1600 };
  assert.ok(incomplete(s, column(s)).some(g => g.reason.includes("/issues/700")));
  s.filingUnit.meCareProviderExpenses.star5 = 1500;
  assert.equal(result(s).credit(me), 394);
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  care.caServiceLocation = "california";
  assert.ok(incomplete(s, column(s)).some(g => g.reason.includes("/issues/700")));
});

test("NJ payroll publishes the handbook's remuneration evidence and identifies missing W-2 totals", () => {
  const s = scenario("US-NJ", [50000], 5, 0, 1000);
  s.filingUnit.njTaxableCareBenefits = 500;
  const r = result(s);
  const line = r.bar.tax.lines.find(l => l.id === "nj-temporary-disability");
  assert.ok(line && "evidence" in line && line.evidence?.some(e => e.sources.includes("p4-ne-nj-payroll-base")));
  delete s.filingUnit.dependentCare?.excludedDependentCareBenefits;
  const bar = calculateHousehold(s, column(s)).results[0];
  const missing = bar.tax.lines.find(l => l.id === "nj-temporary-disability");
  assert.equal(missing?.status, "missing");
  assert.match(missing.reason, /issues\/700/);
});

test("NJ keeps a fixed rounded match when a missing month's pay moves federal basis by one dollar", () => {
  const i = input(
    {
      id: "rounded earnings",
      jurisdiction: "US-NJ",
      status: "married-filing-jointly",
      wages: [50000, 1001],
      income: 51001,
      tax: 1000,
      programs: [nj],
      expected: {},
      net: 0,
    },
    year,
  );
  const s = scenario("US-NJ", [50000, 1001]);
  s.filingUnit.adults[1].careFullTimeStudent = true;
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  care.deemedEarningsMonths = [1000, 0, 0, 0, undefined].map((actualEarnedIncome, n) => ({
    workerId: "adult-1",
    month: n + 1,
    reason: "student",
    actualEarnedIncome,
  }));
  i.filingUnit = s.filingUnit;
  assert.equal(i.federal.pass, "final");
  i.federal.lines.taxBeforeCredits = 2000;
  const r = calculate(i);
  assert.equal(r.status, "complete");
  assert.equal(r.value.returnLines[`credit:${nj}:applied`], 280);
  // Entering either possible monthly allocation gives the same match in the full comparison.
  for (const pay of [0, 1]) {
    care.deemedEarningsMonths[4].actualEarnedIncome = pay;
    assert.equal(result(s).credit(nj), 280);
  }
});

test("Maine needs the separate adult worksheet even when all federal dollars paid a Star 5 provider", () => {
  const s = scenario("US-ME", [50000]);
  s.filingUnit.dependents.push(child(24));
  s.filingUnit.dependentCare?.persons.push({
    personId: "child-24",
    ageAtCare: 24,
    incapableOfSelfCare: true,
    netExpenses: 0,
  });
  s.filingUnit.meCareProviderExpenses = { regular: 0, star5: 3000 };
  assert.ok(incomplete(s, column(s)).some(g => g.path === adult && g.reason.includes("/issues/700")));
  for (const g of golden.meSeparateWorksheet) {
    s.filingUnit.meAdultCareExpenses = g.bills;
    const r = result(s);
    assert.equal(r.credit(me), 525);
    assert.equal(r.credit(adult), g.credit);
    near(r.bar.tax.netYearlyTax, g.yearly, "yearly tax");
  }
});

test("NJ zero taxable and first-worker amounts leave the second W-2 open only below that worker's cap", () => {
  const s = scenario("US-NJ", [25000, 25000], 5, 0);
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  s.filingUnit.njTaxableCareBenefits = 0;
  s.filingUnit.njFirstWorkerExcludedCareBenefits = 0;
  delete care.excludedDependentCareBenefits;
  const bar = calculateHousehold(s, column(s)).results[0];
  const charges = bar.tax.lines.filter(l => l.id.startsWith("nj-"));
  assert.equal(charges.length, 4);
  assert.ok(charges.every(l => l.status === "missing" && l.reason.includes("/issues/700")));
  for (const g of golden.njJointPlan) {
    care.excludedDependentCareBenefits = g.excluded;
    const r = result(s);
    near(
      charges.reduce((sum, l) => sum + (r.tax(l.id) ?? NaN), 0),
      g.payroll,
      "NJ payroll",
    );
  }
  delete care.excludedDependentCareBenefits;
  s.filingUnit.adults[1].grossAnnualWages = 200000;
  s.filingUnit.njFirstWorkerExcludedCareBenefits = 1000;
  near(result(s).tax("nj-temporary-disability"), (26000 + 171100) * 0.0019, "fixed first W-2");
});

test("NJ zero taxable benefits leave Form 2441, Worksheet J and uncapped payroll unresolved", () => {
  const s = scenario("US-NJ", [62000]);
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  s.filingUnit.njTaxableCareBenefits = 0;
  delete care.excludedDependentCareBenefits;
  const bar = calculateHousehold(s, column(s)).results[0];
  assert.ok(
    incomplete(s, column(s)).some(g => g.path === "excludedDependentCareBenefits" && g.reason.includes("/issues/700")),
  );
  assert.equal(bar.tax.lines.find(l => l.id === "nj-family-leave")?.status, "missing");
  near(bar.tax.lines.find(l => l.id === "nj-unemployment")?.amount, 171.36, "capped unemployment");
  for (const g of golden.njExemptPlan) {
    care.excludedDependentCareBenefits = g.excluded;
    const r = result(s);
    assert.equal(r.income.federal.additionalLines.dependentCareCredit, g.federal);
    assert.equal(r.income.stateReturn.bases[0].taxableIncome, 59500);
    assert.equal(r.credit(nj), g.credit);
    near(r.tax("nj-temporary-disability"), g.disability, "disability");
    near(r.tax("nj-family-leave"), g.leave, "family leave");
    near(r.bar.tax.netYearlyTax, g.yearly, "yearly tax");
  }
  delete care.excludedDependentCareBenefits;
  s.filingUnit.njFirstWorkerExcludedCareBenefits = 1000;
  near(result(s).bar.tax.netYearlyTax, 6747, "sole W-2 establishes total");
  delete s.filingUnit.njFirstWorkerExcludedCareBenefits;
  s.filingUnit.adults[0].grossAnnualWages = 200000;
  assert.ok(incomplete(s, column(s)).some(g => g.path === "excludedDependentCareBenefits"));
  delete s.filingUnit.njTaxableCareBenefits;
  assert.equal(result(s).income.federal.additionalLines.dependentCareCredit, 600);
});

test("Part-year IT-216 reports the known state award and bounds the city's missing income share", () => {
  const s = scenario("US-NY", [25000], 3);
  const g = golden.nyPartYearBounds;
  s.filingUnit.nycCareResidence = { status: "part-year", cityTax: 100 };
  const gaps = incomplete(s, column(s)).filter(gap => gap.path === city);
  assert.ok(gaps.some(gap => gap.reason.includes(`Federal care credit with the standard deduction is $${g.federal}.`)));
  const [gap] = gaps;
  assert.ok(gap?.reason.includes(`NY state care credit $${g.state}. NYC care credit $${g.cityLow} to $${g.cityHigh}.`));
  for (const [share, award] of [
    [0, g.cityLow],
    [0.5, golden.nyCity.partYear],
    [1, g.cityHigh],
  ]) {
    s.filingUnit.nycCareResidence.residentIncomeShare = share;
    const r = result(s);
    assert.equal(r.income.federal.additionalLines.dependentCareCredit, g.federal);
    assert.equal(r.credit(ny), g.state);
    assert.equal(r.credit(city), award);
  }
  const rules = column(s).jurisdictions[0].incomeTax.credits;
  assert.ok(rules.status === "available");
  assert.match(String(rules.programs.find(p => p.id === city)?.params.eligibility), /part-year NYC resident/);
});

test("Standalone NJ uses filed zero, sole W-2, and saved nonreceipt when the exclusion is absent", () => {
  const i = stage("NJ", { careQualifyingPersons: 1, careNetExpenses: 3000, careEarnedIncomeLimit: 50000 });
  i.filingUnit.paScheduleDC = { qualifyingExpenses: [3000], receivedFederalCredit: true };
  i.filingUnit.njTaxableCareBenefits = 0;
  assert.equal(calculate(i).status, "incomplete");
  const award = () => {
    const c = calculate(i);
    assert.equal(c.status, "complete");
    return c.value.returnLines[`credit:${nj}:applied`];
  };
  i.filingUnit.paScheduleDC.receivedFederalCredit = false;
  assert.equal(award(), 0);
  i.filingUnit.paScheduleDC.receivedFederalCredit = true;
  i.filingUnit.njFirstWorkerExcludedCareBenefits = 1000;
  assert.equal(award(), 280);
  delete i.filingUnit.njFirstWorkerExcludedCareBenefits;
  i.federal.lines.additionalLines = { ...i.federal.lines.additionalLines, careExcludedBenefits: 0 };
  assert.equal(award(), 420);
});

test("NJ reconciles inconsistent sole-worker exclusions and unknown taxability", () => {
  const s = scenario("US-NJ", [62000]);
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  delete care.excludedDependentCareBenefits;
  s.filingUnit.njFirstWorkerExcludedCareBenefits = 1000;
  assert.ok(incomplete(s, column(s)).some(g => g.path === "nj-gross-income-wage-base"));
  s.filingUnit.njTaxableCareBenefits = 1001;
  assert.ok(incomplete(s, column(s)).some(g => g.path === "excludedDependentCareBenefits"));
  s.filingUnit.njTaxableCareBenefits = 1000;
  assert.equal(result(s).income.stateReturn.bases[0].taxableIncome, 60500);
  s.filingUnit.njFirstWorkerExcludedCareBenefits = 7501;
  assert.ok(incomplete(s, column(s)).some(g => g.path === "excludedDependentCareBenefits"));
});
