import { propertyBill, type UsScenario } from "../../contracts/household.ts";
import type { JurisdictionData } from "../../data/schema.ts";
import { covered, number, rows } from "../federal/parameters.ts";
import type { HouseholdJurisdictionResult } from "../household.ts";
import { type AssumedAnswer, disclosure, dollars, type ReceiptTrial } from "./senior-answers.ts";
import { type VisitorScenario, visitor } from "./visitor-answers.ts";

type Result = Omit<HouseholdJurisdictionResult, "healthCost">;
type Price = (s: VisitorScenario) => Result;
type Claim = NonNullable<UsScenario["pa1000"]>;

// Use the submission, before a typical home, rent or full year filled any gaps.
function housing(s: UsScenario, state: Result["jurisdiction"]) {
  if (s.tenure === "owner") return [propertyBill(s, state)];
  return [s.household.monthlyQualifyingRent, s.household.qualifyingRentMonths];
}

// Only reprice when this is the sole open answer. Keep the note on a coverage gap.
function changes(a: Result, b: Result) {
  return (
    a.tax.status !== "complete" ||
    b.tax.status !== "complete" ||
    Math.round(a.tax.netYearlyTax * 100) !== Math.round(b.tax.netYearlyTax * 100)
  );
}

export function receiptTrials(
  submitted: UsScenario,
  scenario: VisitorScenario,
  result: Result,
  answers: AssumedAnswer[],
  price: Price,
): ReceiptTrial | undefined {
  const defaults = scenario[visitor];
  const state = result.jurisdiction;
  if (!defaults || result.tax.status !== "complete" || scenario.seniorResidence || result.inputs.seniorLaunchParcel)
    return;
  if (answers.some(a => a.label === "Montana refundable credit receipts")) return;
  const cost = housing(submitted, state);
  if (cost.includes(0)) return;
  const mo = state === "US-MO";
  const { adults } = submitted.filingUnit;
  const eligible = submitted.home === state ? submitted.homeOverrides?.moPtcEligible : undefined;
  return (last, params) => {
    // MO-PTS eligibility and Schedule 2EC residence (p414-mo-ptc-eligibility, p4-w-mt-2ec).
    const age = covered(() => number(params, mo ? "senior-age" : "minimum-age", "years"));
    if (age.status !== "complete") return true;
    if (!adults.some(a => a.age >= age.value)) {
      if (!mo || eligible === false) return false;
      if (eligible === undefined) return true;
    }
    // Traditional deferrals take priority over Roth. MO-PTS reads net benefits,
    // including splits estimated before this column. Schedule 2EC reads gross.
    const payrollBlank = adults.some(
      a =>
        a.grossAnnualWages > 0 &&
        (a.traditional401kAnnual === undefined ||
          a.annualHealthPremium === undefined ||
          (a.annualHealthPremium > 0 && a.healthPremiumTreatment === undefined)),
    );
    const splitBlank =
      mo &&
      (answers.some(a => /^socialSecurity(Taxable|Nontaxable)-/.test(a.control)) ||
        adults.some(a =>
          [a.socialSecurityBenefits, a.railroadEquivalentBenefits].some(b => b && b.nontaxable === undefined),
        ));
    if (cost.includes(undefined) || payrollBlank || splitBlank) return true;

    // The displayed return already prices zero receipts. Re-elect with enough
    // receipts to end the award, including Montana's itemized expense addback.
    const inputs = {
      ...defaults.inputs,
      ...(mo ? { moPtcHouseholdIncome: last + 1 } : { mtRefundsReceived: last + 1 }),
    };
    return changes(result, price({ ...scenario, [visitor]: { ...defaults, inputs } }));
  };
}

export function namePaAnswers(
  submitted: UsScenario,
  scenario: VisitorScenario,
  data: JurisdictionData,
  result: Result,
  answers: AssumedAnswer[],
  price: Price,
) {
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
  if (paid === 0 || (paid === undefined && housing(submitted, "US-PA").includes(0))) return;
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

  const fields: (keyof Claim)[] = [
    "householdIncomeLine13",
    owner ? "qualifyingPropertyTaxPaid" : "qualifyingRentPaid",
    owner ? "supplementalCityResident" : "landlordPaidTaxOrPilt",
  ];
  if (disabled) fields.push("permanentlyDisabledUnableToWork");
  if (widow) fields.push("widowedDuringYear");
  if (!senior && ages.length === 2 && ages[0] !== ages[1] && coResidentSpouseAge === undefined)
    fields.push("claimantAge");
  if (
    widow &&
    claim.widowedDuringYear &&
    paid === undefined &&
    (ages.length === 2 || coResidentSpouseAge !== undefined)
  )
    fields.push("widowedDays");

  function check(key: keyof Claim, note: AssumedAnswer) {
    if (claim[key] !== undefined || answers.some(a => a.control === key)) return;
    if (fields.some(k => k !== key && claim[k] === undefined)) {
      answers.push(note);
      return;
    }
    const trial = (value: boolean | number) => price({ ...scenario, pa1000: { ...claim, [key]: value } });
    if (key === "householdIncomeLine13") {
      const bands = rows(p["income-bands-through"], "income-bands-through");
      const last = Math.max(...bands.map(b => number(b, "income-through", "USD/year")));
      if (changes(trial(0), trial(last + 1))) answers.push(note);
    } else if (changes(trial(false), trial(true))) answers.push(note);
  }
  if (owner)
    check(
      "supplementalCityResident",
      disclosure("supplementalCityResident", "PA supplemental rebate city", "No", "Home"),
    );
  check("householdIncomeLine13", incomeNote);
  if (disabled)
    check(
      "permanentlyDisabledUnableToWork",
      disclosure("permanentlyDisabledUnableToWork", "PA-1000 qualifying disability", "No", "Home"),
    );
}
