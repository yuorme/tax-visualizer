import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { ohioLocalReturn } from "../../../src/us/engine/state/base/regions/mw/ohio.ts";
import { calculateStateCredits } from "../../../src/us/engine/state/credits/index.ts";
import { input as creditInput } from "../p6c-mw/helpers.ts";
import { child, complete, household, year } from "../p414-midwest/production.ts";
import golden from "./golden.json" with { type: "json" };

const column = year.jurisdictions.find(j => j.jurisdiction === "US-OH");
assert.ok(column);
const ohio = column;
const data = { ...year, jurisdictions: [ohio] };
const zero = { cityEffectivePercentOfGross: 0, countyEffectivePercentOfGross: 0 };
function single(wages: number) {
  return household("US-OH", { wages: [wages], overrides: zero });
}
function gap(scenario: UsScenario, key: string) {
  const [bar] = calculateHousehold(scenario, data).results;
  assert.equal(bar.incomeTax.status, "incomplete");
  assert.ok(
    bar.incomeTax.gaps.some(g => g.path === key || g.reason.includes(key)),
    JSON.stringify(bar.incomeTax.gaps),
  );
  assert.equal(bar.tax.eligibleForRanking, false);
}

test("Athens 1% filed district return reaches the federal table boundary", () => {
  const result = complete(
    household("US-OH", {
      wages: [100003],
      tenure: "owner",
      entries: { annualMortgageInterest: 19690 },
      overrides: {
        annualPropertyBill: 2000,
        ohSchoolDistrict: { base: "earned", ratePercent: 1 },
        cityEffectivePercentOfGross: 0,
      },
    }),
    data,
  );
  assert.equal(result.tax("county-income"), golden.athens.district);
  assert.equal(result.income.estimatedStateLocalIncomeTaxPaid.value, golden.athens.payment);
  assert.equal(result.income.federal.taxableIncome, golden.athens.taxable);
  assert.equal(result.income.federal.regularIncomeTax, golden.athens.federal);
});

test("City, earned and traditional returns distinguish gross, Medicare, W-2 wages and pensions", () => {
  for (const base of ["traditional", "earned"] as const) {
    const scenario = household("US-OH", {
      wages: [100050],
      overrides: {
        ohSchoolDistrict: { base, ratePercent: 1 },
        ohMunicipalRatePercent: 1,
        ohMunicipalBase: { kind: "qualifying-wages" },
      },
    });
    Object.assign(scenario.filingUnit.adults[0], {
      annualHealthPremium: 1000,
      traditional401kAnnual: 5000,
      annualQualifyingPension: 3000,
      ohRetirementIncome: 3000,
    });
    scenario.filingUnit.ohPriorLumpSumRetirementCredit = false;
    const result = complete(scenario, data);
    assert.equal(result.tax("county-income"), golden.wagesAndPension[base]);
    assert.equal(result.tax("city-income"), golden.wagesAndPension.municipal);
    assert.equal(result.tax("state-income"), golden.wagesAndPension.state);
    assert.equal(
      result.income.estimatedStateLocalIncomeTaxPaid.value,
      golden.wagesAndPension[base] + golden.wagesAndPension.municipal + golden.wagesAndPension.state,
    );
  }
});

test("Decimal half and the eighteenth birthday on the municipal return", () => {
  const scenario = household("US-OH", {
    wages: [20500],
    overrides: {
      ohSchoolDistrict: { base: "earned", ratePercent: 0.7 },
      ohMunicipalRatePercent: 0.7,
      ohMunicipalBase: { kind: "qualifying-wages" },
    },
  });
  const adult = scenario.filingUnit.adults[0];
  let result = complete(scenario, data);
  assert.equal(result.tax("county-income"), golden.halfDollar);
  assert.equal(result.tax("city-income"), golden.halfDollar);
  adult.age = 17;
  assert.equal(complete(scenario, data).tax("city-income"), 0);
  adult.age = 18;
  gap(scenario, "ohAdultMunicipalWages");
  adult.ohAdultMunicipalWages = 1000;
  result = complete(scenario, data);
  assert.equal(result.tax("city-income"), 7);
  adult.januaryFirstBirthday = true;
  assert.equal(complete(scenario, data).tax("city-income"), 144);
  assert.throws(() =>
    parseScenario({ ...scenario, homeOverrides: { ...scenario.homeOverrides, countyEffectivePercentOfGross: 0 } }),
  );
  assert.throws(() =>
    parseScenario({ ...scenario, homeOverrides: { ...scenario.homeOverrides, cityEffectivePercentOfGross: 0 } }),
  );
});

