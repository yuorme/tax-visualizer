import { attainedAge, type FilingUnit, filingUnitSchema, type UsScenario } from "../../../../../contracts/household.ts";
import type { SharedHouseholdQuantities, WorkerWageBases } from "../../../../../contracts/stages.ts";
import type { Evidence, ResolvedInput } from "../../../../../contracts/values.ts";
import type { JurisdictionData } from "../../../../../data/schema.ts";
import {
  amount,
  CoverageError,
  covered,
  type Fields,
  program as federalProgram,
  group,
  number,
  rows,
} from "../../../../federal/parameters.ts";
import { decimalProduct, decimalSum, totalIncomeWages } from "../../../../wage-arithmetic.ts";
import { combineEvidence, trackEvidence } from "../../../credits/evidence.ts";
import { claimedDependents } from "../../../credits/shared.ts";
import { federalLines, requireElection } from "../../shared.ts";
import type { StateBaseFormula } from "../../types.ts";
import { base, income } from "./common.ts";

export const ohioExemptions = (unit: FilingUnit) =>
  unit.adults.filter(a => !a.claimableAsDependent).length + claimedDependents({ filingUnit: unit }).length;

function residentLines(
  unit: FilingUnit,
  workers: readonly WorkerWageBases[],
  quantities: SharedHouseholdQuantities,
  agi: number,
  params: Fields,
) {
  if (unit.adults.some(a => a.annualQualifyingPension && a.ohRetirementIncome === undefined))
    throw new CoverageError("ohRetirementIncome", "Confirm the pension is ordinary private income taxable in Ohio");
  const premiums = decimalSum(
    ...workers.map(w => (w.healthPremiumTreatment === "after-tax" ? amount(w.healthPremium, "healthPremium") : 0)),
  );
  const other = amount(quantities.annualUnreimbursedMedical, "annualUnreimbursedMedical");
  const split = unit.ohMedicalPremiums;
  if (premiums > 0 && !split)
    throw new CoverageError("ohMedicalPremiums", "Classify after-tax premiums on Ohio medical worksheet lines 1–3");
  const line1 = split?.withoutMedicareOrEmployerPlan ?? 0;
  const line2 = split?.longTermCare ?? 0;
  const fromOther = split?.includedInOtherMedical ?? 0;
  const fromPayroll = decimalSum(line1, line2, -fromOther);
  if (fromOther > other || fromPayroll < 0 || fromPayroll > premiums)
    throw new CoverageError("ohMedicalPremiums", "Premium categories must reconcile to the entered after-tax costs");
  const line3 = Math.round(decimalSum(premiums, -fromPayroll));
  const line4 = Math.round(decimalSum(other, -fromOther));
  const floor = Math.round(decimalProduct(Math.max(0, agi), number(params, "medical-floor", "fraction")));
  const medical = Math.round(line1) + Math.round(line2) + Math.max(0, line3 + line4 - floor);
  const magi = agi - medical;
  let exemptions = 0;
  if (magi < number(params, "exemption-disallowed-at", "USD/year")) {
    const tier = rows(params["exemption-tiers"], "exemption-tiers").find(row =>
      row["income-through"]
        ? magi <= number(row, "income-through", "USD/year")
        : magi < number(row, "income-below", "USD/year"),
    );
    if (!tier) throw new CoverageError("exemption-tiers", "No Ohio income tier");
    exemptions = ohioExemptions(unit) * number(tier, "per-person", "USD/year");
  }
  return { magi, medical, exemptions };
}

