import { propertyBill, type UsScenario } from "../../contracts/household.ts";
import type { SharedHouseholdQuantities } from "../../contracts/stages.ts";
import type { FederalData, JurisdictionData } from "../../data/schema.ts";
import { assumptionInput } from "../defaults/resolve.ts";
import { covered, number, rows } from "../federal/parameters.ts";
import type { HouseholdJurisdictionResult } from "../household.ts";
import { pennsylvaniaCredits } from "../state/credits/regions/ne/pennsylvania.ts";
import { calculateStateSchedule } from "../state/schedules/index.ts";
import { decimalProduct } from "../wage-arithmetic.ts";
import { type AssumedAnswer, disclosure, dollars, type ReceiptTrial } from "./senior-answers.ts";
import { type VisitorScenario, visitor } from "./visitor-answers.ts";

type Result = Omit<HouseholdJurisdictionResult, "healthCost">;
type Claim = NonNullable<UsScenario["pa1000"]>;

// A typical bill or rent is not an upper bound. With fixed rent, a blank
// month count already gives the full year. Zero months fixes the cost at zero.
function enteredCost(s: UsScenario, result: Result) {
  if (s.tenure === "owner") return propertyBill(s, result.jurisdiction);
  if (s.household.qualifyingRentMonths === 0 || s.household.monthlyQualifyingRent === 0) return 0;
  const rent = result.inputs.annualQualifyingRent;
  if (s.household.monthlyQualifyingRent !== undefined && rent.status === "available") return rent.value;
}

// Only suppress a disclosure when both trial answers settle the same amount.
function changes<T>(a: T, b: T, price: (answer: T) => number | undefined) {
  const low = price(a);
  const high = price(b);
  return low === undefined || high === undefined || Math.round(low * 100) !== Math.round(high * 100);
}

// Re-elect the full return. In particular, a Montana refund can change the
// itemized property deduction. Use the bare column price to avoid recursion.
export function receiptTrials(
  submitted: UsScenario,
  scenario: VisitorScenario,
  result: Result,
  answers: AssumedAnswer[],
  price: (s: VisitorScenario) => Result,
): ReceiptTrial | undefined {
  const defaults = scenario[visitor];
  const state = result.jurisdiction;
  if (!defaults || result.tax.status !== "complete" || scenario.seniorResidence || result.inputs.seniorLaunchParcel)
    return;
  if (answers.some(a => a.label === "Montana refundable credit receipts")) return;
  const cost = enteredCost(submitted, result);
  if (cost === 0) return;
  const owner = submitted.tenure === "owner";
  const eligible = submitted.home === state ? submitted.homeOverrides?.moPtcEligible : undefined;
  return (last, params, adults, workers) => {
    // A gap elsewhere on a trial return cannot reopen a failed age or residence test.
    const possible = covered(() => {
      if (state === "US-MO")
        return eligible !== false || adults.some(a => a.age >= number(params, "senior-age", "years"));
      const months = submitted.household.qualifyingRentMonths;
      return (
        adults.some(a => a.age >= number(params, "minimum-age", "years")) &&
        (owner || months === undefined || months >= number(params, "minimum-housing-months", "months"))
      );
    });
    if (possible.status === "complete" && !possible.value) return false;
    const inputs = { ...defaults.inputs };
    const quantities = { ...defaults.quantities, workers };
    if (cost === undefined) {
      // A tax equivalent as large as the income ceiling covers even the
      // smallest positive 2EC multiplier and the largest MO-PTS column.
      const full = last + 1;
      if (owner) {
        inputs.annualOwnerTax = assumptionInput(full, "USD/year", scenario, "Trial final bill");
        inputs.propertyReliefAlreadyIncluded = true;
      } else {
        const rent = covered(() => Math.ceil(full / number(params, "rent-equivalent-fraction", "fraction")));
        if (rent.status !== "complete") return true;
        inputs.annualQualifyingRent = assumptionInput(rent.value, "USD/year", scenario, "Trial qualifying rent");
        quantities.rentBasis = "actual-qualifying-rent";
      }
    }
    // Benefit defaults were filled before pricing the columns. MO-PTS uses
    // net benefits, so a blank split can still report repayments. Montana
    // always counts gross benefits, regardless of the split.
    if (state === "US-MO") {
      adults = adults.map((a, i) => {
        if (!a.socialSecurityBenefits) return a;
        const b = { ...a.socialSecurityBenefits };
        if (answers.some(x => x.control === `socialSecurityTaxable-${i + 1}`)) b.taxable = 0;
        if (answers.some(x => x.control === `socialSecurityNontaxable-${i + 1}`)) {
          if (b.taxable) delete b.nontaxable;
          else b.nontaxable = 0;
        }
        return { ...a, socialSecurityBenefits: b };
      });
      inputs.moPtcAwardBound = "high";
    }
    const filingUnit = { ...scenario.filingUnit, adults };
    let deductionMayOffset = false;
    const moved = changes(false, true, high => {
      // Missouri reads total household income. Leave the low end to MO-PTS
      // so each election restores its own excluded pension and benefit amounts.
      const receipt =
        state === "US-MT"
          ? { mtRefundsReceived: high ? last + 1 : 0 }
          : { moPtcEligible: eligible ?? true, moPtcHouseholdIncome: high ? last + 1 : undefined };
      const trial = { ...defaults, quantities, inputs: { ...inputs, ...receipt } };
      const { tax, incomeTax } = price({ ...scenario, filingUnit, [visitor]: trial });
      // An itemizer can lose a deduction when 2EC is positive. Even
      // coincident endpoint totals don't rule out a smaller positive award.
      if (!high && owner && state === "US-MT" && incomeTax.status === "complete")
        deductionMayOffset = incomeTax.value.stateTaxes.some(
          t => t.returnLines["credit:mt-elderly-homeowner-renter-credit:applied"] > 0,
        );
      return tax.status === "complete" ? tax.netYearlyTax : undefined;
    });
    return moved || deductionMayOffset;
  };
}

