import materiality from "../../../../../../../data/us/materiality.json" with { type: "json" };
import {
  benefitStatements,
  minCombinedBox5,
  minimumBox5AtRate,
  taxableBenefitTotal,
} from "../../../../federal/seniors.ts";
import { wvHomestead } from "../../../base/regions/sa/retirement.ts";
import { roundProduct } from "../../../federal-deduction/rounding.ts";
import { amount, CoverageError, federalLines, number, percentage, resolvedEvidence } from "../../shared.ts";
import type { CreditComponentDefinition, CreditEnvironment } from "../../types.ts";
import { householdSize, poverty } from "./common.ts";

function refundable(award: number, room: number, minimum: number) {
  return award - room < minimum ? Math.min(award, room) : award;
}

// Order matters even on a return whose final tax is negative. HEPTC-1 line 2
// removes the SCTC-A entitlement, and only the remaining liability absorbs small credits.
export function propertyAwards({ input, applied, federalData }: CreditEnvironment) {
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
  const possible = eligible(senior) && wvHomestead(input.filingUnit, senior, facts) !== false;
  const paid = possible ? facts.wvSctcTax : 0;
  if (paid !== undefined && Math.round(paid) > bill)
    throw new CoverageError("wvSctcTax", "SCTC-A tax cannot exceed the Class II tax paid");
  const room = Math.max(
    0,
    input.schedule.taxBeforeCredits -
      (applied.get("wv-family-tax-credit-v1") ?? 0) -
      (applied.get("wv-dependent-care-v1") ?? 0),
  );
  const ss = adults.flatMap(a => a.socialSecurityBenefits ?? []);
  // The federal cap is on combined Box 5, including railroad equivalents.
  // Let railroad statements absorb as much of that minimum as possible.
  const upper = ss.reduce((sum, b) => sum + Math.max(0, b.nontaxable ?? b.gross - b.taxable), 0);
  const known = ss.reduce((sum, b) => sum + Math.max(0, b.nontaxable ?? 0), 0);
  const maximum = benefitStatements(input.filingUnit).reduce(
    (sum, b) => sum + (b.nontaxable === undefined ? b.gross : b.taxable + b.nontaxable),
    0,
  );
  const limits = input.data.federalBenefitLimits;
  const minimum = federalData
    ? minCombinedBox5(input.filingUnit, federalData, agi)
    : limits
      ? minimumBox5AtRate(taxableBenefitTotal(input.filingUnit), maximum, number(limits, "upper-rate", "fraction"))
      : 0;
  const lower = Math.max(known, upper - Math.max(0, maximum - minimum));
  const receipts = input.filingUnit.wvHeptcOtherIncome ?? (facts.wvLaunchClaims ? 0 : undefined);
  const awards = (sctc: number, benefits: number) => {
    const first = refundable(sctc, room, number(senior, "minimum-refund", "USD/year"));
    const gross = agi + Math.round(input.base.additions) + Math.round(benefits) + Math.round(receipts ?? 0);
    const contribution = roundProduct(gross, percentage(excess, "income-contribution-percent"));
    const credit = Math.min(number(excess, "maximum", "USD/year"), Math.max(0, bill - sctc - contribution));
    return {
      senior: first,
      excess: refundable(credit, Math.max(0, room - first), number(excess, "minimum-refund", "USD/year")),
    };
  };
  const common = awards(Math.round(paid ?? 0), upper);
  const best = awards(possible && paid === undefined ? bill : Math.round(paid ?? 0), lower);
  // Missing receipts can exhaust the entire excess credit, but never affect SCTC-A.
  const worst = receipts === undefined ? { senior: common.senior, excess: 0 } : common;
  if (best.senior + best.excess - worst.senior - worst.excess > materiality.annualTaxUsd) {
    if (possible && paid === undefined)
      throw new CoverageError("wvSctcTax", "Enter SCTC-A property tax or zero if unenrolled (#794)");
    if (receipts === undefined)
      throw new CoverageError(
        "wvHeptcOtherIncome",
        "Enter other household receipts for HEPTC-1 lines 4b–4e or zero (#794)",
      );
    throw new CoverageError("socialSecurityBenefits.nontaxable", "Enter nontaxable benefits for HEPTC-1 (#696)");
  }
  // If the pension or disability claim is also unknown, the outer election
  // compares both uncertainties together, including the change in refund room.
  const selected =
    facts.saRetirementBound === "maximum" ? best : facts.saRetirementBound === "minimum" ? worst : common;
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
