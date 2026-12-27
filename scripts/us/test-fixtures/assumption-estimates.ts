import { beforeEach } from "node:test";
import { isDeepStrictEqual } from "node:util";
import type { EstimateRequest } from "../../../src/us/ui/topics/estimate.ts";
import { wageComparison } from "../../../src/us/ui/wages/estimate.ts";
import { productionYear } from "./production-year.ts";

// Editors can insert the same answers in different orders. JSON only selects a
// bucket: it cannot distinguish an absent property from an explicit undefined.
export function distinctEstimates<Input, Result>(estimate: (input: Input) => Result) {
  const buckets = new Map<string, { input: Input; result: Result }[]>();
  return (input: Input) => {
    const key = JSON.stringify(input, (_, value) =>
      value && typeof value === "object" && !Array.isArray(value)
        ? Object.fromEntries(
            Object.keys(value)
              .sort()
              .map(k => [k, value[k]]),
          )
        : value,
    );
    const bucket = buckets.get(key) ?? [];
    const hit = bucket.find(item => isDeepStrictEqual(item.input, input));
    if (hit) return structuredClone(hit.result);
    const saved = structuredClone(input);
    const result = estimate(input);
    bucket.push({ input: saved, result: structuredClone(result) });
    buckets.set(key, bucket);
    return result;
  };
}

// Only the request varies. Each test starts with a private copy of the same
// production snapshot and uses the same empty withheld list.
export function assumptionComparisons() {
  let year: ReturnType<typeof productionYear>;
  beforeEach(() => {
    year = productionYear(2026);
  });
  return distinctEstimates((request: EstimateRequest) => wageComparison(request, year, []));
}
