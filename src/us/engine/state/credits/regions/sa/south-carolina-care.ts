import { type Fields, group } from "../../../../federal/parameters.ts";
import { roundProduct, roundShare } from "../../../federal-deduction/rounding.ts";
import { calculateStateSchedule } from "../../../schedules/index.ts";
import { CoverageError, federalLines, number, percentage } from "../../shared.ts";
import type { CreditComponentDefinition, CreditEnvironment } from "../../types.ts";

import { expenseBasis } from "./care.ts";

type Range = readonly [number, number];
const fixed = (value: number): Range => [value, value];

/** The SC-taxable W-2 benefit changes the lower earner on line 12, independently of federal line 6. */
function twoEarnerRange(
  env: CreditEnvironment,
  params: Fields,
  addition = env.input.base.returnLines.careWageAddition ?? 0,
): Range {
  const { input } = env;
  const [firstWorker, secondWorker] = input.workers;
  const ordered =
    firstWorker.workerId === input.filingUnit.adults[0].id ? [firstWorker, secondWorker] : [secondWorker, firstWorker];
  const [firstWages, secondWages] = ordered.map(w => w.federalIncomeWages);
  const credit = (first: number) =>
    Math.min(
      number(params, "credit-cap", "USD/year"),
      roundShare(
        Math.min(
          number(params, "lower-spouse-income-cap", "USD/year"),
          Math.round(firstWages + first),
          Math.round(secondWages + addition - first),
        ),
        number(params, "lower-spouse-income-percent", "percent"),
        100,
      ),
    );
  const first = input.filingUnit.scFirstSpouseCareWageAddition;
  if (!addition) return fixed(credit(0));
  if (first !== undefined) {
    if (first > addition)
      throw new CoverageError(
        "scFirstSpouseCareWageAddition",
        "The employee's share exceeds the South Carolina care wage addition.",
      );
    return fixed(credit(first));
  }
  const equal = Math.max(0, Math.min(addition, (secondWages + addition - firstWages) / 2));
  return [Math.min(credit(0), credit(addition)), Math.max(credit(Math.floor(equal)), credit(Math.ceil(equal)))];
}

export const southCarolinaCare: CreditComponentDefinition = {
  order: 20,
  scope: "filing-unit",
  calculate(env, { params }) {
    const basis = expenseBasis(env, group(params["federal-worksheet"], "federal-worksheet"));
    const one = federalLines(env.input).additionalLines.careQualifyingPersons === 1;
    const cap = number(params, one ? "one-person-expense-cap" : "two-or-more-person-expense-cap", "USD/year");
    const rate = percentage(params, "eligible-expense-percent");
    const low = roundProduct(Math.min(basis[0], cap), rate);
    const high = roundProduct(Math.min(basis[1], cap), rate);
    const { input } = env;
    const set = input.data.incomeTax.credits;
    const earner =
      input.filingUnit.filingStatus === "married-filing-jointly" &&
      set.status === "available" &&
      set.programs.find(p => p.program === "sc-two-wage-earner-v2");
    const wages = earner ? twoEarnerRange(env, earner.params) : fixed(0);
    const eitc = env.entitlements.get("sc-capped-eitc-v2") ?? 0;
    const room = Math.max(0, input.schedule.taxBeforeCredits - eitc);
    let maxRoom = room;
    let maxWageCredit = wages[1];
    const maximum = input.base.returnLines.maxCareWageAddition;
    if (maximum !== undefined) {
      const base = input.base;
      const agi = base.adjustedGrossIncome + maximum - (base.returnLines.careWageAddition ?? 0);
      const schedule = calculateStateSchedule({
        ...input,
        base: {
          ...base,
          adjustedGrossIncome: agi,
          taxableIncome: Math.max(0, agi - base.deduction - base.exemptions - base.federalTaxSubtraction),
        },
      });
      if (schedule.status === "incomplete") throw new CoverageError(schedule.gaps[0].path, schedule.gaps[0].reason);
      maxRoom = Math.max(0, schedule.value.taxBeforeCredits - eitc);
      if (earner) maxWageCredit = twoEarnerRange(env, earner.params, maximum)[1];
    }
    const lowestTax = Math.max(0, room - high - maxWageCredit);
    const highestTax = Math.max(0, maxRoom - low - wages[0]);
    if (highestTax - lowestTax > number(params, "missing-facts-tolerance", "USD/year")) {
      if (maximum !== undefined)
        throw new CoverageError(
          "excludedDependentCareBenefits",
          "Enter the excluded benefits from Form 2441 Part III. See https://github.com/yuorme/tax-visualizer/issues/669.",
        );
      const needsBasis = low !== high;
      throw new CoverageError(
        needsBasis ? "dependentCare" : "scFirstSpouseCareWageAddition",
        (needsBasis
          ? "Enter federal Form 2441 line 6."
          : "Allocate the South Carolina taxable care benefits between the two W-2s.") +
          " See https://github.com/yuorme/tax-visualizer/issues/669.",
      );
    }
    return { amount: low };
  },
};

export const southCarolinaEarnersWithCare: CreditComponentDefinition = {
  order: 30,
  scope: "filing-unit",
  calculate: (env, { params }) => ({ amount: twoEarnerRange(env, params)[0] }),
};
