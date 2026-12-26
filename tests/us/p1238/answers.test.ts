import assert from "node:assert/strict";
import test from "node:test";
import { careBenefitAmounts, enterCareBenefits, wageEdit } from "../../../scripts/us/test-fixtures/ordinary-edits.ts";
import { examples, household } from "../../../scripts/us/test-fixtures/ordinary-households.ts";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import type { StateBaseInput } from "../../../src/us/contracts/stages.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { withheldJurisdictions } from "../../../src/us/publication/load.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import golden from "./golden.json" with { type: "json" };

const data = productionYear(2026);
const withheld = withheldJurisdictions(2026);
function strict(s: UsScenario, path: string) {
  const {
    results: [row],
  } = calculateHousehold(
    s,
    { ...data, jurisdictions: data.jurisdictions.filter(j => j.jurisdiction === s.home) },
    { requireExplicitAnswers: true },
  );
  assert.equal(row.incomeTax.status, "incomplete");
  assert.ok(
    row.incomeTax.gaps.some(g => g.path === path || g.reason.startsWith(`${path}:`)),
    JSON.stringify(row.incomeTax.gaps),
  );
}
function read(s: UsScenario, expected: number, label: RegExp, assumed = true) {
  const before = structuredClone(s);
  const estimate = topicEstimate({ scenario: s, chartMembers: [s.home] }, data, withheld);
  const row = estimate.states[0];
  assert.equal(row.status, "complete", JSON.stringify("questions" in row ? row.questions : []));
  assert.equal(row.netTax?.toFixed(2), expected.toFixed(2));
  const note = row.assumedAnswers.find(a => label.test(a.label));
  assert.equal(!!note, assumed);
  if (note) {
    assert.ok(estimate.chart[0].assumption?.includes(note.note));
    if (!note.control) assert.match(note.note, /not covered/i);
  }
  assert.deepEqual(s, before);
  return { note, estimate };
}

// Independent ledgers in docs/verification/2026/us/p1238.md.
for (const g of golden.arkansas)
  test(`Arkansas Single with ${g.children.length} children`, () => {
    const s = household([g.pay], [35], g.children);
    s.home = "US-AR";
    s.tenure = "renter";
    s.household = { annualTaxableSpending: 0, annualMiles: 0 };
    s.filingUnit.adults[0].annualHealthPremium = 0;
    strict(s, "filingUnit.arkansasHomeMaintenance");
    const { note } = read(s, g.total, /Arkansas home upkeep/);
    assert.match(note?.effective ?? "", /Single/);
    s.filingUnit.filingStatus = "head-of-household";
    const {
      results: [home],
    } = calculateHousehold(
      s,
      { ...data, jurisdictions: data.jurisdictions.filter(j => j.jurisdiction === s.home) },
      { typicalSeniorHomes: [s.home] },
    );
    assert.ok(!home.assumedAnswers?.some(a => a.label.includes("Arkansas home upkeep")));
    assert.equal(home.incomeTax.status, "complete");
    assert.equal(home.incomeTax.value.stateReturn.bases[0].filingStatus, "head-of-household");
  });

for (const g of golden.ohio)
  test(`Ohio ordinary premiums with ${g.pay.length} earners and a filed alternative`, () => {
    const s = household(g.pay, g.ages, g.children);
    s.home = "US-OH";
    s.tenure = "renter";
    s.household = { annualTaxableSpending: 0, annualMiles: 0 };
    s.filingUnit.ohPriorLumpSumRetirementCredit = false;
    Object.assign(s.filingUnit.adults[0], { annualHealthPremium: g.premium, healthPremiumTreatment: "after-tax" });
    if (s.filingUnit.adults[1]) s.filingUnit.adults[1].annualHealthPremium = 0;
    strict(s, "ohMedicalPremiums");
    const label = /Ohio medical/;
    read(s, g.total, label);
    s.filingUnit.ohMedicalPremiums = {
      withoutMedicareOrEmployerPlan: g.premium,
      federalEligibleLine1: g.premium,
      longTermCare: 0,
      includedInOtherMedical: 0,
    };
    read(s, g.line1, label, false);
    s.filingUnit.ohMedicalPremiums = { withoutMedicareOrEmployerPlan: 0, longTermCare: 0, includedInOtherMedical: 0 };
    read(s, g.total, label, false);
    delete s.filingUnit.ohMedicalPremiums;
    s.filingUnit.adults[0].annualHealthPremium = 0;
    s.household.annualUnreimbursedMedical = 2000;
    read(s, g.total, label);
  });

