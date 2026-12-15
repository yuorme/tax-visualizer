import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { child, complete, household, year } from "../p414-midwest/production.ts";
import golden from "./round1.json" with { type: "json" };

const data = (s: UsScenario) => ({ ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) });
const saved = (s: UsScenario) => parseScenario(JSON.parse(JSON.stringify(s)));
const local = { cityEffectivePercentOfGross: 0, countyEffectivePercentOfGross: 0 };
const actual = (s: UsScenario) => complete(s, data(s));
function scenario(home: "US-CA" | "US-OR", wage: number, age = 70, joint = false) {
  const s = household(home, {
    wages: joint ? [wage, 0] : [wage],
    status: joint ? "married-filing-jointly" : "single",
    adultAge: age,
    overrides: local,
  });
  for (const a of s.filingUnit.adults) Object.assign(a, { orSevereDisability: false, caSeniorHead: false });
  if (home === "US-CA") Object.assign(s.filingUnit, { caRenterEligible: true });
  return s;
}

// Keep the reported federal lines fixed while removing only the state facts under test.
function filed(s: UsScenario, ref: UsScenario = s) {
  const { income } = actual(ref);
  const { quantities, results } = calculateHousehold(s, data(s));
  assert.ok(quantities.workers.status === "complete");
  const inputs = results[0].inputs;
  const input = {
    data: data(s).jurisdictions[0],
    quantities,
    workers: quantities.workers.value,
    filingUnit: s.filingUnit,
    jurisdictionInputs: {
      ...inputs,
      propertyReliefAlreadyIncluded:
        s.homeOverrides?.propertyReliefAlreadyIncluded ?? inputs.propertyReliefAlreadyIncluded,
    },
    elections: income.elections,
    pass: "final" as const,
    federal: { pass: "final" as const, lines: income.federal },
    federalTaxSubtraction: income.stateReturn.bases[0].federalTaxSubtraction,
  };
  const bases = calculateStateBase(input, {
    federalData: year.federal,
    itemizedIncomeOrSalesTax: income.estimatedStateLocalIncomeTaxPaid.value,
  });
  if (bases.status === "incomplete") return bases;
  const base = bases.value[0];
  const schedule = calculateStateSchedule({ ...input, base });
  assert.ok(schedule.status === "complete");
  const unit = { base, schedule: schedule.value };
  return createStateCreditCalculator({ federalData: year.federal, selectedUnits: [unit] })({ ...input, ...unit });
}
function known(s: UsScenario, total?: number) {
  const r = actual(s);
  if (total !== undefined) assert.equal(r.bar.tax.netYearlyTax?.toFixed(2), total.toFixed(2));
  const restored = saved(s);
  assert.equal(actual(restored).bar.tax.netYearlyTax, r.bar.tax.netYearlyTax);
  const tax = filed(restored);
  if (tax.status !== "complete") assert.fail(JSON.stringify(tax.gaps));
  assert.equal(tax.value.netIncomeTax, r.income.stateTaxes[0].netIncomeTax);
  return r;
}
function missing(s: UsScenario, ref: UsScenario, path: string) {
  for (const input of [s, saved(s)]) {
    const result = calculateHousehold(input, data(input)).results[0];
    assert.equal(result.tax.eligibleForRanking, false, path);
    assert.ok(result.incomeTax.status === "incomplete" && result.incomeTax.gaps.some(g => g.path === path), path);
  }
  const tax = filed(saved(s), ref);
  assert.ok(tax.status === "incomplete" && tax.gaps.some(g => g.path === path), path);
}

