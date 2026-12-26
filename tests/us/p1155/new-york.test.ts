import assert from "node:assert/strict";
import test from "node:test";
import { readUsDraft, usScenarioHash } from "../../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { newYorkLocal } from "../../../src/us/engine/state/credits/regions/ne/new-york-local.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { wholeDollarScenario } from "../../../src/us/ui/wages/draft.ts";
import { input, complete as unwrap } from "../p6c-sc/helpers.ts";
import { child, complete, household, near, year } from "../p414-midwest/production.ts";
import blanks from "../p1180/blanks.json" with { type: "json" };
import golden from "./golden.json" with { type: "json" };

const ny = "US-NY";
const data = () => ({ ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === ny) });
const cents = (value: number | null | undefined) => Number(value?.toFixed(2));
const result = (s: UsScenario) => complete(s, data());
const city = (s: UsScenario) => cents(result(s).tax("city-income"));

function scenario(wages: number, pensions: number[], owner = false, home: UsScenario["home"] = ny) {
  const s = household(home, {
    wages: pensions.map((_, i) => (i ? 0 : wages)),
    status: pensions.length === 2 ? "married-filing-jointly" : "single",
    tenure: owner ? "owner" : "renter",
    overrides: owner ? { annualPropertyBill: 7000, propertyReliefAlreadyIncluded: true } : {},
  });
  s.filingUnit.adults.forEach((a, i) => {
    a.age = owner ? [67, 66][i] : [70, 68][i];
    if (pensions[i]) {
      a.annualQualifyingPension = pensions[i];
      a.nyPension = "ordinary";
    }
  });
  return s;
}

function withheld(s: UsScenario) {
  const bar = calculateHousehold(s, data()).results[0];
  assert.equal(bar.tax.netYearlyTax, null);
  assert.equal(bar.tax.eligibleForRanking, false);
  assert.match(JSON.stringify(bar.tax.gaps), /IRA.*individual retirement annuity.*NYC school credit/);
}

for (const row of golden.households)
  test(`NY annual total for wages ${row.wages}, pensions ${row.pensions}, exempt ${!!row.exempt}`, () => {
    const s = scenario(row.wages, row.pensions, row.owner);
    s.household = {};
    for (const a of s.filingUnit.adults) {
      if (row.exempt) a.nyPension = "exempt";
      const gross = row.ss / row.pensions.length;
      if (gross) a.socialSecurityBenefits = { gross, taxable: gross * 0.85, nontaxable: gross * 0.15 };
    }
    const { bar, income, tax } = result(s);
    assert.equal(income.stateReturn.bases[0].taxableIncome, row.taxable);
    assert.equal(cents(tax("city-income")), row.city);
    assert.equal(cents(bar.tax.netYearlyTax), row.total);
    // These positive bills include both school credits. Restore them for line 54.
    const joint = row.pensions.length > 1;
    const school = (joint ? 125 + 37 : 63 + 21) + Math.round((row.taxable - (joint ? 21600 : 12000)) * 0.00228);
    near(
      income.estimatedStateLocalIncomeTaxPaid.value,
      income.stateTaxes[0].netIncomeTax + (tax("city-income") ?? 0) + (row.city ? (school * 8584629) / 20002427 : 0),
      "Schedule A",
    );
  });

test("The line 29 cap belongs to each recipient", () => {
  for (const [first, second, expected] of golden.split) {
    const s = scenario(0, [first, second]);
    assert.equal(city(s), expected);
    s.filingUnit.adults.reverse();
    assert.equal(city(s), expected);
  }
});

test("Payments after 59½ and the January 1 window", () => {
  const s = scenario(0, [60000]);
  const a = s.filingUnit.adults[0];
  a.nyDisabilityPay = 0;
  for (const [age, after, expected] of golden.age) {
    a.age = age;
    if (age === 59 || age === 60) a.nyAfterBirthday = after;
    else delete a.nyAfterBirthday;
    assert.equal(city(s), expected);
  }
  a.age = 60;
  const { tax } = calculateHousehold(s, data()).results[0];
  assert.equal(tax.status, "incomplete");
  assert.match(JSON.stringify(tax.gaps), /nyAfterBirthday/);
  a.januaryFirstBirthday = true;
  assert.equal(city(s), golden.households[0].city);
});

