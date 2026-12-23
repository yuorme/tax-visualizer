import materiality from "../../../../../../../data/us/materiality.json" with { type: "json" };
import {
  type FilingUnit,
  federallyClaimable,
  outsideWorkingAgeCoverage,
  type UsScenario,
} from "../../../../../contracts/household.ts";
import type {
  FederalBaseForState,
  SharedHouseholdQuantities,
  StateContext,
  WorkerWageBases,
} from "../../../../../contracts/stages.ts";
import type { Evidence, ResolvedInput } from "../../../../../contracts/values.ts";
import type { JurisdictionData } from "../../../../../data/schema.ts";
import { assumedSeniorResidence } from "../../../../../data/senior-residences.ts";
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
import { taxableBenefitTotal } from "../../../../federal/seniors.ts";
import { decimalProduct, decimalSum, totalIncomeWages } from "../../../../wage-arithmetic.ts";
import { combineEvidence, trackEvidence } from "../../../credits/evidence.ts";
import { section24Dependent } from "../../../credits/shared.ts";
import { ohioClaimVariants } from "../../../mi-oh-claims.ts";
import { federalLines, requireElection } from "../../shared.ts";
import type { StateBaseFormula } from "../../types.ts";
import { filedTax } from "../sc/filed.ts";
import { base, income } from "./common.ts";
import {
  indianHillBase,
  localAssumptions,
  ohioSchedules,
  ohioTaxablePension,
  weightedDistrict,
  weightedMunicipal,
} from "./ohio-local.ts";

export function ohioExemptions(unit: FilingUnit) {
  const filers = unit.adults.filter(adult => {
    if (adult.claimableAsDependent && adult.ohExemptionAllowableToAnother === undefined)
      throw new CoverageError(
        "ohExemptionAllowableToAnother",
        "Confirm whether another taxpayer can take the Ohio exemption",
      );
    return !adult.ohExemptionAllowableToAnother;
  });
  const dependents = unit.dependents.filter(dependent => {
    if (dependent.ohDependentExemption !== undefined) return dependent.ohDependentExemption;
    if (section24Dependent(dependent)) return true;
    throw new CoverageError("ohDependentExemption", "Confirm Ohio dependent eligibility under IRC section 152");
  });
  return filers.length + dependents.length;
}

/** Allocate the two fully deductible Ohio lines between already-entered payroll and nonpayroll costs. */
function classifiedPayrollPremiums(split: FilingUnit["ohMedicalPremiums"], payroll: number, other: number): number {
  if (!split) return 0;
  const fromPayroll = decimalSum(
    split.withoutMedicareOrEmployerPlan,
    split.longTermCare,
    -split.includedInOtherMedical,
  );
  if (
    fromPayroll < 0 ||
    fromPayroll > payroll ||
    decimalSum(split.includedInOtherMedical, split.line3IncludedInOtherMedical ?? 0) > other
  )
    throw new CoverageError("ohMedicalPremiums", "Premium categories must reconcile to the entered after-tax costs");
  return fromPayroll;
}

// In this model line 1h is the earned income above W-2 wages. It is already
// included in AGI. A saved pension cannot supply income absent from filed lines.
export function ohioFederalUnit(input: StateContext & { federal: FederalBaseForState }): FilingUnit {
  const unit = input.filingUnit;
  if (input.federalCareSource === "household" || !unit.adults.some(a => a.disabilityLine1h)) return unit;
  const federal = input.federal.pass === "final" ? input.federal.lines : input.federal.linesBeforeIncomeTaxSalt;
  const { federalIncomeWages, earnedIncome, schedule1Line8z } = federal.additionalLines;
  const wages = federalIncomeWages ?? totalIncomeWages(input.workers);
  let receipts = Math.max(
    0,
    decimalSum(federal.adjustedGrossIncome, -wages, -taxableBenefitTotal(unit), -(schedule1Line8z ?? 0)),
  );
  let disability = Math.min(
    receipts,
    earnedIncome === undefined ? receipts : Math.max(0, decimalSum(earnedIncome, -wages)),
  );
  // Reserve the filed disability payment before assigning any ordinary
  // receipts. Otherwise a stale amount on the first spouse can absorb it.
  const payments = unit.adults.map(a => {
    const included = Math.min(disability, a.disabilityLine1h ?? 0);
    disability = decimalSum(disability, -included);
    receipts = decimalSum(receipts, -included);
    return included;
  });
  return {
    ...unit,
    adults: unit.adults.map((a, i) => {
      const included = payments[i];
      const remaining = Math.min(receipts, decimalSum(a.annualQualifyingPension ?? 0, -included));
      receipts = decimalSum(receipts, -remaining);
      const pension = decimalSum(included, remaining);
      return {
        ...a,
        annualQualifyingPension: pension,
        disabilityLine1h: included,
        ohRetirementIncome: a.ohRetirementIncome === undefined ? undefined : Math.min(a.ohRetirementIncome, remaining),
      };
    }),
  };
}

