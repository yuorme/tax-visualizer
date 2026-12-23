import materiality from "../../../../../../../data/us/materiality.json" with { type: "json" };
import { outsideWorkingAgeCoverage } from "../../../../../contracts/household.ts";
import { type Fields, program as federalProgram } from "../../../../federal/parameters.ts";
import { earnedIncomeCredit } from "../../../../federal/tables.ts";
import { decimalProduct, decimalSum } from "../../../../wage-arithmetic.ts";
import { federalCareLine, reportedCareCredit } from "../../form-2441-match.ts";
import {
  amount,
  CoverageError,
  earnedIncome,
  federalLines,
  number,
  percentage,
  positive,
  propertyBillCredit,
  qualifyingChildren,
  requiredCredit,
  resolvedEvidence,
} from "../../shared.ts";
import type { CreditDefinition, CreditEnvironment } from "../../types.ts";
import { assumption, dependents, familySize, poverty } from "./common.ts";
import { contribution, decimal, housingAward, housingIncome } from "./maryland-housing.ts";

export function federalReference({ input, federalData }: Pick<CreditEnvironment, "input" | "federalData">): number {
  const childless = !qualifyingChildren(input).length;
  const itin = input.filingUnit.adults.some(a => !a.eligibleSsn) || qualifyingChildren(input).some(c => !c.eligibleSsn);
  // A federal credit of zero can reflect Maryland's waived minimum age, so inspect national eligibility data.
  if (!federalData)
    throw new CoverageError("federalData", "Maryland EITC eligibility requires shared federal parameters");
  const params = federalProgram(federalData, "incomeTax", "us-federal-eitc-v1", input.filingUnit.filingStatus).params;
  const minimumAge = number(params, "childless-minimum-age", "years");
  const young = childless && input.filingUnit.adults.every(a => a.age < minimumAge);
  if (!itin && !young) return federalLines(input).earnedIncomeCredit;
  const unit = {
    ...input.filingUnit,
    adults: input.filingUnit.adults.map(a => ({
      ...a,
      eligibleSsn: true,
      age: childless ? Math.max(a.age, minimumAge) : a.age,
    })),
    dependents: input.filingUnit.dependents.map(d => ({ ...d, eligibleSsn: true })),
  };
  return earnedIncomeCredit(
    unit,
    Math.round(earnedIncome(input)),
    Math.round(federalLines(input).adjustedGrossIncome),
    federalData,
  );
}

function childlessIndividual(environment: CreditEnvironment): boolean {
  const { input } = environment;
  return (
    !qualifyingChildren(input).length &&
    (input.base.filingStatus === "single" || input.base.filingStatus === "head-of-household")
  );
}

export const eitc: CreditDefinition = {
  components: [
    {
      id: "nonrefundable",
      order: 10,
      scope: "filing-unit",
      refundability: () => false,
      calculate: (environment, { params }) => ({
        amount: Math.round(
          federalReference(environment) *
            percentage(
              params,
              childlessIndividual(environment) ? "unmarried-childless-percent" : "nonrefundable-federal-percent",
            ),
        ),
      }),
    },
    {
      id: "refundable",
      order: 110,
      scope: "filing-unit",
      refundability: () => true,
      calculate: (environment, { params }) => {
        requiredCredit(environment.applied, "md-eitc-reconciliation-v1:nonrefundable");
        return {
          amount: Math.max(
            0,
            Math.round(
              federalReference(environment) *
                percentage(
                  params,
                  childlessIndividual(environment) ? "unmarried-childless-percent" : "refundable-federal-percent",
                ),
            ) - environment.input.schedule.taxBeforeCredits,
          ),
        };
      },
    },
  ],
};

export const povertyCredit: CreditDefinition = {
  order: 20,
  scope: "filing-unit",
  refundability: () => false,
  calculate: ({ input, applied }, { params }) => {
    const threshold = poverty(params, familySize(input));
    const earned = Math.round(earnedIncome(input));
    const income = Math.round(federalLines(input).adjustedGrossIncome + input.base.additions);
    const remaining = Math.max(
      0,
      input.schedule.taxBeforeCredits - requiredCredit(applied, "md-eitc-reconciliation-v1:nonrefundable"),
    );
    return {
      amount:
        earned <= threshold && income <= threshold
          ? Math.min(remaining, Math.round(earned * percentage(params, "earned-income-percent")))
          : 0,
    };
  },
};

