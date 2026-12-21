import materiality from "../../../../../data/us/materiality.json" with { type: "json" };
import { repaymentThreshold } from "../../federal/seniors.ts";
import { filedTax } from "./regions/sc/filed.ts";
import { CoverageError, federalLines, number } from "./shared.ts";
import type { BaseRuleContext, StateBaseFormula, StateBaseRuleWithCandidates } from "./types.ts";

// See p790.md for each return. These programs either exclude the original benefits and give no
// separate relief, or already carry the elected federal deduction through their starting line.
const coveredBases = new Set([
  "verified-zero",
  "fl-no-income-base-v1",
  "ca-resident-base-v3",
  "in-resident-income-v3",
  "in-resident-income-v4",
  "pa-gross-compensation",
  "pa-resident-base-v2",
  "nj-gross-income-wage-base",
  "nj-resident-base-v2",
  "ma-resident-base-v2",
  "agi-minus-personal-and-dependent-exemptions", // MI
  "oh-resident-income-v2",
  "mi-resident-income-v2",
  "oh-resident-income-v3",
  "oh-resident-income-v4",
  "wi-resident-income-v3",
  "sc-agi-sciad-base-v3",
  "la-standard-plus-excess-medical",
  "la-resident-base-v2",
  "ks-resident-income-v2",
  "vt-resident-base-v2",
  "wv-resident-base-v1",
  "wv-resident-base-v2",
  "ri-federal-agi-base",
  "ri-resident-base-v2",
  "mo-combined-return-v2",
  "ia-resident-income-v4",
  "co-federal-taxable-base-v2",
  "mt-federal-taxable-base-v2",
  "nd-resident-income-v3",
  "nm-resident-base-v2",
  "ok-resident-base",
  "ok-resident-base-v2",
  "dc-resident-base-2026-v3",
  "me-resident-base-v2",
  "nc-resident-base-v2",
  "ar-resident-base-v2",
]);

// Prior benefits were exempt. The remaining uncertainty is whether the state worksheet
// allows the Schedule A amount. Try both interpretations before withholding a result.
const itemizedBases = new Set([
  "ny-wage-base",
  "ny-resident-base-v2",
  "ga-resident-base-v2",
  "de-resident-base-v2",
  "va-resident-base-v1",
  "va-resident-base-v2",
  "ky-deduction-election",
  "ky-resident-base-v2",
  "id-resident-base-v2",
  "al-resident-base-v2",
  "ms-resident-base-v2",
  "hi-resident-base-v2",
  "or-resident-base-v2",
]);

export const repaymentDeductionGap = "State treatment of the repayment deduction can change annual tax (#866)";

/** Filed returns need not carry our internal marker. A credit proves a claim but is not the amount repaid. */
export function resolveRepayment(context: BaseRuleContext, rule: StateBaseFormula | StateBaseRuleWithCandidates) {
  const { input, program, options } = context;
  if (coveredBases.has(program.program)) return;
  const { filingUnit } = input;
  const lines = federalLines(input).additionalLines;
  const claim = filingUnit.excessBenefitRepayment;
  const included = claim?.includedInPriorIncome;
  const reported = lines.claimOfRightDeduction || lines.excessBenefitRepayment;
  if (!reported && !lines.claimOfRightCredit && !included) return;
  // Federal standard cannot carry a Schedule A claim. Filed method lines take precedence.
  const standard = input.elections.federal === "standard" && !lines.claimOfRightDeduction;
  const credited = (lines.claimOfRightCredit ?? (standard ? (claim?.priorTaxDecrease ?? 0) : 0)) > 0;
  const nebraska = program.program === "ne-resident-income-v2";
  // CT-1040 line 43 and UT SU014PT exclude railroad-only repayments. A missing
  // SSA split can hide a repayment, but a statement with Box 5 equal to gross cannot.
  if (
    (program.program === "ct-agi-exemption" ||
      program.program === "ct-resident-base-v2" ||
      program.program === "ut-resident-agi-base-v2") &&
    filingUnit.adults.some(a => a.railroadEquivalentBenefits) &&
    filingUnit.adults.every(({ socialSecurityBenefits: ss }) => !ss || ss.nontaxable === ss.gross)
  )
    return;
  // UT SU014PT and NE Schedule I line 29 require a federal credit. Their ordinary
  // deduction paths already carry Schedule A in the taxpayer credit or taxable base.
  if (
    (program.program === "ut-resident-agi-base-v2" || nebraska) &&
    !credited &&
    (lines.claimOfRightDeduction || lines.claimOfRightCredit === 0 || claim?.priorTaxDecrease === 0)
  )
    return;
  // Arizona ITP 16-1 disallows a separate deduction. Only the federal deduction
  // can trigger an add-back. Prior benefits did not bear Arizona tax.
  if (program.program === "az-resident-base-v2" && (standard || lines.claimOfRightCredit !== undefined)) return;
  const illinois = program.program === "il-resident-income-v3";
  const amount = reported || included;
  if (amount && !reported) {
    const threshold = illinois
      ? number(program.params, "prior-year-repayment-threshold", "USD/year")
      : options.federalData
        ? repaymentThreshold(options.federalData, filingUnit)
        : input.data.federalBenefitLimits &&
          number(input.data.federalBenefitLimits, "prior-year-repayment-threshold", "USD/year");
    if (threshold !== undefined && amount <= threshold) return;
  }
  // Nebraska §77-2716(7) excludes the repayment underlying §1341(a)(5), not the credit itself.
  if ((illinois || (nebraska && credited)) && amount) {
    context.repaymentSubtraction = amount;
    return;
  }
  // Maryland Administrative Release 40 IV.B follows the filed method. Earlier exempt
  // benefits generated no Maryland tax to restore. A deduction flows through on itemization.
  if (program.program === "md-resident-base-v2") {
    if (input.elections.state !== "itemized" || lines.claimOfRightCredit !== undefined) return;
    if (lines.claimOfRightDeduction) {
      context.repaymentItemization = Math.round(lines.claimOfRightDeduction);
      return;
    }
  }
  const addBack = program.program === "az-resident-base-v2";
  if (itemizedBases.has(program.program) || addBack) {
    // OR-40 requires the larger deduction, so a replay must also check standard eligibility.
    const household = input.federalCareSource === "household";
    if (!addBack && input.elections.state !== "itemized" && !(household && program.program === "or-resident-base-v2"))
      return;
    if (amount) {
      const key = addBack ? "repaymentAddition" : "repaymentItemization";
      if (household && options.applyStateRepayment !== undefined) {
        if (options.applyStateRepayment) context[key] = Math.round(amount);
        return;
      }
      if (!household) {
        const calculate = typeof rule === "function" ? rule : rule.calculate;
        const without = calculate(context);
        const withClaim = calculate({ ...context, [key]: Math.round(amount) });
        if (Math.abs(filedTax(context, without) - filedTax(context, withClaim)) <= materiality.annualTaxUsd) return;
      }
      throw new CoverageError("filingUnit.excessBenefitRepayment", repaymentDeductionGap);
    }
  }
  throw new CoverageError(
    "filingUnit.excessBenefitRepayment",
    illinois || (nebraska && credited)
      ? "Enter the previously included amount underlying the filed credit (#865)"
      : "State treatment of the deduction or credit for repaid benefits needs additional verification (#866)",
  );
}
