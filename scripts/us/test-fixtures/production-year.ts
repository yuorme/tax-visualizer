import { deserialize, serialize } from "node:v8";
import { loadYear } from "../../../src/us/data/load.ts";
import type { UsYearData } from "../../../src/us/data/schema.ts";
import "./metrics.ts";

// Node isolates test files in child processes. Keep only an immutable snapshot per year in
// this process. V8 preserves the loader's shared references within each independent graph.
// Alternate roots and loader contract tests continue to call loadYear directly.
const snapshots = new Map<number, Buffer>();

export function productionYear(year: number): UsYearData {
  const snapshot = snapshots.get(year);
  if (snapshot) return deserialize(snapshot);
  const data = loadYear(year);
  snapshots.set(year, serialize(data));
  return data;
}
