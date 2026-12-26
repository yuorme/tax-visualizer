import {
  type FilingUnit,
  federallyClaimable,
  outsideWorkingAgeCoverage,
  type UsScenario,
} from "../../contracts/household.ts";
import type { SharedHouseholdQuantities } from "../../contracts/stages.ts";
import type { Jurisdiction } from "../../contracts/values.ts";
import type { JurisdictionData } from "../../data/schema.ts";
import { seniorResidenceExample } from "../../data/senior-residences.ts";
import { number } from "../federal/parameters.ts";
import type { HouseholdJurisdictionResult } from "../household.ts";
import { netBenefits } from "../state/base/regions/ne/retirement.ts";
import { nyPropertyIncome } from "../state/credits/ny.ts";
import { riPropertyIncome } from "../state/credits/regions/ne/ct-ri.ts";
import { roundedFederalAgi } from "../state/credits/regions/w/common.ts";
import { hawaiiFoodRate } from "../state/credits/regions/w/income.ts";
import { oregonEligiblePension } from "../state/credits/regions/w/oregon.ts";
import { section24Dependent } from "../state/credits/shared.ts";

export interface AssumedAnswer {
  control: string;
  label: string;
  effective: string;
  note: string;
}

export function disclosure(control: string, label: string, effective: string, topic: string): AssumedAnswer {
  return { control, label, effective, note: `${effective} assumed. Change “${label}” under ${topic}.` };
}

