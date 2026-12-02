import type { StateBaseInput, StateTaxBase } from "../../../contracts/stages.ts";
import type { Program } from "../../federal/parameters.ts";

/** Extra election facts absent from P3's ElectionPair; amounts are annual USD, in adult order. */
export interface StateBaseOptions {
  filing?: "federal-unit" | "separate-on-one-return";
  deductionAllocation?: readonly number[];
  /** IT-196 line 5, before SALT caps. Defaults to zero when no payment estimate is supplied. */
  itemizedIncomeOrSalesTax?: number;
}

export interface BaseRuleContext {
  input: StateBaseInput;
  options: StateBaseOptions;
  program: Program;
  programs: readonly Program[];
}

/** Components are consumed by their base rule, never silently treated as additional returns. */
export type StateBaseRule =
  | ((context: BaseRuleContext) => readonly StateTaxBase[])
  | "component"
  | "separate-on-one-return";
export type StateBaseRegistry = Readonly<Record<string, StateBaseRule>>;

export interface StateBaseCandidate {
  filing: NonNullable<StateBaseOptions["filing"]>;
  bases: readonly StateTaxBase[];
}
