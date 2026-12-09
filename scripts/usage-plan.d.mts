// Types for scripts/usage-plan.mjs, used by tests/usage-plan.test.ts.
export interface Sample {
  at: number;
  used: number;
  resets_at: number | null;
}
export interface Slot {
  start: number;
  end: number;
  burn: number;
  gap: boolean;
}
export interface Job {
  at: number;
  pool: string;
  kind: string;
  model: string;
  effort?: string | null;
  tokens?: number;
  pct_week?: number;
  pct_5h?: number;
}
export interface PoolDefaults {
  weekly_key: string;
  plan_usd: number;
  burn_per_active_window: number;
  active_share: number;
  reviews_per_day: number;
  review_cost: number;
  job_cost: number;
}
export interface FreeReset {
  provider: string;
  remaining: number;
  expires_at: number | null;
  anchor_effect: string;
}
// Field meanings are documented in docs/agents/planner.md.
export interface Plan {
  [field: string]: number | boolean | string | null | undefined;
  remaining: number;
  headroom: number;
  review_cost: number;
  review_reserve: number;
  spend_down: number;
  free_reset_capacity: number;
}

export const windowSec: number;
export const planDefaults: {
  pools: Record<"codex" | "claude" | "gemini", PoolDefaults>;
  claude: { orchestrator_5h: number; orchestrator_margin_5h: number; safety_5h: number; job_cost_5h: number };
};
export const freeResetRules: Record<string, string>;
export const jobKinds: string[];
export const jobPools: string[];
export function median(values: number[]): number | null;
export function usageAt(samples: Sample[], t: number): number | null;
export function slotBurns(samples: Sample[], resetsAt: number, options?: { maxGapSec?: number }): Slot[];
export function mergeArchive<T extends object>(archive: unknown, fresh: T[], nowSec: number, keyField?: string): T[];
export function windowBurnStats(
  slots: Slot[],
  defaults: PoolDefaults,
): { burn_per_active_window: number; active_share: number; windows_measured: number; source: string };
export function parseJobs(text: string): Job[];
export function readJobs(path: string): Job[];
export function validateJob(job: unknown, nowSec: number): Job;
export function reviewStats(
  jobs: Job[],
  pool: string,
  nowSec: number,
  defaults: PoolDefaults,
): { reviews_per_day: number; review_cost: number; rate_source: string; cost_source: string };
export function jobCost(jobs: Job[], pool: string, nowSec: number, fallback: number): number;
export function reviewReserve(input: {
  remaining: number | null;
  hoursToReset: number | null;
  reviewsPerDay: number;
  reviewCost: number;
}): number | null;
export function freeResetPlan(input: {
  entries?: FreeReset[];
  pool: string;
  resetsAt: number | null;
  nowSec: number;
  remaining: number;
  reviewCost: number;
  fiveHourUsed?: number;
  safety5h: number;
}): Plan;
export function poolPlan(input: {
  pool: string;
  weekly: { used_percentage: number; resets_at: number | null } | null;
  samples?: Sample[];
  archive?: Slot[];
  jobs?: Job[];
  nowSec: number;
  defaults: PoolDefaults;
  freeResets?: FreeReset[];
  fiveHour?: { used_percentage: number; resets_at: number | null } | null;
  safety5h?: number;
}): Plan;
export function claudeFloor(input: {
  fiveHour?: { used_percentage: number; resets_at: number | null } | null;
  peaks?: { resets_at: number; peak: number }[];
  jobs?: Job[];
  nowSec: number;
  defaults?: { orchestrator_5h: number; orchestrator_margin_5h: number; safety_5h: number; job_cost_5h: number };
}): Plan;
export function allocationOrder(
  plan: Record<string, Record<string, unknown>>,
  options?: {
    kind?: string;
    eligible?: string[];
    claude?: { room_5h: number | null; job_cost_5h: number };
    fiveHour?: Record<string, number | undefined>;
  },
): string[];
