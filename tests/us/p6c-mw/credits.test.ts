import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { parse } from "yaml";
import {
  createStateCreditCalculator,
  stateCreditCoverage,
  stateCreditRegistry,
} from "../../../src/us/engine/state/credits/index.ts";
import {
  credits,
  jurisdictions,
  midwestCreditCoverage,
} from "../../../src/us/engine/state/credits/regions/mw/index.ts";
import { complete, data, type Fixture, input, near } from "./helpers.ts";

const golden: { cases: Fixture[] } = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "golden.json"), "utf8"));
const calculate = createStateCreditCalculator({ federalData: data.federal });
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

for (const fixture of golden.cases)
  test(`Midwest independent golden: ${fixture.id}`, () => {
    const calculated = calculate(input(fixture));
    if ("gap" in fixture) {
      assert.equal(calculated.status, "incomplete");
      assert.deepEqual(
        calculated.gaps.map(g => g.path),
        [fixture.gap],
      );
      return;
    }
    const result = complete(calculated);
    const applied = Object.fromEntries(
      [...result.nonrefundableCredits, ...result.refundableCredits].map(c => [c.programId, c.amount]),
    );
    assert.deepEqual(Object.keys(applied).sort(), Object.keys(fixture.expected).sort());
    for (const [id, expected] of Object.entries(fixture.expected)) near(applied[id], expected, `${fixture.id}:${id}`);
    near(result.netIncomeTax, fixture.net, fixture.id);
    assert.equal(result.returnLines.upstreamLine, 123);
  });

function example(id: string) {
  const fixture = golden.cases.find(c => c.id === id);
  assert.ok(fixture, id);
  return input(fixture);
}

test("credit projections preserve the collector selection after declared supplements are removed", () => {
  const imports = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "inputs/imports.json"), "utf8"));
  for (const item of imports.projections) {
    assert.match(item.commit, /^[a-f0-9]{40}$/);
    assert.match(item.sourceSha256, /^[a-f0-9]{64}$/);
    const fixture = parse(fs.readFileSync(path.join(import.meta.dirname, "inputs", item.target), "utf8"));
    const selected = {
      credits: fixture.incomeTax.credits,
      housingCredits: fixture.housingCredits,
      ...(item.selectedPaths.includes("incomeTax.schedule") ? { schedule: fixture.incomeTax.schedule } : {}),
    };
    for (const supplement of imports.supplements) {
      const p = [...selected.credits.programs, ...selected.housingCredits.programs].find(p => p.id === supplement.id);
      if (p) delete p.params[supplement.field];
    }
    assert.equal(hash(selected), item.selectionSha256, item.sourcePath);
  }
  const federal = fs.readFileSync(path.join(import.meta.dirname, "inputs", imports.federal.target));
  assert.equal(createHash("sha256").update(federal).digest("hex"), imports.federal.sha256);
});

test("all Midwest programs have registered rules or an explicit collector scope exclusion", () => {
  assert.equal(data.jurisdictions.length, 11);
  assert.ok(!jurisdictions.includes("US-WI"));
  assert.ok(midwestCreditCoverage.limits.some(limit => limit.includes("#494")));
  let deferred = 0;
  for (const state of data.jurisdictions) {
    assert.ok(jurisdictions.includes(state.jurisdiction));
    assert.ok(stateCreditCoverage.jurisdictions.includes(state.jurisdiction));
    for (const set of [state.incomeTax.credits, state.housingCredits]) {
      assert.equal(set.status, "available");
      if (set.status !== "available") throw new Error("Missing collection");
      for (const p of set.programs) {
        if (p.params["not-yet-modelled"] === true) {
          deferred++;
          continue;
        }
        assert.ok(stateCreditRegistry[p.program], `${state.jurisdiction}:${p.id}`);
        assert.ok(
          golden.cases.some(c => c.jurisdiction === state.jurisdiction && "expected" in c && p.id in c.expected),
          p.id,
        );
      }
    }
  }
  assert.equal(deferred, 72);
  for (const [id, definition] of Object.entries(credits)) assert.equal(stateCreditRegistry[id], definition);
});

test("statutory order is invariant under collector list reversal", () => {
  for (const id of [
    "OH-exemption-joint-EITC-order",
    "IA-after-personal-low-income-cap",
    "NE-personal-federal-cap-before-refund",
    "IL-young-child-once-per-return",
  ]) {
    const value = example(id);
    const expected = calculate(value);
    if (value.data.incomeTax.credits.status === "available") value.data.incomeTax.credits.programs.reverse();
    if (value.data.housingCredits.status === "available") value.data.housingCredits.programs.reverse();
    assert.deepEqual(calculate(value), expected);
  }
});

test("refundability follows data for the shared Midwest match", () => {
  const value = example("MI-federal-match-refund");
  if (value.data.incomeTax.credits.status !== "available") throw new Error("Missing match");
  value.data.incomeTax.credits.programs[0].params.refundable = false;
  const result = complete(calculate(value));
  assert.equal(result.netIncomeTax, 0);
  assert.equal(result.nonrefundableCredits[0].amount, 50);
});

