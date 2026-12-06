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
  let eligible = 0;
  for (const adult of adults) {
    // IT-40 Schedule 5 and SC-40 ask whether the claimant turned 65 before January 1.
    if (adult.age < age) continue;
    const facts = adult.inElderlyClaim;
    if (!facts)
      throw new CoverageError(
        `${adult.id}.inElderlyClaim`,
        "Schedule 5 requires residence and incarceration for this senior (#672)",
      );
    if (
      facts.residentMonths >= number(params, "minimum-residency-months", "months") &&
      facts.prisonDays < number(params, "incarceration-days-disqualify-at", "days")
    )
      eligible++;
  }
  if (!eligible) return 0;
  const both = filingStatus === "married-filing-jointly" && eligible === adults.length;
  const award = table(params, both ? "joint-both-elderly" : "one-elderly")[tier];
  if (award === undefined) throw new CoverageError("in-elderly", "Missing award for the applicable income tier");
  return award;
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
      const amount = input.base.returnLines.lakeResidentialCredit;
      if (amount === undefined)
        throw new CoverageError("lakeResidentialCredit", "Requires the Lake County housing worksheet");
      return { amount };
    },
  },
};
