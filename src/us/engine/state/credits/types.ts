import type { AppliedCredit, StateCreditCalculator } from "../../../contracts/stages.ts";
import type { CoverageGap, Evidence } from "../../../contracts/values.ts";
import type { FederalData } from "../../../data/schema.ts";
import type { Program } from "../../federal/parameters.ts";

export type CreditInput = Parameters<StateCreditCalculator>[0];
export interface SelectedCreditUnit {
  readonly base: Readonly<CreditInput["base"]>;
  readonly schedule: Readonly<CreditInput["schedule"]>;
}
export interface CreditEnvironment {
  input: CreditInput;
  federalData?: FederalData;
  /** All selected P6a/P6b units on one return for this candidate, when supplied by the caller. */
  readonly selectedUnits?: readonly SelectedCreditUnit[];
  /** Statutory entitlements before liability caps, for dependent eligibility such as CA's YCTC. */
  entitlements: ReadonlyMap<string, number>;
  /** Credits actually entered on the return, after liability caps. */
  applied: ReadonlyMap<string, number>;
}
export interface CreditResult {
  amount: number;
  /** Advance on this separate refundable award already included in the household's property bill. */
  advanceAlreadyReceived?: number;
  /** Explain a default that affects settlement even when the credit pays nothing. */
  assumption?: string;
  /** With missing facts, amount is a guaranteed minimum. The ledger can apply it if liability binds. */
  unresolvedEntitlement?: CoverageGap;
  deferredPropertyBill?: AppliedCredit["deferredPropertyBill"];
  evidence?: readonly Evidence[];
  /** Nonrefundable credits may be barred from offsetting AMT or a surcharge. */
  liabilityLimit?: number;
}
export type PropertyBillReliefInput = Pick<
  CreditInput,
  "filingUnit" | "workers" | "jurisdictionInputs" | "quantities"
> & {
  filingStatus: CreditInput["base"]["filingStatus"];
  adjustedGrossIncome: number;
};
export type PropertyBillRelief = (input: PropertyBillReliefInput, program: Program) => CreditResult;
export interface CreditComponentDefinition {
  /** Same-year refund of the owner bill, determined before either deduction election. */
  propertyBillRelief?: PropertyBillRelief;
  /** Statutory ordering belongs to the formula, never to YAML array order. */
  order: number;
  /** Defaults to the entry's params.refundable. Composite shapes may read their named component metadata. */
  refundability?: (program: Program) => boolean;
  scope: "filing-unit" | "state-unit";
  calculate: (environment: CreditEnvironment, program: Program) => CreditResult;
}
export type CreditDefinition =
  | CreditComponentDefinition
  | {
      components: readonly (CreditComponentDefinition & { id: string })[];
    };
export type CreditRegistry = Readonly<Record<string, CreditDefinition>>;
