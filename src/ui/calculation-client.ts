import workerSource from "virtual:calculation-worker";
import type { CalculationAnswer, CalculationJob } from "./calculation-jobs.ts";

/** Keep display-only renders free of calculation. Termination also cancels synchronous engine work in flight. */
export class CalculationClient {
  private readonly cache = new Map<string, CalculationAnswer>();
  private readonly url = URL.createObjectURL(new Blob([workerSource], { type: "text/javascript" }));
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
    const worker = this.worker ?? new Worker(this.url);
    this.worker = worker;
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
      worker.terminate();
      this.worker = undefined;
      reject(error);
    };
    worker.onmessage = (event: MessageEvent<{ answer: CalculationAnswer } | { error: string }>) => {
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
    try {
      worker.postMessage(job);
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
