import { attainedAge, type FilingUnit, outsideWorkingAgeCoverage } from "../../../../../contracts/household.ts";
import type { Fields } from "../../../../federal/parameters.ts";
import { decimalSum } from "../../../../wage-arithmetic.ts";
import { roundProduct } from "../../../federal-deduction/rounding.ts";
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
import { electedEic, type worksheetEic } from "./oklahoma.ts";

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

function personalAmount(input: CreditInput, params: Fields, ids: readonly string[]) {
  return input.filingUnit.adults
    .filter(a => ids.includes(a.id))
    .reduce(
      (sum, a) =>
        sum +
        (a.age >= number(params, "minimum-age", "years") ? number(params, "age65-amount", "USD/year") : 0) +
        (a.legallyBlind ? number(params, "blind-amount", "USD/year") : 0),
      0,
    );
}

export const kentuckyPersonal: CreditComponentDefinition = {
  order: 20,
  scope: "state-unit",
  calculate: ({ input }, { params }) => ({ amount: personalAmount(input, params, input.base.adultIds) }),
};

// Schedule ITC belongs to each spouse. Line 19 pools the two nonnegative remainders.
export function kentuckyRoom(input: CreditInput, ids: readonly string[], tax: number) {
  if (!input.filingUnit.adults.some(outsideWorkingAgeCoverage)) return tax;
  const credits = input.data.incomeTax.credits;
  const itc = credits.status === "available" && credits.programs.find(p => p.program === "ky-personal-v1");
  if (!itc) throw new CoverageError("ky-personal", "Missing Schedule ITC personal credit");
  return Math.max(0, tax - personalAmount(input, itc.params, ids));
}

export const familySize: CreditComponentDefinition = {
  order: 30,
  scope: "state-unit",
  calculate: ({ input, selectedUnits }, { params, program }) => {
    // KY follows section 152(c), including resident children released to the noncustodial parent.
    const family = Math.min(
      number(params, "family-size-maximum", "count"),
      input.filingUnit.adults.length +
        input.filingUnit.dependents.filter(
          child => !child.providedOverHalfOwnSupport && residentChild(input, child, params),
        ).length,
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
    if (!band) return { amount: 0 };
    const rate = percentage(band, "credit-percent-of-state-tax");
    if (program !== "ky-family-size-v2" || !input.filingUnit.adults.some(outsideWorkingAgeCoverage))
      return { amount: Math.round(input.schedule.taxBeforeCredits * rate) };
    const own = kentuckyRoom(input, input.base.adultIds, input.schedule.taxBeforeCredits);
    if (input.base.adultIds.length === input.filingUnit.adults.length) return { amount: roundProduct(own, rate) };
    const other = selectedUnits?.find(u => u.base.unitId !== input.base.unitId);
    if (!other) throw new CoverageError("selectedUnits", "Form 740 line 19 needs both columns");
    const remaining = kentuckyRoom(input, other.base.adultIds, other.schedule.taxBeforeCredits);
    const credit = roundProduct(own + remaining, rate);
    return {
      amount: input.base.adultIds.includes(input.filingUnit.adults[0].id)
        ? Math.min(own, credit)
        : Math.max(0, credit - remaining),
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

export const oklahomaEitc = (worksheet: typeof worksheetEic, priorYearElection = false): CreditComponentDefinition => ({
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
          // Frozen Pub. 596 Rule 11 counts the day before the lower birthday and the actual upper birthday.
          attainedAge(adult) >= number(params, "childless-minimum-age", "count") &&
          adult.age <= number(params, "childless-maximum-age", "count"),
      )
    )
      return { amount: 0 };
    const joint = input.filingUnit.filingStatus === "married-filing-jointly";
    const federal = worksheet(
      params,
      joint,
      children,
      Math.round(earnedIncome(input)),
      Math.round(federalLines(input).adjustedGrossIncome),
    );
    // Schedule 511-G prorates only when Oklahoma AGI is less than federal AGI, including a zero-income year.
    const share =
      priorYearElection &&
      Math.round(input.base.adjustedGrossIncome) >= Math.round(federalLines(input).adjustedGrossIncome)
        ? 1
        : stateShare(input);
    const rate = percentage(params, "federal-percent");
    const stateAward = (credit: number) => Math.round(Math.round(credit * rate) * share);
    const current = stateAward(federal);
    // These return elections do not change the preliminary estimate of taxes paid for federal Schedule A.
    const prior = priorYearElection && input.federal.pass === "final" && input.filingUnit.okPriorYearEic;
    return { amount: prior ? electedEic(params, joint, children, prior, current, stateAward) : current };
  },
});

export const continuousEic: typeof worksheetEic = (params, joint, children, earned, agi) => {
  const table = rows(params.rows, "rows");
  const category = Math.min(children, Math.max(...table.map(row => number(row, "children", "count"))));
  const row = table.find(row => category === number(row, "children", "count"));
  if (!row) throw new CoverageError("rows", "Missing frozen EITC child category");
  const income = Math.max(earned, agi);
  const start = number(row, joint ? "joint-phase-out-start" : "phase-out-start", "USD/year");
  return Math.round(
    Math.max(
      0,
      Math.min(
        earned * percentage(row, "phase-in-rate"),
        number(row, "maximum", "USD/year") - Math.max(0, income - start) * percentage(row, "phase-out-rate"),
      ),
    ),
  );
};

export const salesRelief = (eitcProgram: string, actualReceipts = false): CreditComponentDefinition => ({
  order: 110,
  scope: "filing-unit",
  calculate: ({ input, applied }, { params }) => {
    const dependents = input.filingUnit.dependents.filter(claimedDependent).length;
    // Form 538-S includes nontaxable W-2 income, but excludes deferred traditional retirement contributions.
    const wages = Math.round(
      input.workers.reduce((sum, worker) => sum + worker.grossAnnualWages - worker.traditional401kReduction, 0),
    );
    const received = actualReceipts && input.federal.pass === "final" ? input.filingUnit.okEitcReceived : undefined;
    const federal = received?.federal ?? Math.round(federalLines(input).earnedIncomeCredit);
    const oklahoma = received?.oklahoma ?? requiredCredit(applied, eitcProgram);
    const income = wages + Math.round(decimalSum(federal, oklahoma));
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
});
