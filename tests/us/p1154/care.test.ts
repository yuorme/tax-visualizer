import assert from "node:assert/strict";
import test from "node:test";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { paLocalWages } from "../../../src/us/engine/state/local-income.ts";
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

test("PA forgiveness ignores the benefit while the Philadelphia refund covers tax withheld on it", () => {
  const row = golden.petition;
  const base = { wages: [row.wages], ages: row.ages };
  const before = price(scenario(base));
  const after = price(scenario({ ...base, excluded: row.excluded }));
  assert.equal(after.credit("pa-tax-forgiveness"), before.credit("pa-tax-forgiveness"));
  assert.ok(before.credit("pa-tax-forgiveness") > 0);
  near(after.local.wage, row.philadelphia, "withholding");
  near(after.local.refund, row.refund, "reduction to 1.5%");
});

test("PA entered city rate stays a percentage of entered wages", () => {
  const overrides = { home: "US-PA", year: 2026, cityEffectivePercentOfGross: 1 } as const;
  const p = price(scenario({ wages: [70000], ages: [4], excluded: 5000, overrides }));
  near(p.tax("city-income"), 700, "1% of $70,000, excluding the benefit as Act 32 does");
  near(p.tax("pa-employee-unemployment"), 52.5, "unemployment still counts it");
});
