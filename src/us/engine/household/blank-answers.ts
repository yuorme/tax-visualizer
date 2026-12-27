import type { FilingUnit, UsScenario } from "../../contracts/household.ts";
import type { SharedHouseholdQuantities, StateBaseInput, StateIncomeTax } from "../../contracts/stages.ts";
import type { JurisdictionData } from "../../data/schema.ts";
import { number } from "../federal/parameters.ts";
import type { HouseholdJurisdictionResult } from "../household.ts";
import { netBenefits } from "../state/base/regions/ne/retirement.ts";
import { possiblePriorFreeze } from "../state/credits/regions/ne/new-jersey.ts";
import { housingIncome } from "../state/credits/regions/sa/maryland-housing.ts";
import { itemizationCredit, section24Dependent } from "../state/credits/shared.ts";
import { roundProduct } from "../state/federal-deduction/rounding.ts";
import { kansasPropertyPayment } from "../state/ks/property.ts";
import { riLandEquivalent } from "../state/northeast.ts";
import { decimalSum } from "../wage-arithmetic.ts";
import { ordinaryDependent } from "./dependent-answers.ts";
import { type AssumedAnswer, disclosure, dollars } from "./senior-answers.ts";

// Shared links can contain facts the form can't edit. Only describe missing answers.
export function familyLimits(unit: FilingUnit, states: UsScenario["home"][]) {
  const { adults, dependents, dependentCare: care } = unit;
  const lines: string[] = [];
  const filers = adults.map(a => {
    const facts = [];
    if (a.careFullTimeStudent === undefined) facts.push("full-time student");
    if (a.legallyBlind === undefined) facts.push("legal blindness");
    if (a.claimableAsDependent === undefined && a.ohExemptionAllowableToAnother === undefined)
      facts.push("dependent claim by others");
    return facts.join(", no ");
  });
  if (filers.every(f => f === filers[0])) {
    if (filers[0]) lines.push(`Filers · No ${filers[0]}`);
  } else
    filers.forEach((facts, i) => {
      if (facts) lines.push(`${i ? "Your spouse" : "You"} · No ${facts}`);
    });
  if ([...adults, ...dependents].some(p => p.januaryFirstBirthday === undefined))
    lines.push("Unspecified birthdays fall after January 1");
  if (states.includes("US-MA") && (dependents.length || care) && unit.maForm1?.paidOverHalfHomeUpkeep === undefined)
    lines.push("Massachusetts assumes you pay over half the home upkeep");
  if (care?.persons.some(p => p.residenceTestMet === undefined))
    lines.push("Care eligibility follows months at home, counting newborns from birth");
  for (const [i, d] of dependents.entries()) {
    const child = (answer: string) => lines.push(`Child ${i + 1} · ${answer}`);
    if (d.providedOverHalfOwnSupport === undefined) child("You provide most of their support");
    if (states.includes("US-OR") && care && d.orWfhdcHouseholdMember === undefined) {
      const row = care.persons.find(p => p.personId === d.id);
      const resident = row?.residenceTestMet ?? ordinaryDependent(d).resident;
      const included =
        resident &&
        (d.relationship === "child" || d.relationship === "stepchild") &&
        section24Dependent(d) &&
        unit.maForm1?.people?.[d.id]?.dependency !== "signed-release";
      child(
        included
          ? "Oregon includes this child in the care household"
          : "Oregon uses residence and custody for care household membership",
      );
    }
    if (states.includes("US-OH") && d.ohDependentExemption === undefined && section24Dependent(d))
      child("Ohio allows a dependent exemption based on federal credits");
    if (states.includes("US-MI") && d.permanentlyDisabled && d.miDisabilityExemptionClaimed === undefined)
      child("Michigan assumes no separate child disability exemption");
    if (states.includes("US-IN") && section24Dependent(d) && d.inLegalGuardianship === undefined)
      child("Indiana assumes no legal guardianship");
  }
  if (states.includes("US-NY") && care?.persons.length && !unit.nyCareWorksheet)
    lines.push("New York uses listed recipients and expenses for the care credit");
  if (states.includes("US-PA") && care?.persons.length && !unit.paScheduleDC)
    lines.push("Pennsylvania bases its care credit on your federal care claim");
  if (states.includes("US-CA") && care && care.caServiceLocation === undefined)
    lines.push("You paid for care in California");
  if (states.includes("US-IA"))
    adults.forEach((a, i) => {
      if (a.annualQualifyingPension && a.iaDisabledForPensionExclusion === undefined)
        lines.push(`${i ? "Your spouse" : "You"} · Iowa assumes no disability exclusion for pensions`);
    });
  return lines;
}

