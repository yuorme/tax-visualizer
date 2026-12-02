// Synthetic consumer adapters exercise the interfaces; production formula implementations belong to P5–P8b.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { parseScenario } from "../../../src/us/contracts/household.ts";
import type {
  EmployeePayrollCalculator,
  FederalReturnLines,
  HouseholdDefaultsResolver,
  JurisdictionInputs,
  JurisdictionInputsResolver,
  SharedHouseholdQuantities,
  StateBaseInput,
  StateContext,
  StateCreditCalculator,
  TaxLine,
  TaxTotals,
} from "../../../src/us/contracts/stages.ts";
import type { Datum, Evidence, ResolvedInput, Unit } from "../../../src/us/contracts/values.ts";
import { loadYear } from "../../../src/us/data/load.ts";

const read = (name: string) => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, name), "utf8"));
const golden = read("review-contract-2026.json");
const data = loadYear(2026, path.join(import.meta.dirname, "inputs"));
const evidence: Evidence = { sources: ["fixture"], vintage: "2026", basis: "published", estimated: false };
const entry = <U extends Unit>(value: number, unit: U): ResolvedInput<U> => ({
  status: "available",
  value,
  unit,
  origin: "User-entered",
  estimated: false,
});
function resolve<U extends Unit>(value: number | undefined, fallback: Datum<U>): ResolvedInput<U> {
  if (value !== undefined) return entry(value, fallback.unit);
  return fallback.status === "available" ? { ...fallback, origin: "Default" } : fallback;
}
const unavailable = <U extends Unit>(unit: U): ResolvedInput<U> => ({
  status: "missing",
  unit,
  reason: "Not used by this adapter",
});
function shared(): SharedHouseholdQuantities {
  return {
    tenure: "owner",
    housingSubsidyStatus: "unknown",
    premiumPayer: { workerId: null, origin: "Default" },
    annualTaxableSpending: unavailable("USD/year"),
    homeValue: unavailable("USD"),
    monthlyQualifyingRent: unavailable("USD/month"),
    qualifyingRentMonths: unavailable("months"),
    rentBasis: "acs-gross-rent-proxy",
    annualMiles: unavailable("miles/year"),
    litresPer100Km: unavailable("L/100km"),
    annualGasolineUsGallons: { status: "incomplete", gaps: [{ path: "driving", reason: "Not used by this adapter" }] },
    annualMortgageInterest: unavailable("USD/year"),
    annualCharitableGifts: unavailable("USD/year"),
    annualUnreimbursedMedical: unavailable("USD/year"),
    workers: { status: "complete", value: [] },
  };
}
function jurisdictionInputs(): JurisdictionInputs {
  return {
    combinedSalesPercent: unavailable("percent"),
    countyEffectivePercentOfGross: unavailable("percent"),
    cityEffectivePercentOfGross: unavailable("percent"),
    annualOwnerTax: unavailable("USD/year"),
    propertyReliefAlreadyIncluded: false,
    annualQualifyingRent: unavailable("USD/year"),
  };
}
function context(quantities: SharedHouseholdQuantities): StateContext {
  return {
    filingUnit: parseScenario(read("scenario.json")).filingUnit,
    workers: [],
    quantities,
    jurisdictionInputs: jurisdictionInputs(),
    data: data.jurisdictions[0],
    elections: { federal: "standard", state: "itemized" },
  };
}
const federal: FederalReturnLines = {
  adjustedGrossIncome: 100,
  modifiedAdjustedGrossIncome: 100,
  taxableIncome: 0,
  deduction: 100,
  allowedSalt: 0,
  regularIncomeTax: 0,
  alternativeMinimumTax: 0,
  taxBeforeCredits: 0,
  nonrefundableCredits: 0,
  earnedIncomeCredit: 0,
  childTaxCredit: 0,
  additionalChildTaxCredit: 0,
  otherRefundableCredits: 0,
  netIncomeTax: 0,
  additionalLines: {},
};

