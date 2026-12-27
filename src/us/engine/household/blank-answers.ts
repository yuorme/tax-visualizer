import type { FilingUnit, UsScenario } from "../../contracts/household.ts";
import type { SharedHouseholdQuantities, StateBaseInput, StateIncomeTax } from "../../contracts/stages.ts";
import type { JurisdictionData } from "../../data/schema.ts";
import { number } from "../federal/parameters.ts";
import type { HouseholdJurisdictionResult } from "../household.ts";
import { newJerseyPropertyTaxPaid, njLevyInputs } from "../state/credits/regions/ne/housing.ts";
import { possiblePriorFreeze } from "../state/credits/regions/ne/new-jersey.ts";
import { housingIncome } from "../state/credits/regions/sa/maryland-housing.ts";
import { kansasPropertyPayment } from "../state/ks/property.ts";
import { riLandEquivalent } from "../state/northeast.ts";
import { decimalSum } from "../wage-arithmetic.ts";
import { type AssumedAnswer, disclosure, dollars } from "./senior-answers.ts";

type Person =
  | "njDisabled"
  | "njPensionDisability"
  | "njPriorDisability"
  | "miSpecialExemption"
  | "mnDisabilityIncome"
  | "gaRetirementDisability";
type Share = "meEligiblePropertyTax" | "ilEligiblePropertyTax";
type Control =
  | `${Person}-${1 | 2}`
  | "relief"
  | "maEligiblePropertyTax"
  | "deductiblePropertyTaxPaid"
  | "wiPropertyTaxPaid"
  | "meDeferredTax"
  | "njPropertyPayments"
  | "mdRtcEligible"
  | "mdRtcIncome"
  | "qualifyingRentPaid"
  | "riPropertyClaim"
  | "riEligibleTax"
  | "njTaxableRental"
  | "nePtcQualifiedPaid"
  | "njWorksheetH"
  | "nmRebateCounty"
  | "wvSctcTax";

/** The value is the answer used, before display formatting. A weighted average isn't a selectable county. */
export type NamedBlank = { text: string; value: number | boolean | "eligible"; average?: boolean } & (
  | { control: Control; homeOnly?: string; person?: 1 | 2 }
  | { share: Share; limitation: string }
);

// A zero credit doesn't tell us whether the return got as far as the payment.
// Observe just the final credit pass. Keep the mark on the winning tax object,
// never on a household, on a losing election's sibling or in a saved answer.
const paymentFields = {
  "US-ME": "meEligiblePropertyTax",
  "US-MA": "maEligiblePropertyTax",
  "US-IL": "ilEligiblePropertyTax",
  "US-RI": "riEligibleTax",
} as const;
const usedPayment = new WeakSet<StateIncomeTax>();

export function observePayment(input: StateBaseInput) {
  const state = input.data.jurisdiction;
  if (
    input.pass === "preliminary" ||
    !input.jurisdictionInputs.visitorDefaults ||
    input.quantities.tenure !== "owner" ||
    !(state in paymentFields)
  )
    return;
  const field = paymentFields[state as keyof typeof paymentFields];
  let read = false;
  const filingUnit = new Proxy(input.filingUnit, {
    get(target, key, receiver) {
      if (key === field) read = true;
      return Reflect.get(target, key, receiver);
    },
  });
  return {
    filingUnit,
    record(tax: StateIncomeTax) {
      if (read) usedPayment.add(tax);
    },
  };
}

type Result = Omit<HouseholdJurisdictionResult, "healthCost">;
function blankValue({ value, average }: NamedBlank) {
  if (typeof value === "number") return average ? `State average of ${dollars(value)}` : dollars(value);
  if (value === "eligible") return "Age only, no disability";
  return value ? "Yes" : "No";
}

/** #1219. Read the completed election, before displayBill restores a gross bill. Keep the
 * visitor's original answers separate from facts supplied on the calculation copy. */
