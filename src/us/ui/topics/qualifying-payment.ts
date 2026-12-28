import { jurisdictionNames } from "../../../ui/country/jurisdiction-names.ts";
import { qualifyingPayments, type UsScenario } from "../../contracts/household.ts";

/** A share of the owner's cash payment. The calculator caps it without rewriting the entry. */
export function qualifyingPayment(state: UsScenario["home"]) {
  const payment = qualifyingPayments.find(p => p.state === state);
  if (!payment) return;
  const instructions =
    state === "US-ME"
      ? "Count your home and up to 10 acres. For a larger lot, ask the assessor how much tax covers that part. Exclude other units and business-only space. Enter qualifying tax Maine paid separately."
      : "Count principal-residence tax paid this year after exemptions and freezes. Exclude farm, other units, deductible business use, penalties, fees and interest. Include the seller’s qualifying proration if you sold. Exclude seller reimbursements if you bought.";
  return {
    key: payment.key,
    label: `Amount that qualifies for the credit (${jurisdictionNames[state]}) (USD)`,
    hint: `Enter the amount you paid that qualifies. Leave blank for the full bill. Enter 0 if none qualifies. We count up to the full bill for the credit. Your expenses still include the full bill. ${instructions}`,
  };
}

/** Keep finished payments visible on Home. A pause must never replace the last finished payment. */
export function isBillOrAdjustment(id: string) {
  return (
    id.endsWith("PropertyBill") ||
    qualifyingPayments.some(p => p.key === id) ||
    ["maEligiblePropertyTax", "riEligibleTax", "meDeferredTax"].includes(id)
  );
}
