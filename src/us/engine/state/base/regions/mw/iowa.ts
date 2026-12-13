import type { FilingUnit } from "../../../../../contracts/household.ts";
import { taxableBenefitTotal } from "../../../../federal/seniors.ts";
import { decimalSum } from "../../../../wage-arithmetic.ts";
import { amount, CoverageError, federalLines, medicalExpenses, number, requireElection } from "../../shared.ts";
import type { StateBaseFormula } from "../../types.ts";
import { base } from "./common.ts";

type Recipient = FilingUnit["adults"][number];

function eligiblePension(adult: Recipient, age: number) {
  const pension = adult.annualQualifyingPension ?? 0;
  const payments = adult.iaSurvivorPensions ?? [];
  if (decimalSum(...payments.map(p => p.amount)) > pension)
    throw new CoverageError("iaSurvivorPensions", "Survivor payments exceed the recipient's taxable pension");
  if (adult.age >= age || adult.iaDisabledForPensionExclusion) return pension;
  return decimalSum(
    ...payments
      .filter(
        p =>
          p.decedentWouldQualifyByAgeOrDisability ||
          (p.beneficiary === "surviving-spouse" && p.coveredPublicSafetyPlan),
      )
      .map(p => p.amount),
  );
}

function iowaBase(exclusion: (adult: Recipient, age: number) => number): StateBaseFormula {
  return context => {
    const { input, program } = context;
    requireElection(input.elections.state, [input.elections.federal === "standard" ? "standard" : "itemized"]);
    const age = number(program.params, "retirement-exclusion-minimum-age", "years");
    const share = number(program.params, "retirement-exclusion-share", "fraction");
    const pensions = decimalSum(...input.filingUnit.adults.map(a => exclusion(a, age)));
    const federal = federalLines(input);
    const deduction = Math.round(federal.deduction);
    let subtraction = Math.round(pensions * share);
    if (program.program !== "ia-resident-income-v4") return [base(context, deduction, 0, subtraction)];
    subtraction += Math.round(taxableBenefitTotal(input.filingUnit));
    const enhanced = Math.round(federal.additionalLines.enhancedSeniorDeduction ?? 0);
    const healthAge = number(program.params, "health-deduction-age", "years");
    // Schedule 1 line 15 adds the deductions and excluded benefits back for its income test.
    if (Math.round(federal.adjustedGrossIncome) < number(program.params, "health-deduction-income-limit", "USD/year")) {
      const premiums = input.workers.reduce(
        (sum, w) =>
          sum +
          (w.healthPremiumTreatment === "after-tax" &&
          input.filingUnit.adults.some(a => a.id === w.workerId && a.age >= healthAge)
            ? amount(w.healthPremium, "healthPremium")
            : 0),
        0,
      );
      if (premiums) {
        const medical = medicalExpenses(input);
        const allowed = input.elections.federal === "standard" ? 0 : federal.additionalLines.medicalDeduction;
        subtraction += Math.round(premiums * (medical ? 1 - allowed / medical : 1));
      }
    }
    return [base(context, deduction + enhanced, 0, subtraction)];
  };
}

export const iowaAgeBased = iowaBase((adult, age) => {
  if (adult.iaSurvivorPensions?.length || adult.iaDisabledForPensionExclusion)
    throw new CoverageError("ia-base", "Survivor and disability pension facts require the v3 Iowa program");
  return adult.age >= age ? (adult.annualQualifyingPension ?? 0) : 0;
});
export const iowa = iowaBase(eligiblePension);
