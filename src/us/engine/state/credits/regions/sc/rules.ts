import type { FilingUnit } from "../../../../../contracts/household.ts";
import type { Fields } from "../../../../federal/parameters.ts";
import {
  CoverageError,
  earnedIncome,
  federalLines,
  group,
  number,
  percentage,
  positive,
  requiredCredit,
  rows,
} from "../../shared.ts";
import type { CreditComponentDefinition, CreditInput } from "../../types.ts";

type Dependent = FilingUnit["dependents"][number];

function claimedDependent(child: Dependent): boolean {
  // EITC eligibility alone doesn't establish that a noncustodial child's exemption was claimed.
  return child.childTaxCreditQualifyingChild || child.otherDependentCreditEligible;
}

function residentChild(input: CreditInput, child: Dependent, params: Fields): boolean {
  return (
    child.relationship !== "other" &&
    child.monthsInHome > number(params, "qualifying-child-residence-over", "months") &&
    (child.permanentlyDisabled ||
      (input.filingUnit.adults.some(adult => adult.age > child.age) &&
        (child.age < number(params, "qualifying-child-age-under", "years") ||
          (child.fullTimeStudent && child.age < number(params, "qualifying-student-age-under", "years")))))
  );
}

export const personal: CreditComponentDefinition = {
  order: 10,
  scope: "state-unit",
  calculate: ({ input }, { params }) => {
    const status = input.base.filingStatus;
    const adult = number(
      params,
      status === "married-filing-jointly"
        ? "joint-adult-credit"
        : status === "head-of-household"
          ? "head-of-household-adult-credit"
          : "adult-credit",
      "USD/year",
    );
    // Separate-on-combined units claim each adult once; assign the children's credits to the primary unit.
    const dependents = input.base.adultIds.includes(input.filingUnit.adults[0].id)
      ? input.filingUnit.dependents.filter(claimedDependent).length
      : 0;
    return { amount: adult + dependents * number(params, "dependent-credit", "USD/year") };
  },
};

export const additionalLowIncome: CreditComponentDefinition = {
  order: 20,
  scope: "state-unit",
  calculate: ({ input }, { params }) => {
    // AR1000F line 28 is rounded BEFORE looking up AR1000TC worksheet's inclusive income bands.
    const income = Math.round(input.base.taxableIncome);
    if (income > number(params, "zero-above", "USD/year")) return { amount: 0 };
    const steps = Math.ceil(
      Math.max(0, income - number(params, "full-credit-through", "USD/year")) /
        positive(params, "phaseout-step", "USD/year"),
    );
    const credit = Math.max(
      0,
      number(params, "maximum", "USD/year") - steps * number(params, "reduction-per-step", "USD/year"),
    );
    return {
      amount:
        credit *
        (input.base.filingStatus === "married-filing-jointly" ? positive(params, "joint-multiplier", "multiplier") : 1),
    };
  },
};

export const familySize: CreditComponentDefinition = {
  order: 30,
  scope: "state-unit",
  calculate: ({ input }, { params }) => {
    // KY follows section 152(c), including resident children released to the noncustodial parent.
    // Federal CTC/EITC flags cannot substitute for this state test. Unrepresented support/joint-return facts
    // assume ordinary dependent children; the supplied age, student, disability and residence facts prevail.
    const family = Math.min(
      number(params, "family-size-maximum", "count"),
      input.filingUnit.adults.length +
        input.filingUnit.dependents.filter(child => residentChild(input, child, params)).length,
    );
    const threshold = number(
      group(params["threshold-by-family-size"], "threshold-by-family-size"),
      `size-${family}`,
      "USD/year",
    );
    const income = Math.round(Math.max(federalLines(input).adjustedGrossIncome, input.base.adjustedGrossIncome));
    const band = rows(params.bands, "bands").find(
      row => income <= Math.round(threshold * number(row, "income-through-multiple-of-threshold", "multiplier")),
    );
    return {
      amount: band ? Math.round(input.schedule.taxBeforeCredits * percentage(band, "credit-percent-of-state-tax")) : 0,
    };
  },
};

