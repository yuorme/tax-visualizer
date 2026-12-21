import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { parse } from "yaml";
import type { StateFilingStatus } from "../../../src/us/contracts/values.ts";
import { bracketTax, number, rate, rows } from "../../../src/us/engine/state/schedules/parameters.ts";
import { calculator, data, type Fixture, inputFor, near, pilotYear, programs, read } from "./helpers.ts";

const originalGolden: { year: number; cases: Fixture[] } = read("golden.json");
const round2Golden: { year: number; cases: Fixture[] } = read("round2-golden.json");
const round3Golden: { year: number; cases: Fixture[] } = read("round3-golden.json");
const round4Golden: { year: number; cases: Fixture[] } = read("round4-golden.json");
const roundingGolden: { cases: Fixture[] } = read("schedule-rounding-golden.json");
const pilot = pilotYear();
const golden = {
  year: originalGolden.year,
  cases: [
    ...originalGolden.cases,
    ...round2Golden.cases,
    ...round3Golden.cases,
    ...round4Golden.cases,
    ...roundingGolden.cases,
  ],
};
for (const fixture of golden.cases) {
  test(`P6b golden: ${fixture.id}`, () => {
    const result = calculator(inputFor(fixture));
    if (fixture.gap) {
      assert.equal(result.status, "incomplete");
      if (result.status === "incomplete") assert.match(result.gaps[0].reason, new RegExp(fixture.gap));
      return;
    }
    assert.equal(result.status, "complete", JSON.stringify(result));
    if (result.status !== "complete") return;
    assert.ok(fixture.expected);
    for (const [key, expected] of Object.entries(fixture.expected)) {
      near(result.value[key as keyof typeof fixture.expected], expected);
    }
    for (const [key, expected] of Object.entries(fixture.expectedLines ?? {}))
      near(result.value.returnLines[key], expected);
    assert.equal(result.value.unitId, "state-return");
    near(result.value.taxBeforeCredits, result.value.scheduleTax + result.value.recapture + result.value.surcharges);
  });
}

test("MA reports a gap for a missing or zero table width, including in the zero band", () => {
  for (const taxableIncome of [9, 3917]) {
    for (const width of ["missing", "zero"] as const) {
      const input = inputFor({ id: "ma-width", jurisdiction: "US-MA", taxableIncome, calculation: "Form 1 line 22" });
      const [program] = programs(input.data);
      if (width === "missing") delete program.params["table-band-width"];
      else
        program.params["table-band-width"] = {
          status: "available",
          unit: "USD/year",
          value: 0,
          evidence: program.evidence,
        };
      const result = calculator(input);
      assert.equal(result.status, "incomplete");
      assert.match(
        result.gaps[0].reason,
        width === "missing" ? /Missing USD\/year parameter/ : /width must be positive/,
      );
    }
  }
});

test("P6b production loader reads all 51 regional jurisdictions and the pinned pilot", () => {
  assert.equal(data.jurisdictions.length, 51);
  assert.deepEqual(
    pilot.jurisdictions.map(j => j.jurisdiction),
    ["US-CA", "US-NY", "US-TX"],
  );
  const manifest = read("inputs/imports.json");
  assert.equal(manifest.projections.length, 54);
  for (const projection of manifest.projections) {
    assert.match(projection.commit, /^[a-f0-9]{40}$/);
    assert.match(projection.sourceSha256, /^[a-f0-9]{64}$/);
    const raw = parse(fs.readFileSync(path.join(import.meta.dirname, "inputs", projection.target), "utf8"));
    const hash = createHash("sha256").update(JSON.stringify(raw.incomeTax.schedule)).digest("hex");
    assert.equal(hash, projection.selectionSha256, projection.sourcePath);
    for (const id of projection.sourceIds) assert.ok(data.sources[id], id);
  }
});

test("P6b every collected schedule program has an exercised golden case or explicit tested limit", () => {
  const covered = new Set<string>();
  for (const f of golden.cases) {
    const input = inputFor(f);
    for (const p of programs(input.data)) {
      if (p.filingStatuses.includes(input.base.filingStatus)) covered.add(p.program);
    }
  }
  const collected = new Set(
    [...data.jurisdictions, ...pilot.jurisdictions].flatMap(j => programs(j).map(p => p.program)),
  );
  assert.deepEqual(
    [...collected].filter(p => !covered.has(p)),
    [],
  );
  assert.ok(golden.cases.every(f => f.calculation.length > 0));
});

test("P6b top wage rates match collector publisher references for every jurisdiction and state filing status", () => {
  const references: { jurisdiction: Fixture["jurisdiction"]; percent: number; sources: string[] }[] =
    read("inputs/top-rates.json");
  assert.equal(references.length, 51);
  for (const ref of references) {
    const jurisdiction = data.jurisdictions.find(j => j.jurisdiction === ref.jurisdiction);
    assert.ok(jurisdiction);
    const statuses = new Set(programs(jurisdiction).flatMap(p => p.filingStatuses));
    for (const filingStatus of statuses) {
      // Iowa requires matching federal/state status; federal MFS is outside P3 launch scope.
      if (ref.jurisdiction === "US-IA" && filingStatus === "married-filing-separately") continue;
      const run = (taxableIncome: number) => {
        const input = inputFor({
          id: "rate-reference",
          jurisdiction: ref.jurisdiction,
          filingStatus,
          taxableIncome,
          returnLines: {
            federalAlternativeMinimumTax: 0,
            federalAlternativeMinimumTaxableIncome: taxableIncome,
            federalAmtExemption: 0,
          },
          calculation: "Marginal change above every bracket, recapture and surcharge threshold",
        });
        const result = calculator(input);
        assert.equal(result.status, "complete", `${ref.jurisdiction} ${filingStatus}: ${JSON.stringify(result)}`);
        if (result.status !== "complete") throw new Error("Missing rate coverage");
        return result.value.taxBeforeCredits;
      };
      // Dollar rounding can alter the measured difference by at most one dollar per endpoint.
      near(((run(101000000) - run(100000000)) / 1000000) * 100, ref.percent, 0.000201);
    }
    for (const source of ref.sources) assert.ok(data.sources[source], source);
  }
});