for (const g of golden.newMexico)
  test(`New Mexico $${g.medical} medical plus $${g.premium} after tax`, () => {
    const s = examples().retired;
    s.home = "US-NM";
    s.filingUnit.adults[0].grossAnnualWages = g.premium;
    s.nmCoveredQuarters = { "adult-1": g.premium ? 4 : 0 };
    s.household = { annualTaxableSpending: 0, annualMiles: 0, annualUnreimbursedMedical: g.medical };
    s.homeOverrides = { year: s.year, home: s.home, annualPropertyBill: g.bill, propertyReliefAlreadyIncluded: true };
    Object.assign(s.filingUnit.adults[0], {
      annualQualifyingPension: g.pension,
      annualHealthPremium: g.premium,
      healthPremiumTreatment: "after-tax",
      nmPension: "ordinary",
    });
    s.filingUnit.nmPitRc = { pensionBasis: 0, additionalHouseholdIncome: 0 };
    strict(s, "nmMedical");
    const label = /New Mexico qualifying medical/;
    const { note, estimate } = read(s, g.total, label);
    assert.equal(note?.control, "nmMedical");
    assert.ok(note.effective.includes(g.medical.toLocaleString("en-US")));
    const field = fieldsFor("Household", s, viewSchema.parse({}), estimate).find(f => f.id === note.control);
    assert.ok(field?.set);
    field.set("0");
    const beforeCredit = g.bill + (g.premium ? 85.5 : 0);
    read(s, beforeCredit, label, false);
    field.set("28000");
    read(s, beforeCredit - 2800, label, false);
    field.set("");
    read(s, g.total, label);
  });

function unclaimed(home: UsScenario["home"], wages: number) {
  const s = household([wages], [35], [5]);
  s.home = home;
  s.tenure = "renter";
  s.household = { annualTaxableSpending: 0, annualMiles: 0 };
  s.filingUnit.adults[0].annualHealthPremium = 0;
  const d = s.filingUnit.dependents[0];
  d.childTaxCreditQualifyingChild = d.eitcQualifyingChild = false;
  return s;
}

for (const [pay, total] of golden.alabama)
  test(`Alabama upkeep with an unclaimed child at ${pay}`, () => {
    const s = unclaimed("US-AL", pay);
    s.homeOverrides = { home: s.home, year: s.year, cityEffectivePercentOfGross: 0, countyEffectivePercentOfGross: 0 };
    strict(s, "filingUnit.alabamaHeadOfFamilyEligibility");
    read(s, total, /Alabama special Head of Family/);
  });

test("Ohio preserves a separate dependent exemption decision", () => {
  const s = unclaimed("US-OH", 60000);
  s.filingUnit.ohPriorLumpSumRetirementCredit = false;
  const label = /Ohio exemption/;
  strict(s, "ohDependentExemption");
  read(s, 11714.62, label);
  const d = s.filingUnit.dependents[0];
  d.ohDependentExemption = false;
  read(s, 11714.62, label, false);
  d.ohDependentExemption = true;
  const row = topicEstimate({ scenario: s }, data, withheld).states[0];
  assert.ok(row.netTax !== null && row.netTax < 11714.62);
  assert.ok(!row.assumedAnswers.some(a => label.test(a.label)));
});

for (const [rent, total, subsidized] of golden.vermont)
  test(`Vermont shared apartment at ${rent} per month`, () => {
    const s = unclaimed("US-VT", 0);
    s.household.monthlyQualifyingRent = rent;
    strict(s, "jurisdictionInputs.vtAnnualUnitNetRent");
    read(s, total, /Housing subsidy/);
    s.housingSubsidyStatus = "subsidized";
    read(s, subsidized, /Vermont rent/);
    s.homeOverrides = { home: s.home, year: s.year, vtAnnualUnitNetRent: 0 };
    read(s, 0, /Vermont rent/, false);
  });

