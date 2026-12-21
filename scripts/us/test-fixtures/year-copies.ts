import { deserialize, serialize } from "node:v8";
import type { UsYearData } from "../../../src/us/data/schema.ts";

// Restore the section on its first read, then leave ordinary writable data on the
// private copy. Assigning a replacement first must bypass deserialization entirely.
function defer(target: object, key: string, bytes: Buffer) {
  function store(value: unknown) {
    Object.defineProperty(target, key, { value, writable: true, enumerable: true, configurable: true });
    return value;
  }
  Object.defineProperty(target, key, {
    configurable: true,
    enumerable: true,
    get: () => store(deserialize(bytes)),
    set: store,
  });
}

export function yearCopies(data: UsYearData) {
  // A year is tens of MiB. Copy large independent sections only for states a test uses.
  // Keep federalBenefitLimits and employeePayroll with federal so V8 preserves the
  // shared references created by validateYear. Placeholders retain property order.
  const sources = serialize(data.sources);
  const sections = ["incomeTax", "housingCredits", "localIncome", "sales", "housing", "driving"] as const;
  const columns = data.jurisdictions.map(column => sections.map(key => serialize(column[key])));
  const jurisdictions = data.jurisdictions.map(column => {
    const header = { ...column };
    for (const key of sections) Object.defineProperty(header, key, { value: undefined });
    return header;
  });
  const snapshot = serialize({ ...data, sources: undefined, jurisdictions });
  return (): UsYearData => {
    const year: UsYearData = deserialize(snapshot);
    defer(year, "sources", sources);
    for (const [i, column] of year.jurisdictions.entries()) {
      for (const [j, key] of sections.entries()) defer(column, key, columns[i][j]);
    }
    return year;
  };
}
