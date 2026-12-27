import { federallyClaimable } from "../../../../../contracts/household.ts";
import type { WorkerWageBases } from "../../../../../contracts/stages.ts";
import type { Fields } from "../../../../federal/parameters.ts";
import { decimalSum } from "../../../../wage-arithmetic.ts";
import { roundProduct, roundShare } from "../../../federal-deduction/rounding.ts";
import {
  paDependencyUnknown,
  paExcludedCare,
  paFormEntry,
  paPhiladelphia,
  paRetirementCompensation,
  paSpBenefits,
} from "../../../local-income.ts";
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
import type { CreditComponentDefinition, CreditEnvironment, CreditInput, CreditRegistry } from "../../types.ts";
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

/** PA taxable compensation excludes Section 125 premiums and includes traditional deferrals. */
function paCompensation(input: CreditInput, workers: readonly WorkerWageBases[], filed?: number): number {
  const retirement =
    filed !== undefined
      ? [filed]
      : input.filingUnit.adults
          .filter(a => workers.some(w => w.workerId === a.id))
          .map(a => paRetirementCompensation(a, input.jurisdictionInputs));
  return paFormEntry([
    ...workers.flatMap(worker => [worker.grossAnnualWages, -worker.section125Reduction]),
    ...retirement,
  ]);
}

export function paForgiveness(input: CreditInput, params: Fields, dependents: number, care: number): number {
  const married = input.filingUnit.filingStatus === "married-filing-jointly";
  const cap =
    number(params, married ? "married-full-income-cap" : "unmarried-full-income-cap", "USD/year") +
    dependents * number(params, "per-dependent-child", "USD/year");
  const { base, workers, filingUnit, jurisdictionInputs } = input;
  const filed = base.returnLines.paTaxableRetirement ?? 0;
  const total = paCompensation(input, workers, filed);
  // A split base carries both the combined retirement line and this spouse's own addition.
  // Older standalone lines carry only the combined amount.
  const separate = base.filingStatus === "married-filing-separately";
  const pay = separate
    ? workers.reduce((sum, w) => {
        const pension = base.adultIds.includes(w.workerId) ? base.additions : decimalSum(filed, -base.additions);
        return sum + paCompensation(input, [w], pension);
      }, 0)
    : total;
  const eligibility = pay + paSpBenefits(workers, care, separate);
  const steps = Math.ceil(Math.max(0, eligibility - cap) / positive(params, "phaseout-step", "USD/year"));
  const percent = Math.max(0, 100 - steps * number(params, "reduction-per-step", "percent"));
  const tax = input.schedule.taxBeforeCredits;
  const full = roundedPercentOf(tax, percent);
  const adults = filingUnit.adults.filter(a => base.adultIds.includes(a.id));
  if (!full || adults.every(federallyClaimable)) return 0;
  const unknown = adults.find(paDependencyUnknown);
  const dependent = adults.find(federallyClaimable);
  const excluded = dependent ?? unknown;
  if (!excluded) return full;
  const question = () => new CoverageError("claimableAsDependent", "Confirm federal dependency for Schedule SP (#664)");
  const spouse = adults.find(a => a !== excluded);
  if (!spouse || adults.every(paDependencyUnknown)) throw question();

  // On a joint return remove the nonclaimant's share before rounding the award.
  const own = workers.filter(w => w.workerId === excluded.id);
  const award = (pension: number) =>
    roundedPercentOf(roundShare(tax, Math.max(0, total - paCompensation(input, own, pension)), total), percent);
  const saved = paRetirementCompensation(excluded, jurisdictionInputs);
  let low = saved;
  let high = saved;
  if (decimalSum(saved, paRetirementCompensation(spouse, jurisdictionInputs)) !== filed) {
    // If the receipts cannot explain the filed line, allow either spouse the entire amount.
    const first = excluded.annualQualifyingPension ?? 0;
    const second = spouse.annualQualifyingPension ?? 0;
    const bounded = decimalSum(first, second) >= filed;
    low = bounded ? Math.max(0, decimalSum(filed, -second)) : 0;
    high = bounded ? Math.min(first, filed) : filed;
  }
  // The award is monotone in the excluded amount. Equal rounded endpoints settle every allocation.
  const maximum = award(low);
  const minimum = award(high);
  // An unknown spouse can either lose their own share or, beside a dependent, lose the entire award.
  if (unknown && (dependent ? maximum > 0 : minimum !== full)) throw question();
  if (maximum !== minimum)
    throw new CoverageError("paPension", "Identify which spouse received the taxable retirement income (#909)");
  return maximum;
}

// Only these two awards vary with funding here. Keep the direct Philadelphia
// withholding and UC assumption separate. A split return still has one petition per worker.
function paAward(env: CreditEnvironment, params: Fields, dependents: number) {
  const { input } = env;
  const care = paExcludedCare(input);
  if (!care) return paForgiveness(input, params, dependents, 0);
  const city = input.jurisdictionInputs.cityEffectivePercentOfGross;
  const others = env.selectedUnits?.filter(unit => unit.base.unitId !== input.base.unitId) ?? [];
  function relief(setAside: number) {
    const amount = paForgiveness(input, params, dependents, setAside);
    let forgiveness = amount;
    for (const { base, schedule } of others)
      forgiveness += paForgiveness({ ...input, base, schedule }, params, dependents, setAside);
    if (city.status === "available" && city.origin === "Default") {
      const { refund, refundGap } = paPhiladelphia(input, setAside);
      if (refundGap) throw new CoverageError(refundGap.path, refundGap.reason);
      return { amount, forgiveness, refund };
    }
    return { amount, forgiveness, refund: 0 };
  }
  const employee = relief(care);
  if (
    input.federalCareSource === "household" &&
    input.jurisdictionInputs.visitorDefaults?.has("excludedDependentCareBenefits")
  )
    return employee.amount;
  const employer = relief(0);
  if (employee.forgiveness !== employer.forgiveness || employee.refund !== employer.refund)
    throw new CoverageError(
      "excludedDependentCareBenefits",
      "Pennsylvania tax forgiveness or the Philadelphia Wage Tax refund depends on who paid for dependent care. The calculator cannot distinguish payroll deductions from employer payments (original report #1154). See https://github.com/yuorme/tax-visualizer/issues/700",
    );
  return employee.amount;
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
    calculate: (env, { params }) => {
      const count = env.input.filingUnit.dependents.filter(
        d => claimed(d) && d.relationship !== "other" && d.relationship !== "sibling",
      ).length;
      return { amount: paAward(env, params, count) };
    },
  },
  "pa-tax-forgiveness-relationships": {
    order: 20,
    scope: "state-unit",
    calculate: (env, { params }) => {
      const { input } = env;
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
      const amount = paAward(env, params, confirmed);
      if (possible !== confirmed && paAward(env, params, possible) !== amount)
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
