import type { Fields } from "../../../../federal/parameters.ts";
import { bracketTax, ScheduleGap } from "../../../schedules/parameters.ts";
import { amount, CoverageError, number, rows } from "../../shared.ts";
import type { CreditInput } from "../../types.ts";

export function dependents(input: CreditInput) {
  return input.filingUnit.dependents.filter(d => d.childTaxCreditQualifyingChild || d.otherDependentCreditEligible);
}

export function childResidence(child: CreditInput["filingUnit"]["dependents"][number], params: Fields): boolean {
  // For a newborn, ordinary lifetime residence is assumed; the contract has no birth date/lifetime history.
  return (
    child.monthsInHome > number(params, "child-residence-months-over", "months") ||
    child.age === number(params, "newborn-age", "years")
  );
}

export function afterTaxPremiums(input: CreditInput): number {
  return input.workers.reduce(
    (sum, w) => sum + (w.healthPremiumTreatment === "after-tax" ? amount(w.healthPremium, "workers.healthPremium") : 0),
    0,
  );
}

export function lesserEarnings(input: CreditInput): number {
  return Math.min(...input.workers.map(w => Math.round(w.federalIncomeWages)));
}

export function tableAmount(params: Fields, key: string, value: number): number {
  const row = rows(params[key], key).find(
    r => value >= number(r, "from", "USD/year") && value < number(r, "through-exclusive", "USD/year"),
  );
  if (!row) throw new CoverageError(key, "No applicable credit table row");
  return number(row, "amount", "USD/year");
}

/** Marriage worksheets explicitly use schedules, including below the ordinary return-table cutoff. */
export function worksheetTax(input: CreditInput, status: "single" | "married-filing-jointly", income: number): number {
  const set = input.data.incomeTax.schedule;
  if (set.status !== "available") throw new CoverageError("incomeTax.schedule", "Marriage worksheet requires brackets");
  const programs = set.programs.filter(p => p.filingStatuses.includes(status) && Array.isArray(p.params.brackets));
  if (programs.length !== 1)
    throw new CoverageError("incomeTax.schedule", "Expected one marriage worksheet bracket schedule");
  try {
    return bracketTax(programs[0].params.brackets, Math.max(0, income));
  } catch (error) {
    if (!(error instanceof ScheduleGap)) throw error;
    throw new CoverageError("incomeTax.schedule", error.message);
  }
}

export function relatedChild(d: CreditInput["filingUnit"]["dependents"][number]): boolean {
  return d.relationship !== "other";
}
