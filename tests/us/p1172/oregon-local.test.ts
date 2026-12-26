import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { defaultUsScenario } from "../../../src/ui/country/us-scenario.ts";
import { changeHome, type UsScenario } from "../../../src/us/contracts/household.ts";
import type { TaxLine } from "../../../src/us/contracts/stages.ts";
import type { StateFilingStatus } from "../../../src/us/contracts/values.ts";
import type { UsYearData } from "../../../src/us/data/schema.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateCredits } from "../../../src/us/engine/state/credits/index.ts";
import { oregonLocal } from "../../../src/us/engine/state/credits/regions/w/oregon-local.ts";
import { wageComparison } from "../../../src/us/ui/wages/estimate.ts";
import golden from "./golden.json" with { type: "json" };

const data = productionYear(2026);
const orData = data.jurisdictions.find(j => j.jurisdiction === "US-OR");
if (!orData) throw new Error("missing US-OR");
const orCa = {
  ...data,
  jurisdictions: data.jurisdictions.filter(j => j.jurisdiction === "US-OR" || j.jurisdiction === "US-CA"),
};

function withoutOregonLocal(year: UsYearData): UsYearData {
  const copy = structuredClone(year);
  const oregon = copy.jurisdictions.find(j => j.jurisdiction === "US-OR");
  assert.ok(oregon && oregon.incomeTax.base.status === "available");
  const rule = oregon.incomeTax.base.programs.find(p => p.program === "or-resident-base-v2");
  assert.ok(rule);
  delete rule.params["or-resident-local-v1"];
  return copy;
}

const mainBaseline = withoutOregonLocal(orCa);

function scenario(
  home: "US-OR" | "US-CA",
  status: "single" | "head-of-household" | "married-filing-jointly",
  wages: number,
  options: {
    tenure?: "owner" | "renter";
    children?: number;
    age?: number;
    pension?: number;
    socialSecurity?: number;
    household?: Partial<UsScenario["household"]>;
    overrides?: Omit<NonNullable<UsScenario["homeOverrides"]>, "home" | "year">;
  } = {},
): UsScenario {
  const s = changeHome(defaultUsScenario(), home);
  s.tenure = options.tenure ?? "owner";
  s.filingUnit.filingStatus = status;
  const age = options.age ?? 40;
  const primary = {
    id: "adult-1",
    grossAnnualWages: status === "married-filing-jointly" ? wages / 2 : wages,
    eligibleSsn: true,
    age,
    orSevereDisability: false,
    ...(options.pension !== undefined && {
      annualQualifyingPension: options.pension,
      orPension: "ordinary" as const,
    }),
    ...(options.socialSecurity !== undefined && {
      socialSecurityBenefits: { gross: options.socialSecurity, taxable: options.socialSecurity * 0.85 },
    }),
  };
  s.filingUnit.adults =
    status === "married-filing-jointly"
      ? [primary, { id: "adult-2", grossAnnualWages: wages / 2, eligibleSsn: true, age, orSevereDisability: false }]
      : [primary];
  s.filingUnit.dependents = Array.from({ length: options.children ?? 0 }, (_, i) => ({
    id: `dep-${i + 1}`,
    age: 6 + i * 3,
    relationship: "child" as const,
    monthsInHome: 12,
    fullTimeStudent: false,
    permanentlyDisabled: false,
    eitcQualifyingChild: true,
    childTaxCreditQualifyingChild: true,
    otherDependentCreditEligible: false,
    eligibleSsn: true,
  }));
  if (options.household) s.household = { ...s.household, ...options.household };
  if (options.overrides) s.homeOverrides = { home, year: 2026, ...options.overrides };
  return s;
}

function oregonResult(s: UsScenario, yearData = orCa) {
  const result = calculateHousehold(s, yearData).results.find(r => r.jurisdiction === "US-OR");
  assert.ok(result && result.tax.status === "complete" && result.incomeTax.status === "complete");
  return { ...result, tax: result.tax, incomeTax: result.incomeTax };
}

