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
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { wageComparison } from "../../../src/us/ui/wages/estimate.ts";
import golden from "./golden.json" with { type: "json" };

const data = productionYear(2026);
const orData = data.jurisdictions.find(j => j.jurisdiction === "US-OR");
if (!orData) throw new Error("missing US-OR");
const orCa = {
  ...data,
  jurisdictions: data.jurisdictions.filter(j => j.jurisdiction === "US-OR" || j.jurisdiction === "US-CA"),
};

function withoutOregonCity(year: UsYearData): UsYearData {
  const copy = structuredClone(year);
  const oregon = copy.jurisdictions.find(j => j.jurisdiction === "US-OR");
  assert.ok(oregon && oregon.incomeTax.base.status === "available");
  const rule = oregon.incomeTax.base.programs.find(p => p.program === "or-resident-base-v2");
  assert.ok(rule);
  delete rule.params["or-resident-city-v1"];
  return copy;
}

const baseline = withoutOregonCity(orCa);

function scenario(
  home: "US-OR" | "US-CA",
  status: "single" | "head-of-household" | "married-filing-jointly",
  wages: readonly number[],
  options: {
    tenure?: "owner" | "renter";
    children?: number;
    ages?: readonly number[];
    pension?: number;
    socialSecurity?: number;
    traditional401k?: readonly number[];
    roth401k?: readonly number[];
    healthPremium?: readonly number[];
    healthTreatment?: "section125" | "after-tax";
    household?: Partial<UsScenario["household"]>;
    overrides?: Omit<NonNullable<UsScenario["homeOverrides"]>, "home" | "year">;
  } = {},
): UsScenario {
  const s = changeHome(defaultUsScenario(), home);
  s.tenure = options.tenure ?? "renter";
  s.filingUnit.filingStatus = status;
  s.filingUnit.adults = wages.map((gross, i) => ({
    id: `adult-${i + 1}`,
    grossAnnualWages: gross,
    eligibleSsn: true,
    age: options.ages?.[i] ?? 40,
    orSevereDisability: false,
    ...(i === 0 && options.pension !== undefined
      ? { annualQualifyingPension: options.pension, orPension: "ordinary" as const }
      : {}),
    ...(i === 0 && options.socialSecurity !== undefined
      ? { socialSecurityBenefits: { gross: options.socialSecurity, taxable: options.socialSecurity * 0.85 } }
      : {}),
    ...(options.traditional401k?.[i] !== undefined ? { traditional401kAnnual: options.traditional401k[i] } : {}),
    ...(options.roth401k?.[i] !== undefined ? { roth401kAnnual: options.roth401k[i] } : {}),
    ...(options.healthPremium?.[i] !== undefined ? { annualHealthPremium: options.healthPremium[i] } : {}),
    ...(options.healthTreatment ? { healthPremiumTreatment: options.healthTreatment } : {}),
  }));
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

test("population weights match 2025 Census places and state total", () => {
  const w = golden.weights;
  assert.ok(Math.abs(w.portlandPopulation2025 / w.statePopulation2025 - w.portlandShare) < 1e-12);
  assert.ok(Math.abs(w.eugenePopulation2025 / w.statePopulation2025 - w.eugeneShare) < 1e-12);
});

test("Portland Arts Tax and Eugene Payroll Tax exact boundaries: thresholds, dependent deductions, age 18, H1/H2 min wage", () => {
  const { portlandShare, eugeneShare } = golden.weights;
  const sample = oregonResult(scenario("US-OR", "single", [50_000]));
  const baseInputs = sample.inputs;
  const baseQuantities = calculateHousehold(scenario("US-OR", "single", [50_000]), orCa).quantities;
  assert.equal(baseQuantities.workers.status, "complete");
  const templateWorker = baseQuantities.workers.value[0];

  for (const row of golden.boundaries) {
    const stateStatus = row.status as StateFilingStatus;
    const federalStatus = stateStatus === "married-filing-separately" ? "single" : stateStatus;
    const adults = row.ages.map((age, i) => ({
      id: `adult-${i + 1}`,
      grossAnnualWages: row.workers[i][0],
      eligibleSsn: true,
      age,
      orSevereDisability: false,
    }));
    const workers = row.workers.map(([gross, subject], i) => ({
      ...templateWorker,
      workerId: `adult-${i + 1}`,
      grossAnnualWages: gross,
      federalIncomeWages: subject,
    }));
    const dependents = Array.from({ length: row.dependents }, (_, i) => ({
      id: `dep-${i + 1}`,
      age: 7 + i,
      relationship: "child" as const,
      monthsInHome: 12,
      fullTimeStudent: false,
      permanentlyDisabled: false,
      eitcQualifyingChild: true,
      childTaxCreditQualifyingChild: true,
      otherDependentCreditEligible: false,
      eligibleSsn: true,
    }));
    const creditInput = {
      data: orData,
      quantities: baseQuantities,
      filingUnit: {
        filingStatus: federalStatus,
        eligibleForFilingStatus: true as const,
        adults,
        dependents,
      },
      workers,
      base: {
        unitId: "unit-1",
        adultIds: adults.map(a => a.id),
        filingStatus: stateStatus,
        adjustedGrossIncome: row.taxableIncome + 10_000,
        additions: 0,
        subtractions: 0,
        federalTaxSubtraction: 0,
        taxableIncome: row.taxableIncome,
        deduction: 10_000,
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
          adjustedGrossIncome: row.taxableIncome + 10_000,
          taxableIncome: row.taxableIncome,
        },
      },
      elections: { federal: "standard" as const, state: "standard" as const },
    } satisfies Parameters<typeof oregonLocal>[0];

    const expected = row.portlandBill * portlandShare + row.eugeneBill * eugeneShare;
    const local = oregonLocal(creditInput);
    assert.ok(local, row.id);
    assert.ok(
      Math.abs(local.lines.cityIncomeTax - expected) < 1e-9,
      `${row.id}: got ${local.lines.cityIncomeTax}, expected ${expected}`,
    );
    assert.ok(local.estimates["city-income"], row.id);

    const credits = calculateStateCredits(creditInput);
    assert.equal(credits.status, "complete", row.id);
    assert.ok(Math.abs((credits.value.returnLines.cityIncomeTax ?? 0) - expected) < 1e-9, row.id);
  }
});