test("An exemption allowable on another Ohio return removes the exemption and the associated credit", () => {
  for (const [wages, ordinary, claimable, ordinaryCredit] of [
    [41000, golden.claimable.ordinary, golden.claimable.claimable, 0],
    [29000, golden.claimable.ordinaryLow, golden.claimable.claimableLow, 20],
  ]) {
    const scenario = single(wages);
    scenario.filingUnit.adults[0].age = 19;
    const first = complete(scenario, data);
    assert.equal(first.tax("state-income"), ordinary);
    assert.equal(first.credit("oh-exemption-credit"), ordinaryCredit);
    scenario.filingUnit.adults[0].claimableAsDependent = true;
    gap(scenario, "ohExemptionAllowableToAnother");
    scenario.filingUnit.adults[0].ohExemptionAllowableToAnother = false;
    assert.equal(complete(scenario, data).tax("state-income"), ordinary);
    assert.equal(complete(scenario, data).credit("oh-exemption-credit"), ordinaryCredit);
    scenario.filingUnit.adults[0].ohExemptionAllowableToAnother = true;
    const second = complete(scenario, data);
    assert.equal(second.income.stateReturn.bases[0].exemptions, 0);
    assert.equal(second.credit("oh-exemption-credit"), 0);
    assert.equal(second.tax("state-income"), claimable);
  }
  const low = single(5000);
  low.filingUnit.adults[0].age = 19;
  low.filingUnit.adults[0].claimableAsDependent = true;
  gap(low, "claimableAsDependent");
});

test("Medical worksheet lines 1 and 2 bypass the floor once, and resident MAGI caps earned SDIT", () => {
  const scenario = household("US-OH", {
    wages: [41000],
    entries: { annualUnreimbursedMedical: 400 },
    overrides: { ohSchoolDistrict: { base: "earned", ratePercent: 1 }, cityEffectivePercentOfGross: 0 },
  });
  Object.assign(scenario.filingUnit.adults[0], { annualHealthPremium: 600, healthPremiumTreatment: "after-tax" });
  gap(scenario, "ohMedicalPremiums");
  scenario.filingUnit.ohMedicalPremiums = {
    withoutMedicareOrEmployerPlan: 600,
    longTermCare: 400,
    federalEligibleLongTermCare: 400,
    includedInOtherMedical: 400,
  };
  const result = complete(scenario, data);
  assert.equal(result.income.stateReturn.bases[0].adjustedGrossIncome, golden.premium.agi);
  assert.equal(result.income.stateReturn.bases[0].exemptions, golden.premium.exemptions);
  assert.equal(result.tax("state-income"), golden.premium.state);
  assert.equal(result.tax("county-income"), golden.premium.earned);
  scenario.household.annualUnreimbursedMedical = 4475;
  scenario.filingUnit.adults[0].annualHealthPremium = 1000;
  assert.equal(complete(scenario, data).income.stateReturn.bases[0].adjustedGrossIncome, 38600);
  scenario.household.annualUnreimbursedMedical = 400;
  scenario.filingUnit.adults[0].annualHealthPremium = 600;
  scenario.filingUnit.ohMedicalPremiums.includedInOtherMedical = 399;
  gap(scenario, "ohMedicalPremiums");
  scenario.filingUnit.ohMedicalPremiums = {
    withoutMedicareOrEmployerPlan: 0,
    longTermCare: 0,
    includedInOtherMedical: 0,
  };
  scenario.household.annualUnreimbursedMedical = 3475;
  assert.equal(complete(scenario, data).income.stateReturn.bases[0].adjustedGrossIncome, 40000);
  scenario.filingUnit.adults[0].healthPremiumTreatment = "section125";
  scenario.filingUnit.ohMedicalPremiums.withoutMedicareOrEmployerPlan = 600;
  gap(scenario, "ohMedicalPremiums");
});

