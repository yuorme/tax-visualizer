import type { CpiData } from "../data/cpi.ts";
import type { YearData } from "../data/schema.ts";
import type { HistoryMode } from "../engine/history.ts";
import { compute, computeAll, type PensionSearchCache, type Result } from "../engine/household.ts";
import type { Household } from "../engine/types.ts";
import { type Retirement, retirementHistory } from "./retirement.ts";

export type ProvinceJob = {
  kind: "provinces";
  year: YearData;
  household: Household;
  withoutValue?: Record<string, Household>;
};
export type CalculationJob =
  | ProvinceJob
  | {
      kind: "history";
      years: YearData[];
      cpi: CpiData;
      retirement: (Retirement | null)[];
      inputs: Record<number, Household>;
      home: string;
      mode: HistoryMode;
      selfEmployment: boolean;
      seniorIncome: boolean;
      publicPensions: boolean;
      seniorBenefits: boolean;
    };

/** Compare the actual income, taxes and benefits, including offsetting ledger lines. The engine also returns
 *  echoed inputs, election diagnostics and rates on a hypothetical next dollar. Those are not amounts incurred. */
function amounts(r: Result) {
  return JSON.stringify([
    r.list.map(p => [p.cash, p.fed, p.prov, p.wh, p.payroll, p.pay]),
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
  const results = computeAll(job.year, job.household, cache);
  const activeValues: string[] = [];
  const alternatives = Object.entries(job.withoutValue ?? {});
  if (alternatives.length) {
    const baseline = results.map(({ r }) => amounts(r));
    for (const [key, household] of alternatives) {
      if (results.some(({ p }, i) => amounts(compute(job.year, p, household, cache)) !== baseline[i]))
        activeValues.push(key);
    }
  }
  return { kind: job.kind, results, activeValues };
}

/** Identical engine entry points in a browser worker and in correctness tests; no DOM access. */
export function calculateJob(job: CalculationJob) {
  if (job.kind === "provinces") return calculateProvinces(job);
  return {
    kind: job.kind,
    comparison: retirementHistory(
      job.years,
      job.cpi,
      job.retirement,
      data => job.inputs[data.year],
      job.home,
      job.mode,
      job.selfEmployment,
      job.seniorIncome,
      job.publicPensions,
      job.seniorBenefits,
    ),
  };
}
export type CalculationAnswer = ReturnType<typeof calculateJob>;