/** Form 502CR Part B multiplies federal line 11 by a single decimal from the FAGI chart. */
function careAward(env: CreditEnvironment, params: Fields) {
  const { input } = env;
  const lines = federalLines(input);
  if (reportedCareCredit(input) === 0) return 0;
  const status = input.filingUnit.filingStatus === "married-filing-jointly" ? "joint" : "individual";
  const income = Math.round(lines.adjustedGrossIncome);
  if (income > number(params, `${status}-eligibility-cap`, "USD/year")) return 0;
  // When neither credit line was supplied, price the same line 6 as Form 502 line 9.
  const allowed = federalCareLine(env, "dependentCareCredit", 693, input.base.returnLines.dependentCareSubtraction);
  const excess = Math.max(0, income - number(params, `${status}-phaseout-start`, "USD/year"));
  const steps = Math.ceil(excess / positive(params, `${status}-phaseout-step`, "USD/year"));
  const reduction = decimalProduct(steps, percentage(params, "reduction-per-step-percent-of-tentative-credit"));
  return Math.round(decimalProduct(allowed, percentage(params, "federal-credit-percent"), decimalSum(1, -reduction)));
}

export const dependentCare: CreditDefinition = {
  components: [
    {
      id: "nonrefundable",
      order: 30,
      scope: "filing-unit",
      refundability: () => false,
      calculate: (env, { params }) => ({
        amount: Math.min(env.input.schedule.taxBeforeCredits, careAward(env, params)),
        // Form 502 line 14 needs each spouse's share of the care on line 9.
        ...(env.input.base.returnLines.maxTwoIncomeSubtraction !== undefined && {
          assumption:
            "Assume the spouse with less income paid the care expenses. " +
            `Another split can change annual tax by at most $${materiality.annualTaxUsd}.`,
        }),
      }),
    },
    {
      id: "refundable",
      order: 115,
      scope: "filing-unit",
      refundability: () => true,
      calculate: (env, { params }) => {
        const { input } = env;
        const status = input.filingUnit.filingStatus === "married-filing-jointly" ? "joint" : "individual";
        if (
          Math.round(federalLines(input).adjustedGrossIncome) >
          number(params, `${status}-refundable-income-cap`, "USD/year")
        )
          return { amount: 0 };
        // Worksheet 21B subtracts line 21 tax before EITC, poverty and personal credits.
        return { amount: Math.max(0, careAward(env, params) - input.schedule.taxBeforeCredits) };
      },
    },
  ],
};

export const child: CreditDefinition = {
  order: 120,
  scope: "filing-unit",
  calculate: ({ input }, { params }) => {
    // Education Article disability assessment is absent; the separate deferred inventory records that route.
    const count = dependents(input).filter(d => d.age < number(params, "ordinary-age-under", "years")).length;
    const reduction =
      Math.ceil(
        Math.max(
          0,
          Math.round(federalLines(input).adjustedGrossIncome) - number(params, "income-phaseout-start", "USD/year"),
        ) / positive(params, "phaseout-step", "USD/year"),
      ) * number(params, "reduction-per-step-per-child", "USD/year");
    return { amount: count * Math.max(0, number(params, "per-child", "USD/year") - reduction) };
  },
};

// 502CR Part M offsets only the remaining state liability, after the other personal credits.
export const senior: CreditDefinition = {
  order: 40,
  scope: "filing-unit",
  calculate: ({ input }, { params }) => {
    const { adults, filingStatus } = input.filingUnit;
    const count = adults.filter(a => a.age >= number(params, "minimum-age", "years")).length;
    if (!count) return { amount: 0 };
    const joint = filingStatus === "married-filing-jointly";
    const head = filingStatus === "head-of-household";
    const cap = number(params, joint || head ? "joint-head-agi-cap" : "individual-agi-cap", "USD/year");
    if (Math.round(federalLines(input).adjustedGrossIncome) > cap) return { amount: 0 };
    return {
      amount: number(
        params,
        head || (joint && count === adults.length) ? "joint-head-credit" : "individual-credit",
        "USD/year",
      ),
    };
  },
};

