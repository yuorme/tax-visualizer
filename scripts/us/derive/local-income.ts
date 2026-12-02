import { z } from "zod";
import { periodSchema } from "../../../src/us/contracts/values.ts";
import { localIncomeSchema } from "../../../src/us/data/schema.ts";
import {
  cli,
  count,
  datum,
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

const calculation = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("schedule"),
    baseAtBenchmark: number,
    baseSource: sourceId,
    baseDerivation: z.string().min(1),
    brackets: z.array(z.strictObject({ from: number, rateFraction: fraction })).min(1),
    fixedAnnualAmount: number,
    nonrefundableCredit: number,
  }),
  // Cross-levy credits, statutory rounding and nonuniform fixed fees must be independently worked, not guessed.
  z.strictObject({ kind: z.literal("worksheet"), taxForEffectivePeriod: number, derivation: z.string().min(1) }),
]);
export const localInput = z.strictObject({
  ...header,
  benchmark: z.strictObject({ grossAnnualWages: z.literal(75_000), source: sourceId }),
  populationSource: sourceId,
  statePopulation: count.positive(),
  counties: z
    .array(
      z.strictObject({
        id: sourceId,
        residents: count,
        // County-specific current place counts are fixed before older blocks split taxing-area overlaps.
        places: z.array(
          z.strictObject({
            id: sourceId,
            source: sourceId,
            residents: count,
            areaIds: z.array(sourceId).min(1),
          }),
        ),
        blocksSource: sourceId.optional(),
        blocks: z.array(z.strictObject({ id: z.string().min(1), residents: count })).default([]),
        areas: z
          .array(
            z.strictObject({
              id: sourceId,
              blockIds: z.array(z.string().min(1)).default([]),
              levyKeys: z.array(sourceId),
              noLevySource: sourceId.optional(),
            }),
          )
          .min(1),
      }),
    )
    .min(1),
  levies: z.array(
    z.strictObject({
      key: sourceId,
      id: sourceId,
      component: z.enum(["county", "city"]),
      source: sourceId,
      onlyAboveBenchmark: z.boolean(),
      statutoryBase: z.strictObject({
        kind: z.enum([
          "gross-wages",
          "federal-adjusted-gross-income",
          "state-adjusted-gross-income",
          "state-taxable-income",
          "local-taxable-income",
          "state-income-tax",
          "per-worker",
        ]),
        definition: z.string().min(1),
      }),
      effective: periodSchema,
      calculation,
    }),
  ),
});

/** Exact integer largest-remainder allocation; stable ID breaks ties, never input row order. */
export function allocate(residents: number, weights: { id: string; weight: number }[]) {
  if (residents === 0) return new Map(weights.map(w => [w.id, 0]));
  const denominator = weights.reduce((sum, w) => sum + BigInt(w.weight), 0n);
  requireThat(denominator > 0n, "county allocation needs positive block population");
  const rows = weights.map(w => {
    const numerator = BigInt(residents) * BigInt(w.weight);
    return { id: w.id, residents: Number(numerator / denominator), remainder: numerator % denominator };
  });
  const unallocated = residents - rows.reduce((sum, r) => sum + r.residents, 0);
  const ranked = [...rows].sort((a, b) =>
    a.remainder === b.remainder ? (a.id < b.id ? -1 : a.id > b.id ? 1 : 0) : a.remainder > b.remainder ? -1 : 1,
  );
  for (let i = 0; i < unallocated; i++) ranked[i].residents++;
  return new Map(rows.map(r => [r.id, r.residents]));
}

