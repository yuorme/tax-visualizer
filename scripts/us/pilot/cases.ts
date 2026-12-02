import type { Scenario } from "./model.ts";

// Same two adults (37, 35), full-year owners with no mortgage, dependents or other income.
export const basic: Scenario = { home: "TX", workers: [{ gross: 49971 }, { gross: 15000 }] };
export const advanced: Scenario = {
  home: "NY",
  workers: [
    { gross: 110000, premium: 3000, traditional: 8000 },
    { gross: 37800, premium: 1200, afterTax: true },
  ],
  homeValue: 350000,
  spending: 20000,
  miles: 10000,
  efficiency: 8,
  homeOverrides: { state: "NY", year: 2026, propertyBill: 3000, salesPercent: 8, countyPercent: 0, cityPercent: 0 },
};
export const before: Scenario = { home: "TX", workers: [{ gross: 24771 }, { gross: 9499 }] };
export const after: Scenario = { ...before, workers: [before.workers[0], { gross: 9500 }] };
export const cap: Scenario = { home: "TX", workers: [{ gross: 185500, premium: 1000 }, { gross: 65501 }] };
