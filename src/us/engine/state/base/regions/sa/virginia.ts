import type { StateTaxBase } from "../../../../../contracts/stages.ts";
import { totalIncomeWages } from "../../../../wage-arithmetic.ts";
import { amount, byStatus, CoverageError, dependentExemptions, makeBase, number } from "../../shared.ts";
import type { BaseRuleContext, StateBaseRuleWithCandidates } from "../../types.ts";
import { taxPayment } from "./itemized.ts";
import { virginia } from "./rules.ts";
import { virginiaRetirement } from "./virginia-retirement.ts";

function itemizedShares(context: BaseRuleContext, joint: StateTaxBase): number[] {
  const { input } = context;
  const medical = joint.returnLines.medicalDeduction;
  // Income taxes are removed on line 18. Medical is protected from the overall limitation.
  if (
    !joint.returnLines.charityDeduction &&
    !amount(input.quantities.annualMortgageInterest, "annualMortgageInterest") &&
    !amount(input.jurisdictionInputs.annualOwnerTax, "annualOwnerTax") &&
    (input.elections.federal !== "itemized-sales-tax" || !taxPayment(context))
  ) {
    if (!medical) return [0, 0];
    const payers = input.workers.filter(
      w => w.healthPremiumTreatment === "after-tax" && amount(w.healthPremium, w.workerId) > 0,
    );
    if (payers.length === 1 && !amount(input.quantities.annualUnreimbursedMedical, "annualUnreimbursedMedical"))
      return input.filingUnit.adults.map(adult => (adult.id === payers[0].workerId ? medical : 0));
  }
  throw new CoverageError(
    "virginia.itemizedAllocation",
    "Separate Virginia returns need each spouse's allowable items or confirmation that the expenses cannot be accounted for separately for the FAGI allocation",
  );
}

function independent(context: BaseRuleContext, joint: StateTaxBase, firstDependents?: number): readonly StateTaxBase[] {
  const { input, program } = context;
  if (input.filingUnit.filingStatus !== "married-filing-jointly")
    throw new CoverageError("filing", "Independent Virginia returns require a federal joint return");
  if (input.federalTaxSubtraction !== 0)
    throw new CoverageError("federalTaxSubtraction", "Virginia has no federal income tax subtraction");
  const dependentCount = dependentExemptions(input, 1);
  if (dependentCount && firstDependents === undefined)
    throw new CoverageError(
      "virginia.dependentAllocation",
      "The joint claim does not identify which spouse claims each whole dependent exemption on separate Virginia returns",
    );
  const filingStatus = "married-filing-separately";
  const threshold = byStatus(program.params, "filing-threshold", filingStatus);
  const personal = number(program.params, "per-person-exemption", "USD/year");
  const adults = input.filingUnit.adults;
  const deductions =
    joint.election === "itemized"
      ? itemizedShares(context, joint)
      : adults.map(() => byStatus(program.params, "standard-deduction", filingStatus));
  // P5 validates worker IDs. Reconcile the two line 1 entries to whole-dollar federal AGI.
  const firstWorker = input.workers.find(w => w.workerId === adults[0].id);
  const federalAgi = Math.round(joint.returnLines.federalAdjustedGrossIncome);
  if (
    !firstWorker ||
    (program.program === "va-resident-base-v1" && Math.round(totalIncomeWages(input.workers)) !== federalAgi)
  )
    throw new CoverageError("workers", "Spouses' accepted wages must account for all Virginia AGI on the joint return");
  const firstIncome = Math.round(firstWorker.federalIncomeWages);
  return adults.map((adult, index) => {
    const federalIncome = index === 0 ? firstIncome : federalAgi - firstIncome;
    const ageDeduction = joint.returnLines[`ageDeduction:${adult.id}`] ?? 0;
    const income = joint.returnLines[`virginiaAgi:${adult.id}`] ?? federalIncome - ageDeduction;
    const dependents = index === 0 ? (firstDependents ?? 0) : dependentCount - (firstDependents ?? 0);
    return {
      ...makeBase(
        input,
        {
          adjustedGrossIncome: income,
          additions: 0,
          subtractions: joint.returnLines[`subtractions:${adult.id}`] ?? ageDeduction,
          deduction: deductions[index] + (joint.returnLines[`premiumDeduction:${adult.id}`] ?? 0),
          exemptions: personal * (1 + dependents) + (joint.returnLines[`ageExemption:${adult.id}`] ?? 0),
        },
        {
          independentReturn: 1,
          claimsAge: joint.returnLines.claimsAge ?? 0,
          familyVirginiaAgi: joint.adjustedGrossIncome,
          filingThreshold: threshold,
          belowFilingThreshold: income < threshold ? 1 : 0,
        },
      ),
      unitId: `state-unit:${adult.id}${joint.returnLines.claimsAge ? ":age" : ""}${joint.returnLines.disabilityElection ? `:disability-${joint.returnLines.disabilityElection}` : ""}${dependentCount ? `:dependents-${dependents}` : ""}`,
      adultIds: [adult.id],
      filingStatus,
    };
  });
}

