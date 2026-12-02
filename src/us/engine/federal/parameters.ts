import type { FilingUnit } from "../../contracts/household.ts";
import type { WorkerWageBases } from "../../contracts/stages.ts";
import type { Covered, Datum, FilingStatus, ResolvedInput, Unit } from "../../contracts/values.ts";
import type { FederalData, Parameter, ProgramSet } from "../../data/schema.ts";

export class CoverageError extends Error {
  constructor(
    readonly path: string,
    reason: string,
  ) {
    super(reason);
  }
}

export function covered<T>(calculate: () => T): Covered<T> {
  try {
    return { status: "complete", value: calculate() };
  } catch (error) {
    if (!(error instanceof CoverageError)) throw error;
    return { status: "incomplete", gaps: [{ path: error.path, reason: error.message }] };
  }
}

export function validateWorkerIds(unit: FilingUnit, workers: readonly WorkerWageBases[]): void {
  if (
    workers.length !== unit.adults.length ||
    new Set(workers.map(w => w.workerId)).size !== workers.length ||
    unit.adults.some(a => !workers.some(w => w.workerId === a.id))
  ) {
    throw new CoverageError("workers", "Wage bases must include each adult exactly once");
  }
}

export type Program = Extract<ProgramSet, { status: "available" }>["programs"][number];
export type Fields = Record<string, Parameter>;

export function group(value: Parameter | undefined, path: string): Fields {
  if (!value || typeof value !== "object" || !("fields" in value)) {
    throw new CoverageError(path, "Expected a parameter group");
  }
  return value.fields;
}

export function rows(value: Parameter | undefined, path: string): Fields[] {
  if (!Array.isArray(value) || !value.length) throw new CoverageError(path, "Expected nonempty parameter rows");
  return value.map((row, index) => group(row, `${path}.${index}`));
}

export function number(fields: Fields, key: string, unit: Unit): number {
  const value = fields[key];
  if (!value || typeof value !== "object" || !("status" in value) || value.unit !== unit) {
    throw new CoverageError(key, `Expected a ${unit} datum`);
  }
  if (value.status !== "available") throw new CoverageError(key, value.reason);
  return value.value;
}

export function positive(fields: Fields, key: string, unit: Unit): number {
  const value = number(fields, key, unit);
  if (value <= 0) throw new CoverageError(key, "Expected a positive parameter");
  return value;
}

export function byStatus(fields: Fields, key: string, status: FilingStatus): number {
  return number(group(fields[key], key), status, "USD/year");
}

export function program(data: FederalData, set: "incomeTax" | "payroll", id: string, status: FilingStatus): Program {
  const collection = data[set];
  if (collection.status !== "available") throw new CoverageError(set, collection.reason);
  const matches = collection.programs.filter(p => p.program === id && p.filingStatuses.includes(status));
  if (matches.length !== 1) throw new CoverageError(id, "Expected exactly one applicable formula program");
  const selected = matches[0];
  if (selected.effective.from !== `${data.year}-01-01` || selected.effective.through !== `${data.year}-12-31`) {
    throw new CoverageError(id, "Partial-year federal programs are not implemented");
  }
  return selected;
}

export function resolve<U extends Unit>(entered: number | undefined, fallback: Datum<U>): ResolvedInput<U> {
  if (entered !== undefined) {
    return { status: "available", value: entered, unit: fallback.unit, origin: "User-entered", estimated: false };
  }
  return fallback.status === "available" ? { ...fallback, origin: "Default" } : fallback;
}

export function amount(input: ResolvedInput, path: string): number {
  if (input.status !== "available") throw new CoverageError(path, input.reason);
  return input.value;
}
