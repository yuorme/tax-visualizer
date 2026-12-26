import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { withheldJurisdictions } from "../../../src/us/publication/load.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import golden from "./golden.json" with { type: "json" };
import { examples, household } from "./households.ts";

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