export const owner: CreditDefinition = propertyBillCredit(
  130,
  (input, program) => {
    if (input.quantities.tenure !== "owner" || input.jurisdictionInputs.propertyReliefAlreadyIncluded)
      return { amount: 0 };
    const bill = input.jurisdictionInputs.annualOwnerTax;
    if (bill.status === "available" && (bill.origin === "Default" || bill.value === 0))
      return { amount: 0, evidence: resolvedEvidence(bill) };
    const { params } = program;
    const income = housingIncome(input);
    if (income.compare(decimal(number(params, "household-income-cap", "USD/year"))) > 0n) return { amount: 0 };
    const grossTax = decimal(amount(bill, "jurisdictionInputs.annualOwnerTax"));
    const requiredContribution = contribution(params, income);
    const minimum = decimal(number(params, "minimum-credit", "USD/year"));
    // Even an entirely eligible assessment cannot increase the credit beyond this amount.
    if (housingAward(grossTax, requiredContribution, minimum) === 0) return { amount: 0 };
    const value = amount(input.quantities.homeValue, "quantities.homeValue");
    if (value <= 0)
      throw new CoverageError(
        "quantities.homeValue",
        "A positive home value is required to estimate the eligible assessment share",
      );
    const eligibleTax = grossTax.scaleBy(Math.min(value, number(params, "taxed-assessment-cap", "USD/year")), value);
    return {
      amount: housingAward(eligibleTax, requiredContribution, minimum),
      evidence: [
        ...resolvedEvidence(input.quantities.homeValue, input.jurisdictionInputs.annualOwnerTax),
        ...assumption(
          program,
          "Ordinary owner meets the unrepresented asset test; gross wages, pensions and benefits proxy prior-year household income and common home value proxies taxable assessment. Award is bill relief, counted once only when the bill excludes it.",
        ),
      ],
    };
  },
  () => true,
);

