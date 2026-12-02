// Node-only collector tools. No network requests or wall-clock metadata enter a derivation.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import {
  type Evidence,
  identifierSchema,
  jurisdictionSchema,
  taxYearSchema,
  type Unit,
} from "../../../src/us/contracts/values.ts";
import { sourcesSchema } from "../../../src/us/data/schema.ts";

export const number = z.number().nonnegative();
export const count = number.int();
export const fraction = number.max(1);
export const sourceId = identifierSchema;
export const header = {
  year: taxYearSchema,
  jurisdiction: jurisdictionSchema,
  sources: sourcesSchema,
  pins: z
    .array(z.strictObject({ source: sourceId, path: z.string().min(1), sha256: z.string().regex(/^[a-f0-9]{64}$/) }))
    .min(1),
};
export const headerSchema = z.strictObject(header);
export type Header = z.infer<typeof headerSchema>;

export function requireThat(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

export function unique(ids: readonly string[], label: string) {
  requireThat(new Set(ids).size === ids.length, `duplicate ${label}`);
}

export function parseInput<S extends z.ZodType<Header>>(schema: S, raw: unknown): z.infer<S> {
  const input = schema.parse(raw);
  unique(
    input.pins.map(p => p.source),
    "source pin",
  );
  requireThat(
    Object.keys(input.sources).sort().join() ===
      input.pins
        .map(p => p.source)
        .sort()
        .join(),
    "each source must have exactly one pinned extract",
  );
  return input;
}

export function evidence(
  input: Header,
  ids: string[],
  derivation: string,
  basis: Evidence["basis"] = "derived",
): Evidence {
  const sources = [...new Set(ids)].sort();
  const vintages = sources.map(id => {
    requireThat(input.sources[id], `unknown source ${id}`);
    return input.sources[id].vintage;
  });
  return {
    sources,
    vintage: [...new Set(vintages)].sort().join("; "),
    basis,
    estimated: true,
    derivation,
  };
}

export function datum<U extends Unit>(value: number, unit: U, source: Evidence) {
  requireThat(Number.isFinite(value) && value >= 0, `invalid derived ${unit}`);
  return { status: "available" as const, value: Object.is(value, -0) ? 0 : value, unit, evidence: source };
}

export function missing<U extends Unit>(unit: U, reason: string) {
  return { status: "missing" as const, unit, reason };
}

export function output<T extends Record<string, unknown>>(input: Header, fields: T) {
  return { year: input.year, jurisdiction: input.jurisdiction, sources: input.sources, ...fields };
}

// Sort object keys by code point, retaining the meaningful order of arrays (tables, periods).
export function serialize(value: unknown): string {
  const canonical = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(canonical);
    if (v && typeof v === "object") {
      return Object.fromEntries(
        Object.entries(v)
          .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
          .map(([k, x]) => [k, canonical(x)]),
      );
    }
    return v;
  };
  return `${JSON.stringify(canonical(value), null, 2)}\n`;
}

export function readPinned(file: string): unknown {
  const raw: unknown = JSON.parse(fs.readFileSync(file, "utf8"));
  const input = headerSchema.parse(
    Object.fromEntries(Object.keys(header).map(k => [k, (raw as Record<string, unknown>)[k]])),
  );
  for (const pin of input.pins) {
    const bytes = fs.readFileSync(path.resolve(path.dirname(file), pin.path));
    requireThat(createHash("sha256").update(bytes).digest("hex") === pin.sha256, `SHA-256 mismatch: ${pin.path}`);
  }
  return raw;
}

export function cli(meta: ImportMeta, derive: (raw: unknown) => unknown) {
  if (!meta.main) return;
  try {
    requireThat(process.argv.length === 3, `usage: node --import tsx ${path.basename(meta.filename)} <extract.json>`);
    process.stdout.write(serialize(derive(readPinned(process.argv[2]))));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
