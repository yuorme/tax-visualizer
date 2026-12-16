import materiality from "../../../../data/us/materiality.json" with { type: "json" };
import type { FilingUnit, UsScenario } from "../../contracts/household.ts";
import type { JurisdictionInputs } from "../../contracts/stages.ts";
import type { Covered, Jurisdiction } from "../../contracts/values.ts";
import { benefitStatements } from "../federal/seniors.ts";
import { decimalSum } from "../wage-arithmetic.ts";

export type PensionKey = "mePension" | "maPension" | "vtPension" | "nyPension" | "paPension";
const pensionKeys: Partial<Record<Jurisdiction, PensionKey>> = {
  "US-ME": "mePension",
  "US-MA": "maPension",
  "US-VT": "vtPension",
  "US-NY": "nyPension",
  "US-PA": "paPension",
};
// Age is December 31 age. A January 1 birthday at the upper endpoint puts
// the half birthday in the previous year, otherwise we may need actual payments.
export function nyPaymentWindow(a: FilingUnit["adults"][number], age: number) {
  if (a.age < Math.floor(age)) return "none";
  if (a.age > Math.ceil(age) || (a.age === Math.ceil(age) && a.januaryFirstBirthday)) return "all";
  return "partial";
}
export function missingNyPayments(u: FilingUnit, inputs: JurisdictionInputs, age?: number) {
  return (
    age !== undefined &&
    u.adults.some(
      a =>
        a.annualQualifyingPension &&
        a.nyAfterBirthday === undefined &&
        (a.nyPension === "ordinary" || (!a.nyPension && inputs.ordinaryPrivatePension)) &&
        nyPaymentWindow(a, age) === "partial",
    )
  );
}

export function missingNyDisability(u: FilingUnit, age?: number) {
  return (
    age !== undefined &&
    u.adults.some(
      a =>
        a.age < age &&
        (a.nyPension === "ordinary" || a.nyPension === "ineligible") &&
        (a.annualQualifyingPension ?? 0) > (a.nyExemptPension ?? 0) &&
        a.nyDisabilityPay !== 0 &&
        a.nyDisabilityLine5 === undefined,
    )
  );
}

export function unresolvedPension(u: FilingUnit, inputs: JurisdictionInputs, key: PensionKey) {
  return u.adults.some(
    a => a.annualQualifyingPension && (a[key] === "unclassified" || (!a[key] && !inputs.ordinaryPrivatePension)),
  );
}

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
  nyAge?: number,
  disabilityAge?: number,
): Covered<T> {
  const key = pensionKeys[code];
  if (!key || inputs.northeastClaimBound) return price(inputs);
  const pension = unresolvedPension(u, inputs, key);
  const payments = missingNyPayments(u, inputs, nyAge);
  const disability = missingNyDisability(u, disabilityAge);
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
  if (code !== "US-PA" && code !== "US-NY" && benefitStatements(u).some(b => b.nontaxable === undefined))
    claims.push("nontaxable");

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
  if (baseline.status === "incomplete" || (!pension && !payments && !disability && !gross && !claims.length))
    return baseline;
  const variants: JurisdictionInputs[] = [common];
  if (pension || payments || disability) {
    variants.push({ ...inputs, northeastPensionBound: "exempt", northeastClaimBound: "common" });
    if (code === "US-ME" || code === "US-NY" || code === "US-PA")
      variants.push({ ...inputs, northeastPensionBound: "taxable", northeastClaimBound: "common" });
  }
  if (gross) variants.push(...variants.map(v => ({ ...v, annualOwnerTax: { ...bill, value: 0 } })));
  // A small PA-1000 range can combine with a pension or bill difference.
  if (claims.length || (code === "US-PA" && (pension || gross)))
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
    if (decimalSum(high, -low) > materiality.annualTaxUsd) {
      const paths = [
        ...(pension ? [key] : []),
        ...(payments ? ["nyAfterBirthday"] : []),
        ...(disability ? ["nyDisabilityLine5"] : []),
        ...(gross ? ["annualPropertyBill"] : []),
        ...claims,
      ];
      return {
        status: "incomplete",
        gaps: paths.map(path => ({
          path,
          reason:
            path === "nyDisabilityLine5"
              ? "Enter IT-221 line 5 or zero if ineligible (#696)"
              : path === "nyAfterBirthday"
                ? "Enter qualifying payments received after the NY half birthday (#696)"
                : path === key
                  ? "Identify the pension class (#696)"
                  : `Confirm ${path} for the state return (#794)`,
        })),
      };
    }
  }
  return baseline;
}
