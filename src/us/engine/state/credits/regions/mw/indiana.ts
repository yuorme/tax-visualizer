import type { FilingUnit } from "../../../../../contracts/household.ts";
import { CoverageError, type Fields, number } from "../../../../federal/parameters.ts";
import { federalLines } from "../../shared.ts";
import type { CreditRegistry } from "../../types.ts";

function table(params: Fields, key: string) {
  const entries = params[key];
  if (!Array.isArray(entries)) throw new CoverageError(key, "Expected Schedule 5 table");
  return entries.map(value => number({ value }, "value", "USD/year"));
}

/** Schedule 5 line 5 on a filed IT-40. The state worksheet can be evaluated independently of a federal senior return. */
export function indianaUnifiedElderlyCredit(
  {
    adults,
    filingStatus,
  }: {
    adults: readonly Pick<FilingUnit["adults"][number], "age" | "id" | "inElderlyClaim">[];
    filingStatus: FilingUnit["filingStatus"];
  },
  federalAdjustedGrossIncome: number,
  params: Fields,
): number {
  if (adults.length !== (filingStatus === "married-filing-jointly" ? 2 : 1))
    throw new CoverageError("adults", "Schedule 5 requires each filing adult");
  const agi = Math.round(federalAdjustedGrossIncome);
  const tier = table(params, "income-through-exclusive").findIndex(limit => agi < limit);
  if (tier < 0) return 0;
  const age = number(params, "minimum-age", "years");
  if (!adults.some(adult => adult.age >= age)) return 0;
  const months = number(params, "minimum-residency-months", "months");
  const days = number(params, "incarceration-days-disqualify-at", "days");
  // IC 6-3-3-9(b)(3), (c): either spouse supplies the age qualification; the claimant meets the other tests.
  // Missing answers can only move the award up. Compare the two attainable
  // endpoints, since residence also chooses Table A independently of incarceration.
  function award(eligible: boolean) {
    const resident = ({ inElderlyClaim: f }: (typeof adults)[number]) =>
      f?.residentMonths === undefined ? eligible : f.residentMonths >= months;
    const claimant = adults.some(
      a => resident(a) && (a.inElderlyClaim?.prisonDays === undefined ? eligible : a.inElderlyClaim.prisonDays < days),
    );
    if (!claimant) return 0;
    const both = filingStatus === "married-filing-jointly" && adults.every(a => a.age >= age && resident(a));
    const value = table(params, both ? "joint-both-elderly" : "one-elderly")[tier];
    if (value === undefined) throw new CoverageError("in-elderly", "Missing award for the applicable income tier");
    return value;
  }
  const low = award(false);
  if (low !== award(true)) {
    const unknown = adults.find(
      a =>
        a.inElderlyClaim?.residentMonths === undefined ||
        (a.inElderlyClaim.residentMonths >= months && a.inElderlyClaim.prisonDays === undefined),
    );
    throw new CoverageError(
      unknown?.id + ".inElderlyClaim",
      "Schedule 5 requires residence and incarceration to determine the household credit (#696)",
    );
  }
  return low;
}

export const indianaCredits: CreditRegistry = {
  "in-unified-elderly-credit": {
    order: 100,
    scope: "filing-unit",
    calculate: ({ input }, { params }) => {
      return { amount: indianaUnifiedElderlyCredit(input.filingUnit, federalLines(input).adjustedGrossIncome, params) };
    },
  },
  "in-lake-residential-credit": {
    order: 100,
    scope: "filing-unit",
    calculate: ({ input }) => {
      if (!input.jurisdictionInputs.inLakeResidentialCreditClaimed) return { amount: 0 };
      if (input.base.filingStatus === "married-filing-separately")
        throw new CoverageError(
          "in-lake-county",
          "Separate-return Lake County Worksheets C and D are outside coverage (#680)",
        );
      const amount = input.base.returnLines.lakeResidentialCredit;
      if (amount === undefined)
        throw new CoverageError("lakeResidentialCredit", "Requires the Lake County housing worksheet");
      return { amount };
    },
  },
};
