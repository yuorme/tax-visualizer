import materiality from "../../../../../../../data/us/materiality.json" with { type: "json" };
import { ordinaryOwnerBill } from "../../../../../data/senior-residences.ts";
import type { Fields } from "../../../../federal/parameters.ts";
import { decimalProduct, decimalSum } from "../../../../wage-arithmetic.ts";
import { netBenefits } from "../../../base/regions/ne/retirement.ts";
import { roundPercent, roundProduct } from "../../../federal-deduction/rounding.ts";
import { filedCareBasisRange, reportedCareCredit } from "../../form-2441-match.ts";
import { amount, CoverageError, federalLines, number, positive, rows } from "../../shared.ts";
import type { CreditComponentDefinition, CreditEnvironment, CreditInput, CreditRegistry } from "../../types.ts";
import { roundedPercentOf } from "./common.ts";

function qualifyingPayment(input: CreditInput): number {
  const { pa1000, annualOwnerTax, annualQualifyingRent } = input.jurisdictionInputs;
  const field = input.quantities.tenure === "owner" ? "qualifyingPropertyTaxPaid" : "qualifyingRentPaid";
  const paid = pa1000?.[field];
  if (paid !== undefined) return paid;
  if (
    input.quantities.tenure === "owner" &&
    annualOwnerTax.status === "available" &&
    annualOwnerTax.origin === "User-entered"
  )
    return annualOwnerTax.value;
  if (input.quantities.tenure === "renter" && input.quantities.rentBasis === "actual-qualifying-rent")
    return amount(annualQualifyingRent, "annualQualifyingRent");
  throw new CoverageError(`pa1000.${field}`, "Enter eligible property taxes or rent actually paid");
}

