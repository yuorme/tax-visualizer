import type { CpiData } from "../data/cpi.ts";
import type { YearData } from "../data/schema.ts";
import type { HistoryMode } from "../engine/history.ts";
import { computeAll } from "../engine/household.ts";
import type { Household } from "../engine/types.ts";
import { type Retirement, retirementHistory } from "./retirement.ts";

export type CalculationJob =
  | { kind: "provinces"; year: YearData; household: Household }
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

/** Identical engine entry points in a browser worker and in correctness tests; no DOM access. */
export function calculateJob(job: CalculationJob) {
  if (job.kind === "provinces") return { kind: job.kind, results: computeAll(job.year, job.household) };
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
