import { computeAll, PensionSearchCache } from "../engine/household.ts";
import { type CalculationAnswer, type CalculationJob, calculateJob } from "./calculation-jobs.ts";

export type CalculationRequest = { job: CalculationJob; workerCount: number };
export type CalculationReply = { answer: CalculationAnswer } | { error: string };

type ProvinceJob = Extract<CalculationJob, { kind: "provinces" }>;
type ProvinceAnswer = Extract<CalculationAnswer, { kind: "provinces" }>;

const workers: Worker[] = [];
const searchCache = new PensionSearchCache();

function calculateProvinces(job: ProvinceJob): ProvinceAnswer {
  return { kind: "provinces", results: computeAll(job.year, job.household, searchCache) };
}

function dispatch(worker: Worker, job: ProvinceJob): Promise<ProvinceAnswer> {
  return new Promise((resolve, reject) => {
    worker.onmessage = (event: MessageEvent<CalculationReply>) => {
      if ("error" in event.data) reject(new Error(event.data.error));
      else if (event.data.answer.kind === "provinces") resolve(event.data.answer);
      else reject(new Error("Unexpected province calculation reply"));
    };
    worker.onerror = event => {
      event.preventDefault();
      reject(new Error(event.message));
    };
    worker.onmessageerror = () => reject(new Error("Unable to read calculation results"));
    worker.postMessage({ job, workerCount: 1 } satisfies CalculationRequest);
  });
}

async function calculateInPool(job: ProvinceJob, workerCount: number): Promise<ProvinceAnswer> {
  const { year } = job;
  // Keep the same assignments across edits. Manitoba takes about three times as long as a typical province.
  const weight = (code: string) => (code === "MB" ? 3 : 1);
  const provinces = [...year.provinces].sort((a, b) => weight(b.code) - weight(a.code));
  const shards = Array.from({ length: Math.min(workerCount, provinces.length) }, () => ({
    provinces: [] as typeof provinces,
    weight: 0,
  }));
  for (const province of provinces) {
    const shard = shards.reduce((lightest, candidate) => (candidate.weight < lightest.weight ? candidate : lightest));
    shard.provinces.push(province);
    shard.weight += weight(province.code);
  }
  const [local, ...remote] = shards.map(({ provinces }) => ({ ...job, year: { ...year, provinces } }));
  const replies = remote.map(async (shard, i) => {
    workers[i] ??= new Worker(self.location.href);
    return dispatch(workers[i], shard);
  });
  replies.push(Promise.resolve().then(() => calculateProvinces(local)));
  const results = new Map((await Promise.all(replies)).flatMap(({ results }) => results.map(r => [r.p.code, r])));
  return {
    kind: "provinces",
    results: year.provinces.map(p => {
      const result = results.get(p.code);
      if (!result) throw new Error(`Missing calculation results for ${p.code}`);
      return result;
    }),
  };
}

self.onmessage = async (event: MessageEvent<CalculationRequest>) => {
  const { job, workerCount } = event.data;
  try {
    const answer =
      job.kind === "history"
        ? calculateJob(job)
        : job.year.provinces.length > 1 && workerCount > 1 && typeof Worker !== "undefined"
          ? await calculateInPool(job, workerCount)
          : calculateProvinces(job);
    self.postMessage({ answer } satisfies CalculationReply);
  } catch (error) {
    for (const worker of workers.splice(0)) worker.terminate();
    self.postMessage({ error: error instanceof Error ? error.message : String(error) } satisfies CalculationReply);
  }
};

self.onmessageerror = () => self.postMessage({ error: "Unable to read calculation input" } satisfies CalculationReply);
