import assert from "node:assert/strict";
import test from "node:test";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { childCareAward } from "../../../src/us/engine/state/credits/regions/ne/maine-care.ts";
import { input as creditInput } from "../p6c-sc/helpers.ts";
import { child, complete, household, incomplete, year } from "../p414-south-central/production.ts";
import golden from "./golden.json" with { type: "json" };

const ids = {
  NY: "ny-dependent-care-2026",
  NJ: "nj-child-dependent-care",
  VT: "vt-dependent-care",
  ME: "me-child-dependent-care",
} as const;
type State = keyof typeof ids;
function scenario(state: State, wages: number[], age: number, net: number, excluded = 0) {
  const s = household(`US-${state}`, {
    wages,
    status: wages.length === 1 ? "head-of-household" : "married-filing-jointly",
    dependents: [child(age)],
    tenure: "owner",
    overrides: { annualPropertyBill: 0, ...(state === "NJ" && { njEmbeddedRelief: 0 }) },
  });
  if (state === "VT") for (const adult of s.filingUnit.adults) adult.vtVeteran = false;
  s.filingUnit.dependentCare = {
    persons: [{ personId: `child-${age}`, ageAtCare: age, netExpenses: net, incapableOfSelfCare: age >= 18 }],
    excludedDependentCareBenefits: excluded,
  };
  return s;
}
type Scenario = ReturnType<typeof scenario>;
const column = (s: Scenario) => ({ ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) });
const result = (s: Scenario) => complete(s, column(s));
const reason = (s: Scenario, id: string) => {
  const gap = incomplete(s, column(s)).find(g => g.path === id);
  assert.ok(gap, id);
  assert.match(gap.reason, /issues\/700/);
  return gap.reason;
};
for (const state of ["NY", "NJ", "VT", "ME"] as const) {
  test(`${state} full-year care awards, income boundaries and wage treatment`, () => {
    for (const [wage, net, excluded, award] of golden[state]) {
      const s = scenario(state, [wage], state === "ME" ? 19 : 5, net, excluded);
      const r = result(s);
      assert.equal(r.line(`credit:${ids[state]}:applied`), award, String(wage));
      assert.equal(r.income.stateReturn.bases[0].additions, 0);
      if (state === "ME") assert.equal(r.line("credit:me-child-dependent-care:refundable:applied"), award);
      else
        assert.ok(r.income.stateTaxes[0].refundableCredits.some(c => c.programId === ids[state] && c.amount === award));
    }
  });
}

test("NY uses its five expense ceilings and the actual lower earner", () => {
  for (const [count, award] of golden.nyFamily) {
    const s = scenario("NY", [50000], 5, 10000);
    for (let i = 1; i < count; i++) {
      const d = child(5, { id: `extra-${i}` });
      s.filingUnit.dependents.push(d);
      s.filingUnit.dependentCare?.persons.push({ personId: d.id, ageAtCare: 5, netExpenses: 0 });
    }
    assert.equal(result(s).credit(ids.NY), award);
  }
  const s = scenario("NY", [49000, 1000], 5, 3000);
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  s.filingUnit.adults[1].careFullTimeStudent = true;
  care.deemedEarningsMonths = [{ workerId: "adult-1", month: 1, actualEarnedIncome: 0, reason: "student" }];
  assert.equal(result(s).credit(ids.NY), 463);
});

test("NY applies December age, incapacity, support, custody, residence and the claimant's dependency", () => {
  const s = scenario("NY", [50000], 13, 3000);
  const d = s.filingUnit.dependents[0];
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  const p = care.persons[0];
  p.ageAtCare = 12;
  assert.equal(result(s).credit(ids.NY), 0);
  p.incapableOfSelfCare = true;
  d.eligibleSsn = false;
  d.childTaxCreditQualifyingChild = false;
  assert.equal(result(s).credit(ids.NY), 1388);
  d.monthsInHome = 6;
  assert.equal(result(s).credit(ids.NY), 0);
  p.residenceTestMet = true;
  assert.equal(result(s).credit(ids.NY), 1388);
  d.providedOverHalfOwnSupport = true;
  assert.equal(result(s).credit(ids.NY), 0);
  d.providedOverHalfOwnSupport = false;
  s.filingUnit.adults[0].claimableAsDependent = true;
  const i = stage("NY", {});
  i.filingUnit = s.filingUnit;
  const denied = calculate(i);
  assert.equal(denied.status, "complete");
  assert.equal(denied.value.returnLines["credit:ny-dependent-care-2026:applied"], 0);
  const newborn = scenario("NY", [50000], 0, 3000);
  newborn.filingUnit.dependents[0].monthsInHome = 1;
  assert.equal(result(newborn).credit(ids.NY), 1388);
});