/** Ruling 18-43 permits a mutual allocation. Endpoints protect an exempt or credit-covered
 * spouse; balancing the two taxable incomes minimizes their combined progressive schedule. */
function careAllocations(bases: readonly StateTaxBase[], care: number): readonly StateTaxBase[][] {
  if (!care) return [[...bases]];
  const beforeCare = bases.map(b => b.adjustedGrossIncome - b.deduction - b.exemptions);
  const balanced = Math.max(0, Math.min(care, Math.round((beforeCare[0] - beforeCare[1] + care) / 2)));
  return [...new Set([balanced, care, 0])].map(first =>
    bases.map((b, i) => {
      const share = i === 0 ? first : care - first;
      return {
        ...b,
        deduction: b.deduction + share,
        taxableIncome: Math.max(0, beforeCare[i] - share),
        unitId: `${b.unitId}:care-${share}`,
        returnLines: { ...b.returnLines, dependentCareDeduction: share },
      };
    }),
  );
}

export const virginiaRule: StateBaseRuleWithCandidates = {
  independentReturns: true,
  calculate(context) {
    if (context.options.filing === "separate-on-one-return")
      throw new CoverageError("filing", "Virginia spouses file independent returns");
    const bases = virginia(context);
    if (context.options.filing !== "independent-returns") return bases;
    return careAllocations(independent(context, bases[0]), bases[0].returnLines.dependentCareDeduction ?? 0)[0];
  },
  candidates(context) {
    const ordinary = virginia(context);
    // A household can forgo the age deduction and exemption to elect the low-income or earned income credit.
    const choices = ordinary[0].returnLines.claimsAge ? [ordinary, virginia(context, false)] : [ordinary];
    if (
      ordinary[0].returnLines.claimsAge &&
      context.program.program === "va-resident-base-v2" &&
      context.input.filingUnit.adults.length > 1
    ) {
      for (const mask of virginiaRetirement(context, true).options)
        if (mask !== ordinary[0].returnLines.disabilityElection) choices.push(virginia(context, true, mask));
    }
    return choices.flatMap(bases => {
      const joint = { filing: "federal-unit" as const, bases };
      if (context.input.filingUnit.filingStatus !== "married-filing-jointly") return [joint];
      try {
        // Section 58.1-324(C)(5) allows spouses to agree on whole dependent exemptions.
        // Own and age exemptions stay with their taxpayer. Unit IDs replay the same split in the final pass.
        const allocations = context.program.params["allocate-whole-dependent-exemptions"]
          ? Array.from({ length: dependentExemptions(context.input, 1) + 1 }, (_, count) => count)
          : [undefined];
        return [
          joint,
          ...allocations.flatMap(first =>
            careAllocations(
              independent(context, bases[0], first),
              bases[0].returnLines.dependentCareDeduction ?? 0,
            ).map(split => ({ filing: "independent-returns" as const, bases: split })),
          ),
        ];
      } catch (error) {
        if (
          context.program.params["joint-when-allocation-unknown"] &&
          error instanceof CoverageError &&
          (error.path === "virginia.dependentAllocation" || error.path === "virginia.itemizedAllocation")
        )
          return [joint];
        throw error;
      }
    });
  },
};
