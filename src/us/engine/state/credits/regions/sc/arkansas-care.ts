import { careEarnedIncomeLimit, netCareExpense, section21Persons } from "../../../../federal/care.ts";
import { type Fields, program } from "../../../../federal/parameters.ts";
import { decimalSum } from "../../../../wage-arithmetic.ts";
import { careWorksheet } from "../../../base/care-coverage.ts";
import { roundProduct, roundShare } from "../../../federal-deduction/rounding.ts";
import { CoverageError, claimedDependents, federalLines, number, percentage, positive } from "../../shared.ts";
import type { CreditDefinition, CreditEnvironment } from "../../types.ts";
import { additionalAmount } from "./arkansas.ts";
import { careRoom } from "./care-room.ts";

function worksheet(env: CreditEnvironment, params: Fields) {
  const { input, federalData } = env;
  const federal = federalLines(input);
  const unit = input.filingUnit;
  const lines = federal.additionalLines;
  const care = unit.dependentCare;
  const legacy = unit.paScheduleDC;
  const addition = input.base.returnLines.careWageAddition ?? 0;
  const federalParams =
    federalData &&
    program(federalData, "incomeTax", "us-federal-child-dependent-care-credit-v1", unit.filingStatus).params;
  const persons = federalParams ? section21Persons(unit, federalParams) : undefined;
  const expenses = persons?.map(netCareExpense) ?? legacy?.qualifyingExpenses;
  const count = expenses?.length ?? lines.careQualifyingPersons;
  if (count === 0) return 0;
  const cap = number(
    params,
    count === 1 ? "one-person-expense-maximum" : "multiple-person-expense-maximum",
    "USD/year",
  );
  const excluded =
    care?.excludedDependentCareBenefits ?? legacy?.excludedDependentCareBenefits ?? lines.careExcludedBenefits ?? 0;
  const available = Math.max(0, cap - excluded + addition);
  if (!available) return 0;
  let basis: number;
  if (expenses && federalParams) {
    const net = Math.round(decimalSum(...expenses, addition));
    const expenseLimit = Math.min(available, net);
    const first = unit.ar2441?.firstSpouseWageAddition ?? addition;
    const workers = addition
      ? input.workers.map(w => ({
          ...w,
          federalIncomeWages: w.federalIncomeWages + (w.workerId === unit.adults[0].id ? first : addition - first),
        }))
      : input.workers;
    basis = Math.min(
      expenseLimit,
      legacy?.earnedIncomeLimit ?? careEarnedIncomeLimit(unit, workers, expenses.length, federalParams, expenseLimit),
    );
  } else {
    if (addition)
      throw new CoverageError(
        "dependentCare",
        "AR2441 needs the household care expenses for the state exclusion. See https://github.com/yuorme/tax-visualizer/issues/669.",
      );
    basis = Math.min(
      available,
      careWorksheet(input, federalData, ["careExpenseBasis"], 669, true).careExpenseBasis ?? 0,
    );
  }
  const steps = Math.ceil(
    Math.max(0, Math.round(federal.adjustedGrossIncome) - number(params, "phase-down-start", "USD/year")) /
      positive(params, "phase-down-width", "USD/year"),
  );
  const percent = Math.max(
    number(params, "minimum-percent", "percent"),
    number(params, "maximum-percent", "percent") - steps * number(params, "step-percent", "percent"),
  );
  return roundProduct(roundProduct(basis, percent / 100), percentage(params, "federal-credit-percent"));
}

function amounts(env: CreditEnvironment, params: Fields) {
  const total = worksheet(env, params);
  if (!total) return { ordinary: 0, refund: 0 };
  const room = careRoom(env);
  const unit = env.input.filingUnit;
  const age = number(params, "early-childhood-age-through", "years");
  const young = claimedDependents(env.input).some(child => {
    const person = unit.dependentCare?.persons.find(p => p.personId === child.id);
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
