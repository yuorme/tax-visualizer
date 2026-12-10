import type { StateBaseCandidate } from "../state/base/types.ts";

/**
 * Spouse-split candidates that the household search can read by index (#734). Iteration yields `leading`, then
 * candidate(0) through candidate(count - 1), so a consumer that ignores the index sees the same sequence.
 * `taxable(k, into)` writes each unit's taxable income in candidate(k) without building the candidate.
 */
export interface SplitCandidates extends Iterable<StateBaseCandidate> {
  readonly leading: readonly StateBaseCandidate[];
  readonly count: number;
  taxable(k: number, into: number[]): void;
  candidate(k: number): StateBaseCandidate;
}

export function splitCandidates(
  leading: () => readonly StateBaseCandidate[],
  count: number,
  taxable: SplitCandidates["taxable"],
  candidate: SplitCandidates["candidate"],
): SplitCandidates {
  return {
    get leading() {
      return leading();
    },
    count,
    taxable,
    candidate,
    *[Symbol.iterator]() {
      yield* leading();
      for (let k = 0; k < count; k++) yield candidate(k);
    },
  };
}

export function isSplitCandidates(candidates: Iterable<StateBaseCandidate>): candidates is SplitCandidates {
  const split = candidates as Partial<SplitCandidates>;
  return (
    Array.isArray(split.leading) &&
    typeof split.count === "number" &&
    typeof split.taxable === "function" &&
    typeof split.candidate === "function"
  );
}
