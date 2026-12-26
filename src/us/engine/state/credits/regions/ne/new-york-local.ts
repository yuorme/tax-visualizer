import { type FilingUnit, federallyClaimable } from "../../../../../contracts/household.ts";
import type { AppliedCredit, StateIncomeTax } from "../../../../../contracts/stages.ts";
import { type Fields, rows } from "../../../../federal/parameters.ts";
import { taxableBenefitTotal } from "../../../../federal/seniors.ts";
import { decimalSum } from "../../../../wage-arithmetic.ts";
import { roundProduct, roundShare } from "../../../federal-deduction/rounding.ts";
import { missingNyPayments, unresolvedPension } from "../../../northeast.ts";
import { nyTable, schoolReduction } from "../../../ny-tables.ts";
import { combineEvidence } from "../../evidence.ts";
import { CoverageError, claimedDependents, federalLines, group, number, upperRow } from "../../shared.ts";
import type { CreditInput } from "../../types.ts";
import { defaultLocal, wageLocalTax } from "../local.ts";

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
  // Line 69 never changes withholding or an election. Even the smaller
  // weighted fixed credit alone exceeds the annual materiality limit.
  if (unknown && !input.jurisdictionInputs.visitorDefaults?.has("annualQualifyingPension"))
    throw new CoverageError(schoolGap.path, schoolGap.reason);
  const fixed = eligible && agi <= limit ? number(schedule, "fixed", "USD/year") : 0;
  const band = brackets.findLast(row => income > number(row, "from", "USD/year"));
  const tax =
    (input.jurisdictionInputs.nyPensionTrial ? nyTable("city", input.base) : undefined) ??
    (band
      ? number(band, "base-tax", "USD/year") +
        roundProduct(income - number(band, "from", "USD/year"), number(band, "rate", "fraction"))
      : 0);
  const reduction = eligible ? schoolReduction(params, schedule, income) : 0;
  const householdCredit = Math.min(tax, household);
  const line54 = tax - householdCredit;
  const eic = cityEic(params, adjustedGrossIncome, federalLines(input).earnedIncomeCredit);
  // IT-270 lines 6–11 subtract care and EIC, but neither school credit.
  // Filed IT-216 amounts are paid separately. Visitor care is deducted below.
  const elimination = roundShare(Math.max(0, line54 - care - eic), remaining, width);
  return { line54, householdCredit, bill: line54 - eic - elimination - reduction - fixed };
}

/** Price the city and Yonkers returns of this household on each candidate, including the preliminary
 * Schedule A payment, and weight them by residents. Wages and pensions share one set of brackets. */
export function newYorkLocal(
  input: CreditInput,
  credits: readonly AppliedCredit[],
  cityCare = 0,
): Pick<StateIncomeTax, "returnLines" | "localSupplement" | "localCredits"> | undefined {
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
  // A standalone credit call lacks a repriced base. Filed and household trials price both cities.
  if (!base.nyRetirementCompared && !facts.nyPensionTrial && base.taxableIncome && pension > 0) {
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
  const {
    line54,
    householdCredit,
    bill: beforeCare,
  } = cityBill(input, params, cityCare + (credits.find(c => c.programId === nycCare)?.amount ?? 0));
  const bill = beforeCare - cityCare;
  const count = residents("nyc-resident");
  const yonkersCount = residents("yonkers-resident");
  const weighted = (nyc: number) => (nyc * count + yonkers * yonkersCount) / total.value;
  const share = (dollars: number) => (dollars * count) / total.value;
  const refund = share(Math.max(0, -bill));
  const refundable = "nyc-refundable-credits";
  return {
    returnLines: {
      countyIncomeTax: wageLocalTax(facts, input.workers).county,
      // Ordinary withholding on Schedule A precedes IT-201 refundable credits.
      nyCityPayment: weighted(line54),
      cityIncomeTax: weighted(Math.max(0, bill)),
    },
    // The refundable credits cancel tax first. The supplement below carries the rest.
    localCredits: {
      "city-income": [
        { programId: "nyc-household-credit", refundable: false, amount: share(householdCredit) },
        { programId: refundable, refundable: true, amount: share(line54 - Math.max(0, bill)) },
      ],
    },
    // A resident's net refund is a separate signed line, never a smaller Schedule A payment.
    ...(refund && {
      localSupplement: {
        programId: refundable,
        refundable: true,
        amount: refund,
        evidence: combineEvidence([rule.evidence, total.evidence]),
      },
    }),
  };
}

export function newYorkLocalAssumptions(facts: CreditInput["jurisdictionInputs"]) {
  if (!defaultLocal(facts.cityEffectivePercentOfGross)) return;
  const care = facts.visitorDefaults?.has("nycCareResidence")
    ? "We include the child care credit (IT-216) only in the New York City share."
    : "We count the full NYC child care credit (IT-216) in state credits.";
  return {
    "city-income": `We weight New York City tax after credits and the Yonkers surcharge by each city’s share of state residents. Any NYC refund reduces your total separately. ${care}`,
  };
}