test("Periodic pensions qualify each spouse independently for the joint credit, after retirement credit", () => {
  const scenario = household("US-OH", { status: "married-filing-jointly", wages: [45000, 0], overrides: zero });
  const spouse = scenario.filingUnit.adults[1];
  spouse.annualQualifyingPension = 499;
  gap(scenario, "ohRetirementIncome");
  spouse.ohRetirementIncome = 500;
  assert.throws(() => parseScenario(scenario));
  spouse.ohRetirementIncome = 0;
  assert.equal(complete(scenario, data).credit("oh-joint-credit"), 0);
  spouse.annualQualifyingPension = 500;
  assert.equal(complete(scenario, data).credit("oh-joint-credit"), 112);
  spouse.annualQualifyingPension = 8001;
  delete spouse.ohRetirementIncome;
  gap(scenario, "ohRetirementIncome");
  spouse.ohRetirementIncome = 8001;
  gap(scenario, "ohPriorLumpSumRetirementCredit");
  scenario.filingUnit.ohPriorLumpSumRetirementCredit = false;
  const result = complete(scenario, data);
  assert.equal(result.income.stateReturn.bases[0].adjustedGrossIncome, golden.jointPension.agi);
  assert.equal(result.income.stateTaxes[0].taxBeforeCredits, golden.jointPension.before);
  assert.equal(result.credit("oh-retirement"), golden.jointPension.retirement);
  assert.equal(result.credit("oh-joint-credit"), golden.jointPension.joint);
  assert.equal(result.tax("state-income"), golden.jointPension.state);
  scenario.filingUnit.ohPriorLumpSumRetirementCredit = true;
  gap(scenario, "ohAnnualLumpSumCarryforward");
  scenario.filingUnit.ohAnnualLumpSumCarryforward = 0;
  assert.equal(complete(scenario, data).credit("oh-retirement"), 0);
  delete scenario.filingUnit.ohAnnualLumpSumCarryforward;
  scenario.filingUnit.ohPriorLumpSumRetirementCredit = false;
  spouse.ohRetirementIncome = 0;
  assert.equal(complete(scenario, data).credit("oh-retirement"), 0);
});

test("Annual retirement and senior credits use return-wide income, inclusive tiers and separate prior elections", () => {
  const fixture = creditInput({
    id: "oh-schedule",
    jurisdiction: "US-OH",
    income: 101899,
    exemptions: 1900,
    taxableIncome: 99999,
    tax: 2300,
    expected: {},
    net: 0,
  });
  fixture.data = ohio;
  const adult = fixture.filingUnit.adults[0];
  const award = (id: string) => {
    const result = calculateStateCredits(fixture);
    assert.equal(result.status, "complete", JSON.stringify(result));
    return result.value.returnLines[`credit:${id}:applied`];
  };
  fixture.filingUnit.ohPriorLumpSumRetirementCredit = false;
  for (const [end, at, above] of golden.retirementTiers)
    for (const [value, expected] of [
      [end - 1, at],
      [end, at],
      [end + 1, above],
    ]) {
      adult.annualQualifyingPension = value;
      adult.ohRetirementIncome = value;
      assert.equal(award("oh-retirement"), expected);
    }
  adult.age = 64;
  assert.equal(award("oh-senior"), 0);
  adult.age = 65;
  assert.equal(calculateStateCredits(fixture).status, "incomplete");
  fixture.filingUnit.ohPriorLumpSumDistributionCredit = false;
  assert.equal(award("oh-senior"), golden.senior.eligible);
  fixture.filingUnit.ohPriorLumpSumDistributionCredit = true;
  assert.equal(award("oh-senior"), 0);
  assert.equal(award("oh-retirement"), 200);
  fixture.filingUnit.ohPriorLumpSumDistributionCredit = false;
  fixture.base.adjustedGrossIncome++;
  assert.equal(award("oh-senior"), 0);
  assert.equal(award("oh-retirement"), 0);
  const scenario = household("US-OH", {
    wages: [100000],
    overrides: { ohSchoolDistrict: { base: "earned", ratePercent: 1 } },
  });
  scenario.filingUnit.adults[0].age = 65;
  scenario.filingUnit.ohPriorLumpSumDistributionCredit = true;
  fixture.quantities.workers = {
    status: "complete",
    value: fixture.workers.map(w => ({ ...w, federalIncomeWages: 100000 })),
  };
  const district = () => ohioLocalReturn(scenario, ohio, fixture.quantities, "district");
  for (const [rate, expected] of [
    [1, golden.senior.district],
    [0.01, golden.senior.smallDistrict],
  ]) {
    assert.ok(scenario.homeOverrides?.ohSchoolDistrict);
    scenario.homeOverrides.ohSchoolDistrict.ratePercent = rate;
    const local = district();
    assert.ok(local?.status === "available");
    assert.equal(local.value, expected);
  }
  const edge = single(41000);
  Object.assign(edge.filingUnit.adults[0], { age: 64, januaryFirstBirthday: true });
  gap(edge, "filingUnit.adults.age");
});