function lineAssumption(line: TaxLine | undefined) {
  return line && "assumption" in line ? line.assumption : undefined;
}

test("population weights match published 2025 county and 2020 Metro Census sources", () => {
  const w = golden.weights;
  const metro =
    (w.threeCountyPopulation2025 * (w.metroPopulation2020 / w.threeCountyPopulation2020)) / w.statePopulation2025;
  const multnomah = w.multnomahPopulation2025 / w.statePopulation2025;
  assert.ok(Math.abs(metro - w.metroShare) < 1e-12);
  assert.ok(Math.abs(multnomah - w.multnomahShare) < 1e-12);
});

test("Form MET-40 and Form MC-40 filing-status thresholds, separate Tier 1/Tier 2 half-up rounding, and no $10 floor", () => {
  const { metroShare, multnomahShare } = golden.weights;
  const sample = oregonResult(scenario("US-OR", "single", 50_000, { tenure: "renter" }));
  const baseInputs = sample.inputs;
  const baseQuantities = calculateHousehold(scenario("US-OR", "single", 50_000, { tenure: "renter" }), orCa).quantities;
  assert.equal(baseQuantities.workers.status, "complete");
  for (const row of golden.boundaries) {
    const stateStatus = row.status as StateFilingStatus;
    const federalStatus = stateStatus === "married-filing-separately" ? "single" : stateStatus;
    const creditInput = {
      data: orData,
      quantities: baseQuantities,
      filingUnit: {
        filingStatus: federalStatus,
        eligibleForFilingStatus: true as const,
        adults: [
          {
            id: "adult-1",
            grossAnnualWages: row.taxableIncome + 20_000,
            eligibleSsn: true,
            age: 40,
            orSevereDisability: false,
          },
        ],
        dependents: [],
      },
      workers: [{ ...baseQuantities.workers.value[0], grossAnnualWages: row.taxableIncome + 20_000 }],
      base: {
        unitId: "unit-1",
        adultIds: ["adult-1"],
        filingStatus: stateStatus,
        adjustedGrossIncome: row.taxableIncome + 20_000,
        additions: 0,
        subtractions: 0,
        federalTaxSubtraction: 0,
        taxableIncome: row.taxableIncome,
        deduction: 20_000,
        election: "standard" as const,
        exemptions: 0,
        returnLines: {},
      },
      schedule: {
        unitId: "unit-1",
        scheduleTax: 0,
        recapture: 0,
        surcharges: 0,
        taxBeforeCredits: 0,
        returnLines: {},
      },
      jurisdictionInputs: baseInputs,
      federal: {
        pass: "final" as const,
        lines: {
          ...sample.incomeTax.value.federal,
          adjustedGrossIncome: row.taxableIncome + 20_000,
          taxableIncome: row.taxableIncome,
        },
      },
      elections: { federal: "standard" as const, state: "standard" as const },
    } satisfies Parameters<typeof oregonLocal>[0];
    const local = oregonLocal(creditInput);
    const expected = row.metroBill * metroShare + (row.pfaTier1 + row.pfaTier2) * multnomahShare;
    if (expected === 0) {
      assert.equal(local?.lines.countyIncomeTax ?? 0, 0, row.id);
      assert.equal(local?.estimates["county-income"], undefined, row.id);
    } else {
      assert.ok(local, row.id);
      assert.ok(
        Math.abs(local.lines.countyIncomeTax - expected) < 1e-9,
        `${row.id}: ${local.lines.countyIncomeTax} vs ${expected}`,
      );
    }
    const credits = calculateStateCredits(creditInput);
    assert.equal(credits.status, "complete", row.id);
    if (expected === 0) {
      assert.equal(credits.value.returnLines.countyIncomeTax ?? 0, 0, row.id);
    } else {
      assert.ok(Math.abs((credits.value.returnLines.countyIncomeTax ?? 0) - expected) < 1e-9, row.id);
    }
  }
});

