import encoded from "virtual:us/compressedYear";
import { serveCalculations } from "../../../ui/calculation-worker.ts";
import type { UsYearData } from "../../data/schema.ts";
import { type EstimateRequest, topicEstimate } from "../topics/estimate.ts";

// The offline artifact carries one compressed copy. Only the US worker expands the validated year.
const bytes = Uint8Array.from(atob(encoded), char => char.charCodeAt(0));
const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
const year: Promise<UsYearData> = new Response(stream).json();
serveCalculations(async (request: EstimateRequest) => topicEstimate(request, await year));