test("STEP 0 page scenarios reproduce issue #1203 annual totals (+$14.69, +$83.19, +$77.22) and UI householdLocal display", () => {
  for (const row of golden.step0) {
    const s = scenario("US-OR", row.status as "single" | "married-filing-jointly", row.wages, {
      tenure: row.tenure as "renter",
    });
    const est = wageComparison({ scenario: s, destination: "US-CA" }, orCa);
    assert.equal(est.home.status, "available");
    assert.equal(est.home.tax.status, "complete");

    const before = oregonResult(s, baseline);
    const after = oregonResult(s, orCa);
    assert.equal(est.home.tax.netYearlyTax, after.tax.netYearlyTax, row.id);
    assert.equal(before.tax.netYearlyTax.toFixed(2), row.beforeNet.toFixed(2), `${row.id} before`);
    assert.equal(after.tax.netYearlyTax.toFixed(2), row.afterNet.toFixed(2), `${row.id} after`);

    const cityBefore = before.tax.lines.find(l => l.id === "city-income");
    const cityAfter = after.tax.lines.find(l => l.id === "city-income");
    assert.ok(cityBefore && cityAfter && cityAfter.status === "estimated");
    assert.equal((cityBefore.amount ?? 0).toFixed(4), row.beforeCity.toFixed(4), `${row.id} beforeCity`);
    assert.equal((cityAfter.amount ?? 0).toFixed(4), row.afterCity.toFixed(4), `${row.id} afterCity`);
    assert.equal(cityAfter.householdLocal, true, `${row.id} householdLocal`);
    const assumption = lineAssumption(cityAfter) ?? "";
    assert.match(assumption, /work all year with even monthly pay in your city of residence/);
    assert.match(assumption, /14\.86% of Oregon residents/);
    assert.match(assumption, /4\.18%/);
    const sourceIds = new Set(cityAfter.evidence.flatMap(e => e.sources));
    for (const id of [
      "p4-w-population-west",
      "p1203-or-pcc-6-10",
      "p4-w-or-arts",
      "p4-w-or-fpl-2026",
      "p4-w-or-eugene",
      "p4-w-or-eugene-guide",
      "p1203-or-boli-schedule",
    ])
      assert.ok(sourceIds.has(id), `${row.id} missing source ${id}`);

    // Topic editor shows "Estimated tax $X.XX" (no bogus percentage).
    const topic = topicEstimate({ scenario: s }, orCa);
    const cityField = fieldsFor("Household", s, viewSchema.parse({}), topic).find(
      f => f.id === "cityEffectivePercentOfGross",
    );
    assert.ok(cityField, row.id);
    assert.equal(cityField.effective, `Estimated tax $${(cityAfter.amount ?? 0).toFixed(2)}`);
  }
});

