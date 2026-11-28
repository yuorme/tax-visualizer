/** Every source of a household tax total must also have a Quebec pension-election bound. */
export interface HouseholdTaxTerms<Amount> {
  taxesAndPayroll: Amount;
  federalChildBenefit: Amount;
  provincialChildBenefit: Amount;
  refundableCredits: Amount;
  gisAllowance: Amount;
  provincialCashSupplements: Amount;
}

export interface RefundableCreditTerms<Amount> {
  incomeTested: Amount;
  childcare: Amount;
  seniors: Amount;
  property: Amount;
}

export function householdBenefits<Amount>(
  terms: HouseholdTaxTerms<Amount>,
  add: (left: Amount, right: Amount) => Amount,
) {
  return add(
    add(add(add(terms.federalChildBenefit, terms.provincialChildBenefit), terms.refundableCredits), terms.gisAllowance),
    terms.provincialCashSupplements,
  );
}

export function householdNetTax<Amount>(
  terms: HouseholdTaxTerms<Amount>,
  add: (left: Amount, right: Amount) => Amount,
  subtract: (left: Amount, right: Amount) => Amount,
) {
  return subtract(terms.taxesAndPayroll, householdBenefits(terms, add));
}
