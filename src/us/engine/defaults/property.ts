import bills from "../../../../data/us/2026/publication/property-bills.json" with { type: "json" };
import { outsideWorkingAgeCoverage, propertyBill, type UsScenario } from "../../contracts/household.ts";
import type { Datum, Jurisdiction } from "../../contracts/values.ts";
import type { JurisdictionData } from "../../data/schema.ts";
import { assumedOwnerResidence, seniorResidenceExample, typicalSeniorHome } from "../../data/senior-residences.ts";
import { type AssumedAnswer, disclosure, dollars } from "../household/senior-answers.ts";
import { type VisitorScenario, visitor } from "../household/visitor-answers.ts";
import type { HouseholdJurisdictionResult } from "../household.ts";
import { neLaunchPtcPayment } from "../state/ne/ptc.ts";

// Only the column copy requests the parcel. The entered market value stays in
// shared quantities for every eligibility test and for the other columns.
export const seniorScale = Symbol("senior assessment scale");
export type ScaledOwner = UsScenario & { [seniorScale]?: { ratio: number; median: number; sources: string[] } };

export function seniorEstimate(s: UsScenario, state: Jurisdiction, median?: Datum<"USD">): ScaledOwner | undefined {
  const value = s.household.homeValue;
  if (value === undefined) return typicalSeniorHome(s, state);
  if (!value || median?.status !== "available" || !median.value) return;
  const household = { ...s.household };
  delete household.homeValue;
  const example = typicalSeniorHome({ ...s, household }, state);
  if (!example) return;
  return {
    ...example,
    [seniorScale]: { ratio: value / median.value, median: median.value, sources: median.evidence.sources },
  };
}

const programs: Partial<Record<string, { payment: string; flag?: string; sources: string[] }>> = bills.programs;

// Only programs which consult the bill flag or need prior parcel facts use
// this policy. Return credits independent of the flag keep their own rules.
export function billDefaults(s: VisitorScenario, data: JurisdictionData, answers: AssumedAnswer[]) {
  const state = data.jurisdiction;
  const defaults = s[visitor];
  if (!defaults || data.housingCredits.status !== "available") return;
  if (s.tenure === "renter") {
    // Home asks for gross rent. The Maine worksheet removes bundled utilities
    // once, for both a typical and a typed amount. Filed qualifying rent is net.
    if (state === "US-ME") defaults.quantities.rentBasis = "acs-gross-rent-proxy";
    return;
  }
  const bill = propertyBill(s, state);
  const home = s.home === state ? s.homeOverrides : undefined;
  if (bill === undefined || home?.propertyReliefAlreadyIncluded !== undefined || home?.njEmbeddedRelief !== undefined)
    return;
  const parcel = assumedOwnerResidence({ ...s, seniorResidence: "launch-2026" }, state, true);
  const { inputs } = defaults;
  for (const { program } of data.housingCredits.programs) {
    const rule = programs[program];
    if (rule?.payment !== "separate") continue;
    // One editor flag serves different purposes. Senior net bills already
    // reflect assessor relief. Their payment history is resolved separately.
    if (
      (rule.flag === "working-age-refund" && !s.filingUnit.adults.some(outsideWorkingAgeCoverage)) ||
      (rule.flag === "filed-refund" &&
        (home?.mnHomesteadRefundReceived || (bill && parcel && !home?.mnPriorYearPropertyTaxRefund))) ||
      (rule.flag === "advance" && home?.ksRefundAdvance === undefined && home?.ksHomestead?.refundAdvance === undefined)
    )
      inputs.propertyReliefAlreadyIncluded = false;
    switch (program) {
      case "mn-homestead-refund-v2":
        if (inputs.propertyReliefAlreadyIncluded === false && !home?.mnHomesteadRefundReceived)
          inputs.mnHomesteadRefundReceived = { priorYearHouseholdIncome: bills.minnesota.priorIncome };
        break;
      case "ne-form-ptc-v1":
        if (bill && parcel && home?.nePtcQualifiedPaid === undefined) {
          const paid = neLaunchPtcPayment(data.housing.medianOwnerValue, data.housingCredits);
          if (paid.status === "available") {
            inputs.nePtcQualifiedPaid = paid;
            answers.push(
              disclosure(
                "nePtcQualifiedPaid",
                "Qualifying community college property tax paid (USD)",
                dollars(paid.value),
                "Home",
              ),
            );
          }
        }
        break;
      case "nh-low-moderate-property-relief":
        if (bill && parcel?.nhHomesteadRelief && !s.nhHomesteadRelief && !home?.nhHomesteadRelief) {
          inputs.nhHomesteadRelief = { ...parcel.nhHomesteadRelief };
          inputs.seniorLaunchParcel = true;
        }
        break;
      case "ks-svr-v1":
        if (
          bill &&
          parcel?.ksBaseYear &&
          !home?.ksHomestead?.otherClaimFiled &&
          home?.ksHomestead?.svrBaseYear === undefined
        ) {
          inputs.ksHomestead = { svrBaseYear: parcel.ksBaseYear };
          answers.push({
            control: "",
            label: "Kansas base-year history",
            effective: dollars(parcel.ksBaseYear.tax),
            note: `Kansas freeze base tax of ${dollars(parcel.ksBaseYear.tax)} assumed. Not covered: personal base-year history.`,
          });
        }
        break;
      case "nj-pas-payments-v2":
        if (parcel && bill) inputs.seniorLaunchParcel = true;
        break;
    }
  }
  if (home && inputs.propertyReliefAlreadyIncluded === false)
    answers.push(disclosure("relief", "Property relief included in bill", "No, the refund is paid separately", "Home"));
}

type Result = Omit<HouseholdJurisdictionResult, "healthCost">;

// The editor asks for the amount on the bill. The ledger already accounts for
// on-bill credits on a separate line, so leave the priced lines intact.
export function displayBill(result: Result, data: JurisdictionData): Result {
  const bill = result.inputs.annualOwnerTax;
  if (
    bill.status !== "available" ||
    bill.origin !== "Default" ||
    !bill.value ||
    result.incomeTax.status !== "complete" ||
    data.housingCredits.status !== "available"
  )
    return result;
  let net = bill.value;
  let derivation = "Estimated bill after on-bill relief. The property line and relief are itemized separately.";
  for (const { id, program } of data.housingCredits.programs) {
    // The original M1PR example records the net cost directly. Keep that
    // ledger and its arithmetic intact while showing the pre-refund levy.
    if (
      programs[program]?.flag === "filed-refund" &&
      result.inputs.seniorLaunchParcel &&
      !result.inputs.mnHomesteadRefundReceived
    ) {
      net += seniorResidenceExample(data.jurisdiction)?.billCredit ?? 0;
      derivation = `Estimated levy before the separate M1PR refund. The property line includes the refund and shows ${dollars(bill.value)} net.`;
    }
    if (programs[program]?.payment !== "bill") continue;
    for (const tax of result.incomeTax.value.stateTaxes) net -= tax.returnLines[`credit:${id}:applied`] ?? 0;
  }
  if (net === bill.value) return result;
  return {
    ...result,
    inputs: {
      ...result.inputs,
      annualOwnerTax: {
        ...bill,
        value: Math.max(0, net),
        evidence: {
          ...bill.evidence,
          derivation,
        },
      },
    },
  };
}
