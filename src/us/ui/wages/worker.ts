import encoded from "virtual:us/compressedYear";
import fx from "virtual:us/fx";
import withheld from "virtual:us/withheld";
import { serveCalculations } from "../../../ui/calculation-worker.ts";
import type { UsYearData } from "../../data/schema.ts";
import { forWageEditor } from "../../engine/household/dependent-answers.ts";
import { type PairRequest, pairEstimate } from "../pair/estimate.ts";
import type { EstimateRequest } from "../topics/estimate.ts";
import { decodeYearBytes } from "./decode.ts";
import { wageComparison } from "./estimate.ts";

export type WageRequest = EstimateRequest & { assumedChild: boolean };

/** The US script carries one compressed copy of the validated year. Only its worker expands it. */
export function serveUs() {
  const bytes = decodeYearBytes(encoded);
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  const year: Promise<UsYearData> = new Response(stream).json();
  const wageYear = year.then(forWageEditor);
  // P12's California–province pair shares this worker and its one copy of the US year.
  serveCalculations(async (request: WageRequest | PairRequest) =>
    "pair" in request
      ? pairEstimate(request, await year, fx)
      : wageComparison(request, await (request.assumedChild ? wageYear : year), withheld),
  );
}
