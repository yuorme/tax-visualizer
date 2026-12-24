import materiality from "../../../../../../../data/us/materiality.json" with { type: "json" };
import { type FilingUnit, federallyClaimable } from "../../../../../contracts/household.ts";
import type { AppliedCredit, JurisdictionInputs } from "../../../../../contracts/stages.ts";
import type { Covered } from "../../../../../contracts/values.ts";
import { type Fields, rows } from "../../../../federal/parameters.ts";
import { taxableBenefitTotal } from "../../../../federal/seniors.ts";
import type { ScoredElection } from "../../../../household/elections.ts";
import { decimalProduct, decimalSum } from "../../../../wage-arithmetic.ts";
import { roundProduct, roundShare } from "../../../federal-deduction/rounding.ts";
import { missingNyPayments, unresolvedPension } from "../../../northeast.ts";
import { calculateStateSchedule } from "../../../schedules/index.ts";
import { amount, CoverageError, claimedDependents, federalLines, group, number, upperRow } from "../../shared.ts";
import type { CreditInput } from "../../types.ts";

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

// IT-2105-I pp. 8 and 10. Line 69a uses city taxable income at each endpoint.
function cityIncrement(input: CreditInput, params: Fields, lower: CreditInput["base"], weight: number, care: number) {
  const status = input.base.filingStatus === "married-filing-separately" ? "single" : input.base.filingStatus;
  const schedule = group(params[status], status);
  const brackets = rows(schedule.brackets, "brackets");
  const threshold = number(brackets[1], "from", "USD/year");
  const agi = Math.round(federalLines(input).adjustedGrossIncome);
  const eligible = !input.filingUnit.adults.some(federallyClaimable);
  // IT-201 line 48 uses the return's federal AGI at both ends of the NY pension slice.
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
  const fixed = eligible && (agi <= limit || unknown) ? number(schedule, "fixed", "USD/year") : 0;
  const bill = ({ taxableIncome: income, adjustedGrossIncome }: CreditInput["base"]) => {
    if (!income) return 0;
    const band = brackets.findLast(row => income > number(row, "from", "USD/year"));
    if (!band) throw new CoverageError("ny-resident-local-v1", "Missing NYC tax bracket");
    const tax =
      number(band, "base-tax", "USD/year") +
      roundProduct(income - number(band, "from", "USD/year"), number(band, "rate", "fraction"));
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
    return Math.max(0, line54 - eic - elimination - reduction);
  };
  const full = bill(input.base);
  const partial = bill(lower);
  const allowed = Math.max(0, full - fixed) - Math.max(0, partial - fixed);
  const denied = full - partial;
  const { nyFixedCredit }: SchoolFacts = input.jurisdictionInputs;
  // A standalone filed calculation has no further federal election to price.
  if (unknown && nyFixedCredit === undefined && Math.abs(denied - allowed) * weight > materiality.annualTaxUsd)
    throw new CoverageError(schoolGap.path, schoolGap.reason);
  return { increment: unknown && nyFixedCredit === false ? denied : allowed, unknown };
}

/** Price the pension slice on each candidate, including the preliminary Schedule A payment.
 * The gross-wage benchmark already pays for the slice below it. */
export function newYorkLocal(input: CreditInput, credits: readonly AppliedCredit[]) {
  const { base, data, jurisdictionInputs: facts, filingUnit } = input;
  const city = facts.cityEffectivePercentOfGross;
  if (city.status !== "available" || city.origin !== "Default" || !base.taxableIncome) return;
  const grossPension = decimalSum(...filingUnit.adults.map(a => a.annualQualifyingPension ?? 0));
  if (!grossPension) return;
  // NY subtractions are lines 26, 27, 29 and the coordinated disability exclusion.
  const pension = Math.round(grossPension) - (base.subtractions - Math.round(taxableBenefitTotal(filingUnit)));
  if (pension <= 0) return;
  const set = data.incomeTax.base;
  const rule = set.status === "available" && set.programs.find(p => p.program === "ny-resident-base-v2");
  if (!rule) return;
  // Filed base trials compare NY liability alone. Household trials always pass
  // an explicit school election and already include the local payment in their score.
  const { nyFixedCredit }: SchoolFacts = facts;
  if (nyFixedCredit === undefined && unresolvedPension(filingUnit, facts, "nyPension"))
    throw new CoverageError("nyPension", "Classify each pension for New York local retirement tax (#696)");
  if (
    facts.northeastClaimBound &&
    nyFixedCredit === undefined &&
    missingNyPayments(filingUnit, facts, number(rule.params, "pension-age", "years"))
  )
    throw new CoverageError("nyAfterBirthday", "Enter payment timing for New York local retirement tax (#696)");
  const params = group(rule.params["ny-resident-local-v1"], "ny-resident-local-v1");
  const lower = {
    ...base,
    taxableIncome: Math.max(0, base.taxableIncome - pension),
    adjustedGrossIncome: base.adjustedGrossIncome - pension,
  };
  const schedule = calculateStateSchedule({ ...input, base: lower });
  if (schedule.status === "incomplete") throw new CoverageError(schedule.gaps[0].path, schedule.gaps[0].reason);
  // IT-201 line 55, worksheet a–m. The NYC care award is not a Yonkers offset.
  const offsets = credits.reduce(
    (sum, c) => (c.programId === "nyc-dependent-care-inventory" ? sum : sum + c.amount),
    0,
  );
  const surcharge = (tax: number) => roundProduct(Math.max(0, tax - offsets), number(params, "yonkers", "fraction"));
  const yonkers = surcharge(input.schedule.taxBeforeCredits) - surcharge(schedule.value.taxBeforeCredits);
  const population = data.localIncome.status === "available" ? data.localIncome.population : undefined;
  if (population?.stateTotal.status !== "available" || !population.stateTotal.value)
    throw new CoverageError("localIncome.population", "Missing New York population");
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
  const count = residents("nyc-resident");
  const care = credits.find(c => c.programId === "nyc-dependent-care-inventory")?.amount ?? 0;
  const nyc = cityIncrement(input, params, lower, count / population.stateTotal.value, care);
  const increment = (nyc.increment * count + yonkers * residents("yonkers-resident")) / population.stateTotal.value;
  const wages = decimalSum(...input.workers.map(w => w.grossAnnualWages));
  return {
    ...(nyc.unknown && { nyFixedCreditUnknown: 1 }),
    countyIncomeTax: decimalProduct(
      wages,
      amount(facts.countyEffectivePercentOfGross, "countyEffectivePercentOfGross"),
      0.01,
    ),
    cityIncomeTax: decimalSum(decimalProduct(wages, city.value, 0.01), increment),
  };
}