test("NYC city residency matters only for a positive rounded under-four allocation", () => {
  for (const [wage, amount] of [...golden.nyc, ...golden.nycPhaseout]) {
    const s = scenario("NY", [wage], 3, 3000);
    if (amount) assert.match(reason(s, "nyc-dependent-care-inventory"), new RegExp(`\\$${amount}\\.`));
    else assert.equal(result(s).credit("nyc-dependent-care-inventory"), 0);
  }
  assert.match(reason(scenario("NY", [28100], 3, 193), "nyc-dependent-care-inventory"), /\$29\./);
  const s = scenario("NY", [25000], 4, 3000);
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  care.persons[0].ageAtCare = 3;
  assert.equal(result(s).credit("nyc-dependent-care-inventory"), 0);
  s.filingUnit.dependents.push(child(1));
  care.persons.push({ personId: "child-1", ageAtCare: 1, netExpenses: 1000 });
  assert.match(reason(s, "nyc-dependent-care-inventory"), /\$394\./);
  care.persons[0].netExpenses = 886;
  care.persons[1].netExpenses = 117;
  assert.match(reason(s, "nyc-dependent-care-inventory"), /\$47\./);
  care.persons[1].netExpenses = 0.01;
  assert.equal(result(s).credit("nyc-dependent-care-inventory"), 0);
});

test("NY asks for an unlisted recipient's birthday only when it changes the award", () => {
  const s = scenario("NY", [50000], 13, 3000);
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  care.persons[0].personId = "released";
  care.persons[0].ageAtCare = 12;
  reason(s, ids.NY);
  care.persons[0].ageAtCare = 11;
  assert.equal(result(s).credit(ids.NY), 1388);
  s.filingUnit.paScheduleDC = { qualifyingExpenses: [3000], receivedFederalCredit: false };
  delete s.filingUnit.dependentCare;
  reason(s, ids.NY);
  s.filingUnit.adults[0].grossAnnualWages = 800000;
  assert.equal(result(s).credit(ids.NY), 0);
});

test("NJ needs plan facts on fully reimbursed care even with no federal claim", () => {
  const f = golden.njFsa;
  const s = scenario("NJ", [f.wages], 5, f.net, f.excluded);
  assert.equal(f.taxableWagesIfExcluded, f.wages);
  assert.equal(f.taxableWagesIfSalaryReduction, f.wages + f.excluded);
  assert.match(reason(s, "nj-gross-income-wage-base"), /salary reductions/);
  s.filingUnit.dependentCare = { persons: [], excludedDependentCareBenefits: 1 };
  reason(s, "nj-gross-income-wage-base");
});

test("NJ, VT and ME match federal line 11 after the federal liability limit", () => {
  const g = golden.jointAllowed;
  for (const state of ["NJ", "VT", "ME"] as const) {
    const s = scenario(state, g.wages, state === "ME" ? 19 : 5, 3000);
    const r = result(s);
    assert.equal(r.income.federal.additionalLines.careTentativeCredit, g.tentative);
    assert.equal(r.income.federal.additionalLines.dependentCareCredit, g.allowed);
    assert.equal(r.credit(ids[state]), g[state]);
  }
});

function stage(state: State, lines: Record<string, number>, taxable = 50000, tax = 1000) {
  const input = creditInput(
    {
      id: "worksheet",
      jurisdiction: `US-${state}`,
      income: 50000,
      taxable,
      tax,
      programs: [ids[state]],
      expected: {},
      net: 0,
    },
    year,
  );
  assert.equal(input.federal.pass, "final");
  return {
    ...input,
    federal: {
      pass: "final" as const,
      lines: { ...input.federal.lines, taxBeforeCredits: 2000, additionalLines: lines },
    },
  };
}
const calculate = createStateCreditCalculator({ federalData: year.federal });

