import materiality from "../../../../../../../data/us/materiality.json" with { type: "json" };
import type { StateTaxBase } from "../../../../../contracts/stages.ts";
import type { Covered } from "../../../../../contracts/values.ts";
import { isSplitCandidates } from "../../../../household/split-candidates.ts";
import { columnScheduleTax } from "../../../../household/split-scan.ts";
import { createStateCreditCalculator } from "../../../credits/index.ts";
import { calculateStateSchedule } from "../../../schedules/index.ts";
import { CoverageError } from "../../shared.ts";
import type {
  BaseRuleContext,
  StateBaseCandidate,
  StateBaseFormula,
  StateBaseRuleWithCandidates,
} from "../../types.ts";
import { familyIncomeGap, missingFamilyIncome, pensionChoices } from "./retirement.ts";

function value<T>(result: Covered<T>) {
  if (result.status === "incomplete") throw new CoverageError(result.gaps[0].path, result.gaps[0].reason);
  return result.value;
}

// Standalone callers supply the federal lines and deduction election. Score the complete state return,
// including transfers between spouse columns, without changing those filed facts.
export function filedTax({ input, options }: BaseRuleContext, bases: readonly StateTaxBase[]) {
  const selectedUnits = bases.map(base => ({ base, schedule: value(calculateStateSchedule({ ...input, base })) }));
  const credits = createStateCreditCalculator({ federalData: options.federalData, selectedUnits });
  return selectedUnits.reduce((sum, unit) => sum + value(credits({ ...input, ...unit })).netIncomeTax, 0);
}

function winningTax(context: BaseRuleContext, candidates: Iterable<StateBaseCandidate>) {
  let best = Infinity;
  // Mississippi has no varying credits. Reuse the household's schedule scan for the allocation range.
  if (isSplitCandidates(candidates) && candidates.count) {
    const columns = candidates.candidate(0).bases.map(base => columnScheduleTax(context.input, base));
    if (columns.every(column => column !== undefined)) {
      const taxable: number[] = [];
      let index = 0;
      for (let i = 0; i < candidates.count; i++) {
        candidates.taxable(i, taxable);
        const tax = columns.reduce((sum, column, j) => sum + (column(taxable[j]) ?? Infinity), 0);
        if (tax < best) {
          best = tax;
          index = i;
        }
      }
      if (Number.isFinite(best)) candidates = [...candidates.leading, candidates.candidate(index)];
    }
  }
  best = Infinity;
  for (const c of candidates) best = Math.min(best, filedTax(context, c.bases));
  return best;
}

export function filedPensionContext(
  context: BaseRuleContext,
  rule: StateBaseFormula | StateBaseRuleWithCandidates,
  direct: boolean,
) {
  const { input, program } = context;
  if (input.jurisdictionInputs.southCentralPensions) return context;
  const { annualOwnerTax: bill, propertyReliefAlreadyIncluded: net } = input.jurisdictionInputs;
  const gross =
    ["US-KY", "US-LA", "US-OK"].includes(input.data.jurisdiction) &&
    input.quantities.tenure === "owner" &&
    !net &&
    bill.status === "available" &&
    bill.origin === "User-entered"
      ? bill.value
      : 0;
  const choices = pensionChoices(input.filingUnit, input.jurisdictionInputs, program);
  const family = missingFamilyIncome(input.filingUnit, input.data.jurisdiction);
  if (!gross && choices.length === 1 && !family) return context;
  const oklahomaOwner = input.data.jurisdiction === "US-OK" && input.quantities.tenure === "owner";
  // Filed federal lines are fixed. Of these three states only Oklahoma offsets
  // the bill, dollar for dollar up to the cap. Net payment is nondecreasing.
  const payments = [{ annualOwnerTax: bill, value: gross }];
  if (gross && bill.status === "available") payments.push({ annualOwnerTax: { ...bill, value: 0 }, value: 0 });
  let low = Infinity,
    high = -Infinity;
  let ordinary: BaseRuleContext | undefined;
  for (const southCentralPensions of choices) {
    for (const { annualOwnerTax, value } of payments) {
      for (const alternate of oklahomaOwner || family ? [false, true] : [false]) {
        const jurisdictionInputs = {
          ...input.jurisdictionInputs,
          annualOwnerTax,
          southCentralPensions,
          okMaximumRefund: oklahomaOwner && alternate,
          laOverFamilyLimit: family && alternate,
        };
        const variant = { ...context, input: { ...input, jurisdictionInputs } };
        ordinary ??= variant;
        const tax =
          typeof rule === "function"
            ? filedTax(variant, rule(variant))
            : direct
              ? filedTax(variant, rule.calculate(variant))
              : winningTax(variant, rule.candidates(variant));
        low = Math.min(low, tax + value);
        high = Math.max(high, tax + value);
        if (high - low > materiality.annualTaxUsd) {
          if (family && alternate) throw new CoverageError(familyIncomeGap.path, familyIncomeGap.reason);
          if (gross)
            throw new CoverageError("annualPropertyBill", "Enter the final bill after homestead relief (#794)");
          throw new CoverageError("annualQualifyingPension", "Identify the pension type for each recipient (#696)");
        }
      }
    }
  }
  return ordinary ?? context;
}