test("Eugene subject wages exclude §125 health and traditional 401(k) but keep Roth 401(k) and after-tax health", () => {
  const { portlandShare, eugeneShare } = golden.weights;
  // Single $50,000 gross, $2,000 §125 health, $5,000 traditional 401k, $3,000 Roth 401k -> subject = $43,000.
  const preTax = oregonResult(
    scenario("US-OR", "single", [50_000], {
      healthPremium: [2_000],
      healthTreatment: "section125",
      traditional401k: [5_000],
      roth401k: [3_000],
    }),
  );
  const expectedPreTax = 50 * portlandShare + 43_000 * 0.0044 * eugeneShare;
  assert.ok(Math.abs((preTax.tax.lines.find(l => l.id === "city-income")?.amount ?? 0) - expectedPreTax) < 1e-9);

  // Same wages with after-tax health ($2,000) and Roth 401(k) ($5,000), $0 traditional -> subject = $50,000.
  const afterTax = oregonResult(
    scenario("US-OR", "single", [50_000], {
      healthPremium: [2_000],
      healthTreatment: "after-tax",
      traditional401k: [0],
      roth401k: [5_000],
    }),
  );
  const expectedAfterTax = 50 * portlandShare + 50_000 * 0.0044 * eugeneShare;
  assert.ok(Math.abs((afterTax.tax.lines.find(l => l.id === "city-income")?.amount ?? 0) - expectedAfterTax) < 1e-9);
});

test("joint one-earner and two-earner, HoH, zero wages, and retired pension households", () => {
  const { portlandShare, eugeneShare } = golden.weights;

  // Joint 1-earner ($100k + $0): both adults >= 18 owe $100 Portland (no $1,000 individual test in 2026).
  const mfjOne = oregonResult(scenario("US-OR", "married-filing-jointly", [100_000, 0]));
  const expectedMfjOne = 100 * portlandShare + (100_000 - 7_471) * 0.0044 * eugeneShare;
  assert.ok(Math.abs((mfjOne.tax.lines.find(l => l.id === "city-income")?.amount ?? 0) - expectedMfjOne) < 1e-9);

  // Joint 2-earner ($60k + $25k): earner 2 is under Eugene's $31,304 threshold ($0 Eugene); Portland is $100.
  const mfjTwo = oregonResult(scenario("US-OR", "married-filing-jointly", [60_000, 25_000]));
  const expectedMfjTwo = 100 * portlandShare + (60_000 - 7_471) * 0.0044 * eugeneShare;
  assert.ok(Math.abs((mfjTwo.tax.lines.find(l => l.id === "city-income")?.amount ?? 0) - expectedMfjTwo) < 1e-9);

  // Head of household ($55k, 1 child): OR TI = $42,593; after $2,840 dependent deduction -> $39,753 <= $40,000 -> $0 Portland!
  const hohBelow = oregonResult(scenario("US-OR", "head-of-household", [55_000], { children: 1 }));
  assert.ok(
    Math.abs(
      (hohBelow.tax.lines.find(l => l.id === "city-income")?.amount ?? 0) - (55_000 - 7_471) * 0.0044 * eugeneShare,
    ) < 1e-9,
  );

  // Head of household ($70k, 1 child): OR TI well above $42,840 -> $50 Portland + Eugene!
  const hohAbove = oregonResult(scenario("US-OR", "head-of-household", [70_000], { children: 1 }));
  const expectedHohAbove = 50 * portlandShare + (70_000 - 7_471) * 0.0044 * eugeneShare;
  assert.ok(Math.abs((hohAbove.tax.lines.find(l => l.id === "city-income")?.amount ?? 0) - expectedHohAbove) < 1e-9);

  // Zero wages -> $0 city tax, still householdLocal (no bogus percentage).
  const zero = oregonResult(scenario("US-OR", "single", [0]));
  const zeroCity = zero.tax.lines.find(l => l.id === "city-income");
  assert.equal(zeroCity?.amount, 0);
  assert.equal(zeroCity?.householdLocal, true);

  // Retired senior with $300k pension and $0 wages -> $0 city tax, identical to baseline (#1176).
  const retired = scenario("US-OR", "single", [0], { ages: [66], pension: 300_000, socialSecurity: 40_000 });
  const rAfter = oregonResult(retired, orCa);
  const rBefore = oregonResult(retired, baseline);
  assert.equal(rAfter.tax.lines.find(l => l.id === "city-income")?.amount, 0);
  assert.equal(rAfter.tax.netYearlyTax, rBefore.tax.netYearlyTax);

  // Mixed $20k wages + $100k ordinary pension: wageTaxable excludes pension (<= $20k) -> $0 Portland and $0 Eugene (#1176).
  const mixed = oregonResult(scenario("US-OR", "single", [20_000], { ages: [66], pension: 100_000 }));
  assert.ok(mixed.incomeTax.value.stateReturn.bases[0].taxableIncome > 100_000);
  assert.equal(mixed.tax.lines.find(l => l.id === "city-income")?.amount, 0);
});