export const renter: CreditDefinition = {
  order: 130,
  scope: "filing-unit",
  refundability: () => true,
  calculate: ({ input }, program) => {
    const { params } = program;
    const lookback = number(params, "eligibility-age-lookback", "years");
    const unit = input.filingUnit;
    // The original wage-only program uses the household income proxy at every age.
    const personalClaims = program.program === "md-renters-credit-v2";
    const eligible = personalClaims ? unit.mdRtcEligible : undefined;
    const priorIncome = personalClaims ? unit.mdRtcIncome : undefined;
    const personal = eligible !== undefined || priorIncome !== undefined;
    // RTC-1 is paid for last year's lease. A current owner has no assumed lease,
    // but can enter the same prior claim and rent as a continuing tenant.
    const owner = input.quantities.tenure === "owner";
    if (owner && !personal) return { amount: 0 };
    const age = number(params, "minimum-age", "years");
    const ageEligible = unit.adults.some(a => a.age - lookback >= age);
    const seniorClaim = personalClaims && (ageEligible || unit.adults.some(outsideWorkingAgeCoverage));
    const older = eligible === true || (ageEligible && eligible !== false);
    const subsidized = input.quantities.housingSubsidyStatus === "subsidized";
    const priorResidents = unit.dependents.filter(d => d.age >= lookback && d.monthsInHome > 0);
    const residentChildren = dependents(input).filter(
      d =>
        d.age - lookback >= 0 &&
        d.age - lookback < number(params, "dependent-age-under", "years") &&
        d.monthsInHome > 0,
    );
    // Chart 2 is an independent way to qualify for the same payment. An entered
    // family lease needs prior income even after No to the senior/disability route.
    const family = !subsidized && residentChildren.length > 0 && unit.adults.some(a => a.age - lookback < age);
    const claim = personal || (seniorClaim && !input.jurisdictionInputs.mdLaunchRtc);
    const income = priorIncome !== undefined ? decimal(priorIncome) : claim ? decimal(0) : housingIncome(input);
    const householdSize = unit.adults.length + priorResidents.length;
    const incomeLimit =
      number(params, "income-first-person", "USD/year") +
      (householdSize - 1) * number(params, "income-additional-person", "USD/year");
    const chart2 = family && income.compare(decimal(incomeLimit)) < 0n;
    // Keep the working-age estimate when no RTC-1 facts are supplied. Before
    // granting a family award on an actual lease, confirm last year's income.
    const needsIncome =
      priorIncome === undefined &&
      (claim || (personalClaims && chart2 && input.quantities.rentBasis === "actual-qualifying-rent"));
    const needsSubsidy = owner && eligible !== true && chart2 && input.quantities.housingSubsidyStatus === "unknown";
    // If the family already qualifies, the answer to the other route cannot change the award.
    const needsRoute = claim && eligible === undefined && !(chart2 && residentChildren.some(d => d.eligibleSsn));
    if (!older && !needsRoute && !chart2) return { amount: 0 };
    const months = input.quantities.qualifyingRentMonths;
    if (months.status === "available" && months.value < number(params, "minimum-rental-months", "months"))
      return { amount: 0 };
    if (owner && input.quantities.rentBasis !== "actual-qualifying-rent")
      throw new CoverageError("monthlyQualifyingRent", "Enter the prior year's qualifying RTC-1 rent or zero (#794)");
    const rent = amount(input.jurisdictionInputs.annualQualifyingRent, "jurisdictionInputs.annualQualifyingRent");
    const possible = decimal(rent).scaleBy(number(params, "rent-property-tax-percent", "percent"), 100);
    const minimum = decimal(number(params, "minimum-credit", "USD/year"));
    if (needsIncome || needsRoute || needsSubsidy) {
      const maximum = Math.min(
        number(params, "maximum", "USD/year"),
        housingAward(possible, needsIncome ? decimal(0) : contribution(params, income), minimum),
      );
      if (maximum > materiality.annualTaxUsd) {
        if (subsidized && ageEligible && eligible === undefined)
          throw new CoverageError(
            "quantities.housingSubsidyStatus",
            "Confirm subsidized RTC-1 lease eligibility and actual occupancy rent (#794)",
          );
        if (needsIncome)
          throw new CoverageError("mdRtcIncome", "Enter prior household income for Maryland RTC-1 (#794)");
        if (needsSubsidy)
          throw new CoverageError(
            "quantities.housingSubsidyStatus",
            "Confirm the prior RTC-1 lease subsidy status (#794)",
          );
        throw new CoverageError("mdRtcEligible", "Confirm Maryland RTC-1 senior or disability eligibility (#794)");
      }
      // A small claim and a small pension can be material together. The election
      // comparison pairs full rent relief with the largest pension exclusion.
      return {
        amount: input.jurisdictionInputs.saRetirementBound === "maximum" ? maximum : 0,
        assumption: "Assume no RTC-1 payment when the unconfirmed claim is immaterial.",
      };
    }
    const award = housingAward(possible, contribution(params, income), minimum);
    if (award > 0 && months.status !== "available")
      throw new CoverageError("quantities.qualifyingRentMonths", months.reason);
    if (
      subsidized &&
      (eligible !== true || input.quantities.rentBasis !== "actual-qualifying-rent") &&
      (award > 0 || input.quantities.rentBasis !== "actual-qualifying-rent")
    )
      throw new CoverageError(
        "quantities.housingSubsidyStatus",
        "An older subsidized renter needs actual occupancy rent and taxable-property eligibility to establish the credit",
      );
    if (award > 0 && !older && !residentChildren.some(d => d.eligibleSsn))
      throw new CoverageError(
        "filingUnit.dependents.eligibleSsn",
        "RTC-1 requires a child's Social Security card; eligibility using only ITIN documentation is unverified",
      );
    // No subsidy amount exists for an older renter; use the documented ordinary unsubsidized assumption if unknown.
    return {
      amount: award === 0 ? 0 : Math.min(award, number(params, "maximum", "USD/year")),
      evidence: [
        ...resolvedEvidence(input.jurisdictionInputs.annualQualifyingRent, input.quantities.qualifyingRentMonths),
        ...assumption(
          program,
          (personal
            ? "Entered RTC-1 facts and qualifying rent. "
            : "Ordinary renter meets the unrepresented asset/lease/taxable-property tests. Gross wages, pensions, benefits, rent and residence months proxy the prior year; age-known birth-year children are excluded from that household. Unknown subsidy status assumes unsubsidized. ") +
            (input.quantities.rentBasis === "acs-gross-rent-proxy"
              ? "ACS gross rent is an estimated qualifying-rent proxy and may include utilities; utility adjustments are unavailable."
              : "Entered qualifying rent excludes utilities and subsidies paid for the applicant."),
        ),
      ],
    };
  },
};
