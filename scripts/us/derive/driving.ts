import { z } from "zod";
import { jurisdictionDataSchema } from "../../../src/us/data/schema.ts";
import {
  cli,
  count,
  datum,
  evidence,
  header,
  number,
  output,
  parseInput,
  requireThat,
  sourceId,
  unique,
} from "./shared.ts";

export const roadClasses = [
  "rural-interstate",
  "rural-other-arterials",
  "rural-other",
  "urban-interstate",
  "urban-other-arterials",
  "urban-other",
] as const;
export const drivingInput = z.strictObject({
  ...header,
  vm2Source: sourceId,
  vm4Source: sourceId,
  driversSource: sourceId,
  licensedDrivers: count.positive(),
  roads: z
    .array(
      z.strictObject({
        id: z.enum(roadClasses),
        millionVehicleMiles: number,
        carPercent: number.max(100).nullable(),
        lightTruckPercent: number.max(100).nullable(),
      }),
    )
    .length(roadClasses.length),
});

export function deriveDriving(raw: unknown) {
  const input = parseInput(drivingInput, raw);
  const ids = [input.vm2Source, input.vm4Source, input.driversSource];
  const source = evidence(input, ids, "FHWA resident driving proxy; includes visitors' travel.");
  requireThat(
    new Set(ids.map(id => input.sources[id].vintage)).size === 1,
    "FHWA VM-2, VM-4 and drivers must use a common vintage",
  );
  unique(
    input.roads.map(r => r.id),
    "road class",
  );
  const roads = [...input.roads].sort((a, b) => a.id.localeCompare(b.id, "en"));
  let lightDutyMiles = 0;
  for (const road of roads) {
    if (road.carPercent === null || road.lightTruckPercent === null) {
      requireThat(road.millionVehicleMiles === 0, "missing VM-4 shares for positive VM-2 miles");
      continue;
    }
    requireThat(road.carPercent + road.lightTruckPercent <= 100, "car and light-truck shares exceed 100 percent");
    lightDutyMiles += (road.millionVehicleMiles * 1_000_000 * (road.carPercent + road.lightTruckPercent)) / 100;
  }
  const numerator = {
    ...source,
    derivation: `Sum VM-2 million vehicle-miles × 1,000,000 × (VM-4 passenger-car % + light-truck %) / 100, matching all six rural/urban road classes: ${lightDutyMiles} miles/year.`,
  };
  const driverEvidence = evidence(
    input,
    [input.driversSource],
    "DL-201 licensed driver count retained as the denominator; used as a 2026 resident proxy.",
    "survey-proxy",
  );
  const driving = jurisdictionDataSchema.shape.driving.omit({ gasoline: true }).parse({
    lightDutyMiles: datum(lightDutyMiles, "miles/year", numerator),
    licensedDrivers: datum(input.licensedDrivers, "count", driverEvidence),
    milesPerDriver: datum(lightDutyMiles / input.licensedDrivers, "miles/driver/year", {
      ...source,
      derivation: `${numerator.derivation} Divide ${lightDutyMiles} by ${input.licensedDrivers} licensed drivers, without rounding.`,
    }),
  });
  return output(input, { driving });
}

cli(import.meta, deriveDriving);
