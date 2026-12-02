import type { CpiData } from "../data/cpi.ts";
import type { YearData } from "../data/schema.ts";
import type { HistoryMode } from "../engine/history.ts";
import { compute, type PensionSearchCache, type Result } from "../engine/household.ts";
import type { Household } from "../engine/types.ts";
import { type Retirement, retirementHistory } from "../ui/retirement.ts";
import { canadianResults } from "./results.ts";

export type ProvinceJob = {
  kind: "provinces";
  year: YearData;
  household: Household;
};
export type CalculationJob =
  | ProvinceJob
  | { kind: "badges"; year: YearData; baseline: string[]; withoutValue: Record<string, Household> }
  | {
      kind: "history";
      years: YearData[];
      cpi: CpiData;
      retirement: (Retirement | null)[];
      inputs: Record<number, Household>;
      codes: string[];
      mode: HistoryMode;
      selfEmployment: boolean;
      seniorIncome: boolean;
      publicPensions: boolean;
      seniorBenefits: boolean;
    };

/** Compare the actual income, taxes and benefits, including offsetting ledger lines. The engine also returns
 *  echoed inputs, election diagnostics and rates on a hypothetical next dollar. Those are not amounts incurred. */
export function ledgerAmounts(r: Result) {
  return JSON.stringify([
    r.list.map(({ x: _input, breakdown, ...ledger }) => {
      const { retirementPayroll, ...details } = breakdown;
      // Pensionable pay and overpayments are amounts in the payroll detail. A changed eligibility message alone
      // (for example an ineligible stop election) does not change that ledger.
      return [ledger, details, retirementPayroll?.pensionableEarnings, retirementPayroll?.overpayment];
    }),
    r.sales,
    r.property,
    r.fuel?.total,
    r.carbon?.total,
    r.ccb,
    r.provBen,
    r.credits,
    r.benefits,
    r.total,
  ]);
}

export function calculateProvinces(job: ProvinceJob, cache?: PensionSearchCache) {
  return { kind: job.kind, results: canadianResults(job.year, job.household, cache) };
}

/** Identical engine entry points in a browser worker and in correctness tests; no DOM access. */
export function calculateJob(job: CalculationJob) {
  if (job.kind === "provinces") return calculateProvinces(job);
  if (job.kind === "badges") {
    const activeValues = Object.keys(job.withoutValue).filter(key =>
      job.year.provinces.some((p, i) => ledgerAmounts(compute(job.year, p, job.withoutValue[key])) !== job.baseline[i]),
    );
    return { kind: job.kind, activeValues };
  }
  return {
    kind: job.kind,
    comparison: retirementHistory(
      job.years,
      job.cpi,
      job.retirement,
      data => job.inputs[data.year],
      job.codes,
      job.mode,
      job.selfEmployment,
      job.seniorIncome,
      job.publicPensions,
      job.seniorBenefits,
    ),
  };
}
export type CalculationAnswer = ReturnType<typeof calculateJob>;
