import materiality from "../../../../data/us/materiality.json" with { type: "json" };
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

// Separate rebate payments can reach renters and owners, even after an owner enters a net bill.
export function checkSeniorRebates(scenario: UsScenario, data: JurisdictionData, program: Program) {
  const residence = assumedSeniorResidence(scenario, data.jurisdiction);
  if (
    data.jurisdiction === "US-CO" &&
    scenario.filingUnit.adults.some(a => a.age - 1 >= number(program.params, "ptc-age", "years")) &&
    (residence?.priorRefundIncome ?? 0) <
      number(
        program.params,
        scenario.filingUnit.filingStatus === "married-filing-jointly" ? "ptc-joint-limit" : "ptc-single-limit",
        "USD/year",
      )
  )
    throw new CoverageError("coPropertyRentHeat", "Colorado needs prior income and PTC claim facts (#696)");
  const alaska = data.jurisdiction === "US-AK";
  if (!alaska && data.jurisdiction !== "US-SD") return;
  if (alaska && residence?.alaskaSalesCardAndClaim === false) return;
  if (!alaska && residence?.priorRefundIncome !== undefined) {
    const people = scenario.filingUnit.adults.length + scenario.filingUnit.dependents.length;
    const limit = people === 1 ? "single-income-ceiling" : "multi-person-income-ceiling";
    if (residence.priorRefundIncome > number(program.params, limit, "USD/year")) return;
  }
  if (alaska && scenario.filingUnit.adults.some(a => a.age >= number(program.params, "municipal-senior-age", "years")))
    throw new CoverageError(
      "akSeniorSalesTax",
      "Municipal senior sales tax relief needs locality and prior-year claim facts (#696)",
    );
  // Even a younger, currently nonblind filer may have qualified for disability in the prior year.
  if (!alaska)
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
    (data.jurisdiction !== "US-CO" ||
      scenario.filingUnit.adults.some(
        a => a.age - (a.januaryFirstBirthday ? 1 : 2) >= number(program.params, "homestead-age", "years"),
      )) &&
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
        value: Math.max(0, value - (residence.billCredit ?? 0)),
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
  // Juneau uses actual age on December 31 of the preceding year for the assessment exemption.
  if (
    data.jurisdiction === "US-AK" &&
    !scenario.filingUnit.adults.some(a => a.age - 1 >= number(program.params, "municipal-senior-age", "years"))
  )
    return inputs;
  if (data.jurisdiction === "US-TX" && bill.origin === "User-entered" && bill.value <= materiality.annualTaxUsd)
    return inputs;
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