test("NJ Worksheet J applies all five inclusive bands to NJ-1040 line 42", () => {
  for (const [taxable, credit] of golden.njBands) {
    const r = calculate(stage("NJ", { dependentCareCredit: 1001 }, taxable));
    assert.equal(r.status, "complete");
    assert.equal(r.value.returnLines["credit:nj-child-dependent-care:applied"], credit);
  }
});

test("Standalone federal matches accept filed lines, flag partial worksheets and honor nonreceipt", () => {
  for (const state of ["NJ", "VT", "ME"] as const) {
    for (const empty of [true, false]) {
      const i = stage(state, { careQualifyingPersons: 1 });
      if (empty) i.filingUnit.dependentCare = { persons: [] };
      const r = calculate(i);
      assert.equal(r.status, "incomplete");
      assert.equal(r.gaps[0].path, "dependentCare");
      const zero = calculate(stage(state, { dependentCareCredit: 0 }));
      assert.equal(zero.status, "complete");
      assert.equal(zero.value.returnLines[`credit:${ids[state]}:applied`], 0);
    }
    const i = stage(state, { dependentCareCredit: 100 });
    i.filingUnit.paScheduleDC = { receivedFederalCredit: false, qualifyingExpenses: [1000] };
    const r = calculate(i);
    assert.equal(r.status, "complete");
    assert.equal(r.value.returnLines[`credit:${ids[state]}:applied`], 0);
  }
  const amounts = calculate(stage("VT", { careTentativeCredit: 3000 }));
  assert.equal(amounts.status, "complete");
  assert.equal(amounts.value.returnLines["credit:vt-dependent-care:applied"], 1440);
  assert.equal(calculate(stage("NJ", { careQualifyingPersons: 1 }, 150001)).status, "complete");
});

test("ME regular and Star 5 columns round independently and split the refund at $500", () => {
  const input = stage("ME", { dependentCareCredit: 2100 }, 50000, 12);
  const rules = input.data.incomeTax.credits;
  assert.equal(rules.status, "available");
  for (const [fed, total, quality, award] of golden.meColumns)
    assert.equal(childCareAward(fed, total, quality, rules.programs[0].params), award);
  input.filingUnit.dependentCare = {
    persons: [{ personId: "adult-care", ageAtCare: 22, incapableOfSelfCare: true, netExpenses: 6000 }],
  };
  const r = calculate(input);
  assert.equal(r.status, "complete");
  assert.equal(r.value.returnLines["credit:me-child-dependent-care:nonrefundable:applied"], 12);
  assert.equal(r.value.returnLines["credit:me-child-dependent-care:refundable:applied"], 500);
  input.filingUnit.dependentCare.persons[0].ageAtCare = 5;
  const bounded = calculate(input);
  assert.equal(bounded.status, "complete");
  assert.equal(bounded.value.returnLines["credit:me-child-dependent-care:applied"], 512);
  const rounded = stage("ME", { dependentCareCredit: 2 });
  rounded.filingUnit.dependentCare = { persons: [{ personId: "child", ageAtCare: 5, netExpenses: 4 }] };
  assert.equal(calculate(rounded).status, "incomplete");
});

