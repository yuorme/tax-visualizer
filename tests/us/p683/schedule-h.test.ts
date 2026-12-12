import assert from "node:assert/strict";
import test from "node:test";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { input as filedCreditInput } from "../p6c/helpers.ts";
import { complete, household, near, year } from "../p414-south-central/production.ts";
import golden from "./senior-returns.json" with { type: "json" };

const district = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-DC") };
type Claim = NonNullable<UsScenario["homeOverrides"]>["dcScheduleH"];

function owner(wages: number[], ages: number[], bill: number, claim?: Claim) {
  const scenario = household("US-DC", {
    wages,
    status: wages.length === 1 ? "single" : "married-filing-jointly",
    tenure: "owner",
    overrides: { annualPropertyBill: bill, dcScheduleH: claim },
  });
  for (const [index, adult] of scenario.filingUnit.adults.entries()) adult.age = ages[index];
  return scenario;
}

function checkReturn(scenario: UsScenario, expected: { credit: number; total: number }) {
  const row = complete(scenario, district);
  assert.equal(row.credit("dc-schedule-h"), expected.credit);
  near(row.bar.tax.netYearlyTax, expected.total, "combined yearly tax");
  return row;
}

function checkGap(scenario: UsScenario, expected: { gap: string; subtotal: number }) {
  const row = calculateHousehold(scenario, district).results[0];
  assert.ok(row.incomeTax.status === "incomplete");
  assert.equal(row.incomeTax.gaps[0].path, expected.gap);
  assert.match(row.incomeTax.gaps[0].reason, /#702/);
  assert.equal(row.tax.eligibleForRanking, false);
  assert.equal(row.tax.netYearlyTax, null);
  near(row.tax.knownTaxSubtotal, expected.subtotal, "independent tax lines");
}

test("DC compares ages 69 and 70 on the same federal and District income", () => {
  for (const [age, expected] of [
    [69, golden.age69],
    [70, golden.age70],
  ] as const) {
    const row = checkReturn(owner([80050], [age], 2550), expected);
    const federal = row.income.federal;
    assert.equal(federal.additionalLines.additionalStandardDeduction, 2050);
    assert.equal(federal.additionalLines.enhancedSeniorDeduction, 5697);
    assert.equal(federal.taxableIncome, 56203);
    assert.equal(federal.netIncomeTax, 7082);
    assert.equal(row.income.stateReturn.bases[0].taxableIncome, 57303);
    assert.equal(row.line("dc-resident-schedule"), 3326);
  }
});

test("DC Schedule H uses filed AGI and rounds the half dollar on line 6", () => {
  const scenario = owner([81050], [70], 2550);
  scenario.filingUnit.adults[0].traditional401kAnnual = 1000;
  const row = checkReturn(scenario, golden.filedAgiAfterDeferral);
  assert.equal(row.income.federal.adjustedGrossIncome, 80050);
});

test("DC includes the senior income ceiling and excludes the next dollar", () => {
  checkReturn(owner([92100], [70], 4000), golden.atCeiling);
  checkReturn(owner([92101], [70], 4000), golden.aboveCeiling);
});

test("A senior with $15,000 wages gets neither childless EITC; a saved age cannot replace the filer", () => {
  const row = checkReturn(owner([15000], [70], 1000), golden.lowWages);
  assert.equal(row.income.federal.earnedIncomeCredit, 0);
  assert.equal(row.income.federal.additionalLines.elderlyCredit, 0);
  assert.equal(row.credit("dc-eitc-without-children"), 0);
  for (const claimantId of [undefined, "adult-0"])
    checkGap(owner([15000], [40], 1000, { claimantId, claimantAge: 70 }), golden.conflictingAge);
  checkGap(owner([15000], [70], 1000, { claimantAge: 40 }), golden.conflictingAge);
});

test("Either eligible spouse may be the DC Schedule H claimant", () => {
  for (const ages of [
    [69, 70],
    [70, 69],
  ]) {
    for (const [index, age] of ages.entries()) {
      const row = checkReturn(
        owner([40025, 40025], ages, 2550, {
          claimantId: `adult-${index}`,
          eligibleClaimantIds: ["adult-0", "adult-1"],
        }),
        age === 70 ? golden.olderSpouse : golden.youngerSpouse,
      );
      assert.equal(row.income.federal.additionalLines.additionalStandardDeduction, 3300);
      assert.equal(row.income.federal.additionalLines.enhancedSeniorDeduction, 12000);
      assert.equal(row.income.federal.netIncomeTax, 3413);
      assert.equal(row.income.stateReturn.filing, "separate-on-one-return");
    }
  }
});

test("Only a material difference between spouses requires claimant selection", () => {
  checkGap(owner([40025, 40025], [69, 70], 2550), golden.ambiguousSpouses);
  checkGap(owner([40025, 40025], [69, 70], 2550, { claimantId: "adult-0", claimantAge: 70 }), golden.conflictingSpouse);
  checkReturn(owner([40025, 40025], [69, 70], 150), golden.bothSpousesZero);
});

test("A January 1 seventieth birthday needs a ruling only when it changes Schedule H", () => {
  const disputed = owner([80050], [69], 2550);
  disputed.filingUnit.adults[0].januaryFirstBirthday = true;
  checkGap(disputed, golden.januaryBirthday);
  const excluded = owner([92101], [69], 4000);
  excluded.filingUnit.adults[0].januaryFirstBirthday = true;
  checkReturn(excluded, golden.aboveCeiling);
  const equal = owner([15000], [69], 1000);
  equal.filingUnit.adults[0].januaryFirstBirthday = true;
  checkReturn(equal, golden.lowWages);
});

test("DC itemizers carry Part V through both passes using the District deduction", () => {
  const scenario = owner([80050], [69], 2550);
  scenario.household.annualMortgageInterest = 25000;
  const row = checkReturn(scenario, golden.itemized);
  assert.equal(row.income.elections.federal, "itemized-income-tax");
  assert.equal(row.income.federal.additionalLines.additionalStandardDeduction, 0);
  assert.equal(row.income.federal.additionalLines.enhancedSeniorDeduction, 5697);
  assert.equal(row.income.estimatedStateLocalIncomeTaxPaid.value, golden.itemized.dcTax);
  assert.equal(row.income.stateReturn.bases[0].taxableIncome, golden.itemized.dcTaxable);
  assert.equal(row.income.federal.netIncomeTax, golden.itemized.federalTax);
});

test("D-40 rounds the enhanced deduction at a half dollar", () => {
  const row = checkReturn(owner([75025], [70], 2500), golden.halfDollarDeduction);
  assert.equal(row.income.federal.additionalLines.enhancedSeniorDeduction, 5998.5);
  assert.equal(row.income.stateReturn.bases[0].taxableIncome, golden.halfDollarDeduction.dcTaxable);
});

test("DC allows a blindness box without Part V and counts only the eligible joint filer", () => {
  const blind = owner([40000], [40], 500);
  blind.filingUnit.adults[0].legallyBlind = true;
  checkReturn(blind, golden.blindOnly);
  const spouse = checkReturn(
    owner([40025, 40025], [40, 70], 2550, { claimantId: "adult-1", eligibleClaimantIds: ["adult-1"] }),
    golden.oneSeniorSpouse,
  );
  assert.equal(spouse.income.federal.additionalLines.enhancedSeniorDeduction, 6000);
  assert.equal(spouse.income.federal.additionalLines.additionalStandardDeduction, 1650);
});

test("DC owner relief needs the net bill when it can change property tax", () => {
  const scenario = owner([80050], [70], 2550);
  const overrides = scenario.homeOverrides;
  assert.ok(overrides);
  overrides.propertyReliefAlreadyIncluded = false;
  checkGap(scenario, golden.unknownBill);
  const missing = calculateHousehold(scenario, district).results[0];
  assert.equal(missing.tax.lines.find(l => l.id === "property")?.status, "missing");
  overrides.annualPropertyBill = 0;
  checkReturn(scenario, golden.zeroBill);
  delete overrides.propertyReliefAlreadyIncluded;
  delete overrides.annualPropertyBill;
  checkGap(scenario, golden.unknownBill);
  Object.assign(scenario.filingUnit.adults[0], { age: 40, legallyBlind: true });
  checkGap(scenario, golden.unknownBill);
  Object.assign(scenario.filingUnit.adults[0], { age: 64, januaryFirstBirthday: true, legallyBlind: false });
  Object.assign(overrides, { annualPropertyBill: 2550, propertyReliefAlreadyIncluded: false });
  checkReturn(scenario, golden.age69);
});

test("A DC renter with zero actual rent owes no property tax and receives no Schedule H", () => {
  const rent = household("US-DC", {
    wages: [80050],
    entries: { monthlyQualifyingRent: 0, qualifyingRentMonths: 1 },
  });
  rent.filingUnit.adults[0].age = 70;
  checkReturn(rent, golden.zeroBill);
});

test("A senior renter uses the actual lease only when it can pay a Schedule H credit", () => {
  const rent = household("US-DC", { wages: [80050], entries: { monthlyQualifyingRent: 1200 } });
  rent.filingUnit.adults[0].age = 70;
  rent.housingSubsidyStatus = "unsubsidized";
  checkReturn(rent, golden.positiveRent);
  delete rent.household.monthlyQualifyingRent;
  checkGap(rent, golden.unknownRent);
  rent.housingSubsidyStatus = "unknown";
  rent.homeOverrides = { home: "US-DC", year: 2026, dcScheduleH: { annualRentalSupplement: 1475 } };
  checkReturn(rent, golden.zeroBill);
  delete rent.homeOverrides.dcScheduleH;
  rent.household.monthlyQualifyingRent = 1000;
  checkReturn(rent, golden.zeroBill);
  rent.household.monthlyQualifyingRent = 1200;
  checkGap(rent, golden.unknownRentalStatus);
});

test("DC preserves payroll and the entered property bill for unclassified pension income", () => {
  const scenario = owner([80050], [70], 2550);
  scenario.filingUnit.adults[0].annualQualifyingPension = 1000;
  checkGap(scenario, golden.unknownPension);
});

test("The Indiana owner keeps the verified Indiana return when DC also prices the household", () => {
  const scenario = household("US-IN", {
    wages: [75000],
    tenure: "owner",
    entries: { annualMortgageInterest: 20000 },
    overrides: { inCountyFips: "057", annualPropertyBill: 3000 },
  });
  scenario.filingUnit.adults[0].age = 68;
  const comparison = {
    ...year,
    jurisdictions: year.jurisdictions.filter(j => ["US-DC", "US-IN"].includes(j.jurisdiction)),
  };
  const row = complete(scenario, comparison);
  // Hamilton County example independently verified in p672-seniors.md.
  assert.equal(row.income.elections.federal, "itemized-income-tax");
  assert.equal(row.tax("state-income"), 2080);
  assert.equal(row.tax("county-income"), 776);
  assert.equal(row.bar.tax.netYearlyTax, 16520.5);
  const dc = calculateHousehold(scenario, comparison).results.find(j => j.jurisdiction === "US-DC");
  assert.ok(dc?.incomeTax.status === "incomplete");
  assert.equal(dc.incomeTax.gaps[0].path, "annualPropertyBill");
});

test("An archived Texas gross bill and a current unresolved ceiling have distinct subtotals", () => {
  const scenario = household("US-TX", {
    wages: [80050],
    tenure: "owner",
    overrides: { annualPropertyBill: 2550, propertyReliefAlreadyIncluded: false },
  });
  scenario.filingUnit.adults[0].age = 70;
  const tx = structuredClone(year.jurisdictions.find(j => j.jurisdiction === "US-TX"));
  assert.ok(tx?.housingCredits.status === "available");
  const data = { ...year, jurisdictions: [tx] };
  const current = calculateHousehold(scenario, data).results[0];
  assert.equal(current.tax.lines.find(l => l.id === "property")?.status, "missing");
  assert.equal(current.tax.netYearlyTax, null);
  near(current.tax.knownTaxSubtotal, 80050 * 0.0765, "FICA on $80,050");
  for (const p of tx.housingCredits.programs) delete p.params["senior-household-program"];
  const row = calculateHousehold(scenario, data).results[0];
  assert.equal(row.tax.lines.find(l => l.id === "property")?.amount, golden.texasOwner.property);
  near(row.tax.knownTaxSubtotal, golden.texasOwner.subtotal, "Texas independent tax lines");
});

test("An archived D-40 or missing filed federal senior lines cannot establish a deduction", () => {
  const fixture = filedCreditInput({
    id: "dc-senior",
    jurisdiction: "US-DC",
    income: 80050,
    tax: 0,
    net: 0,
    expected: {},
  });
  assert.ok(fixture.federal.pass === "final");
  fixture.filingUnit.adults[0].age = 70;
  const input = { ...fixture, pass: "final" as const, federalTaxSubtraction: 0, federal: fixture.federal };
  const expectGap = () => {
    const result = calculateStateBase(input);
    assert.ok(result.status === "incomplete");
    assert.equal(result.gaps[0].path, golden.missingSeniorLines.gap);
    assert.match(result.gaps[0].reason, /#702/);
  };
  input.federal.lines.additionalLines = { enhancedSeniorDeduction: 5697, additionalStandardDeduction: 2050 };
  input.data = structuredClone(district.jurisdictions[0]);
  assert.ok(input.data.incomeTax.base.status === "available");
  input.data.incomeTax.base.programs[0].program = "dc-resident-base-2026-v1";
  expectGap();
  input.data = district.jurisdictions[0];
  input.federal.lines.additionalLines = { enhancedSeniorDeduction: 5697 };
  expectGap();
  input.federal.lines.additionalLines = { additionalStandardDeduction: 2050 };
  expectGap();
});

test("Calculation F limits the itemized pool before Calculation J divides it", () => {
  const fixture = filedCreditInput({
    id: "dc-itemized",
    jurisdiction: "US-DC",
    status: "married-filing-jointly",
    income: 230000,
    wages: [115000, 115000],
    tax: 0,
    net: 0,
    expected: {},
  });
  assert.ok(fixture.federal.pass === "final");
  for (const a of fixture.filingUnit.adults) a.age = 70;
  fixture.federal.lines.additionalLines = { medicalDeduction: 0, enhancedSeniorDeduction: 2400 };
  fixture.elections = { federal: "itemized-sales-tax", state: "itemized" };
  const result = calculateStateBase(
    { ...fixture, pass: "final", federalTaxSubtraction: 0, federal: fixture.federal, data: district.jurisdictions[0] },
    { filing: "separate-on-one-return" },
  );
  assert.ok(result.status === "complete");
  assert.equal(result.value[0].returnLines.combinedDeduction, golden.limitedItemizedSplit.combinedDeduction);
});

test("DC annualizes the final lease after verified ownership and accounts for the former bill separately", () => {
  const rent = household("US-DC", {
    wages: [80050],
    entries: { monthlyQualifyingRent: 1200 },
    overrides: { dcScheduleH: { finalDcRentalMonths: 6, priorDcRentalMonths: 0 } },
  });
  rent.filingUnit.adults[0].age = 70;
  rent.housingSubsidyStatus = "unsubsidized";
  const overrides = rent.homeOverrides;
  assert.ok(overrides?.dcScheduleH);
  checkGap(rent, golden.unknownPriorTenure);
  overrides.dcScheduleH.priorDcOwnerMonths = 6;
  checkGap(rent, golden.formerBillMissing);
  overrides.annualPropertyBill = 675;
  const row = checkReturn(rent, golden.mixedTenure);
  assert.equal(row.tax("property"), 675);
  delete overrides.dcScheduleH.priorDcRentalMonths;
  checkReturn(rent, golden.mixedTenure);
  overrides.dcScheduleH.priorDcRentalMonths = 0;
  overrides.propertyReliefAlreadyIncluded = false;
  checkGap(rent, golden.formerBillMissing);
  delete overrides.propertyReliefAlreadyIncluded;
  overrides.annualPropertyBill = 0;
  checkReturn(rent, golden.positiveRent);
  overrides.dcScheduleH.priorDcOwnerMonths = 0;
  delete overrides.annualPropertyBill;
  checkReturn(rent, golden.zeroBill);
  overrides.dcScheduleH.priorDcOwnerMonths = 7;
  assert.throws(() => calculateHousehold(rent, district), /exceed the year/);
});

test("A zero Schedule H credit does not settle property tax for an incomplete DC housing year", () => {
  const rent = household("US-DC", {
    wages: [80050],
    entries: { monthlyQualifyingRent: 1000 },
    overrides: { dcScheduleH: { finalDcRentalMonths: 6, priorDcRentalMonths: 0 } },
  });
  rent.filingUnit.adults[0].age = 70;
  rent.housingSubsidyStatus = "unsubsidized";
  const overrides = rent.homeOverrides;
  assert.ok(overrides?.dcScheduleH);
  const row = calculateHousehold(rent, district).results[0];
  const property = row.tax.lines.find(line => line.id === "property");
  assert.ok(property?.status === "missing", `property tax for the unresolved months was ${property?.amount}`);
  assert.match(property.reason, /#702/);
  checkGap(rent, golden.unknownPriorTenure);
  rent.filingUnit.adults[0].age = 40;
  checkGap(rent, golden.unknownPriorTenure);
  rent.filingUnit.adults[0].age = 70;
  overrides.dcScheduleH.priorDcOwnerMonths = 0;
  checkReturn(rent, golden.zeroBill);
  overrides.dcScheduleH.priorDcOwnerMonths = 6;
  overrides.annualPropertyBill = 675;
  assert.equal(checkReturn(rent, golden.mixedTenureZeroCredit).tax("property"), 675);
});

test("DC v2 checks the deed when a spouse selects the senior owner award", () => {
  const ages = [69, 70];
  const wages = [40025, 40025];
  checkGap(owner(wages, ages, 2550, { claimantId: "adult-1" }), golden.unknownClaimantEligibility);
  for (const claimantId of [undefined, "adult-0", "adult-1"])
    checkReturn(owner(wages, ages, 2550, { eligibleClaimantIds: ["adult-0"], claimantId }), golden.youngerSoleOwner);
  checkGap(owner(wages, ages, 2550, { eligibleClaimantIds: ["adult-0"], claimantAge: 70 }), golden.conflictingSpouse);
  const both = owner(wages, ages, 2550, { eligibleClaimantIds: ["adult-0", "adult-1"] });
  both.filingUnit.adults[0].januaryFirstBirthday = true;
  checkReturn(both, golden.eligibleOlderSpouse);
});

test("Only an eligible rent payer can claim the senior renter award", () => {
  const rent = household("US-DC", {
    wages: [40025, 40025],
    status: "married-filing-jointly",
    entries: { monthlyQualifyingRent: 1200 },
    overrides: { dcScheduleH: { eligibleClaimantIds: ["adult-0"] } },
  });
  rent.housingSubsidyStatus = "unsubsidized";
  rent.filingUnit.adults[0].age = 69;
  rent.filingUnit.adults[1].age = 70;
  checkReturn(rent, golden.youngerSoleTenant);
  assert.ok(rent.homeOverrides?.dcScheduleH);
  rent.homeOverrides.dcScheduleH.eligibleClaimantIds = ["adult-1"];
  checkReturn(rent, golden.olderSoleTenant);
});

test("A conflicting saved age survives both zero-credit exits until corrected", () => {
  const over = owner([92101], [70], 4000, { claimantAge: 40 });
  checkGap(over, golden.staleAgeAboveCeiling);
  assert.ok(over.homeOverrides?.dcScheduleH);
  over.homeOverrides.dcScheduleH.claimantAge = 70;
  checkReturn(over, golden.aboveCeiling);
  const exempt = household("US-DC", {
    wages: [15000],
    entries: { monthlyQualifyingRent: 1200 },
    overrides: { dcScheduleH: { claimantAge: 40, taxablePrivateRental: false } },
  });
  exempt.filingUnit.adults[0].age = 70;
  checkGap(exempt, golden.staleAgeExemptRental);
  assert.ok(exempt.homeOverrides?.dcScheduleH);
  exempt.homeOverrides.dcScheduleH.claimantAge = 70;
  checkReturn(exempt, { credit: 0, total: 1147.5 });
});

test("The January 1 ordinary award respects its income cap and matches the saved calendar age", () => {
  const capped = owner([70000], [69], 10000);
  capped.filingUnit.adults[0].januaryFirstBirthday = true;
  checkGap(capped, golden.januaryBirthdayOverOrdinaryCap);
  const saved = owner([15000], [69], 1000, { claimantAge: 69 });
  saved.filingUnit.adults[0].januaryFirstBirthday = true;
  checkReturn(saved, golden.savedCalendarBirthday);
});

test("The 2026 Schedule H selects v2 and archived v1 retains its original claimant rule", () => {
  const archived = structuredClone(district);
  const credits = archived.jurisdictions[0].housingCredits;
  assert.ok(credits.status === "available");
  const program = credits.programs.find(p => p.id === "dc-schedule-h");
  assert.ok(program);
  assert.equal(program.program, "dc-schedule-h-v2");
  program.program = "dc-schedule-h-v1";
  const saved = owner([40025, 40025], [69, 70], 2550, { claimantId: "adult-1" });
  assert.equal(complete(saved, archived).credit("dc-schedule-h"), golden.olderSpouse.credit);
  checkGap(saved, golden.unknownClaimantEligibility);

  const rent = household("US-DC", { wages: [40000], entries: { monthlyQualifyingRent: 1200 } });
  function expectArchivedMessage(path: string, reason: string) {
    const result = calculateHousehold(rent, archived).results[0];
    assert.ok(result.incomeTax.status === "incomplete");
    assert.deepEqual(result.incomeTax.gaps[0], { path, reason });
  }
  rent.housingSubsidyStatus = "unknown";
  expectArchivedMessage(
    "quantities.housingSubsidyStatus",
    "Enter the rental supplement and whether the property is a taxable private rental",
  );
  rent.homeOverrides = {
    home: "US-DC",
    year: 2026,
    dcScheduleH: { taxablePrivateRental: true, annualRentalSupplement: 0 },
  };
  delete rent.household.monthlyQualifyingRent;
  expectArchivedMessage("quantities.monthlyQualifyingRent", "Enter the rent paid under the last lease");
  rent.homeOverrides.dcScheduleH = { finalDcRentalMonths: 6, priorDcRentalMonths: 0 };
  const archivedRenter = complete(rent, archived);
  assert.equal(archivedRenter.tax("property"), 0);
  assert.equal(archivedRenter.credit("dc-schedule-h"), 0);
});
