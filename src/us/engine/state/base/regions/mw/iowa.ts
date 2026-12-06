import type { FilingUnit } from "../../../../../contracts/household.ts";
import { decimalSum } from "../../../../wage-arithmetic.ts";
import { CoverageError, federalLines, number, requireElection } from "../../shared.ts";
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
    return [base(context, Math.round(federalLines(input).deduction), 0, Math.round(pensions * share))];
  };
}

export const iowaAgeBased = iowaBase((adult, age) => {
  if (adult.iaSurvivorPensions?.length || adult.iaDisabledForPensionExclusion)
    throw new CoverageError("ia-base", "Survivor and disability pension facts require the v3 Iowa program");
  return adult.age >= age ? (adult.annualQualifyingPension ?? 0) : 0;
});
export const iowa = iowaBase(eligiblePension);
