import materiality from "../../../../../../../data/us/materiality.json" with { type: "json" };
import { outsideWorkingAgeCoverage } from "../../../../../contracts/household.ts";
import { roundProduct } from "../../../federal-deduction/rounding.ts";
import { amount, CoverageError, federalLines, number, percentage, resolvedEvidence } from "../../shared.ts";
import type { CreditComponentDefinition, CreditEnvironment } from "../../types.ts";
import { householdSize, poverty } from "./common.ts";

function refundable(award: number, room: number, minimum: number) {
  return award - room < minimum ? Math.min(award, room) : award;
}

// Order matters even on a return whose final tax is negative. HEPTC-1 line 2
// removes the SCTC-A entitlement, and only the remaining liability absorbs small credits.
export function propertyAwards({ input, applied }: CreditEnvironment) {
  const federal = federalLines(input);
  const none = { senior: 0, excess: 0 };
  if (input.quantities.tenure !== "owner" || federal.alternativeMinimumTax > 0) return none;
  const programs = input.data.housingCredits;
  if (programs.status !== "available") throw new CoverageError("housingCredits", programs.reason);
  const senior = programs.programs.find(p => p.program === "wv-senior-citizens-property-tax-credit-v2")?.params;
  const excess = programs.programs.find(p => p.program === "wv-homestead-excess-property-tax-credit-v2")?.params;
  if (!senior || !excess) throw new CoverageError("housingCredits", "WV requires SCTC-A and HEPTC-1 together");
  const agi = Math.round(federal.adjustedGrossIncome);
  const eligible = (p: typeof senior) =>
    agi <= poverty(p, householdSize(input)) * number(p, "poverty-eligibility-multiplier", "multiplier");
  if (!eligible(excess)) return none;
  const facts = input.jurisdictionInputs;
  const bill = Math.round(amount(facts.annualOwnerTax, "jurisdictionInputs.annualOwnerTax"));
  if (!bill) return none;
  const adults = input.filingUnit.adults;
  const possible = eligible(senior) && adults.some(a => outsideWorkingAgeCoverage(a) || a.wvDisabled);
  const paid = eligible(senior) ? facts.wvSctcTax : 0;
  if (paid !== undefined && Math.round(paid) > bill)
    throw new CoverageError("wvSctcTax", "SCTC-A tax cannot exceed the Class II tax paid");
  const room = Math.max(
    0,
    input.schedule.taxBeforeCredits -
      (applied.get("wv-family-tax-credit-v1") ?? 0) -
      (applied.get("wv-dependent-care-v1") ?? 0),
  );
  const ss = adults.flatMap(a => a.socialSecurityBenefits ?? []);
  const upper = ss.reduce((sum, b) => sum + (b.nontaxable ?? b.gross - b.taxable), 0);
  const lower = ss.reduce((sum, b) => sum + (b.nontaxable ?? 0), 0);
  const awards = (sctc: number, benefits: number) => {
    const first = refundable(sctc, room, number(senior, "minimum-refund", "USD/year"));
    const gross = agi + Math.round(input.base.additions) + Math.round(benefits);
    const contribution = roundProduct(gross, percentage(excess, "income-contribution-percent"));
    const credit = Math.min(number(excess, "maximum", "USD/year"), Math.max(0, bill - sctc - contribution));
    return {
      senior: first,
      excess: refundable(credit, Math.max(0, room - first), number(excess, "minimum-refund", "USD/year")),
    };
  };
  const common = awards(Math.round(paid ?? 0), upper);
  const best = awards(possible && paid === undefined ? bill : Math.round(paid ?? 0), lower);
  if (best.senior + best.excess - common.senior - common.excess > materiality.annualTaxUsd) {
    if (possible && paid === undefined)
      throw new CoverageError("wvSctcTax", "Enter SCTC-A property tax or zero if unenrolled (#794)");
    throw new CoverageError("socialSecurityBenefits.nontaxable", "Enter nontaxable benefits for HEPTC-1 (#696)");
  }
  // If the pension or disability claim is also unknown, the outer election
  // compares both uncertainties together, including the change in refund room.
  const selected = facts.saRetirementBound === "maximum" ? best : common;
  return { ...selected, evidence: resolvedEvidence(facts.annualOwnerTax) };
}

function propertyCredit(key: "senior" | "excess", order: number): CreditComponentDefinition {
  return {
    order,
    scope: "filing-unit",
    calculate: env => {
      const awards = propertyAwards(env);
      return { amount: awards[key], evidence: "evidence" in awards ? awards.evidence : undefined };
    },
  };
}

export const seniorProperty = propertyCredit("senior", 120);
export const excessProperty = propertyCredit("excess", 130);
