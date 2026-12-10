import { z } from "zod";
import { dateSchema, evidenceSchema, taxYearSchema } from "../../contracts/values.ts";
import { sourcesSchema } from "../../data/schema.ts";

export const currencySchema = z.enum(["USD", "CAD"]);
export type Currency = z.infer<typeof currencySchema>;

/** One dated rate in Canadian dollars per US dollar. An annual average is final; anything else is a stand-in. */
export const fxSchema = z
  .strictObject({
    year: taxYearSchema,
    cadPerUsd: z.strictObject({
      value: z.number().positive(),
      unit: z.literal("CAD/USD"),
      kind: z.enum(["annual-average", "daily-average"]),
      observedOn: dateSchema,
      evidence: evidenceSchema,
    }),
    sources: sourcesSchema,
  })
  .superRefine((fx, ctx) => {
    const { observedOn, kind, evidence } = fx.cadPerUsd;
    if (!observedOn.startsWith(`${fx.year}-`))
      ctx.addIssue({ code: "custom", path: ["cadPerUsd", "observedOn"], message: "rate must be observed in its year" });
    if (kind !== "annual-average" && !evidence.estimated)
      ctx.addIssue({
        code: "custom",
        path: ["cadPerUsd", "evidence", "estimated"],
        message: "a rate standing in for the annual average must be estimated",
      });
    for (const id of evidence.sources)
      if (!Object.hasOwn(fx.sources, id))
        ctx.addIssue({ code: "custom", path: ["cadPerUsd", "evidence", "sources"], message: `unknown source ${id}` });
  });
export type Fx = z.infer<typeof fxSchema>;

export function parseFx(raw: unknown): Fx {
  return fxSchema.parse(raw);
}

/** Exact conversion at the dated rate; callers round only where an engine takes whole-dollar entries. */
export function convert(amount: number, from: Currency, to: Currency, fx: Fx): number {
  if (from === to) return amount;
  return from === "USD" ? amount * fx.cadPerUsd.value : amount / fx.cadPerUsd.value;
}
