import materiality from "../../../../../../../data/us/materiality.json" with { type: "json" };
import type { WorkerWageBases } from "../../../../../contracts/stages.ts";
import type { Fields } from "../../../../federal/parameters.ts";
import { roundProduct, roundShare } from "../../../federal-deduction/rounding.ts";
import { paDependents, paRetirementCompensation, paUnknownRelief } from "../../../local-income.ts";
import {
  CoverageError,
  federalEitcCredit,
  federalLines,
  number,
  positive,
  qualifyingChildren,
  regularLiability,
  rows,
} from "../../shared.ts";
import type { CreditComponentDefinition, CreditInput, CreditRegistry } from "../../types.ts";
import {
  claimed,
  extendedEitc,
  massachusettsLowIncome,
  newJerseyEitcBase,
  roundedPercentOf,
  statusSuffix,
} from "./common.ts";
import { fairnessIncome } from "./seniors.ts";

/** State forms enter the shared percentage result in whole dollars; RI retains its existing cent precision. */
const wholeDollarFederalEitc: CreditComponentDefinition = {
  order: 100,
  scope: "filing-unit",
  calculate: ({ input }, { params }) => ({
    amount: roundedPercentOf(
      federalLines(input).earnedIncomeCredit,
      number(params, "federal-credit-percent", "percent"),
    ),
  }),
};

/** Sum signed payroll components in decimal units, then round the nonnegative PA form entry once. */
function paFormEntry(amounts: number[]): number {
  const terms = amounts.map(amount => {
    const [coefficient, exponent = "0"] = amount.toString().split("e");
    const [whole, decimals = ""] = coefficient.split(".");
    return { digits: BigInt(whole + decimals), places: decimals.length - Number(exponent) };
  });
  const places = Math.max(0, ...terms.map(term => term.places));
  const scale = 10n ** BigInt(places);
  const total = terms.reduce((sum, term) => sum + term.digits * 10n ** BigInt(places - term.places), 0n);
  return Number((total + scale / 2n) / scale);
}

/** PA taxable compensation excludes Section 125 premiums and includes traditional deferrals. */
function paCompensation(input: CreditInput, workers: readonly WorkerWageBases[]): number {
  const retirement =
    workers.length === input.workers.length && input.base.returnLines.paTaxableRetirement !== undefined
      ? [input.base.returnLines.paTaxableRetirement]
      : input.filingUnit.adults
          .filter(a => workers.some(w => w.workerId === a.id))
          .map(a => paRetirementCompensation(a, input.jurisdictionInputs));
  return paFormEntry([
    ...workers.flatMap(worker => [worker.grossAnnualWages, -worker.section125Reduction]),
    ...retirement,
  ]);
}

function paEligibilityColumn(input: CreditInput, workers: readonly WorkerWageBases[]): number {
  return paCompensation(input, workers) + paFormEntry(workers.map(worker => worker.section125Reduction));
}

function paForgiveness(input: CreditInput, params: Fields, dependents: number): number {
  const married = input.filingUnit.filingStatus === "married-filing-jointly";
  const cap =
    number(params, married ? "married-full-income-cap" : "unmarried-full-income-cap", "USD/year") +
    dependents * number(params, "per-dependent-child", "USD/year");
  // Schedule SP uses one column on a joint return and separate spouse columns on split returns.
  // Older standalone split lines may supply only the combined retirement addition.
  const filedOnly =
    input.base.returnLines.paTaxableRetirement &&
    !input.filingUnit.adults.some(a => paRetirementCompensation(a, input.jurisdictionInputs));
  const eligibility =
    input.base.filingStatus === "married-filing-separately"
      ? input.workers.reduce((sum, worker) => sum + paEligibilityColumn(input, [worker]), 0) +
        (filedOnly ? Math.round(input.base.returnLines.paTaxableRetirement) : 0)
      : paEligibilityColumn(input, input.workers);
  const steps = Math.ceil(Math.max(0, eligibility - cap) / positive(params, "phaseout-step", "USD/year"));
  const percent = Math.max(0, 100 - steps * number(params, "reduction-per-step", "percent"));
  return roundedPercentOf(paClaimantTax(input, percent), percent);
}

