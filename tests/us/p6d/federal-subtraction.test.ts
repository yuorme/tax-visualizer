import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { parse } from "yaml";
import { parseScenario } from "../../../src/us/contracts/household.ts";
import type {
  DeductionCandidate,
  FederalElection,
  FederalReturnLines,
  FederalSubtractionCalculator,
  StateContext,
} from "../../../src/us/contracts/stages.ts";
import type { Covered, Datum, FilingStatus, Jurisdiction, ResolvedInput } from "../../../src/us/contracts/values.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import type { Parameter } from "../../../src/us/data/schema.ts";
import { calculateFederal, calculateWageBases } from "../../../src/us/engine/federal/index.ts";
import {
  calculateFederalSubtraction,
  federalSubtractionCoverage,
} from "../../../src/us/engine/state/federal-deduction/index.ts";

interface Fixture {
  id: string;
  jurisdiction: Jurisdiction;
  filingStatus?: FilingStatus;
  federal: Partial<FederalReturnLines> & { adjustedGrossIncome: number };
  alternativeMinimumTax?: number;
  childTaxCredit?: number;
  expected: number;
}
interface Integration {
  id: string;
  wages: number[];
  filingStatus?: FilingStatus;
  children?: number;
  election?: FederalElection;
  incomeTax?: number;
  property?: number;
  mortgage?: number;
  alternativeMinimumTax?: number;
  federalTaxBeforeCredits: number;
  federalNonrefundableCredits: number;
  expected: Partial<Record<Jurisdiction, number>>;
}
const read = (file: string) => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, file), "utf8"));
const golden: { year: 2026; cases: Fixture[]; integrations: Integration[] } = read("golden.json");
const inputs = path.join(import.meta.dirname, "inputs");
const data = loadYear(golden.year, inputs);
const calculator: FederalSubtractionCalculator = calculateFederalSubtraction;
const hash = (text: string) => createHash("sha256").update(text).digest("hex");
const entry = (value: number): ResolvedInput<"USD/year"> => ({
  status: "available",
  value,
  unit: "USD/year",
  origin: "User-entered",
  estimated: false,
});
function complete<T>(result: Covered<T>): T {
  assert.equal(result.status, "complete", JSON.stringify(result));
  if (result.status !== "complete") throw new Error("Expected coverage");
  return result.value;
}
function scenario(jurisdiction: Jurisdiction, wages: number[], status?: FilingStatus, children = 0, mortgage = 0) {
  return parseScenario({
    country: "US",
    year: 2026,
    home: jurisdiction,
    residenceAndWork: "full-year-same-jurisdiction",
    employment: "ordinary-covered-private-sector",
    tenure: "owner",
    household: { annualMortgageInterest: mortgage },
    filingUnit: {
      filingStatus: status ?? (wages.length === 2 ? "married-filing-jointly" : "single"),
      eligibleForFilingStatus: true,
      adults: wages.map((grossAnnualWages, index) => ({
        id: `adult-${index}`,
        age: 40,
        eligibleSsn: true,
        grossAnnualWages,
        annualHealthPremium: 0,
      })),
      dependents: Array.from({ length: children }, (_, index) => ({
        id: `child-${index}`,
        age: 10,
        eligibleSsn: true,
        monthsInHome: 12,
        relationship: "child",
        fullTimeStudent: false,
        permanentlyDisabled: false,
        eitcQualifyingChild: true,
        childTaxCreditQualifyingChild: true,
        otherDependentCreditEligible: false,
      })),
    },
  });
}
function context(s: ReturnType<typeof scenario>, federalElection: FederalElection = "standard"): StateContext {
  const column = data.jurisdictions.find(j => j.jurisdiction === s.home);
  assert.ok(column);
  const workers = complete(calculateWageBases(s, data.federal));
  return {
    filingUnit: s.filingUnit,
    workers,
    data: structuredClone(column),
    elections: { federal: federalElection, state: "standard" },
    quantities: {
      tenure: "owner",
      housingSubsidyStatus: "unknown",
      premiumPayer: { workerId: workers[0].workerId, origin: "User-entered" },
      annualTaxableSpending: entry(0),
      homeValue: { ...entry(0), unit: "USD" },
      monthlyQualifyingRent: { ...entry(0), unit: "USD/month" },
      qualifyingRentMonths: { ...entry(0), unit: "months" },
      rentBasis: "actual-qualifying-rent",
      annualMiles: { ...entry(0), unit: "miles/year" },
      litresPer100Km: { ...entry(0), unit: "L/100km" },
      annualGasolineUsGallons: { status: "complete", value: 0 },
      annualMortgageInterest: entry(s.household.annualMortgageInterest ?? 0),
      annualCharitableGifts: entry(0),
      annualUnreimbursedMedical: entry(0),
      workers: { status: "complete", value: workers },
    },
    jurisdictionInputs: {
      combinedSalesPercent: { ...entry(0), unit: "percent" },
      countyEffectivePercentOfGross: { ...entry(0), unit: "percent" },
      cityEffectivePercentOfGross: { ...entry(0), unit: "percent" },
      annualOwnerTax: entry(0),
      annualQualifyingRent: entry(0),
      propertyReliefAlreadyIncluded: false,
    },
  };
}
function federal(f: Fixture): FederalReturnLines {
  const tax = f.federal.taxBeforeCredits ?? 0;
  const credits = f.federal.nonrefundableCredits ?? 0;
  return {
    modifiedAdjustedGrossIncome: f.federal.adjustedGrossIncome,
    taxableIncome: 0,
    deduction: 0,
    allowedSalt: 0,
    regularIncomeTax: tax - (f.alternativeMinimumTax ?? 0),
    alternativeMinimumTax: f.alternativeMinimumTax ?? 0,
    taxBeforeCredits: tax,
    nonrefundableCredits: credits,
    earnedIncomeCredit: 0,
    childTaxCredit: f.childTaxCredit ?? 0,
    additionalChildTaxCredit: 0,
    otherRefundableCredits: 0,
    netIncomeTax: tax - credits - (f.federal.earnedIncomeCredit ?? 0) - (f.federal.additionalChildTaxCredit ?? 0),
    additionalLines: {},
    ...f.federal,
  };
}
function input(f = golden.cases[0]) {
  const agi = f.federal.adjustedGrossIncome;
  const wages = f.filingStatus === "married-filing-jointly" ? [agi / 2, agi / 2] : [agi];
  return { ...context(scenario(f.jurisdiction, wages, f.filingStatus)), pass: "final" as const, federal: federal(f) };
}
function rules(c: StateContext) {
  const set = c.data.incomeTax.federalSubtraction;
  assert.equal(set.status, "available");
  if (set.status !== "available") throw new Error("Expected programs");
  return set.programs;
}
function available(p: Parameter | undefined): Extract<Datum, { status: "available" }> {
  assert.ok(p && typeof p === "object" && "status" in p && p.status === "available");
  return p;
}