test("STEP 0 page scenarios match published Metro and Multnomah forms at home and in comparison column", () => {
  const { metroShare, multnomahShare } = golden.weights;
  for (const row of golden.step0) {
    const s = scenario(row.home as "US-OR" | "US-CA", row.status as "single" | "married-filing-jointly", row.wages);
    const est = wageComparison({ scenario: s, destination: row.home === "US-OR" ? "US-CA" : "US-OR" }, orCa);
    const col = row.home === "US-OR" ? est.home : est.destination;
    assert.equal(col.status, "available");
    assert.equal(col.tax.status, "complete");

    const after = oregonResult(s, orCa);
    const before = oregonResult(s, mainBaseline);
    assert.equal(col.tax.netYearlyTax, after.tax.netYearlyTax);
    assert.equal(
      before.tax.netYearlyTax.toFixed(2),
      row.beforeNet.toFixed(2),
      `${row.status} ${row.home} ${row.wages} before`,
    );
    assert.equal(
      after.tax.netYearlyTax.toFixed(2),
      row.afterNet.toFixed(2),
      `${row.status} ${row.home} ${row.wages} after`,
    );
    assert.equal(after.incomeTax.value.stateReturn.bases[0].taxableIncome, row.orTaxableIncome);

    const expectedCounty = row.metroBill * metroShare + row.pfaBill * multnomahShare;
    assert.equal(expectedCounty.toFixed(4), row.county.toFixed(4));
    const countyLine = after.tax.lines.find(l => l.id === "county-income");
    const cityAfter = after.tax.lines.find(l => l.id === "city-income");
    const cityBefore = before.tax.lines.find(l => l.id === "city-income");
    assert.ok(countyLine && cityAfter && cityBefore);
    assert.equal((countyLine.amount ?? 0).toFixed(4), expectedCounty.toFixed(4));
    assert.equal(cityAfter.amount, cityBefore.amount, "city-income unchanged");

    if (expectedCounty > 0) {
      assert.equal(countyLine.status, "estimated");
      const assumption = lineAssumption(countyLine) ?? "";
      assert.equal(countyLine.householdLocal, true);
      assert.deepEqual(cityAfter, cityBefore);
      assert.match(assumption, /Metro SHS applies in the Metro district \(39\.01% of Oregon residents\)/);
      assert.match(assumption, /Preschool for All applies only in Multnomah County \(18\.61%\)/);
      assert.match(assumption, /Most Oregonians pay neither/);
      const sourceIds = new Set(countyLine.evidence.flatMap(e => e.sources));
      for (const id of [
        "p4-w-population-west",
        "p1157-or-metro-population",
        "p1157-or-counties-2020",
        "p1157-or-met40",
        "p1157-or-mc40",
      ])
        assert.ok(sourceIds.has(id), `missing source ${id}`);
    } else {
      assert.equal(lineAssumption(countyLine), undefined);
    }
  }
});

test("single renter at $500k switches to Oregon itemization via OR-A line 5; federal sales tax election zeroes OR-A line 5", () => {
  // Single renter at $500k has $0 property tax and $0 mortgage interest, so before #1172 OR used $2,910 standard deduction.
  // With preliminary local tax ($3,152.40 county + $99.07 city = $3,251.47 > $2,910), OR switches to itemized via OR-A line 5.
  const renter = scenario("US-OR", "single", 500_000, { tenure: "renter" });
  const before = oregonResult(renter, mainBaseline);
  const after = oregonResult(renter, orCa);
  assert.equal(before.incomeTax.value.elections.state, "standard");
  assert.equal(after.incomeTax.value.elections.state, "itemized");
  assert.equal(after.incomeTax.value.elections.federal, "itemized-income-tax");
  assert.ok(after.incomeTax.value.stateTaxes[0].netIncomeTax < before.incomeTax.value.stateTaxes[0].netIncomeTax);
  assert.equal(after.incomeTax.value.stateTaxes[0].netIncomeTax, 47257);

  // When a taxpayer elects federal sales tax on Schedule A line 5a (via high taxable spending + entered sales rate),
  // Oregon Schedule OR-A line 5 must exclude local income taxes (p414-or-a.txt).
  const salesElect = scenario("US-OR", "single", 200_000, {
    tenure: "renter",
    household: { annualTaxableSpending: 250_000, annualCharitableGifts: 5_000 },
    overrides: { combinedSalesPercent: 10 },
  });
  const salesBefore = oregonResult(salesElect, mainBaseline);
  const salesAfter = oregonResult(salesElect, orCa);
  assert.equal(salesAfter.incomeTax.value.elections.federal, "itemized-sales-tax");
  assert.equal(salesAfter.incomeTax.value.elections.state, "itemized");
  // State tax and OR taxable income must not drop from local income tax when federal sales tax is elected.
  assert.equal(
    salesAfter.incomeTax.value.stateReturn.bases[0].taxableIncome,
    salesBefore.incomeTax.value.stateReturn.bases[0].taxableIncome,
  );
  assert.equal(
    salesAfter.incomeTax.value.stateTaxes[0].netIncomeTax,
    salesBefore.incomeTax.value.stateTaxes[0].netIncomeTax,
  );
  assert.ok((salesAfter.tax.lines.find(l => l.id === "county-income")?.amount ?? 0) > 400);
});