test("high-income itemizer deducts both city taxes on Schedule A and OR-A; sales tax election zeroes OR-A line 5; entered % overrides", () => {
  // Single $300k owner: both Portland and Eugene enter Schedule A line 5a and OR-A line 5, while preliminary
  // withholding separates Eugene from Portland/Metro/Multnomah.
  const owner = oregonResult(scenario("US-OR", "single", [300_000], { tenure: "owner" }));
  assert.equal(owner.incomeTax.value.elections.federal, "itemized-income-tax");
  assert.equal(owner.incomeTax.value.elections.state, "itemized");
  const city = owner.tax.lines.find(l => l.id === "city-income")?.amount ?? 0;
  const county = owner.tax.lines.find(l => l.id === "county-income")?.amount ?? 0;
  assert.equal(city.toFixed(4), "62.2936");
  assert.ok((owner.incomeTax.value.preliminaryLocalPayment ?? 0) > city + county);

  // Federal sales-tax election zeroes OR-A line 5 (ORS 316.821) so city tax does not lower OR tax.
  const salesScenario = scenario("US-OR", "single", [200_000], {
    tenure: "renter",
    household: { annualTaxableSpending: 250_000, annualCharitableGifts: 5_000 },
    overrides: { combinedSalesPercent: 10 },
  });
  const salesAfter = oregonResult(salesScenario, orCa);
  const salesZeroCity = oregonResult(
    scenario("US-OR", "single", [200_000], {
      tenure: "renter",
      household: { annualTaxableSpending: 250_000, annualCharitableGifts: 5_000 },
      overrides: { combinedSalesPercent: 10, cityEffectivePercentOfGross: 0 },
    }),
    orCa,
  );
  assert.equal(salesAfter.incomeTax.value.elections.federal, "itemized-sales-tax");
  assert.equal(salesAfter.incomeTax.value.elections.state, "itemized");
  assert.equal(
    salesAfter.incomeTax.value.stateReturn.bases[0].taxableIncome,
    salesZeroCity.incomeTax.value.stateReturn.bases[0].taxableIncome,
  );
  assert.equal(
    salesAfter.incomeTax.value.stateTaxes[0].netIncomeTax,
    salesZeroCity.incomeTax.value.stateTaxes[0].netIncomeTax,
  );

  // Entered cityEffectivePercentOfGross replaces the estimate completely (and clears householdLocal).
  const customCity = oregonResult(
    scenario("US-OR", "single", [300_000], { tenure: "owner", overrides: { cityEffectivePercentOfGross: 1.5 } }),
  );
  const customCityLine = customCity.tax.lines.find(l => l.id === "city-income");
  assert.equal(customCityLine?.amount, 4500);
  assert.equal(customCityLine?.householdLocal, undefined);
  assert.equal(lineAssumption(customCityLine), undefined);

  const zeroCity = oregonResult(
    scenario("US-OR", "single", [300_000], { tenure: "owner", overrides: { cityEffectivePercentOfGross: 0 } }),
  );
  const zeroCityLine = zeroCity.tax.lines.find(l => l.id === "city-income");
  assert.equal(zeroCityLine?.amount, 0);
  assert.equal(zeroCityLine?.householdLocal, undefined);

  // Entered countyEffectivePercentOfGross leaves Portland + Eugene intact on city-income.
  const customCounty = oregonResult(
    scenario("US-OR", "single", [300_000], { tenure: "owner", overrides: { countyEffectivePercentOfGross: 0 } }),
  );
  assert.equal((customCounty.tax.lines.find(l => l.id === "city-income")?.amount ?? 0).toFixed(4), "62.2936");
  assert.equal(customCounty.tax.lines.find(l => l.id === "city-income")?.householdLocal, true);
});

