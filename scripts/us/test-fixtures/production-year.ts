import { loadYear } from "../../../src/us/data/load.ts";
import type { UsYearData } from "../../../src/us/data/schema.ts";
import { usage } from "./metrics.ts";
import { packedCopies, yearCopies } from "./year-copies.ts";
import { readSnapshot } from "./year-snapshot.ts";

// Node isolates test files in child processes. Keep only an immutable snapshot per year in
// this process. V8 preserves the loader's shared references within each independent graph.
// `test-shards.ts` loads the year once for all its files. A file run directly loads its own.
// Alternate roots and loader contract tests continue to call loadYear directly.
const snapshots = new Map<number, () => UsYearData>();

export function productionYear(year: number): UsYearData {
  let copy = snapshots.get(year);
  if (!copy) {
    const shared = readSnapshot(year);
    copy = shared ? packedCopies(shared) : yearCopies(loadYear(year));
    usage.source = shared ? "snapshot" : "files";
    snapshots.set(year, copy);
  }
  return copy();
}
