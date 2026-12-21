import { beforeEach } from "node:test";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { archivedYear } from "../../../tests/us/p6c-sc/helpers.ts";

export let data = archivedYear();
export let calculate = createStateCreditCalculator({ federalData: data.federal });
beforeEach(() => {
  data = archivedYear();
  calculate = createStateCreditCalculator({ federalData: data.federal });
});
