import encoded from "virtual:us/compressedYear";
import fx from "virtual:us/fx";
import withheld from "virtual:us/withheld";
import { serveCalculations } from "../../../ui/calculation-worker.ts";
import type { UsYearData } from "../../data/schema.ts";
import { forWageEditor } from "../../engine/household/dependent-answers.ts";
import { type PairRequest, pairEstimate } from "../pair/estimate.ts";
import type { EstimateRequest } from "../topics/estimate.ts";
import { wageComparison } from "./estimate.ts";
import { restoreUsYear } from "./restore-year.ts";

export type WageRequest = EstimateRequest & { assumedChild: boolean };

/** The US script carries one compressed copy of the validated year. Only its worker expands it. */
export function serveUs() {
  let year: Promise<UsYearData> | undefined;
  let wageYear: UsYearData | undefined;
  // Load inside the request handler so a corrupt pack takes the normal calculation error path.
  serveCalculations(async (request: WageRequest | PairRequest) => {
    year ??= restoreUsYear(encoded);
    const data = await year;
    if ("pair" in request) return pairEstimate(request, data, fx);
    wageYear ??= forWageEditor(data);
    return wageComparison(request, request.assumedChild ? wageYear : data, withheld);
  });
}
