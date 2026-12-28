import {
  attainedAge,
  type FilingUnit,
  federallyClaimable,
  outsideWorkingAgeCoverage,
  type UsScenario,
} from "../../contracts/household.ts";
import type { SharedHouseholdQuantities } from "../../contracts/stages.ts";
import type { Jurisdiction } from "../../contracts/values.ts";
import type { FederalData, JurisdictionData } from "../../data/schema.ts";
import { seniorResidenceExample } from "../../data/senior-residences.ts";
import { amount, covered, type Fields, number } from "../federal/parameters.ts";
import { calculateWageBases } from "../federal/wages.ts";
import type { HouseholdJurisdictionResult } from "../household.ts";
import { netBenefits } from "../state/base/regions/ne/retirement.ts";
import { nyPropertyIncome } from "../state/credits/ny.ts";
import { roundedPercentOf } from "../state/credits/regions/ne/common.ts";
import { riPropertyIncome } from "../state/credits/regions/ne/ct-ri.ts";
import { roundedFederalAgi } from "../state/credits/regions/w/common.ts";
import { hawaiiFoodRate } from "../state/credits/regions/w/income.ts";
import { oregonEligiblePension } from "../state/credits/regions/w/oregon.ts";
import { section24Dependent } from "../state/credits/shared.ts";
import { roundProduct } from "../state/federal-deduction/rounding.ts";
import { ctRelief } from "../state/northeast.ts";
import { decimalSum } from "../wage-arithmetic.ts";
import type { NamedBlank } from "./blank-answers.ts";

export interface AssumedAnswer {
  blank?: NamedBlank & { display: string };
  control: string;
  label: string;
  effective: string;
  note: string;
  reliefChoice?: "Yes" | "No";
  paymentDetail?: string;
  rentUtilities?: string;
  billKind?: "scaled" | "senior" | "ordinary";
}

export function disclosure(control: string, label: string, effective: string, topic: string): AssumedAnswer {
  return { control, label, effective, note: `${effective} assumed. Change “${label}” under ${topic}.` };
}