for (const [bill, total] of golden.wyoming)
  test(`Wyoming applicant for ${bill}, either spouse`, () => {
    const s = household([0, 0], [40, 38], []);
    s.home = "US-WY";
    s.household = { annualTaxableSpending: 0, annualMiles: 0 };
    s.homeOverrides = { home: s.home, year: s.year, annualPropertyBill: bill, propertyReliefAlreadyIncluded: false };
    const label = /Wyoming property refund/;
    s.filingUnit.adults[0].eligibleSsn = false;
    strict(s, "filingUnit.adults");
    read(s, total, label);
    s.filingUnit.adults.reverse();
    read(s, total, label);
    s.filingUnit.adults[0].eligibleSsn = false;
    read(s, bill, label, false);
  });

for (const [bill, receipts, total, half] of golden.michigan)
  test(`Michigan assistance share of ${receipts}`, () => {
    const s = household([0], [70], []);
    s.home = "US-MI";
    s.household = { annualTaxableSpending: 0, annualMiles: 0, homeValue: 200000 };
    s.homeOverrides = {
      home: s.home,
      year: s.year,
      annualPropertyBill: bill,
      propertyReliefAlreadyIncluded: true,
      miHomesteadTaxableValueExcludingFarmland: 100000,
    };
    s.filingUnit.miOtherReceipts = receipts;
    const label = /Michigan public assistance/;
    read(s, total, label);
    s.filingUnit.miPublicAssistance = 0;
    read(s, total, label, false);
    s.filingUnit.miPublicAssistance = receipts / 2;
    read(s, half, label, false);
  });

for (const [pension, total, state] of golden.pennsylvania)
  test(`Pennsylvania local portion of ${pension}`, () => {
    const s = examples().retired;
    s.home = "US-PA";
    s.tenure = "renter";
    s.household = { annualTaxableSpending: 0, annualMiles: 0, monthlyQualifyingRent: 0 };
    const a = s.filingUnit.adults[0];
    a.annualQualifyingPension = pension;
    a.paPension = "taxable";
    const label = /PA locally taxable/;
    read(s, total, label);
    a.paLocalTaxablePension = 0;
    read(s, state, label, false);
    a.paLocalTaxablePension = pension;
    read(s, total, label, false);
  });

for (const [age, premium, medical, total, zero] of golden.oregon)
  test(`Oregon medical allocation with spouse age ${age}`, () => {
    const s = household([55000, 0], [70, age], []);
    s.home = "US-OR";
    s.household = { annualTaxableSpending: 0, annualMiles: 0, annualUnreimbursedMedical: medical };
    s.homeOverrides = {
      home: s.home,
      year: s.year,
      annualPropertyBill: 0,
      propertyReliefAlreadyIncluded: true,
      countyEffectivePercentOfGross: 0,
      cityEffectivePercentOfGross: 0,
    };
    const [a, b] = s.filingUnit.adults;
    a.orSevereDisability = b.orSevereDisability = false;
    a.annualHealthPremium = premium;
    a.healthPremiumTreatment = "after-tax";
    strict(s, "orMedical");
    const label = /Oregon medical/;
    const { estimate } = read(s, total, label);
    assert.equal(estimate.states[0].assumedAnswers.filter(a => label.test(a.label)).length, age === 68 ? 2 : 1);
    a.orMedical = 0;
    read(s, zero, label, false);
  });

for (const [wages, pension, total, qualified] of golden.nebraska)
  test(`Nebraska service and premiums with ${wages} wages`, () => {
    const s = household([wages], [70], []);
    s.home = "US-NE";
    s.tenure = "renter";
    s.household = { annualTaxableSpending: 0, annualMiles: 0, monthlyQualifyingRent: 0 };
    const a = s.filingUnit.adults[0];
    Object.assign(a, {
      annualQualifyingPension: pension,
      nePension: "ordinary",
      annualHealthPremium: 2000,
      healthPremiumTreatment: "after-tax",
    });
    const label = /retired Nebraska public safety/;
    strict(s, "neRetiredPublicSafety");
    read(s, total, label);
    a.neRetiredPublicSafety = false;
    read(s, total, label, false);
    a.neRetiredPublicSafety = true;
    read(s, qualified, /Nebraska Schedule I/);
    a.neEligibleHealthPremium = 0;
    read(s, total, /Nebraska Schedule I/, false);
  });