test("ME prices regular expenses and requests only material provider and adult service facts", () => {
  const s = scenario("ME", [50000], 5, 3000);
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  assert.match(reason(s, ids.ME), /\$263 to \$525\./);
  care.caServiceLocation = "california";
  assert.equal(result(s).credit(ids.ME), 263);
  delete care.caServiceLocation;
  care.persons[0].netExpenses = [{ serviceMonth: 2, qualifiedDcFacility: true, amountPaid: 3000 }];
  assert.equal(result(s).credit(ids.ME), 263);
  care.persons[0].netExpenses = 0;
  assert.equal(result(s).credit(ids.ME), 0);
  const adult = scenario("ME", [50000], 21, 3000);
  adult.filingUnit.meAdultCareExpenses = [];
  assert.equal(result(adult).credit(ids.ME), 263);
  delete adult.filingUnit.meAdultCareExpenses;
  const claim = adult.filingUnit.dependentCare;
  assert.ok(claim);
  claim.persons[0].ageAtCare = 20;
  claim.persons[0].netExpenses = 4000;
  assert.match(reason(adult, "me-adult-dependent-care"), /\$263\./);
  claim.excludedDependentCareBenefits = 2000;
  assert.match(reason(adult, "me-adult-dependent-care"), /\$263\./);
  adult.filingUnit.dependents[0].age = 20;
  assert.equal(result(adult).credit("me-adult-dependent-care"), 0);
  adult.filingUnit.dependents[0].age = 21;
  claim.persons[0].residenceTestMet = false;
  assert.equal(result(adult).credit("me-adult-dependent-care"), 0);
});

test("NY counts resident qualifying children without bills and bounds standalone expense lines", () => {
  const s = scenario("NY", [50000], 5, 6000);
  s.filingUnit.dependents.push(child(10));
  assert.equal(result(s).credit(ids.NY), 2775);
  s.filingUnit.dependents[1].monthsInHome = 5;
  assert.equal(result(s).credit(ids.NY), 1388);
  s.filingUnit.dependents[1].monthsInHome = 6;
  assert.equal(result(s).credit(ids.NY), 1388);
  Object.assign(s.filingUnit.dependents[1], {
    monthsInHome: 12,
    eitcQualifyingChild: false,
    childTaxCreditQualifyingChild: false,
    otherDependentCreditEligible: false,
  });
  assert.equal(result(s).credit(ids.NY), 1388);
  const partial = calculate(stage("NY", { careQualifyingPersons: 1, dependentCareCredit: 0 }));
  assert.equal(partial.status, "incomplete");
  const known = calculate(stage("NY", { careNetExpenses: 0 }));
  assert.equal(known.status, "complete");
  assert.equal(known.value.returnLines["credit:ny-dependent-care-2026:applied"], 0);
});

test("IT-216 uses NY AGI and the filed qualifying-person count", () => {
  const g = golden.nyDistinctAgi;
  const i = stage("NY", {});
  assert.equal(i.federal.lines.adjustedGrossIncome, g.federal);
  i.base.adjustedGrossIncome = g.state;
  i.filingUnit = scenario("NY", [50000], 5, 3000).filingUnit;
  const r = calculate(i);
  assert.equal(r.status, "complete");
  assert.equal(r.value.returnLines["credit:ny-dependent-care-2026:applied"], g.award);
  const filed = stage("NY", { careNetExpenses: 6000, careQualifyingPersons: 1 });
  filed.base.adjustedGrossIncome = 758000;
  const zero = calculate(filed);
  assert.equal(zero.status, "complete");
  assert.equal(zero.value.returnLines["credit:ny-dependent-care-2026:applied"], 0);
  filed.federal.lines.additionalLines.careQualifyingPersons = 2;
  assert.equal(calculate(filed).status, "incomplete");
});

test("NYC excludes a released child and an incapable adult from its under-four share", () => {
  const g = golden.nyReleasedChild;
  const s = scenario("NY", [25000], 2, 3000);
  s.filingUnit.dependents = [child(10)];
  const r = result(s);
  assert.equal(r.credit(ids.NY), g.state);
  assert.equal(r.credit("nyc-dependent-care-inventory"), g.city);
  const adult = result(scenario("NY", [20000], 25, 3000));
  assert.equal(adult.credit(ids.NY), 1613);
  assert.equal(adult.credit("nyc-dependent-care-inventory"), 0);
});

