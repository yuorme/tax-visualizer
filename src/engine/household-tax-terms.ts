import type { Credit } from "./types.ts";

/** Every source of a household tax total must also have a Quebec pension-election bound. */
export interface HouseholdTaxTerms<Amount> {
  // Includes all non-refundable senior relief, including NS's separate net/taxable-income age components.
  // These reduce personal tax before it enters this term; they are never household cash benefits.
  taxesAndPayroll: Amount;
  federalChildBenefit: Amount;
  provincialChildBenefit: Amount;
  refundableCredits: Amount;
  // Recurring GIS/Allowance plus their June-eligibility tax-free payment. Only recurring amounts feed
  // net income/recovery; historical payments have no pension-election path in the supported data.
  gisAllowance: Amount;
  provincialCashSupplements: Amount;
  publicPensionTaxFreePayments: Amount;
}

const refundableCreditKeys = ["incomeTested", "childcare", "seniors", "property"] as const;

export type RefundableCreditTerms<Amount> = Record<(typeof refundableCreditKeys)[number], Amount>;

export function registeredRefunds(terms: RefundableCreditTerms<readonly Readonly<Credit>[]>): {
  credits: readonly Readonly<Credit>[];
  refund: number;
} {
  const credits: Readonly<Credit>[] = [];
  let refund = 0;
  // Keep the original credit order for the ledger and its floating-point sum.
  for (const key of refundableCreditKeys) {
    for (const credit of terms[key]) {
      refund += credit[1];
      credits.push(credit);
    }
  }
  return { credits, refund };
}

export function householdBenefits<Amount>(
  terms: HouseholdTaxTerms<Amount>,
  add: (left: Amount, right: Amount) => Amount,
) {
  return add(
    add(add(add(terms.federalChildBenefit, terms.provincialChildBenefit), terms.refundableCredits), terms.gisAllowance),
    add(terms.provincialCashSupplements, terms.publicPensionTaxFreePayments),
  );
}

export function householdNetTax<Amount>(
  terms: HouseholdTaxTerms<Amount>,
  add: (left: Amount, right: Amount) => Amount,
  subtract: (left: Amount, right: Amount) => Amount,
) {
  return subtract(terms.taxesAndPayroll, householdBenefits(terms, add));
}