test("CA before 65 needs a final bill for Proposition 19, including either spouse", () => {
  for (const age of [55, 60]) {
    const s = scenario("US-CA", 60000, age);
    s.tenure = "owner";
    assert.ok(s.homeOverrides);
    Object.assign(s.homeOverrides, { annualPropertyBill: 8000, propertyReliefAlreadyIncluded: false });
    const net = structuredClone(s);
    assert.ok(net.homeOverrides);
    Object.assign(net.homeOverrides, { annualPropertyBill: 1930, propertyReliefAlreadyIncluded: true });
    missing(s, net, "annualPropertyBill");
    known(net, golden.transfer);
  }
  const joint = scenario("US-CA", 60000, 40, true);
  joint.tenure = "owner";
  joint.filingUnit.adults[1].age = 55;
  for (let i = 0; i < 2; i++) {
    const income = calculateHousehold(joint, data(joint)).results[0].incomeTax;
    assert.ok(income.status === "incomplete" && income.gaps.some(g => g.path === "annualPropertyBill"));
    joint.filingUnit.adults.reverse();
  }
});
test("OR sighted certification is unknown on saved returns and either spouse can qualify", () => {
  const s = scenario("US-OR", 60000);
  const a = s.filingUnit.adults[0];
  known(s, golden.uncertified);
  a.orSevereDisability = true;
  known(s, golden.certified);
  const ref = structuredClone(s);
  delete a.orSevereDisability;
  missing(s, ref, "orSevereDisability");
  const couple = scenario("US-OR", 60000, 70, true);
  for (let i = 0; i < 2; i++) {
    const ref = structuredClone(couple);
    delete couple.filingUnit.adults[1].orSevereDisability;
    missing(couple, ref, "orSevereDisability");
    couple.filingUnit.adults[1].orSevereDisability = false;
    couple.filingUnit.adults.reverse();
  }
});
test("CA line 46 needs taxable rental and no homeowner exemption, saved and destination", () => {
  const s = scenario("US-CA", 50000, 65);
  Object.assign(s.household, { qualifyingRentMonths: 7, monthlyQualifyingRent: 1000 });
  known(s, golden.renter);
  const ref = structuredClone(s);
  delete s.filingUnit.caRenterEligible;
  missing(s, ref, "caRenterEligible");
  const field = fieldsFor("Household", s, viewSchema.parse({})).find(f => f.id === "caRenterEligible");
  assert.ok(field?.set);
  field.set("false");
  known(s, golden.disqualified);
  field.set("true");
  known(s, golden.renter);
  const or = scenario("US-OR", 50000);
  assert.ok(
    fieldsFor("Household", or, viewSchema.parse({ destination: "US-CA" })).some(f => f.id === "caRenterEligible"),
  );
});
test("OR 351 entered alone establishes expenses, explicit zero conflicts", () => {
  const s = scenario("US-OR", 45000, 66);
  s.filingUnit.adults[0].orMedical = 1400;
  assert.equal(known(s, golden.medical).income.stateReturn.bases[0].returnLines.specialMedical, 1400);
  const ref = structuredClone(s);
  ref.household.annualUnreimbursedMedical = 1400;
  known(ref, golden.medical);
  for (const expenses of [0, 1399]) {
    s.household.annualUnreimbursedMedical = expenses;
    missing(s, ref, "orMedical");
  }
});
test("OR invalid prior service cannot become an assumption", () => {
  const s = scenario("US-OR", 45000);
  Object.assign(s.filingUnit.adults[0], {
    annualQualifyingPension: 100,
    orPension: "federal",
    orPriorService: 3,
    orTotalService: 2,
  });
  const ref = structuredClone(s);
  ref.filingUnit.adults[0].orPriorService = 2;
  missing(s, ref, "orPriorService");
});
test("OR separate recipients allow code 351 and WFHDC, including on OR-A", () => {
  const s = household("US-OR", {
    status: "head-of-household",
    wages: [21640],
    overrides: local,
    adultAge: 66,
    dependents: [child(5)],
    entries: { annualUnreimbursedMedical: 1000 },
  });
  Object.assign(s.filingUnit.adults[0], { orMedical: 1000, orSevereDisability: false });
  s.filingUnit.dependentCare = {
    persons: [{ personId: "child-5", ageAtCare: 5, netExpenses: 1000 }],
    excludedDependentCareBenefits: 0,
  };
  assert.equal(known(s, golden.care).credit("or-working-family-dependent-care"), 730);
  s.filingUnit.adults[0].orMedical = 10000;
  s.household.annualUnreimbursedMedical = 10000;
  assert.equal(known(s).income.elections.state, "itemized");
});
for (const home of ["US-CA", "US-OR"] as const) {
  test(`${home} gross bill uses actual combined spread after itemization`, () => {
    const s = scenario(home, 200000);
    s.tenure = "owner";
    s.household.annualMortgageInterest = 50000;
    assert.ok(s.homeOverrides);
    Object.assign(s.homeOverrides, { annualPropertyBill: 16, propertyReliefAlreadyIncluded: false });
    const gross = known(s, home === "US-CA" ? golden.caGross : golden.orGross);
    s.homeOverrides.propertyReliefAlreadyIncluded = true;
    const totals = Array.from({ length: 17 }, (_, i) => {
      assert.ok(s.homeOverrides);
      s.homeOverrides.annualPropertyBill = i;
      return Number(actual(s).bar.tax.netYearlyTax);
    });
    assert.equal(gross.bar.tax.netYearlyTax, totals[16]);
    assert.equal((Math.max(...totals) - Math.min(...totals)).toFixed(2), "10.64");
  });
  test(`${home} filed pension classification below and above materiality`, () => {
    const s = scenario(home, 80000);
    const a = s.filingUnit.adults[0];
    a.annualQualifyingPension = 100;
    const ordinary = known(s, home === "US-CA" ? golden.caPension : golden.orPension);
    const ref = structuredClone(s);
    Object.assign(ref.filingUnit.adults[0], home === "US-CA" ? { caPension: "railroad" } : { orPension: "railroad" });
    assert.equal(
      ordinary.income.stateTaxes[0].netIncomeTax - actual(ref).income.stateTaxes[0].netIncomeTax,
      home === "US-CA" ? 8 : 9,
    );
    ref.filingUnit.adults[0].annualQualifyingPension = a.annualQualifyingPension = 20000;
    missing(s, ref, "annualQualifyingPension");
  });
}
test("CA filed credit order exhausts liability with either code 163 or line 46", () => {
  const s = scenario("US-CA", 30000);
  delete s.filingUnit.adults[0].caSeniorHead;
  known(s, golden.capped);
});
test("OR filed code 811 has at most five dollars left", () => {
  const s = scenario("US-OR", 7450);
  Object.assign(s.filingUnit.adults[0], { annualQualifyingPension: 15000, orPension: "ordinary" });
  const ordinary = known(s, golden.retirement);
  s.filingUnit.orRetirementHouseholdIncome = 22450;
  assert.equal(ordinary.income.stateTaxes[0].netIncomeTax - known(s).income.stateTaxes[0].netIncomeTax, 5);
});
test("OR filed medical allocations cannot use more than the remaining liability", () => {
  const s = scenario("US-OR", 15000, 66, true);
  s.household.annualUnreimbursedMedical = 3600;
  known(s, golden.split);
  for (const amount of [0, 1800, 3600]) {
    s.filingUnit.adults[0].orMedical = amount;
    s.filingUnit.adults[1].orMedical = 3600 - amount;
    known(s, golden.split);
  }
});
test("CA military cap tests federal AGI before removing taxable SSA", () => {
  const s = scenario("US-CA", 94151);
  const a = s.filingUnit.adults[0];
  Object.assign(a, {
    annualQualifyingPension: 30000,
    caPension: "military",
    socialSecurityBenefits: { gross: 1000, taxable: 850, nontaxable: 150 },
  });
  assert.equal(known(s).income.stateReturn.bases[0].subtractions, 850);
  a.grossAnnualWages--;
  assert.equal(known(s).income.stateReturn.bases[0].subtractions, 20850);
});

