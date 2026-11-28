import { type CalculationJob, calculateJob } from "./calculation-jobs.ts";

self.onmessage = (event: MessageEvent<CalculationJob>) => {
  try {
    self.postMessage({ answer: calculateJob(event.data) });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
