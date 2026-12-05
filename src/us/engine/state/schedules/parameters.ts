import type { ResolvedInput, Unit } from "../../../contracts/values.ts";
import type { JurisdictionData, Parameter } from "../../../data/schema.ts";

export type Program = Extract<JurisdictionData["incomeTax"]["schedule"], { status: "available" }>["programs"][number];
export class ScheduleGap extends Error {}

export function returnLine(lines: Readonly<Record<string, number>>, key: string): number {
  const value = lines[key];
  if (!Number.isFinite(value)) throw new ScheduleGap(`Missing or invalid return line: ${key}`);
  return value;
}

export function resolvedAmount(value: ResolvedInput<"USD/year">, key: string): number {
  if (value.status !== "available") throw new ScheduleGap(`${key}: ${value.reason}`);
  return value.value;
}

export function fields(value: Parameter | undefined): Record<string, Parameter> {
  if (!value || typeof value !== "object" || Array.isArray(value) || !("fields" in value)) {
    throw new ScheduleGap("Expected parameter fields");
  }
  return value.fields;
}

export function rows(value: Parameter | undefined): Record<string, Parameter>[] {
  if (!Array.isArray(value) || !value.length) throw new ScheduleGap("Missing parameter rows");
  return value.map(fields);
}

export function number(value: Parameter | undefined, unit: Unit = "USD/year"): number {
  if (!value || typeof value !== "object" || Array.isArray(value) || !("status" in value)) {
    throw new ScheduleGap(`Missing ${unit} parameter`);
  }
  if (value.status !== "available") throw new ScheduleGap(value.reason);
  if (value.unit !== unit) throw new ScheduleGap(`Expected ${unit}, received ${value.unit}`);
  return value.value;
}

export function rate(value: Parameter | undefined): number {
  if (value && typeof value === "object" && !Array.isArray(value) && "unit" in value && value.unit === "percent") {
    return number(value, "percent") / 100;
  }
  return number(value, "fraction");
}

// Decimal places and cents are arithmetic conventions, never tax parameters.
export const round = (value: number, places = 0): number => {
  const scale = 10 ** places;
  return Math.round((value + Number.EPSILON * Math.abs(value)) * scale) / scale;
};

/** Both marginal bands and published (sometimes rounded) bracket base amounts are supported. */
export function bracketTax(
  value: Parameter | undefined,
  income: number,
  method?: "cents-on-base" | "cents-on-excess" | "marginal-rates",
): number {
  const brackets = rows(value);
  let tax = 0;
  let previous = -Infinity;
  let ended = false;
  for (const [index, bracket] of brackets.entries()) {
    const from = number(bracket.from);
    const next = brackets[index + 1];
    const through =
      bracket.through === "unlimited"
        ? Infinity
        : bracket.through
          ? number(bracket.through)
          : next
            ? number(next.from)
            : Infinity;
    if (ended || from <= previous || through <= from || (next && through !== number(next.from))) {
      throw new ScheduleGap("Unordered, overlapping or gapped brackets");
    }
    previous = from;
    const bracketRate = rate(bracket.rate);
    if (income <= through && income >= from) {
      const base = bracket["base-tax"] ?? bracket["tax-at-floor"];
      const excess = (income - from) * bracketRate;
      if (method === "marginal-rates") return tax + excess;
      const baseTax = base === undefined ? tax : number(base);
      return (
        (method === "cents-on-base" ? round(baseTax, 2) : baseTax) +
        (method === "cents-on-excess" ? round(excess, 2) : excess)
      );
    }
    tax += Math.max(0, through - from) * bracketRate;
    ended = through === Infinity;
  }
  throw new ScheduleGap("Taxable income outside bracket coverage");
}

/** Caller chooses the table's range; a missing row inside that range is a gap, never a schedule fallback. */
export function tableTax(value: Parameter | undefined, income: number, column = "tax"): number | undefined {
  for (const row of rows(value)) {
    const from = number(row.from);
    const exclusive = row.below ?? row["through-exclusive"];
    if (income >= from && (exclusive ? income < number(exclusive) : income <= number(row.through))) {
      return number(row[column]);
    }
  }
  return undefined;
}

export function requiredTable(value: Parameter | undefined, income: number, column = "tax"): number {
  const tax = tableTax(value, income, column);
  if (tax === undefined) throw new ScheduleGap("No tax-table row for taxable income");
  return tax;
}

export function midpoint(income: number, width: number): number {
  if (width <= 0) throw new ScheduleGap("Tax-table band width must be positive");
  return Math.floor(income / width) * width + width / 2;
}