type Result = Omit<HouseholdJurisdictionResult, "healthCost">;
type Adult = FilingUnit["adults"][number];
export type ReceiptTrial = (
  last: number,
  params: Fields,
  adults: Adult[],
  workers: SharedHouseholdQuantities["workers"],
) => boolean;
export const pensionTypes: Partial<Record<Jurisdiction, keyof Adult>> = {
  "US-AL": "alPension",
  "US-AR": "arPension",
  "US-AZ": "azPension",
  "US-CA": "caPension",
  "US-CT": "ctPension",
  "US-DE": "dePension",
  "US-GA": "gaPension",
  "US-ID": "idPension",
  "US-IN": "inPension",
  "US-MA": "maPension",
  "US-MD": "mdPension",
  "US-ME": "mePension",
  "US-MI": "miPension",
  "US-MN": "mnPension",
  "US-MS": "msPension",
  "US-NC": "ncPension",
  "US-NM": "nmPension",
  "US-NY": "nyPension",
  "US-OR": "orPension",
  "US-PA": "paPension",
  "US-RI": "riPension",
  "US-SC": "scPension",
  "US-VA": "vaPension",
  "US-VT": "vtPension",
  "US-WI": "wiPension",
  "US-WV": "wvPension",
};
export function californiaSenior(data: JurisdictionData, adult: Adult) {
  const credits = data.incomeTax.credits;
  const rule =
    credits.status === "available" && credits.programs.find(p => p.program === "ca-senior-head-household-credit-v1");
  return !!rule && attainedAge(adult) >= number(rule.params, "minimum-age", "years");
}
export const dollars = (value: number) => `$${value.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

export function michiganAssessment(data: JurisdictionData, value: number) {
  const housing = data.housingCredits;
  const rule = housing.status === "available" && housing.programs.find(p => p.program === "mi-homestead-v2");
  if (!rule) return;
  const share = number(rule.params, "taxable-value-market-value-fraction", "fraction");
  const assessment = roundProduct(value, share);
  return { assessment, effective: `${dollars(assessment)} (${share * 100}% of home value)` };
}

// The parcel can settle questions before they become gaps. Name those defaults
// separately, using the same controls as a personal return. Never write them back.
export function seniorAnswers(
  s: UsScenario,
  data: JurisdictionData,
  result: Result,
  quantities: SharedHouseholdQuantities,
  federal?: FederalData,
  tryReceipts?: ReceiptTrial,
): AssumedAnswer[] {
  const { inputs: j, jurisdiction: state, incomeTax } = result;
  const u = s.filingUnit;
  const { adults, dependents } = u;
  const home = s.home === state;
  const answers: AssumedAnswer[] = [];
  const add = (id: string, label: string, value: string, topic = "Home") =>
    answers.push(disclosure(id, label, value, topic));
  const blank = (key: keyof FilingUnit, label: string, value = "$0", topic = "Home") => {
    if (u[key] === undefined) add(key, label, value, topic);
  };
  function unavailable(label: string, effective: string) {
    answers.push({ control: "", label, effective, note: `${effective} assumed. Not covered: ${label}.` });
  }
  // Some payments belong only to the selected home, occasionally behind its bill.
  function local(id: string, label: string, value: string, afterBill = false) {
    if (!home) return unavailable(`${label} in a comparison`, value);
    const answer = disclosure(id, label, value, "Home");
    if (afterBill && s.homeOverrides?.annualPropertyBill === undefined) answer.note += " Enter your annual bill first.";
    answers.push(answer);
  }
  const applied = (id: string) =>
    incomeTax.status === "complete" && incomeTax.value.stateTaxes.some(t => t.returnLines[`credit:${id}:applied`] > 0);
  const bill = j.annualOwnerTax;
  const owner = s.tenure === "owner";
  if (j.observedClaims) {
    const sales = j.observedClaims.has("538-S");
    const property = j.observedClaims.has("538-H");
    if (sales) {
      blank("okSalesClaim", "Oklahoma 538-S eligibility", "Ordinary claim", "Household");
      dependents.forEach((d, i) => {
        if (d.eligibleSsn && section24Dependent(d) && d.okSalesResident === undefined)
          add(`okSalesResident-${i + 1}`, `Dependent ${i + 1} Oklahoma full-year residence`, "Yes", "Household");
      });
    }
    if (property) blank("okPropertyClaim", "Oklahoma 538-H eligibility", "Qualifying owner", "Household");
    if (sales || property) {
      blank("okOtherReceipts", "Oklahoma other receipts (USD)", "$0", "Household");
      if (u.okEitcReceived?.federal === undefined)
        add("okReceived-federal", "Federal EITC received (USD)", "$0", "Household");
      if (u.okEitcReceived?.oklahoma === undefined)
        add("okReceived-oklahoma", "Oklahoma EITC received (USD)", "$0", "Household");
    }
  }

  const payment = bill.status === "available" ? dollars(bill.value) : undefined;
  if (state === "US-NJ" && incomeTax.status === "complete") {
    const lines = incomeTax.value.stateReturn.bases[0].returnLines;
    const tax = incomeTax.value.stateTaxes[0];
    if (
      owner &&
      u.njPropertyPayments === undefined &&
      (j.seniorLaunchParcel || tax.returnLines.priorYearPropertyTaxRefund !== undefined)
    ) {
      const total = tax.returnLines.priorYearPropertyTaxRefund ?? 0;
      const detail = tax.refundableCredits.find(c => c.programId === "nj-anchor-prior-year-proxy")?.assumption;
      add(
        "njPropertyPayments",
        "New Jersey prior property payments (USD)",
        `${dollars(total)} total. ${j.njHistory ? "Example amounts. " : ""}${detail ?? `ANCHOR ${dollars(total)}`}`,
      );
      if (detail)
        answers[answers.length - 1].paymentDetail =
          detail.replace("Prior PAS income", "Prior household income") +
          (j.njHistory ? ". You can enter the payment here, but not the earlier bills." : "");
    }
    if (
      !owner &&
      u.njPropertyPayments === undefined &&
      tax.refundableCredits.some(c => c.programId === "nj-anchor-prior-year-proxy" && c.amount > 0)
    )
      add(
        "njTaxableRecovery",
        "Federally taxable NJ property recovery (USD)",
        "$0",
        "Home after entering prior payments",
      );
    if (lines.collegeExemption)
      unavailable(
        "College attendance and support",
        `${dollars(lines.collegeExemption)} exemption for full-time students aged ${lines.collegeStart}–${lines.collegeEnd}. Five months at an accredited college and at least half of tuition and upkeep paid by you`,
      );
    if (lines.youngerStudents)
      unavailable("Early college attendance", `No college exemption under age ${lines.collegeStart}`);
  }
  if (owner && state === "US-PA" && payment && j.pa1000?.qualifyingPropertyTaxPaid === undefined)
    add("qualifyingPropertyTaxPaid", "PA-1000 eligible tax, line 14 (USD)", `${payment} from the home bill`);
  if (
    owner &&
    state === "US-MI" &&
    bill.status === "available" &&
    bill.value > 0 &&
    j.miHomesteadTaxableValueExcludingFarmland === undefined &&
    quantities.homeValue.status === "available"
  ) {
    const proxy = michiganAssessment(data, quantities.homeValue.value);
    if (proxy)
      local("miHomesteadTaxableValueExcludingFarmland", "Michigan homestead taxable value (USD)", proxy.effective);
  }
  if (state === "US-MN" && j.mnPaidLeaveWithheld === undefined) {
    const leave = result.tax.lines.find(line => line.id === "mn-paid-leave");
    if (leave?.amount) unavailable("Paid leave · maximum employee share", dollars(leave.amount));
  }
  if (state === "US-MI") {
    if (!j.miHomeHeating && incomeTax.status === "complete") {
      const heating = incomeTax.value.stateTaxes[0].refundableCredits.find(c => c.programId === "mi-home-heating");
      if (heating?.assumption) unavailable("Michigan home heating claims", heating.assumption);
    }
    blank("miOtherReceipts", "Other Michigan household resources (USD)", "$0", "Retirement");
    blank("miAdditionalPremiums", "Additional Michigan medical premiums (USD)", "$0", "Retirement");
    adults.forEach((a, i) => {
      if (
        a.annualQualifyingPension &&
        a.miPension !== "taxable" &&
        !a.iaSurvivorPensions?.length &&
        a.miCityQualifiedPension === undefined
      )
        add(
          `miCityQualifiedPension-${i + 1}`,
          `Earner ${i + 1} Michigan city pension classification`,
          "Ordinary employer retirement benefit",
          "Retirement",
        );
    });
  }
  if (state === "US-ME" && !owner && j.annualQualifyingRent.status === "available") {
    const housing = data.housingCredits;
    const rule = housing.status === "available" && housing.programs.find(p => p.program === "me-property-fairness-v2");
    if (rule && quantities.monthlyQualifyingRent.status === "available") {
      const rate = number(rule.params, "unknown-included-utilities-reduction", "percent");
      const gross = Math.round(j.annualQualifyingRent.value);
      const utilities = roundedPercentOf(gross, rate);
      answers.push({
        control: "monthlyQualifyingRent",
        label: "Monthly gross rent (USD)",
        effective: dollars(quantities.monthlyQualifyingRent.value),
        rentUtilities: `${rate}% (${dollars(utilities)} a year)`,
        note: `Maine uses gross rent of ${dollars(quantities.monthlyQualifyingRent.value)} a month. After taking off ${dollars(utilities)} for utilities (assumed ${rate}%), ${dollars(gross - utilities)} qualifies for the year. Change rent under Home.`,
      });
    }
  }
  if (owner && j.mnHomesteadRefundReceived && (!home || !s.homeOverrides?.mnHomesteadRefundReceived)) {
    const history =
      j.visitorPropertyIncome !== undefined
        ? `No regular refund. Estimated prior household income ${dollars(j.visitorPropertyIncome)} is over the qualifying range`
        : `Separate refund with ${dollars(j.mnHomesteadRefundReceived.priorYearHouseholdIncome ?? 0)} prior household income`;
    const retirement = j.mnRetirement;
    unavailable(
      "Minnesota example’s M1PR history",
      history +
        (retirement
          ? `. The income test subtracts ${dollars(retirement.subtraction)} for retirement contributions (limit ${dollars(retirement.cap)})`
          : ""),
    );
  }
  const example = s.seniorResidence || j.seniorLaunchParcel;
  if (!example && !tryReceipts && !["US-ID", "US-RI", "US-AZ", "US-OR", "US-CA"].includes(state)) return answers;
  if (!owner) {
    if (j.mdLaunchRtc && u.mdRtcEligible !== false) {
      blank("mdRtcEligible", "Maryland RTC-1 senior or disability eligibility", "Ordinary lease, use age test");
      blank("mdRtcIncome", "Maryland RTC-1 prior household income (USD)", "Current wages, pensions and benefits");
    }
    if (j.wiLaunchClaims) {
      blank("wiAdditionalHomesteadIncome", "Additional Wisconsin Schedule H receipts (USD)");
      blank("wiRentIncludesHeat", "Wisconsin rent includes heat", "Yes");
    }
  }
  const parcel = j.seniorLaunchParcel ? seniorResidenceExample(state) : undefined;
  const filed = incomeTax.status === "complete" ? incomeTax.value : undefined;
  const credits = data.incomeTax.credits;
  const housing = data.housingCredits;
  const params = (id: string) =>
    (credits.status === "available" ? credits.programs.find(p => p.id === id)?.params : undefined) ??
    (housing.status === "available" ? housing.programs.find(p => p.id === id)?.params : undefined);
  function showReceipts() {
    const mo = state === "US-MO";
    const p = params(mo ? "mo-property-relief-deferred" : "mt-elderly-homeowner-renter-credit");
    if (!p || !federal) return true;
    const usd = (key: string) => number(p, key, "USD/year");
    const limit = covered(() =>
      mo
        ? Math.max(
            usd("single-owner-income-ceiling"),
            usd("single-other-income-ceiling"),
            usd("joint-owner-income-ceiling") + usd("joint-full-year-owner-income-exemption"),
            usd("joint-other-income-ceiling") + usd("joint-other-income-exemption"),
          )
        : usd("gross-household-income-limit-exclusive") - 1,
    );
    if (limit.status !== "complete") return true;
    // Count wages only. Payroll caps each blank request at the earner's maximum.
    const floor = adults.map(() => Infinity);
    for (const treatment of ["section125", "after-tax"] as const) {
      const workers = adults.map(a => ({
        ...a,
        annualHealthPremium: a.annualHealthPremium ?? a.grossAnnualWages,
        healthPremiumTreatment: a.healthPremiumTreatment ?? treatment,
        traditional401kAnnual: a.traditional401kAnnual ?? a.grossAnnualWages,
      }));
      const wages = calculateWageBases({ ...s, filingUnit: { ...u, adults: workers } }, federal);
      if (wages.status !== "complete") return true;
      wages.value.forEach((w, i) => {
        // Missouri can also subtract after-tax premiums on Form 5695.
        const premium = mo && w.healthPremiumTreatment === "after-tax" ? amount(w.healthPremium, "healthPremium") : 0;
        floor[i] = Math.min(floor[i], w.federalIncomeWages - Math.round(premium));
      });
      if (Math.round(decimalSum(...floor)) <= limit.value && (example || tryReceipts?.(limit.value, p, workers, wages)))
        return true;
      if (!mo || !adults.some(a => !a.healthPremiumTreatment && a.annualHealthPremium !== 0)) break;
    }
    return false;
  }
  switch (state) {
    case "US-ID": {
      const p = params("id-food-credit");
      if (!p) break;
      const months = number(p, "eligible-months-assumed", "months");
      [...adults, ...dependents].forEach((person, i) => {
        if (
          person.idFoodMonths !== undefined ||
          (i >= adults.length && !section24Dependent(dependents[i - adults.length]))
        )
          return;
        const who = i < adults.length ? `Earner ${i + 1}` : `Dependent ${i + 1 - adults.length}`;
        add(`idFoodMonths-${i + 1}`, `${who} Idaho food credit months`, `${months} months`, "Household");
      });
      break;
    }
    case "US-HI": {
      if (owner && s.household.monthlyQualifyingRent === undefined)
        add("monthlyQualifyingRent", "Monthly qualifying rent before purchase (USD)", "No prior rent");
      adults.forEach((a, i) => {
        if (a.hiDisability === undefined)
          add(`hiDisability-${i + 1}`, `Earner ${i + 1} Hawaii disability certification`, "No", "Household");
      });
      const p = params("hi-refundable-food-excise");
      if (!p || !filed || !j.westLaunchClaims || adults.some(federallyClaimable)) break;
      // N-311 checks presence after the income band, even if nobody qualifies.
      const food =
        quantities.workers.status === "complete" &&
        hawaiiFoodRate(
          p,
          filed.stateReturn.bases[0].filingStatus,
          roundedFederalAgi({ workers: quantities.workers.value }, filed.federal.adjustedGrossIncome),
        ) > 0;
      if (!food && !applied("hi-low-income-renter-credit")) break;
      adults.forEach((a, i) => {
        if (a.hiPresenceMonths === undefined)
          add(`hiAdultPresenceMonths-${i + 1}`, `Earner ${i + 1} months in Hawaii`, "Full year", "Household");
      });
      dependents.forEach((d, i) => {
        if (!section24Dependent(d)) return;
        if (d.hiPresenceMonths === undefined)
          add(
            `hiPresenceMonths-${i + 1}`,
            `Dependent ${i + 1} months in Hawaii`,
            `${d.monthsInHome} months`,
            "Household",
          );
        if (
          food &&
          d.age === number(p, "birth-year-age", "years") &&
          d.hiGestationPresence === undefined &&
          (d.hiPresenceMonths ?? d.monthsInHome) <= number(p, "presence-months-over", "months")
        )
          add(
            `hiGestationPresence-${i + 1}`,
            `Dependent ${i + 1} Hawaii pregnancy and newborn presence`,
            "Yes",
            "Household",
          );
      });
      break;
    }
    case "US-CA":
      if (owner && s.household.monthlyQualifyingRent === undefined)
        add("monthlyQualifyingRent", "California mobile-home pad rent per month (USD)", "No pad rent");
      if (!adults.some(a => a.caSeniorHead))
        adults.forEach((a, i) => {
          if (californiaSenior(data, a) && a.caSeniorHead === undefined)
            add(`caSeniorHead-${i + 1}`, `Earner ${i + 1} California senior head credit history`, "No", "Household");
        });
      break;
    case "US-AZ": {
      const p = params("az-property-refund");
      if (!u.azTitleXvi && !adults.some(a => p && attainedAge(a) >= number(p, "minimum-age", "years"))) break;
      if (!owner) blank("azForm201", "Arizona Form 201 property tax (USD)");
      if (!s.seniorResidence) break;
      if (adults.length + dependents.length === 1)
        blank("azSharedHome", "Arizona home shared with another resident", "No");
      blank(
        "azPtcHouseholdIncome",
        "Arizona 140PTC household income (USD)",
        "Taxable wages and non-railroad pensions only",
      );
      if (owner) blank("azLotForm201", "Arizona Form 201 lot tax (USD)");
      break;
    }
    case "US-OR": {
      if (adults.some(a => a.annualQualifyingPension && a.orPension === "ordinary")) {
        const county =
          j.countyEffectivePercentOfGross.status === "available" &&
          j.countyEffectivePercentOfGross.origin === "Default";
        const city =
          j.cityEffectivePercentOfGross.status === "available" && j.cityEffectivePercentOfGross.origin === "Default";
        if (county || city)
          unavailable(
            "Oregon PERS exemption",
            `No PERS benefits in ordinary pensions for ${county && city ? "county and city taxes" : county ? "county tax" : "city tax"}`,
          );
      }
      adults.forEach((a, i) => {
        if (a.orSevereDisability === undefined)
          add(`orSevereDisability-${i + 1}`, `Earner ${i + 1} Oregon severe disability`, "No", "Household");
      });
      const p = params("or-retirement-income-credit-v1");
      if (p && filed?.stateReturn.bases.some(base => oregonEligiblePension(adults, base, p)))
        blank(
          "orRetirementHouseholdIncome",
          "Oregon retirement credit household income (USD)",
          "Federal adjusted gross income less taxable benefits",
          "Retirement",
        );
      break;
    }
    case "US-PA":
      if (!owner && j.northeastLaunchClaims && adults.some(outsideWorkingAgeCoverage)) {
        if (j.pa1000?.landlordPaidTaxOrPilt === undefined)
          add("landlordPaidTaxOrPilt", "PA landlord paid property tax or PILT", "Yes");
        if (j.pa1000?.qualifyingRentPaid === undefined)
          add("qualifyingRentPaid", "PA-1000 eligible rent, line 16 (USD)", "Full qualifying rent");
      }
      if ((parcel || !owner) && j.northeastLaunchClaims && j.pa1000?.householdIncomeLine13 === undefined) {
        add(
          "householdIncomeLine13",
          "PA-1000 household income, line 13 (USD)",
          "Wages, pensions and half of net benefits",
        );
        if (owner && j.pa1000?.supplementalCityResident === undefined)
          add("supplementalCityResident", "PA supplemental rebate city", "No");
      }
      break;
    case "US-CT":
      if (j.northeastLaunchClaims) {
        const income = seniorResidenceExample(state)?.priorRefundIncome;
        const p = params("ct-senior-disabled-renter");
        const grant =
          !owner && p && income !== undefined && adults.some(outsideWorkingAgeCoverage) ? ctRelief(p, u, income) : 0;
        blank("ctRenterGrant", "Connecticut renter grant received (USD)", dollars(grant));
      }
      break;
    case "US-MA":
      if (!owner) {
        const p = params("ma-senior-circuit-breaker");
        if (
          !j.northeastLaunchClaims ||
          !p ||
          !adults.some(a => a.age >= number(p, "minimum-age", "years")) ||
          quantities.housingSubsidyStatus === "subsidized" ||
          u.maTaxableRental === false
        )
          break;
        blank("maTaxableRental", "Massachusetts private taxable rental without subsidies", "Yes");
      }
      if (j.northeastLaunchClaims) blank("maAdditionalIncome", "Other Massachusetts Schedule CB income (USD)");
      if (payment && j.northeastLaunchClaims)
        blank("maEligiblePropertyTax", "Massachusetts Schedule CB eligible tax (USD)", payment);
      if (parcel?.maAssessedValue !== undefined)
        blank(
          "maAssessedValue",
          "Massachusetts qualifying assessed value (USD)",
          dollars(j.maExampleAssessment ?? parcel.maAssessedValue),
        );
      if (parcel?.maWaterSewer !== undefined)
        blank("maWaterSewer", "Massachusetts water and sewer charges (USD)", dollars(parcel.maWaterSewer));
      break;
    case "US-ME":
      if (!j.northeastLaunchClaims) break;
      blank("meDisabledVeteran", "Maine permanent and total VA disability rating", "No");
      break;
    case "US-RI": {
      const p = params("ri-elderly-disabled-property");
      if (
        (owner && !j.northeastLaunchClaims) ||
        u.riPropertyClaim === "ineligible" ||
        (!owner &&
          u.riPropertyClaim !== "disabled" &&
          !adults.some(a => p && a.age >= number(p, "minimum-age", "years")))
      )
        break;
      blank("riPropertyClaim", "Rhode Island property relief", "Eligible home, use age test");
      blank("riAdditionalIncome", "Other RI-1040H household income (USD)");
      if (owner && filed && p) {
        const benefits = netBenefits({ filingUnit: u, data }).maximum;
        if (riPropertyIncome(u, filed.federal.adjustedGrossIncome, benefits, p) === undefined) break;
      }
      if (
        adults.length === 1 &&
        !dependents.some(d => d.monthsInHome) &&
        (!dependents.length || u.riPartialMonthMember === false)
      )
        blank("riAdditionalMember", "Other RI-1040H household members", "No");
      if (!owner) {
        blank("riEligibleRent", "RI-1040H eligible annual rent (USD)", "Full qualifying rent");
        break;
      }
      blank("riLandRent", "RI-1040H annual rent for land under your home (USD)");
      blank(
        "riEligibleTax",
        "RI-1040H line 2 including land rent equivalent (USD)",
        "Full bill plus qualifying land rent equivalent",
      );
      break;
    }
    case "US-NY": {
      const p = params("ny-real-property-credit");
      if (
        !j.northeastLaunchClaims ||
        (p && filed && nyPropertyIncome(filed.federal.adjustedGrossIncome, p) === undefined)
      )
        break;
      blank("nyResidenceMonths", "NY months in one residence", "Residence requirement met");
      if (!owner) blank("nyTaxableRental", "NY taxable private rental", "Yes");
      blank(
        "nyRealPropertyValue",
        "NY claim, total real property value (USD)",
        owner ? "Shared home value only" : "$0",
      );
      break;
    }
    case "US-NJ":
      if (!owner) blank("njTaxableRental", "New Jersey rental subject to property tax", "Yes", "Home → Advanced");
      if (!parcel && u.njPropertyPayments === undefined) break;
      if (!owner)
        blank(
          "njPropertyPayments",
          "New Jersey prior property payments (USD)",
          "Example ANCHOR, Senior Freeze and Stay NJ payments",
        );
      break;
    case "US-NH": {
      const dp8 = j.nhHomesteadRelief;
      if (parcel && dp8) {
        const entered = s.nhHomesteadRelief ?? (home ? s.homeOverrides?.nhHomesteadRelief : undefined);
        if (
          entered?.equalizationRatio === undefined &&
          entered?.stateEducationTaxPerThousand === undefined &&
          !s.nhHomesteadRelief?.town
        )
          add("nhDp8Town", "New Hampshire DP-8 town", `Manchester (estimated ratio ${dp8.equalizationRatio})`);
        if (entered?.assessedValueAfterExemptions === undefined && dp8.assessedValueAfterExemptions !== undefined)
          add("nhDp8Assessment", "NH DP-8 net assessed value (USD)", dollars(dp8.assessedValueAfterExemptions));
        if (entered?.qualifyingHomesteadPercent === undefined && dp8.qualifyingHomesteadPercent !== undefined)
          add("nhDp8Share", "NH DP-8 qualifying ownership share (%)", `${dp8.qualifyingHomesteadPercent}%`);
      }
      break;
    }
    case "US-VT":
      if (parcel && j.vtHomestead?.listedHousesiteValue !== undefined && !s.homeOverrides?.vtHomestead)
        unavailable(
          "Vermont example’s housesite history",
          `${dollars(j.vtHomestead.listedHousesiteValue)} listed. Current claim applies to a later bill`,
        );
      adults.forEach((a, i) => {
        if (a.vtVeteran === undefined && u.vtVeteran === undefined)
          add(`vtVeteran-${i + 1}`, `Earner ${i + 1} Vermont veteran with proof of service`, "No");
      });
      break;
    case "US-WI":
      if (!parcel && !j.wiLaunchClaims) break;
      if (!owner) break;
      if (payment && j.wiPropertyTaxPaid === undefined)
        local("wiPropertyTaxPaid", "Wisconsin property tax paid during the year (USD)", payment);
      blank("wiAdditionalHomesteadIncome", "Additional Wisconsin Schedule H receipts (USD)");
      break;
    case "US-MI": {
      const mi = params("mi-homestead-credit");
      if (!owner && u.miPreviousMonthlyRent === undefined)
        blank("miNoMove", "Michigan rental history", "No move", "Retirement");
      if (
        mi &&
        parcel &&
        (!home || s.homeOverrides?.miHomesteadTaxableValueExcludingFarmland === undefined) &&
        j.miHomesteadTaxableValueExcludingFarmland !== undefined
      )
        local(
          "miHomesteadTaxableValueExcludingFarmland",
          "Michigan homestead taxable value (USD)",
          `${dollars(j.miHomesteadTaxableValueExcludingFarmland)} (estimated ceiling ${dollars(number(mi, "owner-taxable-value-maximum", "USD"))})`,
        );
      adults.forEach((a, i) => {
        if (a.miSpecialExemption === undefined && !a.legallyBlind)
          add(`miSpecialExemption-${i + 1}`, `Earner ${i + 1} Michigan disability exemption`, "No", "Retirement");
      });
      break;
    }
    case "US-OH":
      blank(
        "ohPriorLumpSumDistributionCredit",
        "Prior Ohio lump sum distribution credit",
        "No past claim",
        "Retirement",
      );
      adults.forEach((a, i) => {
        if (a.annualQualifyingPension && a.ohRetirementIncome === undefined)
          add(
            `ohRetirementIncome-${i + 1}`,
            `Earner ${i + 1} Ohio retirement credit income (USD)`,
            "Full taxable pension",
            "Retirement",
          );
      });
      break;
    case "US-NE":
      if (owner && j.nePtcQualifiedPaid?.status === "available" && j.nePtcQualifiedPaid.origin === "Default")
        local(
          "nePtcQualifiedPaid",
          "Qualifying community college property tax paid (USD)",
          dollars(j.nePtcQualifiedPaid.value),
        );
      break;
    case "US-IN":
      if (owner && j.inLakeResidentialCreditClaimed === undefined)
        local("inLakeResidentialCreditClaimed", "Indiana tax paid on a Lake County home", "No", !!parcel);
      break;
    case "US-KS": {
      if (!parcel || !payment) break;
      const claim = home ? s.homeOverrides?.ksHomestead : undefined;
      if (claim?.eligibleSocialSecurityAndSsi === undefined && j.ksHomestead?.eligibleSocialSecurityAndSsi)
        unavailable("Kansas disability and SSI adjustments", "Full Social Security benefits");
      if (claim?.refundAdvance === undefined) local("ksRefundAdvance", "Kansas refund advance (USD)", "$0", true);
      if (claim?.eligibleGeneralPropertyTax === undefined)
        local("eligibleGeneralPropertyTax", "Kansas general property tax (USD)", payment, true);
      if (claim?.svrBaseYear === undefined && j.ksHomestead?.svrBaseYear)
        unavailable(
          "Kansas base-year history",
          `Example’s first appraisal ${dollars(j.ksHomestead.svrBaseYear.value)}, tax ${dollars(j.ksHomestead.svrBaseYear.tax)}, paid on time`,
        );
      break;
    }
    case "US-WV":
      if (parcel && j.wvSctcTax !== undefined && (!home || s.homeOverrides?.wvSctcTax === undefined))
        local(
          "wvSctcTax",
          "West Virginia SCTC-A tax (USD)",
          dollars(j.wvSctcTax),
          bill.status === "available" && bill.origin === "Default",
        );
      if (owner) blank("wvHeptcOtherIncome", "West Virginia other household receipts (USD)", "$0", "Retirement");
      break;
    case "US-MD":
      if (owner && u.mdRtcIncome === undefined)
        blank("mdRtcEligible", "Maryland RTC-1 senior or disability eligibility", "No prior rental");
      if (adults.some(a => a.annualQualifyingPension))
        blank("mdPensionDisability", "Maryland pension disability", "No", "Retirement");
      break;
    case "US-NM":
      if (owner) blank("nmLotRent", "New Mexico qualifying annual lot rent (USD)");
      if (j.westLaunchClaims && adults.some(a => outsideWorkingAgeCoverage(a) || a.annualQualifyingPension)) {
        if (u.nmPitRc?.additionalHouseholdIncome === undefined)
          add("nmPitRcIncome", "Other New Mexico PIT-RC household income (USD)", "$0");
        if (u.nmPitRc?.pensionBasis === undefined)
          add("nmPensionBasis", "New Mexico untaxed pension receipts (USD)", "$0");
        if (!owner) blank("nmPitRcRent", "New Mexico PIT-RC annual rent (USD)", "Full qualifying rent");
      }
      if (applied("nm-county-low-income-property-rebate"))
        blank("nmRebateCounty", "New Mexico county of residence", "Statewide average");
      break;
    case "US-MN":
      if (owner && parcel?.billCredit && !j.mnHomesteadRefundReceived)
        unavailable("Minnesota example’s M1PR history", `Separate ${dollars(parcel.billCredit)} refund`);
      if (!owner && j.mnDisabledClaim === false)
        blank("mnRenterDisabled", "Minnesota renter disability qualification", "No", "Home → Advanced");
      break;
    case "US-IA":
      if (!owner && j.iaPriorRentIncome !== undefined && !j.iaRentReceipts)
        unavailable("Iowa rental reimbursement history", `${dollars(j.iaPriorRentIncome)} prior income`);
      break;
    case "US-MO":
      if (showReceipts()) unavailable("Missouri property credit income adjustments", "No additional receipts");
      break;
    case "US-AK":
      unavailable("Alaska municipal senior sales relief", "No sales card or hardship rebate");
      break;
    case "US-CO":
      unavailable(
        "Colorado property, rent, heat and disability claims",
        "Prior income above the rebate limit and no qualifying disability benefits",
      );
      break;
    case "US-MT":
      if (showReceipts()) unavailable("Montana Schedule 2EC refund history", "No prior refundable credits received");
      break;
    case "US-SD":
      unavailable("South Dakota sales and property refunds", "Prior income above both refund limits");
      break;
    case "US-UT":
      if (j.utRenterClaim) {
        const { priorQualifyingRent, priorIncome } = j.utRenterClaim;
        unavailable(
          "Utah prior rental refund",
          priorQualifyingRent
            ? `${dollars(priorQualifyingRent)} prior rent and ${dollars(priorIncome)} prior income`
            : "No prior qualifying rent",
        );
      }
      break;
  }
  return answers;
}