test("School credit income includes taxable benefits and known government pay", () => {
  for (const [wages, pension, expected] of golden.fixed) {
    assert.ok(wages !== null && pension !== null);
    const s = scenario(wages, [pension]);
    if (expected === null) withheld(s);
    else assert.equal(city(s), expected);
  }
  const s = scenario(0, [250000]);
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 100, taxable: 85, nontaxable: 15 };
  withheld(s);
  const mixed = scenario(0, [310001]);
  const a = mixed.filingUnit.adults[0];
  a.nyExemptPension = 250001;
  assert.equal(city(mixed), golden.mixedExempt);
  a.nyExemptPension = 250000;
  withheld(mixed);
  withheld(scenario(0, [260000, 0]));
  withheld(scenario(0, [130000, 130000]));
  const joint = scenario(0, [60000, 250001]);
  joint.filingUnit.adults[1].nyPension = "exempt";
  assert.equal(result(joint).bar.tax.status, "complete");
});

test("NYC rate reduction uses the taxable base, even with federal AGI over the limit", () => {
  for (const [pension, expected] of golden.rateReduction) assert.equal(city(scenario(300000, [pension])), expected);
});

test("Withhold every pension outcome while the $125 school credit is unknown", () => {
  const s = scenario(19200, [231000, 150]);
  const spouse = s.filingUnit.adults[1];
  spouse.age = 70;
  withheld(s);
  spouse.nyPension = "ineligible";
  withheld(s);
  spouse.nyPension = "unclassified";
  withheld(s);
  spouse.annualQualifyingPension = 1;
  withheld(s);
});

test("Federal itemization cannot bring the $27.04 school credit under $15", () => {
  const s = scenario(8970, [241031]);
  Object.assign(s.filingUnit.adults[0], { age: 59, nyAfterBirthday: 241031, nyDisabilityPay: 0 });
  withheld(s);
});

test("Use NY recapture for Yonkers and withhold an unknown school credit whatever the wages", () => {
  assert.equal(city(scenario(110000, [60000])), golden.recapture);
  withheld(scenario(30000, [230000]));
});

test("IT-221 overlaps line 29 only once, and the state household credit reduces Yonkers", () => {
  const s = scenario(0, [18000]);
  s.household.monthlyQualifyingRent = 0;
  Object.assign(s.filingUnit.adults[0], {
    age: 61,
    nyIneligiblePension: 11000,
    nyDisabilityPay: 7000,
    nyDisabilityLine5: 5200,
    nyDisabilityOverlap: 2200,
    disabilityLine1h: 0,
  });
  assert.equal(city(s), golden.disability);
});

test("Head of household, first NYC bracket and exact half-dollar rounding", () => {
  const s = scenario(0, [82200]);
  s.filingUnit.filingStatus = "head-of-household";
  s.filingUnit.dependents.push(child(18));
  assert.equal(city(s), golden.head);
  assert.equal(city(scenario(0, [38000])), golden.firstBand);
  assert.equal(city(scenario(0, [90500])), golden.halfDollar);
});

test("Entered percentages including zero replace the home estimate and survive saved links", () => {
  const s = scenario(30000, [60000]);
  assert.ok(s.homeOverrides);
  s.homeOverrides.countyEffectivePercentOfGross = 1;
  for (const percent of [0, 2]) {
    s.homeOverrides.cityEffectivePercentOfGross = percent;
    const draft = readUsDraft(new URLSearchParams(usScenarioHash(s).slice(1)));
    assert.ok(draft);
    assert.equal(city(wholeDollarScenario(draft)), 300 * percent);
  }
  delete s.homeOverrides.cityEffectivePercentOfGross;
  assert.equal(city(s), golden.households[4].city);
  assert.equal(result(s).tax("county-income"), 300);
  const ambiguous = scenario(0, [260000]);
  assert.ok(ambiguous.homeOverrides);
  ambiguous.homeOverrides.cityEffectivePercentOfGross = 2;
  assert.equal(city(ambiguous), 0);
});

test("New York as destination ignores the home override", () => {
  const s = scenario(30000, [60000], false, "US-PA");
  assert.ok(s.homeOverrides);
  s.homeOverrides.cityEffectivePercentOfGross = 0;
  const bar = calculateHousehold(s, data()).results[0];
  assert.equal(bar.tax.status, "complete");
  assert.equal(cents(bar.tax.lines.find(l => l.id === "city-income")?.amount), golden.households[4].city);
  withheld(scenario(0, [260000], false, "US-PA"));
});