// PA-1000 is refundable. Its answers affect neither deductions nor other
// credits, so the change in this award is the entire change in annual tax.
export function namePaAnswers(
  submitted: UsScenario,
  scenario: VisitorScenario,
  data: JurisdictionData,
  result: Result,
  answers: AssumedAnswer[],
  quantities: SharedHouseholdQuantities,
  federalData?: FederalData,
) {
  if (
    result.tax.status !== "complete" ||
    result.incomeTax.status !== "complete" ||
    quantities.workers.status !== "complete"
  )
    return;
  const owner = scenario.tenure === "owner";
  const claim = submitted.pa1000 ?? (submitted.home === "US-PA" ? submitted.homeOverrides?.pa1000 : undefined) ?? {};
  const { stateReturn, elections, federal, stateTaxes } = result.incomeTax.value;
  const id = "pa-property-tax-rent-rebate";
  const actual = stateTaxes[0].refundableCredits.find(c => c.programId === id);
  // A narrow unresolved range can settle at its lower end without ever
  // requesting a line 13 default. Read that decision from the winning return.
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
  const missing = (key: keyof Claim) => claim[key] === undefined && !answers.some(a => a.control === key);
  let city = owner && missing("supplementalCityResident");
  let income = missing("householdIncomeLine13");
  let disability = missing("permanentlyDisabledUnableToWork");
  if (!city && !income && !disability) return;
  const field = owner ? "qualifyingPropertyTaxPaid" : "qualifyingRentPaid";
  const housing = data.housingCredits;
  const rule = housing.status === "available" && housing.programs.find(p => p.id === id);
  if (!rule) return;
  const rebate = pennsylvaniaCredits[rule.program];
  if (!rebate || !("calculate" in rebate)) return;
  const input = {
    data,
    filingUnit: scenario.filingUnit,
    workers: quantities.workers.value,
    quantities,
    jurisdictionInputs: result.inputs,
    base: stateReturn.bases[0],
    elections,
    federal: { pass: "final" as const, lines: federal },
  };
  const schedule = calculateStateSchedule(input);
  if (schedule.status !== "complete") return;
  const context = { federalData, applied: new Map<string, number>(), entitlements: new Map<string, number>() };
  const award = (pa1000: Claim) => {
    const trial = { ...input, schedule: schedule.value, jurisdictionInputs: { ...result.inputs, pa1000 } };
    const credit = covered(() => rebate.calculate({ ...context, input: trial }, rule).amount);
    return credit.status === "complete" ? credit.value : undefined;
  };
  const p = rule.params;
  const limits = covered(() => ({
    last: Math.max(
      ...rows(p["income-bands-through"], "income-bands-through").map(b => number(b, "income-through", "USD/year")),
    ),
    supplement: number(p, "supplement-income-cap", "USD/year"),
    burden: number(p, "supplement-tax-burden-percent", "percent"),
  }));
  if (limits.status !== "complete") return;
  const { last, supplement, burden } = limits.value;
  const paid = claim[field] ?? enteredCost(submitted, result) ?? last;
  // At the city income cap the base is smallest and the non-burden
  // interval widest. A blank line 14 can use just part of a large bill.
  const line13 = claim.householdIncomeLine13 ?? supplement;
  const boundary = Math.floor(decimalProduct(line13, burden)) / 100;
  const cityPayment = claim.qualifyingPropertyTaxPaid ?? Math.min(paid, boundary);
  const ages =
    claim.claimantAge === undefined && claim.coResidentSpouseAge === undefined
      ? new Set(scenario.filingUnit.adults.map(a => a.age))
      : [claim.claimantAge];
  for (const claimantAge of ages) {
    const route = {
      ...claim,
      claimantAge,
      [field]: paid,
      householdIncomeLine13: claim.householdIncomeLine13 ?? 0,
      supplementalCityResident: claim.supplementalCityResident ?? true,
      landlordPaidTaxOrPilt: claim.landlordPaidTaxOrPilt ?? true,
      permanentlyDisabledUnableToWork: claim.permanentlyDisabledUnableToWork ?? true,
      widowedDuringYear: claim.widowedDuringYear ?? true,
    };
    if (
      city &&
      changes(false, true, supplementalCityResident =>
        award({
          ...route,
          householdIncomeLine13: line13,
          qualifyingPropertyTaxPaid: cityPayment,
          supplementalCityResident,
        }),
      )
    ) {
      answers.push(disclosure("supplementalCityResident", "PA supplemental rebate city", "No", "Home"));
      city = false;
    }
    if (income && changes(0, last + 1, householdIncomeLine13 => award({ ...route, householdIncomeLine13 }))) {
      answers.push(incomeNote);
      income = false;
    }
    // An independent widow claim can mask disability. If confirmed,
    // disability can still remove Schedule B proration of an unadjusted bill.
    const disabilityMoves = (facts: Claim) =>
      changes(false, true, permanentlyDisabledUnableToWork =>
        award({ ...facts, widowedDuringYear: claim.widowedDuringYear ?? false, permanentlyDisabledUnableToWork }),
      );
    if (
      disability &&
      (disabilityMoves(route) ||
        (claim.widowedDuringYear &&
          claim[field] === undefined &&
          paid > 0 &&
          disabilityMoves({ ...route, [field]: undefined, widowedDays: claim.widowedDays ?? 1 })))
    ) {
      answers.push(disclosure("permanentlyDisabledUnableToWork", "PA-1000 qualifying disability", "No", "Home"));
      disability = false;
    }
  }
}
