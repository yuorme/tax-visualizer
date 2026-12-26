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

const sections = ["incomeTax", "housingCredits", "localIncome", "sales", "housing", "driving"] as const;

export interface PackedYear {
  sources: Buffer;
  columns: Buffer[][];
  rest: Buffer;
}

export function packYear(data: UsYearData): PackedYear {
  // A year is tens of MiB. Copy large independent sections only for states a test uses.
  // Keep federalBenefitLimits and employeePayroll with federal so V8 preserves the
  // shared references created by validateYear. Placeholders retain property order.
  const sources = serialize(data.sources);
  const columns = data.jurisdictions.map(column => sections.map(key => serialize(column[key])));
  const jurisdictions = data.jurisdictions.map(column => {
    const header = { ...column };
    for (const key of sections) Object.defineProperty(header, key, { value: undefined });
    return header;
  });
  return { sources, columns, rest: serialize({ ...data, sources: undefined, jurisdictions }) };
}

export const yearCopies = (data: UsYearData) => packedCopies(packYear(data));

export function packedCopies({ sources, columns, rest }: PackedYear) {
  return (): UsYearData => {
    const year: UsYearData = deserialize(rest);
    defer(year, "sources", sources);
    for (const [i, column] of year.jurisdictions.entries()) {
      for (const [j, key] of sections.entries()) defer(column, key, columns[i][j]);
    }
    return year;
  };
}