function filed(
  income: number,
  wages: number,
  age: number,
  status: UsScenario["filingUnit"]["filingStatus"] = "single",
) {
  const x = input(
    {
      id: "nyc",
      jurisdiction: ny,
      income,
      status,
      wages: status === "married-filing-jointly" ? [wages, 0] : [wages],
      adultAge: age,
      tenure: "renter",
      tax: 0,
      net: 0,
      expected: {},
    },
    year,
  );
  const local = x.data.localIncome;
  assert.equal(local.status, "available");
  const rate = local.cityEffectivePercentOfGross;
  assert.equal(rate.status, "available");
  x.jurisdictionInputs.cityEffectivePercentOfGross = { ...rate, origin: "Default" };
  Object.assign(x.filingUnit.adults[0], { annualQualifyingPension: income - wages, nyPension: "ordinary" });
  assert.equal(x.federal.pass, "final");
  return { ...x, pass: "final" as const, federal: x.federal, federalTaxSubtraction: 0 };
}

test("A head with one dependent receives line 48 and the residual IT-270 credit", () => {
  const s = scenario(0, [17500]);
  s.filingUnit.filingStatus = "head-of-household";
  s.filingUnit.dependents.push(child(18));
  Object.assign(s.filingUnit.adults[0], { age: 55, nyDisabilityPay: 0 });
  const { bar, income } = result(s);
  assert.equal(income.stateTaxes[0].netIncomeTax, golden.headLowIncome.state);
  assert.equal(cents(bar.tax.netYearlyTax), golden.headLowIncome.total);
});

// Supply a fixed taxable base and zero state liability to isolate NYC before weighting.
function cityDollars(x: ReturnType<typeof filed>, care = 0) {
  const rate = x.jurisdictionInputs.cityEffectivePercentOfGross;
  assert.ok(rate.status === "available" && rate.origin === "Default");
  const payment = newYorkLocal(x, [
    { programId: "nyc-dependent-care-inventory", amount: care, refundable: true, evidence: rate.evidence },
  ]);
  assert.ok(payment);
  const { cityIncomeTax } = payment.returnLines;
  return cents(((cityIncomeTax - (payment.localSupplement?.amount ?? 0)) * 20002427) / 8584629);
}

test("IT-201 line 48 tables 4 and 5 use inclusive federal AGI limits", () => {
  for (const status of ["single", "married-filing-jointly"] as const) {
    const x = filed(30000, 0, 55, status);
    x.base.taxableIncome = 10000;
    for (const [agi, expected] of status === "single" ? golden.singleHousehold : golden.jointHousehold) {
      x.federal.lines.adjustedGrossIncome = agi;
      assert.equal(cityDollars(x), expected);
    }
  }
});

test("The one bill uses the household credit and its NY AGI for EIC", () => {
  const joint = filed(22500, 0, 55, "married-filing-jointly");
  const single = filed(41000, 0, 55);
  single.federal.lines.earnedIncomeCredit = 1000;
  for (const [x, taxable, pension, expected] of [
    [joint, 6450, 1150, golden.oneBill.household],
    [single, 33000, 2000, golden.oneBill.eic],
  ] as const) {
    x.base.taxableIncome = taxable;
    x.filingUnit.adults[0].annualQualifyingPension = pension;
    // No NY tax leaves no Yonkers surcharge.
    x.schedule = { ...x.schedule, taxBeforeCredits: 0 };
    assert.equal(cityDollars(x), expected);
  }
});

test("NYC EIC uses the NY AGI rate worksheet and half-up credit rounding", () => {
  const x = filed(50000, 0, 55);
  x.base.taxableIncome = 10000;
  x.federal.lines.earnedIncomeCredit = 500;
  for (const [agi, credit] of golden.eic) {
    x.base.adjustedGrossIncome = agi;
    assert.equal(cityDollars(x), 228 - credit);
  }
});

test("IT-270 phases out after care and EIC, before school credits", () => {
  const x = filed(40000, 0, 55, "head-of-household");
  x.filingUnit.dependents.push(child(3));
  x.base.taxableIncome = 20000;
  x.base.adjustedGrossIncome = 32000;
  x.federal.lines.earnedIncomeCredit = 1000;
  for (const [agi, expected] of golden.elimination) {
    x.federal.lines.adjustedGrossIncome = agi;
    assert.equal(cityDollars(x), expected);
  }
  x.federal.lines.adjustedGrossIncome = 34839;
  assert.equal(cityDollars(x, 100), 201);
  const joint = filed(40265, 0, 55, "married-filing-jointly");
  joint.filingUnit.dependents.push(child(18));
  joint.base.taxableIncome = 20000;
  assert.equal(cityDollars(joint), golden.jointElimination);
});

