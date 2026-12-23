import { CoverageError, covered } from "../../../../federal/parameters.ts";
import { decimalSum } from "../../../../wage-arithmetic.ts";
import { claimBounds } from "../../../mi-oh-claims.ts";
import {
  compareClaims,
  minnesotaClaims,
  neHomesteadAge,
  retirementBounds,
  scheduleITaxesBounds,
  smallBill,
  wisconsinClaims,
} from "../../../midwest-claims.ts";
import { federalLines } from "../../shared.ts";
import type { BaseRuleContext, StateBaseFormula } from "../../types.ts";
import { filedTax } from "../sc/filed.ts";

// Filed lines fix the federal return and deduction choice. Compare the resulting
// state liabilities, including AMT and applied credits, before requiring the facts.
export function filedMidwestContext(context: BaseRuleContext, rule: StateBaseFormula) {
  const { input, program } = context;
  const { jurisdictionInputs: facts, filingUnit, quantities, data } = input;
  if (facts.midwestClaimBound) return context;
  const mn = program.program === "mn-resident-income-v2";
  const owner = quantities.tenure === "owner";
  let { common, changes } =
    data.jurisdiction === "US-MI"
      ? claimBounds(filingUnit, facts, true, owner, "base")
      : retirementBounds(filingUnit, facts, data.jurisdiction, input.workers);
  // On a filed itemized return, uncapped SALT less line 5a fixes the property
  // payment in this single-home model. The household path instead re-elects at
  // every possible payment because neither federal line is fixed there.
  const lines = federalLines(input);
  const line5a = context.options.itemizedIncomeOrSalesTax;
  const confirmed =
    input.pass === "final" &&
    input.elections.federal !== "standard" &&
    line5a !== undefined &&
    lines.allowedSalt < lines.additionalLines.saltCap &&
    facts.annualOwnerTax.status === "available" &&
    decimalSum(lines.allowedSalt, -line5a) === facts.annualOwnerTax.value;
  const ne = !confirmed && owner && data.jurisdiction === "US-NE" && neHomesteadAge(filingUnit, data);
  const compareBill = mn || ne;
  if (mn && owner) changes.unshift(...smallBill(facts));
  if (ne) changes.push(...smallBill(facts, true));
  if (!changes.length) return context;
  if (mn) changes.push(...minnesotaClaims(filingUnit, owner, facts));
  else if (data.jurisdiction === "US-WI") {
    const wi = wisconsinClaims(filingUnit, owner, data, facts);
    if (wi.status === "incomplete") throw new CoverageError(wi.gaps[0].path, wi.gaps[0].reason);
    const payment = scheduleITaxesBounds(common, line5a);
    common = payment.common;
    changes.push(...wi.value, ...payment.changes);
  }
  const result = compareClaims(
    common,
    changes,
    jurisdictionInputs =>
      covered(() => {
        const candidate = { ...context, input: { ...input, jurisdictionInputs } };
        return { candidate, tax: filedTax(candidate, rule(candidate)) };
      }),
    ({ tax }, { annualOwnerTax: bill }) => decimalSum(tax, compareBill && bill.status === "available" ? bill.value : 0),
  );
  if (result.status === "incomplete") throw new CoverageError(result.gaps[0].path, result.gaps[0].reason);
  return result.value.candidate;
}
