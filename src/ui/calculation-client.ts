import workerSource from "virtual:calculation-worker";
import type { CalculationAnswer, CalculationJob } from "./calculation-jobs.ts";
import type { CalculationReply, CalculationRequest } from "./calculation-worker.ts";

/** Keep display-only renders free of calculation. Termination also stops the worker's nested province shards. */
export class CalculationClient {
  private readonly cache = new Map<string, CalculationAnswer>();
  private readonly source = new Blob([workerSource], { type: "text/javascript" });
  private readonly url = URL.createObjectURL(this.source);
  private readonly workerCount = Math.min(4, Math.max(1, navigator.hardwareConcurrency || 1));
  private worker?: Worker;
  private pending?: {
    key: string;
    promise: Promise<CalculationAnswer | undefined>;
    resolve: (answer: CalculationAnswer | undefined) => void;
    reject: (error: Error) => void;
  };

  calculate(job: CalculationJob): Promise<CalculationAnswer | undefined> {
    const key = JSON.stringify(job);
    const cached = this.cache.get(key);
    if (cached) {
      this.cancel();
      return Promise.resolve(cached);
    }
    if (this.pending?.key === key) return this.pending.promise;
    this.cancel();
    let resolve!: (answer: CalculationAnswer | undefined) => void;
    let reject!: (error: Error) => void;
    const promise = new Promise<CalculationAnswer | undefined>((yes, no) => {
      resolve = yes;
      reject = no;
    });
    const pending = { key, promise, resolve, reject };
    this.pending = pending;
    const fail = (error: Error) => {
      if (this.pending !== pending) return;
      this.pending = undefined;
      this.worker?.terminate();
      this.worker = undefined;
      reject(error);
    };
    try {
      const worker = this.worker ?? new Worker(this.url);
      this.worker = worker;
      worker.onmessage = (event: MessageEvent<CalculationReply>) => {
        if (this.pending !== pending) return;
        if ("error" in event.data) {
          fail(new Error(event.data.error));
          return;
        }
        this.pending = undefined;
        if (this.cache.size >= 8) this.cache.delete(this.cache.keys().next().value as string);
        this.cache.set(key, event.data.answer);
        resolve(event.data.answer);
      };
      worker.onerror = event => {
        event.preventDefault();
        fail(new Error(event.message));
      };
      worker.onmessageerror = () => fail(new Error("Unable to read calculation results"));
      worker.postMessage({ job, workerCount: this.workerCount, source: this.source } satisfies CalculationRequest);
    } catch (error) {
      fail(error instanceof Error ? error : new Error(String(error)));
    }
    return promise;
  }

  cancel() {
    if (!this.pending) return;
    this.worker?.terminate();
    this.worker = undefined;
    this.pending.resolve(undefined);
    this.pending = undefined;
  }
}
