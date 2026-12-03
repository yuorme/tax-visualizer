import type { FilingUnit } from "../../../../../contracts/household.ts";
import type { Fields } from "../../../../federal/parameters.ts";
import {
  CoverageError,
  earnedIncome,
  federalLines,
  group,
  number,
  percentage,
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
  // For a newborn, the EITC qualifying-child fact attests to residence for over half the time alive.
  // A released CTC claim alone cannot establish which parent the child lived with.
  const qualifyingNewborn = child.age === 0 && child.eitcQualifyingChild;
  return (
    child.relationship !== "other" &&
    (child.monthsInHome > number(params, "qualifying-child-residence-over", "months") || qualifyingNewborn) &&
    (child.permanentlyDisabled ||
      (input.filingUnit.adults.some(adult => adult.age > child.age) &&
        (child.age < number(params, "qualifying-child-age-under", "years") ||
          (child.fullTimeStudent && child.age < number(params, "qualifying-student-age-under", "years")))))
  );
}

export const familySize: CreditComponentDefinition = {
  order: 30,
  scope: "state-unit",
  calculate: ({ input }, { params }) => {
    // KY follows section 152(c), including resident children released to the noncustodial parent.
    // Assume ordinary support and joint-return facts for these children.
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
    const qualifying = input.filingUnit.dependents.filter(
      child => child.eitcQualifyingChild && residentChild(input, child, params),
    );
    const children = qualifying.filter(child => child.eligibleSsn).length;
    // In 2020, §32(c)(1)(F) barred the childless credit when every otherwise qualifying child lacked an eligible SSN.
    if (qualifying.length > 0 && children === 0) return { amount: 0 };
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
