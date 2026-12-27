import materiality from "../../../../../../../data/us/materiality.json" with { type: "json" };
import { resolveNhHomesteadRelief } from "../../../../defaults/resolve.ts";
import type { Program } from "../../../../federal/parameters.ts";
import { decimalProduct, decimalSum } from "../../../../wage-arithmetic.ts";
import { roundShare } from "../../../federal-deduction/rounding.ts";
import { amount, CoverageError, federalLines, number, positive, rows } from "../../shared.ts";
import type { CreditComponentDefinition, CreditInput, CreditRegistry } from "../../types.ts";
import { claimed, roundedPercentOf, statusSuffix } from "./common.ts";
import { njExample, njPriorPayments } from "./new-jersey.ts";
import { fairnessIncome } from "./seniors.ts";

type PropertyInput = Pick<CreditInput, "base" | "quantities" | "jurisdictionInputs" | "filingUnit">;

function housingPayment(input: PropertyInput): number {
  const key = input.quantities.tenure === "owner" ? "annualOwnerTax" : "annualQualifyingRent";
  return amount(input.jurisdictionInputs[key], `jurisdictionInputs.${key}`);
}

function embedded(j: PropertyInput["jurisdictionInputs"]) {
  return j.propertyReliefAlreadyIncluded ? (j.njEmbeddedRelief ?? 0) : 0;
}

// NJ-1040 line 40a and Schedule A both start from the current levy. Only
// the election sees this copy. The household property line retains the net cost.
export function njLevyInputs(j: PropertyInput["jurisdictionInputs"]) {
  const bill = j.annualOwnerTax;
  const relief = embedded(j);
  if (!relief || bill.status !== "available") return j;
  return { ...j, annualOwnerTax: { ...bill, value: decimalSum(bill.value, relief) } };
}

/** Whole-dollar line 40a, including the tenant's rent equivalent. */
export function newJerseyPropertyTaxPaid(input: PropertyInput, program: Program): number {
  const payment = housingPayment(input);
  if (input.quantities.tenure === "renter")
    return roundedPercentOf(payment, number(program.params, "rent-equivalent-percent", "percent"));
  if (program.program === "nj-worksheet-h-v2") {
    const j = input.jurisdictionInputs;
    if (j.njFreezeBound === "floor") return 0;
    if (j.njFreezeBound === "cap") return number(program.params, "deduction-cap", "USD/year");
    const eligible =
      input.filingUnit.njWorksheetH ??
      j.njHistory?.worksheetH ??
      (j.seniorLaunchParcel ? njExample().baseTax : payment);
    // Worksheet H expressly uses the PAS-1 base even after a decline in the current bill.
    return Math.round(eligible);
  }
  return Math.round(payment);
}

// Entered qualifying rent and the taxable launch example establish eligibility. ACS rent alone cannot.
export function unconfirmedNjRental(input: Omit<PropertyInput, "base">) {
  return (
    input.quantities.tenure === "renter" &&
    input.filingUnit.njTaxableRental === undefined &&
    input.quantities.rentBasis === "acs-gross-rent-proxy" &&
    !input.jurisdictionInputs.northeastLaunchClaims
  );
}

function taxableRental(input: PropertyInput) {
  if (unconfirmedNjRental(input))
    throw new CoverageError("njTaxableRental", "Confirm that the NJ rental was subject to property tax (#794)");
  return input.filingUnit.njTaxableRental !== false;
}

/** Worksheet H's credit entitlement, independent of which column is being evaluated. */
export function newJerseyPropertyCredit(input: PropertyInput, program: Program): number {
  const { params } = program;
  const suffix =
    input.base.filingStatus === "single" || input.base.filingStatus === "married-filing-separately"
      ? "single-separate"
      : "joint-head";
  if (
    Math.round(input.base.adjustedGrossIncome) <= number(params, `filing-threshold-${suffix}`, "USD/year") &&
    !(
      program.program === "nj-worksheet-h-v2" &&
      input.filingUnit.adults.some(
        a => a.legallyBlind || a.njDisabled || a.age >= number(params, "senior-age", "years"),
      )
    )
  )
    return 0;
  // A separately supplied credit stage can still have the original net bill.
  if (housingPayment(input) <= 0 && !(input.quantities.tenure === "owner" && embedded(input.jurisdictionInputs)))
    return 0;
  if (program.program === "nj-worksheet-h-v2" && input.quantities.tenure === "renter" && !taxableRental(input))
    return 0;
  return number(
    params,
    input.base.filingStatus === "married-filing-separately" ? "same-home-separate-credit" : "credit",
    "USD/year",
  );
}