// PA-1000 awards decrease with income and increase with the eligible payment.
// Evaluate both endpoints together, including the payment cap on the supplement.
function seniorRebate({ input, federalData }: CreditEnvironment, params: Fields) {
  const {
    jurisdictionInputs: j,
    filingUnit: { adults },
    quantities: q,
  } = input;
  const c = j.pa1000;
  const renter = q.tenure === "renter";
  // Working launch profiles assume no disability or widow claim even without a senior parcel.
  const example = j.northeastLaunchClaims && !c;
  const launch = example && (renter || j.seniorLaunchParcel);
  const senior = number(params, "ordinary-minimum-age", "years");
  const widowAge = number(params, "widow-widower-minimum-age", "years");
  const disabilityAge = number(params, "disabled-minimum-age", "years");
  const yearDays = number(params, "days-in-claim-year", "days");
  if (
    c?.widowedDays !== undefined &&
    (!Number.isInteger(c.widowedDays) || c.widowedDays < 0 || c.widowedDays > yearDays)
  )
    throw new CoverageError(
      "pa1000.widowedDays",
      `PA-1000 Schedule B days widowed must be an integer from 0 to ${yearDays}`,
    );
  // §1303 extends only the senior test to the co-resident spouse. If no
  // claimant age was saved, a unique spouse match identifies the other adult.
  let ages = c?.claimantAge === undefined ? adults.map(a => a.age) : [c.claimantAge];
  if (ages.length === 2 && ages[0] !== ages[1] && c?.coResidentSpouseAge !== undefined)
    ages = ages.filter(age => age !== c.coResidentSpouseAge);
  const seniorEligible =
    adults.some(a => a.age >= senior) || (c?.claimantAge ?? 0) >= senior || (c?.coResidentSpouseAge ?? 0) >= senior;
  // A survivor can file jointly with the deceased spouse. These facts allow
  // remarriage but cannot distinguish it from widowhood at year end.
  const remarriagePossible =
    adults.length === 2 ||
    input.filingUnit.filingStatus === "married-filing-jointly" ||
    input.base.filingStatus === "married-filing-separately" ||
    c?.coResidentSpouseAge !== undefined;
  const qualifies = (age: number) =>
    (c?.widowedDuringYear && age >= widowAge) || (c?.permanentlyDisabledUnableToWork && age >= disabilityAge);
  const eligible = seniorEligible || ages.every(qualifies);
  // Preserve the existing treatment of a blank widow answer on joint returns.
  const unknownWidow =
    !example && adults.length === 1 && c?.widowedDuringYear === undefined && ages.some(age => age >= widowAge);
  const unknownDisability =
    !example && c?.permanentlyDisabledUnableToWork === undefined && ages.some(age => age >= disabilityAge);
  if (
    (!eligible && !ages.some(qualifies) && !unknownWidow && !unknownDisability) ||
    (renter && c?.landlordPaidTaxOrPilt === false)
  )
    return { amount: 0 };
  const bill = renter ? j.annualQualifyingRent : j.annualOwnerTax;
  const paid = renter ? c?.qualifyingRentPaid : c?.qualifyingPropertyTaxPaid;
  // A partial PA-1000 replaces the example's claim facts, but the resolved
  // home bill is still the payment unless line 14 supplies its own amount.
  const resolved = renter
    ? q.rentBasis === "actual-qualifying-rent"
    : j.seniorLaunchParcel || ordinaryOwnerBill in j || (bill.status === "available" && bill.origin === "User-entered");
  const fullBill = (resolved || launch) && bill.status === "available" ? bill.value : undefined;
  const fullPayment = paid ?? fullBill;
  const wages = decimalSum(...adults.map(a => a.grossAnnualWages));
  const benefits = netBenefits(input, federalData);
  const included = 100 - number(params, "social-security-excluded-percent", "percent");
  const line13 = (net: number) =>
    decimalSum(
      wages,
      ...adults.map(a => a.annualQualifyingPension ?? 0),
      roundProduct(Math.max(0, net), included) / 100,
    );
  const low = c?.householdIncomeLine13 ?? line13(benefits.minimum);
  const high =
    c?.householdIncomeLine13 ??
    (launch || j.visitorDefaults?.has("pa1000.householdIncomeLine13") ? line13(benefits.maximum) : Infinity);
  const bands = rows(params["income-bands-through"], "income-bands-through");
  const rentPercent = number(params, "rent-as-property-tax-percent", "percent");
  const burdenPercent = number(params, "supplement-tax-burden-percent", "percent");
  const supplementCap = number(params, "supplement-income-cap", "USD/year");
  const supplementPercent = number(params, "supplement-base-credit-percent", "percent");
  const landlord = launch || c?.landlordPaidTaxOrPilt;
  const city = launch ? false : c?.supplementalCityResident;
  function awardFor(income: number, payment: number | undefined, best: boolean) {
    if (!best && (payment === undefined || (renter && !landlord))) return 0;
    const band = bands.find(b => income <= number(b, "income-through", "USD/year"));
    if (!band) return 0;
    const maximum = number(band, "rebate", "USD/year");
    if (renter) return payment === undefined ? maximum : Math.min(maximum, roundProduct(payment, rentPercent) / 100);
    const base = Math.min(payment ?? Infinity, maximum);
    const burden = payment === undefined || decimalProduct(payment, 100) > decimalProduct(income, burdenPercent);
    if (income > supplementCap || (!burden && !(city ?? best))) return base;
    const extra = roundProduct(base, supplementPercent) / 100;
    return Math.min(payment ?? Infinity, decimalSum(base, extra));
  }

  // Schedule B (§ 1304(c)(1)(ii)): a widow or widower age 50–64 who remarried during the claim
  // year prorates unadjusted property tax or rent by round(days / daysInYear, 2). Claimants
  // eligible by age 65+ or permanent disability, unmarried claimants, and entered adjusted
  // payments (lines 14/16) keep the full entered or unprorated amount.
  const proratedPercent = c?.widowedDays === undefined ? undefined : roundPercent(c.widowedDays, yearDays);
  const proratedPayment =
    proratedPercent === undefined
      ? undefined
      : proratedPercent === 0
        ? 0
        : fullBill === undefined
          ? undefined
          : roundProduct(fullBill, proratedPercent) / 100;
  const widowOptions =
    c?.widowedDuringYear !== undefined ? [c.widowedDuringYear] : unknownWidow ? [false, true] : [false];
  const disabilityOptions =
    c?.permanentlyDisabledUnableToWork !== undefined
      ? [c.permanentlyDisabledUnableToWork]
      : unknownDisability
        ? [false, true]
        : [false];

  function boundsFor(age: number, widow: boolean, disabled: boolean) {
    if (seniorEligible || (disabled && age >= disabilityAge)) {
      return {
        min: awardFor(high, fullPayment, false),
        max: awardFor(low, fullPayment, true),
        unknownProration: false,
        missingPayment: fullPayment === undefined,
      };
    }
    if (widow && age >= widowAge) {
      if (paid !== undefined || !remarriagePossible) {
        return {
          min: awardFor(high, fullPayment, false),
          max: awardFor(low, fullPayment, true),
          unknownProration: false,
          missingPayment: fullPayment === undefined,
        };
      }
      if (proratedPercent !== undefined) {
        return {
          min: awardFor(high, proratedPayment, false),
          max: awardFor(low, proratedPayment, true),
          unknownProration: false,
          missingPayment: proratedPayment === undefined,
        };
      }
      // Schedule B line 3 spans 0.00 (1 day -> 0%) through 1.00 (full year).
      return {
        min: 0,
        max: awardFor(low, fullBill, true),
        unknownProration: true,
        missingPayment: fullBill === undefined,
      };
    }
    return { min: 0, max: 0, unknownProration: false, missingPayment: false };
  }

  const perAge = ages.map(age => {
    let min = Infinity;
    let max = -Infinity;
    let unknownProration = false;
    let missingPayment = false;
    let disabledFalseMin = Infinity;
    let disabledFalseMax = -Infinity;
    let disabledTrueMin = Infinity;
    let disabledTrueMax = -Infinity;
    for (const widow of widowOptions) {
      for (const disabled of disabilityOptions) {
        const b = boundsFor(age, widow, disabled);
        if (b.min < min) min = b.min;
        if (b.max > max) max = b.max;
        if (b.unknownProration) unknownProration = true;
        if (b.missingPayment) missingPayment = true;
        if (disabled) {
          if (b.min < disabledTrueMin) disabledTrueMin = b.min;
          if (b.max > disabledTrueMax) disabledTrueMax = b.max;
        } else {
          if (b.min < disabledFalseMin) disabledFalseMin = b.min;
          if (b.max > disabledFalseMax) disabledFalseMax = b.max;
        }
      }
    }
    const disabilityMoves =
      disabilityOptions.length === 2 && (disabledFalseMin !== disabledTrueMin || disabledFalseMax !== disabledTrueMax);
    return { min, max, unknownProration, missingPayment, disabilityMoves };
  });

  const minimum = Math.min(...perAge.map(p => p.min));
  const maximum = Math.max(...perAge.map(p => p.max));
  if (minimum === maximum) return { amount: minimum };
  if (decimalSum(maximum, -minimum) > materiality.annualTaxUsd) {
    const ambiguousClaimant =
      !eligible &&
      ages.some(qualifies) &&
      perAge.length === 2 &&
      (perAge[0].min !== perAge[1].min || perAge[0].max !== perAge[1].max);
    if (ambiguousClaimant)
      throw new CoverageError(
        "pa1000.claimantAge",
        "The PA-1000 rebate depends on which spouse was widowed or had a qualifying disability (#794)",
      );
    if (!eligible) {
      const field =
        unknownWidow && (!unknownDisability || !adults.some(a => a.legallyBlind))
          ? "widowedDuringYear"
          : "permanentlyDisabledUnableToWork";
      throw new CoverageError(
        `pa1000.${field}`,
        `${
          field === "widowedDuringYear"
            ? "Confirm widow or widower eligibility"
            : "Confirm permanent disability or qualifying SSI"
        } for PA-1000 (#794)`,
      );
    }
    if (low !== high) {
      const field = launch ? "nontaxable" : "householdIncomeLine13";
      throw new CoverageError(
        field === "nontaxable" ? field : `pa1000.${field}`,
        `${
          field === "nontaxable"
            ? "Enter net Social Security and railroad benefits"
            : "Enter household income on line 13, including the co-resident spouse"
        } for PA-1000 (#794)`,
      );
    }
    if (perAge.some(p => p.unknownProration)) {
      const field = renter ? "qualifyingRentPaid" : "qualifyingPropertyTaxPaid";
      const box = renter ? "eligible rent, line 16" : "eligible tax, line 14";
      const payment = renter ? "rent" : "property tax";
      throw new CoverageError(
        `pa1000.${field}`,
        `In “PA-1000 ${box} (USD)”, enter the full year's ${payment} if you were still widowed at year end. If you remarried this year (Schedule B), divide the days you were widowed this year by ${yearDays} and round to two decimal places. Multiply the year's eligible ${payment} by that fraction and enter the result rounded to the nearest cent (half a cent rounds up).`,
      );
    }
    if (perAge.some(p => p.missingPayment)) {
      const field = renter ? "qualifyingRentPaid" : "qualifyingPropertyTaxPaid";
      const line = renter ? "eligible rent paid on line 16" : "eligible tax paid on line 14";
      throw new CoverageError(`pa1000.${field}`, `Enter ${line} for PA-1000 (#794)`);
    }
    if (perAge.some(p => p.disabilityMoves)) {
      throw new CoverageError(
        "pa1000.permanentlyDisabledUnableToWork",
        "Confirm permanent disability or qualifying SSI for PA-1000 (#794)",
      );
    }
    const field = renter ? "landlordPaidTaxOrPilt" : "supplementalCityResident";
    const msg = renter
      ? "Confirm landlord property tax or payment in lieu"
      : "Confirm residence in Philadelphia, Pittsburgh or Scranton";
    throw new CoverageError(`pa1000.${field}`, `${msg} for PA-1000 (#794)`);
  }
  return {
    amount: j.northeastClaimBound === "maximum" ? maximum : minimum,
    assumption: "PA-1000 uses the lower rebate supported by the available income, eligibility and payment facts.",
  };
}