// Only the declared example supplies missing classification and history.
export function ohioFacts(unit: FilingUnit, launch?: boolean): FilingUnit {
  if (!launch && !unit.adults.some(a => a.disabilityLine1h)) return unit;
  return {
    ...unit,
    ...(launch && {
      ohPriorLumpSumRetirementCredit: unit.ohPriorLumpSumRetirementCredit ?? false,
      ohPriorLumpSumDistributionCredit: unit.ohPriorLumpSumDistributionCredit ?? false,
    }),
    adults: unit.adults.map(a => {
      const taxable = ohioTaxablePension(a);
      // A saved retirement amount cannot include the deducted part of the pension.
      if (a.ohRetirementIncome !== undefined)
        return { ...a, ohRetirementIncome: Math.min(a.ohRetirementIncome, taxable) };
      return launch || !taxable ? { ...a, ohRetirementIncome: taxable } : a;
    }),
  };
}

function residentLines(
  unit: FilingUnit,
  workers: readonly WorkerWageBases[],
  quantities: SharedHouseholdQuantities,
  agi: number,
  params: Fields,
  benefits: number,
  program: string,
  exemptPensionIds?: readonly string[],
) {
  // For the senior private-pension model, line 2 eligibility changes credits only.
  // A separately identified survivor plan still needs confirmation of Ohio taxability.
  const disability = Math.round(decimalSum(...unit.adults.map(a => a.disabilityLine1h ?? 0)));
  if (disability && program !== "oh-resident-income-v4")
    throw new CoverageError("disabilityLine1h", "Ohio disability benefits require the current resident return (#420)");
  const senior = unit.adults.some(outsideWorkingAgeCoverage);
  if (
    unit.adults.some(
      a => a.annualQualifyingPension && a.ohRetirementIncome === undefined && (!senior || a.iaSurvivorPensions?.length),
    )
  )
    throw new CoverageError("ohRetirementIncome", "Confirm the pension is ordinary private income taxable in Ohio");
  const premiums = decimalSum(
    ...workers.map(w => (w.healthPremiumTreatment === "after-tax" ? amount(w.healthPremium, "healthPremium") : 0)),
  );
  const other = amount(quantities.annualUnreimbursedMedical, "annualUnreimbursedMedical");
  const split = unit.ohMedicalPremiums;
  if ((premiums > 0 || other > 0) && !split)
    throw new CoverageError(
      "ohMedicalPremiums",
      "Classify payroll and nonpayroll medical costs on Ohio worksheet lines 1–4 (#664)",
    );
  const line1 = split?.withoutMedicareOrEmployerPlan ?? 0;
  const line2 = split?.longTermCare ?? 0;
  const fromOther = split?.includedInOtherMedical ?? 0;
  const line3FromOther = split?.line3IncludedInOtherMedical ?? 0;
  const fromPayroll = classifiedPayrollPremiums(split, premiums, other);
  const line3 = Math.round(decimalSum(premiums, -fromPayroll, line3FromOther));
  const line4 = Math.round(decimalSum(other, -fromOther, -line3FromOther));
  const floor = Math.round(decimalProduct(Math.max(0, agi), number(params, "medical-floor", "fraction")));
  const medical = Math.round(line1) + Math.round(line2) + Math.max(0, line3 + line4 - floor);
  // Line 47 uses federal AGI. Lines 19–20 reduce Ohio AGI before its exemption and credit tests.
  const exempt = unit.adults.filter(a => exemptPensionIds?.includes(a.id));
  const subtractions = benefits + disability + medical + Math.round(decimalSum(...exempt.map(ohioTaxablePension)));
  const magi = agi - subtractions;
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
  return { magi, subtractions, exemptions };
}

