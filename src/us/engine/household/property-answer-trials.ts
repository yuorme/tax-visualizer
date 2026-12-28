import type { UsScenario } from "../../contracts/household.ts";
import type { JurisdictionInputs, SharedHouseholdQuantities } from "../../contracts/stages.ts";
import type { FederalData, JurisdictionData } from "../../data/schema.ts";
import { covered, number, rows } from "../federal/parameters.ts";
import type { HouseholdJurisdictionResult } from "../household.ts";
import { pennsylvaniaCredits } from "../state/credits/regions/ne/pennsylvania.ts";
import { calculateStateSchedule } from "../state/schedules/index.ts";
import { decimalProduct } from "../wage-arithmetic.ts";
import { type AssumedAnswer, disclosure } from "./senior-answers.ts";
import { type VisitorScenario, visitor } from "./visitor-answers.ts";

type Result = Omit<HouseholdJurisdictionResult, "healthCost">;
type Claim = NonNullable<UsScenario["pa1000"]>;
const choices = (answer?: boolean) => (answer === undefined ? [true, false] : [answer]);

// Compare only answers to one question on the same eligibility route.
function changes<T>(values: T[], price: (value: T) => number | undefined) {
  let first: number | undefined;
  for (const value of new Set(values)) {
    const amount = price(value);
    if (amount === undefined) continue;
    const cents = Math.round(amount * 100);
    first ??= cents;
    if (cents !== first) return true;
  }
  return false;
}

// Re-elect the full return. In particular, a Montana refund can change the
// itemized property deduction. Use the bare column price to avoid recursion.
export function receiptTrials(
  submitted: UsScenario,
  scenario: VisitorScenario,
  result: Result,
  answers: AssumedAnswer[],
  price: (s: VisitorScenario) => Result,
) {
  const defaults = scenario[visitor];
  const state = result.jurisdiction;
  if (!defaults || result.tax.status !== "complete" || scenario.seniorResidence || result.inputs.seniorLaunchParcel)
    return;
  if (answers.some(a => a.label === "Montana refundable credit receipts")) return;
  const bill = scenario.tenure === "owner" ? result.inputs.annualOwnerTax : result.inputs.annualQualifyingRent;
  if (bill.status !== "available" || !bill.value) return;
  const total = (inputs: Partial<JurisdictionInputs>) => {
    const variant = { ...scenario, [visitor]: { ...defaults, inputs: { ...defaults.inputs, ...inputs } } };
    const { tax } = price(variant);
    return tax.status === "complete" ? tax.netYearlyTax : undefined;
  };
  return (last: number) => {
    if (state === "US-MT")
      return changes([0, last + 1, bill.value, last], mtRefundsReceived => total({ mtRefundsReceived }));
    const entered = submitted.home === state ? submitted.homeOverrides?.moPtcEligible : undefined;
    // MO-PTS accepts a total, not additional receipts. Start from the
    // selected MO-1040 AGI and restore the amounts excluded on MO-A and
    // the nontaxable share of benefits before adding a trial amount.
    if (result.incomeTax.status !== "complete") return false;
    const base = result.incomeTax.value.stateReturn.bases[0];
    let known = base.returnLines.combinedAdjustedGrossIncome ?? base.adjustedGrossIncome;
    let benefits = 0;
    for (const a of scenario.filingUnit.adults) {
      const pension = result.inputs.moPensions?.[a.id];
      known += (pension?.military ?? 0) + (pension?.railroad ?? 0) + (a.railroadEquivalentBenefits?.taxable ?? 0);
      for (const b of [a.socialSecurityBenefits, a.railroadEquivalentBenefits])
        if (b) benefits += b.nontaxable ?? b.gross - b.taxable;
    }
    known += Math.max(0, benefits);
    return choices(entered).some(moPtcEligible =>
      changes([undefined, Math.max(known, last + 1), known + bill.value, known + last], moPtcHouseholdIncome =>
        total({ moPtcEligible, moPtcHouseholdIncome }),
      ),
    );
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
  const missing = (key: "supplementalCityResident" | "householdIncomeLine13") =>
    claim[key] === undefined && !answers.some(a => a.control === key);
  let city = owner && missing("supplementalCityResident");
  let income = missing("householdIncomeLine13");
  if (!city && !income) return;
  const field = owner ? "qualifyingPropertyTaxPaid" : "qualifyingRentPaid";
  const bill = owner ? result.inputs.annualOwnerTax : result.inputs.annualQualifyingRent;
  const full = bill.status === "available" ? bill.value : 0;
  const paid = claim[field] ?? full;
  const housing = data.housingCredits;
  const rule = housing.status === "available" && housing.programs.find(p => p.id === "pa-property-tax-rent-rebate");
  if (!rule) return;
  const rebate = pennsylvaniaCredits[rule.program];
  if (!rebate || !("calculate" in rebate)) return;
  const { stateReturn, elections, federal } = result.incomeTax.value;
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
  // Try the widest non-burden payment as well as the full bill. A large
  // bill can earn the supplement at both addresses and mask a smaller claim.
  const line13 = claim.householdIncomeLine13 ?? supplement;
  const boundary = Math.floor(decimalProduct(line13, burden)) / 100;
  const payments = claim[field] === undefined ? new Set([Math.min(paid, boundary), paid, 0]) : [paid];
  const condition = owner ? "supplementalCityResident" : "landlordPaidTaxOrPilt";
  const ages =
    claim.claimantAge === undefined && claim.coResidentSpouseAge === undefined
      ? new Set(scenario.filingUnit.adults.map(a => a.age))
      : [claim.claimantAge];
  for (const claimantAge of ages)
    for (const permanentlyDisabledUnableToWork of choices(claim.permanentlyDisabledUnableToWork))
      for (const widowedDuringYear of choices(claim.widowedDuringYear)) {
        const route = { ...claim, claimantAge, permanentlyDisabledUnableToWork, widowedDuringYear };
        if (city) {
          for (const qualifyingPropertyTaxPaid of payments) {
            const base = { ...route, householdIncomeLine13: line13, qualifyingPropertyTaxPaid };
            if (changes([false, true], supplementalCityResident => award({ ...base, supplementalCityResident }))) {
              answers.push(disclosure("supplementalCityResident", "PA supplemental rebate city", "No", "Home"));
              city = false;
              break;
            }
          }
        }
        if (income) {
          for (const value of choices(claim[condition])) {
            const base = { ...route, [field]: paid, [condition]: value };
            if (
              changes([0, last + 1, full, last], householdIncomeLine13 => award({ ...base, householdIncomeLine13 }))
            ) {
              answers.push(
                disclosure(
                  "householdIncomeLine13",
                  "PA-1000 household income, line 13 (USD)",
                  "Wages, pensions and half of net benefits",
                  "Home",
                ),
              );
              income = false;
              break;
            }
          }
        }
        if (!income && !city) return;
      }
}
