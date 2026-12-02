import type { CalculationReply, CalculationRequest } from "./calculation-worker.ts";

/** Keep display-only renders free of calculation. Termination also stops the worker's child workers. */
export class CalculationClient<Job, Answer extends object> {
  private readonly cache = new Map<string, Answer>();
  private readonly source: Blob;
  private readonly url: string;
  private readonly workerCount = Math.min(4, Math.max(1, navigator.hardwareConcurrency || 1));
  private worker?: Worker;
  private pending?: {
    key: string;
    promise: Promise<Answer | undefined>;
    resolve: (answer: Answer | undefined) => void;
    reject: (error: Error) => void;
  };

  constructor(workerSource: string) {
    this.source = new Blob([workerSource], { type: "text/javascript" });
    this.url = URL.createObjectURL(this.source);
  }

  calculate(job: Job): Promise<Answer | undefined> {
    const key = JSON.stringify(job);
    const cached = this.cache.get(key);
    if (cached) {
      this.cancel();
      return Promise.resolve(cached);
    }
    if (this.pending?.key === key) return this.pending.promise;
    this.cancel();
    let resolve!: (answer: Answer | undefined) => void;
    let reject!: (error: Error) => void;
    const promise = new Promise<Answer | undefined>((yes, no) => {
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
      worker.onmessage = (event: MessageEvent<CalculationReply<Answer>>) => {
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
      worker.postMessage({ job, workerCount: this.workerCount, source: this.source } satisfies CalculationRequest<Job>);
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
