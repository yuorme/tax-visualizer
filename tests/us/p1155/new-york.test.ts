import assert from "node:assert/strict";
import test from "node:test";
import { readUsDraft, usScenarioHash } from "../../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { wholeDollarScenario } from "../../../src/us/ui/wages/draft.ts";
import { input, complete as unwrap } from "../p6c-sc/helpers.ts";
import { child, complete, household, near, year } from "../p414-midwest/production.ts";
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
    near(
      income.estimatedStateLocalIncomeTaxPaid.value,
      income.stateTaxes[0].netIncomeTax + (tax("city-income") ?? 0),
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

test("NYC rate reduction uses each taxable base, even with federal AGI over the limit", () => {
  for (const [pension, expected] of golden.rateReduction) assert.equal(city(scenario(300000, [pension])), expected);
});

test("Recompute NY recapture for Yonkers and cancel the fixed credit when both bills absorb it", () => {
  assert.equal(city(scenario(110000, [60000])), golden.recapture);
  assert.equal(city(scenario(30000, [230000])), golden.cancellation);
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

test("The filed state return uses its federal AGI and actual state subtraction", () => {
  const x = input(
    {
      id: "nyc",
      jurisdiction: ny,
      income: 60000,
      wages: [0],
      adultAge: 70,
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
  Object.assign(x.filingUnit.adults[0], { annualQualifyingPension: 60000, nyPension: "ordinary" });
  assert.equal(x.federal.pass, "final");
  const [base] = unwrap(calculateStateBase({ ...x, pass: "final", federal: x.federal, federalTaxSubtraction: 0 }));
  const schedule = unwrap(calculateStateSchedule({ ...x, base }));
  const price = createStateCreditCalculator({ federalData: year.federal });
  assert.equal(cents(unwrap(price({ ...x, base, schedule })).returnLines.cityIncomeTax), golden.households[0].city);
  x.federal.lines.adjustedGrossIncome = 250001;
  assert.equal(price({ ...x, base, schedule }).status, "incomplete");
});