test("P6d loads only exercised, unmodified selections from the pinned P4 collectors", () => {
  const manifest = read("inputs/imports.json");
  assert.deepEqual(
    data.jurisdictions.map(j => j.jurisdiction),
    ["US-AL", "US-MO", "US-OR"],
  );
  assert.equal(manifest.projections.length, 3);
  for (const file of manifest.files) {
    assert.equal(hash(fs.readFileSync(path.join(inputs, file.fixturePath), "utf8")), file.sha256);
  }
  for (const file of manifest.projections) {
    const fixture = parse(fs.readFileSync(path.join(inputs, file.fixturePath), "utf8"));
    assert.equal(hash(JSON.stringify(fixture.incomeTax.federalSubtraction)), file.selectionSha256);
    assert.deepEqual(
      data.jurisdictions.find(j => j.jurisdiction === fixture.jurisdiction)?.incomeTax.federalSubtraction,
      fixture.incomeTax.federalSubtraction,
    );
    assert.equal(fixture.incomeTax.base.status, "missing");
    assert.equal(fixture.employeePayroll.status, "missing");
  }
  assert.equal(
    hash(JSON.stringify(parse(fs.readFileSync(path.join(inputs, "2026/sources.yaml"), "utf8")))),
    manifest.sources.sha256,
  );
});

for (const f of golden.cases) {
  test(`P6d independent golden: ${f.id}`, () => {
    const given = input(f);
    const before = structuredClone(given);
    assert.equal(complete(calculator(given)), f.expected);
    assert.deepEqual(given, before);
    assert.deepEqual(calculator({ ...given, pass: "preliminary" }), { status: "complete", value: 0 });
  });
}

for (const f of golden.integrations) {
  for (const [jurisdiction, expected] of Object.entries(f.expected)) {
    test(`P6d with P5 return lines: ${f.id}, ${jurisdiction}`, () => {
      const s = scenario(jurisdiction as Jurisdiction, f.wages, f.filingStatus, f.children, f.mortgage);
      const c = context(s, f.election);
      const candidate: DeductionCandidate = {
        elections: c.elections,
        estimatedStateLocalIncomeTaxPaid: {
          status: "complete",
          value: {
            value: f.incomeTax ?? 0,
            unit: "USD/year",
            estimated: true,
            method: "preliminary-liabilities-federal-subtraction-disabled",
            evidence: [],
          },
        },
        eligibleGeneralSalesTax: entry(0),
        deductibleRealPropertyTax: entry(f.property ?? 0),
      };
      const lines = complete(
        calculateFederal({ filingUnit: s.filingUnit, workers: c.workers, data: data.federal, scenario: s, candidate }),
      );
      assert.equal(lines.taxBeforeCredits, f.federalTaxBeforeCredits);
      assert.equal(lines.nonrefundableCredits, f.federalNonrefundableCredits);
      assert.equal(lines.alternativeMinimumTax, f.alternativeMinimumTax ?? 0);
      assert.equal(complete(calculator({ ...c, pass: "final", federal: lines })), expected);
      assert.equal(complete(calculator({ ...c, pass: "preliminary" })), 0);
    });
  }
}

