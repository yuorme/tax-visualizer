import { loadYear } from "../../../src/us/data/load.ts";
import type { UsYearData } from "../../../src/us/data/schema.ts";
import { packedCopies, yearCopies } from "./year-copies.ts";
import { readSnapshot } from "./year-snapshot.ts";
import "./metrics.ts";

// Node isolates test files in child processes. Keep only an immutable snapshot per year in
// this process. V8 preserves the loader's shared references within each independent graph.
// Alternate roots and loader contract tests continue to call loadYear directly.
const snapshots = new Map<number, () => UsYearData>();

export function productionYear(year: number): UsYearData {
  let copy = snapshots.get(year);
  if (!copy) {
    const snapshot = readSnapshot(year);
    copy = snapshot ? packedCopies(snapshot) : yearCopies(loadYear(year));
    snapshots.set(year, copy);
  }
  return copy();
}