export function nameBlanks(
  submitted: UsScenario,
  priced: UsScenario,
  data: JurisdictionData,
  quantities: SharedHouseholdQuantities,
  result: Result,
  answers: AssumedAnswer[],
) {
  if (result.tax.status !== "complete" || result.incomeTax.status !== "complete") return;
  const { jurisdiction: state, inputs: j } = result;
  const { filingUnit: u } = submitted;
  const owner = submitted.tenure === "owner";
  const home = submitted.home === state;
  const local = home ? submitted.homeOverrides : undefined;
  const bill = owner && j.annualOwnerTax.status === "available" ? j.annualOwnerTax.value : undefined;
  const rent = j.annualQualifyingRent.status === "available" ? j.annualQualifyingRent.value : undefined;
  const { stateTaxes, stateReturn } = result.incomeTax.value;
  const credit = (id: string) => stateTaxes[0].returnLines[`credit:${id}:applied`] ?? 0;
  const housing = data.housingCredits;
  const base = data.incomeTax.base;
  const policy = (id: string) => housing.status === "available" && housing.programs.find(p => p.id === id)?.params;

  function add(blank: NamedBlank) {
    const away = "control" in blank && blank.homeOnly && !home;
    const control = "control" in blank && !away ? blank.control : "";
    const label = ("control" in blank && blank.homeOnly) || blank.text;
    const existing = answers.find(a =>
      control ? a.control === control : !a.control && a.label.replace(/ in a comparison$/, "") === label,
    );
    const effective = blankValue(blank);
    const resolved = { ...blank, display: effective };
    if (existing) {
      existing.blank = resolved;
      return;
    }
    const person = "person" in blank && blank.person;
    const answer = disclosure(
      control,
      person ? `Earner ${person} ${label}` : label,
      effective,
      person ? "Retirement" : "Home",
    );
    if (!control)
      answer.note = `${blank.text}: ${effective} assumed. Not covered: ${"limitation" in blank ? blank.limitation : "changes outside your home state."}`;
    answers.push({ ...answer, blank: resolved });
  }
  function adult(key: Person, text: string, applies: (a: FilingUnit["adults"][number]) => boolean) {
    u.adults.forEach((a, i) => {
      if (a[key] !== undefined || !applies(a)) return;
      const person = i ? 2 : 1;
      add({ control: `${key}-${person}`, person, text, value: key === "mnDisabilityIncome" ? 0 : false });
    });
  }

  if (
    owner &&
    local?.annualPropertyBill !== undefined &&
    local.propertyReliefAlreadyIncluded === undefined &&
    bill &&
    housing.status === "available"
  )
    add({
      control: "relief",
      text: "Bill includes assessor exemptions and credits",
      value: !!j.propertyReliefAlreadyIncluded,
    });

  switch (state) {
    case "US-MA":
      if (bill && u.maEligiblePropertyTax === undefined && usedPayment.has(stateTaxes[0]))
        add({ control: "maEligiblePropertyTax", text: "Property tax toward the senior credit", value: bill });
      break;
    case "US-KS":
      if (
        bill !== undefined &&
        local?.annualPropertyBill !== undefined &&
        local.ksHomestead?.deductiblePropertyTaxPaid === undefined
      )
        add({
          control: "deductiblePropertyTaxPaid",
          text: "Deductible property tax paid",
          value: kansasPropertyPayment(j) ?? bill,
        });
      break;
    case "US-WI":
      if (bill !== undefined && local?.wiPropertyTaxPaid === undefined)
        add({
          control: "wiPropertyTaxPaid",
          homeOnly: "Wisconsin property tax paid during the year (USD)",
          text: "Property tax paid this year",
          value: j.wiPropertyTaxPaid ?? bill,
        });
      break;
    case "US-ME":
      if (bill === undefined || !usedPayment.has(stateTaxes[0])) break;
      if (u.meDeferredTax === undefined)
        add({ control: "meDeferredTax", text: "Property tax paid by Maine", value: 0 });
      if (bill && u.meEligiblePropertyTax === undefined)
        add({
          share: "meEligiblePropertyTax",
          text: "Your payment toward the property tax credit",
          value: bill,
          limitation: "You can’t enter a smaller qualifying share here.",
        });
      break;
    case "US-IL":
      if (bill && u.ilEligiblePropertyTax === undefined && usedPayment.has(stateTaxes[0]))
        add({
          share: "ilEligiblePropertyTax",
          text: "Property tax toward the credit",
          value: bill,
          limitation: "You can’t enter a smaller qualifying share here.",
        });
      break;
    case "US-NJ": {
      const lines = stateReturn.bases[0].returnLines;
      const rule = base.status === "available" && base.programs.find(p => p.program === "nj-resident-base-v2");
      if (u.njPropertyPayments === undefined) {
        const paid =
          stateTaxes[0].returnLines.priorYearPropertyTaxRefund ??
          decimalSum(credit("nj-anchor-prior-year-proxy"), credit("nj-senior-property-programs"));
        add({ control: "njPropertyPayments", text: "Prior property tax relief received", value: paid });
        adult("njPriorDisability", "Prior disability benefits", a => !owner || !possiblePriorFreeze(a));
      }
      adult("njDisabled", "Disability exemption", a => !a.legallyBlind);
      if (rule)
        adult(
          "njPensionDisability",
          "Pension exclusion for disability",
          a =>
            !!(a.njTaxablePension ?? a.annualQualifyingPension) &&
            !a.legallyBlind &&
            a.age < number(rule.params, "pension-age", "years"),
        );
      if (!owner && rent && u.njTaxableRental === undefined)
        add({ control: "njTaxableRental", text: "Your rental pays property tax", value: true });
      if (bill !== undefined && u.njWorksheetH === undefined && lines.propertyTaxCreditElected !== undefined) {
        const election =
          housing.status === "available" && housing.programs.find(p => p.id === "nj-property-tax-election");
        if (election)
          add({
            control: "njWorksheetH",
            text: "Property tax eligible for the deduction",
            value: newJerseyPropertyTaxPaid(
              {
                base: stateReturn.bases[0],
                filingUnit: priced.filingUnit,
                quantities,
                jurisdictionInputs: njLevyInputs(j),
              },
              election,
            ),
          });
      }
      break;
    }
    case "US-MD": {
      const p = policy("md-renters-credit");
      if (!p || (owner && u.mdRtcEligible === undefined && u.mdRtcIncome === undefined) || !rent) break;
      const lookback = number(p, "eligibility-age-lookback", "years");
      const age = number(p, "minimum-age", "years");
      const eligible = priced.filingUnit.mdRtcEligible ?? u.adults.some(a => a.age - lookback >= age);
      if (u.mdRtcEligible === undefined)
        add({ control: "mdRtcEligible", text: "Senior or disability renter eligibility last year", value: eligible });
      if (
        u.mdRtcIncome === undefined &&
        quantities.workers.status === "complete" &&
        (eligible || u.dependents.length)
      ) {
        const income = housingIncome({ workers: quantities.workers.value, filingUnit: priced.filingUnit });
        add({
          control: "mdRtcIncome",
          text: "Household income last year",
          value: Number(income.numerator) / Number(income.denominator),
        });
      }
      break;
    }
    case "US-MI":
      adult("miSpecialExemption", "Disability exemption", a => !a.legallyBlind);
      break;
    case "US-PA":
      if (
        !owner &&
        rent &&
        (submitted.pa1000 ?? local?.pa1000)?.qualifyingRentPaid === undefined &&
        credit("pa-property-tax-rent-rebate")
      )
        add({
          control: "qualifyingRentPaid",
          text: "Annual rent toward the rebate",
          value: j.pa1000?.qualifyingRentPaid ?? rent,
        });
      break;
    case "US-RI": {
      const p = policy("ri-elderly-disabled-property");
      if (!p || u.riPropertyClaim === "ineligible") break;
      if (u.riPropertyClaim === undefined && (bill || rent))
        add({ control: "riPropertyClaim", text: "Property credit eligibility", value: "eligible" });
      if (bill !== undefined && u.riEligibleTax === undefined && usedPayment.has(stateTaxes[0]))
        add({
          control: "riEligibleTax",
          text: "Property tax toward the credit",
          value: Math.round(decimalSum(bill, riLandEquivalent(u, p))),
        });
      break;
    }
    case "US-NE":
      if (local?.nePtcQualifiedPaid === undefined && (!owner || j.nePtcQualifiedPaid?.status === "available"))
        add({
          control: "nePtcQualifiedPaid",
          homeOnly: "Qualifying community college property tax paid (USD)",
          text: "Community college property tax paid",
          value: j.nePtcQualifiedPaid?.status === "available" ? j.nePtcQualifiedPaid.value : 0,
        });
      break;
    case "US-MN":
      adult("mnDisabilityIncome", "Disability pay in wages", a => !!a.grossAnnualWages);
      break;
    case "US-GA": {
      const rule =
        base.status === "available" &&
        base.programs.find(p => p.program === "ga-retirement-earned-income-exclusion-v1");
      if (rule)
        adult(
          "gaRetirementDisability",
          "Retirement exclusion for disability",
          a =>
            !!(a.grossAnnualWages || a.annualQualifyingPension) && a.age < number(rule.params, "minimum-age", "years"),
        );
      break;
    }
    case "US-NM": {
      const rebate = credit("nm-county-low-income-property-rebate");
      if (u.nmRebateCounty === undefined && rebate)
        add({ control: "nmRebateCounty", text: "County property tax rebate", value: rebate, average: true });
      break;
    }
    case "US-WV":
      if (bill && local?.annualPropertyBill !== undefined && local.wvSctcTax === undefined)
        add({
          control: "wvSctcTax",
          text: "Property tax toward the senior or disability credit",
          value: j.wvSctcTax ?? 0,
        });
      break;
  }
}
