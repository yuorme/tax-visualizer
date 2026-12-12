import type { Fields } from "../../../../federal/parameters.ts";
import { roundProduct } from "../../../federal-deduction/rounding.ts";
import { checkClaimedCareRange } from "../../claimed-care.ts";
import { CoverageError, federalLines, number, percentage, requiredCredit } from "../../shared.ts";
import type { CreditComponentDefinition, CreditDefinition, CreditEnvironment, CreditInput } from "../../types.ts";
import { matchedCare } from "./care.ts";
import { dependents } from "./common.ts";

function dependentCount(input: CreditInput) {
  // A direct base calculation uses the legal default of all dependents on the primary column.
  return (
    input.base.returnLines.dependentCount ??
    (input.base.adultIds.includes(input.filingUnit.adults[0].id) ? dependents(input).length : 0)
  );
}

function personalCredit(adults: CreditInput["filingUnit"]["adults"], count: number, params: Fields) {
  return (
    (adults.length + count) * number(params, "per-person", "USD/year") +
    adults.filter(a => a.age >= number(params, "additional-age-minimum", "years")).length *
      number(params, "additional-age-credit", "USD/year")
  );
}

export const personal: CreditDefinition = {
  order: 10,
  scope: "state-unit",
  calculate: ({ input }, { params }) => ({
    amount: personalCredit(
      input.filingUnit.adults.filter(a => input.base.adultIds.includes(a.id)),
      dependentCount(input),
      params,
    ),
  }),
};

function columnPlan(env: CreditEnvironment, care: number, eitcParams?: Fields) {
  const { input, applied } = env;
  const balance = Math.max(0, input.schedule.taxBeforeCredits - requiredCredit(applied, "de-personal-credit-v1"));
  const federal = federalLines(input).earnedIncomeCredit;
  const nonref = eitcParams ? roundProduct(federal, percentage(eitcParams, "nonrefundable-federal-percent")) : 0;
  const refund = eitcParams ? roundProduct(federal, percentage(eitcParams, "refundable-federal-percent")) : 0;
  const eitc = (room: number) => Math.max(refund, Math.min(room, nonref));
  if (input.base.returnLines.separateOnOneReturn !== 1) {
    const used = Math.min(balance, care);
    return { care, receivesEitc: true, total: used + eitc(balance - used) };
  }
  const { combinedAdjustedGrossIncome, combinedDeduction } = input.base.returnLines;
  if (!Number.isFinite(combinedAdjustedGrossIncome) || !Number.isFinite(combinedDeduction))
    throw new CoverageError("base.returnLines", "Combined-separate EITC requires both income and deduction totals");
  const otherTaxable = Math.max(
    0,
    combinedAdjustedGrossIncome -
      input.base.adjustedGrossIncome -
      (combinedDeduction - input.base.deduction) -
      input.base.exemptions,
  );
  if (input.base.taxableIncome !== otherTaxable) {
    const lower = input.base.taxableIncome < otherTaxable;
    return { care: lower ? care : 0, receivesEitc: !lower, total: lower ? Math.min(balance, care) : eitc(balance) };
  }

  // Both columns have the same line 23 and schedule tax. Prefer the larger line 33 balance, then the primary.
  const set = input.data.incomeTax.credits;
  const p = set.status === "available" ? set.programs.find(p => p.program === "de-personal-credit-v1") : undefined;
  if (!p) throw new CoverageError("de-personal-credit-v1", "Personal credit is required before the EITC election");
  const own = input.filingUnit.adults.filter(a => input.base.adultIds.includes(a.id));
  const other = input.filingUnit.adults.filter(a => !input.base.adultIds.includes(a.id));
  const count = dependentCount(input);
  const ownBalance = Math.max(0, input.schedule.taxBeforeCredits - personalCredit(own, count, p.params));
  const otherBalance = Math.max(
    0,
    input.schedule.taxBeforeCredits - personalCredit(other, dependents(input).length - count, p.params),
  );
  // When line 23 ties, apply line 31 once and compare both line 34 elections on the remaining balances.
  const primary = input.base.adultIds.includes(input.filingUnit.adults[0].id);
  const balances = primary ? [ownBalance, otherBalance] : [otherBalance, ownBalance];
  const choices = balances.map((room, column) => {
    const used = Math.min(care, room);
    const remaining = balances.map((b, i) => (i === column ? b - used : b));
    const earningColumn = remaining[1] > remaining[0] ? 1 : 0;
    return { column, earningColumn, used, total: used + eitc(remaining[earningColumn]) };
  });
  const best = choices.sort((a, b) => b.total - a.total || b.used - a.used)[0];
  const ownColumn = primary ? 0 : 1;
  return {
    care: best.column === ownColumn ? care : 0,
    receivesEitc: best.earningColumn === ownColumn,
    total: best.total,
  };
}

function careRange(env: CreditEnvironment, params: Fields) {
  const maximum = number(params, "credit-maximum", "USD/year");
  return matchedCare(env, params, "allowable").map(award => Math.min(maximum, award));
}

export const delawareCare: CreditComponentDefinition = {
  order: 30,
  scope: "state-unit",
  calculate(env, { params }) {
    const [low, high] = careRange(env, params);
    if (!high) return { amount: 0 };
    const set = env.input.data.incomeTax.credits;
    const rule = set.status === "available" ? set.programs.find(p => p.program === "de-eitc-election-v1") : undefined;
    const known = columnPlan(env, low, rule?.params);
    if (low !== high) checkClaimedCareRange(known.total, columnPlan(env, high, rule?.params).total, params);
    return { amount: known.care };
  },
};

function receivesEitc(env: CreditEnvironment, params: Fields) {
  if (env.input.base.returnLines.separateOnOneReturn !== 1) return true;
  const set = env.input.data.incomeTax.credits;
  const rule = set.status === "available" && set.programs.find(p => p.program === "de-dependent-care-v2");
  const amount = rule ? careRange(env, rule.params)[0] : 0;
  return columnPlan(env, amount, params).receivesEitc;
}

export const eitc: CreditDefinition = {
  components: [
    {
      id: "nonrefundable",
      order: 100,
      scope: "state-unit",
      refundability: () => false,
      calculate: (environment, { params }) => {
        const { input, applied } = environment;
        const available = Math.max(
          0,
          input.schedule.taxBeforeCredits -
            requiredCredit(applied, "de-personal-credit-v1") -
            (applied.get("de-dependent-care-v2") ?? 0),
        );
        const federal = federalLines(input).earnedIncomeCredit;
        const offset = Math.min(available, roundProduct(federal, percentage(params, "nonrefundable-federal-percent")));
        const refund = roundProduct(federal, percentage(params, "refundable-federal-percent"));
        return { amount: receivesEitc(environment, params) && offset > refund ? offset : 0 };
      },
    },
    {
      id: "refundable",
      order: 110,
      scope: "state-unit",
      refundability: () => true,
      calculate: (environment, { params }) => ({
        amount:
          requiredCredit(environment.applied, "de-eitc-election-v1:nonrefundable") > 0 ||
          !receivesEitc(environment, params)
            ? 0
            : roundProduct(
                federalLines(environment.input).earnedIncomeCredit,
                percentage(params, "refundable-federal-percent"),
              ),
      }),
    },
  ],
};
