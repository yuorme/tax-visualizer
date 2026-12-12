import assert from "node:assert/strict";
import path from "node:path";
import { parseScenario } from "../../../src/us/contracts/household.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { calculateWageBases } from "../../../src/us/engine/federal/index.ts";
import { type CreditInput, createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { complete, entry, type Fixture, input as pilotInput } from "../p6c/helpers.ts";

export { complete, entry, near } from "../p6c/helpers.ts";
export const data = loadYear(2026, path.join(import.meta.dirname, "inputs"));
// The credit-only projection omits payroll. Use the pinned payroll projection to price Hawaii's default wages.
data.federal.defaults.health.hawaiiPrepaidHealth = loadYear(
  2026,
  path.join(import.meta.dirname, "../p7/inputs"),
).federal.defaults.health.hawaiiPrepaidHealth;
export const calculate = createStateCreditCalculator({ federalData: data.federal });
export interface WestFixture extends Fixture {
  waTaxablePurchase?: boolean;
  childMonths?: number[];
  childStudents?: boolean[];
  childDisabled?: boolean[];
  childCtc?: boolean[];
  childEitc?: boolean[];
  childOdc?: boolean[];
  reliefIncluded?: boolean;
  missingBill?: boolean;
  missingValue?: boolean;
  agiFromPayroll?: boolean;
  federalDeduction?: number;
  allowedSalt?: number;
  federalElection?: CreditInput["elections"]["federal"];
  federalActc?: number;
  county?: string;
  taxableIncome?: number;
  traditionalDeferrals?: number[];
  healthPremiums?: (number | null)[]; // null selects the household default for this worker
  healthPremiumTreatment?: "section125" | "after-tax";
  federalTaxSubtraction?: number;
}
export function input(c: WestFixture): CreditInput {
  const value = pilotInput({ ...c, jurisdiction: "US-TX", programs: undefined });
  const column = data.jurisdictions.find(j => j.jurisdiction === c.jurisdiction);
  assert.ok(column);
  value.data = structuredClone(column);
  if (c.jurisdiction === "US-WA" && c.waTaxablePurchase) {
    value.quantities.annualTaxableSpending = entry(1, "USD/year");
    value.jurisdictionInputs.combinedSalesPercent = entry(1, "percent");
  }
  for (const collection of [value.data.incomeTax.credits, value.data.housingCredits]) {
    if (collection.status !== "available") continue;
    if (c.programs)
      for (let i = collection.programs.length - 1; i >= 0; i--) {
        if (!c.programs.includes(collection.programs[i].program)) collection.programs.splice(i, 1);
      }
    if (c.county)
      for (const program of collection.programs) {
        const counties = program.params["county-weights-and-limits"];
        if (!Array.isArray(counties)) continue;
        program.params["county-weights-and-limits"] = counties.filter(
          row => typeof row === "object" && "fields" in row && row.fields.county === c.county,
        );
        for (const row of program.params["county-weights-and-limits"])
          if (typeof row === "object" && "fields" in row) {
            const weight = row.fields.weight;
            assert.ok(weight && typeof weight === "object" && "value" in weight);
            weight.value = 1;
          }
      }
  }
  value.filingUnit.dependents.forEach((d, i) => {
    d.monthsInHome = c.childMonths?.[i] ?? d.monthsInHome;
    d.childTaxCreditQualifyingChild = c.childCtc?.[i] ?? d.childTaxCreditQualifyingChild;
    d.eitcQualifyingChild = c.childEitc?.[i] ?? d.eitcQualifyingChild;
    d.otherDependentCreditEligible = c.childOdc?.[i] ?? d.otherDependentCreditEligible;
    d.fullTimeStudent = c.childStudents?.[i] ?? false;
    d.permanentlyDisabled = c.childDisabled?.[i] ?? false;
  });
  value.jurisdictionInputs.propertyReliefAlreadyIncluded = c.reliefIncluded ?? false;
  if (c.missingBill)
    value.jurisdictionInputs.annualOwnerTax = { status: "missing", unit: "USD/year", reason: "No owner bill" };
  if (c.missingValue) value.quantities.homeValue = { status: "missing", unit: "USD", reason: "No home value" };
  value.base.taxableIncome = c.taxableIncome ?? value.base.taxableIncome;
  value.base.federalTaxSubtraction = c.federalTaxSubtraction ?? 0;
  if (c.traditionalDeferrals || c.healthPremiums) {
    value.filingUnit.adults.forEach((a, i) => {
      a.traditional401kAnnual = c.traditionalDeferrals?.[i];
      a.annualHealthPremium = c.healthPremiums?.[i] === null ? undefined : (c.healthPremiums?.[i] ?? 0);
      a.healthPremiumTreatment = c.healthPremiumTreatment;
    });
    value.workers = complete(
      calculateWageBases(
        parseScenario({
          country: "US",
          year: 2026,
          home: c.jurisdiction,
          residenceAndWork: "full-year-same-jurisdiction",
          employment: "ordinary-covered-private-sector",
          tenure: c.tenure ?? "owner",
          household: {},
          filingUnit: value.filingUnit,
        }),
        data.federal,
      ),
    );
    value.quantities.workers = { status: "complete", value: value.workers };
  }
  value.elections.federal = c.federalElection ?? "standard";
  assert.equal(value.federal.pass, "final");
  if (value.federal.pass === "final") {
    if (c.agiFromPayroll)
      value.federal.lines.adjustedGrossIncome = value.workers.reduce((sum, w) => sum + w.federalIncomeWages, 0);
    value.federal.lines.deduction = c.federalDeduction ?? 0;
    value.federal.lines.allowedSalt = c.allowedSalt ?? 0;
    value.federal.lines.additionalChildTaxCredit = c.federalActc ?? 0;
  }
  return value;
}
