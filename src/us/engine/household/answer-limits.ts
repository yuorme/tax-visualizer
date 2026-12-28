import type { UsScenario } from "../../contracts/household.ts";
import type { FederalData, JurisdictionData } from "../../data/schema.ts";
import { covered, number, program } from "../federal/parameters.ts";
import { itemizationCredit } from "../state/credits/shared.ts";

// MO-PTS and Schedule 2EC add receipts to income. Neither a bill nor a zero
// award on today's return proves that additional receipts cannot matter.
export function propertyReceiptsMoot(s: UsScenario, data: JurisdictionData, federal: FederalData) {
  const state = data.jurisdiction;
  if (state !== "US-MO" && state !== "US-MT") return false;
  const { adults, filingStatus } = s.filingUnit;
  const formula = state === "US-MO" ? "mo-property-tax-credit-v1" : "mt-elderly-homeowner-renter-v2";
  const rule = itemizationCredit(data.housingCredits, formula, filingStatus);
  if (!rule) return false;
  const check = covered(() => {
    const p = rule.params;
    // Schedule 2EC asks for age on December 31, including either spouse.
    if (state === "US-MT" && adults.every(a => a.age < number(p, "minimum-age", "years"))) return true;
    const retirement = program(federal, "incomeTax", "us-federal-retirement-deferrals-v1", filingStatus).params;
    const maximum =
      number(retirement, "elective-deferral-limit", "USD/year") +
      Math.max(
        number(retirement, "catch-up-limit", "USD/year"),
        number(retirement, "higher-catch-up-limit", "USD/year"),
      );

    // Count wages only. Allow the entire premium under either treatment
    // (including MO Form 5695), and the largest catch-up at any age.
    let floor = 0;
    for (const a of adults) {
      if (!a.grossAnnualWages) continue;
      if (a.annualHealthPremium === undefined) return false;
      floor +=
        Math.floor(a.grossAnnualWages) -
        Math.ceil(a.annualHealthPremium) -
        Math.ceil(Math.min(a.traditional401kAnnual ?? maximum, maximum));
    }
    if (state === "US-MT") return floor >= number(p, "gross-household-income-limit-exclusive", "USD/year");
    const joint = filingStatus === "married-filing-jointly";
    const owner = s.tenure === "owner";
    if (joint)
      floor -= number(p, owner ? "joint-full-year-owner-income-exemption" : "joint-other-income-exemption", "USD/year");
    return floor > number(p, `${joint ? "joint" : "single"}-${owner ? "owner" : "other"}-income-ceiling`, "USD/year");
  });
  return check.status === "complete" && check.value;
}