const cents = (actual: number | undefined, expected: number, label: string) =>
  assert.ok(actual !== undefined && Math.abs(actual - expected) < 1e-6, `${label}: ${actual} != ${expected}`);

type Status = "single" | "head-of-household" | "married-filing-jointly";
const cityNote = /Portland’s Arts Tax isn’t included yet/;

/** Owners aged 68 with no premiums, spending or driving. A bill entered here is after relief. */
function seniors(status: Status, wages: readonly number[], bill?: number, gifts = 0, ages = wages.map(() => 68)) {
  return scenario("US-OR", status, wages, {
    tenure: "owner",
    ages,
    healthPremium: wages.map(() => 0),
    household: { annualTaxableSpending: 0, annualMiles: 0, annualCharitableGifts: gifts },
    ...(bill !== undefined && { overrides: { annualPropertyBill: bill, propertyReliefAlreadyIncluded: true } }),
  });
}

const oregonCity = (s: UsScenario) => homeColumn(s).city.amount ?? Number.NaN;

function homeColumn(s: UsScenario) {
  const result = calculateHousehold(s, orCa).results.find(r => r.jurisdiction === "US-OR");
  assert.ok(result);
  const city = result.tax.lines.find(l => l.id === "city-income");
  assert.ok(city);
  return { ...result, city };
}

test("an unfinished Oregon return keeps Eugene's tax, and Portland's only when no answer can avoid it", () => {
  const { portlandShare, eugeneShare } = golden.weights;
  const shown = (s: UsScenario, eugene: number, portland: number, note: boolean) => {
    const { tax, city } = homeColumn(s);
    assert.ok(tax.status === "incomplete");
    assert.ok(!tax.gaps.some(g => g.path === "city-income"));
    assert.equal(city.status, "estimated");
    assert.equal(city.householdLocal, true);
    cents(city.amount, portland * portlandShare + eugene * 0.0044 * eugeneShare, "city");
    assert.equal(cityNote.test(lineAssumption(city) ?? ""), note);
  };
  const disability = scenario("US-OR", "single", [60_000], { tenure: "owner" });
  delete disability.filingUnit.adults[0].orSevereDisability;
  shown(disability, 58_328, 0, true);
  const retired = scenario("US-OR", "single", [0], { tenure: "owner", ages: [68], pension: 30_000 });
  shown(retired, 0, 0, false);
  // Wages alone settle these: $20,000 single is at the limit, not above it.
  shown(seniors("single", [20_000]), 0, 0, false);
  shown(seniors("single", [20_001]), 0, 0, true);

  // A single owner's lowest income is wages less $40,400 of property and local tax and $8,750 of federal tax.
  const single = (wages: number, change?: (s: UsScenario) => void) => {
    const s = seniors("single", [wages]);
    change?.(s);
    return s;
  };
  shown(single(69_150), 69_150, 0, true);
  shown(single(69_151), 69_151, 50, false);
  shown(
    single(69_151, s => (s.household.annualMortgageInterest = 1)),
    69_151,
    0,
    true,
  );
  shown(
    single(69_151, s => (s.household.annualCharitableGifts = 1)),
    69_151,
    0,
    true,
  );
  // Medical costs count twice: on Schedule OR-A and in the older adults' subtraction.
  const medical = (wages: number) => single(wages, s => (s.household.annualUnreimbursedMedical = 1_000));
  shown(medical(71_150), 71_150, 0, true);
  shown(medical(71_151), 71_151, 50, false);
  const premium = (wages: number) =>
    single(wages, s =>
      Object.assign(s.filingUnit.adults[0], { annualHealthPremium: 1_000, healthPremiumTreatment: "after-tax" }),
    );
  shown(premium(71_150), 71_150, 0, true);
  shown(premium(71_151), 71_151, 50, false);
  const share = (wages: number) => single(wages, s => (s.filingUnit.adults[0].orMedical = 1_000));
  shown(share(71_150), 71_150, 0, true);
  shown(share(71_151), 71_151, 50, false);
  const repaid = single(100_000, s => {
    s.filingUnit.adults[0].socialSecurityBenefits = { gross: 0, taxable: 0, nontaxable: -5_000 };
    s.filingUnit.excessBenefitRepayment = { includedInPriorIncome: 5_000 };
  });
  shown(repaid, 100_000, 0, true);
  // $40,000 plus $2,840 for one dependent.
  const parent = (wages: number) =>
    scenario("US-OR", "head-of-household", [wages], {
      tenure: "owner",
      children: 1,
      ages: [68],
      healthPremium: [0],
      household: { annualTaxableSpending: 0, annualMiles: 0 },
    });
  shown(parent(91_990), 91_990, 0, true);
  shown(parent(91_991), 91_991, 50, false);
});