export function deriveLocalIncome(raw: unknown) {
  const input = parseInput(localInput, raw);
  requireThat(input.jurisdiction !== "US-DC", "DC local lines are inapplicable; do not derive county/city rates");
  unique(
    input.counties.map(c => c.id),
    "county",
  );
  unique(
    input.counties.flatMap(c => c.blocks.map(b => b.id)),
    "Census block",
  );
  unique(
    input.counties.flatMap(c => c.areas.map(a => a.id)),
    "taxing area",
  );
  unique(
    input.levies.map(l => l.key),
    "levy key",
  );
  requireThat(
    input.counties.reduce((sum, c) => sum + c.residents, 0) === input.statePopulation,
    "county populations must reconcile to state population",
  );
  for (const levy of input.levies) {
    requireThat(
      levy.effective.from >= `${input.year}-01-01` && levy.effective.through <= `${input.year}-12-31`,
      "levy dates must lie in the tax year",
    );
    requireThat(
      input.levies.every(l => l.id !== levy.id || l.component === levy.component),
      "a district levy must belong to one component only",
    );
  }
  const usedKeys = new Set(input.counties.flatMap(c => c.areas.flatMap(a => a.levyKeys)));
  requireThat(
    input.levies.every(l => usedKeys.has(l.key)),
    "unused levy schedule",
  );
  const gross = input.benchmark.grossAnnualWages;
  const yearDays = (Date.parse(`${input.year + 1}-01-01`) - Date.parse(`${input.year}-01-01`)) / 86_400_000;
  const calculated = new Map(
    input.levies.map(levy => {
      const c = levy.calculation;
      let amount: number;
      let derivation: string;
      let sources = [levy.source, input.benchmark.source];
      if (c.kind === "worksheet") {
        amount = c.taxForEffectivePeriod;
        derivation = c.derivation;
      } else {
        requireThat(levy.statutoryBase.kind !== "per-worker", "per-worker fees require a period worksheet");
        requireThat(
          c.brackets[0].from === 0 && c.brackets.every((b, i) => i === 0 || b.from > c.brackets[i - 1].from),
          "marginal brackets must start at zero and increase",
        );
        if (levy.statutoryBase.kind === "gross-wages")
          requireThat(c.baseAtBenchmark === gross, "gross-wage base must equal benchmark gross");
        const schedule = c.brackets.reduce(
          (sum, b, i) =>
            sum +
            Math.max(0, Math.min(c.baseAtBenchmark, c.brackets[i + 1]?.from ?? Infinity) - b.from) * b.rateFraction,
          0,
        );
        const days = (Date.parse(levy.effective.through) - Date.parse(levy.effective.from)) / 86_400_000 + 1;
        amount = (Math.max(0, schedule + c.fixedAnnualAmount - c.nonrefundableCredit) * days) / yearDays;
        derivation = `${c.baseDerivation} Base ${c.baseAtBenchmark}; marginal brackets ${JSON.stringify(c.brackets)}; add annual fixed ${c.fixedAnnualAmount}, subtract nonrefundable credit ${c.nonrefundableCredit}, floor at zero; multiply ${days}/${yearDays} for uniform benchmark wages. Use a worksheet for other timing or statutory rounding.`;
        sources = [...sources, c.baseSource];
      }
      requireThat(!levy.onlyAboveBenchmark || amount === 0, "above-benchmark-only levy must be zero at benchmark");
      const e = evidence(input, sources, derivation);
      return [
        levy.key,
        {
          id: levy.id,
          component: levy.component,
          onlyAboveBenchmark: levy.onlyAboveBenchmark,
          statutoryBase: levy.statutoryBase,
          effective: levy.effective,
          evidence: e,
          annualTaxAtBenchmark: datum(amount, "USD/year", e),
          effectivePercentOfGross: datum((amount / gross) * 100, "percent", {
            ...e,
            derivation: `${derivation} Period liability ${amount} / gross ${gross} × 100.`,
          }),
        },
      ] as const;
    }),
  );
  const allSources = [
    input.populationSource,
    input.benchmark.source,
    ...input.counties.flatMap(c => [...c.places.map(p => p.source), ...(c.blocksSource ? [c.blocksSource] : [])]),
    ...input.levies.flatMap(l =>
      l.calculation.kind === "schedule" ? [l.source, l.calculation.baseSource] : [l.source],
    ),
    ...input.counties.flatMap(c => c.areas.flatMap(a => (a.noLevySource ? [a.noLevySource] : []))),
  ];
  const e = evidence(
    input,
    allSources,
    `Within each county, preserve current place resident counts and assign county residents minus place residents to the non-place remainder. Use older Census block shares only to split taxing-area overlaps within each place or remainder, using integer largest remainders (ties by area ID). Include verified untaxed areas. Area residents reconcile to county counts and state total ${input.statePopulation}. At single-worker gross ${gross}, no dependents, same residence/work locality, weight each area's period local dollars / gross × 100 by residents / state total. County and city each include their assigned district levies once; Basic is their sum.`,
  );
  const areas = [...input.counties]
    .sort((a, b) => a.id.localeCompare(b.id, "en"))
    .flatMap(county => {
      const blockCounts = new Map(county.blocks.map(b => [b.id, b.residents]));
      const assignedBlocks = county.areas.flatMap(a => a.blockIds);
      unique(assignedBlocks, "block allocation");
      requireThat(
        assignedBlocks.length === blockCounts.size && assignedBlocks.every(id => blockCounts.has(id)),
        "every Census block must be allocated exactly once",
      );
      requireThat(county.blocks.length === 0 || county.blocksSource, "Census block allocations need a source");
      unique(
        county.places.map(p => p.id),
        "county place",
      );
      const placedAreas = county.places.flatMap(p => p.areaIds);
      unique(placedAreas, "place area assignment");
      requireThat(
        placedAreas.every(id => county.areas.some(a => a.id === id)),
        "unknown place area",
      );
      const placeResidents = county.places.reduce((sum, p) => sum + p.residents, 0);
      requireThat(placeResidents <= county.residents, "place counts exceed county residents");
      const allocated = new Map<string, number>();
      const split = (residents: number, ids: string[]) => {
        requireThat(ids.length > 0 || residents === 0, "county remainder needs an area, including untaxed residents");
        if (ids.length === 1) {
          allocated.set(ids[0], residents);
          return;
        }
        const weights = ids.map(id => {
          const area = county.areas.find(a => a.id === id);
          requireThat(area, `unknown allocation area ${id}`);
          requireThat(
            residents === 0 || (county.blocksSource && area.blockIds.length > 0),
            "overlapping taxing areas need sourced Census blocks",
          );
          return { id, weight: area.blockIds.reduce((sum, block) => sum + (blockCounts.get(block) ?? 0), 0) };
        });
        for (const [id, count] of allocate(residents, weights)) allocated.set(id, count);
      };
      for (const place of county.places) {
        requireThat(
          input.sources[place.source]?.vintage === input.sources[input.populationSource]?.vintage,
          "place and county estimates must use a common population vintage",
        );
        split(place.residents, place.areaIds);
      }
      split(
        county.residents - placeResidents,
        county.areas.filter(a => !placedAreas.includes(a.id)).map(a => a.id),
      );
      return [...county.areas]
        .sort((a, b) => a.id.localeCompare(b.id, "en"))
        .map(area => {
          unique(area.levyKeys, "area levy key");
          requireThat(
            area.levyKeys.length > 0 || area.noLevySource,
            "untaxed areas need a source verifying no employee levy",
          );
          const levies = [...area.levyKeys].sort().map(key => {
            const levy = calculated.get(key);
            requireThat(levy, `unknown levy ${key}`);
            return levy;
          });
          const countyTax = levies
            .filter(l => l.component === "county")
            .reduce((sum, l) => sum + l.annualTaxAtBenchmark.value, 0);
          const cityTax = levies
            .filter(l => l.component === "city")
            .reduce((sum, l) => sum + l.annualTaxAtBenchmark.value, 0);
          return {
            id: area.id,
            residents: datum(allocated.get(area.id) ?? 0, "count", e),
            countyAnnualTaxAtBenchmark: datum(countyTax, "USD/year", e),
            cityAnnualTaxAtBenchmark: datum(cityTax, "USD/year", e),
            levies,
          };
        });
    });
  const weighted = (component: "county" | "city") =>
    (areas.reduce(
      (sum, a) =>
        sum +
        a.residents.value *
          (component === "county" ? a.countyAnnualTaxAtBenchmark.value : a.cityAnnualTaxAtBenchmark.value),
      0,
    ) *
      100) /
    input.statePopulation /
    gross;
  const county = weighted("county");
  const city = weighted("city");
  const populationEvidence = evidence(
    input,
    [input.populationSource],
    "Census county/state resident estimates retained as the 2026 allocation denominators.",
    "survey-proxy",
  );
  return output(input, {
    localIncome: localIncomeSchema.parse({
      status: "available",
      countyEffectivePercentOfGross: datum(county, "percent", e),
      cityEffectivePercentOfGross: datum(city, "percent", e),
      basicEffectivePercentOfGross: datum(county + city, "percent", e),
      benchmark: {
        filingStatus: "single",
        grossAnnualWages: datum(
          gross,
          "USD/year",
          evidence(
            input,
            [input.benchmark.source],
            "Selected single-worker benchmark; no dependents; same residence and workplace.",
          ),
        ),
        dependents: 0,
        residenceAndWork: "same-locality",
      },
      population: { stateTotal: datum(input.statePopulation, "count", populationEvidence), areas },
    }),
  });
}

cli(import.meta, deriveLocalIncome);
