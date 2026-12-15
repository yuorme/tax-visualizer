import materiality from "../../../../data/us/materiality.json" with { type: "json" };
import type { FilingUnit, UsScenario } from "../../contracts/household.ts";
import type { JurisdictionInputs } from "../../contracts/stages.ts";
import type { Covered, Jurisdiction } from "../../contracts/values.ts";
import { benefitStatements } from "../federal/seniors.ts";

// A joint "yes" from an older save establishes one eligible person, without identifying which spouse.
export function vermontVeterans(u: FilingUnit) {
  const confirmed = u.adults.filter(a => a.vtVeteran === true).length;
  const unanswered = u.adults.filter(a => a.vtVeteran === undefined).length;
  const minimum = confirmed || Number(!!u.vtVeteran && unanswered > 0);
  return { minimum, maximum: u.vtVeteran === false ? confirmed : confirmed + unanswered };
}

// Higher net benefits reduce all three refundable claims and Maine's pension deduction.
// Reprice the complete election at both ends, including the cash property bill outside its score.
// A filed credit calculation holds its supplied AGI, schedule and bill fixed.
export function priceNortheast<T>(
  code: Jurisdiction,
  u: FilingUnit,
  tenure: UsScenario["tenure"],
  subsidy: UsScenario["housingSubsidyStatus"],
  inputs: JurisdictionInputs,
  price: (j: JurisdictionInputs) => Covered<T>,
  score: (v: T) => number,
  household?: UsScenario,
): Covered<T> {
  const key =
    code === "US-ME" ? "mePension" : code === "US-MA" ? "maPension" : code === "US-VT" ? "vtPension" : undefined;
  if (!key || inputs.northeastClaimBound) return price(inputs);
  const pension = !inputs.ordinaryPrivatePension && u.adults.some(a => a.annualQualifyingPension && !a[key]);
  const bill = inputs.annualOwnerTax;
  const gross =
    household?.home === code &&
    household.homeOverrides?.propertyReliefAlreadyIncluded === false &&
    inputs.propertyReliefAlreadyIncluded &&
    bill.status === "available" &&
    bill.origin === "User-entered" &&
    bill.value > 0;
  const claims: string[] = [];
  const personal = !inputs.northeastLaunchClaims;
  if (benefitStatements(u).some(b => b.nontaxable === undefined)) claims.push("nontaxable");
  if (code === "US-ME" && personal && u.meDisabledVeteran === undefined) claims.push("meDisabledVeteran");
  if (code === "US-VT") {
    if (tenure === "renter" && personal && subsidy !== "subsidized" && subsidy !== "unsubsidized")
      claims.push("housingSubsidyStatus");
    const veterans = vermontVeterans(u);
    if (personal && veterans.minimum !== veterans.maximum) claims.push("vtVeteran");
  }
  if (code === "US-MA") {
    if (tenure === "owner" && !inputs.seniorLaunchParcel) {
      if (u.maWaterSewer === undefined) claims.push("maWaterSewer");
      if (u.maAssessedValue === undefined) claims.push("maAssessedValue");
    }
    if (tenure === "renter" && personal && u.maTaxableRental === undefined) claims.push("maTaxableRental");
    if (personal && u.maAdditionalIncome === undefined) claims.push("maAdditionalIncome");
  }
  const common: JurisdictionInputs = {
    ...inputs,
    northeastClaimBound: "common",
    ...(pension && { ordinaryPrivatePension: true }),
  };
  const baseline = price(common);
  if (baseline.status === "incomplete" || (!pension && !gross && !claims.length)) return baseline;
  const variants: JurisdictionInputs[] = [common];
  if (pension) {
    variants.push({ ...inputs, northeastPensionBound: "exempt", northeastClaimBound: "common" });
    if (code === "US-ME") variants.push({ ...inputs, northeastPensionBound: "taxable", northeastClaimBound: "common" });
  }
  if (gross) variants.push(...variants.map(v => ({ ...v, annualOwnerTax: { ...bill, value: 0 } })));
  if (claims.length)
    variants.push(
      ...variants.flatMap(v => [
        { ...v, northeastClaimBound: "minimum" as const },
        { ...v, northeastClaimBound: "maximum" as const },
      ]),
    );
  const total = (v: T, j: JurisdictionInputs) =>
    score(v) + (gross && j.annualOwnerTax.status === "available" ? j.annualOwnerTax.value : 0);
  let low = total(baseline.value, common),
    high = low;
  for (const j of variants.slice(1)) {
    const result = price(j);
    if (result.status === "incomplete") return result;
    const value = total(result.value, j);
    low = Math.min(low, value);
    high = Math.max(high, value);
    if (high - low > materiality.annualTaxUsd) {
      const paths = [...(pension ? [key] : []), ...(gross ? ["annualPropertyBill"] : []), ...claims];
      return {
        status: "incomplete",
        gaps: paths.map(path => ({
          path,
          reason: path === key ? "Identify the pension class (#696)" : `Confirm ${path} for the state return (#794)`,
        })),
      };
    }
  }
  return baseline;
}
