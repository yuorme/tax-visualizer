import { outsideWorkingAgeCoverage, type UsScenario } from "../../contracts/household.ts";
import type { JurisdictionInputs } from "../../contracts/stages.ts";
import type { JurisdictionData } from "../../data/schema.ts";
import { CoverageError, number, type Program } from "../federal/parameters.ts";

// The home editor accepts the final bill including relief. A gross bill or statewide
// effective rate cannot establish a parcel's exemption or historical ceiling.
export function seniorHouseholdProgram(data: JurisdictionData, scenario: UsScenario) {
  if (!scenario.filingUnit.adults.some(outsideWorkingAgeCoverage) || data.housingCredits.status !== "available") return;
  return data.housingCredits.programs.find(
    p =>
      p.params["senior-household-program"] === "net-owner-bill-v1" &&
      p.filingStatuses.includes(scenario.filingUnit.filingStatus),
  );
}

// These separate sales-tax payments can reach a renter as well as an owner with a net bill.
export function checkSeniorSalesRefund(scenario: UsScenario, data: JurisdictionData, program: Program) {
  const alaska = data.jurisdiction === "US-AK";
  if (!alaska && data.jurisdiction !== "US-SD") return;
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

export function seniorOwnerTax(
  scenario: UsScenario,
  data: JurisdictionData,
  inputs: JurisdictionInputs,
  program: Program | undefined,
): JurisdictionInputs["annualOwnerTax"] {
  const { annualOwnerTax: bill } = inputs;
  if (
    scenario.tenure !== "owner" ||
    !program ||
    inputs.propertyReliefAlreadyIncluded ||
    bill.status !== "available" ||
    bill.value === 0
  )
    return bill;
  // Nevada repealed the age-based rebate. NRS 361.085 still exempts a blind owner's property.
  if (data.jurisdiction === "US-NV" && !scenario.filingUnit.adults.some(a => a.legallyBlind)) return bill;
  return {
    status: "missing",
    unit: "USD/year",
    path: "annualPropertyBill",
    reason: `Enter the property bill after the ${program.params["owner-relief-description"]} (#696)`,
  };
}