test("golden: an unfinished return never shows more city tax than its answers allow", () => {
  for (const row of golden.unanswered) {
    const build = (bill?: number, relief = true) => {
      const s = seniors(row.status as Status, row.wages, bill, 0, row.ages);
      if (s.homeOverrides && !relief) s.homeOverrides.propertyReliefAlreadyIncluded = false;
      if (row.medical) s.household.annualUnreimbursedMedical = row.medical;
      return s;
    };
    const open = build(row.bill, row.relief);
    if (row.blankDisability) delete open.filingUnit.adults[0].orSevereDisability;
    const { tax, incomeTax, city } = homeColumn(open);
    assert.equal(tax.status, "incomplete", row.id);
    cents(tax.knownTaxSubtotal, row.subtotal, `${row.id} subtotal`);
    cents(city.amount, row.city, row.id);
    assert.equal(cityNote.test(lineAssumption(city) ?? ""), row.note, row.id);
    assert.equal(incomeTax.status, "incomplete");
    if (row.bill === undefined) assert.ok(incomeTax.gaps.some(g => g.path === "annualPropertyBill"));
    for (const answer of row.answers) {
      const s = build(answer.bill);
      s.filingUnit.adults.forEach((a, i) => {
        if ("shares" in answer) a.orMedical = answer.shares?.[i];
      });
      if ("disabled" in answer) s.filingUnit.adults[0].orSevereDisability = answer.disabled;
      const answered = homeColumn(s);
      assert.equal(answered.tax.status, "complete");
      cents(answered.city.amount, answer.city, `${row.id} city at ${answer.bill}`);
      cents(answered.tax.knownTaxSubtotal, answer.total, `${row.id} total at ${answer.bill}`);
    }
  }
});

test("golden: Eugene is withheld before the Oregon return and Portland's payment follows the federal subtraction", () => {
  for (const row of golden.payments) {
    const s = scenario("US-OR", "single", [row.wages], {
      tenure: "owner",
      healthPremium: [0],
      household: { annualTaxableSpending: 0, annualMiles: 0, annualMortgageInterest: row.mortgage },
      overrides: { annualPropertyBill: row.bill, propertyReliefAlreadyIncluded: true },
    });
    const { tax, incomeTax } = oregonResult(s);
    const { value } = incomeTax;
    const amountOf = (id: string) => tax.lines.find(l => l.id === id)?.amount;
    cents(value.preliminaryLocalPayment, row.localPayment, `${row.id} local payment`);
    cents(value.estimatedStateLocalIncomeTaxPaid.value, row.payment, `${row.id} payment`);
    assert.equal(value.stateReturn.bases[0].taxableIncome, row.oregonTaxable, row.id);
    assert.equal(amountOf("federal-income"), row.federal, row.id);
    assert.equal(amountOf("state-income"), row.oregon, row.id);
    cents(amountOf("city-income"), row.city, `${row.id} city`);
    cents(tax.netYearlyTax, row.total, `${row.id} total`);
  }
});

