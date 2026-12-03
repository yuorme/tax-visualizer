import type { Evidence } from "../../../contracts/values.ts";
import { CoverageError } from "./shared.ts";
import type { CreditInput, SelectedCreditUnit } from "./types.ts";

export interface SelectedUnitInput extends SelectedCreditUnit {
  /** Provenance accompanying these upstream results, if available. */
  readonly evidence?: readonly Evidence[];
}

/** Bind one candidate. Calls must pass the same P6a/P6b objects the caller selected together. */
export function bindSelectedUnits(selected: readonly SelectedUnitInput[]) {
  const originals = selected.map(({ base, schedule }) => ({ base, schedule }));
  const units = Object.freeze(
    originals.map(({ base, schedule }) =>
      Object.freeze({
        base: Object.freeze({
          ...base,
          adultIds: Object.freeze([...base.adultIds]),
          returnLines: Object.freeze({ ...base.returnLines }),
        }),
        schedule: Object.freeze({ ...schedule, returnLines: Object.freeze({ ...schedule.returnLines }) }),
      }),
    ),
  );
  const evidence = structuredClone(selected.flatMap(unit => unit.evidence ?? []));
  const adultIds = units.flatMap(unit => unit.base.adultIds);
  const unitIds = new Set(units.map(unit => unit.base.unitId));
  return (input: CreditInput) => {
    const index = originals.findIndex(pair => pair.base === input.base && pair.schedule === input.schedule);
    if (
      index < 0 ||
      unitIds.size !== units.length ||
      adultIds.length !== input.filingUnit.adults.length ||
      new Set(adultIds).size !== adultIds.length ||
      !input.filingUnit.adults.every(adult => adultIds.includes(adult.id)) ||
      units.some(
        ({ base, schedule }) =>
          !base.adultIds.length ||
          base.unitId !== schedule.unitId ||
          base.election !== input.elections.state ||
          !Number.isFinite(schedule.taxBeforeCredits) ||
          schedule.taxBeforeCredits < 0,
      )
    )
      throw new CoverageError(
        "selectedUnits",
        "Expected matching base/schedule pairs covering each adult once for this candidate",
      );
    return { units, current: units[index], evidence };
  };
}