for (const [second, total, exempt] of golden.newJersey)
  test(`NJ excluded benefits with ${second} second wages`, () => {
    const s = household(second ? [130000, second] : [130000], [40, 38], [9]);
    s.home = "US-NJ";
    s.tenure = "renter";
    s.household = { annualTaxableSpending: 0, annualMiles: 0, monthlyQualifyingRent: 0 };
    const u = s.filingUnit;
    for (const a of u.adults) a.annualHealthPremium = 0;
    u.njTaxableRental = false;
    u.dependentCare = {
      persons: [{ personId: u.dependents[0].id, ageAtCare: 9, netExpenses: 0 }],
      excludedDependentCareBenefits: 3000,
    };
    strict(s, "nj-gross-income-wage-base");
    const label = /New Jersey employer-funded/;
    read(s, total, label);
    u.njTaxableCareBenefits = 0;
    read(s, exempt, label, false);
    if (second) {
      const allocation = /New Jersey care benefit allocation/;
      u.adults.reverse();
      read(s, exempt, allocation);
      u.njFirstWorkerExcludedCareBenefits = 0;
      read(s, exempt, allocation, false);
      u.njFirstWorkerExcludedCareBenefits = 3000;
      read(s, exempt + 12.75, allocation, false);
    }
  });

test("NJ needs no split when both workers have room for the full exclusion", () => {
  const s = household([12000, 12000], [40, 38], [9]);
  s.home = "US-NJ";
  const u = s.filingUnit;
  u.dependentCare = {
    persons: [{ personId: u.dependents[0].id, ageAtCare: 9, netExpenses: 0 }],
    excludedDependentCareBenefits: 3000,
  };
  u.njTaxableCareBenefits = 0;
  const row = () => topicEstimate({ scenario: s }, data, withheld).states[0];
  for (const tenure of ["owner", "renter"] as const) {
    s.tenure = tenure;
    delete u.njFirstWorkerExcludedCareBenefits;
    const both = row();
    assert.equal(both.status, "complete");
    // The unconfirmed rental triggers a retry. It still cannot make the split matter.
    assert.equal(
      both.assumedAnswers.some(a => a.control === "njTaxableRental"),
      tenure === "renter",
    );
    assert.ok(!both.assumedAnswers.some(a => /New Jersey (care benefit allocation|employer-funded)/.test(a.label)));
    for (const split of [0, 1500, 3000]) {
      u.njFirstWorkerExcludedCareBenefits = split;
      assert.equal(row().netTax, both.netTax);
    }
  }
});

for (const [pension, total] of golden.michiganCity)
  test(`Michigan state taxable and separate city classification at ${pension}`, () => {
    const s = household([0], [60], []);
    s.home = "US-MI";
    s.tenure = "renter";
    s.household = { annualTaxableSpending: 0, annualMiles: 0, monthlyQualifyingRent: 0 };
    const a = s.filingUnit.adults[0];
    a.annualQualifyingPension = pension;
    a.miPension = "taxable";
    const label = /Michigan city pension/;
    read(s, total, label);
    a.miCityQualifiedPension = true;
    read(s, total, label, false);
  });

test("Alabama federal head with an unmarried adult child and no dependency credit", () => {
  const g = golden.alabamaHead;
  const s = unclaimed("US-AL", g.pay);
  s.homeOverrides = { home: s.home, year: s.year, cityEffectivePercentOfGross: 0, countyEffectivePercentOfGross: 0 };
  s.filingUnit.filingStatus = "head-of-household";
  s.filingUnit.dependents[0].age = g.age;
  strict(s, "filingUnit.alabamaHeadOfFamilyEligibility");
  assert.match(read(s, g.total, /Alabama special/).note?.effective ?? "", /unmarried/);
});