test("the known part never exceeds the smallest city tax over 41 bills", () => {
  let below = 0;
  let equal = 0;
  for (const status of ["single", "married-filing-jointly"] as const)
    for (let wages = 24_000; wages <= 108_000; wages += 6_000) {
      const pay = status === "single" ? [wages] : [wages, 0];
      const known = homeColumn(seniors(status, pay)).city.amount ?? Number.POSITIVE_INFINITY;
      const answers = Array.from(
        { length: 41 },
        (_, i) => homeColumn(seniors(status, pay, i * 1_010)).city.amount ?? Number.NaN,
      );
      const least = Math.min(...answers);
      assert.ok(known <= least + 1e-9, `${status} ${wages}: ${known} > ${least}`);
      if (known < least - 1e-9) below++;
      else equal++;
    }
  assert.ok(below && equal);
});

test("sales tax elected between two bills cannot put Portland's tax in the known part", () => {
  // Net bills of $0, $3,000 and $13,000 elect standard, sales and income tax federally: city $6.07, $13.50, $6.07.
  for (const spending of [245_000, 243_000]) {
    const build = (bill: number, relief: boolean) =>
      scenario("US-OR", "single", [33_000], {
        tenure: "owner",
        ages: [68],
        healthPremium: [0],
        pension: 20_000,
        household: { annualTaxableSpending: spending, annualMiles: 0 },
        overrides: {
          annualPropertyBill: bill,
          propertyReliefAlreadyIncluded: relief,
          combinedSalesPercent: 10,
          countyEffectivePercentOfGross: 37,
        },
      });
    const least = Math.min(...[0, 3_000, 13_000].map(bill => oregonCity(build(bill, true))));
    const eugene = 33_000 * 0.0044 * golden.weights.eugeneShare;
    cents(least, eugene, `${spending}`);
    cents(homeColumn(build(13_000, false)).city.amount, eugene, `${spending} open`);
  }
});

test("open answers do not slow Oregon down", () => {
  // The search this replaced took 2.5 s here. A run takes a few milliseconds, so allow for a busy machine.
  const s = seniors("married-filing-jointly", [47_854, 0], undefined, 0, [70, 69]);
  for (const a of s.filingUnit.adults) delete a.orSevereDisability;
  s.filingUnit.adults[0].annualQualifyingPension = 1;
  const oregon = { ...data, jurisdictions: [orData] };
  const times = Array.from({ length: 5 }, () => {
    const start = performance.now();
    calculateHousehold(s, oregon);
    return performance.now() - start;
  });
  assert.ok(Math.min(...times) < 250, `${times}`);
});

test("a bill between two that owe Eugene alone can still owe Portland's tax", () => {
  // $48,000 of wages and $2,000 of gifts, no federal tax. The standard return takes $7,820 and the whole gift:
  // $38,180. Itemizing adds the bill, $1,760 of the gift and $24 of local tax. A $6,052 bill first beats $7,820
  // but leaves $40,164, over Portland's $40,000. A $6,216 bill brings it back to exactly $40,000.
  // At $40,400 the bill alone fills the property and local tax cap: $48,000 - $42,160.
  const { portlandShare, eugeneShare } = golden.weights;
  const eugene = 48_000 * 0.0044 * eugeneShare;
  for (const [bill, taxable, portland] of [
    [0, 38_180, 0],
    [6_051, 38_180, 0],
    [6_052, 40_164, 100],
    [6_215, 40_001, 100],
    [6_216, 40_000, 0],
    [40_400, 5_840, 0],
  ] as const) {
    const s = oregonResult(seniors("married-filing-jointly", [48_000, 0], bill, 2_000));
    assert.equal(s.incomeTax.value.stateReturn.bases[0].taxableIncome, taxable, `${bill}`);
    cents(s.tax.lines.find(l => l.id === "city-income")?.amount, portland * portlandShare + eugene, `${bill}`);
  }
  cents(homeColumn(seniors("married-filing-jointly", [48_000, 0], undefined, 2_000)).city.amount, eugene, "open bill");
});

test("all 50 non-Oregon jurisdictions are byte-identical to baseline", () => {
  const fullBaseline = withoutOregonCity(data);
  const high = scenario("US-CA", "single", [300_000], { tenure: "owner" });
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