/** The return's tax less the share of anyone who is another taxpayer's dependent and so not a claimant. */
function paClaimantTax(input: CreditInput, percent: number): number {
  const tax = input.schedule.taxBeforeCredits;
  const { known, unknown } = paDependents(input.filingUnit.adults.filter(a => input.base.adultIds.includes(a.id)));
  if (!tax || !percent || !(known.length || unknown.length)) return tax;
  const pay = (adults: typeof known) =>
    adults.reduce(
      (sum, a) =>
        sum +
        paCompensation(
          input,
          input.workers.filter(w => w.workerId === a.id),
        ),
      0,
    );
  const without = (adults: typeof known) => {
    if (adults.length === input.base.adultIds.length) return 0;
    const total = paCompensation(input, input.workers);
    // A joint return can report retirement income without saying which spouse received it.
    const unassigned = Math.max(0, total - pay(input.filingUnit.adults));
    if (adults.length && roundShare(tax * unassigned, percent, total * 100) > materiality.annualTaxUsd)
      throw new CoverageError("paPension", "Identify which spouse received the taxable retirement income (#909)");
    return adults.length ? roundShare(tax, Math.max(0, total - pay(adults)), total) : tax;
  };
  const claimed = without(known);
  const atStake = roundedPercentOf(claimed - without([...known, ...unknown]), percent);
  if (atStake && Math.max(atStake, paUnknownRelief(input)) > materiality.annualTaxUsd)
    throw new CoverageError(
      "claimableAsDependent",
      "Confirm federal dependency separately from the Ohio exemption (#664)",
    );
  return claimed;
}

