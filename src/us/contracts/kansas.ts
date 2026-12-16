import { z } from "zod";

const money = z.number().nonnegative();
export const ksClaimSchema = z.strictObject({
  // Total actually received in the claim year across all federal returns.
  federalEitcReceived: money.optional(),
  // Filed lines can describe nonfilers, other occupants, exempt pensions and mixed-use homes.
  wagesOrKansasAgi: money.optional(),
  otherTaxableIncome: money.optional(),
  eligibleSocialSecurityAndSsi: money.optional(),
  additionalPensionsAndRailroad: money.optional(),
  assistance: money.optional(),
  otherHouseholdIncome: money.optional(),
  // Gross line 12, after any personal-use allocation and before the ELG advance.
  eligibleGeneralPropertyTax: money.optional(),
  // Schedule A line 5, distinct from both the property ledger and the refund assessment.
  deductiblePropertyTaxPaid: money.optional(),
  // Prior worksheet line 1 across all possible K-40H, K-40PT or K-40SVR claimants, before advance repayment.
  priorYearRefundAwarded: z.boolean().optional(),
  // Legacy receipt answers cannot establish a zero award. Keep accepting them alongside saved amounts.
  priorYearRefundReceived: z.boolean().optional(),
  refundAdvance: money.optional(),
  disabilityVeteranOrSurvivorQualification: z.boolean().optional(),
  // Amount paid timely on K-40PT line 11. False rules out an eligible SVR base year.
  timelyPaidTax: money.optional(),
  svrBaseYear: z.union([z.literal(false), z.strictObject({ value: money, tax: money })]).optional(),
  // K-40SVR lines 2 and 3 require their own certifications, separate from K-40H.
  svrQualification: z.enum(["veteran", "survivor", "none"]).optional(),
  svrOtherKansasAgi: money.optional(),
  otherClaimFiled: z.enum(["K-40PT", "K-40SVR"]).optional(),
});
export type KansasClaim = z.infer<typeof ksClaimSchema>;
