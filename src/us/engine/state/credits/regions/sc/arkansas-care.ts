import { careEarnedIncomeLimit, netCareExpense, section21Persons } from "../../../../federal/care.ts";
import { type Fields, program } from "../../../../federal/parameters.ts";
import { decimalSum } from "../../../../wage-arithmetic.ts";
import { careWorksheet } from "../../../base/care-coverage.ts";
import { roundProduct, roundShare } from "../../../federal-deduction/rounding.ts";
import { arkansasDependentClaims } from "../../../schedules/arkansas.ts";
import { hasForm2441Lines } from "../../form-2441-match.ts";
import { CoverageError, claimedDependents, federalLines, number, percentage, positive } from "../../shared.ts";
import type { CreditDefinition, CreditEnvironment } from "../../types.ts";
import { additionalAmount } from "./arkansas.ts";
import { careRoom } from "./care-room.ts";

function worksheet(
  env: CreditEnvironment,
  params: Fields,
  federalParams: Fields | undefined,
  persons: ReturnType<typeof section21Persons>,
) {
  const { input, federalData } = env;
  const federal = federalLines(input);
  const unit = input.filingUnit;
  const lines = federal.additionalLines;
  const care = unit.dependentCare;
  const legacy = unit.paScheduleDC;
  const addition = input.base.returnLines.careWageAddition ?? 0;
  const expenses = persons?.map(netCareExpense) ?? legacy?.qualifyingExpenses;
  const count = expenses?.length ?? lines.careQualifyingPersons;
  if (count === 0 || (!care?.persons.length && !expenses && !addition && !hasForm2441Lines(lines))) return 0;
  const cap = number(
    params,
    count === 1 ? "one-person-expense-maximum" : "multiple-person-expense-maximum",
    "USD/year",
  );
  const excluded =
    care?.excludedDependentCareBenefits ?? legacy?.excludedDependentCareBenefits ?? lines.careExcludedBenefits ?? 0;
  const available = Math.max(0, cap - excluded + addition);
  if (!available) return 0;
  const steps = Math.ceil(
    Math.max(0, Math.round(federal.adjustedGrossIncome) - number(params, "phase-down-start", "USD/year")) /
      positive(params, "phase-down-width", "USD/year"),
  );
  const percent = Math.max(
    number(params, "minimum-percent", "percent"),
    number(params, "maximum-percent", "percent") - steps * number(params, "step-percent", "percent"),
  );
  const stateRate = percentage(params, "federal-credit-percent");
  const award = (basis: number) => roundProduct(roundProduct(basis, percent / 100), stateRate);
  let basis: number;
  if ((!expenses || !federalParams) && !addition && Number.isFinite(lines.careExpenseBasis)) {
    basis = Math.min(available, lines.careExpenseBasis);
  } else {
    if (count === undefined) careWorksheet(input, federalData, ["careQualifyingPersons"], 669, true);
    // Part III line 29 includes the taxable benefit. Once that fills line 28, net expenses cannot change it.
    const net = expenses ? decimalSum(...expenses) : lines.careNetExpenses;
    if (net === undefined && addition < available) careWorksheet(input, federalData, ["careNetExpenses"], 669, true);
    const expenseLimit = Math.min(available, Math.round(decimalSum(net ?? 0, addition)));
    const first = unit.ar2441?.firstSpouseWageAddition ?? addition;
    const workers = addition
      ? input.workers.map(w => ({
          ...w,
          federalIncomeWages: w.federalIncomeWages + (w.workerId === unit.adults[0].id ? first : addition - first),
        }))
      : input.workers;
    // The federal earnings limit is a lower bound after a positive wage addition.
    if (!expenses && !addition && Number.isFinite(lines.careEarnedIncomeLimit))
      basis = Math.min(expenseLimit, lines.careEarnedIncomeLimit);
    else if (!expenses && lines.careEarnedIncomeLimit >= expenseLimit) basis = expenseLimit;
    else if (legacy?.earnedIncomeLimit !== undefined) basis = Math.min(expenseLimit, legacy.earnedIncomeLimit);
    else if (federalParams && count !== undefined) {
      // Line 3 counts qualifying people. Lines 4–5 count those who actually received care.
      const paid = expenses?.filter(amount => amount > 0).length;
      const recipients = Math.max(1, paid ?? count);
      const earnedBasis = (people: number) =>
        Math.min(expenseLimit, careEarnedIncomeLimit(unit, workers, people, federalParams, expenseLimit));
      basis = earnedBasis(recipients);
      // Excluded benefits can fully cover another person's care, leaving no net payment in that row.
      if (
        excluded &&
        recipients === 1 &&
        count > 1 &&
        award(earnedBasis(count)) - award(basis) > number(params, "missing-facts-tolerance", "USD/year")
      )
        throw new CoverageError(
          "dependentCare",
          "Identify the people who received reimbursed care for AR2441 lines 4–5. See https://github.com/yuorme/tax-visualizer/issues/669.",
        );
    } else
      throw new CoverageError(
        "dependentCare",
        "AR2441 needs the earned income limit. See https://github.com/yuorme/tax-visualizer/issues/669.",
      );
  }
  return award(basis);
}

function amounts(env: CreditEnvironment, params: Fields) {
  const unit = env.input.filingUnit;
  const federalParams =
    env.federalData &&
    program(env.federalData, "incomeTax", "us-federal-child-dependent-care-credit-v1", unit.filingStatus).params;
  const persons = federalParams ? section21Persons(unit, federalParams) : undefined;
  const total = worksheet(env, params, federalParams, persons);
  if (!total) return { ordinary: 0, refund: 0 };
  const room = careRoom(env);
  const age = number(params, "early-childhood-age-through", "years");
  const young = claimedDependents(env.input).some(child => {
    if (!arkansasDependentClaims([child]).confirmed) return false;
    const person = (persons ?? unit.dependentCare?.persons)?.find(p => p.personId === child.id);
    return person
      ? person.ageAtCare <= age &&
          person.residenceTestMet !== false &&
          (netCareExpense(person) > 0 || (env.input.base.returnLines.careWageAddition ?? 0) > 0)
      : !unit.dependentCare && child.age <= age + 1;
  });
  const days = unit.ar2441?.attendance;
  if (young && !days) {
    const set = env.input.data.incomeTax.credits;
    const other = set.status === "available" && set.programs.find(p => p.program === "ar-additional-low-income-credit");
    const laterCredits = other
      ? (env.selectedUnits ?? [env.input]).reduce((sum, unit) => sum + additionalAmount(unit, other.params), 0)
      : 0;
    if (total - Math.max(0, room.total - laterCredits) > number(params, "missing-facts-tolerance", "USD/year"))
      throw new CoverageError(
        "ar2441.attendance",
        "AR1000EC certified facility attendance affects the refundable credit. See https://github.com/yuorme/tax-visualizer/issues/669.",
      );
  }
  const refund = young && days ? roundShare(total, days.approvedDays, days.approvedDays + days.otherDays) : 0;
  return { ordinary: room.allocate(total - refund), refund };
}

export const arkansasCare: CreditDefinition = {
  components: [
    {
      id: "ordinary",
      order: 15,
      scope: "state-unit",
      refundability: () => false,
      calculate: (env, { params }) => ({ amount: amounts(env, params).ordinary }),
    },
    {
      id: "early-childhood",
      order: 41,
      scope: "filing-unit",
      refundability: () => true,
      calculate: (env, { params }) => ({ amount: amounts(env, params).refund }),
    },
  ],
};
