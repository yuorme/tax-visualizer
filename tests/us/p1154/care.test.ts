import assert from "node:assert/strict";
import test from "node:test";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { paForgiveness } from "../../../src/us/engine/state/credits/regions/ne/income.ts";
import { paLocalWages } from "../../../src/us/engine/state/local-income.ts";
import { input } from "../p6c-sc/helpers.ts";
import { child, complete, household, near, year } from "../p414-south-central/production.ts";
import golden from "./golden.json" with { type: "json" };

type Case = { wages: number[]; ages: number[]; excluded?: number; overrides?: UsScenario["homeOverrides"] };

function scenario({ wages, ages, excluded, overrides }: Case) {
  const s = household("US-PA", {
    status: wages.length > 1 ? "married-filing-jointly" : "head-of-household",
    wages,
    dependents: ages.map(age => child(age)),
    overrides,
  });
  s.pa1000 = { permanentlyDisabledUnableToWork: false, widowedDuringYear: false };
  s.filingUnit.dependentCare = {
    persons: ages.map(age => ({ personId: `child-${age}`, ageAtCare: age, netExpenses: 3000 })),
    ...(excluded !== undefined && { excludedDependentCareBenefits: excluded }),
  };
  return s;
}

function price(s: UsScenario) {
  const result = complete(s);
  const { quantities } = calculateHousehold(s, year);
  assert.equal(quantities.workers.status, "complete");
  const data = year.jurisdictions.find(j => j.jurisdiction === "US-PA");
  assert.ok(data);
  const local = paLocalWages({
    data,
    workers: quantities.workers.value,
    filingUnit: s.filingUnit,
    jurisdictionInputs: result.bar.inputs,
  });
  const line = (id: string) => result.bar.tax.lines.find(l => l.id === id);
  const taxable = result.income.stateReturn.bases.map(b => b.taxableIncome);
  return { ...result, local, taxable, entry: line, total: result.bar.tax.netYearlyTax ?? Number.NaN };
}

const others = (p: ReturnType<typeof price>) =>
  p.bar.tax.lines
    .filter(l => l.jurisdiction === "US-PA" && !["city-income", "pa-employee-unemployment"].includes(l.id))
    .filter(l => l.category !== "income")
    .map(l => [l.id, l.amount]);

for (const row of golden.rows)
  test(`PA care benefits count for Philadelphia and unemployment only: ${row.id}`, () => {
    const before = price(scenario({ ...row, excluded: undefined }));
    const after = price(scenario(row));
    // Act 34 of 2023 keeps the benefit out of state pay, so Act 32 pay and the fee floors do not move.
    assert.deepEqual(after.taxable, [row.stateTaxable]);
    assert.equal(after.local.eit, before.local.eit);
    assert.equal(after.local.lst, before.local.lst);
    near(after.local.wage, row.philadelphia, "Philadelphia wage tax");
    near(after.tax("pa-employee-unemployment"), row.unemployment, "unemployment tax");
    near(
      after.local.wage - before.local.wage + (row.unemployment - (before.tax("pa-employee-unemployment") ?? 0)),
      row.increase,
      "added tax",
    );
    assert.deepEqual(others(after), others(before));
  });

test("PA with no excluded benefits matches an explicit zero to the cent and shows no assumption", () => {
  const blank = price(scenario({ wages: [100000, 65000], ages: [2, 4] }));
  const zero = price(scenario({ wages: [100000, 65000], ages: [2, 4], excluded: 0 }));
  assert.equal(zero.total, blank.total);
  for (const p of [blank, zero]) {
    assert.doesNotMatch(JSON.stringify(p.entry("city-income")), /set aside/);
    assert.equal(JSON.stringify(p.entry("pa-employee-unemployment")).includes("assumption"), false);
  }
});

test("PA discloses the pay assumption and its employer-funded exception", () => {
  const p = price(scenario({ wages: [70000], ages: [4], excluded: 5000 }));
  assert.match(
    JSON.stringify(p.entry("city-income")),
    /Dependent care benefits assumed set aside from pay.*in its own facility is an exception/,
  );
  const uc = p.entry("pa-employee-unemployment");
  assert.equal(uc?.status, "estimated");
  assert.match(JSON.stringify(uc), /assumed set aside from pay/);
});