const residentBase: StateBaseFormula = context => {
  const { input, program } = context;
  requireElection(input.elections.state, ["no-deduction"]);
  if (
    program.program === "oh-resident-income-v2" &&
    context.options.federalData &&
    input.filingUnit.adults.some(outsideWorkingAgeCoverage)
  )
    throw new CoverageError("filingUnit.adults.age", "Ohio senior or blind household return needs verification (#696)");
  if (context.options.federalData && input.filingUnit.adults.some(federallyClaimable)) {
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
  const benefits = Math.round(taxableBenefitTotal(input.filingUnit));
  const lines = residentLines(
    ohioFacts(ohioFederalUnit(input), input.jurisdictionInputs.ordinaryPrivatePension),
    input.workers,
    input.quantities,
    income(context).adjustedGrossIncome,
    program.params,
    benefits,
    program.program,
    input.jurisdictionInputs.ohExemptPensionIds,
  );
  return [
    base(context, number(program.params, "standard-deduction", "USD/year"), lines.exemptions, lines.subtractions),
  ];
};

// Filed federal lines and local payments are fixed. Ohio liability is
// nonincreasing as more of the costs move above the worksheet floor.
export const ohioResident: StateBaseFormula = context => {
  const { input } = context;
  const { filingUnit, workers, quantities, jurisdictionInputs } = input;
  if (input.federalCareSource === "household" || filingUnit.ohMedicalPremiums) return residentBase(context);
  const other = amount(quantities.annualUnreimbursedMedical, "annualUnreimbursedMedical");
  const costs = decimalSum(
    other,
    ...workers.map(w => (w.healthPremiumTreatment === "after-tax" ? amount(w.healthPremium, "healthPremium") : 0)),
  );
  if (!costs) return residentBase(context);
  const candidate = (full: boolean) => {
    const ohMedicalPremiums = {
      withoutMedicareOrEmployerPlan: full ? costs : 0,
      longTermCare: 0,
      includedInOtherMedical: full ? other : 0,
    };
    return { ...context, input: { ...input, filingUnit: { ...filingUnit, ohMedicalPremiums } } };
  };
  const ordinary = candidate(false);
  const bases = residentBase(ordinary);
  const full = candidate(true);
  const deducted = residentBase(full);
  let low = Infinity;
  let ordinaryLow = Infinity;
  let high = -Infinity;
  for (const facts of ohioClaimVariants(filingUnit, jurisdictionInputs, quantities.tenure === "owner", "base")) {
    const before = filedTax({ ...ordinary, input: { ...ordinary.input, jurisdictionInputs: facts } }, bases);
    const after = filedTax({ ...full, input: { ...full.input, jurisdictionInputs: facts } }, deducted);
    if (before - after > materiality.annualTaxUsd) return residentBase(context);
    low = Math.min(low, after);
    ordinaryLow = Math.min(ordinaryLow, before);
    high = Math.max(high, before);
  }
  // When credits alone already require an answer, let the credit stage
  // ask for it. Otherwise the split can still tip the combined range over.
  if (high - ordinaryLow <= materiality.annualTaxUsd && high - low > materiality.annualTaxUsd)
    return residentBase(context);
  return bases;
};

export function ohioLocalReturn(
  scenario: UsScenario,
  data: JurisdictionData,
  quantities: SharedHouseholdQuantities,
  kind: "district" | "municipal",
  schedules = ohioSchedules,
  exemptPensionIds?: readonly string[],
): ResolvedInput<"USD/year"> | undefined {
  if (data.jurisdiction !== "US-OH") return undefined;
  const overrides = data.jurisdiction === scenario.home ? scenario.homeOverrides : undefined;
  // An entered effective percentage still goes through the gross-wage calculation for that line alone.
  const effective =
    kind === "district" ? overrides?.countyEffectivePercentOfGross : overrides?.cityEffectivePercentOfGross;
  if (effective !== undefined) return undefined;
  const district = overrides?.ohSchoolDistrict;
  const rate = kind === "district" ? district?.ratePercent : overrides?.ohMunicipalRatePercent;
  if (rate === 0) return { status: "available", origin: "User-entered", estimated: false, unit: "USD/year", value: 0 };
  const assumption = rate === undefined ? localAssumptions[kind] : undefined;
  const used = new Set<Evidence>();
  const result = covered(() => {
    const rules = data.incomeTax.base;
    const rule =
      rules.status === "available" &&
      rules.programs.find(p =>
        ["oh-resident-income-v2", "oh-resident-income-v3", "oh-resident-income-v4"].includes(p.program),
      );
    if (!rule) throw new CoverageError("ohLocalReturn", "Ohio resident return parameters are missing");
    const params = trackEvidence(rule, used).params;
    const resolved = trackEvidence(quantities, used);
    if (resolved.workers.status === "incomplete")
      throw new CoverageError("workers", "Ohio local returns need accepted wage bases");
    const workers = resolved.workers.value;
    const unit = ohioFacts(
      scenario.filingUnit,
      assumedSeniorResidence(scenario, data.jurisdiction)?.ordinaryPrivatePension,
    );
    const filedTax = (taxable: number, percent: number) =>
      Math.round(decimalProduct(Math.max(0, taxable), percent, 0.01));
    const municipal = overrides?.ohMunicipalBase;
    if (kind === "municipal" && rate !== undefined && !municipal)
      throw new CoverageError(
        "ohMunicipalBase",
        "Enter the municipality's statutory base before applying its rate (#420)",
      );
    let qualifyingWages = 0;
    if (kind === "municipal" && municipal?.kind !== "ohio-agi") {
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
      qualifyingWages = Math.round(decimalSum(...wages));
      if (rate !== undefined) return filedTax(qualifyingWages, rate);
    }
    const wages = totalIncomeWages(workers);
    const benefits = taxableBenefitTotal(unit);
    const agi = Math.round(decimalSum(wages, benefits, ...unit.adults.map(a => a.annualQualifyingPension ?? 0)));
    const { magi, exemptions } = residentLines(
      unit,
      workers,
      resolved,
      agi,
      params,
      Math.round(benefits),
      rule.program,
      exemptPensionIds,
    );
    if (kind === "municipal" && rate === undefined) {
      const hill = indianHillBase(unit, magi, exemptions, params, data, schedules, used);
      return weightedMunicipal(schedules, qualifyingWages, hill, used);
    }
    if (kind === "municipal" && rate !== undefined && municipal?.kind === "ohio-agi") {
      const cutoffs = group(params["municipal-agi-cutoffs"], "municipal-agi-cutoffs");
      if (!municipal.municipality || !Object.hasOwn(cutoffs, municipal.municipality))
        throw new CoverageError(
          "ohMunicipalBase.municipality",
          "Select a municipality with a verified income cutoff (#420)",
        );
      const line3 = decimalSum(magi, Math.round(municipal.deductionAddbacks));
      if (line3 <= number(cutoffs, municipal.municipality, "USD/year")) return 0;
      return filedTax(decimalSum(line3, -Math.round(municipal.exemptIncome)), rate);
    }
    const traditional = Math.max(0, magi - exemptions);
    const earned = Math.max(0, Math.min(Math.round(wages), magi));
    const senior = unit.adults.some(a => a.age >= number(params, "district-senior-age", "years"));
    const credit = senior ? number(params, "district-senior-credit", "USD/year") : 0;
    if (rate === undefined) return weightedDistrict(schedules, traditional, earned, credit, used);
    return Math.max(0, filedTax(district?.base === "traditional" ? traditional : earned, rate) - credit);
  });
  if (result.status === "incomplete")
    return { status: "missing", unit: "USD/year", reason: result.gaps.map(g => `${g.path}: ${g.reason}`).join(", ") };
  return {
    status: "available",
    unit: "USD/year",
    origin: "Default",
    value: result.value,
    evidence: combineEvidence([...used], assumption),
    ...(assumption && { assumption }),
  };
}
