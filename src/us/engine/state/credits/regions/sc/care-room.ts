import { CoverageError } from "../../shared.ts";
import type { CreditEnvironment } from "../../types.ts";
import { personal } from "./arkansas.ts";
import { familySize, kentuckyRoom } from "./rules.ts";

// Forms AR1000F and 740 combine spouse columns before applying one household care credit.
export function careRoom(env: CreditEnvironment) {
  const { input } = env;
  const arkansas = input.data.jurisdiction === "US-AR";
  const revised = env.applied.has("ky-family-size-v2");
  const prior = arkansas ? "ar-personal-tax-credit" : revised ? "ky-family-size-v2" : "ky-family-size-tax-credit";
  const own = Math.max(
    0,
    input.schedule.taxBeforeCredits - (env.applied.get(prior) ?? 0) - (env.applied.get("ky-personal-v1") ?? 0),
  );
  if (input.base.adultIds.length === input.filingUnit.adults.length)
    return { total: own, allocate: (award: number) => award };

  const other = env.selectedUnits?.find(unit => unit.base.unitId !== input.base.unitId);
  if (!other)
    throw new CoverageError("selectedUnits", "The combined care credit requires both selected spouse columns.");
  const set = input.data.incomeTax.credits;
  const rule = set.status === "available" && set.programs.find(p => p.program === prior);
  if (!rule) throw new CoverageError(prior, "Missing preceding credit on the combined return.");
  const otherEnv = {
    ...env,
    input: { ...input, base: { ...other.base, adultIds: [...other.base.adultIds] }, schedule: other.schedule },
  };
  const otherCredit = (arkansas ? personal : familySize).calculate(otherEnv, rule);
  const beforeFamily = revised
    ? kentuckyRoom(input, other.base.adultIds, other.schedule.taxBeforeCredits)
    : other.schedule.taxBeforeCredits;
  const otherRoom = Math.max(0, beforeFamily - otherCredit.amount);
  const primary = input.base.adultIds.includes(input.filingUnit.adults[0].id);
  return {
    total: own + otherRoom,
    allocate: (award: number) => (primary ? Math.min(own, award) : Math.max(0, award - otherRoom)),
  };
}
