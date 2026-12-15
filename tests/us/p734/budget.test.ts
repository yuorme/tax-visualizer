// #734: the faster spouse-split search and Maine care bound must return exactly what the full searches returned.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { StateBaseInput } from "../../../src/us/contracts/stages.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { type JurisdictionData, jurisdictionDataSchema, type Parameter } from "../../../src/us/data/schema.ts";
import type { Fields } from "../../../src/us/engine/federal/parameters.ts";
import { dcTableLayout } from "../../../src/us/engine/household/dc-schedule.ts";
import { isSplitCandidates } from "../../../src/us/engine/household/split-candidates.ts";
import { columnScheduleTax } from "../../../src/us/engine/household/split-scan.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { stateBaseCandidates } from "../../../src/us/engine/state/base/index.ts";
import { roundedPercentOf } from "../../../src/us/engine/state/credits/regions/ne/common.ts";
import { childCareAward, childCareRange } from "../../../src/us/engine/state/credits/regions/ne/maine-care.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { complete, type GoldenCase, inputFor } from "../p6a/helpers.ts";
import dc702 from "../p702/dc-golden.json" with { type: "json" };
import care764 from "../p764/golden.json" with { type: "json" };
import senior836 from "../p836/returns.json" with { type: "json" };
import { outputDigest } from "./digest.ts";
import expected from "./expected.json" with { type: "json" };
import { budgetCases } from "./profiles.ts";

const data = loadYear(2026);

// expected.json holds each estimate's output digest from origin/main before #734 (tests/us/p734/timing.ts).
test("the #734 launch households keep their exact home estimates", () => {
  // #764 completes two MS care returns and updates source evidence on eight other MS returns.
  // #702 completes one DC return and updates evidence, lines or named gaps on ten others.
  const digests: Record<string, string> = { ...expected, ...care764.msLaunchDigests, ...dc702.dcLaunchDigests };
  assert.deepEqual(
    budgetCases.map(c => c.label),
    Object.keys(digests),
  );
  for (const { label, scenario } of budgetCases) {
    const columns = data.jurisdictions.filter(j => j.jurisdiction === scenario.home);
    const output = calculateHousehold(scenario, { ...data, jurisdictions: columns });
    if (label.startsWith("US-MS:mfj-senior-")) {
      // #836 completes renters. These older saves lack the launch parcel, so owners now need a final bill.
      const saved: Record<string, string> = senior836["US-MS"].savedDigests;
      assert.equal(outputDigest(output), saved[label], label);
      const bar = output.results[0];
      if (scenario.tenure === "owner") {
        assert.equal(bar.tax.netYearlyTax, null);
        assert.match(JSON.stringify(bar.incomeTax), /annualPropertyBill/);
      } else {
        const profile = label.includes("-retired/") ? "mfj-senior-retired" : "mfj-senior-working";
        assert.equal(bar.tax.netYearlyTax?.toFixed(2), senior836["US-MS"].launch[profile].renter[1].toFixed(2));
      }
      // Also retain the exact original digest check against the archived base and its housing treatment.
      const archived = structuredClone(columns[0]);
      const base = archived.incomeTax.base;
      assert.equal(base.status, "available");
      const program = base.programs[0];
      program.program = "ms-resident-base";
      delete program.params["senior-age"];
      delete program.params["additional-exemption"];
      archived.housingCredits = {
        status: "inapplicable",
        reason: "No separate credit on the archived return.",
        evidence: program.evidence,
      };
      assert.equal(
        outputDigest(calculateHousehold(scenario, { ...data, jurisdictions: [archived] })),
        digests[label],
        label,
      );
    } else assert.equal(outputDigest(output), digests[label], label);
  }
});

type SplitCase = Omit<GoldenCase, "expected" | "id">;
const high: Omit<SplitCase, "jurisdiction"> = {
  wages: [280000, 170000],
  federalElection: "itemized-income-tax",
  stateElection: "itemized",
  mortgage: 36000,
  gifts: 30000,
  preliminary: true,
};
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
  const column = columnScheduleTax(input, splitsFor(splitCases[3]).candidates.candidate(0).bases[0]);
  assert.equal(column?.(100.5), undefined);
});