test("federal-standard/state-itemized inputs retain all three state expenses and their provenance", () => {
  const resolver: HouseholdDefaultsResolver = (scenario, year) => ({
    ...shared(),
    annualMortgageInterest: resolve(
      scenario.household.annualMortgageInterest,
      year.federal.defaults.annualMortgageInterest,
    ),
    annualCharitableGifts: resolve(
      scenario.household.annualCharitableGifts,
      year.federal.defaults.annualCharitableGifts,
    ),
    annualUnreimbursedMedical: resolve(
      scenario.household.annualUnreimbursedMedical,
      year.federal.defaults.annualUnreimbursedMedical,
    ),
  });
  const scenario = parseScenario(read("scenario.json"));
  const entered = resolver(
    { ...scenario, household: { annualMortgageInterest: 17, annualUnreimbursedMedical: 3 } },
    data,
  );
  const defaulted = resolver({ ...scenario, household: {} }, data);
  const stateInput = (quantities: SharedHouseholdQuantities): StateBaseInput => ({
    ...context(quantities),
    pass: "final",
    federal: { pass: "final", lines: federal },
    federalTaxSubtraction: 0,
  });
  const a = stateInput(entered),
    b = stateInput(defaulted);
  assert.equal(a.elections.federal, "standard");
  assert.equal(a.elections.state, "itemized");
  assert.deepEqual(a.federal, b.federal);
  const expenses = ["annualMortgageInterest", "annualCharitableGifts", "annualUnreimbursedMedical"] as const;
  assert.deepEqual(
    Object.fromEntries(
      expenses.map(key => {
        const input = a.quantities[key];
        assert.equal(input.status, "available");
        return [key, input.status === "available" ? { value: input.value, origin: input.origin } : null];
      }),
    ),
    golden.stateExpenses,
  );
  assert.notDeepEqual(a.quantities.annualMortgageInterest, b.quantities.annualMortgageInterest);
  assert.notDeepEqual(a.quantities.annualUnreimbursedMedical, b.quantities.annualUnreimbursedMedical);
  const gifts = a.quantities.annualCharitableGifts;
  assert.ok(gifts.status === "available" && gifts.origin === "Default");
  const defaultGifts = data.federal.defaults.annualCharitableGifts;
  assert.equal(defaultGifts.status, "available");
  if (defaultGifts.status === "available") assert.deepEqual(gifts.evidence, defaultGifts.evidence);
  const enteredGifts = stateInput(resolver({ ...scenario, household: { annualCharitableGifts: 7 } }, data));
  assert.deepEqual(enteredGifts.quantities.annualCharitableGifts, entry(7, "USD/year"));
  assert.deepEqual(enteredGifts.federal, a.federal);
});

test("the household resolver computes gallons once with federal factors; jurisdiction resolvers share it", () => {
  const year = structuredClone(data);
  // Synthetic factors: 100 miles × 2 km/mile × 5 L/100 km ÷ 4 L/gallon = 2.5 gallons.
  year.federal.defaults.kmPerMile = { status: "available", value: 2, unit: "km/mile", evidence };
  year.federal.defaults.litresPerUsGallon = { status: "available", value: 4, unit: "L/US-gallon", evidence };
  let conversions = 0;
  const resolver: HouseholdDefaultsResolver = (scenario, parameters) => {
    const km = parameters.federal.defaults.kmPerMile;
    const litres = parameters.federal.defaults.litresPerUsGallon;
    assert.ok(km.status === "available" && litres.status === "available");
    const miles = scenario.household.annualMiles,
      efficiency = scenario.household.litresPer100Km;
    assert.ok(miles !== undefined && efficiency !== undefined);
    conversions++;
    return {
      ...shared(),
      annualMiles: entry(miles, "miles/year"),
      litresPer100Km: entry(efficiency, "L/100km"),
      annualGasolineUsGallons: { status: "complete", value: (miles * km.value * efficiency) / 100 / litres.value },
    };
  };
  const scenario = parseScenario(read("scenario.json"));
  const quantities = resolver({ ...scenario, household: { annualMiles: 100, litresPer100Km: 5 } }, year);
  const observed: SharedHouseholdQuantities["annualGasolineUsGallons"][] = [];
  const perJurisdiction: JurisdictionInputsResolver = input => {
    observed.push(input.quantities.annualGasolineUsGallons);
    return jurisdictionInputs();
  };
  for (const jurisdiction of [year.jurisdictions[0], { ...year.jurisdictions[0], jurisdiction: "US-CA" as const }]) {
    perJurisdiction({ scenario, quantities, data: jurisdiction });
  }
  assert.equal(conversions, 1);
  assert.strictEqual(observed[0], observed[1]);
  assert.deepEqual(observed[0], { status: "complete", value: golden.annualGasolineUsGallons });
});