test("OR entered shares feed federal Schedule A once, net of premiums", () => {
  const s = scenario("US-OR", 75000, 70);
  const a = s.filingUnit.adults[0];
  Object.assign(a, { annualHealthPremium: 2000, healthPremiumTreatment: "after-tax", orMedical: 30000 });
  const derived = known(s);
  assert.equal(derived.income.elections.federal, "itemized-income-tax");
  s.household.annualUnreimbursedMedical = 28000;
  assert.equal(known(s).bar.tax.netYearlyTax, derived.bar.tax.netYearlyTax);
});

test("OR standard deduction checks the actual adult receiving care", () => {
  const s = scenario("US-OR", 10820, 66, true);
  const [one, two] = s.filingUnit.adults;
  two.grossAnnualWages = 10820;
  s.household.annualUnreimbursedMedical = 1000;
  one.orMedical = 1000;
  two.orMedical = 0;
  s.filingUnit.dependentCare = {
    persons: [{ personId: two.id, ageAtCare: 66, incapableOfSelfCare: true, netExpenses: 1000 }],
  };
  assert.equal(known(s).credit("or-working-family-dependent-care"), 550);
  one.orMedical = 0;
  two.orMedical = 1000;
  const ref = structuredClone(s);
  assert.ok(ref.filingUnit.dependentCare);
  ref.filingUnit.dependentCare.orCareAlsoClaimedAsMedical = false;
  missing(s, ref, "or-working-family-dependent-care");
  known(ref);
});

test("CA joint renters living apart with one exempt residence receive the single amount", () => {
  const s = scenario("US-CA", 90000, 65, true);
  s.filingUnit.caRenterEligible = "one-spouse";
  assert.equal(known(s).credit("ca-renter-credit"), 60);
  s.filingUnit.caRenterEligible = true;
  assert.equal(known(s).credit("ca-renter-credit"), 120);
});

test("CA and OR combined pension and gross bill uncertainties cannot each use the full allowance", () => {
  for (const home of ["US-CA", "US-OR"] as const) {
    const s = scenario(home, 80000);
    s.tenure = "owner";
    assert.ok(s.homeOverrides);
    Object.assign(s.homeOverrides, { annualPropertyBill: 10, propertyReliefAlreadyIncluded: false });
    known(s);
    s.filingUnit.adults[0].annualQualifyingPension = 100;
    const ref = structuredClone(s);
    assert.ok(ref.homeOverrides);
    ref.homeOverrides.propertyReliefAlreadyIncluded = true;
    missing(s, ref, "annualPropertyBill");
  }
});

test("Working-age launch assumptions stop at the transfer age even without a senior income box", () => {
  const s = scenario("US-CA", 60000, 35);
  s.seniorResidence = "launch-2026";
  s.tenure = "owner";
  assert.ok(s.homeOverrides);
  Object.assign(s.homeOverrides, { annualPropertyBill: 6000, propertyReliefAlreadyIncluded: false });
  assert.equal(known(s).tax("property"), 6000);
  s.filingUnit.adults[0].age = 55;
  const ref = structuredClone(s);
  assert.ok(ref.homeOverrides);
  ref.homeOverrides.propertyReliefAlreadyIncluded = true;
  missing(s, ref, "annualPropertyBill");
});
