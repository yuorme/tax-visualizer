import encoded from "virtual:us/compressedYear";
import fx from "virtual:us/fx";
import withheld from "virtual:us/withheld";
import { serveCalculations } from "../../../ui/calculation-worker.ts";
import type { UsYearData } from "../../data/schema.ts";
import { type PairRequest, pairEstimate } from "../pair/estimate.ts";
import type { EstimateRequest } from "../topics/estimate.ts";
import { wageComparison } from "./estimate.ts";

// The offline artifact carries one compressed copy. Only the US worker expands the validated year.
const bytes = Uint8Array.from(atob(encoded), char => char.charCodeAt(0));
const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
const year: Promise<UsYearData> = new Response(stream).json();
// P12's California–province pair shares this worker and its one copy of the US year.
serveCalculations(async (request: EstimateRequest | PairRequest) =>
  "pair" in request ? pairEstimate(request, await year, fx) : wageComparison(request, await year, withheld),
);