function withDcFractionalBins(baseDc: JurisdictionData, separateOnly: boolean, appendUnreachableRow: boolean) {
  const dc = structuredClone(baseDc);
  assert.equal(dc.incomeTax.schedule.status, "available");
  const index = dc.incomeTax.schedule.programs.findIndex(p => p.filingStatuses.includes("married-filing-separately"));
  assert.ok(index >= 0);
  const original = dc.incomeTax.schedule.programs[index];
  const width = 50.5;
  const ceiling = 100000;
  const originalRows = original.params["tax-table-rows"] as { fields: Record<string, Parameter> }[];
  const sampleRow = originalRows[0].fields;
  const evidence = (sampleRow.from as { evidence: unknown }).evidence;
  const amount = (value: number) => ({ status: "available" as const, value, unit: "USD/year" as const, evidence });
  const rowCount = Math.floor(ceiling / width) + 1;
  const tableRows = Array.from({ length: rowCount }, (_, i) => ({
    fields: {
      from: amount(i * width),
      through: amount(Math.min((i + 1) * width - 1, ceiling)),
      tax: amount(500),
    },
  }));
  if (appendUnreachableRow) {
    tableRows.push({
      fields: {
        from: amount(ceiling + 1),
        through: amount(ceiling + 1),
        tax: amount(0),
      },
    });
  }
  const fractional = structuredClone(original);
  fractional.params["table-bin"] = amount(width) as Parameter;
  fractional.params["table-through"] = amount(ceiling) as Parameter;
  fractional.params["tax-table-rows"] = tableRows as Parameter;
  if (separateOnly) {
    original.filingStatuses = original.filingStatuses.filter(s => s !== "married-filing-separately");
    fractional.id = `${original.id}-mfs-fractional`;
    fractional.filingStatuses = ["married-filing-separately"];
    dc.incomeTax.schedule.programs.push(fractional);
  } else {
    dc.incomeTax.schedule.programs[index] = fractional;
  }
  return jurisdictionDataSchema.parse(dc);
}

test("DC fractional-bin table ($50.50) falls back to P6b row search and preserves coverage gaps", () => {
  const baseDc = data.jurisdictions.find(j => j.jurisdiction === "US-DC");
  assert.ok(baseDc);
  const mfjOwner = budgetCases.find(c => c.label === "US-DC:mfj-no-children/owner");
  assert.ok(mfjOwner);
  for (const separateOnly of [false, true]) {
    const dcHead = withDcFractionalBins(baseDc, separateOnly, false);
    const dcFallback = withDcFractionalBins(baseDc, separateOnly, true);
    const fractionalInput = inputFor(splitCases[3], { ...data, jurisdictions: [dcHead] });
    const separateBase = complete(stateBaseCandidates(fractionalInput, { federalData: data.federal }));
    assert.ok(isSplitCandidates(separateBase));
    assert.equal(dcTableLayout(fractionalInput), undefined);
    assert.equal(columnScheduleTax(fractionalInput, separateBase.candidate(0).bases[0]), undefined);

    const headOutput = calculateHousehold(mfjOwner.scenario, { ...data, jurisdictions: [dcHead] });
    const fallbackOutput = calculateHousehold(mfjOwner.scenario, { ...data, jurisdictions: [dcFallback] });
    assert.deepEqual(headOutput, fallbackOutput);
    const [result] = headOutput.results;
    assert.equal(result.incomeTax.status, "incomplete");
    assert.ok(
      result.incomeTax.gaps.some(gap => gap.reason.includes("No tax-table row for taxable income")),
      `separateOnly=${separateOnly}: expected missing table row gap`,
    );
    assert.equal(result.tax.status, "incomplete");
  }
});

test("iterating DC and MS split candidates yields a fresh candidate wrapper each time", () => {
  for (const c of [splitCases[3], splitCases[0]]) {
    const { candidates } = splitsFor(c);
    const firstIter = candidates[Symbol.iterator]();
    const first = firstIter.next();
    const second = firstIter.next();
    assert.ok(!first.done && !second.done);
    assert.equal(first.value.filing, "federal-unit");
    assert.equal(second.value.filing, "separate-on-one-return");
    (first.value as { filing: string }).filing = "independent-returns";
    (second.value as { filing: string }).filing = "independent-returns";

    const nextIter = candidates[Symbol.iterator]();
    const nextFirst = nextIter.next();
    const nextSecond = nextIter.next();
    assert.ok(!nextFirst.done && !nextSecond.done);
    assert.equal(nextFirst.value.filing, "federal-unit");
    assert.notEqual(nextFirst.value, first.value);
    assert.equal(nextSecond.value.filing, "separate-on-one-return");
    assert.notEqual(nextSecond.value, second.value);

    (candidates.leading[0] as { filing: string }).filing = "independent-returns";
    assert.equal(candidates.leading[0].filing, "federal-unit");
    const afterLeading = candidates[Symbol.iterator]().next();
    assert.ok(!afterLeading.done);
    assert.equal(afterLeading.value.filing, "federal-unit");
  }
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
