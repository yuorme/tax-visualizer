import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { archivedYear } from "../../../tests/us/p6c-sc/helpers.ts";

export const data = archivedYear();
export const calculate = createStateCreditCalculator({ federalData: data.federal });
