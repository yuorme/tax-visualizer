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

test("unanswered Oregon elections that cannot change city taxes keep city-income in knownTaxSubtotal", () => {
  const { portlandShare, eugeneShare } = golden.weights;
  // 1. Unanswered orSevereDisability on $60k single owner cannot change Portland Arts Tax or Eugene Payroll Tax.
  const disability = scenario("US-OR", "single", [60_000], { tenure: "owner" });
  delete disability.filingUnit.adults[0].orSevereDisability;
  const disRes = calculateHousehold(disability, orCa).results.find(r => r.jurisdiction === "US-OR");
  assert.ok(disRes && disRes.tax.status === "incomplete");
  const disCity = disRes.tax.lines.find(l => l.id === "city-income");
  assert.ok(disCity && disCity.status === "estimated");
  assert.equal(disCity.householdLocal, true);
  assert.ok(Math.abs((disCity.amount ?? 0) - (50 * portlandShare + 58_328 * 0.0044 * eugeneShare)) < 1e-9);
  assert.equal(
    disRes.tax.gaps.some(g => g.path === "city-income"),
    false,
  );

  // 2. Unanswered annualPropertyBill on retired senior owner ($0 wages) leaves city-income at $0.
  const retired = scenario("US-OR", "single", [0], { tenure: "owner", ages: [68], pension: 30_000 });
  const retRes = calculateHousehold(retired, orCa).results.find(r => r.jurisdiction === "US-OR");
  assert.ok(retRes && retRes.tax.status === "incomplete");
  const retCity = retRes.tax.lines.find(l => l.id === "city-income");
  assert.ok(retCity && retCity.status === "estimated" && retCity.amount === 0);
  assert.equal(
    retRes.tax.gaps.some(g => g.path === "city-income"),
    false,
  );

  // 3. Unanswered annualPropertyBill on a low-wage senior owner ($20k gross, below Portland's $20k limit) keeps $0.
  const lowWage = scenario("US-OR", "single", [20_000], { tenure: "owner", ages: [68] });
  const lowRes = calculateHousehold(lowWage, orCa).results.find(r => r.jurisdiction === "US-OR");
  assert.ok(lowRes && lowRes.tax.status === "incomplete");
  const lowCity = lowRes.tax.lines.find(l => l.id === "city-income");
  assert.ok(lowCity && lowCity.status === "estimated" && lowCity.amount === 0);
  assert.equal(
    lowRes.tax.gaps.some(g => g.path === "city-income"),
    false,
  );

  // 4a. Unanswered annualPropertyBill on $55k MFJ senior WITH $7,471 health ($47,529 subject):
  // even at $0 property tax, OR TI <= $39,709 <= $40,000 -> Portland is provably $0, Eugene stays known!
  const workingSeniorBelow = scenario("US-OR", "married-filing-jointly", [55_000, 0], {
    tenure: "owner",
    ages: [68, 68],
  });
  const belowRes = calculateHousehold(workingSeniorBelow, orCa).results.find(r => r.jurisdiction === "US-OR");
  assert.ok(belowRes && belowRes.tax.status === "incomplete");
  const belowCity = belowRes.tax.lines.find(l => l.id === "city-income");
  assert.ok(belowCity && belowCity.status === "estimated");
  assert.ok(Math.abs((belowCity.amount ?? 0) - 47_529 * 0.0044 * eugeneShare) < 1e-9);
  assert.equal(
    belowRes.tax.gaps.some(g => g.path === "city-income"),
    false,
  );

  // 4b. Unanswered annualPropertyBill on $55k MFJ senior with $0 health ($42,795 OR TI at $0 property tax)
  // CAN flip Portland Arts Tax ($14.86 vs $0 if property bill >= $10,616) -> city-income is genuinely unavailable.
  const workingSenior = scenario("US-OR", "married-filing-jointly", [55_000, 0], {
    tenure: "owner",
    ages: [68, 68],
    healthPremium: [0, 0],
  });
  const workRes = calculateHousehold(workingSenior, orCa).results.find(r => r.jurisdiction === "US-OR");
  assert.ok(workRes && workRes.tax.status === "incomplete");
  const workCity = workRes.tax.lines.find(l => l.id === "city-income");
  assert.equal(workCity?.status, "missing");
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
