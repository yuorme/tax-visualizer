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
  review_cost_5h: number;
  job_cost_5h: number;
}
export interface FreeReset {
  provider: string;
  remaining: number;
  expires_at: number | null;
  anchor_effect: string;
}
// Field meanings are documented in docs/agents/planner.md.
export interface Plan {
  // biome-ignore lint/suspicious/noExplicitAny: plan rows are loose records shared with the JSON output
  [field: string]: any;
}
export interface Window {
  used_percentage: number;
  resets_at: number | null;
}
export interface PendingJob {
  id?: string;
  kind: string;
  eligible?: string[];
}
export interface Assignment {
  id: string | null;
  kind: string;
  pool: string | null;
  cost_week?: number;
  cost_5h?: number;
  wait_until?: string | null;
  action: string;
}

export const windowSec: number;
export const workerPools: string[];
export const planDefaults: {
  pools: Record<"codex" | "claude" | "gemini", PoolDefaults>;
  claude: { orchestrator_5h: number; orchestrator_margin_5h: number; safety_5h: number };
};
export const freeResetRules: Record<string, string>;
export const jobKinds: string[];
export const jobPools: string[];
export function usdPerPct(planUsd: number): number;
export function median(values: number[]): number | null;
export function usageAt(samples: Sample[], t: number): number | null;
export function slotBurns(samples: Sample[], resetsAt: number, options?: { maxGapSec?: number }): Slot[];
export function mergeArchive<T extends object>(
  archive: unknown,
  fresh: T[],
  nowSec: number,
  keyField?: string,
  options?: { tolerance?: number; combine?: (old: T, fresh: T) => T },
): T[];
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
export function jobCost(
  jobs: Job[],
  pool: string,
  nowSec: number,
  fallback: number,
  options?: { field?: "pct_week" | "pct_5h"; group?: "review" | "plan" | "code" },
): number;
export function reviewNeed(input: {
  hoursToReset: number | null;
  reviewsPerDay: number;
  reviewCost: number;
}): number | null;
export function reviewReserve(input: {
  remaining: number | null;
  hoursToReset: number | null;
  reviewsPerDay: number;
  reviewCost: number;
}): number | null;
export function pacingRate(input: { remaining: number; hoursToReset: number; expiryHours?: number[] }): number;
export interface Deadline {
  hours: number;
  at_risk: number;
}
export function quotaAtRisk(input: {
  remaining: number;
  headroom: number;
  burnPerHour: number;
  hoursToReset: number;
  expiryHours?: number[];
}): Deadline[];
export function jobDeadline(entry: Plan, cost: number): number | null;
export function freeResetPlan(input: {
  entries?: FreeReset[];
  pool: string;
  resetsAt: number | null;
  nowSec: number;
  remaining: number;
  reviewCost: number;
}): Plan;
export function creditVeto(input: {
  credits?: Record<string, unknown> | null;
  weeklyUsed?: number;
  fiveHourUsed?: number | null;
}): string | null;
export function poolPlan(input: {
  pool: string;
  weekly: Window | null;
  samples?: Sample[];
  archive?: Slot[];
  jobs?: Job[];
  nowSec: number;
  defaults: PoolDefaults;
  freeResets?: FreeReset[];
  fiveHour?: Window | null;
  credits?: Record<string, unknown> | null;
}): Plan;
export function workerPool(pools: Record<string, Plan>, names?: string[]): Plan;
export function claudeFloor(input: {
  fiveHour?: Window | null;
  peaks?: { resets_at: number; peak: number }[];
  jobs?: Job[];
  nowSec: number;
  defaults?: { orchestrator_5h: number; orchestrator_margin_5h: number; safety_5h: number };
}): Plan;
export function claudeStop(input: {
  fiveHourUsed: number | null;
  resetsAt: number | null;
  safety?: number;
}): { reason: string; until: number | null } | null;
export function lastReadingStop(
  last: { used_percentage: number; resets_at: number | null; age_minutes?: number } | null,
  nowSec: number | null,
): { reason: string; until: number | null } | null;
export function blockReason(plan: Plan, pool: string, kind?: string): string | null;
export function allocationOrder(plan: Plan, options?: { kind?: string; eligible?: string[] }): string[];
export function assignJobs(plan: Plan, jobs?: PendingJob[], options?: { planner?: string }): Assignment[];
export const plannerModels: { claude: string; fallback: string };
export function plannerChoice(plan: Plan, jobs?: PendingJob[]): "claude" | "direct";
export function buildPoolsPlan(input: {
  pools: Record<string, Plan>;
  claude_orchestrator: Plan;
  claude_five_hour_resets_at?: number | null;
  claude_five_hour_used?: number | null;
  claude_last_five_hour?: { used_percentage: number; resets_at: number | null; age_minutes?: number } | null;
  now_sec?: number | null;
  jobs?: PendingJob[];
}): Plan;
