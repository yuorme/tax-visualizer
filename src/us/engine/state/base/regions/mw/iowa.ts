import { federalLines, number, requireElection } from "../../shared.ts";
import type { StateBaseFormula } from "../../types.ts";
import { base } from "./common.ts";

export const iowa: StateBaseFormula = context => {
  const { input, program } = context;
  requireElection(input.elections.state, [input.elections.federal === "standard" ? "standard" : "itemized"]);
  const age = number(program.params, "retirement-exclusion-minimum-age", "years");
  const share = number(program.params, "retirement-exclusion-share", "fraction");
  const pensions = input.filingUnit.adults.reduce(
    (sum, a) => sum + (a.age >= age ? (a.annualQualifyingPension ?? 0) : 0),
    0,
  );
  return [base(context, Math.round(federalLines(input).deduction), 0, Math.round(pensions * share))];
};
