// #734: the faster spouse-split search and Maine care bound must return exactly what the full searches returned.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { StateBaseInput } from "../../../src/us/contracts/stages.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import type { Fields } from "../../../src/us/engine/federal/parameters.ts";
import { isSplitCandidates } from "../../../src/us/engine/household/split-candidates.ts";
import { columnScheduleTax } from "../../../src/us/engine/household/split-scan.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { stateBaseCandidates } from "../../../src/us/engine/state/base/index.ts";
import { roundedPercentOf } from "../../../src/us/engine/state/credits/regions/ne/common.ts";
import { childCareAward, childCareRange } from "../../../src/us/engine/state/credits/regions/ne/maine-care.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { complete, type GoldenCase, inputFor } from "../p6a/helpers.ts";
import { outputDigest } from "./digest.ts";
import expected from "./expected.json" with { type: "json" };
import { budgetCases } from "./profiles.ts";

const data = loadYear(2026);

// expected.json holds each estimate's output digest from origin/main before #734 (tests/us/p734/timing.ts).
test("the #734 launch households keep their exact home estimates", () => {
  const digests = expected as Record<string, string>;
  assert.deepEqual(
    budgetCases.map(c => c.label),
    Object.keys(digests),
  );
  for (const { label, scenario } of budgetCases) {
    const columns = data.jurisdictions.filter(j => j.jurisdiction === scenario.home);
    const output = calculateHousehold(scenario, { ...data, jurisdictions: columns });
    assert.equal(outputDigest(output), digests[label], label);
  }
});

type SplitCase = Omit<GoldenCase, "expected" | "id">;
const high = {
  wages: [280000, 170000],
  federalElection: "itemized-income-tax",
  stateElection: "itemized",
  mortgage: 36000,
  gifts: 30000,
  preliminary: true,
} as const;
const splitCases: SplitCase[] = [
  { jurisdiction: "US-MS", wages: [70000, 50000], preliminary: true },
  // Small columns cross Mississippi's zero band and the line 17 negative-column reconciliation.
  { jurisdiction: "US-MS", wages: [9000, 6000], preliminary: true },
  { jurisdiction: "US-MS", ...high },
  { jurisdiction: "US-DC", wages: [70000, 50000], preliminary: true },
  { jurisdiction: "US-DC", wages: [28000, 1000], preliminary: true },
  { jurisdiction: "US-DC", ...high },
];

function splitsFor(c: SplitCase) {
  const input = inputFor(c, data);
  const candidates = complete(stateBaseCandidates(input, { federalData: data.federal }));
  assert.ok(isSplitCandidates(candidates), c.jurisdiction);
  return { input, candidates };
}

test("indexed spouse splits match the candidates they stand for, in the same order", () => {
  for (const c of splitCases) {
    const { candidates } = splitsFor(c);
    const iterated = [...candidates];
    assert.equal(iterated.length, candidates.leading.length + candidates.count);
    assert.ok(candidates.count > 1000, `${c.jurisdiction} scans whole-dollar splits`);
    const taxable = [0, 0];
    for (let k = 0; k < candidates.count; k++) {
      const candidate = iterated[candidates.leading.length + k];
      assert.deepEqual(candidates.candidate(k), candidate);
      candidates.taxable(k, taxable);
      assert.deepEqual(
        taxable,
        candidate.bases.map(base => base.taxableIncome),
        `${c.jurisdiction} split ${k}`,
      );
    }
  }
});

function assertColumnsMatch(input: StateBaseInput, incomes: Iterable<number>, label: string) {
  const candidates = complete(stateBaseCandidates(input, { federalData: data.federal }));
  assert.ok(isSplitCandidates(candidates));
  for (const base of candidates.candidate(0).bases) {
    const column = columnScheduleTax(input, base);
    assert.ok(column, `${label}: the fast path covers ${base.unitId}`);
    for (const taxableIncome of incomes) {
      const schedule = complete(calculateStateSchedule({ ...input, base: { ...base, taxableIncome } }));
      assert.equal(column(taxableIncome), schedule.taxBeforeCredits, `${label} ${base.unitId} at ${taxableIncome}`);
    }
  }
}

function* range(from: number, through: number, step = 1) {
  for (let income = from; income <= through; income += step) yield income;
}

test("Mississippi columns price every taxable income as P6b does", () => {
  for (const c of splitCases.filter(c => c.jurisdiction === "US-MS"))
    assertColumnsMatch(inputFor(c, data), range(0, 200000), "US-MS");
});

test("DC columns price every table row and bracket income as P6b does", () => {
  const input = inputFor(splitCases[3], data);
  const schedule = input.data.incomeTax.schedule;
  assert.equal(schedule.status, "available");
  const params = schedule.programs.find(p => p.filingStatuses.includes("married-filing-separately"))?.params as Fields;
  const ceiling = (params["table-through"] as { value: number }).value;
  const width = (params["table-bin"] as { value: number }).value;
  const rows = [...range(0, ceiling, width)].flatMap(from => [from, from + 1, Math.min(from + width - 1, ceiling)]);
  // Every dollar across the bracket schedule, through DC's top bracket.
  assertColumnsMatch(input, [...rows, ...range(ceiling + 1, 1200000)], "US-DC");
  // A fractional income inside the table falls back to P6b.
  const column = columnScheduleTax(
    input,
    complete(stateBaseCandidates(input, { federalData: data.federal })).candidate(0).bases[0],
  );
  assert.equal(column?.(100.5), undefined);
});

/** The search before #734: inspect every Star 5 payment the worksheet can reach. */
function inspectEveryPayment(federal: number, total: number, possibleQuality: number, params: Fields) {
  const scale = 10 ** (params["expense-share-decimals"] as { value: number }).value;
  let maximum = roundedPercentOf(federal, (params["federal-credit-percent"] as { value: number }).value);
  const inspect = (quality: number) => {
    maximum = Math.max(maximum, childCareAward(federal, total, quality, params));
  };
  if (possibleQuality <= scale) for (let q = 1; q <= possibleQuality; q++) inspect(q);
  else
    for (let share = 0; share <= scale; share++) {
      const first = Math.max(0, Math.ceil(((share - 0.5) * total) / scale));
      if (first > possibleQuality) break;
      inspect(first);
    }
  return maximum;
}

test("the Maine Star 5 bound finds the same largest care award as inspecting every payment", () => {
  const maine = data.jurisdictions.find(j => j.jurisdiction === "US-ME");
  assert.ok(maine?.incomeTax.credits.status === "available");
  const program = maine.incomeTax.credits.programs.find(p => p.program === "me-child-dependent-care");
  assert.ok(program);
  const params = program.params as Fields;
  let compared = 0;
  for (const federal of [37, 1038, 2100])
    for (const total of [1, 7, 6000, 10000, 12000, 25001])
      for (const possibleQuality of [0, 1, 3, Math.floor(total / 3), total, total + 5]) {
        const outcome = (search: () => number) => {
          try {
            return search();
          } catch (error) {
            return error instanceof Error ? error.message : String(error);
          }
        };
        assert.equal(
          outcome(() => childCareRange(federal, total, possibleQuality, params).maximum),
          outcome(() => inspectEveryPayment(federal, total, possibleQuality, params)),
          `federal ${federal}, total ${total}, possible Star 5 ${possibleQuality}`,
        );
        compared++;
      }
  assert.equal(compared, 108);
});
