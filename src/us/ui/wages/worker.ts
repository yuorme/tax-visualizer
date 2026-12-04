import encoded from "virtual:us/compressedYear";
import { serveCalculations } from "../../../ui/calculation-worker.ts";
import type { UsScenario } from "../../contracts/household.ts";
import type { UsYearData } from "../../data/schema.ts";
import { wageEstimate } from "./estimate.ts";

// The offline artifact carries one compressed copy. Only the US worker expands the validated year.
const bytes = Uint8Array.from(atob(encoded), char => char.charCodeAt(0));
const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
const year: Promise<UsYearData> = new Response(stream).json();
serveCalculations(async (scenario: UsScenario) => wageEstimate(scenario, await year));