type Result = Omit<HouseholdJurisdictionResult, "healthCost">;
type Adult = FilingUnit["adults"][number];
const pensionTypes: Partial<Record<Jurisdiction, keyof Adult>> = {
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
const dollars = (value: number) => `$${value.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

// The parcel can settle questions before they become gaps. Name those defaults
// separately, using the same controls as a personal return. Never write them back.
export function seniorAnswers(
  s: UsScenario,
  data: JurisdictionData,
  result: Result,
  quantities: SharedHouseholdQuantities,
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
    if (afterBill) answer.note += " Enter your annual bill first.";
    answers.push(answer);
  }
  const applied = (id: string) =>
    incomeTax.status === "complete" && incomeTax.value.stateTaxes.some(t => t.returnLines[`credit:${id}:applied`] > 0);
  const bill = j.annualOwnerTax;
  const owner = s.tenure === "owner";
  if (!owner && state !== "US-ID" && state !== "US-HI") return answers;
  const payment = bill.status === "available" ? dollars(bill.value) : undefined;
  if (state === "US-PA" && payment && j.pa1000?.qualifyingPropertyTaxPaid === undefined)
    add("qualifyingPropertyTaxPaid", "PA-1000 eligible tax, line 14 (USD)", `${payment} from the home bill`);
  if (!s.seniorResidence) return answers;
  if (j.ordinaryPrivatePension)
    adults.forEach((a, i) => {
      if (!a.annualQualifyingPension) return;
      const who = `Earner ${i + 1}`;
      const key = pensionTypes[state];
      if (key && a[key] === undefined) {
        const label =
          state === "US-IN"
            ? "Indiana pension"
            : state === "US-MI"
              ? "Michigan state pension"
              : `${state.slice(3)} pension type`;
        add(`${key}-${i + 1}`, `${who} ${label}`, "Ordinary private pension", "Retirement");
      }
      if (state === "US-HI" && a.hiExemptPension === undefined)
        add(
          `hiExemptPension-${i + 1}`,
          `${who} Hawaii exempt pension (USD)`,
          "Fully employer-funded and exempt",
          "Retirement",
        );
      if (state === "US-NJ" && a.njTaxablePension === undefined && a.njGrossPension === undefined)
        add(`njTaxablePension-${i + 1}`, `${who} NJ taxable pension (USD)`, "Federal taxable amount", "Retirement");
      const exempt =
        state === "US-KY"
          ? "kyExemptPension"
          : state === "US-LA"
            ? "laExemptPension"
            : state === "US-OK"
              ? "okExemptPension"
              : undefined;
      if (exempt && a[exempt] === undefined)
        add(`${exempt}-${i + 1}`, `${who} ${state.slice(3)} fully exempt pension (USD)`, "$0", "Retirement");
      if (["US-MT", "US-CO", "US-UT"].includes(state) || (state === "US-MO" && !j.moPensions?.[a.id]))
        unavailable(`${who} special pension types`, "Ordinary private pension");
    });
  const parcel = j.seniorLaunchParcel ? seniorResidenceExample(state) : undefined;
  const filed = incomeTax.status === "complete" ? incomeTax.value : undefined;
  const credits = data.incomeTax.credits;
  const housing = data.housingCredits;
  const params = (id: string) =>
    (credits.status === "available" ? credits.programs.find(p => p.id === id)?.params : undefined) ??
    (housing.status === "available" ? housing.programs.find(p => p.id === id)?.params : undefined);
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
      if (s.household.monthlyQualifyingRent === undefined)
        add("monthlyQualifyingRent", "California mobile-home pad rent per month (USD)", "No pad rent");
      if (!adults.some(a => a.caSeniorHead))
        adults.forEach((a, i) => {
          if (outsideWorkingAgeCoverage(a) && a.caSeniorHead === undefined)
            add(`caSeniorHead-${i + 1}`, `Earner ${i + 1} California senior head credit history`, "No", "Household");
        });
      break;
    case "US-AZ":
      if (adults.length + dependents.length === 1)
        blank("azSharedHome", "Arizona home shared with another resident", "No");
      blank(
        "azPtcHouseholdIncome",
        "Arizona 140PTC household income (USD)",
        "Taxable wages and non-railroad pensions only",
      );
      blank("azLotForm201", "Arizona Form 201 lot tax (USD)");
      break;
    case "US-OR": {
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
    case "US-OK": {
      const sales = applied("ok-sales-relief");
      const property = applied("ok-property-refund");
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
      break;
    }
    case "US-PA":
      if (parcel && j.northeastLaunchClaims) {
        add(
          "householdIncomeLine13",
          "PA-1000 household income, line 13 (USD)",
          "Wages, pensions and half of net benefits",
        );
        add("supplementalCityResident", "PA supplemental rebate city", "No");
      }
      break;
    case "US-CT":
      if (j.northeastLaunchClaims) blank("ctRenterGrant", "Connecticut renter grant received (USD)");
      break;
    case "US-MA":
      if (j.northeastLaunchClaims) blank("maAdditionalIncome", "Other Massachusetts Schedule CB income (USD)");
      if (payment && j.northeastLaunchClaims)
        blank("maEligiblePropertyTax", "Massachusetts Schedule CB eligible tax (USD)", payment);
      if (parcel?.maAssessedValue !== undefined)
        blank("maAssessedValue", "Massachusetts qualifying assessed value (USD)", dollars(parcel.maAssessedValue));
      if (parcel?.maWaterSewer !== undefined)
        blank("maWaterSewer", "Massachusetts water and sewer charges (USD)", dollars(parcel.maWaterSewer));
      break;
    case "US-ME":
      if (!j.northeastLaunchClaims) break;
      blank("meDisabledVeteran", "Maine permanent and total VA disability rating", "No");
      blank("meDeferredTax", "Maine property tax paid by the state (USD)");
      if (payment && u.meEligiblePropertyTax === undefined)
        unavailable("Maine partial qualifying payments", `${payment} eligible`);
      break;
    case "US-RI": {
      if (!j.northeastLaunchClaims || u.riPropertyClaim === "ineligible") break;
      blank("riPropertyClaim", "Rhode Island property relief", "Eligible home, use age test");
      blank("riAdditionalIncome", "Other RI-1040H household income (USD)");
      const p = params("ri-elderly-disabled-property");
      if (filed && p) {
        const benefits = netBenefits({ filingUnit: u, data }).maximum;
        if (riPropertyIncome(u, filed.federal.adjustedGrossIncome, benefits, p) === undefined) break;
      }
      if (
        adults.length === 1 &&
        !dependents.some(d => d.monthsInHome) &&
        (!dependents.length || u.riPartialMonthMember === false)
      )
        blank("riAdditionalMember", "Other RI-1040H household members", "No");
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
      blank("nyRealPropertyValue", "NY claim, total real property value (USD)", "Shared home value only");
      break;
    }
    case "US-NJ":
      if (!parcel && u.njPropertyPayments === undefined) break;
      blank(
        "njPropertyPayments",
        "New Jersey prior property payments (USD)",
        "Example ANCHOR, Senior Freeze and Stay NJ payments",
      );
      if (u.njPropertyPayments !== 0 && u.njTaxableRecovery === undefined)
        add(
          "njTaxableRecovery",
          "Federally taxable NJ property recovery (USD)",
          "$0",
          "Home after entering prior payments",
        );
      if (parcel?.njClaims)
        blank("njWorksheetH", "New Jersey Worksheet H line 1 (USD)", dollars(parcel.njClaims.baseTax));
      break;
    case "US-NH": {
      const dp8 = j.nhHomesteadRelief;
      if (parcel && dp8) {
        add("nhDp8Town", "New Hampshire DP-8 town", "Manchester");
        if (dp8.assessedValueAfterExemptions !== undefined)
          add("nhDp8Assessment", "NH DP-8 net assessed value (USD)", dollars(dp8.assessedValueAfterExemptions));
        if (dp8.qualifyingHomesteadPercent !== undefined)
          add("nhDp8Share", "NH DP-8 qualifying ownership share (%)", `${dp8.qualifyingHomesteadPercent}%`);
      }
      break;
    }
    case "US-VT":
      adults.forEach((a, i) => {
        if (a.vtVeteran === undefined && u.vtVeteran === undefined)
          add(`vtVeteran-${i + 1}`, `Earner ${i + 1} Vermont veteran with proof of service`, "No");
      });
      break;
    case "US-WI":
      if (!parcel && !j.wiLaunchClaims) break;
      if (payment && j.wiPropertyTaxPaid === undefined)
        local("wiPropertyTaxPaid", "Wisconsin property tax paid during the year (USD)", payment);
      blank("wiAdditionalHomesteadIncome", "Additional Wisconsin Schedule H receipts (USD)");
      break;
    case "US-MI":
      if (parcel && j.miHomesteadTaxableValueExcludingFarmland !== undefined)
        local(
          "miHomesteadTaxableValueExcludingFarmland",
          "Michigan homestead taxable value (USD)",
          dollars(j.miHomesteadTaxableValueExcludingFarmland),
        );
      blank("miOtherReceipts", "Other Michigan household resources (USD)", "$0", "Retirement");
      blank("miAdditionalPremiums", "Additional Michigan medical premiums (USD)", "$0", "Retirement");
      adults.forEach((a, i) => {
        if (a.miSpecialExemption === undefined && !a.legallyBlind)
          add(`miSpecialExemption-${i + 1}`, `Earner ${i + 1} Michigan disability exemption`, "No", "Retirement");
      });
      if (!j.miHomeHeating) unavailable("Michigan home heating claims", "No heating credit");
      break;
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
      if (j.nePtcQualifiedPaid?.status === "available" && j.nePtcQualifiedPaid.origin === "Default")
        local(
          "nePtcQualifiedPaid",
          "Qualifying community college property tax paid (USD)",
          dollars(j.nePtcQualifiedPaid.value),
        );
      break;
    case "US-IN":
      if (j.inLakeResidentialCreditClaimed === undefined)
        local("inLakeResidentialCreditClaimed", "Indiana tax paid on a Lake County home", "No", !!parcel);
      break;
    case "US-KS":
      if (!parcel || !payment) break;
      local("ksRefundAdvance", "Kansas refund advance (USD)", "$0", true);
      local("eligibleGeneralPropertyTax", "Kansas general property tax (USD)", payment, true);
      unavailable("Kansas base-year history", "Example base year and timely payment");
      break;
    case "US-WV":
      if (parcel && j.wvSctcTax !== undefined)
        local("wvSctcTax", "West Virginia SCTC-A tax (USD)", dollars(j.wvSctcTax), true);
      blank("wvHeptcOtherIncome", "West Virginia other household receipts (USD)", "$0", "Retirement");
      break;
    case "US-MD":
      if (u.mdRtcIncome === undefined)
        blank("mdRtcEligible", "Maryland RTC-1 senior or disability eligibility", "No prior rental");
      if (adults.some(a => a.annualQualifyingPension))
        blank("mdPensionDisability", "Maryland pension disability", "No", "Retirement");
      break;
    case "US-NM":
      blank("nmLotRent", "New Mexico qualifying annual lot rent (USD)");
      if (applied("nm-county-low-income-property-rebate"))
        blank("nmRebateCounty", "New Mexico county of residence", "Statewide average");
      break;
    case "US-IL":
      if (payment && u.ilEligiblePropertyTax === undefined)
        unavailable("Illinois partial Schedule ICR payments", `${payment} eligible`);
      break;
    case "US-MO":
      unavailable("Missouri property credit income adjustments", "No additional receipts");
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
      unavailable("Montana Schedule 2EC refund history", "No prior refundable credits received");
      break;
    case "US-SD":
      unavailable("South Dakota sales and property refunds", "Prior income above both refund limits");
      break;
    case "US-UT":
      unavailable("Utah prior rental refund", "No prior qualifying rent");
      break;
  }
  return answers;
}
