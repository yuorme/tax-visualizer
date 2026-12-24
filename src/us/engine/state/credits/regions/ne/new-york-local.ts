import materiality from "../../../../../../../data/us/materiality.json" with { type: "json" };
import { type FilingUnit, federallyClaimable } from "../../../../../contracts/household.ts";
import type { AppliedCredit, JurisdictionInputs, StateIncomeTax } from "../../../../../contracts/stages.ts";
import type { Covered } from "../../../../../contracts/values.ts";
import { type Fields, rows } from "../../../../federal/parameters.ts";
import { taxableBenefitTotal } from "../../../../federal/seniors.ts";
import type { ScoredElection } from "../../../../household/elections.ts";
import { decimalSum } from "../../../../wage-arithmetic.ts";
import { roundProduct, roundShare } from "../../../federal-deduction/rounding.ts";
import { missingNyPayments, unresolvedPension } from "../../../northeast.ts";
import { combineEvidence } from "../../evidence.ts";
import { CoverageError, claimedDependents, federalLines, group, number, upperRow } from "../../shared.ts";
import type { CreditInput } from "../../types.ts";
import { wageLocalTax } from "../local.ts";

const nycCare = "nyc-dependent-care-inventory";

const schoolGap = {
  path: "annualQualifyingPension",
  reason:
    "New York’s total is unavailable because the IRA or individual retirement annuity share of the pension could change eligibility for the NYC school credit (#696).",
};

// IT-201 line 69 excludes line 9 distributions, including amounts NY later
// excludes on line 29. Identified government and employer disability pay still count.
function possibleDistributions(adults: FilingUnit["adults"]) {
  return decimalSum(
    ...adults.map(a => {
      if (a.nyPension === "exempt" || a.nyPension === "railroad" || a.nyPension === "military") return 0;
      const disability = Math.max(a.nyDisabilityPay ?? 0, a.disabilityLine1h ?? 0, a.nyDisabilityLine5 ?? 0);
      return Math.max(0, decimalSum(a.annualQualifyingPension ?? 0, -(a.nyExemptPension ?? 0), -disability));
    }),
  );
}

type SchoolFacts = JurisdictionInputs & { nyFixedCredit?: boolean };

// There are exactly two line 69 outcomes. Compare the actual winning totals,
// including any change in Schedule A, only when the income test straddles the limit.
export function priceNySchoolCredit(
  facts: JurisdictionInputs,
  price: (inputs: SchoolFacts) => Covered<ScoredElection>,
  shownScore: number | undefined,
) {
  const allowed = price({ ...facts, nyFixedCredit: true });
  if (allowed.status === "incomplete" || !allowed.value.stateTaxes[0].returnLines.nyFixedCreditUnknown) return allowed;
  const denied = price({ ...facts, nyFixedCredit: false });
  if (denied.status === "incomplete") return denied;
  // The outer pension comparison already checks every allowed result. A small
  // denial and a small pension change can together exceed the annual limit.
  if (Math.abs(decimalSum(denied.value.score, -(shownScore ?? allowed.value.score))) > materiality.annualTaxUsd)
    return { status: "incomplete" as const, gaps: [schoolGap] };
  return allowed;
}

// IT-215 Worksheet C keeps the federal award but looks up the rate at each NY AGI.
function cityEic(params: Fields, nyAgi: number, federal: number) {
  if (!federal) return 0;
  const row = rows(params["eic-rates"], "eic-rates").findLast(r => !r.from || nyAgi >= number(r, "from", "USD/year"));
  if (!row) throw new CoverageError("eic-rates", "Missing NYC earned income credit rate");
  const scale = 10 ** number(params, "eic-decimals", "count");
  const reduction = row["excess-over"]
    ? roundProduct((nyAgi - number(row, "excess-over", "USD/year")) * scale, number(params, "eic-step", "fraction"))
    : 0;
  return roundShare(federal, roundProduct(scale, number(row, "rate", "fraction")) - reduction, scale);
}