test("NYC counts an under-four dependent claimed for CTC or ODC, including after a sibling's release", () => {
  const s = scenario("NY", [25000], 2, 3000);
  const released = s.filingUnit.dependents[0];
  Object.assign(released, {
    eitcQualifyingChild: true,
    childTaxCreditQualifyingChild: false,
    otherDependentCreditEligible: false,
  });
  const r = result(s);
  assert.equal(r.credit(ids.NY), golden.nyReleasedChild.state);
  assert.equal(r.credit("nyc-dependent-care-inventory"), golden.nyReleasedChild.city);

  // Both bills qualify for the state and its $6,000 cap. Only the second goes in the city numerator.
  s.filingUnit.dependents.push(
    child(3, { eligibleSsn: false, childTaxCreditQualifyingChild: false, otherDependentCreditEligible: true }),
  );
  s.filingUnit.dependentCare?.persons.push({ personId: "child-3", ageAtCare: 3, netExpenses: 3000 });
  assert.match(reason(s, "nyc-dependent-care-inventory"), /\$1181\./);
});

test("NY uses actual earnings for an incapable spouse under either federal month election", () => {
  const g = golden.nyIncapableSpouse;
  const s = scenario("NY", [24000, 1000], 5, 3000);
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  care.persons.push({ personId: "adult-1", ageAtCare: 40, incapableOfSelfCare: true, netExpenses: 0 });
  for (const length of [0, 12]) {
    care.deemedEarningsMonths = Array.from({ length }, (_, i) => ({
      workerId: "adult-1",
      month: i + 1,
      reason: "incapable",
      actualEarnedIncome: i === 0 ? 1000 : 0,
    }));
    const r = result(s);
    assert.equal(r.income.federal.additionalLines.dependentCareCredit, g.federal);
    assert.equal(r.credit(ids.NY), g.state);
    assert.equal(r.bar.tax.netYearlyTax?.toFixed(2), g.netTax.toFixed(2));
  }
  s.filingUnit.adults[1].grossAnnualWages = 0;
  for (const month of care.deemedEarningsMonths ?? []) month.actualEarnedIncome = 0;
  assert.equal(result(s).credit(ids.NY), 0);
});

test("NY applies the federal excluded-benefits ceiling", () => {
  const s = scenario("NY", [50000], 5, 3000, 7501);
  assert.ok(
    incomplete(s, column(s)).some(g => g.path === "excludedDependentCareBenefits" && g.reason.includes("/issues/667")),
  );
});

test("NJ requests plan funding from a standalone federal exclusion even with zero Worksheet J", () => {
  const base = (income: number, excluded?: number) => {
    const i = creditInput(
      {
        id: "NJ wages",
        jurisdiction: "US-NJ",
        status: "head-of-household",
        income,
        childAges: [5],
        tax: 0,
        expected: {},
        net: 0,
      },
      year,
    );
    assert.equal(i.federal.pass, "final");
    i.federal.lines.additionalLines = {
      dependentCareCredit: 0,
      ...(excluded !== undefined && { careExcludedBenefits: excluded }),
    };
    return calculateStateBase(
      {
        ...i,
        jurisdictionInputs: { ...i.jurisdictionInputs, njEmbeddedRelief: 0 },
        pass: "final",
        federal: i.federal,
        federalTaxSubtraction: 0,
        elections: { ...i.elections, state: "no-deduction" },
      },
      { federalData: year.federal },
    );
  };
  const f = golden.njFsa;
  const unknown = base(f.wages, f.excluded);
  assert.equal(unknown.status, "incomplete");
  assert.equal(unknown.gaps[0].path, "nj-gross-income-wage-base");
  assert.match(unknown.gaps[0].reason, /issues\/700/);
  for (const [wages, taxable] of [
    [f.taxableWagesIfExcluded, 47500],
    [f.taxableWagesIfSalaryReduction, 55000],
  ]) {
    const r = base(wages);
    assert.equal(r.status, "complete");
    assert.equal(r.value[0].taxableIncome, taxable);
  }
});