test("One annual credit each per joint return and the joint percentage uses remaining liability", () => {
  const fixture = creditInput({
    id: "oh-joint-seniors",
    jurisdiction: "US-OH",
    status: "married-filing-jointly",
    wages: [31800, 600],
    income: 33000,
    exemptions: 4800,
    taxableIncome: 28200,
    tax: 391,
    expected: {},
    net: 0,
  });
  fixture.data = ohio;
  fixture.filingUnit.ohPriorLumpSumDistributionCredit = false;
  fixture.filingUnit.ohPriorLumpSumRetirementCredit = false;
  for (const adult of fixture.filingUnit.adults)
    Object.assign(adult, { age: 65, annualQualifyingPension: 300, ohRetirementIncome: 300 });
  const result = calculateStateCredits(fixture);
  assert.equal(result.status, "complete");
  // Total eligible pension $600 earns $25 once. $391 − $25 − $50 − $40 = $276; 15% rounds to $41.
  for (const [id, expected] of Object.entries({
    "oh-retirement": 25,
    "oh-senior": 50,
    "oh-exemption-credit": 40,
    "oh-joint-credit": 41,
  }))
    assert.equal(result.value.returnLines[`credit:${id}:applied`], expected);
});

test("Ohio deducts full qualified care premiums while Schedule A uses the age-limited portion exactly once", () => {
  for (const [other, payroll, expected] of [
    [7500, true, golden.ltcAtFloor],
    [9000, false, golden.ltcArcadia],
  ] as const) {
    const scenario = household("US-OH", {
      wages: [100000],
      tenure: "owner",
      entries: { annualMortgageInterest: 20000, annualUnreimbursedMedical: other + (payroll ? 0 : 3000) },
      overrides: {
        annualPropertyBill: 2000,
        cityEffectivePercentOfGross: 0,
        ohSchoolDistrict: { base: "traditional", ratePercent: payroll ? 0 : 1 },
      },
    });
    if (payroll)
      Object.assign(scenario.filingUnit.adults[0], { annualHealthPremium: 3000, healthPremiumTreatment: "after-tax" });
    scenario.filingUnit.ohMedicalPremiums = {
      longTermCare: 3000,
      includedInOtherMedical: payroll ? 0 : 3000,
      withoutMedicareOrEmployerPlan: 0,
    };
    gap(scenario, "federalEligibleLongTermCare");
    scenario.filingUnit.ohMedicalPremiums.federalEligibleLongTermCare = 3001;
    assert.throws(() => parseScenario(scenario));
    scenario.filingUnit.ohMedicalPremiums.federalEligibleLongTermCare = 500;
    const result = complete(scenario, data);
    assert.equal(result.tax("state-income"), expected.state);
    assert.equal(result.tax("county-income"), expected.district);
    assert.equal(result.income.federal.additionalLines.medicalDeduction, expected.medical);
    assert.equal(result.income.federal.taxableIncome, expected.taxable);
    assert.equal(result.income.federal.regularIncomeTax, expected.federal);
    const otherState = year.jurisdictions.find(column => column.jurisdiction === "US-NC");
    assert.ok(otherState);
    const texas = year.jurisdictions.find(column => column.jurisdiction === "US-TX");
    assert.ok(texas);
    const [, comparison, zeroState] = calculateHousehold(scenario, {
      ...year,
      jurisdictions: [ohio, otherState, texas],
    }).results;
    assert.equal(zeroState.incomeTax.status, "complete", JSON.stringify(zeroState.incomeTax));
    assert.equal(zeroState.incomeTax.value.federal.additionalLines.medicalDeduction, expected.medical);
    assert.equal(comparison.incomeTax.status, "incomplete");
    assert.ok(
      comparison.incomeTax.gaps.some(g => g.reason.includes("#666")),
      JSON.stringify(comparison.incomeTax.gaps),
    );
    scenario.filingUnit.ohMedicalPremiums.includedInOtherMedical = 3001;
    const [, invalid] = calculateHousehold(scenario, { ...year, jurisdictions: [ohio, texas] }).results;
    assert.equal(invalid.incomeTax.status, "incomplete");
    assert.ok(
      invalid.incomeTax.gaps.some(g => g.path === "ohMedicalPremiums" || g.reason.includes("ohMedicalPremiums")),
    );
  }
});

