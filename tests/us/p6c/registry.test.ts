import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import type { Jurisdiction } from "../../../src/us/contracts/values.ts";
import { validateYear } from "../../../src/us/data/load.ts";
import { type JurisdictionData, programSetSchema, sourcesSchema } from "../../../src/us/data/schema.ts";
import {
  combineCreditRegistries,
  createStateCreditCalculator,
  stateCreditCoverage,
  stateCreditRegistry,
} from "../../../src/us/engine/state/credits/index.ts";
import * as mw from "../../../src/us/engine/state/credits/regions/mw/index.ts";
import * as ne from "../../../src/us/engine/state/credits/regions/ne/index.ts";
import * as sa from "../../../src/us/engine/state/credits/regions/sa/index.ts";
import * as sc from "../../../src/us/engine/state/credits/regions/sc/index.ts";
import * as w from "../../../src/us/engine/state/credits/regions/w/index.ts";
import { verifiedZeroCredit } from "../../../src/us/engine/state/credits/shared.ts";
import * as exampleMw from "./examples/midwest.ts";
import * as exampleSa from "./examples/south-atlantic.ts";
import { complete, data, type Fixture, input } from "./helpers.ts";

const projections = JSON.parse(
  fs.readFileSync(path.join(import.meta.dirname, "inputs/regional-examples.json"), "utf8"),
);
const golden: {
  cases: {
    jurisdiction: Jurisdiction;
    federalEitc: number;
    tax: number;
    nonrefundable: number;
    refundable: number;
    net: number;
  }[];
} = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "registry-golden.json"), "utf8"));
const registry = combineCreditRegistries({ "verified-zero": verifiedZeroCredit }, exampleMw.credits, exampleSa.credits);
const calculator = createStateCreditCalculator({ registry, federalData: data.federal });

function exampleInput(jurisdiction: Jurisdiction, extra: Partial<Fixture> = {}) {
  const value = input({
    id: "registry-example",
    income: 20000,
    tax: 100,
    federalEitc: 1000,
    status: "married-filing-jointly",
    expected: {},
    net: 0,
    ...extra,
    jurisdiction: "US-TX",
  });
  const projection = projections.programs.find((p: { jurisdiction: string }) => p.jurisdiction === jurisdiction);
  assert.ok(projection);
  assert.equal(createHash("sha256").update(JSON.stringify(projection.program)).digest("hex"), projection.sha256);
  assert.match(projection.commit, /^[a-f0-9]{40}$/);
  const credits = programSetSchema("state-credit").parse({ status: "available", programs: [projection.program] });
  const column: JurisdictionData = {
    ...value.data,
    jurisdiction,
    name: projection.name,
    incomeTax: { ...value.data.incomeTax, credits },
    housingCredits: {
      status: "inapplicable",
      reason: "Outside this test-only income-credit example",
      evidence: projection.program.evidence,
    },
  };
  // Use the production year validator, including source-reference checks, on the projected example column.
  const year = validateYear({
    ...data,
    sources: { ...data.sources, ...sourcesSchema.parse(projections.sources) },
    jurisdictions: [column],
  });
  value.data = year.jurisdictions[0];
  return value;
}

for (const c of golden.cases)
  test(`independent registry golden: ${c.jurisdiction}`, () => {
    const value = exampleInput(c.jurisdiction, c);
    const result = complete(calculator(value));
    assert.equal(
      result.nonrefundableCredits.reduce((n, c) => n + c.amount, 0),
      c.nonrefundable,
    );
    assert.equal(
      result.refundableCredits.reduce((n, c) => n + c.amount, 0),
      c.refundable,
    );
    assert.equal(result.netIncomeTax, c.net);
  });

test("registered region definitions and coverage declarations reach the public exports", () => {
  for (const region of [w, sc, ne, sa, mw]) {
    for (const [id, definition] of Object.entries(region.credits))
      assert.equal(stateCreditRegistry[id], definition, id);
    for (const jurisdiction of region.jurisdictions)
      assert.ok(stateCreditCoverage.jurisdictions.includes(jurisdiction));
  }
  assert.equal(stateCreditRegistry["verified-zero"], verifiedZeroCredit);
  assert.throws(
    () => combineCreditRegistries(stateCreditRegistry, { "verified-zero": stateCreditRegistry["verified-zero"] }),
    /Duplicate/,
  );
});

test("example definitions reach their isolated registry", () => {
  assert.equal(registry["verified-zero"], verifiedZeroCredit);
  for (const region of [exampleMw, exampleSa])
    for (const [id, definition] of Object.entries(region.credits)) assert.equal(registry[id], definition);
});

test("one match formula reads different refundability from MI and OH data", () => {
  const mi = exampleInput("US-MI");
  const oh = exampleInput("US-OH");
  if (mi.data.incomeTax.credits.status !== "available" || oh.data.incomeTax.credits.status !== "available")
    throw new Error("Missing example");
  assert.equal(mi.data.incomeTax.credits.programs[0].program, oh.data.incomeTax.credits.programs[0].program);
  mi.data.incomeTax.credits.programs[0].params.refundable = false;
  oh.data.incomeTax.credits.programs[0].params.refundable = true;
  assert.equal(complete(calculator(mi)).nonrefundableCredits[0].amount, 100);
  assert.equal(complete(calculator(oh)).refundableCredits[0].amount, 300);
});

test("composite program components can interleave with another program in statutory order", () => {
  const value = exampleInput("US-MD");
  const credits = value.data.incomeTax.credits;
  if (credits.status !== "available") throw new Error("Missing example");
  const original = credits.programs[0];
  credits.programs.push({
    ...original,
    id: "order-observer",
    program: "test-order-observer",
    params: { refundable: false },
  });
  // Read the previous component's APPLIED amount: it must be100 before the observer, while the refund is still pending.
  const extended = createStateCreditCalculator({
    registry: combineCreditRegistries(registry, {
      "test-order-observer": {
        order: 20,
        scope: "filing-unit",
        calculate: ({ applied }) => {
          assert.equal(applied.get("md-eitc-reconciliation-v1:nonrefundable"), 100);
          assert.equal(applied.get("md-eitc-reconciliation-v1:refundable"), undefined);
          return { amount: 0 };
        },
      },
    }),
  });
  const result = complete(extended(value));
  assert.deepEqual(
    result.nonrefundableCredits.map(c => c.programId),
    ["md-eitc-reconciliation:nonrefundable", "order-observer"],
  );
  assert.equal(result.refundableCredits[0].amount, 350);
  assert.equal(result.returnLines["credit:md-eitc-reconciliation:entitlement"], 850);
  assert.equal(result.returnLines["credit:md-eitc-reconciliation:applied"], 450);
});
