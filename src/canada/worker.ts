import { PensionSearchCache } from "../engine/household.ts";
import { serveCalculations, type WorkerPool } from "../ui/calculation-worker.ts";
import {
  type CalculationAnswer,
  type CalculationJob,
  calculateJob,
  calculateProvinces,
  type ProvinceJob,
} from "./calculation-jobs.ts";

const searchCache = new PensionSearchCache();

async function calculateInPool(
  job: ProvinceJob,
  pool: WorkerPool<CalculationJob, CalculationAnswer>,
): Promise<ReturnType<typeof calculateProvinces>> {
  const { year } = job;
  // Keep the same assignments across edits. Manitoba takes about three times as long as a typical province.
  const weight = (code: string) => (code === "MB" ? 3 : 1);
  const provinces = [...year.provinces].sort((a, b) => weight(b.code) - weight(a.code));
  const shards = Array.from({ length: Math.min(pool.size, provinces.length) }, () => ({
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
    const answer = await pool.dispatch(shard, i);
    if (answer.kind !== "provinces") throw new Error("Unexpected province calculation reply");
    return answer;
  });
  replies.push(Promise.resolve().then(() => calculateProvinces(local, searchCache)));
  const answers = await Promise.all(replies);
  const results = new Map(answers.flatMap(({ results }) => results.map(r => [r.p.code, r])));
  return {
    kind: "provinces",
    results: year.provinces.map(p => {
      const result = results.get(p.code);
      if (!result) throw new Error(`Missing calculation results for ${p.code}`);
      return result;
    }),
  };
}

serveCalculations<CalculationJob, CalculationAnswer>((job, pool) => {
  if (job.kind !== "provinces") return calculateJob(job);
  return job.year.provinces.length > 1 && pool.size > 1
    ? calculateInPool(job, pool)
    : calculateProvinces(job, searchCache);
});