test("Arkansas newborn lives at home since birth", () => {
  const g = golden.arkansasNewborn;
  const s = unclaimed("US-AR", 60000);
  Object.assign(s.filingUnit.dependents[0], {
    age: 0,
    monthsInHome: g.months,
    childTaxCreditQualifyingChild: true,
    eitcQualifyingChild: true,
  });
  strict(s, "filingUnit.arkansasNewbornResidence");
  assert.match(read(s, g.total, /Arkansas home/).note?.effective ?? "", /since birth/);
});

test("A partially taxable Pennsylvania distribution uses only its compensation portion", () => {
  const g = golden.paPartial;
  const s = examples().retired;
  s.home = "US-PA";
  s.tenure = "renter";
  s.household = { annualMiles: 0, annualTaxableSpending: 0, monthlyQualifyingRent: 0 };
  Object.assign(s.filingUnit.adults[0], {
    annualQualifyingPension: g.gross,
    paPension: "ordinary",
    paTaxablePension: g.taxable,
  });
  const label = /PA locally taxable/;
  assert.equal(read(s, g.total, label).note?.effective, "$15,750");
  s.filingUnit.adults[0].paLocalTaxablePension = 0;
  read(s, 484, label, false);
});

for (const { excluded, bill, total } of golden.california)
  test(`California Form 3506 Part IV with $${excluded} of employer benefits`, () => {
    const s = examples().family;
    s.household = { annualMiles: 0, annualTaxableSpending: 0 };
    for (const a of s.filingUnit.adults) a.annualHealthPremium = 0;
    if (bill === null) {
      s.tenure = "renter";
      s.household.monthlyQualifyingRent = 1500;
      s.filingUnit.caRenterEligible = true;
    } else
      s.homeOverrides = { home: s.home, year: s.year, annualPropertyBill: bill, propertyReliefAlreadyIncluded: true };
    enterCareBenefits(s, excluded);
    strict(s, "ca-dependent-care");
    const { note } = read(s, total, /California care benefit/);
    assert.match(note?.effective ?? "", /Form 3506 Part IV.*Form 2441 line 31/);
    replay(s, [s.home], "ca-dependent-care");
  });

test("California limits Part IV by federal net expenses and the remaining federal ceiling", () => {
  const year = { ...data, jurisdictions: data.jurisdictions.filter(j => j.jurisdiction === "US-CA") };
  for (const [first, second, federal, state] of [
    [12000, 12000, 45, 50],
    [40000, 30000, 35, 43],
    [60000, 40000, 35, 34],
  ])
    for (const tenure of ["renter", "owner"] as const)
      for (const count of [1, 2, 3])
        for (const excluded of careBenefitAmounts) {
          const s = household([first, second], [40, 38], [5, 9, 3].slice(0, count));
          s.tenure = tenure;
          for (const a of s.filingUnit.adults) a.annualHealthPremium = 0;
          enterCareBenefits(s, excluded);
          const [row] = calculateHousehold(s, year, { typicalSeniorHomes: [s.home] }).results;
          const at = JSON.stringify({ first, second, tenure, count, excluded });
          assert.equal(row.tax.status, "complete", at);
          assert.equal(row.incomeTax.status, "complete", at);
          const income = row.incomeTax.value;
          assert.equal(income.stateReturn.bases[0].additions, Math.max(0, excluded - 5000), at);
          const basis = count === 1 ? 0 : Math.max(0, 6000 - excluded);
          const tentative = Math.round((basis * federal) / 100);
          const lines = income.stateTaxes[0].returnLines;
          assert.equal(lines["credit:ca-dependent-care:entitlement"], Math.round((tentative * state) / 100), at);
          if (first === 12000) assert.equal(lines["credit:ca-dependent-care:applied"], 0, at);
          assert.equal(!!row.assumedAnswers?.some(a => a.note.includes("Form 3506")), count > 1 && excluded > 5000, at);
        }
});

test("California respects smaller net payments, zero and an explicit service location", () => {
  const s = examples().family;
  enterCareBenefits(s, 5001);
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  care.persons[0].netExpenses = care.persons[1].netExpenses = 0;
  const row = () => topicEstimate({ scenario: s }, data, withheld).states[0];
  const zero = row();
  assert.equal(zero.status, "complete");
  care.persons[0].netExpenses = 100;
  // $35 federal plus round($35 × 34%) = $12 in California.
  read(s, zero.netTax - 47, /California care benefit/);
  care.caServiceLocation = "outside-california";
  read(s, zero.netTax - 35, /California care benefit/, false);
  care.caServiceLocation = "mixed";
  assert.equal(row().status, "blank");
});