const rebate: CreditComponentDefinition = {
  order: 130,
  scope: "filing-unit",
  calculate: (environment, { params }) => {
    if (params["senior-household-program"]) return seniorRebate(environment, params);
    const { input } = environment;
    const claim = input.jurisdictionInputs.pa1000;
    const [applicant, spouse] = input.filingUnit.adults;
    const age = claim?.claimantAge ?? applicant.age;
    const spouseAge = claim?.coResidentSpouseAge ?? spouse?.age;
    const senior = number(params, "ordinary-minimum-age", "years");
    const eligible =
      age >= senior ||
      (spouseAge !== undefined && spouseAge >= senior) ||
      (claim?.widowedDuringYear && age >= number(params, "widow-widower-minimum-age", "years")) ||
      (claim?.permanentlyDisabledUnableToWork && age >= number(params, "disabled-minimum-age", "years"));
    const renter = input.quantities.tenure === "renter";
    if (!eligible || (renter && claim?.landlordPaidTaxOrPilt === false)) return { amount: 0 };
    const income = claim?.householdIncomeLine13;
    if (income === undefined)
      throw new CoverageError(
        "pa1000.householdIncomeLine13",
        "Enter PA-1000 line 13 including the co-resident spouse's income",
      );
    const band = rows(params["income-bands-through"], "income-bands-through").find(
      row => income <= number(row, "income-through", "USD/year"),
    );
    if (!band) return { amount: 0 };
    const payment = qualifyingPayment(input);
    const maximum = number(band, "rebate", "USD/year");
    if (renter) {
      const equivalent = roundProduct(payment, number(params, "rent-as-property-tax-percent", "percent")) / 100;
      if (equivalent > 0 && claim?.landlordPaidTaxOrPilt === undefined)
        throw new CoverageError("pa1000.landlordPaidTaxOrPilt", "Confirm landlord property tax or payment in lieu");
      return { amount: Math.min(maximum, equivalent) };
    }
    const base = Math.min(payment, maximum);
    if (base === payment || income > number(params, "supplement-income-cap", "USD/year")) return { amount: base };
    const highBurden =
      decimalProduct(payment, 100) > decimalProduct(income, number(params, "supplement-tax-burden-percent", "percent"));
    if (!highBurden && claim?.supplementalCityResident === undefined)
      throw new CoverageError(
        "pa1000.supplementalCityResident",
        "Confirm residence in Philadelphia, Pittsburgh or Scranton",
      );
    const supplement =
      highBurden || claim?.supplementalCityResident
        ? roundProduct(base, number(params, "supplement-base-credit-percent", "percent")) / 100
        : 0;
    return { amount: Math.min(payment, decimalSum(base, supplement)) };
  },
};
export const pennsylvaniaCredits: CreditRegistry = {
  "pa-property-tax-rent-rebate": rebate,
  "pa-property-tax-rent-rebate-v2": rebate,
  "pa-schedule-dc": {
    order: 100,
    scope: "filing-unit",
    calculate: ({ input, federalData }, { params }) => {
      const federal = federalLines(input);
      const lines = federal.additionalLines;
      if (!reportedCareCredit(input)) return { amount: 0 };
      const excess = Math.max(
        0,
        Math.round(federal.adjustedGrossIncome) - number(params, "federal-full-rate-agi-through", "USD/year"),
      );
      const steps = Math.ceil(excess / positive(params, "federal-rate-agi-step", "USD/year"));
      const rate = Math.max(
        number(params, "federal-minimum-applicable-percent", "percent"),
        number(params, "federal-maximum-applicable-percent", "percent") -
          steps * number(params, "federal-rate-reduction-points", "percent"),
      );

      const lowerBand = Math.round(input.base.taxableIncome) <= number(params, "chart-income-through", "USD/year");
      // The receipt can eliminate a band. Do not treat every dollar between two distinct
      // recipient ceilings as attainable when the other operands are known.
      const count = lines.careQualifyingPersons;
      const bands = count === undefined ? ["one", "two-plus"] : [count === 1 ? "one" : "two-plus"];
      const [low, high] = filedCareBasisRange(input, federalData);
      const awards = bands.flatMap(persons => {
        const cap = number(params, `expense-cap-${persons}`, "USD/year");
        const ceiling = Math.max(0, cap - (lines.careExcludedBenefits ?? 0));
        const direct =
          lines.careExpenseBasis ??
          Math.min(Math.round(lines.careNetExpenses), lines.careEarnedIncomeLimit, cap - lines.careExcludedBenefits);
        const least = Number.isFinite(direct) ? direct : low;
        const most = Number.isFinite(direct) ? direct : Math.min(high, ceiling);
        if (least > most || most > ceiling || (count === undefined && (most < low || least > high))) return [];
        const chartCap = number(params, `chart-cap-${lowerBand ? "through" : "over"}-${persons}`, "USD/year");
        return [least, most].map(basis =>
          Math.min(
            roundedPercentOf(roundedPercentOf(basis, rate), number(params, "federal-credit-percent", "percent")),
            chartCap,
          ),
        );
      });
      const amount = Math.min(...awards);
      if (
        !awards.length ||
        Math.max(...awards) - amount > (input.federalCareSource === "household" ? 0 : materiality.annualTaxUsd)
      )
        throw new CoverageError(
          "careExpenseBasis",
          "Schedule DC needs the Form 2441 expense basis. See https://github.com/yuorme/tax-visualizer/issues/693.",
        );
      return { amount };
    },
  },
};