function stateShare(input: CreditInput): number {
  const federal = Math.round(federalLines(input).adjustedGrossIncome);
  return federal > 0 ? Math.min(1, Math.max(0, Math.round(input.base.adjustedGrossIncome) / federal)) : 0;
}

export const childCredit: CreditComponentDefinition = {
  order: 10,
  scope: "filing-unit",
  calculate: ({ input }, { params }) => {
    const federal = federalLines(input);
    if (Math.round(federal.adjustedGrossIncome) > number(params, "federal-agi-maximum", "USD/year"))
      return { amount: 0 };
    return {
      amount: Math.round(
        Math.round(
          (federal.childTaxCredit + federal.additionalChildTaxCredit) *
            percentage(params, "federal-child-credit-percent"),
        ) * stateShare(input),
      ),
    };
  },
};

export const frozenEitc: CreditComponentDefinition = {
  order: 100,
  scope: "filing-unit",
  calculate: ({ input }, { params }) => {
    if (
      input.base.filingStatus === "married-filing-separately" ||
      input.filingUnit.adults.some(adult => !adult.eligibleSsn)
    )
      return { amount: 0 };
    const children = input.filingUnit.dependents.filter(
      child => child.eitcQualifyingChild && child.eligibleSsn && residentChild(input, child, params),
    ).length;
    if (
      !children &&
      !input.filingUnit.adults.some(
        adult =>
          adult.age >= number(params, "childless-minimum-age", "count") &&
          adult.age <= number(params, "childless-maximum-age", "count"),
      )
    )
      return { amount: 0 };
    const table = rows(params.rows, "rows");
    const category = Math.min(children, Math.max(...table.map(row => number(row, "children", "count"))));
    const row = table.find(row => category === number(row, "children", "count"));
    if (!row) throw new CoverageError("rows", "Missing frozen EITC child category");
    const earned = Math.round(earnedIncome(input));
    const income = Math.max(earned, Math.round(federalLines(input).adjustedGrossIncome));
    const start = number(
      row,
      input.filingUnit.filingStatus === "married-filing-jointly" ? "joint-phase-out-start" : "phase-out-start",
      "USD/year",
    );
    // The collector explicitly marks continuous frozen federal amounts as an estimate of the IRS table.
    const federal = Math.round(
      Math.max(
        0,
        Math.min(
          earned * percentage(row, "phase-in-rate"),
          number(row, "maximum", "USD/year") - Math.max(0, income - start) * percentage(row, "phase-out-rate"),
        ),
      ),
    );
    return { amount: Math.round(Math.round(federal * percentage(params, "federal-percent")) * stateShare(input)) };
  },
};

export const salesRelief: CreditComponentDefinition = {
  order: 110,
  scope: "filing-unit",
  calculate: ({ input, applied }, { params }) => {
    const dependents = input.filingUnit.dependents.filter(claimedDependent).length;
    // Form 538-S includes nontaxable W-2 income, but excludes deferred traditional retirement contributions.
    // The source projection assumes no other household income and uses current EITC as a receipt proxy.
    const wages = Math.round(
      input.workers.reduce((sum, worker) => sum + worker.grossAnnualWages - worker.traditional401kReduction, 0),
    );
    const income =
      wages + Math.round(federalLines(input).earnedIncomeCredit) + requiredCredit(applied, "ok-frozen-federal-eitc");
    const maximum = number(
      params,
      dependents ? "gross-household-income-with-dependent-maximum" : "gross-household-income-maximum",
      "USD/year",
    );
    return {
      amount:
        income <= maximum
          ? (input.filingUnit.adults.length + dependents) * number(params, "amount-per-exemption", "USD/year")
          : 0,
    };
  },
};