test("South Carolina assigns the care addition to the higher earner in either order", () => {
  const g = golden.southCarolina;
  const s = examples().family;
  s.home = "US-SC";
  s.tenure = "renter";
  s.household = { annualMiles: 0, annualTaxableSpending: 0, monthlyQualifyingRent: 0 };
  const u = s.filingUnit;
  for (const a of u.adults) a.annualHealthPremium = 0;
  u.dependentCare = {
    persons: [{ personId: "child-1", ageAtCare: 5, netExpenses: 0 }],
    excludedDependentCareBenefits: g.excluded,
  };
  strict(s, "scFirstSpouseCareWageAddition");
  const label = /South Carolina care/;
  assert.match(read(s, g.total, label).note?.effective ?? "", /Earner 1.*2,500/);
  u.scFirstSpouseCareWageAddition = 0;
  read(s, g.other, label, false);
  delete u.scFirstSpouseCareWageAddition;
  u.adults.reverse();
  assert.match(read(s, g.total, label).note?.effective ?? "", /Earner 2/);
  u.scFirstSpouseCareWageAddition = 0;
  read(s, g.total, label, false);
});

test("Massachusetts counts an unlisted care child once and respects the December age and release", () => {
  const s = household([0], [35], []);
  s.home = "US-MA";
  s.tenure = "renter";
  s.household = { annualMiles: 0, annualTaxableSpending: 0, monthlyQualifyingRent: 0 };
  const u = s.filingUnit;
  const g = golden.massachusetts;
  u.dependentCare = { persons: [{ personId: "other", ageAtCare: g.age, netExpenses: 1100 }] };
  u.nmPitRc = { custodialYearEndAges: { other: g.age } };
  const label = /Massachusetts child and family/;
  strict(s, "ma-child-family");
  read(s, g.total, label);
  u.dependentCare.persons[0].ageAtCare = 12;
  u.nmPitRc.custodialYearEndAges = { other: 13 };
  read(s, 0, label);
  u.nmPitRc.custodialYearEndAges = { other: 12 };
  read(s, g.total, label);
  u.maForm1 = { people: { other: { dependency: "released-to-other-parent" } } };
  read(s, 0, label, false);
});

test("MA names just the unanswered care question, leaving the other child and upkeep alone", () => {
  const s = household([61382], [39], [15, 5]);
  s.home = "US-MA";
  s.household = { annualMiles: 0, annualTaxableSpending: 0 };
  const u = s.filingUnit;
  u.adults[0].annualHealthPremium = 0;
  u.filingStatus = "head-of-household";
  u.dependentCare = { persons: [{ personId: "child-1", ageAtCare: 15, residenceTestMet: true, netExpenses: 0 }] };
  u.maForm1 = { filedCarePersonIds: ["child-1"] };
  const row = () => topicEstimate({ scenario: s }, data, withheld).states[0];
  const result = row();
  assert.equal(result.status, "complete");
  assert.deepEqual(
    result.assumedAnswers.map(a => [a.label, a.effective]),
    [["Massachusetts child and family credit for dependent 1", "no year-end incapacity"]],
  );
  u.dependentCare.persons[0].incapableOfSelfCare = false;
  assert.equal(row().netTax, result.netTax);
  assert.deepEqual(row().assumedAnswers, []);
  u.dependentCare.persons[0].incapableOfSelfCare = true;
  assert.equal(row().netTax, result.netTax - 440);
});

test("No extra Maine adult expenses and no early Oregon service match explicit zero", () => {
  for (const home of ["US-ME", "US-OR"] as const) {
    const s = home === "US-ME" ? examples().family : examples().retired;
    s.home = home;
    const u = s.filingUnit;
    if (home === "US-ME")
      u.dependentCare = {
        persons: [{ personId: "adult-2", ageAtCare: 38, netExpenses: 1100, incapableOfSelfCare: true }],
      };
    else Object.assign(u.adults[1], { annualQualifyingPension: 24000, orPension: "federal" });
    const label = home === "US-ME" ? /Maine adult/ : /Oregon service/;
    const assumed = topicEstimate({ scenario: s }, data, withheld).states[0];
    assert.equal(assumed.status, "complete");
    assert.ok(
      assumed.assumedAnswers.some(a => label.test(a.label)),
      home,
    );
    if (home === "US-ME") u.meAdultCareExpenses = [0];
    else u.adults[1].orPriorService = 0;
    read(s, assumed.netTax, label, false);
  }
});