test("user-entered county rate replaces Metro/Multnomah while user-entered city rate preserves it", () => {
  const zeroCounty = oregonResult(
    scenario("US-OR", "single", 300_000, { overrides: { countyEffectivePercentOfGross: 0 } }),
  );
  const baseline = oregonResult(scenario("US-OR", "single", 300_000), mainBaseline);
  assert.equal(zeroCounty.tax.lines.find(l => l.id === "county-income")?.amount, 0);
  assert.equal(lineAssumption(zeroCounty.tax.lines.find(l => l.id === "county-income")), undefined);
  assert.equal(zeroCounty.tax.netYearlyTax, baseline.tax.netYearlyTax);

  const customCounty = oregonResult(
    scenario("US-OR", "single", 300_000, { overrides: { countyEffectivePercentOfGross: 1.5 } }),
  );
  assert.equal(customCounty.tax.lines.find(l => l.id === "county-income")?.amount, 4500);
  assert.equal(lineAssumption(customCounty.tax.lines.find(l => l.id === "county-income")), undefined);

  const customCity = oregonResult(
    scenario("US-OR", "single", 300_000, { overrides: { cityEffectivePercentOfGross: 0 } }),
  );
  assert.equal(customCity.tax.lines.find(l => l.id === "city-income")?.amount, 0);
  assert.ok((customCity.tax.lines.find(l => l.id === "county-income")?.amount ?? 0) > 1200);
});

test("retirement income stays identical to main: pension-only pays $0 and mixed wages+pension excludes pension", () => {
  // High-pension retired senior ($0 wages, $300k pension) is untouched (#1176).
  const retiredOnly = scenario("US-OR", "single", 0, {
    tenure: "renter",
    age: 66,
    pension: 300_000,
    socialSecurity: 40_000,
  });
  const rAfter = oregonResult(retiredOnly, orCa);
  const rBefore = oregonResult(retiredOnly, mainBaseline);
  assert.equal(rAfter.tax.lines.find(l => l.id === "county-income")?.amount, 0);
  assert.equal(rAfter.tax.netYearlyTax, rBefore.tax.netYearlyTax);

  // Mixed wages ($100k) + large pension ($200k): OR TI is ~$288k, but wageTaxable < $125k -> $0.
  const mixedBelow = scenario("US-OR", "single", 100_000, { tenure: "renter", age: 66, pension: 200_000 });
  const mBelowAfter = oregonResult(mixedBelow, orCa);
  const mBelowBefore = oregonResult(mixedBelow, mainBaseline);
  assert.ok(mBelowAfter.incomeTax.value.stateReturn.bases[0].taxableIncome > 250_000);
  assert.equal(mBelowAfter.tax.lines.find(l => l.id === "county-income")?.amount, 0);
  assert.equal(mBelowAfter.tax.netYearlyTax, mBelowBefore.tax.netYearlyTax);

  // Mixed wages ($200k) + pension ($100k): taxes only wage-attributable taxable income (OR TI - taxable pension).
  const mixedAbove = scenario("US-OR", "single", 200_000, { tenure: "renter", age: 66, pension: 100_000 });
  const mAbove = oregonResult(mixedAbove, orCa);
  const base = mAbove.incomeTax.value.stateReturn.bases[0];
  const wageTaxable = base.taxableIncome - (base.returnLines.primaryTaxablePension ?? 0);
  assert.ok(wageTaxable > 128_000 && wageTaxable < 200_000);
  const metro = Math.floor((wageTaxable - 128_000 + 50) / 100);
  const pfa = Math.floor(((wageTaxable - 125_000) * 15 + 500) / 1000);
  const expected = metro * golden.weights.metroShare + pfa * golden.weights.multnomahShare;
  assert.ok(Math.abs((mAbove.tax.lines.find(l => l.id === "county-income")?.amount ?? 0) - expected) < 1e-9);
});