// Keep the topic field's full label for the existing note and editor contract.
// The short text on NamedBlank is what the visitor sees beside the total.
const labels = {
  relief: "Property relief included in bill",
  maEligiblePropertyTax: "Massachusetts Schedule CB eligible tax (USD)",
  deductiblePropertyTaxPaid: "Deductible real estate tax paid (USD)",
  eligibleGeneralPropertyTax: "Kansas general property tax (USD)",
  wiPropertyTaxPaid: "Wisconsin property tax paid during the year (USD)",
  meDeferredTax: "Maine property tax paid by the state (USD)",
  njPropertyPayments: "New Jersey prior property payments (USD)",
  njDisabled: "New Jersey permanent disability",
  njPensionDisability: "New Jersey pension disability",
  njPriorDisability: "New Jersey prior Senior Freeze disability",
  mdRtcEligible: "Maryland RTC-1 senior or disability eligibility",
  mdRtcIncome: "Maryland RTC-1 prior household income (USD)",
  countyEffectivePercentOfGross: "County income tax, as a share of pay",
  subsidy: "Housing subsidy",
  miSpecialExemption: "Michigan disability exemption",
  qualifyingRentPaid: "PA-1000 eligible rent, line 16 (USD)",
  householdIncomeLine13: "PA-1000 household income, line 13 (USD)",
  riPropertyClaim: "Rhode Island property relief",
  riEligibleTax: "RI-1040H line 2 including land rent equivalent (USD)",
  njTaxableRental: "New Jersey rental subject to property tax",
  nePtcQualifiedPaid: "Qualifying community college property tax paid (USD)",
  mnDisabilityIncome: "Minnesota M1R disability income (USD)",
  gaRetirementDisability: "Georgia retirement disability",
  njWorksheetH: "New Jersey Worksheet H line 1 (USD)",
  nmRebateCounty: "New Mexico county of residence",
  nmPitRcRent: "New Mexico PIT-RC annual rent (USD)",
  wvSctcTax: "West Virginia SCTC-A tax (USD)",
};
type Person = Extract<keyof typeof labels, keyof FilingUnit["adults"][number]>;
type Share = "meEligiblePropertyTax" | "ilEligiblePropertyTax" | "montgomerySupplement";
type Control = Exclude<keyof typeof labels, Person> | `${Person}-${1 | 2}`;

/** The value is the answer used, before display formatting. A weighted average isn't a selectable county. */
export type NamedBlank = { text: string; value: number | boolean | "eligible" | "unsubsidized"; average?: boolean } & (
  | { control: Control; homeOnly?: true; person?: 1 | 2; disability?: string }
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
  if (input.pass === "preliminary" || !input.jurisdictionInputs.visitorDefaults) return;
  const renter = input.quantities.tenure === "renter";
  if (renter ? state !== "US-PA" && state !== "US-NM" : !(state in paymentFields)) return;
  let read = false;
  function observe<T extends object>(object: T, field: keyof T) {
    return new Proxy(object, {
      get(target, key, receiver) {
        if (key === field) read = true;
        return Reflect.get(target, key, receiver);
      },
    });
  }
  return {
    inputs:
      state === "US-PA"
        ? { jurisdictionInputs: observe(input.jurisdictionInputs, "annualQualifyingRent") }
        : {
            filingUnit: observe(
              input.filingUnit,
              state === "US-NM" ? "nmPitRcRent" : paymentFields[state as keyof typeof paymentFields],
            ),
          },
    record(tax: StateIncomeTax) {
      if (read) usedPayment.add(tax);
    },
  };
}