test("New York applies the December age to an unlisted care recipient", () => {
  const s = examples().worker;
  s.home = "US-NY";
  // Isolate the state award from the weighted Yonkers surcharge.
  s.homeOverrides = { home: s.home, year: s.year, cityEffectivePercentOfGross: 0 };
  const u = s.filingUnit;
  u.adults[0].annualHealthPremium = 0;
  u.dependentCare = { persons: [{ personId: "other", ageAtCare: 12, netExpenses: 1100 }] };
  const label = /New York care recipient/;
  const row = () => topicEstimate({ scenario: s }, data, withheld).states[0];
  const estimated = row();
  assert.equal(estimated.status, "complete");
  assert.equal(estimated.assumedAnswers.find(a => label.test(a.label))?.effective, "12");
  u.dependentCare.persons[0].nyAgeAtYearEnd = 12;
  read(s, estimated.netTax, label, false);
  u.dependentCare.persons[0].nyAgeAtYearEnd = 13;
  // NY AGI $75,000 gives 55% - 60,000 × 0.00025 percentage points = 40%.
  read(s, estimated.netTax + golden.newYorkCare, label, false);
});

test("Wage-form dependents from birth through 18, with and without the credit", () => {
  const columns = ["US-AL", "US-AR", "US-MA", "US-MS", "US-OH"] as const;
  for (const filing of ["single", "head-of-household"])
    for (let age = 0; age <= 18; age++)
      for (const claimed of [false, true]) {
        const credit = age < 17 ? "childTaxCreditQualifyingChild-1" : "otherDependentCreditEligible-1";
        const s = wageEdit(examples().parent, {
          filing,
          "dependent-age-1": age,
          "months-1": age ? 12 : 2,
          [credit]: claimed,
        });
        const estimate = topicEstimate({ scenario: s, chartMembers: columns }, data, withheld);
        for (const r of estimate.states)
          assert.equal(r.status, "complete", JSON.stringify({ filing, age, claimed, state: r.jurisdiction }));
        if (age === 0) {
          const states = data.jurisdictions.filter(j => j.jurisdiction === "US-AR" || j.jurisdiction === "US-AL");
          const { results } = calculateHousehold(
            { ...s, home: "US-AR" },
            { ...data, jurisdictions: states },
            { typicalSeniorHomes: columns },
          );
          for (const { incomeTax } of results) {
            assert.equal(incomeTax.status, "complete");
            assert.equal(incomeTax.value.stateReturn.bases[0].filingStatus, filing);
          }
          const ar = estimate.states.find(r => r.jurisdiction === "US-AR");
          assert.ok(ar?.assumedAnswers.some(a => /since birth/.test(a.note)));
          if (filing === "head-of-household")
            assert.ok(
              estimate.states
                .find(r => r.jurisdiction === "US-AL")
                ?.assumedAnswers.some(a => /since birth/.test(a.note)),
            );
        }
      }
  const s = wageEdit(examples().parent, { "relationship-1": "other", "otherDependentCreditEligible-1": true });
  for (const home of ["US-AR", "US-AL"] as const) {
    s.home = home;
    strict(
      s,
      home === "US-AR" ? "filingUnit.arkansasQualifyingPerson" : "filingUnit.alabamaHeadOfFamilyQualifyingPerson",
    );
    const r = topicEstimate({ scenario: s }, data, withheld).states[0];
    assert.equal(r.status, "complete");
    assert.ok(r.assumedAnswers.some(a => /parent or relative/.test(a.note)));
  }
});