test("Maine bounds standalone adult bills independently of a zero federal award", () => {
  const g = golden.meFiledAdult;
  const i = creditInput(
    {
      id: "Filed adult",
      jurisdiction: "US-ME",
      status: "head-of-household",
      income: g.agi,
      childAges: [24],
      childrenQualify: false,
      childOtherDependents: [true],
      programs: [ids.ME, "me-adult-dependent-care"],
      tax: 0,
      expected: {},
      net: 0,
    },
    year,
  );
  assert.equal(i.federal.pass, "final");
  const lines = { careQualifyingPersons: 1, careNetExpenses: g.net, careExpenseBasis: g.basis, dependentCareCredit: 0 };
  i.federal.lines.additionalLines = lines;
  const r = calculate(i);
  assert.equal(r.status, "incomplete");
  assert.equal(r.gaps[0].path, "me-adult-dependent-care");
  assert.ok(r.gaps[0].reason.includes(`$${g.maximum}.`));
  assert.match(r.gaps[0].reason, /issues\/700/);
  lines.careNetExpenses = g.basis;
  assert.equal(calculate(i).status, "complete");
  Object.assign(lines, { careExpenseBasis: 0, careExcludedBenefits: 0 });
  assert.equal(calculate(i).status, "complete");
  i.federal.lines.additionalLines = { careQualifyingPersons: 1, dependentCareCredit: 0 };
  assert.equal(calculate(i).status, "incomplete");

  // $8,500 of adult day care less $7,500 reimbursed can leave $1,000 unused on federal line 3.
  const excluded = { careExcludedBenefits: 7500, careExpenseBasis: 0, dependentCareCredit: 0 };
  i.federal.lines.additionalLines = excluded;
  const missing = calculate(i);
  assert.equal(missing.status, "incomplete");
  assert.equal(missing.gaps[0].path, "me-adult-dependent-care");
  assert.match(missing.gaps[0].reason, /issues\/700/);
  i.federal.lines.additionalLines = { ...excluded, careNetExpenses: 1000, careQualifyingPersons: 1 };
  const possible = calculate(i);
  assert.equal(possible.status, "incomplete");
  assert.equal(possible.gaps[0].path, "me-adult-dependent-care");
  assert.ok(possible.gaps[0].reason.includes(`$${g.maximum}.`));
  i.federal.lines.additionalLines = { ...excluded, careNetExpenses: 0 };
  const reimbursed = calculate(i);
  assert.equal(reimbursed.status, "complete");
  assert.equal(reimbursed.value.returnLines["credit:me-adult-dependent-care:applied"], 0);
});

test("Maine uses service age for Star 5 and all federal recipients for Form 2441 line 3", () => {
  const rules = year.jurisdictions.find(state => state.jurisdiction === "US-ME")?.incomeTax.credits;
  assert.ok(rules?.status === "available");
  const age = rules.programs.find(rule => rule.id === ids.ME)?.params["quality-care-age-under"];
  assert.ok(age && typeof age === "object" && "status" in age && age.status === "available");
  assert.equal(age.evidence.estimated, true);
  assert.match(age.evidence.derivation ?? "", /issues\/700/);
  assert.equal(result(scenario("ME", [50000], 18, 3000)).credit(ids.ME), 263);
  // Both recipients count on line 3, even though the lower spouse's earnings reduce line 6.
  const s = scenario("ME", [49000, 1000], 24, 6000);
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  s.filingUnit.dependents.push(child(5));
  care.persons.push({ personId: "child-5", ageAtCare: 5, netExpenses: 0 });
  assert.match(reason(s, "me-adult-dependent-care"), /issues\/700/);
  s.filingUnit.meAdultCareExpenses = [];
  assert.equal(result(s).credit("me-adult-dependent-care"), 0);
});

test("The $20,000 NJ, VT and ME awards use line 11 under the elected Schedule A", () => {
  for (const [state, age, deduction, tax] of [
    ["NJ", 5, 160.5, 2025],
    ["VT", 5, 0, 2049],
    ["ME", 19, 100, 2037],
  ] as const) {
    const r = result(scenario(state, [20000], age, 3000));
    assert.equal(r.income.federal.deduction, deduction);
    assert.equal(r.income.federal.taxBeforeCredits, tax);
    assert.equal(r.income.federal.additionalLines.dependentCareCredit, 1410);
  }
});

test("Maine includes the first dollar at each rounded share for large provider bills", () => {
  const g = golden.meLargeBill;
  const i = stage("ME", { dependentCareCredit: g.federal });
  i.filingUnit.dependentCare = {
    persons: [
      { personId: "young", ageAtCare: 5, netExpenses: g.possibleQuality },
      { personId: "adult", ageAtCare: 18, incapableOfSelfCare: true, netExpenses: g.regular },
    ],
  };
  const r = calculate(i);
  assert.equal(r.status, "incomplete");
  assert.ok(r.gaps[0].reason.includes(`$${g.minimum} to $${g.maximum}.`));
});

