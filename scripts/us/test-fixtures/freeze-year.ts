import type { UsYearData } from "../../../src/us/data/schema.ts";

// Only for fresh loader graphs. Freeze each record or array before exposing it, preserving
// aliases. Mutation tests can structuredClone just the part they need.
export function freezeYear(year: UsYearData): UsYearData {
  const frozen = new WeakSet<object>();
  function freeze<T extends object>(value: T): T {
    if (frozen.has(value)) return value;
    frozen.add(value);
    for (const [key, child] of Object.entries(value)) {
      // trackEvidence wraps nested reads in proxies. JS requires a frozen data property
      // to return its exact value, but a getter lets the tracker wrap the result.
      if (child !== null && typeof child === "object") {
        Object.defineProperty(value, key, { get: () => freeze(child) });
      }
    }
    return Object.freeze(value);
  }
  return freeze(year);
}
