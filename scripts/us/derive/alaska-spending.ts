import { z } from "zod";
import { spendingSchema } from "../../../src/us/data/schema.ts";
import { type Bounds, bounds, boundsSchema, contains, orderedBounds, sortCells } from "./grids.ts";
import {
  cli,
  count,
  evidence,
  fraction,
  header,
  number,
  output,
  parseInput,
  requireThat,
  sourceId,
  unique,
} from "./shared.ts";

const survey = z.enum(["interview", "diary"]);
export const alaskaInput = z.strictObject({
  ...header,
  ceSource: sourceId,
  normalization: z.string().min(1),
  categories: z
    .array(
      z.strictObject({
        id: sourceId,
        survey,
        taxabilitySource: sourceId,
        taxableFraction: fraction,
        includedSalesTaxRateFraction: fraction,
      }),
    )
    .min(1),
  records: z
    .array(
      z.strictObject({
        id: z.string().min(1),
        survey,
        incomeBeforeTaxes: z.number(),
        familySize: count.positive(),
        calendarWeight: number.positive(),
        annualizationFactor: number.positive(),
        expenditures: z.record(sourceId, z.number()),
      }),
    )
    .min(1),
  cells: z
    .array(
      z.strictObject({
        ...bounds,
        sampleBounds: boundsSchema.optional(),
        poolingReason: z.string().min(1).optional(),
      }),
    )
    .min(1),
});

export function deriveAlaskaSpending(raw: unknown) {
  const input = parseInput(alaskaInput, raw);
  requireThat(input.jurisdiction === "US-AK", "BLS method is Alaska-only");
  unique(
    input.categories.map(c => c.id),
    "CE category",
  );
  unique(
    input.records.map(r => r.id),
    "CE observation",
  );
  const categories = [...input.categories].sort((a, b) => a.id.localeCompare(b.id, "en"));
  const records = [...input.records].sort((a, b) => a.id.localeCompare(b.id, "en"));
  for (const r of records) {
    requireThat(
      Object.keys(r.expenditures).sort().join() ===
        categories
          .filter(c => c.survey === r.survey)
          .map(c => c.id)
          .sort()
          .join(),
      `CE observation ${r.id}: every selected category in its survey must be explicit, including zero`,
    );
  }
  const pools: { targetBounds: Bounds; sampleBounds: Bounds; observations: number; reason?: string }[] = [];
  const rows = sortCells(input.cells).map(cell => {
    orderedBounds(cell);
    const { incomeFrom, incomeThrough, familySizeFrom, familySizeThrough } = cell;
    const targetBounds = { incomeFrom, incomeThrough, familySizeFrom, familySizeThrough };
    const sample = cell.sampleBounds ?? targetBounds;
    orderedBounds(sample);
    requireThat(
      sample.incomeFrom <= cell.incomeFrom &&
        (sample.incomeThrough ?? Infinity) >= (cell.incomeThrough ?? Infinity) &&
        sample.familySizeFrom <= cell.familySizeFrom &&
        (sample.familySizeThrough ?? Infinity) >= (cell.familySizeThrough ?? Infinity),
      "pooled sample must contain its target cell",
    );
    if (cell.sampleBounds) requireThat(cell.poolingReason, "explicit sample pooling needs a reason");
    let value = 0;
    const selected = records.filter(r => contains(sample, Math.max(0, Math.floor(r.incomeBeforeTaxes)), r.familySize));
    for (const c of categories) {
      const observations = selected.filter(r => r.survey === c.survey);
      const weight = observations.reduce((sum, r) => sum + r.calendarWeight, 0);
      requireThat(weight > 0, `empty CE ${c.survey} sample for cell; supply documented pooling`);
      value +=
        ((observations.reduce((sum, r) => sum + r.calendarWeight * r.expenditures[c.id] * r.annualizationFactor, 0) /
          weight) *
          c.taxableFraction) /
        (1 + c.includedSalesTaxRateFraction);
    }
    requireThat(
      Number.isFinite(value) && value >= 0,
      "final spending cell must be finite and nonnegative after refunds",
    );
    pools.push({
      targetBounds,
      sampleBounds: sample,
      observations: selected.length,
      ...(cell.poolingReason ? { reason: cell.poolingReason } : {}),
    });
    return {
      ...targetBounds,
      value,
    };
  });
  const e = evidence(
    input,
    [input.ceSource, ...categories.map(c => c.taxabilitySource)],
    `BLS CE income-before-tax/family-size grid used for Alaska. ${input.normalization} For each source-selected category, sum calendarWeight × signed expenditure × annualizationFactor / sum calendarWeight within its own survey; multiply taxable fraction and divide by (1 + source-period included sales tax fraction), then sum categories. Negative incomes grouped at zero; whole-dollar income bounds. Pools: ${JSON.stringify(pools)}.`,
    "survey-proxy",
  );
  return output(input, {
    sales: {
      spending: spendingSchema.parse({
        method: "bls-alaska",
        evidence: e,
        incomeUnit: "USD/year",
        familySizeUnit: "count",
        valueUnit: "USD/year",
        rows,
      }),
    },
  });
}

cli(import.meta, deriveAlaskaSpending);