test("filing-unit refunds are awarded only to the first adult's state unit", () => {
  const value = example("MI-renter");
  value.filingUnit.adults.push({ ...value.filingUnit.adults[0], id: "other" });
  value.workers = [...value.workers, { ...value.workers[0], workerId: "other" }];
  value.base.adultIds = ["other"];
  assert.equal(complete(calculate(value)).refundableCredits[0].amount, 0);
});

test("Nebraska uses federal liability before credits in either federal pass", () => {
  const value = example("NE-personal-federal-cap-before-refund");
  if (value.federal.pass !== "final") throw new Error("Expected final pass");
  value.federal.lines.nonrefundableCredits = 200;
  value.federal.lines.netIncomeTax = -1000;
  const result = complete(calculate(value));
  assert.equal(result.returnLines["credit:ne-federal-liability-cap:applied"], 272);
  value.federal = { pass: "preliminary", linesBeforeIncomeTaxSalt: value.federal.lines };
  assert.deepEqual(calculate(value), { status: "complete", value: result });
});

for (const [id, prerequisite] of [
  ["IL-young-child-once-per-return", "federal-eitc-match-expanded"],
  ["OH-exemption-joint-EITC-order", "per-exemption-credit-below-income-limit"],
  ["IA-after-personal-low-income-cap", "nonrefundable-personal-dependent-credit"],
  ["NE-personal-federal-cap-before-refund", "per-person-nonrefundable-credit"],
]) {
  test(`missing prerequisite is incomplete: ${id}`, () => {
    const value = example(id);
    if (value.data.incomeTax.credits.status !== "available") throw new Error("Missing collection");
    value.data.incomeTax.credits.programs = value.data.incomeTax.credits.programs.filter(
      p => p.program !== prerequisite,
    );
    assert.equal(calculate(value).status, "incomplete");
  });
}

test("Illinois expanded credit consumes federal evidence and requires national parameters", () => {
  const value = example("IL-expanded-childless-age-18");
  assert.equal(createStateCreditCalculator()(value).status, "incomplete");
  const result = complete(calculate(value));
  const eitc = result.refundableCredits.find(c => c.programId === "il-eitc");
  assert.ok(eitc?.evidence.sources.some(s => s.startsWith("p4-fed-")));
});

test("Minnesota positive AMT reports the shared schedule-stage dependency", () => {
  const value = example("MN-whole-inventory");
  value.schedule.taxBeforeCredits = 1000;
  value.schedule.scheduleTax = 1000;
  const result = calculate(value);
  assert.equal(result.status, "incomplete");
  if (result.status === "incomplete") assert.equal(result.gaps[0].path, "mn-alternative-minimum-tax");
});

test("unidentified schedule surcharges cannot satisfy Minnesota AMT", () => {
  const value = example("MN-whole-inventory");
  value.schedule.scheduleTax = 1000;
  value.schedule.taxBeforeCredits = 1816;
  value.schedule.surcharges = 816;
  const result = calculate(value);
  assert.equal(result.status, "incomplete");
  assert.equal(result.gaps[0].path, "mn-alternative-minimum-tax");
});

test("marriage worksheets can coexist with an additional AMT schedule program", () => {
  const value = example("MN-marriage-published-nine");
  const state = data.jurisdictions.find(d => d.jurisdiction === "US-MN");
  assert.ok(state);
  if (state.incomeTax.credits.status !== "available" || value.data.incomeTax.schedule.status !== "available")
    throw new Error("Missing programs");
  const amt = state.incomeTax.credits.programs.find(p => p.program === "mn-alternative-minimum-tax");
  assert.ok(amt);
  value.data.incomeTax.schedule.programs.push({ ...amt, stage: "state-schedule" });
  assert.equal(complete(calculate(value)).nonrefundableCredits[0].amount, 9);
});

for (const id of ["MI-renter", "MN-rent-table-midpoints"])
  test(`housing evidence and subsidy treatment: ${id}`, () => {
    const value = example(id);
    const evidence = {
      sources: ["p4-mw-acs-housing"],
      vintage: "test",
      basis: "derived" as const,
      estimated: true,
      derivation: "Test default",
    };
    value.jurisdictionInputs.annualQualifyingRent = {
      status: "available",
      value: 12000,
      unit: "USD/year",
      origin: "Default",
      evidence,
    };
    const result = complete(calculate(value));
    assert.ok(
      [...result.refundableCredits, ...result.nonrefundableCredits].some(c =>
        c.evidence.sources.includes("p4-mw-acs-housing"),
      ),
    );
    value.quantities.housingSubsidyStatus = "unknown";
    assert.equal(calculate(value).status, "complete");
    value.quantities.housingSubsidyStatus = "subsidized";
    value.quantities.rentBasis = "acs-gross-rent-proxy";
    assert.equal(calculate(value).status, "incomplete");
  });

test("missing age data cannot silently use hardcoded Minnesota ages", () => {
  const value = example("MN-family-childless-age19");
  if (value.data.incomeTax.credits.status !== "available") throw new Error("Missing credit");
  delete value.data.incomeTax.credits.programs[0].params["childless-minimum-age"];
  assert.equal(calculate(value).status, "incomplete");
});