// IT-201 lines 47–54 and 69–70a for a full-year resident, at the IT-2105-I p. 8 rates.
// The school, earned income and elimination credits are refundable, so the bill can be negative.
function cityBill(input: CreditInput, params: Fields, care: number) {
  const status = input.base.filingStatus === "married-filing-separately" ? "single" : input.base.filingStatus;
  const { taxableIncome: income, adjustedGrossIncome } = input.base;
  const schedule = group(params[status], status);
  const brackets = rows(schedule.brackets, "brackets");
  const threshold = number(brackets[1], "from", "USD/year");
  const agi = Math.round(federalLines(input).adjustedGrossIncome);
  const eligible = !input.filingUnit.adults.some(federallyClaimable);
  // IT-201 line 48 uses the return's federal AGI.
  const single = status === "single";
  const row = eligible && upperRow(params, single ? "household-single" : "household-joint-head", agi);
  const dependents = claimedDependents(input).length;
  const people = single ? 1 : input.filingUnit.adults.length + dependents;
  const household = row ? people * number(row, "amount", "USD/year") : 0;
  // IT-270 lines 1–5. No investment income or pass-through credits in the visitor inputs.
  const table = status === "married-filing-jointly" ? "elimination-joint" : "elimination-other";
  const limits = rows(params[table], table);
  const width = number(params, "elimination-width", "USD/year");
  const remaining = dependents
    ? Math.max(
        0,
        width - Math.max(0, agi - number(limits[Math.min(dependents, limits.length) - 1], "threshold", "USD/year")),
      )
    : 0;
  const limit = number(params, "fixed-through", "USD/year");
  const unknown = eligible && agi > limit && agi - Math.round(possibleDistributions(input.filingUnit.adults)) <= limit;
  const { nyFixedCredit }: SchoolFacts = input.jurisdictionInputs;
  // A standalone filed calculation has no further federal election to price.
  if (unknown && nyFixedCredit === undefined) throw new CoverageError(schoolGap.path, schoolGap.reason);
  const fixed = eligible && (agi <= limit || (unknown && nyFixedCredit)) ? number(schedule, "fixed", "USD/year") : 0;
  const band = brackets.findLast(row => income > number(row, "from", "USD/year"));
  const tax = band
    ? number(band, "base-tax", "USD/year") +
      roundProduct(income - number(band, "from", "USD/year"), number(band, "rate", "fraction"))
    : 0;
  const reduction =
    !eligible || income > number(params, "reduction-through", "USD/year")
      ? 0
      : income <= threshold
        ? roundProduct(income, number(params, "first-reduction", "fraction"))
        : number(schedule, "reduction-base", "USD/year") +
          roundProduct(income - threshold, number(params, "excess-reduction", "fraction"));
  const line54 = Math.max(0, tax - household);
  const eic = cityEic(params, adjustedGrossIncome, federalLines(input).earnedIncomeCredit);
  // IT-270 lines 6–11 subtract care and EIC, but neither school credit.
  // Care itself is already paid through the separate IT-216 ledger.
  const elimination = roundShare(Math.max(0, line54 - care - eic), remaining, width);
  return { bill: line54 - eic - elimination - reduction - fixed, unknown };
}

/** Price the city and Yonkers returns of this household on each candidate, including the preliminary
 * Schedule A payment, and weight them by residents. Wages and pensions share one set of brackets. */
export function newYorkLocal(
  input: CreditInput,
  credits: readonly AppliedCredit[],
): Pick<StateIncomeTax, "returnLines" | "localSupplement" | "localAssumptions"> | undefined {
  const { base, data, jurisdictionInputs: facts, filingUnit } = input;
  const city = facts.cityEffectivePercentOfGross;
  if (city.status !== "available" || city.origin !== "Default") return;
  const set = data.incomeTax.base;
  const rule = set.status === "available" && set.programs.find(p => p.program === "ny-resident-base-v2");
  if (!rule) return;
  // NY subtractions are lines 26, 27, 29 and the coordinated disability exclusion.
  const pension =
    Math.round(decimalSum(...filingUnit.adults.map(a => a.annualQualifyingPension ?? 0))) -
    (base.subtractions - Math.round(taxableBenefitTotal(filingUnit)));
  // Filed base trials compare NY liability alone. Household trials always pass
  // an explicit school election and already include the local payment in their score.
  const { nyFixedCredit }: SchoolFacts = facts;
  if (nyFixedCredit === undefined && base.taxableIncome && pension > 0) {
    if (unresolvedPension(filingUnit, facts, "nyPension"))
      throw new CoverageError("nyPension", "Classify each pension for New York local retirement tax (#696)");
    if (facts.northeastClaimBound && missingNyPayments(filingUnit, facts, number(rule.params, "pension-age", "years")))
      throw new CoverageError("nyAfterBirthday", "Enter payment timing for New York local retirement tax (#696)");
  }
  const params = group(rule.params["ny-resident-local-v1"], "ny-resident-local-v1");
  // IT-201 line 55, worksheet a–m. Yonkers residents get no NYC credits.
  const offsets = credits.reduce((sum, c) => (c.programId === nycCare ? sum : sum + c.amount), 0);
  const yonkers = roundProduct(
    Math.max(0, input.schedule.taxBeforeCredits - offsets),
    number(params, "yonkers", "fraction"),
  );
  const population = data.localIncome.status === "available" ? data.localIncome.population : undefined;
  if (population?.stateTotal.status !== "available" || !population.stateTotal.value)
    throw new CoverageError("localIncome.population", "Missing New York population");
  const total = population.stateTotal;
  const residents = (id: string) => {
    let count = 0;
    for (const area of population.areas) {
      if (!area.levies.some(levy => levy.id === id)) continue;
      if (area.residents.status !== "available") throw new CoverageError(id, "Missing resident weight");
      count += area.residents.value;
    }
    if (!count) throw new CoverageError(id, "Missing resident levy");
    return count;
  };
  const { bill, unknown } = cityBill(input, params, credits.find(c => c.programId === nycCare)?.amount ?? 0);
  const count = residents("nyc-resident");
  const refund = (Math.max(0, -bill) * count) / total.value;
  return {
    returnLines: {
      ...(unknown && { nyFixedCreditUnknown: 1 }),
      countyIncomeTax: wageLocalTax(facts, input.workers).county,
      cityIncomeTax: (Math.max(0, bill) * count + yonkers * residents("yonkers-resident")) / total.value,
    },
    // A resident's net refund is a separate signed line, never a smaller Schedule A payment.
    ...(refund && {
      localSupplement: {
        programId: "nyc-refundable-credits",
        refundable: true,
        amount: refund,
        evidence: combineEvidence([rule.evidence, total.evidence]),
      },
    }),
    localAssumptions: {
      "city-income":
        "The percentage is a benchmark. We calculate New York City’s tax and credits and Yonkers’ surcharge on your New York income, then weight each by its share of New York residents. City credits above the tax are a separate refund in the total.",
    },
  };
}
