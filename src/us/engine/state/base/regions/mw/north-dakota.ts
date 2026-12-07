import { decimalSum } from "../../../../wage-arithmetic.ts";
import { ndPensionExclusions } from "../../../north-dakota-pension.ts";
import { federalLines, requireElection } from "../../shared.ts";
import type { StateBaseFormula } from "../../types.ts";
import { base } from "./common.ts";

export const northDakota: StateBaseFormula = context => {
  const { input } = context;
  requireElection(input.elections.state, [input.elections.federal === "standard" ? "standard" : "itemized"]);
  const pensions = input.filingUnit.adults.map(ndPensionExclusions);
  const ssBenefits = input.filingUnit.adults.map(a => a.socialSecurityBenefits?.taxable ?? 0);
  const rrBenefits = input.filingUnit.adults.map(a => a.railroadEquivalentBenefits?.taxable ?? 0);
  // Combine spouses within each filed line before rounding: line 8 (railroad), line 9 (peace officer),
  // line 14 (military), and line 15 (Social Security).
  const exclusions = [
    Math.round(decimalSum(...pensions.map(p => p.railroad ?? 0), ...rrBenefits)),
    Math.round(decimalSum(...pensions.map(p => p.peaceOfficer ?? 0))),
    Math.round(decimalSum(...pensions.map(p => p.military ?? 0))),
    Math.round(decimalSum(...ssBenefits)),
  ];
  const federal = federalLines(input);
  // ND-1 line 1b requests the signed Form 1040 line 15, even when the federal return displays zero.
  const signedIncome =
    federal.taxableIncome ||
    decimalSum(
      federal.adjustedGrossIncome,
      -federal.deduction,
      -(federal.additionalLines.enhancedSeniorDeduction ?? 0),
    );
  const line1b = Math.sign(signedIncome) * Math.round(Math.abs(signedIncome)) || 0;
  const result = base(context, Math.round(federal.adjustedGrossIncome) - line1b, 0, decimalSum(...exclusions));
  return [{ ...result, returnLines: { ...result.returnLines, ndFederalTaxableIncome: line1b } }];
};
