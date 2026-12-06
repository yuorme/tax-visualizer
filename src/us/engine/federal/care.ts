import type { FilingUnit } from "../../contracts/household.ts";
import type { WorkerWageBases } from "../../contracts/stages.ts";
import type { FilingStatus } from "../../contracts/values.ts";
import type { FederalData } from "../../data/schema.ts";
import { decimalProduct, decimalSum } from "../wage-arithmetic.ts";
import { byStatus, CoverageError, type Fields, group, number, positive, program } from "./parameters.ts";

function applicableRate(agi: number, status: FilingStatus, params: Fields) {
  const first = group(params["first-phase-down"], "first-phase-down");
  const second = group(params["second-phase-down"], "second-phase-down");
  const step = number(params, "rate-reduction-per-step", "fraction");
  const reduction = (start: number, width: number) => decimalProduct(step, Math.ceil(Math.max(0, agi - start) / width));
  const firstRate = Math.max(
    number(params, "intermediate-rate-floor", "fraction"),
    decimalSum(
      number(params, "maximum-rate", "fraction"),
      -reduction(number(first, "agi-start", "USD/year"), positive(first, "income-step", "USD/year")),
    ),
  );
  return Math.max(
    number(params, "minimum-rate", "fraction"),
    decimalSum(firstRate, -reduction(byStatus(second, "agi-start", status), byStatus(second, "income-step", status))),
  );
}

type CarePerson = NonNullable<FilingUnit["dependentCare"]>["persons"][number];

export function netCareExpense(person: CarePerson) {
  return typeof person.netExpenses === "number"
    ? person.netExpenses
    : decimalSum(...person.netExpenses.map(payment => payment.amountPaid));
}

/** Entered payments for qualifying persons under IRC §21, before credit or liability limits. */
export function section21Expenses(unit: FilingUnit, params: Fields) {
  const ageLimit = number(params, "qualifying-child-age-exclusive", "years");
  const eligible = unit.dependentCare?.persons.filter(p => {
    const dependent = unit.dependents.find(d => d.id === p.personId);
    const resident =
      p.residenceTestMet ??
      (!dependent ||
        dependent.age === 0 ||
        dependent.monthsInHome > number(params, "ordinary-half-year-months", "months"));
    if (!resident) return false;
    const spouse = unit.adults.some(a => a.id === p.personId);
    return spouse ? unit.adults.length > 1 && p.incapableOfSelfCare : p.incapableOfSelfCare || p.ageAtCare < ageLimit;
  });
  return eligible?.map(netCareExpense) ?? unit.paScheduleDC?.qualifyingExpenses ?? [];
}

type DeemedMonth = NonNullable<NonNullable<FilingUnit["dependentCare"]>["deemedEarningsMonths"]>[number];

function careMonths(unit: FilingUnit, workers: readonly WorkerWageBases[]) {
  const care = unit.dependentCare;
  const entered = care?.deemedEarningsMonths ?? [];
  const months = [...entered];
  for (const person of care?.persons ?? []) {
    const worker = workers.find(w => w.workerId === person.personId);
    if (!worker || workers.length !== 2 || !person.incapableOfSelfCare || person.residenceTestMet === false) continue;
    if (!Array.isArray(person.netExpenses)) continue;
    for (const month of new Set(person.netExpenses.filter(p => p.amountPaid > 0).map(p => p.serviceMonth))) {
      // An explicit entry selects the spouse when both could use the same month.
      if (entered.some(m => m.month === month)) continue;
      if (worker.federalIncomeWages > 0 || months.some(m => m.month === month))
        throw new CoverageError(
          "deemedEarningsMonths",
          "Identify the spouse and actual monthly earnings for dated incapacity care. See https://github.com/yuorme/tax-visualizer/issues/669.",
        );
      months.push({ workerId: worker.workerId, month, actualEarnedIncome: 0, reason: "incapable" });
    }
  }
  return months;
}

export function careEarnedIncomeLimit(
  unit: FilingUnit,
  workers: readonly WorkerWageBases[],
  personCount: number,
  params: Fields,
  includeMonth: (month: DeemedMonth) => boolean = () => true,
) {
  const months = careMonths(unit, workers);
  const monthlyMinimum = number(
    group(params["deemed-earned-income-monthly-minimum"], "deemed-earned-income-monthly-minimum"),
    personCount === 1 ? "one-person" : "two-or-more-persons",
    "USD/month",
  );
  return Math.min(
    ...workers.map(worker => {
      const entries = months.filter(m => m.workerId === worker.workerId);
      if (decimalSum(...entries.map(m => m.actualEarnedIncome)) > worker.federalIncomeWages)
        throw new CoverageError("deemedEarningsMonths", "Monthly earnings exceed the worker's annual earned income");
      const supplements = entries.filter(includeMonth).map(m => Math.max(0, monthlyMinimum - m.actualEarnedIncome));
      return Math.round(decimalSum(worker.federalIncomeWages, ...supplements));
    }),
  );
}

/** Part II, current-year services. Enter net payments; Part III line 28 separately reduces the ceiling. */
export function form2441(
  unit: FilingUnit,
  workers: readonly WorkerWageBases[],
  agi: number,
  tax: number,
  data: FederalData,
) {
  const care = unit.dependentCare;
  const legacy = unit.paScheduleDC;
  if (!care && unit.dependents.some(child => child.dcChildCare?.payments?.some(payment => payment.amountPaid > 0)))
    throw new CoverageError(
      "dependentCare",
      "Identify work-related expenses from the saved DC payments in the shared claim, or enter an empty persons list to confirm none qualify for Form 2441. See #679 (https://github.com/yuorme/tax-visualizer/issues/679).",
    );
  if (!care && !legacy) return;
  const params = program(data, "incomeTax", "us-federal-child-dependent-care-credit-v1", unit.filingStatus).params;
  if (params.modelled !== true) throw new CoverageError("dependentCare", "Care credit parameters are inactive");
  const expenses = section21Expenses(unit, params);
  if (!expenses.length) return;
  const netExpenses = decimalSum(...expenses);
  const excluded = (care ?? legacy)?.excludedDependentCareBenefits ?? 0;
  const category = expenses.length === 1 ? "one-person" : "two-or-more-persons";
  const cap = number(params, `expense-limit-${category}`, "USD/year");
  const earnings = legacy?.earnedIncomeLimit ?? careEarnedIncomeLimit(unit, workers, expenses.length, params);
  const basis = Math.min(Math.round(netExpenses), Math.max(0, cap - excluded), earnings);
  const rate = applicableRate(Math.round(agi), unit.filingStatus, params);
  const tentative = Math.round(decimalProduct(basis, rate));
  return {
    careQualifyingPersons: expenses.length,
    careNetExpenses: netExpenses,
    careExcludedBenefits: excluded,
    careEarnedIncomeLimit: earnings,
    careExpenseBasis: basis,
    careTentativeCredit: tentative,
    dependentCareCredit: Math.min(tax, tentative),
  };
}