const njElection: CreditComponentDefinition = {
  order: 130,
  scope: "state-unit",
  calculate: ({ input }, program) => {
    const credit = newJerseyPropertyCredit(input, program);
    if (!credit) return { amount: 0 };
    const election = input.base.returnLines.propertyTaxCreditElected;
    if (election !== 0 && election !== 1)
      throw new CoverageError(
        "base.returnLines.propertyTaxCreditElected",
        "NJ property tax requires the Worksheet H candidate from the state base (0 deduction, 1 credit)",
      );
    return { amount: election ? credit : 0 };
  },
};

const njAnchor: CreditComponentDefinition = {
  order: 140,
  scope: "filing-unit",
  calculate: ({ input }, { params, program }) => {
    // Explicit collector proxy: current household facts stand in for prior-year income and tenure.
    const income = Math.round(input.base.adjustedGrossIncome);
    if (input.quantities.tenure === "renter") {
      if (input.filingUnit.njTaxableRental === false) return { amount: 0 };
      if (income > number(params, "tenant-income-through", "USD/year")) return { amount: 0 };
      if (housingPayment(input) <= 0 || (program === "nj-pas-payments-v2" && !taxableRental(input)))
        return { amount: 0 };
      return { amount: number(params, "tenant-award", "USD/year") };
    }
    if (input.jurisdictionInputs.propertyReliefAlreadyIncluded) {
      const included = embedded(input.jurisdictionInputs);
      return { amount: included, advanceAlreadyReceived: included };
    }
    const maximum =
      income <= number(params, "owner-full-income-through", "USD/year")
        ? number(params, "owner-full-cap", "USD/year")
        : income <= number(params, "owner-reduced-income-through", "USD/year")
          ? number(params, "owner-reduced-cap", "USD/year")
          : 0;
    if (maximum === 0) return { amount: 0 };
    return {
      amount: Math.min(
        maximum,
        Math.round(amount(input.jurisdictionInputs.annualOwnerTax, "jurisdictionInputs.annualOwnerTax")),
      ),
    };
  },
};

