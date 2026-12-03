import { program as federalProgram } from "../../../../federal/parameters.ts";
import { earnedIncomeCredit } from "../../../../federal/tables.ts";
import {
  amount,
  CoverageError,
  earnedIncome,
  federalLines,
  number,
  percentage,
  positive,
  qualifyingChildren,
  requiredCredit,
  resolvedEvidence,
} from "../../shared.ts";
import type { CreditDefinition, CreditEnvironment } from "../../types.ts";
import { assumption, contribution, dependents, familySize, householdSize, housingIncome, poverty } from "./common.ts";

function federalReference({ input, federalData }: CreditEnvironment): number {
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
        earned < threshold && income < threshold
          ? Math.min(remaining, Math.round(earned * percentage(params, "earned-income-percent")))
          : 0,
    };
  },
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

export const owner: CreditDefinition = {
  order: 130,
  scope: "filing-unit",
  refundability: () => true,
  calculate: ({ input }, program) => {
    if (input.quantities.tenure !== "owner" || input.jurisdictionInputs.propertyReliefAlreadyIncluded)
      return { amount: 0 };
    const { params } = program;
    const income = housingIncome(input);
    if (income > number(params, "household-income-cap", "USD/year")) return { amount: 0 };
    const value = amount(input.quantities.homeValue, "quantities.homeValue");
    if (value <= 0)
      throw new CoverageError(
        "quantities.homeValue",
        "A positive home value is required to estimate the eligible assessment share",
      );
    const eligibleTax = Math.round(
      amount(input.jurisdictionInputs.annualOwnerTax, "jurisdictionInputs.annualOwnerTax") *
        Math.min(1, number(params, "taxed-assessment-cap", "USD/year") / value),
    );
    return {
      amount: Math.max(0, eligibleTax - Math.round(contribution(params, income))),
      evidence: [
        ...resolvedEvidence(input.quantities.homeValue, input.jurisdictionInputs.annualOwnerTax),
        ...assumption(
          program,
          "Ordinary owner meets the unrepresented asset test; current wages proxy prior-year gross household income and common home value proxies taxable assessment. Award is bill relief, counted once only when the bill excludes it.",
        ),
      ],
    };
  },
};

export const renter: CreditDefinition = {
  order: 130,
  scope: "filing-unit",
  refundability: () => true,
  calculate: ({ input }, program) => {
    if (input.quantities.tenure !== "renter") return { amount: 0 };
    const { params } = program;
    const lookback = number(params, "eligibility-age-lookback", "years");
    const older = input.filingUnit.adults.some(a => a.age - lookback >= number(params, "minimum-age", "years"));
    const residentChild = dependents(input).some(
      d =>
        d.age - lookback >= 0 &&
        d.age - lookback < number(params, "dependent-age-under", "years") &&
        d.monthsInHome > 0,
    );
    const income = housingIncome(input);
    if (
      !older &&
      (!residentChild ||
        income >=
          number(params, "income-first-person", "USD/year") +
            (householdSize(input) - 1) * number(params, "income-additional-person", "USD/year"))
    )
      return { amount: 0 };
    if (
      amount(input.quantities.qualifyingRentMonths, "quantities.qualifyingRentMonths") <
      number(params, "minimum-rental-months", "months")
    )
      return { amount: 0 };
    if (input.quantities.housingSubsidyStatus === "subsidized") {
      if (older)
        throw new CoverageError(
          "quantities.housingSubsidyStatus",
          "An older subsidized renter's actual occupancy rent and exempt-property eligibility are unavailable",
        );
      return { amount: 0 };
    }
    // No subsidy amount exists for an older renter; use the documented ordinary unsubsidized assumption if unknown.
    const rent = Math.round(
      amount(input.jurisdictionInputs.annualQualifyingRent, "jurisdictionInputs.annualQualifyingRent"),
    );
    return {
      amount: Math.max(
        0,
        Math.min(
          number(params, "maximum", "USD/year"),
          Math.round(rent * percentage(params, "rent-property-tax-percent")) - Math.round(contribution(params, income)),
        ),
      ),
      evidence: [
        ...resolvedEvidence(input.jurisdictionInputs.annualQualifyingRent, input.quantities.qualifyingRentMonths),
        ...assumption(
          program,
          "Ordinary renter meets the unrepresented asset/lease/taxable-property tests. Current gross wages, qualifying rent, residence months and household proxy the prior year; unknown subsidy status assumes unsubsidized; rent excludes utilities.",
        ),
      ],
    };
  },
};