test("State matches use actual or bounded earnings, residence, service age and self-support", () => {
  for (const state of ["VT", "NJ", "ME"] as const) {
    const s = scenario(state, [49000, 1000], 13, 3000);
    const care = s.filingUnit.dependentCare;
    assert.ok(care);
    care.caServiceLocation = "california";
    const p = care.persons[0];
    assert.equal(result(s).credit(ids[state]), 0);
    p.ageAtCare = 12;
    assert.equal(result(s).credit(ids[state]), state === "VT" ? 252 : state === "NJ" ? 140 : 88);
    p.residenceTestMet = false;
    assert.equal(result(s).credit(ids[state]), 0);
    p.residenceTestMet = true;
    s.filingUnit.dependents[0].childTaxCreditQualifyingChild = false;
    s.filingUnit.dependents[0].providedOverHalfOwnSupport = true;
    assert.equal(result(s).credit(ids[state]), 0);
    s.filingUnit.dependents[0].providedOverHalfOwnSupport = false;
    s.filingUnit.adults[1].grossAnnualWages = 0;
    s.filingUnit.adults[1].careFullTimeStudent = true;
    assert.ok(incomplete(s, column(s)).some(g => g.path === "deemedEarningsMonths"));
    p.netExpenses = 1000;
    assert.equal(result(s).credit(ids[state]), state === "VT" ? 252 : state === "NJ" ? 140 : 88);
    care.excludedDependentCareBenefits = 7501;
    assert.ok(incomplete(s, column(s)).some(g => g.reason.includes("/issues/667")));
  }
});

test("A deciding zero Form 2441 line suffices for the three filed matches", () => {
  for (const state of ["NJ", "VT", "ME"] as const) {
    for (const key of ["careQualifyingPersons", "careNetExpenses", "careExpenseBasis", "careEarnedIncomeLimit"]) {
      const r = calculate(stage(state, { [key]: 0 }));
      assert.equal(r.status, "complete");
      assert.equal(r.value.returnLines[`credit:${ids[state]}:applied`], 0);
    }
  }
});

test("Maine bounds unused adult bills by service category, federal rate and adult count", () => {
  const s = scenario("ME", [75001], 21, 7000);
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  assert.match(reason(s, "me-adult-dependent-care"), /\$255\./);
  s.filingUnit.dependents.push(child(30));
  care.persons.push({ personId: "child-30", ageAtCare: 30, netExpenses: 6000, incapableOfSelfCare: true });
  assert.match(reason(s, "me-adult-dependent-care"), /\$510\./);
  s.filingUnit.adults[0].grossAnnualWages = 17001;
  assert.match(reason(s, "me-adult-dependent-care"), /\$720\./);
  s.filingUnit.adults[0].grossAnnualWages = 300000;
  assert.match(reason(s, "me-adult-dependent-care"), /\$300\./);
});

test("Maine can establish a zero adult worksheet from an empty declaration without federal parameters", () => {
  const i = stage("ME", { careExpenseBasis: 3000 });
  i.filingUnit.dependentCare = {
    persons: [{ personId: "recipient", ageAtCare: 24, incapableOfSelfCare: true, netExpenses: 3000 }],
  };
  const all = year.jurisdictions.find(j => j.jurisdiction === "US-ME")?.incomeTax.credits;
  assert.ok(all?.status === "available");
  i.data.incomeTax.credits = { ...all, programs: all.programs.filter(p => p.id === "me-adult-dependent-care") };
  const missing = createStateCreditCalculator()(i);
  assert.equal(missing.status, "incomplete");
  assert.equal(missing.gaps[0].path, "me-adult-dependent-care");
  i.filingUnit.meAdultCareExpenses = [];
  const r = createStateCreditCalculator()(i);
  assert.equal(r.status, "complete");
  assert.equal(r.value.returnLines["credit:me-adult-dependent-care:applied"], 0);
});