test("P6d preliminary pass needs neither federal lines nor a known program inventory", () => {
  const c = input();
  c.data.incomeTax.federalSubtraction = { status: "missing", reason: "Not collected" };
  const { federal: _federal, ...withoutFederal } = c;
  assert.deepEqual(calculator({ ...withoutFederal, pass: "preliminary" }), { status: "complete", value: 0 });
  assert.equal(calculator(c).status, "incomplete");
});

test("P6d distinguishes certified inapplicability from missing coverage", () => {
  const c = input();
  c.data.incomeTax.federalSubtraction = {
    status: "inapplicable",
    reason: "Verified no federal subtraction",
    evidence: rules(c)[0].evidence,
  };
  assert.equal(complete(calculator(c)), 0);
});

for (const variation of ["unknown", "duplicate", "excluded-status", "partial-start", "partial-end"] as const) {
  test(`P6d preserves missing coverage: ${variation}`, () => {
    const c = input();
    const list = rules(c);
    switch (variation) {
      case "unknown":
        list[0].program = "unsupported-subtraction";
        break;
      case "duplicate":
        list.push({ ...list[0], id: "duplicate" });
        break;
      case "excluded-status":
        list[0].filingStatuses = ["head-of-household"];
        break;
      case "partial-start":
        list[0].effective.from = "2026-02-01";
        break;
      case "partial-end":
        list[0].effective.through = "2026-11-30";
        break;
    }
    assert.equal(calculator(c).status, "incomplete");
  });
}

test("P6d formulas dispatch by program rather than state, and use parameter caps", () => {
  const c = input(golden.cases.find(f => f.id === "mo-single-above-cap"));
  c.data.jurisdiction = "US-TX";
  available(rules(c)[0].params.maximum).value = 700;
  assert.equal(complete(calculator(c)), 700);
  const or = input(golden.cases.find(f => f.id === "or-tax-above-cap"));
  available(rules(or)[0].params.maximum).value = 8000;
  assert.equal(complete(calculator(or)), 8000);
});

for (const variation of [
  "missing-cap",
  "missing-band",
  "malformed-array",
  "unequal-array",
  "unsorted-array",
  "increasing-cap",
] as const) {
  test(`P6d parameter coverage: ${variation}`, () => {
    const c = input(golden.cases.find(f => f.id === "or-tax-above-cap"));
    const p = rules(c)[0].params;
    assert.ok(Array.isArray(p["single-band-from"]) && Array.isArray(p["band-maximum"]));
    switch (variation) {
      case "missing-cap":
        p.maximum = { status: "missing", unit: "USD/year", reason: "No cap" };
        break;
      case "missing-band":
        p["single-band-from"][1] = { status: "missing", unit: "USD/year", reason: "No band" };
        break;
      case "malformed-array":
        p["single-band-from"] = "not-an-array";
        break;
      case "unequal-array":
        p["band-maximum"].pop();
        break;
      case "unsorted-array":
        available(p["single-band-from"][1]).value = 0;
        break;
      case "increasing-cap":
        available(p["band-maximum"][1]).value = 9000;
        break;
    }
    assert.equal(calculator(c).status, "incomplete");
  });
}

test("P6d refuses an undifferentiated nonzero other-refundable-credit aggregate", () => {
  for (const jurisdiction of ["US-AL", "US-MO", "US-OR"] as const) {
    const c = input(golden.cases.find(f => f.jurisdiction === jurisdiction));
    c.federal.otherRefundableCredits = 1;
    assert.equal(calculator(c).status, "incomplete");
  }
});

test("P6d excludes payroll, withholding and unrelated additional lines under its stated recapture assumption", () => {
  const c = input(golden.cases.find(f => f.id === "al-after-credits-not-double-ctc"));
  c.federal.additionalLines = { additionalMedicare: 900, employeeFica: 8000, federalWithholding: 50000 };
  assert.equal(complete(calculator(c)), 7800);
  assert.ok(federalSubtractionCoverage.assumptions.some(s => s.includes("recaptures")));
});
