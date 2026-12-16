import type { JurisdictionInputs } from "../../../contracts/stages.ts";
import { decimalSum } from "../../wage-arithmetic.ts";

// Both Schedule As use tax paid, not the cash bill (which may include construction)
// or the pre-advance general assessment. A separate payment can include deductible
// maintenance or interest that does not qualify for the homestead refund.
export function kansasPropertyPayment(facts: JurisdictionInputs) {
  const { ksHomestead: claim, annualOwnerTax: bill } = facts;
  if (claim?.deductiblePropertyTaxPaid !== undefined) return claim.deductiblePropertyTaxPaid;
  if (claim?.eligibleGeneralPropertyTax === undefined || bill.status !== "available") return;
  const advance = facts.propertyReliefAlreadyIncluded ? (claim.refundAdvance ?? 0) : 0;
  return Math.min(bill.value, Math.max(0, decimalSum(claim.eligibleGeneralPropertyTax, -advance)));
}
