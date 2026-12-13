import type { Fields } from "../../../../federal/parameters.ts";
import { type CareRange, careAmounts } from "../../care-deductions.ts";
import { number } from "../../shared.ts";
import type { BaseRuleContext } from "../../types.ts";

export function arizonaSubtraction(context: BaseRuleContext): CareRange {
  const { expenses, credit, basis } = careAmounts(context);
  return [Math.max(0, Math.max(expenses[0], basis[0]) - credit[1]), Math.max(0, expenses[1] - credit[0])];
}

export function idahoDeduction(context: BaseRuleContext, params: Fields): CareRange {
  const { received, credit, expenses, earnings, excluded, basis } = careAmounts(context);
  if (received === false || credit[1] === 0) return [0, 0];
  const cap = number(params, "expense-cap", "USD/year");
  const ceiling = Math.max(0, cap - (excluded ?? 0));
  const high = Math.min(expenses[1], ceiling, earnings[1]);
  const low = Math.max(basis[0], Math.min(expenses[0], excluded === undefined ? 0 : ceiling, earnings[0]));
  return [received ? low : 0, high];
}