test("PA reads the exclusion from an older saved claim", () => {
  const s = scenario({ wages: [70000], ages: [4] });
  delete s.filingUnit.dependentCare;
  s.filingUnit.paScheduleDC = {
    qualifyingExpenses: [3000],
    receivedFederalCredit: true,
    excludedDependentCareBenefits: 5000,
  };
  near(price(s).tax("pa-employee-unemployment"), 52.5, "75,000 × 0.07%");
});

function family(wages: number[], excluded?: number) {
  const s = scenario({ wages, ages: [2, 4], excluded });
  s.household.monthlyQualifyingRent = 0;
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  care.persons[0].netExpenses = 4000;
  return s;
}

function paResult(s: UsScenario, withheld: boolean) {
  const jurisdictions = year.jurisdictions.filter(j => j.jurisdiction === "US-PA");
  const {
    results: [bar],
  } = calculateHousehold(s, { ...year, jurisdictions });
  assert.equal(bar.tax.eligibleForRanking, !withheld);
  if (withheld) {
    assert.equal(bar.tax.netYearlyTax, null);
    assert.equal(bar.incomeTax.status, "incomplete");
    assert.match(bar.incomeTax.gaps[0].reason, /who paid for dependent care.*#1154/);
  } else assert.equal(bar.tax.status, "complete");
  return bar;
}

function filed(wages: number[], tax: number, excluded: number) {
  const x = input(
    {
      id: "PA Schedule SP",
      jurisdiction: "US-PA",
      programs: ["pa-tax-forgiveness-relationships"],
      income: wages.reduce((sum, w) => sum + w),
      wages,
      childAges: [2, 4],
      status: wages.length === 2 ? "married-filing-jointly" : "head-of-household",
      tax,
      expected: {},
      net: 0,
    },
    year,
  );
  assert.equal(x.federal.pass, "final");
  x.federal.lines.additionalLines = { careExcludedBenefits: excluded };
  return x;
}

for (const row of golden.petitions)
  test(`PA Schedule SP and Philadelphia petition on $${row.wages.join(" + $")} plus $${row.excluded}`, () => {
    const x = filed(row.wages, row.tax, row.excluded);
    const credits = x.data.incomeTax.credits;
    assert.equal(credits.status, "available");
    const params = credits.programs[0].params;
    const amount = paForgiveness(x, params, 2, row.excluded);
    const city = paLocalWages(x);
    assert.equal(amount, row.forgiveness);
    near(city.wage, row.philadelphia, "withholding");
    near(city.refund, row.refund, "employee-funded refund");
    // The reviewed head used the pre-contribution SP percentage on all city pay.
    const oldAward = paForgiveness(x, params, 2, 0);
    const oldRefund = oldAward
      ? row.philadelphia - (((x.base.taxableIncome + row.excluded) * 1574281) / 13059432) * 0.015
      : 0;
    assert.equal(+(oldAward - amount + oldRefund - city.refund).toFixed(2), row.correction);
    const bar = paResult(family(row.wages, row.excluded), row.withheld);
    near(-(bar.tax.lines.find(l => l.id === "pa-philadelphia-wage-refund")?.amount ?? 0), row.refund, "petition");
  });

test("PA uses the exact refund difference even when both households get full forgiveness", () => {
  for (const row of golden.refundOnly) {
    const bar = paResult(family([18000], row.excluded), row.withheld);
    near(-(bar.tax.lines.find(l => l.id === "pa-philadelphia-wage-refund")?.amount ?? 0), row.refund, "refund");
  }
});

test("PA filed exclusion overrides a stale claim in either direction, including zero", () => {
  const calculate = createStateCreditCalculator({ federalData: year.federal });
  for (const excluded of [0, 5000]) {
    const x = filed([24000], 737, excluded);
    x.filingUnit.paScheduleDC = {
      qualifyingExpenses: [4000, 3000],
      receivedFederalCredit: false,
      excludedDependentCareBenefits: 5000 - excluded,
    };
    const result = calculate(x);
    assert.equal(result.status, excluded ? "incomplete" : "complete");
    if (result.status === "complete") assert.equal(result.value.netIncomeTax, 0);
    else assert.equal(result.gaps[0].path, "excludedDependentCareBenefits");
    near(paLocalWages(x).refund, excluded ? 0 : 64.73337687446634, "filed petition");
  }
});

test("PA withholds even a dollar of lost forgiveness at an entered city rate", () => {
  const calculate = createStateCreditCalculator({ federalData: year.federal });
  for (const tax of [1, 15, 16]) {
    const result = calculate(filed([24000], tax, 5000));
    assert.equal(result.status, "incomplete");
    assert.equal(result.gaps[0].path, "excludedDependentCareBenefits");
  }
});

test("PA combines both spouses before testing the funding difference", () => {
  const x = filed([16000, 16000], 8, 7500);
  const selectedUnits = x.filingUnit.adults.map(({ id }) => ({
    base: { ...x.base, unitId: id, adultIds: [id], filingStatus: "married-filing-separately" as const },
    schedule: { ...x.schedule, unitId: id },
  }));
  const calculate = createStateCreditCalculator({ selectedUnits });
  for (const unit of selectedUnits) {
    const result = calculate({ ...x, ...unit });
    assert.equal(result.status, "incomplete");
    assert.equal(result.gaps[0].path, "excludedDependentCareBenefits");
  }
});

test("PA withholds when a larger petition offsets lost forgiveness", () => {
  // A $28 filed liability loses $25 at the last 10% step. The extra $13.49 refund offsets part of it.
  const x = filed([22750], 28, 5000);
  x.jurisdictionInputs.cityEffectivePercentOfGross = paResult(
    family([20500], 5000),
    true,
  ).inputs.cityEffectivePercentOfGross;
  const result = createStateCreditCalculator()(x);
  assert.equal(result.status, "incomplete");
  assert.equal(result.gaps[0].path, "excludedDependentCareBenefits");
});

test("PA never refunds a dependent spouse's care withholding to the other worker", () => {
  for (const dependent of [0, 1]) {
    const x = filed([8000, 8000], 491, 5000);
    x.filingUnit.adults[dependent].claimableAsDependent = true;
    near(paLocalWages(x).refund, 21.57779229148878, "one approved worker");
  }
});

test("PA zero and blank exclusions retain the original low-income total", () => {
  for (const excluded of [undefined, 0])
    assert.equal(paResult(family([24000], excluded), false).tax.netYearlyTax?.toFixed(2), "-10846.23");
});

test("PA entered city rate stays a percentage of entered wages", () => {
  const overrides = { home: "US-PA", year: 2026, cityEffectivePercentOfGross: 1 } as const;
  const p = price(scenario({ wages: [70000], ages: [4], excluded: 5000, overrides }));
  near(p.tax("city-income"), 700, "1% of $70,000, excluding the benefit as Act 32 does");
  near(p.tax("pa-employee-unemployment"), 52.5, "unemployment still counts it");
});

for (const row of golden.funding) {
  const status = row.single ? "single" : "head-of-household";
  test(`PA funding review: ${status}, $${row.wages} plus $${row.excluded}`, () => {
    const s = scenario({ wages: [row.wages], ages: [2], excluded: row.excluded });
    s.filingUnit.filingStatus = status;
    s.filingUnit.adults[0].annualHealthPremium = row.premium;
    assert.ok(s.filingUnit.dependentCare);
    s.filingUnit.dependentCare.persons[0].netExpenses = row.expenses;
    if (row.owner) {
      s.tenure = "owner";
      s.homeOverrides = { home: "US-PA", year: 2026, annualPropertyBill: 6000 };
    } else s.household.monthlyQualifyingRent = row.senior ? 1200 : 0;
    if (row.senior) {
      s.filingUnit.adults[0].age = 67;
      Object.assign(s.pa1000 ?? {}, { householdIncomeLine13: row.wages, landlordPaidTaxOrPilt: true });
    }
    const bar = paResult(s, row.withheld);
    const refund =
      row.wages + row.excluded <= 18250
        ? (row.wages + row.excluded) * (1574281 / 13059432) * ((0.0374 * 181 + 0.03735 * 184) / 365 - 0.015)
        : 0;
    near(-(bar.tax.lines.find(l => l.id === "pa-philadelphia-wage-refund")?.amount ?? 0), refund, "employee petition");
    if (!row.withheld) assert.match(JSON.stringify(bar.tax.lines), /assumed set aside from pay/);
  });
}
