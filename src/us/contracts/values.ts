import { z } from "zod";

export const taxYearSchema = z.literal(2026);
export const jurisdictionSchema = z.enum([
  "US-AL",
  "US-AK",
  "US-AZ",
  "US-AR",
  "US-CA",
  "US-CO",
  "US-CT",
  "US-DE",
  "US-DC",
  "US-FL",
  "US-GA",
  "US-HI",
  "US-ID",
  "US-IL",
  "US-IN",
  "US-IA",
  "US-KS",
  "US-KY",
  "US-LA",
  "US-ME",
  "US-MD",
  "US-MA",
  "US-MI",
  "US-MN",
  "US-MS",
  "US-MO",
  "US-MT",
  "US-NE",
  "US-NV",
  "US-NH",
  "US-NJ",
  "US-NM",
  "US-NY",
  "US-NC",
  "US-ND",
  "US-OH",
  "US-OK",
  "US-OR",
  "US-PA",
  "US-RI",
  "US-SC",
  "US-SD",
  "US-TN",
  "US-TX",
  "US-UT",
  "US-VT",
  "US-VA",
  "US-WA",
  "US-WV",
  "US-WI",
  "US-WY",
]);
export type Jurisdiction = z.infer<typeof jurisdictionSchema>;
export const filingStatusSchema = z.enum(["single", "head-of-household", "married-filing-jointly"]);
export type FilingStatus = z.infer<typeof filingStatusSchema>;
// Separate federal returns remain outside launch scope; a state can split a federal joint return.
export const stateFilingStatusSchema = z.enum([...filingStatusSchema.options, "married-filing-separately"]);
export type StateFilingStatus = z.infer<typeof stateFilingStatusSchema>;
export const nonnegativeSchema = z.number().nonnegative(); // Zod rejects NaN and Infinity.
export const percentSchema = nonnegativeSchema.max(100);
export const dateSchema = z.iso.date();
export const identifierSchema = z.string().regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/);
export const unitSchema = z.enum([
  "USD",
  "USD/year",
  "USD/month",
  "USD/week",
  "USD/US-gallon",
  "fraction",
  "multiplier",
  "percent",
  "miles/year",
  "miles/driver/year",
  "L/100km",
  "km/mile",
  "L/US-gallon",
  "count",
  "years",
  "months",
  "days",
  "weeks/year",
]);
export type Unit = z.infer<typeof unitSchema>;

export const evidenceSchema = z
  .strictObject({
    sources: z.array(identifierSchema).min(1),
    vintage: z.string().min(1),
    basis: z.enum(["published", "derived", "survey-proxy", "carry-forward"]),
    estimated: z.boolean(),
    derivation: z.string().min(1).optional(),
  })
  .superRefine((e, ctx) => {
    if (e.basis !== "published") {
      if (!e.estimated)
        ctx.addIssue({ code: "custom", path: ["estimated"], message: "derived/proxy/carried data must be estimated" });
      if (!e.derivation)
        ctx.addIssue({ code: "custom", path: ["derivation"], message: "explain the derivation or fallback" });
    }
  });
export type Evidence = z.infer<typeof evidenceSchema>;

/** Preserve every contributing source and vintage for a derived default. */
export function derivedEvidence(inputs: readonly { evidence: Evidence }[], derivation: string): Evidence {
  return {
    sources: [...new Set(inputs.flatMap(i => i.evidence.sources))],
    vintage: [...new Set(inputs.map(i => i.evidence.vintage))].join("; "),
    basis: "derived",
    estimated: true,
    derivation,
  };
}

export const missingSchema = z.strictObject({ status: z.literal("missing"), reason: z.string().min(1) });
export const inapplicableSchema = z.strictObject({
  status: z.literal("inapplicable"),
  reason: z.string().min(1),
  evidence: evidenceSchema,
});

/** Persisted numeric parameters always carry units and evidence; missing is never converted to zero. */
export function datumSchema<U extends Unit>(unit: U) {
  return z.discriminatedUnion("status", [
    z
      .strictObject({
        status: z.literal("available"),
        value: nonnegativeSchema,
        unit: z.literal(unit),
        evidence: evidenceSchema,
      })
      .superRefine((d, ctx) => {
        if (unit === "count" && !Number.isInteger(d.value)) {
          ctx.addIssue({ code: "custom", path: ["value"], message: "counts must be integers" });
        }
        if ((unit === "percent" && d.value > 100) || (unit === "fraction" && d.value > 1)) {
          ctx.addIssue({ code: "custom", path: ["value"], message: `out of range for ${unit}` });
        }
      }),
    missingSchema.extend({ unit: z.literal(unit) }),
    inapplicableSchema.extend({ unit: z.literal(unit) }),
  ]);
}
export type Datum<U extends Unit = Unit> =
  | { status: "available"; value: number; unit: U; evidence: Evidence }
  | { status: "missing"; unit: U; reason: string }
  | { status: "inapplicable"; unit: U; reason: string; evidence: Evidence };

/** Runtime provenance is returned by the engine, never fabricated by the renderer. */
export type ResolvedInput<U extends Unit = Unit> =
  | {
      status: "available";
      value: number;
      unit: U;
      origin: "Default";
      evidence: Evidence;
      assumption?: string;
      credits?: readonly LineCredit[];
      guessed?: number;
    }
  | {
      status: "available";
      value: number;
      unit: U;
      origin: "User-entered";
      estimated: false;
      guessed?: number;
    }
  | { status: "missing"; unit: U; reason: string; path?: string; gaps?: readonly CoverageGap[] }
  | { status: "inapplicable"; unit: U; reason: string; evidence: Evidence };

/** A credit or refund that a tax line's amount already counts. */
export interface LineCredit {
  programId: string;
  /** Dollars applied, after any limit. */
  amount: number;
  /** Money paid back. Any other credit only lowers this line's own tax or bill. */
  refundable: boolean;
}

export interface CoverageGap {
  path: string;
  reason: string;
}
export type Covered<T> = { status: "complete"; value: T } | { status: "incomplete"; gaps: CoverageGap[] };

/** Inclusive dates. Tax-year containment is checked by the year loader. */
export const periodSchema = z
  .strictObject({ from: dateSchema, through: dateSchema })
  .refine(p => p.from <= p.through, "effective dates must be ordered");