test("Net marketplace premiums and ordinary expenses give different Ohio and Athens returns", () => {
  const scenario = household("US-OH", {
    wages: [41000],
    entries: { annualUnreimbursedMedical: 4000 },
    overrides: { ohSchoolDistrict: { base: "earned", ratePercent: 1 }, cityEffectivePercentOfGross: 0 },
  });
  gap(scenario, "ohMedicalPremiums");
  const split = {
    longTermCare: 0,
    withoutMedicareOrEmployerPlan: 4000,
    includedInOtherMedical: 4000,
    line3IncludedInOtherMedical: 0,
  };
  scenario.filingUnit.ohMedicalPremiums = split;
  let result = complete(scenario, data);
  assert.equal(result.tax("state-income"), golden.marketplace.state);
  assert.equal(result.tax("county-income"), golden.marketplace.district);
  split.withoutMedicareOrEmployerPlan = 0;
  split.includedInOtherMedical = 0;
  result = complete(scenario, data);
  assert.equal(result.tax("state-income"), golden.marketplace.ordinaryState);
  assert.equal(result.tax("county-income"), golden.marketplace.ordinaryDistrict);
  scenario.household.annualUnreimbursedMedical = 4075;
  split.line3IncludedInOtherMedical = 500.5;
  assert.equal(complete(scenario, data).income.stateReturn.bases[0].adjustedGrossIncome, 39999);
  split.line3IncludedInOtherMedical = 4076;
  gap(scenario, "ohMedicalPremiums");
});

test("Indian Hill starts with Ohio AGI and reconciles exempt income and deduction addbacks", () => {
  const scenario = household("US-OH", {
    wages: [100000],
    overrides: { countyEffectivePercentOfGross: 0, ohMunicipalRatePercent: 0.5 },
  });
  scenario.filingUnit.adults[0].traditional401kAnnual = 10000;
  const overrides = scenario.homeOverrides;
  assert.ok(overrides);
  gap(scenario, "ohMunicipalBase");
  for (const [method, city] of [
    [{ kind: "ohio-agi", exemptIncome: 0, deductionAddbacks: 0 }, golden.municipal.indianHill],
    [{ kind: "ohio-agi", exemptIncome: 2000, deductionAddbacks: 1000 }, golden.municipal.adjusted],
    [{ kind: "qualifying-wages" }, golden.municipal.wages],
  ] as const) {
    overrides.ohMunicipalBase = method;
    const result = complete(scenario, data);
    assert.equal(result.tax("city-income"), city);
    assert.equal(result.tax("state-income"), golden.municipal.state);
    assert.equal(result.income.estimatedStateLocalIncomeTaxPaid.value, city + golden.municipal.state);
  }
});

test("The prior lump-sum retirement carryforward survives the current annual credit cutoff and is liability-limited", () => {
  const scenario = single(45000);
  Object.assign(scenario.filingUnit.adults[0], { age: 62, annualQualifyingPension: 8001, ohRetirementIncome: 8001 });
  scenario.filingUnit.ohPriorLumpSumRetirementCredit = true;
  gap(scenario, "ohAnnualLumpSumCarryforward");
  scenario.filingUnit.ohAnnualLumpSumCarryforward = golden.priorRetirement.annual;
  const result = complete(scenario, data);
  assert.equal(result.income.stateTaxes[0].taxBeforeCredits, golden.priorRetirement.before);
  assert.equal(result.credit("oh-lump-sum-retirement-carryforward"), 26);
  assert.equal(result.credit("oh-retirement"), 0);
  assert.equal(result.tax("state-income"), golden.priorRetirement.state);
  assert.equal(result.income.estimatedStateLocalIncomeTaxPaid.value, golden.priorRetirement.state);
  scenario.filingUnit.adults[0].grossAnnualWages = 100000;
  assert.equal(complete(scenario, data).credit("oh-lump-sum-retirement-carryforward"), 26);
  scenario.filingUnit.adults[0].grossAnnualWages = 45000;
  scenario.filingUnit.ohAnnualLumpSumCarryforward = 1100;
  assert.equal(complete(scenario, data).credit("oh-lump-sum-retirement-carryforward"), 1014);
  scenario.filingUnit.ohPriorLumpSumRetirementCredit = false;
  assert.throws(() => parseScenario(scenario));
});

