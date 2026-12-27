import { loadYear } from "../../src/data/load.ts";
import type { YearData } from "../../src/data/schema.ts";

// One fixture per test file. Only the validated template stays in the map.
export function createYearFixture() {
  const templates = new Map<number, YearData>();
  return (year: number): YearData => {
    let template = templates.get(year);
    if (!template) {
      template = loadYear(year);
      templates.set(year, template);
    }
    return structuredClone(template);
  };
}
