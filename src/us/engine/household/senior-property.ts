import type { FilingUnit, UsScenario } from "../../contracts/household.ts";
import type { JurisdictionInputs } from "../../contracts/stages.ts";
import type { JurisdictionData } from "../../data/schema.ts";
import { assumedOwnerResidence, assumedSeniorResidence } from "../../data/senior-residences.ts";
import { CoverageError, number, type Program } from "../federal/parameters.ts";

// The home editor accepts the final bill including relief. A gross bill or statewide
// effective rate cannot establish a parcel's exemption or historical ceiling.
export function seniorHouseholdProgram(data: JurisdictionData, unit: FilingUnit) {
  if (data.housingCredits.status !== "available") return;
  return data.housingCredits.programs.find(
    p => p.params["senior-household-program"] === "net-owner-bill-v1" && p.filingStatuses.includes(unit.filingStatus),
  );
}

// These separate sales-tax payments can reach a renter as well as an owner with a net bill.
export function checkSeniorSalesRefund(scenario: UsScenario, data: JurisdictionData, program: Program) {
  const residence = assumedSeniorResidence(scenario, data.jurisdiction);
  const alaska = data.jurisdiction === "US-AK";
  if (!alaska && data.jurisdiction !== "US-SD") return;
  if (alaska && residence?.alaskaSalesCardAndClaim === false) return;
  if (!alaska && residence?.priorRefundIncome !== undefined) {
    const people = scenario.filingUnit.adults.length + scenario.filingUnit.dependents.length;
    const limit = people === 1 ? "single-income-ceiling" : "multi-person-income-ceiling";
    if (residence.priorRefundIncome > number(program.params, limit, "USD/year")) return;
  }
  const minimum = number(program.params, alaska ? "municipal-senior-age" : "minimum-age", "years");
  const { adults } = scenario.filingUnit;
  if (alaska && adults.some(a => a.age >= minimum))
    throw new CoverageError(
      "akSeniorSalesTax",
      "Municipal senior sales tax relief needs locality and prior-year claim facts (#696)",
    );
  // On January 1 of the preceding year the applicant was two birthdays younger,
  // except for an actual January 1 birthday. Federal deemed attainment does not apply.
  if (!alaska && adults.some(a => a.age - (a.januaryFirstBirthday ? 1 : 2) >= minimum || a.legallyBlind))
    throw new CoverageError(
      "sdSeniorSalesTaxRefund",
      "South Dakota needs the prior-year sales tax refund claim or disability eligibility (#696)",
    );
}

export function resolveSeniorProperty(
  scenario: UsScenario,
  data: JurisdictionData,
  inputs: JurisdictionInputs,
  program: Program | undefined,
): JurisdictionInputs {
  const { annualOwnerTax: bill } = inputs;
  if (
    scenario.tenure !== "owner" ||
    !program ||
    inputs.propertyReliefAlreadyIncluded ||
    bill.status !== "available" ||
    bill.value === 0
  )
    return inputs;
  const residence = assumedOwnerResidence(scenario, data.jurisdiction);
  // An entered value or DP-8 parcel identifies a different property from the example.
  if (
    residence &&
    scenario.household.homeValue === undefined &&
    !inputs.nhHomesteadRelief &&
    bill.origin === "Default"
  ) {
    const value = residence.levies.reduce(
      (sum, levy) => sum + Math.min((levy.taxableValue * levy.mills) / 1000, levy.ceiling ?? Infinity),
      0,
    );
    return {
      ...inputs,
      propertyReliefAlreadyIncluded: true,
      seniorLaunchParcel: true,
      ...(residence.nhHomesteadRelief && {
        nhHomesteadRelief: { ...residence.nhHomesteadRelief },
      }),
      annualOwnerTax: {
        ...bill,
        value,
        evidence: {
          sources: [...residence.sources],
          basis: "derived",
          vintage: "2026 launch parcel",
          estimated: true,
          derivation: `Assumed senior residence (#794). ${residence.owner}`,
        },
      },
    };
  }
  // Nevada repealed the age-based rebate. NRS 361.085 still exempts a blind owner's property.
  if (data.jurisdiction === "US-NV" && !scenario.filingUnit.adults.some(a => a.legallyBlind)) return inputs;
  return {
    ...inputs,
    annualOwnerTax: {
      status: "missing",
      unit: "USD/year",
      path: "annualPropertyBill",
      reason: `Enter the property bill after the ${program.params["owner-relief-description"]} (#696)`,
    },
  };
}