export const incomeCredits: CreditRegistry = {
  "ct-personal-tax-credit": {
    order: 10,
    scope: "state-unit",
    calculate: ({ input }, { params }) => {
      const income = Math.round(input.base.adjustedGrossIncome);
      const table = rows(params["fraction-table"], "fraction-table");
      const band = table.find(
        row => income > number(row, "agi-over", "USD/year") && income <= number(row, "agi-through", "USD/year"),
      );
      return {
        amount: roundProduct(
          regularLiability(input),
          band ? number(band, "rate", "fraction") : number(params, "over-last-through-fraction", "fraction"),
        ),
        liabilityLimit: regularLiability(input),
      };
    },
  },
  "ct-earned-income": {
    order: 100,
    scope: "filing-unit",
    calculate: (environment, { params }) => ({
      amount:
        federalLines(environment.input).earnedIncomeCredit > 0
          ? roundedPercentOf(
              federalLines(environment.input).earnedIncomeCredit,
              number(params, "federal-credit-percent", "percent"),
            ) +
            (qualifyingChildren(environment.input).some(child => child.eligibleSsn)
              ? number(params, "additional-with-one-or-more-qualifying-child", "USD/year")
              : 0)
          : 0,
    }),
  },
  "ma-low-income": {
    order: 10,
    scope: "state-unit",
    calculate: ({ input }, { params }) => {
      return massachusettsLowIncome(input, params);
    },
  },
  "ma-earned-income": wholeDollarFederalEitc,
  "ma-child-family": {
    order: 110,
    scope: "filing-unit",
    calculate: ({ input }, { params }) => ({
      amount:
        input.base.filingStatus === "married-filing-separately"
          ? 0
          : input.filingUnit.dependents.filter(
              d =>
                claimed(d) &&
                d.age < number(params, "child-age-under", "years") &&
                (d.monthsInHome >= number(params, "child-residence-minimum-months", "months") ||
                  d.age === number(params, "birth-year-age", "years")),
            ).length * number(params, "per-qualifying-person", "USD/year"),
    }),
  },
  "me-earned-income": {
    order: 100,
    scope: "filing-unit",
    calculate: (environment, { params, program }) => ({
      amount: roundedPercentOf(
        extendedEitc(environment, params, {
          adultItin: true,
          childItin: true,
          expandedAge: true,
          noMaximumAge: program === "me-earned-income-v2",
        }),
        number(
          params,
          qualifyingChildren(environment.input).length ? "federal-percent-with-children" : "federal-percent-childless",
          "percent",
        ),
      ),
    }),
  },
  "me-dependent-credit": {
    order: 110,
    scope: "filing-unit",
    calculate: ({ input }, { params }) => {
      const full = input.filingUnit.dependents
        .filter(claimed)
        .reduce(
          (sum, d) =>
            sum +
            number(params, "per-dependent", "USD/year") *
              (d.age < number(params, "qualifying-age-under", "years")
                ? number(params, "under-six-multiplier", "multiplier")
                : 1),
          0,
        );
      const steps = Math.ceil(
        Math.max(
          0,
          Math.round(input.base.adjustedGrossIncome) - number(params, `phaseout-${statusSuffix(input)}`, "USD/year"),
        ) / positive(params, "phaseout-step", "USD/year"),
      );
      return { amount: Math.max(0, full - steps * number(params, "reduction-per-step", "USD/year")) };
    },
  },
  "me-sales-fairness": {
    order: 120,
    scope: "filing-unit",
    calculate: (environment, { params }) => {
      const { input } = environment;
      if (input.base.filingStatus === "married-filing-separately") return { amount: 0 };
      const income = fairnessIncome(environment);
      const row = rows(params["income-table"], "income-table").find(
        row => income <= number(row, "income-through", "USD/year"),
      );
      if (!row) return { amount: 0 };
      const dependents = input.filingUnit.dependents.filter(claimed).length;
      const columns = rows(params["dependent-columns"], "dependent-columns");
      const column = columns.findLastIndex(c => dependents >= number(c, "from", "count"));
      const amounts = row.amounts;
      if (!Array.isArray(amounts) || column < 0 || !amounts[column])
        throw new CoverageError("amounts", "Missing sales fairness dependent column");
      return { amount: number({ selected: amounts[column] }, "selected", "USD/year") };
    },
  },
  "nj-earned-income": {
    order: 100,
    scope: "filing-unit",
    calculate: (environment, { params }) => ({
      amount: roundedPercentOf(
        newJerseyEitcBase(environment, params),
        number(params, "federal-credit-percent", "percent"),
      ),
    }),
  },
  "nj-child-credit": {
    order: 110,
    scope: "filing-unit",
    calculate: ({ input }, { params }) => {
      if (input.base.filingStatus === "married-filing-separately") return { amount: 0 };
      const income = Math.round(input.base.taxableIncome);
      if (income > number(params, "taxable-income-cap", "USD/year")) return { amount: 0 };
      const band = rows(params["credit-bands-through"], "credit-bands-through").find(
        row => income <= number(row, "through", "USD/year"),
      );
      if (!band) throw new CoverageError("credit-bands-through", "Missing child credit band");
      const children = input.filingUnit.dependents.filter(
        d => claimed(d) && d.age <= number(params, "age-at-most", "years"),
      );
      return { amount: children.length * number(band, "credit", "USD/year") };
    },
  },
  "pa-tax-forgiveness": {
    order: 20,
    scope: "state-unit",
    calculate: ({ input }, { params }) => {
      const count = input.filingUnit.dependents.filter(
        d => claimed(d) && d.relationship !== "other" && d.relationship !== "sibling",
      ).length;
      return { amount: paForgiveness(input, params, count) };
    },
  },
  "pa-tax-forgiveness-relationships": {
    order: 20,
    scope: "state-unit",
    calculate: ({ input }, { params }) => {
      const allowed = params["qualifying-relationships"];
      if (!Array.isArray(allowed) || !allowed.every(key => typeof key === "string"))
        throw new CoverageError("qualifying-relationships", "Schedule SP requires a relationship list");
      let confirmed = 0;
      let possible = 0;
      const details = input.filingUnit.paDescendantRelationships;
      for (const d of input.filingUnit.dependents.filter(claimed)) {
        const detail = details && Object.hasOwn(details, d.id) ? details[d.id] : undefined;
        const keys =
          d.relationship !== "descendant" ? [d.relationship] : detail ? [detail] : ["grandchild", "other-descendant"];
        if (keys.every(key => allowed.includes(key))) confirmed++;
        if (keys.some(key => allowed.includes(key))) possible++;
      }
      const amount = paForgiveness(input, params, confirmed);
      if (possible !== confirmed && paForgiveness(input, params, possible) !== amount)
        throw new CoverageError("paDescendantRelationships", "Schedule SP needs the claimed descendant's relationship");
      return { amount };
    },
  },
  "pa-working-pennsylvanians": {
    ...wholeDollarFederalEitc,
    scope: "state-unit",
    calculate: (environment, program) => {
      const { input } = environment;
      if (input.base.filingStatus === "married-filing-separately") {
        // With one flat rate and the same forgiveness percentage, the larger PA compensation base has the
        // greater tax otherwise due. Use the first federal adult when the taxable bases tie.
        const claimant = input.workers.reduce((best, worker) => {
          const difference = paCompensation(input, [worker]) - paCompensation(input, [best]);
          return difference > 0 || (difference === 0 && worker.workerId === input.filingUnit.adults[0].id)
            ? worker
            : best;
        });
        if (!input.base.adultIds.includes(claimant.workerId)) return { amount: 0 };
      }
      return wholeDollarFederalEitc.calculate(environment, program);
    },
  },
  "ri-earned-income": federalEitcCredit,
};
