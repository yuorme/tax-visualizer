import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { defaultUsScenario } from "../../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { wageComparison } from "../../../src/us/ui/wages/estimate.ts";

const year = productionYear(2026);
type State = UsScenario["home"];
function household(home: State, wages: number, rent?: number, age = 71, pension = 0) {
  const s = defaultUsScenario();
  s.home = home;
  s.seniorResidence = "launch-2026";
  if (rent !== undefined) {
    s.tenure = "renter";
    s.household.monthlyQualifyingRent = rent;
  }
  Object.assign(s.filingUnit.adults[0], {
    age,
    grossAnnualWages: wages,
    annualHealthPremium: 0,
    annualQualifyingPension: pension,
  });
  return s;
}
function read(scenario: UsScenario, destination?: State) {
  const estimate = wageComparison({ scenario, destination }, year, []);
  const r = destination ? estimate.destination : estimate.home;
  assert.equal(r.status, "available");
  assert.equal(r.tax.status, "complete");
  const keys = r.assumedAnswers.map(a => a.control || a.label);
  return { keys, total: r.tax.netYearlyTax.toFixed(2) };
}
function check(s: UsScenario, keys: string[], visible: boolean, destination?: State) {
  const result = read(s, destination);
  for (const key of keys)
    assert.equal(
      result.keys.includes(key),
      visible,
      `${key} at ${s.filingUnit.adults[0].grossAnnualWages} · ${result.keys.join(", ")}`,
    );
}

// Each additional dollar of receipts can cross the last income band.
// 12 × $1,137 supplies the maximum MO rent base and $2,047 of MT tax equivalent.
for (const [state, label, last] of [
  ["US-MO", "Missouri property credit income adjustments", 38200],
  ["US-MT", "Montana Schedule 2EC refund history", 44999],
] as const) {
  for (const away of [false, true])
    test(`${state} · age 71 renter ${away ? "away" : "at home"}`, () => {
      for (const pay of [last, last + 1, 145000]) {
        const s = household(away ? "US-FL" : state, pay, 1137);
        check(s, [label], pay === last, away ? state : undefined);
      }
    });
  test(`${state} · expenses can exhaust the credit below the income limit`, () => {
    check(household(state, 15000, 0), [label], false);
    check(household(state, 15000, 950), [label], true);
  });
}

// See docs/verification/2026/us/p1276.md for each worksheet and its income measure.
// One price per side, checking related answers together.
for (const [state, keys, low, high, rent, pension, age] of [
  ["US-AZ", "azLotForm201", 3500, 5501],
  ["US-AZ", "azSharedHome", 3700, 5502],
  ["US-AZ", "azForm201", 3500, 5501, 900],
  ["US-CA", "caSeniorHead-1", 102006, 102007],
  ["US-CA", "monthlyQualifyingRent", 55830, 55831],
  ["US-HI", "monthlyQualifyingRent", 29999, 30000],
  ["US-IN", "inLakeResidentialCreditClaimed", 15000, 35000],
  ["US-MA", "maAdditionalIncome maEligiblePropertyTax maAssessedValue maWaterSewer", 40000, 77701],
  ["US-MA", "maAdditionalIncome maTaxableRental", 77700, 77701, 3000],
  ["US-ME", "meDisabledVeteran monthlyQualifyingRent", 35000, 105000, 2500],
  ["US-MI", "miOtherReceipts miHomesteadTaxableValueExcludingFarmland", 73100, 73101],
  ["US-MI", "miNoMove", 20000, 73101, 850],
  ["US-MN", "mnDisabilityIncome-1", 33698, 33699, undefined, 0, 40],
  ["US-MN", "mnDisabilityIncome-1", 84629, 84630, 3000, 0, 40],
  ["US-NH", "nhDp8Town nhDp8Assessment nhDp8Share", 37000, 37001],
  ["US-NJ", "njPensionDisability-1", 140000, 140001, 1300, 10000, 41],
  ["US-NM", "nmLotRent", 16000, 16001],
  ["US-NM", "nmPitRcRent", 16000, 16001, 800],
  ["US-NM", "nmPitRcIncome nmPensionBasis", 36000, 36001],
  // At these incomes Ohio allows one $1,900 exemption.
  ["US-OH", "ohPriorLumpSumDistributionCredit ohRetirementIncome-1", 91899, 91900, 1200, 10000],
  ["US-OR", "orSevereDisability-1", 100000, 100001, 1300],
  ["US-PA", "qualifyingPropertyTaxPaid", 50080, 50081],
  ["US-PA", "supplementalCityResident", 33390, 33391],
  ["US-PA", "landlordPaidTaxOrPilt qualifyingRentPaid", 50080, 50081, 1500],
  ["US-RI", "riPropertyClaim riAdditionalIncome riEligibleRent riAdditionalMember", 41425, 41426, 1500],
  ["US-RI", "riLandRent riEligibleTax", 41425, 41426],
  ["US-WI", "wiAdditionalHomesteadIncome", 18000, 24680],
  ["US-WV", "wvHeptcOtherIncome", 28000, 90000],
] as const)
  test(`${state} · ${keys} · ${rent ? "renter" : "owner"}`, () => {
    for (const pay of [low, high]) {
      const s = household(state, pay, rent, age, pension);
      if (state === "US-AZ" && !rent) s.household.homeValue = 25000;
      if (state === "US-NM" && !rent && low === 16000) s.household.homeValue = 25000;
      check(s, keys.split(" "), pay === low);
    }
  });

test("California rental eligibility stops at the single return AGI limit", () => {
  for (const pay of [55830, 55831]) {
    const s = household("US-CA", pay, 1400, 40);
    delete s.seniorResidence;
    check(s, ["caRenterEligible"], pay === 55830);
  }
});

test("Local owner answers keep their limits when a comparison has no editable control", () => {
  for (const [state, label, low, high] of [
    ["US-IN", "Indiana tax paid on a Lake County home", 14000, 40000],
    ["US-MI", "Michigan homestead taxable value (USD)", 38000, 75000],
  ] as const) {
    for (const pay of [low, high]) check(household("US-FL", pay), [`${label} in a comparison`], pay === low, state);
  }
});

test("Maryland pension disability uses the recipient's age on December 31", () => {
  for (const age of [64, 65]) {
    const s = household("US-MD", 35000, 1300, age, 10000);
    s.filingUnit.adults[0].januaryFirstBirthday = true;
    check(s, ["mdPensionDisability"], age === 64);
  }
});
test("Minnesota counts a January 1 birthday for M1R and the renter subtraction", () => {
  for (const januaryFirstBirthday of [false, true]) {
    const s = household("US-MN", 27000, 1050, 64);
    s.filingUnit.adults[0].januaryFirstBirthday = januaryFirstBirthday;
    check(s, ["mnDisabilityIncome-1", "mnRenterDisabled"], !januaryFirstBirthday);
  }
});
test("PA line 13 can replace high wages and restore eligibility even with zero income", () => {
  const s = household("US-PA", 145000, 1137);
  const first = read(s);
  assert.ok(first.keys.includes("householdIncomeLine13"));
  s.pa1000 = { householdIncomeLine13: 0, landlordPaidTaxOrPilt: true, qualifyingRentPaid: 13644 };
  const after = read(s);
  assert.ok(!after.keys.includes("householdIncomeLine13"));
  // First PA-1000 band, min($1,000, 20% × $13,644).
  assert.equal((Number(first.total) - Number(after.total)).toFixed(2), "1000.00");
});