export const housingCredits: CreditRegistry = {
  "ct-property-tax-credit": {
    order: 20,
    scope: "state-unit",
    calculate: ({ input }, { params }) => {
      const grossLaunch = input.quantities.tenure === "owner" && input.jurisdictionInputs.workingLaunchGrossBill;
      const launchRelief = grossLaunch ? number(params, "working-age-launch-gross-bill-relief", "USD/year") : 0;
      const launchDatum = grossLaunch ? params["working-age-launch-gross-bill-relief"] : undefined;
      const assumption =
        launchDatum &&
        typeof launchDatum === "object" &&
        "status" in launchDatum &&
        launchDatum.status === "available" &&
        launchDatum.evidence.derivation
          ? launchDatum.evidence.derivation
          : undefined;
      const vehicles = input.jurisdictionInputs.ctVehiclePropertyTaxPaid ?? [];
      if (!vehicles.length && input.quantities.tenure !== "owner") return { amount: 0 };
      const income = Math.round(input.base.adjustedGrossIncome);
      const steps = Math.ceil(
        Math.max(0, income - number(params, `phaseout-${statusSuffix(input)}-start`, "USD/year")) /
          positive(
            params,
            input.base.filingStatus === "married-filing-separately" ? "phaseout-step-separate" : "phaseout-step",
            "USD/year",
          ),
      );
      const reductionPercent = steps * number(params, "phaseout-per-step", "percent");
      if (reductionPercent >= 100) return { amount: 0, ...(assumption && { assumption }) };
      const maximum = number(params, "maximum-credit", "USD/year");
      let paid = 0;
      if (vehicles.length) {
        const limit = input.base.filingStatus === "married-filing-jointly" ? "joint" : "other";
        const count = number(params, `motor-vehicle-limit-${limit}`, "count");
        // Lines 60–62 each take whole dollars. Choose the highest qualifying payments for this return.
        paid = vehicles
          .toSorted((a, b) => b - a)
          .slice(0, count)
          .reduce((sum, tax) => sum + Math.round(tax), 0);
      }
      if (input.quantities.tenure === "owner" && paid < maximum)
        paid += Math.max(
          0,
          Math.round(
            amount(input.jurisdictionInputs.annualOwnerTax, "jurisdictionInputs.annualOwnerTax") - launchRelief,
          ),
        );
      // Schedule 3 reduces the smaller of tax paid and maximum; liability caps it AFTER phase-out.
      const full = Math.min(paid, maximum);
      return { amount: full - roundedPercentOf(full, reductionPercent), ...(assumption && { assumption }) };
    },
  },
  "me-property-fairness": {
    order: 130,
    scope: "filing-unit",
    calculate: (environment, { params, program }) => {
      const { input } = environment;
      if (input.base.filingStatus === "married-filing-separately") return { amount: 0 };
      const dependents = input.filingUnit.dependents.filter(claimed).length;
      const key =
        input.base.filingStatus === "single"
          ? "benefit-base-single"
          : input.base.filingStatus === "head-of-household"
            ? dependents >= number(params, "head-higher-base-minimum-dependents", "count")
              ? "benefit-base-head-two-plus-dependent"
              : "benefit-base-head-zero-one-dependent"
            : dependents
              ? "benefit-base-joint-one-plus-dependent"
              : "benefit-base-joint-childless";
      const updated = program === "me-property-fairness-v2";
      const senior = updated && input.filingUnit.adults.some(a => a.age >= number(params, "minimum-age", "years"));
      const income = updated ? fairnessIncome(environment) : Math.round(federalLines(input).adjustedGrossIncome);
      const base = number(params, senior ? "benefit-base-age65" : key, "USD/year");
      const incomeShare = roundedPercentOf(income, number(params, "income-share", "percent"));
      if (incomeShare >= base) return { amount: 0 };
      let tax: number;
      if (input.quantities.tenure === "owner") {
        // Line 4 increases with the cash bill. On filed lines priceNortheast tests zero and
        // the entire qualifying payment, keeping the state's payment at both endpoints.
        const { annualOwnerTax, northeastClaimBound } = input.jurisdictionInputs;
        const bill =
          updated && annualOwnerTax.status === "missing"
            ? northeastClaimBound === "maximum"
              ? Infinity
              : 0
            : housingPayment(input);
        const paid = updated ? Math.min(bill, input.filingUnit.meEligiblePropertyTax ?? bill) : bill;
        tax =
          paid === Infinity
            ? Infinity
            : Math.round(decimalSum(paid, updated ? (input.filingUnit.meDeferredTax ?? 0) : 0));
      } else {
        let rent = Math.round(
          amount(input.jurisdictionInputs.annualQualifyingRent, "jurisdictionInputs.annualQualifyingRent"),
        );
        // This is the tenant-paid portion, including for subsidized households. Only ACS gross rent has unknown utilities.
        if (input.quantities.rentBasis === "acs-gross-rent-proxy")
          rent -= roundedPercentOf(rent, number(params, "unknown-included-utilities-reduction", "percent"));
        tax = roundedPercentOf(rent, number(params, "rent-equivalent", "percent"));
      }
      const credit = Math.min(
        Math.max(0, Math.min(tax, base) - incomeShare),
        number(params, senior ? "maximum-credit" : "maximum-credit-under-65", "USD/year"),
      );
      if (!updated || !credit) return { amount: credit };
      const doubled = Math.min(tax, credit * number(params, "disabled-veteran-credit-multiplier", "multiplier"));
      const veteran =
        input.filingUnit.meDisabledVeteran ??
        (!input.jurisdictionInputs.northeastLaunchClaims && input.jurisdictionInputs.northeastClaimBound === "maximum");
      return { amount: veteran ? doubled : credit };
    },
  },
  "nh-low-moderate-property-relief": {
    order: 130,
    scope: "filing-unit",
    calculate: ({ input }, { params }) => {
      // RSA 198:57 VI pays the rebate separately after the final bill, including when other relief reduced that bill.
      if (input.quantities.tenure !== "owner") return { amount: 0 };
      const income = federalLines(input).adjustedGrossIncome;
      const table =
        input.filingUnit.filingStatus === "married-filing-jointly" ||
        input.filingUnit.filingStatus === "head-of-household" ||
        input.filingUnit.adults.filter(a => a.age >= number(params, "adult-age-from", "years")).length +
          input.filingUnit.dependents.filter(
            d => d.monthsInHome > 0 && d.age >= number(params, "adult-age-from", "years"),
          ).length >=
          number(params, "household-minimum-adults", "count")
          ? "joint-head"
          : "single";
      const cap = number(params, `${table}-income-cap`, "USD/year");
      if (income > cap) return { amount: 0 };
      const key = `${table}-bands`;
      const band = rows(params[key], key).findLast(row => income >= number(row, "from", "USD/year"));
      if (!band) throw new CoverageError(key, "Missing DP-8 household income band");
      const rate = number(band, "rate", "percent");
      const towns = input.data.nhDp8Towns;
      const parcel = resolveNhHomesteadRelief(input.jurisdictionInputs.nhHomesteadRelief, towns);
      const assessment = parcel?.assessedValueAfterExemptions;
      const share = parcel?.qualifyingHomesteadPercent;
      const ratio = parcel?.equalizationRatio;
      const eduRate = parcel?.stateEducationTaxPerThousand;
      if (assessment === 0 || share === 0 || eduRate === 0) return { amount: 0 };
      const equalizedCap = number(params, "homestead-equalized-value-cap", "USD");
      if (assessment !== undefined && share !== undefined && ratio !== undefined && eduRate !== undefined) {
        const homestead = decimalProduct(assessment, share, 0.01);
        const localCap = decimalProduct(equalizedCap, ratio);
        // Lines 13–15: dollars per thousand × assessment, expressed in cents before applying the income factor.
        const educationTaxCents = roundShare(Math.min(homestead, localCap), eduRate, 10);
        return { amount: roundedPercentOf(educationTaxCents, rate) / 100 };
      }
      const maxHomestead =
        assessment !== undefined
          ? share !== undefined
            ? decimalProduct(assessment, share, 0.01)
            : assessment
          : undefined;
      const boundFor = (townRatio: number | undefined, townEduRate: number) => {
        const localCap = townRatio !== undefined ? decimalProduct(equalizedCap, townRatio) : undefined;
        const maxTaxable =
          maxHomestead !== undefined && localCap !== undefined
            ? Math.min(maxHomestead, localCap)
            : (maxHomestead ?? localCap);
        if (maxTaxable === undefined) return undefined;
        const maxEducationTaxCents = roundShare(maxTaxable, townEduRate, 10);
        return roundedPercentOf(maxEducationTaxCents, rate) / 100;
      };
      // Missing parcel inputs only block completeness when the maximum possible rebate exceeds $15.
      if (eduRate !== undefined) {
        const maxRebate = boundFor(ratio, eduRate);
        if (maxRebate !== undefined && maxRebate <= materiality.annualTaxUsd) return { amount: 0 };
      } else if (!parcel?.town && ratio === undefined && towns?.length) {
        // When no town is chosen, bound across all supported town rate pairs; unlisted towns remain unknown.
        let worst = 0;
        for (const town of towns) {
          const bound = boundFor(town.equalizationRatio, town.stateEducationTaxPerThousand);
          if (bound === undefined) {
            worst = Infinity;
            break;
          }
          worst = Math.max(worst, bound);
        }
        if (worst <= materiality.annualTaxUsd) return { amount: 0 };
      }
      if (input.jurisdictionInputs.visitorDefaults?.has("nh-low-moderate-property-relief")) return { amount: 0 };
      throw new CoverageError(
        "nh-low-moderate-property-relief",
        "DP-8 requires the net assessment, qualifying homestead share, and the town's equalization ratio and state education tax rate",
      );
    },
  },
  "nj-property-tax-election": njElection,
  "nj-worksheet-h-v2": njElection,
  "nj-anchor-prior-year-proxy": njAnchor,
  "nj-senior-payments-v1": {
    order: 150,
    scope: "filing-unit",
    calculate: ({ input }) => {
      const payments = njPriorPayments(input, "senior") ?? { amount: 0 };
      if (input.quantities.tenure !== "owner" || input.filingUnit.njPropertyPayments === undefined) return payments;
      const included = embedded(input.jurisdictionInputs);
      if (included > payments.amount)
        throw new CoverageError("njEmbeddedRelief", "Included NJ benefits exceed total prior payments (#794)");
      return { ...payments, advanceAlreadyReceived: included };
    },
  },
  "nj-pas-payments-v2": {
    ...njAnchor,
    calculate: (environment, program) =>
      njPriorPayments(environment.input, "anchor") ?? njAnchor.calculate(environment, program),
  },
};