type Result = Omit<HouseholdJurisdictionResult, "healthCost">;
function blankValue({ value, average }: NamedBlank) {
  if (typeof value === "number") return average ? `State average of ${dollars(value)}` : dollars(value);
  if (value === "eligible") return "Age only, no disability";
  if (value === "unsubsidized") return "No";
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
  const { stateTaxes } = result.incomeTax.value;
  const credit = (id: string) => stateTaxes[0].returnLines[`credit:${id}:applied`] ?? 0;
  const housing = data.housingCredits;
  const base = data.incomeTax.base;
  const policy = (id: string) => housing.status === "available" && housing.programs.find(p => p.id === id)?.params;

  function add(blank: NamedBlank, effective = blankValue(blank)) {
    const away = "control" in blank && blank.homeOnly && !home;
    const control = "control" in blank && !away ? blank.control : "";
    const label = "control" in blank ? labels[blank.control.replace(/-[12]$/, "") as keyof typeof labels] : blank.text;
    const existing = answers.find(a =>
      control ? a.control === control : !a.control && a.label.replace(/ in a comparison$/, "") === label,
    );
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
  function adult(
    key: Person,
    text: string,
    disability: string | undefined,
    applies: (a: FilingUnit["adults"][number]) => boolean,
  ) {
    u.adults.forEach((a, i) => {
      if (a[key] !== undefined || !applies(a)) return;
      const person = i ? 2 : 1;
      add({ control: `${key}-${person}`, person, text, disability, value: key === "mnDisabilityIncome" ? 0 : false });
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
        local.ksHomestead?.eligibleGeneralPropertyTax === undefined &&
        (credit("ks-homestead-deferred") ||
          (!j.propertyReliefAlreadyIncluded && local.ksHomestead?.deductiblePropertyTaxPaid === undefined))
      )
        add({
          control: "eligibleGeneralPropertyTax",
          text: "General property tax before advances",
          value:
            j.ksHomestead?.eligibleGeneralPropertyTax ??
            decimalSum(bill, j.propertyReliefAlreadyIncluded ? (j.ksHomestead?.refundAdvance ?? 0) : 0),
        });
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
          homeOnly: true,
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
      const rule = base.status === "available" && base.programs.find(p => p.program === "nj-resident-base-v2");
      // resolveNjPayments copies the actual payment onto the calculation unit.
      // Its disclosure distinguishes that copy from a visitor's entry.
      if (u.njPropertyPayments === undefined || answers.some(a => a.control === "njPropertyPayments")) {
        const paid = owner
          ? u.njPropertyPayments
          : decimalSum(credit("nj-anchor-prior-year-proxy"), credit("nj-senior-property-programs"));
        if (paid !== undefined)
          add({ control: "njPropertyPayments", text: "Prior property tax relief received", value: paid });
        // A benefit statement can put an owner on the prior-claim path
        // without confirming a disability. A senior parcel already supplies
        // its own history. There only an actual disability answer qualifies.
        u.adults.forEach((a, i) => {
          if (a.njPriorDisability !== undefined) return;
          const possible = owner && !j.seniorLaunchParcel && possiblePriorFreeze(a);
          const person = i ? 2 : 1;
          add({
            control: `njPriorDisability-${person}`,
            person,
            text: possible ? "Possible disability benefits last year" : "Disability benefits last year",
            value: possible,
            disability: possible ? undefined : "Prior benefits",
          });
        });
      }
      adult("njDisabled", "Disability exemption", "Exemption", a => !a.legallyBlind);
      if (rule)
        adult(
          "njPensionDisability",
          "Pension exclusion for disability",
          "Pension",
          a =>
            !!(a.njTaxablePension ?? a.annualQualifyingPension) &&
            !a.legallyBlind &&
            a.age < number(rule.params, "pension-age", "years"),
        );
      if (!owner && rent && u.njTaxableRental === undefined)
        add({ control: "njTaxableRental", text: "Your rental pays property tax", value: true });
      const njPayment = result.incomeTax.value.stateReturn.bases[0].returnLines.propertyTaxPaid;
      if (owner && u.njWorksheetH === undefined && njPayment !== undefined)
        add({ control: "njWorksheetH", text: "Property tax eligible for the deduction", value: njPayment });
      break;
    }
    case "US-MD": {
      // The winning return can include a grant even with no county tax or rent.
      if (stateTaxes[0].localSupplement?.amount) {
        const eitc = itemizationCredit(
          data.incomeTax.credits,
          "md-eitc-reconciliation-v1",
          result.incomeTax.value.stateReturn.bases[0].filingStatus,
        );
        const value = number(eitc?.params ?? {}, "montgomery-supplement-percent", "percent");
        const text = "Montgomery County supplement";
        const itin = u.adults.some(a => !a.eligibleSsn);
        add(
          j.marylandLocality
            ? { text, value, share: "montgomerySupplement", limitation: "Named county is fixed." }
            : { text, value, control: "countyEffectivePercentOfGross", homeOnly: true },
          `Estimated ${value}% EITC match${itin ? ", ITIN filers eligible" : ""}`,
        );
      }
      const p = policy("md-renters-credit");
      if (!p || (owner && u.mdRtcEligible === undefined && u.mdRtcIncome === undefined) || !rent) break;
      const lookback = number(p, "eligibility-age-lookback", "years");
      const age = number(p, "minimum-age", "years");
      const eligible = priced.filingUnit.mdRtcEligible ?? u.adults.some(a => a.age - lookback >= age);
      if (u.mdRtcEligible === undefined)
        add({ control: "mdRtcEligible", text: "Senior or disability renter eligibility last year", value: eligible });
      // Without the senior or disability route an award came through the
      // family lease, where a subsidy would rule the credit out.
      if (!owner && !eligible && submitted.housingSubsidyStatus === undefined && credit("md-renters-credit"))
        add({ control: "subsidy", text: "Help with last year’s rent", value: "unsubsidized" });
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
      adult("miSpecialExemption", "Disability exemption", "Exemption", a => !a.legallyBlind);
      break;
    case "US-PA": {
      const claim = submitted.pa1000 ?? local?.pa1000;
      const p = policy("pa-property-tax-rent-rebate");
      if (
        p &&
        claim?.householdIncomeLine13 === undefined &&
        (owner || claim?.landlordPaidTaxOrPilt !== false) &&
        u.adults.some(a => a.age >= number(p, "ordinary-minimum-age", "years"))
      ) {
        // The rebate tests income even when the supplied wages and pensions
        // alone put it out of reach. Use the selected return's benefit statements.
        const filingUnit = priced.filingUnit;
        const benefits = netBenefits({ filingUnit, data });
        const included = 100 - number(p, "social-security-excluded-percent", "percent");
        add({
          control: "householdIncomeLine13",
          text: "Household income for the rebate",
          value: decimalSum(
            ...filingUnit.adults.flatMap(a => [a.grossAnnualWages, a.annualQualifyingPension ?? 0]),
            roundProduct(benefits.maximum, included) / 100,
          ),
        });
      }
      if (
        !owner &&
        rent !== undefined &&
        claim?.qualifyingRentPaid === undefined &&
        usedPayment.has(stateTaxes[0]) &&
        (quantities.rentBasis === "actual-qualifying-rent" || j.northeastLaunchClaims)
      )
        add({
          control: "qualifyingRentPaid",
          text: "Annual rent toward the rebate",
          value: j.pa1000?.qualifyingRentPaid ?? rent,
        });
      break;
    }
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
          homeOnly: true,
          text: "Community college property tax paid",
          value: j.nePtcQualifiedPaid?.status === "available" ? j.nePtcQualifiedPaid.value : 0,
        });
      break;
    case "US-MN":
      adult("mnDisabilityIncome", "Disability pay in wages", undefined, a => !!a.grossAnnualWages);
      break;
    case "US-GA": {
      const rule =
        base.status === "available" &&
        base.programs.find(p => p.program === "ga-retirement-earned-income-exclusion-v1");
      if (rule)
        adult(
          "gaRetirementDisability",
          "Retirement exclusion for disability",
          "Retirement exclusion",
          a =>
            !!(a.grossAnnualWages || a.annualQualifyingPension) && a.age < number(rule.params, "minimum-age", "years"),
        );
      break;
    }
    case "US-NM": {
      if (!owner && rent !== undefined && u.nmPitRcRent === undefined && usedPayment.has(stateTaxes[0]))
        add({
          control: "nmPitRcRent",
          text: "Annual rent for the senior rebate",
          value: priced.filingUnit.nmPitRcRent ?? rent,
        });
      const rebate = credit("nm-county-low-income-property-rebate");
      if (u.nmRebateCounty === undefined && rebate)
        add({ control: "nmRebateCounty", text: "County property tax rebate", value: rebate, average: true });
      break;
    }
    case "US-WV":
      if (
        bill &&
        (local?.annualPropertyBill !== undefined || j.wvSctcTax !== undefined) &&
        local?.wvSctcTax === undefined
      )
        add({
          control: "wvSctcTax",
          homeOnly: true,
          text: "Property tax toward the senior or disability credit",
          value: j.wvSctcTax ?? 0,
        });
      break;
  }
}
