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
import { applyTopicPending, fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { type Topic, viewSchema } from "../../../src/us/ui/topics/view.ts";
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

  // Private pension alone triggers Portland. The itemizer recovers 35% federally.
  const retired = scenario("US-OR", "single", [0], { ages: [66], pension: 300_000, socialSecurity: 40_000 });
  const rAfter = oregonResult(retired, orCa);
  const rBefore = oregonResult(retired, baseline);
  const arts = 50 * golden.weights.portlandShare;
  assert.equal(rAfter.tax.lines.find(l => l.id === "city-income")?.amount, arts);
  assert.ok(Math.abs(rAfter.tax.netYearlyTax - rBefore.tax.netYearlyTax - arts * 0.65) < 1e-9);

  // Mixed income crosses the Arts threshold. Wages alone stay below Eugene’s minimum.
  const mixed = oregonResult(scenario("US-OR", "single", [20_000], { ages: [66], pension: 100_000 }));
  assert.ok(mixed.incomeTax.value.stateReturn.bases[0].taxableIncome > 100_000);
  assert.equal(mixed.tax.lines.find(l => l.id === "city-income")?.amount, arts);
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
const cityNote = /Portland’s Arts Tax, if owed, is added once the open questions are answered\./;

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

function homeColumn(s: UsScenario) {
  const result = calculateHousehold(s, orCa).results.find(r => r.jurisdiction === "US-OR");
  assert.ok(result);
  const city = result.tax.lines.find(l => l.id === "city-income");
  assert.ok(city);
  return { ...result, city };
}

test("an unfinished Oregon return holds Eugene's tax, never Portland's, and says so", () => {
  const shown = (s: UsScenario, eugene: number) => {
    const { tax, city } = homeColumn(s);
    assert.ok(tax.status === "incomplete");
    assert.ok(!tax.gaps.some(g => g.path === "city-income"));
    assert.equal(city.status, "estimated");
    assert.equal(city.householdLocal, true);
    cents(city.amount, eugene * 0.0044 * golden.weights.eugeneShare, "city");
    assert.match(lineAssumption(city) ?? "", cityNote);
    assert.match(lineAssumption(city) ?? "", /14\.86% of Oregon residents/);
    assert.ok(city.evidence.some(e => e.sources.includes("p1203-or-pcc-6-10")));
  };
  const retired = scenario("US-OR", "single", [0], { tenure: "owner", ages: [68], pension: 30_000 });
  shown(retired, 0);
  for (const wages of [24_000, 60_000, 100_000, 1_000_000])
    shown(seniors("single", [wages]), wages > 32_344 ? wages : 0);
  shown(seniors("married-filing-jointly", [500_000, 500_000]), 1_000_000);

  // A finished return, blank disability included (#1164 assumes No), never carries the note.
  const single = seniors("single", [60_000], 0);
  delete single.filingUnit.adults[0].orSevereDisability;
  const finished = homeColumn(single);
  assert.equal(finished.tax.status, "complete");
  assert.doesNotMatch(lineAssumption(finished.city) ?? "", cityNote);
  const { portlandShare, eugeneShare } = golden.weights;
  cents(finished.city.amount, 50 * portlandShare + 60_000 * 0.0044 * eugeneShare, "finished");

  // An entered rate is the visitor's own answer. It stays, without the note.
  const entered = seniors("single", [60_000]);
  entered.homeOverrides = { home: "US-OR", year: 2026, cityEffectivePercentOfGross: 1 };
  const own = homeColumn(entered);
  assert.equal(own.tax.status, "incomplete");
  assert.equal(own.city.amount, 600);
  assert.equal(lineAssumption(own.city), undefined);
});

test("golden: medical shares left open in the editor can't lower the city line", () => {
  // With no household total, the shares set it: $3,000 of premiums alone, or $27,000 on top of them.
  const row = golden.openShares;
  const s = seniors(row.status as Status, row.wages, row.bill, 0, row.ages);
  Object.assign(s.filingUnit.adults[0], { annualHealthPremium: row.premium, healthPremiumTreatment: "after-tax" });
  const set = (topic: Topic, answers: Record<string, string>) =>
    applyTopicPending(topic, s, viewSchema.parse({}), new Map(Object.entries(answers)));
  assert.equal(s.household.annualUnreimbursedMedical, undefined);
  const open = homeColumn(s);
  assert.equal(open.tax.status, "incomplete");
  cents(open.city.amount, row.city, "open city");
  cents(open.tax.knownTaxSubtotal, row.subtotal, "open subtotal");
  assert.match(lineAssumption(open.city) ?? "", cityNote);
  for (const answer of row.answers) {
    set("Household", { "orMedical-1": `${answer.shares[0]}`, "orMedical-2": `${answer.shares[1]}` });
    const { city, tax } = homeColumn(s);
    assert.equal(tax.status, "complete");
    assert.equal(oregonResult(s).incomeTax.value.stateReturn.bases[0].taxableIncome, answer.oregonTaxable);
    cents(city.amount, answer.city, `city at ${answer.shares}`);
    cents(tax.knownTaxSubtotal, answer.total, `total at ${answer.shares}`);
  }
});

test("golden: an unfinished return holds Eugene's tax and its answers give the exact total", () => {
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
    assert.match(lineAssumption(city) ?? "", cityNote, row.id);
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

test("300 random unfinished households show Eugene's tax, at most $14.86 below the smallest finished one", () => {
  let state = 1203;
  const random = () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state / 2 ** 32;
  };
  const pick = <T>(options: readonly T[]) => options[Math.floor(random() * options.length)];
  const oregon = { ...data, jurisdictions: [orData] };
  const city = (s: UsScenario) => {
    const { tax } = calculateHousehold(s, oregon).results[0];
    const amount = tax.lines.find(l => l.id === "city-income")?.amount;
    assert.ok(amount !== undefined);
    return { amount, complete: tax.status === "complete" };
  };
  const { portlandShare, eugeneShare } = golden.weights;
  const seen = { equal: 0, single: 0, couple: 0 };
  for (let checked = 0, tries = 0; checked < 300; tries++) {
    assert.ok(tries < 600, "too few unfinished households");
    const status = pick(["single", "married-filing-jointly", "head-of-household"] as const);
    const joint = status === "married-filing-jointly";
    const wage = () => (random() < 0.1 ? 0 : Math.round(20_000 + random() ** 2 * 130_000));
    const wages = joint ? [wage(), pick([0, wage()])] : [wage()];
    const pension = pick([0, 0, 1, 20_000]);
    const premium = pick([0, 0, 3_000]);
    const treatment = pick(["section125", "after-tax"] as const);
    const deferral = pick([0, 0, 4_000]);
    const blank = { bill: random() < 0.6, medical: random() < 0.5, pension: random() < 0.5 };
    const household = {
      annualTaxableSpending: 0,
      annualMiles: 0,
      annualCharitableGifts: pick([0, 0, 2_000, 10_000]),
      annualMortgageInterest: pick([0, 0, 8_000]),
      annualUnreimbursedMedical: pick([undefined, 0, 1_000, 12_000]),
    };
    const ages = wages.map(() => pick([66, 68, 75]));
    const children = status === "head-of-household" ? 1 : 0;
    const build = (answer?: { bill: number; shares: number; pension: "ordinary" | "federal" | "railroad" }) => {
      const bill = answer?.bill ?? (blank.bill ? undefined : 6_000);
      const s = seniors(status, wages, bill, 0, ages);
      s.household = { ...s.household, ...household };
      if (children) s.filingUnit.dependents = scenario("US-OR", status, wages, { children }).filingUnit.dependents;
      const total = (household.annualUnreimbursedMedical ?? 0) + (treatment === "after-tax" ? premium : 0);
      s.filingUnit.adults.forEach((a, i) => {
        a.annualHealthPremium = i === 0 && a.grossAnnualWages ? premium : 0;
        a.healthPremiumTreatment = treatment;
        if (a.grossAnnualWages) a.traditional401kAnnual = deferral;
        // Shares may leave a remainder but can't pass an entered total. With no total they set it.
        const known = household.annualUnreimbursedMedical !== undefined;
        if (answer) a.orMedical = known ? Math.floor((total * answer.shares) / wages.length) : answer.shares * 15_000;
        else if (!blank.medical) a.orMedical = 0;
        if (i === 0 && pension) {
          a.annualQualifyingPension = pension;
          if (answer || !blank.pension) a.orPension = answer?.pension ?? "ordinary";
          if (a.orPension === "federal") Object.assign(a, { orPriorService: 120, orTotalService: 360 });
        }
      });
      return s;
    };
    const known = city(build());
    if (known.complete) continue;
    let eugene = 0;
    wages.forEach((gross, i) => {
      const subject = gross && gross - deferral - (i === 0 && treatment === "section125" ? premium : 0);
      eugene += subject * 0.0044 * eugeneShare * ((gross > 31_304 ? 0.5 : 0) + (gross > 32_344 ? 0.5 : 0));
    });
    const label = JSON.stringify({ status, wages, ages, pension, premium, treatment, deferral, blank, household });
    cents(known.amount, eugene, label);
    const portland = (joint ? 100 : 50) * portlandShare;
    let least = Number.POSITIVE_INFINITY;
    for (let i = 0; i < 6; i++) {
      const bill = blank.bill ? pick([0, 3_000, 6_000, 15_000, 40_400]) : 6_000;
      const answer = city(
        build({ bill, shares: pick([0, 0.4, 1]), pension: pick(["ordinary", "federal", "railroad"]) }),
      );
      if (!answer.complete) continue;
      // Portland's tax is all or nothing, so a finished line is one of two amounts.
      const added = answer.amount - eugene;
      assert.ok(Math.abs(added) < 1e-6 || Math.abs(added - portland) < 1e-6, `${label}: ${added}`);
      least = Math.min(least, answer.amount);
    }
    if (least === Number.POSITIVE_INFINITY) continue;
    checked++;
    assert.ok(known.amount <= least + 1e-9, `${label}: ${known.amount} > ${least}`);
    assert.ok(least - known.amount <= 14.8613, `${label}: ${least - known.amount} low`);
    if (least - known.amount < 1e-6) seen.equal++;
    else seen[joint ? "couple" : "single"]++;
  }
  assert.ok(seen.equal && seen.single && seen.couple, JSON.stringify(seen));
});

test("ordinary pension keeps Portland taxable across all three federal elections", () => {
  // Net bills of $0, $3,000 and $13,000 elect standard, sales and income tax federally: city $13.50 each.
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
    const eugene = 33_000 * 0.0044 * golden.weights.eugeneShare;
    const portland = 50 * golden.weights.portlandShare;
    [portland, portland, portland].forEach((added, i) => {
      cents(homeColumn(build([0, 3_000, 13_000][i], true)).city.amount, eugene + added, `${spending} bill ${i}`);
    });
    const open = homeColumn(build(13_000, false));
    assert.equal(open.tax.status, "incomplete");
    cents(open.city.amount, eugene, `${spending} open`);
    assert.match(lineAssumption(open.city) ?? "", cityNote);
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