test("An IRC section 152 qualifying parent with an ITIN counts on Ohio and the traditional district return", () => {
  const scenario = household("US-OH", {
    wages: [100000],
    dependents: [
      child(60, {
        relationship: "other",
        eligibleSsn: false,
        eitcQualifyingChild: false,
        childTaxCreditQualifyingChild: false,
        otherDependentCreditEligible: false,
      }),
    ],
    overrides: { ohSchoolDistrict: { base: "traditional", ratePercent: 1 }, cityEffectivePercentOfGross: 0 },
  });
  gap(scenario, "ohDependentExemption");
  const parent = scenario.filingUnit.dependents[0];
  parent.ohDependentExemption = true;
  const result = complete(scenario, data);
  assert.equal(result.income.stateReturn.bases[0].exemptions, golden.parent.exemptions);
  assert.equal(result.tax("state-income"), golden.parent.state);
  assert.equal(result.tax("county-income"), golden.parent.district);
  parent.ohDependentExemption = false;
  assert.equal(complete(scenario, data).tax("state-income"), 2313);
  assert.equal(complete(scenario, data).tax("county-income"), 981);
});

test("Either senior spouse earns one credit and the joint credit follows the carryforward", () => {
  const fixture = creditInput({
    id: "mixed-age",
    jurisdiction: "US-OH",
    status: "married-filing-jointly",
    wages: [32400, 600],
    income: 33000,
    exemptions: 4800,
    taxableIncome: 28200,
    tax: 391,
    expected: {},
    net: 0,
  });
  fixture.data = ohio;
  fixture.filingUnit.ohPriorLumpSumDistributionCredit = false;
  fixture.filingUnit.ohPriorLumpSumRetirementCredit = true;
  fixture.filingUnit.ohAnnualLumpSumCarryforward = 26;
  for (const [first, second, senior, joint] of [
    [65, 64, 50, 41],
    [64, 65, 50, 41],
    [64, 64, 0, 49],
  ]) {
    fixture.filingUnit.adults[0].age = first;
    fixture.filingUnit.adults[1].age = second;
    const result = calculateStateCredits(fixture);
    assert.equal(result.status, "complete");
    assert.equal(result.value.returnLines["credit:oh-senior:applied"], senior);
    assert.equal(result.value.returnLines["credit:oh-joint-credit:applied"], joint);
  }
});

test("Ohio statutory evidence includes the enacted medical floor and the batch-5 note identifies its historical scope", () => {
  const read = (path: string) =>
    readFileSync(new URL(`../../../docs/verification/2026/${path}`, import.meta.url), "utf8");
  for (const [slug, section] of [
    ["district-senior", "5748.06"],
    ["municipal-wages", "718.01"],
    ["municipal-rounding", "718.25"],
    ["medical-law", "5747.01"],
  ]) {
    assert.match(
      read(`sources/p633-oh-${slug}.txt`),
      new RegExp(`URL: https://codes.ohio.gov/ohio-revised-code/section-${section}`),
    );
  }
  assert.match(read("sources/p633-oh-medical-law.txt"), /exceed seven and one-half per cent/);
  assert.equal(ohio.incomeTax.base.status, "available");
  const params = ohio.incomeTax.base.programs.find(p => p.id === "oh-base")?.params;
  assert.ok(params);
  assert.deepEqual(params["medical-floor"], {
    status: "available",
    value: 0.075,
    unit: "fraction",
    evidence: {
      sources: ["p633-oh-medical-law"],
      vintage: "2026",
      basis: "published",
      estimated: false,
    },
  });
  assert.match(read("us/p414-midwest.md").split("## Batch 5 · Ohio")[1], /historical[\s\S]*?\(p633-oh\.md\)/);
});