test("joint renters exclude the second spouse's Oregon-taxable pension from both local taxes", () => {
  const joint = scenario("US-OR", "married-filing-jointly", 325_000, { tenure: "renter", age: 67 });
  for (const pension of [0, 100_000]) {
    const spouse = joint.filingUnit.adults[1];
    spouse.annualQualifyingPension = pension;
    spouse.orPension = "ordinary";
    const result = oregonResult(joint);
    assert.equal(result.incomeTax.value.stateReturn.bases[0].returnLines.spouseTaxablePension ?? 0, pension);
    assert.equal(result.tax.lines.find(line => line.id === "county-income")?.amount?.toFixed(2), "714.78");
  }
});

test("at least 300 below-threshold Oregon households equal main to the cent and all other 50 jurisdictions are unchanged", () => {
  let checked = 0;
  for (const status of ["single", "head-of-household", "married-filing-jointly"] as const) {
    const wages =
      status === "single"
        ? [
            0, 15_000, 25_000, 35_000, 45_000, 55_000, 65_000, 75_000, 85_000, 95_000, 105_000, 115_000, 120_000,
            125_000, 130_000, 134_000,
          ]
        : [
            0, 20_000, 40_000, 60_000, 80_000, 100_000, 120_000, 140_000, 160_000, 175_000, 185_000, 195_000, 200_000,
            205_000, 210_000, 212_000,
          ];
    for (const wage of wages) {
      for (const tenure of ["owner", "renter"] as const) {
        for (const home of ["US-OR", "US-CA"] as const) {
          for (const children of status === "head-of-household" ? [1, 2] : [0, 1]) {
            const s = scenario(home, status, wage, { tenure, children });
            const after = oregonResult(s, orCa);
            const ti = after.incomeTax.value.stateReturn.bases[0].taxableIncome;
            const threshold = status === "single" ? 125_000 : 200_000;
            if (ti > threshold) continue;
            const before = oregonResult(s, mainBaseline);
            assert.equal(
              after.tax.netYearlyTax,
              before.tax.netYearlyTax,
              `${status} ${wage} ${tenure} ${home} ${children}`,
            );
            const countyLine = after.tax.lines.find(l => l.id === "county-income");
            assert.equal(countyLine?.amount, 0);
            assert.equal(lineAssumption(countyLine), undefined);
            checked++;
          }
        }
      }
    }
  }
  assert.ok(checked >= 300, `expected >= 300 below-threshold households, checked ${checked}`);

  // All 50 non-Oregon jurisdictions are byte-identical on a $500k household.
  const fullBaseline = withoutOregonLocal(data);
  const high = scenario("US-CA", "single", 500_000);
  const afterAll = calculateHousehold(high, data);
  const beforeAll = calculateHousehold(high, fullBaseline);
  let nonOregon = 0;
  for (const col of afterAll.results) {
    if (col.jurisdiction === "US-OR") continue;
    const prev = beforeAll.results.find(r => r.jurisdiction === col.jurisdiction);
    assert.ok(prev);
    assert.deepEqual(col.tax, prev.tax, col.jurisdiction);
    nonOregon++;
  }
  assert.equal(nonOregon, 50);
});
