import { attainedAge, type UsScenario } from "../../contracts/household.ts";
import type { SharedHouseholdQuantities } from "../../contracts/stages.ts";
import type { JurisdictionData } from "../../data/schema.ts";
import { covered, number, rows } from "../federal/parameters.ts";
import { taxableBenefitTotal } from "../federal/seniors.ts";
import type { HouseholdJurisdictionResult } from "../household.ts";
import { netBenefits } from "../state/base/regions/ne/retirement.ts";
import { roundedPercentOf, statusSuffix } from "../state/credits/regions/ne/common.ts";
import { riPropertyIncome } from "../state/credits/regions/ne/ct-ri.ts";
import { arrayNumber, datumArray, pitRcIncome, taxableWages } from "../state/credits/regions/w/common.ts";
import { byStatus, claimedDependents } from "../state/credits/shared.ts";
import { roundProduct } from "../state/federal-deduction/rounding.ts";
import { decimalProduct, decimalSum } from "../wage-arithmetic.ts";

type Result = Omit<HouseholdJurisdictionResult, "healthCost">;

// Blanks can enter the list through a gap, a typical parcel or a named default.
// Use the winning return for all three. Never skip supplying a calculation input.
export function mootAnswers(s: UsScenario, data: JurisdictionData, result: Result, q: SharedHouseholdQuantities) {
  const { incomeTax, inputs: j, jurisdiction } = result;
  if (result.tax.status !== "complete" || incomeTax.status !== "complete" || q.workers.status !== "complete") return;
  const { stateReturn, federal, stateTaxes } = incomeTax.value;
  const base = stateReturn.bases[0];
  const workers = q.workers.value;
  const u = s.filingUnit;
  const { adults, dependents } = u;
  const owner = s.tenure === "owner";
  const agi = federal.adjustedGrossIncome;
  const params = (id: string) => {
    for (const set of [data.housingCredits, data.incomeTax.credits, data.incomeTax.base]) {
      if (set.status !== "available") continue;
      const rule = set.programs.find(p => p.id === id && p.filingStatuses.includes(u.filingStatus));
      if (rule) return rule.params;
    }
  };
  // Only use zero for a refundable award that cannot increase with the answer.
  const zero = (id: string) =>
    stateTaxes.length > 0 && stateTaxes.every(t => t.returnLines[`credit:${id}:applied`] === 0);
  const hidden = new Set<string>();
  const hide = (...keys: string[]) => {
    for (const key of keys) hidden.add(key);
  };
  const people = (key: string) =>
    adults.forEach((_, i) => {
      hide(`${key}-${i + 1}`);
    });
  // Unavailable parameters leave the disclosure in place.
  const check = covered(() => {
    switch (jurisdiction) {
      case "US-AZ": {
        const p = params("az-property-refund");
        if (!p) break;
        // Form 201 and the roster cannot lower taxable wages. Don't rely on
        // pension classification or assume the lower single-resident limit.
        const income = u.azPtcHouseholdIncome ?? Math.round(taxableWages({ workers }));
        const last = datumArray(p, "awards").length - 1;
        const limit = (kind: string) =>
          number(p, `${kind}-first-through`, "USD/year") + last * number(p, `${kind}-step`, "USD/year");
        if (income > Math.max(limit("alone"), limit("shared"))) hide("azLotForm201", "azForm201", "azSharedHome");
        break;
      }
      case "US-CA": {
        const rent = params("ca-renter-credit");
        const head = params("ca-senior-head-household-credit-v1");
        const income = Math.round(base.adjustedGrossIncome);
        if (head && income > number(head, "agi-maximum", "USD/year")) people("caSeniorHead");
        if (rent && income > byStatus(rent, "maximum-agi", base.filingStatus))
          hide("monthlyQualifyingRent", "caRenterEligible");
        break;
      }
      case "US-HI": {
        const p = params("hi-low-income-renter-credit");
        if (owner && p && Math.round(base.adjustedGrossIncome) >= number(p, "agi-limit-exclusive", "USD/year"))
          hide("monthlyQualifyingRent");
        break;
      }
      case "US-IN": {
        const p = params("in-lake-county");
        // The Lake worksheet adds housing back to this line.
        if (p && base.taxableIncome >= number(p, "income-ceiling", "USD/year")) hide("inLakeResidentialCreditClaimed");
        break;
      }
      case "US-MA": {
        const p = params("ma-senior-circuit-breaker");
        if (!p) break;
        const { exemptPension, ageBlind, dependentExemption } = base.returnLines;
        const benefits = netBenefits({ filingUnit: u, data });
        const income =
          Math.round(base.adjustedGrossIncome) +
          Math.round(j.northeastClaimBound === "maximum" ? benefits.minimum : benefits.maximum) +
          exemptPension +
          Math.round(u.maAdditionalIncome ?? 0) -
          ageBlind -
          dependentExemption;
        if (
          !adults.some(a => a.age >= number(p, "minimum-age", "years")) ||
          income > number(p, `income-${statusSuffix({ base })}`, "USD/year")
        )
          hide("maAdditionalIncome", "maEligiblePropertyTax", "maWaterSewer", "maAssessedValue", "maTaxableRental");
        else if (zero("ma-senior-circuit-breaker"))
          hide("maAdditionalIncome", "maTaxableRental", "maEligiblePropertyTax");
        break;
      }
      case "US-MD": {
        const p = params("md-resident-base");
        if (
          p &&
          adults.every(
            a =>
              !a.annualQualifyingPension ||
              a.age >= number(p, "filing-threshold-age", "years") ||
              a.mdPension === "railroad" ||
              a.mdPension === "ineligible",
          )
        )
          hide("mdPensionDisability");
        break;
      }
      case "US-ME": {
        const p = params("me-property-fairness");
        if (!p) break;
        // Ignore restored benefits to bound PTFC income from below.
        const share = roundedPercentOf(Math.round(agi - taxableBenefitTotal(u)), number(p, "income-share", "percent"));
        const bases = Object.keys(p).filter(key => key.startsWith("benefit-base-"));
        if (bases.length && bases.every(key => share >= number(p, key, "USD/year")))
          hide("monthlyQualifyingRent", "meDisabledVeteran");
        break;
      }
      case "US-MI": {
        const p = params("mi-homestead-credit");
        if (!p) break;
        const premiums = workers.reduce(
          (sum, w) =>
            sum +
            (w.healthPremiumTreatment === "after-tax"
              ? w.healthPremium.status === "available"
                ? w.healthPremium.value
                : Infinity
              : 0),
          0,
        );
        const floor =
          Math.round(agi) +
          Math.round(decimalSum(u.miOtherReceipts ?? 0, -(u.miAdditionalPremiums ?? 0))) -
          Math.round(premiums);
        const steps = Math.ceil(
          (floor - number(p, "phaseout-start", "USD/year")) / number(p, "phaseout-step", "USD/year"),
        );
        if (decimalProduct(steps, number(p, "phaseout-fraction-per-step", "fraction")) >= 1)
          hide("miHomesteadTaxableValueExcludingFarmland", "miNoMove");
        if (!j.miHomeHeating && !j.miFarmland && zero("mi-homestead-credit")) hide("miOtherReceipts");
        break;
      }
      case "US-MN": {
        const p = params("mn-base"),
          rent = params("mn-renter-credit");
        if (!p || !rent) break;
        // Disability pay also qualifies for the one-per-return M1RENT subtraction.
        // Allow the full subtraction before ruling out even the highest rent.
        const count = claimedDependents({ filingUnit: u }).length;
        const index = Math.min(count, datumArray(rent, "dependent-subtractions").length - 1);
        const deduction =
          arrayNumber(rent, "dependent-subtractions", index, "USD/year") +
          (count - index) * number(rent, "additional-dependent-subtraction", "USD/year");
        const fixedRent =
          owner ||
          adults.some(
            a => attainedAge(a) >= number(rent, "senior-age", "years") || a.legallyBlind || a.mnDisabilityIncome,
          ) ||
          Math.round(agi) - deduction - number(rent, "senior-subtraction", "USD/year") >=
            number(rent, "exclusive-income-limit", "USD/year");
        if (!fixedRent) break;
        hide("mnRenterDisabled");
        // On M1R even the largest possible cap can be exhausted by line 10 alone.
        const one = byStatus(p, "elderly-start", u.filingStatus);
        const start = adults.length > 1 ? Math.max(one, number(p, "both-start", "USD/year")) : one;
        const exhausted =
          !adults.some(a => a.railroadEquivalentBenefits) &&
          roundProduct(Math.max(0, Math.round(agi) - start), number(p, "elderly-rate", "fraction")) >=
            byStatus(p, "elderly-cap", u.filingStatus);
        adults.forEach((a, i) => {
          if (exhausted || attainedAge(a) >= number(p, "senior-age", "years")) hide(`mnDisabilityIncome-${i + 1}`);
        });
        break;
      }
      case "US-MO":
        if (zero("mo-property-relief-deferred")) hide("moPtcHouseholdIncome");
        break;
      case "US-MT":
        if (zero("mt-elderly-homeowner-renter-credit")) hide("mtRefundsReceived");
        break;
      case "US-NH": {
        const p = params("nh-low-moderate-property-relief");
        if (!p) break;
        const age = number(p, "adult-age-from", "years");
        const count =
          adults.filter(a => a.age >= age).length + dependents.filter(d => d.monthsInHome && d.age >= age).length;
        const single = u.filingStatus === "single" && count < number(p, "household-minimum-adults", "count");
        if (agi > number(p, single ? "single-income-cap" : "joint-head-income-cap", "USD/year"))
          hide("nhDp8Town", "nhDp8Share", "nhDp8Assessment");
        break;
      }
      case "US-NJ": {
        const p = params("nj-gross-income-wage-base");
        if (p && base.adjustedGrossIncome > number(p, "pension-upper", "USD/year")) people("njPensionDisability");
        break;
      }
      case "US-NM": {
        const p = params("nm-senior-property-rebate");
        if (!p) break;
        const income = pitRcIncome({
          workers,
          filingUnit: u,
          jurisdictionInputs: j,
          federal: { pass: "final", lines: federal },
        });
        const limit = datumArray(p, "maximum-liability").length * number(p, "income-step", "USD/year");
        if (income > limit || !adults.some(a => a.age >= number(p, "minimum-age", "years")))
          hide("nmLotRent", "nmPitRcRent");
        const low = params("nm-low-income-comprehensive-rebate"),
          county = params("nm-county-low-income-property-rebate"),
          care = params("nm-child-day-care");
        if (
          low &&
          county &&
          care &&
          income > limit &&
          income > number(low, "modified-gross-income-limit", "USD/year") &&
          income > number(care, "modified-gross-income-maximum", "USD/year") &&
          rows(county["income-bands"], "income-bands").every(b => income > number(b, "through", "USD/year"))
        )
          hide("nmPensionBasis", "nmPitRcIncome");
        break;
      }
      case "US-OH": {
        if (adults.some(a => a.ohLumpSum || a.iaSurvivorPensions?.length)) break;
        const senior = params("oh-senior"),
          retirement = params("oh-retirement");
        const income = base.adjustedGrossIncome - base.exemptions;
        if (
          senior &&
          (income >= number(senior, "income-less-exemptions-through-exclusive", "USD/year") ||
            adults.every(a => a.age < number(senior, "minimum-age", "years")))
        )
          hide("ohPriorLumpSumDistributionCredit");
        if (retirement && income >= number(retirement, "income-less-exemptions-through-exclusive", "USD/year"))
          people("ohRetirementIncome");
        break;
      }
      case "US-OR": {
        const p = params("or-severe-disability-credit-v1");
        if (p && (!owner || j.propertyReliefAlreadyIncluded) && Math.round(agi) > number(p, "agi-maximum", "USD/year"))
          people("orSevereDisability");
        break;
      }
      case "US-PA": {
        const p = params("pa-property-tax-rent-rebate");
        if (!p) break;
        const income =
          j.pa1000?.householdIncomeLine13 ??
          decimalSum(
            ...adults.flatMap(a => [a.grossAnnualWages, a.annualQualifyingPension ?? 0]),
            roundProduct(
              Math.max(0, netBenefits({ filingUnit: u, data }).minimum),
              100 - number(p, "social-security-excluded-percent", "percent"),
            ) / 100,
          );
        if (income > number(p, "supplement-income-cap", "USD/year")) hide("supplementalCityResident");
        if (
          rows(p["income-bands-through"], "income-bands-through").every(
            b => income > number(b, "income-through", "USD/year"),
          )
        )
          hide("qualifyingRentPaid", "qualifyingPropertyTaxPaid", "landlordPaidTaxOrPilt");
        break;
      }
      case "US-RI": {
        const p = params("ri-elderly-disabled-property");
        if (p && riPropertyIncome(u, agi, 0, p) === undefined)
          hide(
            "riPropertyClaim",
            "riAdditionalIncome",
            "riEligibleRent",
            "riAdditionalMember",
            "riLandRent",
            "riEligibleTax",
          );
        break;
      }
      case "US-WI":
        if (zero("wi-homestead")) hide("wiAdditionalHomesteadIncome");
        break;
      case "US-WV":
        if (zero("wv-homestead-excess-property-tax-credit")) hide("wvHeptcOtherIncome");
        break;
    }
    return hidden;
  });
  return check.status === "complete" ? check.value : undefined;
}