test("per-line payroll coverage preserves known amounts while a missing program prevents ranking", () => {
  const identity = (id: string) => ({
    kind: "tax" as const,
    id,
    category: "employee-payroll" as const,
    jurisdiction: "US-TX" as const,
  });
  const calculator: EmployeePayrollCalculator = () => [
    { ...identity("known"), status: "calculated", amount: 10, evidence: [evidence] },
    {
      ...identity("proxy"),
      status: "estimated",
      amount: 2,
      evidence: [{ ...evidence, estimated: true, basis: "derived", derivation: "Synthetic fixture contribution" }],
    },
    { ...identity("employer-only"), status: "inapplicable", reason: "No employee liability", evidence: [evidence] },
    { ...identity("pending"), status: "missing", reason: "Rate not published" },
  ];
  const lines = calculator({
    filingUnit: parseScenario(read("scenario.json")).filingUnit,
    workers: [],
    federal: data.federal,
    jurisdiction: data.jurisdictions[0],
  });
  // Example P8b consumer, not a tax formula: 10 known + 2 estimated; no invented zero for pending.
  const knownTaxSubtotal = lines.reduce(
    (sum, line) => sum + (line.status === "calculated" || line.status === "estimated" ? line.amount : 0),
    0,
  );
  const gaps = lines.flatMap(line => (line.status === "missing" ? [{ path: line.id, reason: line.reason }] : []));
  const totals: TaxTotals = gaps.length
    ? { status: "incomplete", knownTaxSubtotal, netYearlyTax: null, eligibleForRanking: false, gaps }
    : { status: "complete", knownTaxSubtotal, netYearlyTax: knownTaxSubtotal, eligibleForRanking: true };
  assert.deepEqual(
    {
      knownTaxSubtotal: totals.knownTaxSubtotal,
      netYearlyTax: totals.netYearlyTax,
      eligibleForRanking: totals.eligibleForRanking,
      statuses: lines.map(line => line.status),
    },
    golden.payroll,
  );
  assert.deepEqual(gaps, [{ path: "pending", reason: "Rate not published" }]);
  const missing: TaxLine = lines[3];
  assert.equal("amount" in missing, false);
});

test("P6c receives renter tenure and distinct subsidy status for otherwise identical households", () => {
  const seen: { tenure: string; housingSubsidyStatus: string }[] = [];
  const credit: StateCreditCalculator = input => {
    seen.push({ tenure: input.quantities.tenure, housingSubsidyStatus: input.quantities.housingSubsidyStatus });
    return {
      status: "complete",
      value: {
        unitId: "joint",
        taxBeforeCredits: 0,
        nonrefundableCredits: [],
        refundableCredits: [],
        netIncomeTax: 0,
        returnLines: {},
      },
    };
  };
  for (const housingSubsidyStatus of ["subsidized", "unsubsidized"] as const) {
    const raw = read("scenario.json");
    delete raw.homeOverrides;
    const scenario = parseScenario({ ...raw, home: "US-VT", tenure: "renter", housingSubsidyStatus });
    const quantities = {
      ...shared(),
      tenure: scenario.tenure,
      housingSubsidyStatus: scenario.housingSubsidyStatus ?? "unknown",
      monthlyQualifyingRent: entry(10, "USD/month"),
    };
    credit({
      ...context(quantities),
      data: { ...data.jurisdictions[0], jurisdiction: "US-VT" },
      base: {
        unitId: "joint",
        adultIds: ["a", "b"],
        filingStatus: "married-filing-jointly",
        adjustedGrossIncome: 100,
        additions: 0,
        subtractions: 0,
        federalTaxSubtraction: 0,
        deduction: 0,
        exemptions: 0,
        taxableIncome: 100,
        election: "standard",
        returnLines: {},
      },
      schedule: { unitId: "joint", scheduleTax: 0, recapture: 0, surcharges: 0, taxBeforeCredits: 0, returnLines: {} },
      federal: { pass: "final", lines: federal },
    });
  }
  assert.deepEqual(seen, [
    { tenure: "renter", housingSubsidyStatus: "subsidized" },
    { tenure: "renter", housingSubsidyStatus: "unsubsidized" },
  ]);
  assert.throws(() => parseScenario({ ...read("scenario.json"), housingSubsidyStatus: "guess" }));
});