export const ohioResident: StateBaseFormula = context => {
  const { input, program } = context;
  requireElection(input.elections.state, ["no-deduction"]);
  // Federal age deductions are outside the household contract even when the next birthday is January 1.
  if (
    context.options.federalData &&
    input.filingUnit.adults.some(
      a => !filingUnitSchema.shape.adults.element.shape.age.safeParse(attainedAge(a)).success,
    )
  )
    throw new CoverageError(
      "filingUnit.adults.age",
      "Household comparisons require verified federal senior deductions (#664)",
    );
  if (context.options.federalData && input.filingUnit.adults.some(a => a.claimableAsDependent)) {
    const status = input.filingUnit.filingStatus;
    const federal = federalLines(input);
    const params = federalProgram(
      context.options.federalData,
      "incomeTax",
      "us-federal-ordinary-income-v1",
      status,
    ).params;
    const ordinary = number(
      group(group(params.schedules, "schedules")[status], status),
      "standard-deduction",
      "USD/year",
    );
    if (
      status !== "single" ||
      input.filingUnit.dependents.length ||
      input.filingUnit.adults.some(a => a.annualQualifyingPension) ||
      totalIncomeWages(input.workers) < ordinary ||
      federal.earnedIncomeCredit ||
      federal.additionalLines.saversCredit ||
      input.filingUnit.refundableAmericanOpportunityCredit ||
      input.filingUnit.nonrefundableEducationCredit
    )
      throw new CoverageError(
        "claimableAsDependent",
        "Federal dependent-filer deduction or credit eligibility needs verification (#664)",
      );
  }
  const lines = residentLines(
    input.filingUnit,
    input.workers,
    input.quantities,
    income(context).adjustedGrossIncome,
    program.params,
  );
  return [base(context, number(program.params, "standard-deduction", "USD/year"), lines.exemptions, lines.medical)];
};

export function ohioLocalReturn(
  scenario: UsScenario,
  data: JurisdictionData,
  quantities: SharedHouseholdQuantities,
  kind: "district" | "municipal",
): ResolvedInput<"USD/year"> | undefined {
  if (data.jurisdiction !== "US-OH" || data.jurisdiction !== scenario.home) return undefined;
  const district = scenario.homeOverrides?.ohSchoolDistrict;
  const rate = kind === "district" ? district?.ratePercent : scenario.homeOverrides?.ohMunicipalRatePercent;
  if (rate === undefined) return undefined;
  if (rate === 0) return { status: "available", origin: "User-entered", estimated: false, unit: "USD/year", value: 0 };
  const used = new Set<Evidence>();
  const result = covered(() => {
    const rules = data.incomeTax.base;
    const rule = rules.status === "available" && rules.programs.find(p => p.program === "oh-resident-income-v2");
    if (!rule) throw new CoverageError("ohLocalReturn", "Ohio resident return parameters are missing");
    const params = trackEvidence(rule, used).params;
    const resolved = trackEvidence(quantities, used);
    if (resolved.workers.status === "incomplete")
      throw new CoverageError("workers", "Ohio local returns need accepted wage bases");
    const workers = resolved.workers.value;
    const unit = scenario.filingUnit;
    const filedTax = (taxable: number) => Math.round(decimalProduct(Math.max(0, taxable), rate, 0.01));
    if (kind === "municipal") {
      const age = number(params, "municipal-minimum-age", "years");
      const wages = workers.map(w => {
        const adult = unit.adults.find(a => a.id === w.workerId);
        if (!adult) throw new CoverageError("workers", "Unmatched Ohio wage earner");
        if (adult.age < age) return 0;
        if (adult.age > age || adult.januaryFirstBirthday || !w.medicareWages) return w.medicareWages;
        const part = adult.ohAdultMunicipalWages;
        if (part === undefined || part > w.medicareWages)
          throw new CoverageError("ohAdultMunicipalWages", "Enter qualifying wages earned from the birthday onward");
        return part;
      });
      return filedTax(Math.round(decimalSum(...wages)));
    }
    const wages = totalIncomeWages(workers);
    const agi = Math.round(decimalSum(wages, ...unit.adults.map(a => a.annualQualifyingPension ?? 0)));
    const { magi, exemptions } = residentLines(unit, workers, resolved, agi, params);
    const taxable = district?.base === "traditional" ? magi - exemptions : Math.min(Math.round(wages), magi);
    const senior = unit.adults.some(a => a.age >= number(params, "district-senior-age", "years"));
    return Math.max(0, filedTax(taxable) - (senior ? number(params, "district-senior-credit", "USD/year") : 0));
  });
  if (result.status === "incomplete")
    return { status: "missing", unit: "USD/year", reason: result.gaps.map(g => `${g.path}: ${g.reason}`).join(", ") };
  return {
    status: "available",
    unit: "USD/year",
    origin: "Default",
    value: result.value,
    evidence: combineEvidence([...used]),
  };
}