function replay(s: UsScenario, states: UsScenario["home"][], path?: string) {
  const year = { ...data, jurisdictions: data.jurisdictions.filter(j => states.includes(j.jurisdiction)) };
  const { quantities, results } = calculateHousehold(s, year, { typicalSeniorHomes: states });
  const clean = calculateHousehold(s, year, { requireExplicitAnswers: true }).results;
  const workers = quantities.workers;
  assert.equal(workers.status, "complete");
  const resolvedWorkers = workers.value;
  const options = { federalData: data.federal };
  const credits = createStateCreditCalculator(options);
  for (const [index, row] of results.entries()) {
    const { jurisdiction, incomeTax } = row;
    assert.equal(incomeTax.status, "complete", jurisdiction);
    const income = incomeTax.value;
    const base = income.stateReturn.bases[0];
    function filed(jurisdictionInputs: typeof row.inputs) {
      const input: StateBaseInput = {
        filingUnit: s.filingUnit,
        workers: resolvedWorkers,
        quantities,
        data: year.jurisdictions[index],
        jurisdictionInputs,
        elections: income.elections,
        pass: "final",
        federal: { pass: "final", lines: income.federal },
        federalCareSource: "filed",
        federalTaxSubtraction: base.federalTaxSubtraction,
      };
      const bases = calculateStateBase(input, options);
      if (bases.status === "incomplete") return bases;
      const schedule = calculateStateSchedule({ ...input, base });
      if (schedule.status === "incomplete") return schedule;
      const tax = credits({ ...input, base, schedule: schedule.value });
      if (tax.status === "incomplete") return tax;
      return { status: "complete" as const, bases: bases.value, tax: tax.value.netIncomeTax };
    }
    const result = filed(row.inputs);
    if (path) {
      assert.equal(result.status, "incomplete", jurisdiction);
      assert.ok(
        result.gaps.some(g => g.path === path),
        JSON.stringify(result.gaps),
      );
    }
    assert.deepEqual(result, filed(clean[index].inputs), jurisdiction);
    assert.deepEqual(row.inputs, clean[index].inputs, jurisdiction);
    assert.equal(row.inputs.visitorDefaults, undefined, jurisdiction);
    assert.equal(row.inputs.vtAnnualUnitNetRent, clean[index].inputs.vtAnnualUnitNetRent, jurisdiction);
  }
}

test("Filed replays of all 50 visitor columns match clean inputs", () => {
  const states = data.jurisdictions.map(j => j.jurisdiction).filter(j => !withheld.includes(j));
  assert.equal(states.length, 50);
  const s = examples().parent;
  s.filingUnit.adults[0].annualHealthPremium = 0;
  replay(s, states);
  const family = examples().family;
  const retired = examples().retired;
  replay(retired, states);
  retired.filingUnit.adults[0].socialSecurityBenefits = { gross: 20000, taxable: 8000 };
  replay(retired, states);
  replay(family, states);
  family.tenure = "renter";
  family.filingUnit.dependentCare = {
    persons: [{ personId: "child-1", ageAtCare: 5, netExpenses: 1100 }],
    excludedDependentCareBenefits: 7500,
  };
  replay(family, states);
});

test("Filed status, refund applicant and shared rental still need answers after estimation", () => {
  const s = examples().parent;
  s.home = "US-AR";
  s.filingUnit.adults[0].annualHealthPremium = 0;
  replay(s, [s.home], "filingUnit.arkansasHomeMaintenance");
  const al = unclaimed("US-AL", 60000);
  replay(al, [al.home], "filingUnit.alabamaHeadOfFamilyEligibility");
  const wy = household([0, 0], [37, 38], []);
  wy.home = "US-WY";
  wy.filingUnit.adults[0].eligibleSsn = false;
  wy.homeOverrides = { home: wy.home, year: wy.year, annualPropertyBill: 400, propertyReliefAlreadyIncluded: false };
  replay(wy, [wy.home], "filingUnit.adults");
  const vt = unclaimed("US-VT", 0);
  vt.filingUnit.adults[0].vtVeteran = false;
  vt.housingSubsidyStatus = "subsidized";
  vt.household.monthlyQualifyingRent = 1050;
  replay(vt, [vt.home], "jurisdictionInputs.vtAnnualUnitNetRent");
  vt.homeOverrides = { home: vt.home, year: vt.year, vtAnnualUnitNetRent: 0 };
  replay(vt, [vt.home]);
});
