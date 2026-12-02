import { z } from "zod";
import { jurisdictionDataSchema } from "../../../src/us/data/schema.ts";
import { cli, datum, evidence, header, missing, number, output, parseInput, sourceId } from "./shared.ts";

export const housingInput = z.strictObject({
  ...header,
  acs: z.strictObject({
    source: sourceId,
    series: z.literal("acs1"),
    ownerUniverse: z.literal("Owner-occupied housing units"),
    B25077_001E: number.nullable(),
    B25090_001E: number.nullable(),
    B25082_001E: number.nullable(),
    B25064_001E: number.nullable(),
  }),
});

export function deriveHousing(raw: unknown) {
  const input = parseInput(housingInput, raw);
  const acs = input.acs;
  const proxy = evidence(
    input,
    [acs.source],
    "ACS one-year state estimates used as 2026 household housing proxies, without inflation adjustment.",
    "survey-proxy",
  );
  const rate = evidence(
    input,
    [acs.source],
    `B25090_001E / B25082_001E = ${acs.B25090_001E} / ${acs.B25082_001E}; identical ACS vintage, geography and owner-occupied universe. No median ratio.`,
  );
  const housing = jurisdictionDataSchema.shape.housing.parse({
    medianOwnerValue:
      acs.B25077_001E === null
        ? missing("USD", "ACS B25077 suppressed or unavailable")
        : datum(acs.B25077_001E, "USD", proxy),
    aggregateOwnerTaxes:
      acs.B25090_001E === null
        ? missing("USD/year", "ACS B25090 suppressed or unavailable")
        : datum(acs.B25090_001E, "USD/year", proxy),
    aggregateOwnerValue:
      acs.B25082_001E === null
        ? missing("USD", "ACS B25082 suppressed or unavailable")
        : datum(acs.B25082_001E, "USD", proxy),
    monthlyGrossRent:
      acs.B25064_001E === null
        ? missing("USD/month", "ACS B25064 suppressed or unavailable")
        : datum(acs.B25064_001E, "USD/month", proxy),
    ownerEffectiveRate:
      acs.B25090_001E === null || acs.B25082_001E === null || acs.B25082_001E === 0
        ? missing("fraction", "ACS aggregate ratio requires an available tax numerator and positive value denominator")
        : datum(acs.B25090_001E / acs.B25082_001E, "fraction", rate),
  });
  return output(input, { housing });
}

cli(import.meta, deriveHousing);
