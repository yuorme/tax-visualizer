import type { StateBaseInput, StateTaxBase } from "../../../contracts/stages.ts";
import type { FederalData } from "../../../data/schema.ts";
import type { Program } from "../../federal/parameters.ts";

/** Extra election facts and shared federal data absent from P3; amounts are annual USD, in adult order. */
export interface StateBaseOptions {
  filing?: "federal-unit" | "separate-on-one-return" | "independent-returns";
  /** Kentucky 740 line 5 for each adult ID, before Schedule M. Must reconcile to the joint federal AGI. */
  kyFederalAgiByAdult?: Readonly<Record<string, number>>;
  deductionAllocation?: readonly number[];
  /** IT-196 line 5, before SALT caps. Defaults to zero when no payment estimate is supplied. */
  itemizedIncomeOrSalesTax?: number;
  /** Current IRC allowances needed even when the federal return takes the standard deduction. */
  federalData?: FederalData;
  /**
   * Replays one reading of Mississippi's unsettled birth-year Head of Family residence test (#755): true counts a
   * newborn as a full-year resident. Household pricing sets it only to compare both readings.
   */
  mississippiNewbornFullYear?: boolean;
  /** Household replay only. Both passes must use the same treatment of state itemization. */
  applyStateRepayment?: boolean;
}

export interface BaseRuleContext {
  input: StateBaseInput;
  options: StateBaseOptions;
  program: Program;
  programs: readonly Program[];
  repaymentAddition?: number;
  repaymentSubtraction?: number;
  repaymentItemization?: number;
}

export type StateBaseFormula = (context: BaseRuleContext) => readonly StateTaxBase[];

/** A primary owns filing legality and its entire candidate set, including the ordinary arrangement. */
export interface StateBaseRuleWithCandidates {
  /** The rule can price distinct state returns for the spouses on one federal return. */
  independentReturns?: true;
  calculate: StateBaseFormula;
  /** Validate eagerly, then return a reusable iterable; deferred iteration must not discover coverage gaps. */
  candidates: (context: BaseRuleContext) => Iterable<StateBaseCandidate>;
}

/** Components are consumed by their base rule, never silently treated as additional returns. */
export type StateBaseRule = StateBaseFormula | StateBaseRuleWithCandidates | "component";
export type StateBaseRegistry = Readonly<Record<string, StateBaseRule>>;

export interface StateBaseCandidate {
  filing: NonNullable<StateBaseOptions["filing"]>;
  bases: readonly StateTaxBase[];
}
