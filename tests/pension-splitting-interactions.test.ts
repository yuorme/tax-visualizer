import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { loadYear } from "../src/data/load.ts";
import { ElectionBound as Bound, electionChoice } from "../src/engine/election-bounds.ts";
import { blank, type Household, household, householdAtPensionElection, type Person } from "../src/engine/index.ts";
import {
  minimizeJointPensionElections,
  minimizePensionElection,
  type PensionElection,
} from "../src/engine/pension-splitting.ts";

const fixture: {
  cases: {
    id: string;
    year: number;
    province: string;
    useCredits?: boolean;
    people: Partial<Person>[];
    election?: PensionElection;
    expected: Record<string, number>;
  }[];
  searchCases: {
    id: string;
    joint: boolean;
    threshold: number;
    maximum: number;
    refund: number;
    expectedElection: number;
    expectedValue: number;
  }[];
} = JSON.parse(
  fs.readFileSync(new URL("./golden/features/pension-splitting-interactions.json", import.meta.url), "utf8"),
);

for (const c of fixture.cases)
  test(`pension interaction golden: ${c.id}`, () => {
    const y = loadYear(c.year),
      p = y.provinces.find(p => p.code === c.province);
    assert.ok(p);
    const hh: Household = {
      people: c.people.map(x => ({ ...blank(0), ...x })),
      active: 0,
      spouse: true,
      adults: 2,
      kids: 0,
      under6: 0,
      useBpa: true,
      useCredits: c.useCredits ?? true,
      whRate: 0,
      homeValue: 0,
      rent: 0,
      monthlySpending: 0,
    };
    const r = c.election ? householdAtPensionElection(y, p, hh, c.election) : household(y, p, hh);
    for (const [path, expected] of Object.entries(c.expected)) {
      let value: unknown = r;
      for (const key of path.split(".")) {
        assert.ok(value && typeof value === "object" && key in value, path);
        value = (value as Record<string, unknown>)[key];
      }
      assert.equal(typeof value, "number");
      assert.ok(Math.abs((value as number) - expected) < 1e-8, `${c.id}: ${path}: ${value} != ${expected}`);
    }
  });

for (const c of fixture.searchCases)
  test(`pension search golden: ${c.id}`, () => {
    // The only legal cent in [threshold − .01, threshold) is its left neighbour. The exact root has no refund.
    const evaluate = (f: number, q = 0) => ({
      value: f < c.threshold && f >= c.threshold - 0.01 - 1e-9 ? -c.refund : 0,
      coordinates: [f, q],
      result: undefined,
    });
    const bounds = [Math.round(c.maximum * 100), 0];
    if (c.joint) {
      const best = minimizeJointPensionElections(
        bounds,
        bounds,
        f =>
          electionChoice(
            f.minus(c.threshold - 0.01 - 1e-9),
            new Bound(0),
            electionChoice(f.minus(c.threshold - 1e-9), new Bound(-c.refund), new Bound(0)),
          ),
        evaluate,
      );
      assert.equal(best.federal, c.expectedElection);
      assert.equal(best.sample.value, c.expectedValue);
    } else {
      const best = minimizePensionElection(bounds, [c.threshold], evaluate);
      assert.equal(best.amount, c.expectedElection);
      assert.equal(best.sample.value, c.expectedValue);
    }
  });