test("The filed state return uses its federal AGI and actual state subtraction", () => {
  const x = filed(60000, 0, 70);
  const [base] = unwrap(calculateStateBase(x));
  const schedule = unwrap(calculateStateSchedule({ ...x, base }));
  const price = createStateCreditCalculator({ federalData: year.federal });
  assert.equal(cents(unwrap(price({ ...x, base, schedule })).returnLines.cityIncomeTax), golden.households[0].city);
  x.filingUnit.adults[0].claimableAsDependent = true;
  assert.equal(cents(unwrap(price({ ...x, base, schedule })).returnLines.cityIncomeTax), golden.claimable);
  x.filingUnit.adults[0].claimableAsDependent = false;
  x.federal.lines.adjustedGrossIncome = 250001;
  assert.equal(price({ ...x, base, schedule }).status, "incomplete");
});

test("A dollar of pension timing leaves both filed taxes in the same rows", () => {
  const x = filed(50001, 50000, 59);
  x.filingUnit.adults[0].nyDisabilityPay = 0;
  assert.equal(unwrap(calculateStateBase(x))[0].taxableIncome, 42001);
});

test("Filed timing cannot ignore the NYC rate reduction cliff when state tax is unchanged", () => {
  const x = filed(508001, 508000, 59);
  const adult = x.filingUnit.adults[0];
  adult.nyDisabilityPay = 0;
  const missing = calculateStateBase(x);
  assert.equal(missing.status, "incomplete");
  assert.equal(missing.gaps[0].path, "nyAfterBirthday");
  for (const [after, expected] of golden.filedTiming.entries()) {
    adult.nyAfterBirthday = after;
    assert.equal(unwrap(calculateStateBase(x))[0].taxableIncome, expected);
  }
  delete adult.nyAfterBirthday;
  x.jurisdictionInputs.cityEffectivePercentOfGross = {
    status: "available",
    origin: "User-entered",
    unit: "percent",
    value: 0,
    estimated: false,
  };
  assert.equal(unwrap(calculateStateBase(x))[0].taxableIncome, golden.filedTiming[0]);
});

test("Filed NY returns withhold unclassified pensions even when both state taxes match", () => {
  for (const age of [59, 60, 70]) {
    const x = filed(508001, 508000, age);
    const adult = x.filingUnit.adults[0];
    adult.nyPension = "unclassified";
    const missing = calculateStateBase(x);
    assert.equal(missing.status, "incomplete");
    assert.equal(missing.gaps[0].path, "nyPension");
    delete adult.nyPension;
    assert.equal(calculateStateBase(x).status, "incomplete");
    adult.nyPension = "unclassified";
    x.jurisdictionInputs.cityEffectivePercentOfGross = {
      status: "available",
      origin: "User-entered",
      unit: "percent",
      value: 0,
      estimated: false,
    };
    assert.equal(calculateStateBase(x).status, "complete");
  }
});

test("Standalone NY credits also require a pension class with a supplied taxable base", () => {
  const x = filed(508001, 508000, 59);
  const adult = x.filingUnit.adults[0];
  adult.nyPension = "ineligible";
  adult.nyDisabilityPay = 0;
  const [base] = unwrap(calculateStateBase(x));
  const schedule = unwrap(calculateStateSchedule({ ...x, base }));
  const price = createStateCreditCalculator({ federalData: year.federal });
  adult.nyPension = "unclassified";
  assert.equal(price({ ...x, base, schedule }).status, "incomplete");
  delete adult.nyPension;
  assert.equal(price({ ...x, base, schedule }).status, "incomplete");
});

test("Filed NY credits keep the comparison for two $1 pensions in a single band", () => {
  for (const kind of [undefined, "unclassified", "ineligible", "exempt"] as const) {
    const x = filed(50002, 50000, 55, "married-filing-jointly");
    for (const adult of x.filingUnit.adults)
      Object.assign(adult, { age: 55, annualQualifyingPension: 1, nyPension: kind, disabilityLine1h: 0 });
    const [base] = unwrap(calculateStateBase(x));
    assert.equal(base.taxableIncome, kind === "exempt" ? 33950 : 33952);
    const schedule = unwrap(calculateStateSchedule({ ...x, base }));
    const credits = createStateCreditCalculator({ federalData: year.federal });
    const result = unwrap(credits({ ...x, base, schedule }));
    assert.equal(result.netIncomeTax, blanks.filed.state);
    assert.equal(Number(result.returnLines.cityIncomeTax.toFixed(5)), blanks.filed.local);
  }
});
