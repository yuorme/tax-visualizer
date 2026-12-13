import type { Fields } from "../../../../federal/parameters.ts";
import { type CareRange, careAmounts } from "../../care-deductions.ts";
import { number } from "../../shared.ts";
import type { BaseRuleContext } from "../../types.ts";

export function virginiaCareDeduction(context: BaseRuleContext, params: Fields): CareRange {
  const { basis, count, expenses, earnings, excluded } = careAmounts(context);
  if (basis[0] === basis[1]) return basis;
  const cap = (one: boolean) =>
    number(params, one ? "one-person-expense-cap" : "two-or-more-person-expense-cap", "USD/year");
  return [
    Math.max(
      basis[0],
      Math.min(expenses[0], earnings[0], Math.max(0, cap(count === undefined || count === 1) - (excluded ?? Infinity))),
    ),
    Math.min(basis[1], expenses[1], earnings[1], Math.max(0, cap(count === 1) - (excluded ?? 0))),
  ];
}
