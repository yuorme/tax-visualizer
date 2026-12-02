/** Each country supplies its calculation and, optionally, sends parts of a job to child workers. */
export type CalculationRequest<Job> = { job: Job; workerCount: number; source?: Blob };
export type CalculationReply<Answer> = { answer: Answer } | { error: string };

export interface WorkerPool<Job, Answer> {
  size: number;
  dispatch: (job: Job, index: number) => Promise<Answer>;
}

export function serveCalculations<Job, Answer>(
  calculate: (job: Job, pool: WorkerPool<Job, Answer>) => Answer | Promise<Answer>,
) {
  const workers: Worker[] = [];
  let childWorkerUrl: string | undefined;
  self.onmessage = async (event: MessageEvent<CalculationRequest<Job>>) => {
    const { job, workerCount, source } = event.data;
    try {
      const answer = await calculate(job, {
        size: source && typeof Worker !== "undefined" ? workerCount : 1,
        dispatch(shard, index) {
          return new Promise((resolve, reject) => {
            // A file:// child needs a blob URL created in its own parent's context.
            if (!source) throw new Error("Missing child worker source");
            childWorkerUrl ??= URL.createObjectURL(source);
            workers[index] ??= new Worker(childWorkerUrl);
            const worker = workers[index];
            worker.onmessage = (event: MessageEvent<CalculationReply<Answer>>) => {
              if ("error" in event.data) reject(new Error(event.data.error));
              else resolve(event.data.answer);
            };
            worker.onerror = event => {
              event.preventDefault();
              reject(new Error(event.message));
            };
            worker.onmessageerror = () => reject(new Error("Unable to read calculation results"));
            worker.postMessage({ job: shard, workerCount: 1 } satisfies CalculationRequest<Job>);
          });
        },
      });
      self.postMessage({ answer } satisfies CalculationReply<Answer>);
    } catch (error) {
      for (const worker of workers.splice(0)) worker.terminate();
      if (childWorkerUrl) URL.revokeObjectURL(childWorkerUrl);
      childWorkerUrl = undefined;
      self.postMessage({
        error: error instanceof Error ? error.message : String(error),
      } satisfies CalculationReply<Answer>);
    }
  };
  self.onmessageerror = () =>
    self.postMessage({ error: "Unable to read calculation input" } satisfies CalculationReply<Answer>);
}
