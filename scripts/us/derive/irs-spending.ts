import { z } from "zod";
import { jurisdictionSchema } from "../../../src/us/contracts/values.ts";
import { spendingSchema } from "../../../src/us/data/schema.ts";
import { cellKey, rowSchema, sortCells } from "./grids.ts";
import {
  cli,
  count,
  datum,
  evidence,
  fraction,
  header,
  output,
  parseInput,
  requireThat,
  sourceId,
  unique,
} from "./shared.ts";

export const irsInput = z.strictObject({
  ...header,
  mode: z.enum(["state-cell", "population-weighted"]),
  tables: z
    .array(
      z.strictObject({
        jurisdiction: jurisdictionSchema,
        source: sourceId,
        headingRateFraction: fraction.positive(),
        rows: z.array(rowSchema).min(1),
      }),
    )
    .min(1),
  population: z
    .strictObject({
      source: sourceId,
      residents: z.array(z.strictObject({ jurisdiction: jurisdictionSchema, count: count.positive() })).min(1),
    })
    .optional(),
});

export function deriveIrsSpending(raw: unknown) {
  const input = parseInput(irsInput, raw);
  requireThat(input.jurisdiction !== "US-AK", "Alaska requires the BLS spending grid");
  unique(
    input.tables.map(t => t.jurisdiction),
    "IRS jurisdiction",
  );
  const tables = [...input.tables].sort((a, b) => a.jurisdiction.localeCompare(b.jurisdiction, "en"));
  const parsed = tables.map(t => {
    const source = input.sources[t.source];
    requireThat(source, `unknown source ${t.source}`);
    const e = evidence(
      input,
      [t.source],
      `IRS annual state tax cells and their ${source.vintage} heading rate carried together to 2026; implied spending = cell / ${t.headingRateFraction}. No current combined-rate substitution.`,
      source.vintage === String(input.year) ? "derived" : "carry-forward",
    );
    return {
      jurisdiction: t.jurisdiction,
      spending: spendingSchema.parse({
        method: "irs-state-cell",
        evidence: e,
        incomeUnit: "USD/year",
        familySizeUnit: "count",
        valueUnit: "USD/year",
        headingRate: datum(t.headingRateFraction, "fraction", e),
        rows: sortCells(t.rows),
      }),
    };
  });
  if (input.mode === "state-cell") {
    requireThat(
      tables.length === 1 && tables[0].jurisdiction === input.jurisdiction,
      "state-cell mode requires only the home IRS table",
    );
    requireThat(!input.population, "population weights belong only to fallback mode");
    return output(input, { sales: { spending: parsed[0].spending } });
  }
  requireThat(
    !tables.some(t => t.jurisdiction === input.jurisdiction),
    "fallback home cannot have a positive IRS table",
  );
  requireThat(input.population, "fallback needs Census populations for every donor");
  requireThat(
    new Set(tables.map(t => input.sources[t.source].vintage)).size === 1,
    "IRS fallback donors must use one common IRS edition",
  );
  unique(
    input.population.residents.map(p => p.jurisdiction),
    "population jurisdiction",
  );
  requireThat(
    input.population.residents
      .map(p => p.jurisdiction)
      .sort()
      .join() ===
      tables
        .map(t => t.jurisdiction)
        .sort()
        .join(),
    "population and positive-rate donor sets must match exactly",
  );
  const canonicalRows = sortCells(tables[0].rows);
  for (const t of tables) {
    requireThat(
      sortCells(t.rows).map(cellKey).join("|") === canonicalRows.map(cellKey).join("|"),
      "IRS donor grids must have identical income/family bounds",
    );
  }
  const population = input.population;
  const total = population.residents.reduce((sum, p) => sum + p.count, 0);
  const e = evidence(
    input,
    [...tables.map(t => t.source), population.source],
    `For each identical income/family cell, sum Census residents × (IRS cell / its source-edition heading fraction), then divide by donor population ${total}. Donors: ${tables.map(t => t.jurisdiction).join(", ")}. 2026 spending proxy; no tax-amount averaging.`,
  );
  const rows = canonicalRows.map((row, i) => ({
    ...row,
    value:
      tables.reduce((sum, t) => {
        const weight = population.residents.find(p => p.jurisdiction === t.jurisdiction)?.count;
        requireThat(weight, "missing population");
        return sum + (weight * sortCells(t.rows)[i].value) / t.headingRateFraction;
      }, 0) / total,
  }));
  return output(input, {
    sales: {
      spending: spendingSchema.parse({
        method: "population-weighted-irs",
        evidence: e,
        incomeUnit: "USD/year",
        familySizeUnit: "count",
        valueUnit: "USD/year",
        rows,
      }),
    },
  });
}

cli(import.meta, deriveIrsSpending);