test("P6b missing data, dates, statuses and unsupported rules remain incomplete", () => {
  const simple = (): ReturnType<typeof inputFor> =>
    inputFor({ id: "coverage", jurisdiction: "US-AZ", taxableIncome: 100000, calculation: "Coverage guard" });
  const variations: [string, (input: ReturnType<typeof inputFor>) => void][] = [
    [
      "missing schedule",
      i => {
        i.data.incomeTax.schedule = { status: "missing", reason: "Missing collection" };
      },
    ],
    [
      "inapplicable schedule",
      i => {
        i.data.incomeTax.schedule = {
          status: "inapplicable",
          reason: "No applicable return",
          evidence: programs(i.data)[0].evidence,
        };
      },
    ],
    [
      "missing rate",
      i => {
        programs(i.data)[0].params.rate = { status: "missing", unit: "fraction", reason: "Missing rate" };
      },
    ],
    [
      "wrong units",
      i => {
        programs(i.data)[0].params.rate = {
          status: "available",
          value: 1,
          unit: "USD/year",
          evidence: programs(i.data)[0].evidence,
        };
      },
    ],
    [
      "unknown rule",
      i => {
        programs(i.data)[0].program = "unknown-schedule";
      },
    ],
    [
      "unsupported filing",
      i => {
        programs(i.data)[0].filingStatuses = ["married-filing-separately"];
      },
    ],
    [
      "partial start",
      i => {
        programs(i.data)[0].effective.from = "2026-02-01";
      },
    ],
    [
      "partial end",
      i => {
        programs(i.data)[0].effective.through = "2026-11-30";
      },
    ],
    [
      "overlapping schedules",
      i => {
        programs(i.data).push({ ...programs(i.data)[0], id: "duplicate-schedule" });
      },
    ],
    [
      "invalid base",
      i => {
        i.base.taxableIncome = NaN;
      },
    ],
  ];
  for (const [name, change] of variations) {
    const input = simple();
    change(input);
    assert.equal(calculator(input).status, "incomplete", name);
  }
  const zero = simple();
  programs(zero.data)[0].params.rate = {
    status: "available",
    value: 0,
    unit: "fraction",
    evidence: programs(zero.data)[0].evidence,
  };
  const result = calculator(zero);
  assert.equal(result.status, "complete");
  if (result.status === "complete") assert.equal(result.value.taxBeforeCredits, 0);
});

test("P6b tax tables never silently fall back when a required row is missing", () => {
  for (const [code, parameter] of [
    ["CA", "rows"],
    ["HI", "rows"],
    ["DC", "tax-table-rows"],
    ["MD", "tax-table-rows"],
    ["SC", "tax-table-rows"],
    ["WV", "tax-table-rows"],
  ] as const) {
    const input = inputFor({
      id: "missing-row",
      jurisdiction: `US-${code}`,
      taxableIncome: 50000,
      calculation: "Delete a published table row",
    });
    const p = programs(input.data).find(p => Array.isArray(p.params[parameter]));
    assert.ok(p);
    const entries = p.params[parameter];
    assert.ok(Array.isArray(entries));
    p.params[parameter] = entries.filter(r => {
      const from = number(rows([r])[0].from);
      return from < 49000 || from > 51000;
    });
    assert.equal(calculator(input).status, "incomplete", code);
  }
});

test("P6b bracket edges use published bases on the correct side, preserving cent or dollar discontinuities", () => {
  const sample = data.jurisdictions.find(j => j.jurisdiction === "US-NE");
  assert.ok(sample);
  const brackets = programs(sample)[0].params.brackets;
  near(bracketTax(brackets, 4130), 4130 * 0.0246);
  near(bracketTax(brackets, 4131), 101.6 + 0.0351);
  assert.notEqual(bracketTax(brackets, 4131), 4130 * 0.0246 + 0.0351);
  const invalid = structuredClone(brackets);
  assert.ok(Array.isArray(invalid));
  const row = invalid[1];
  assert.ok(typeof row === "object" && row !== null && !Array.isArray(row) && "fields" in row);
  row.fields.from = { status: "missing", unit: "USD/year", reason: "Missing boundary" };
  assert.throws(() => bracketTax(invalid, 5000), /Missing boundary/);
  assert.equal(rate({ status: "available", value: 5, unit: "percent", evidence: programs(sample)[0].evidence }), 0.05);
});

test("P6b split state units select the state filing status and preserve their unit identity", () => {
  const input = inputFor({
    id: "split",
    jurisdiction: "US-MS",
    filingStatus: "married-filing-separately" as StateFilingStatus,
    taxableIncome: 23000,
    calculation: "Separate spouse taxable income",
  });
  input.base.unitId = "spouse-one";
  const result = calculator(input);
  assert.equal(result.status, "complete");
  if (result.status === "complete") {
    assert.equal(result.value.unitId, "spouse-one");
    assert.equal(result.value.scheduleTax, 520);
  }
});
