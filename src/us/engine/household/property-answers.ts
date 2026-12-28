import { propertyBill, type UsScenario } from "../../contracts/household.ts";
import type { JurisdictionData } from "../../data/schema.ts";
import { covered, number } from "../federal/parameters.ts";
import type { HouseholdJurisdictionResult } from "../household.ts";
import { type AssumedAnswer, disclosure, dollars } from "./senior-answers.ts";

type Result = Omit<HouseholdJurisdictionResult, "healthCost">;

// Check entered costs before a typical home or full lease fills any gaps.
function zeroCost(s: UsScenario, state: Result["jurisdiction"]) {
  if (s.tenure === "owner") return propertyBill(s, state) === 0;
  return s.household.monthlyQualifyingRent === 0 || s.household.qualifyingRentMonths === 0;
}

export function personalReceipts(submitted: UsScenario, data: JurisdictionData, answers: AssumedAnswer[]) {
  const state = data.jurisdiction;
  const mo = state === "US-MO";
  if (!mo && state !== "US-MT") return false;
  if (answers.some(a => a.label === "Montana refundable credit receipts") || zeroCost(submitted, state)) return false;
  // MO-PTS also allows special eligibility. Only an explicit No closes that route.
  if (mo && (submitted.home !== state || submitted.homeOverrides?.moPtcEligible !== false)) return true;
  const id = mo ? "mo-property-relief-deferred" : "mt-elderly-homeowner-renter-credit";
  const credits = data.housingCredits;
  const rule = credits.status === "available" && credits.programs.find(p => p.id === id);
  if (!rule) return true;
  const age = covered(() => number(rule.params, mo ? "senior-age" : "minimum-age", "years"));
  return age.status !== "complete" || submitted.filingUnit.adults.some(a => a.age >= age.value);
}

export function namePaAnswers(submitted: UsScenario, data: JurisdictionData, result: Result, answers: AssumedAnswer[]) {
  if (result.tax.status !== "complete" || result.incomeTax.status !== "complete") return;
  const claim = submitted.pa1000 ?? (submitted.home === "US-PA" ? submitted.homeOverrides?.pa1000 : undefined) ?? {};
  const id = "pa-property-tax-rent-rebate";
  const actual = result.incomeTax.value.stateTaxes[0].refundableCredits.find(c => c.programId === id);
  // A narrow unresolved range can settle before the return requests a line 13 default.
  const lower = actual?.assumption && !result.inputs.visitorDefaults?.has("pa1000.householdIncomeLine13");
  const incomeNote = disclosure(
    "householdIncomeLine13",
    "PA-1000 household income, line 13 (USD)",
    lower
      ? `Lower rebate of ${dollars(actual.amount)} with income unconfirmed`
      : "Wages, pensions and half of net benefits",
    "Home",
  );
  const existing = answers.findIndex(a => a.control === incomeNote.control);
  if (existing >= 0 && lower) answers[existing] = incomeNote;

  const owner = submitted.tenure === "owner";
  const paid = owner ? claim.qualifyingPropertyTaxPaid : claim.qualifyingRentPaid;
  // PA-1000 lines 14/16 are already adjusted, including Schedule B.
  if (paid === 0 || (paid === undefined && zeroCost(submitted, "US-PA"))) return;
  if (!owner && claim.landlordPaidTaxOrPilt === false) return;
  const programs = data.housingCredits;
  const rule = programs.status === "available" && programs.programs.find(p => p.id === id);
  if (!rule) return;
  const p = rule.params;
  const { adults } = submitted.filingUnit;
  const ages = adults.map(a => a.age);
  const { claimantAge, coResidentSpouseAge } = claim;
  // Taxpayer Relief Act §1303. Only the senior route extends to the spouse.
  const senior =
    Math.max(...ages, claimantAge ?? 0, coResidentSpouseAge ?? 0) >= number(p, "ordinary-minimum-age", "years");
  const oldest = claimantAge ?? Math.max(...ages);
  const widow = !senior && oldest >= number(p, "widow-widower-minimum-age", "years");
  const disabled = !senior && oldest >= number(p, "disabled-minimum-age", "years");
  if (
    !senior &&
    !(widow && claim.widowedDuringYear !== false) &&
    !(disabled && claim.permanentlyDisabledUnableToWork !== false)
  )
    return;

  function add(note: AssumedAnswer) {
    if (!answers.some(a => a.control === note.control)) answers.push(note);
  }
  if (owner && claim.supplementalCityResident === undefined)
    add(disclosure("supplementalCityResident", "PA supplemental rebate city", "No", "Home"));
  if (claim.householdIncomeLine13 === undefined) add(incomeNote);
  if (disabled && claim.permanentlyDisabledUnableToWork === undefined)
    add(disclosure("permanentlyDisabledUnableToWork", "PA-1000 qualifying disability", "No", "Home"));
}
