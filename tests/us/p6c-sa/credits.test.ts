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
import { assumptions, credits, jurisdictions } from "../../../src/us/engine/state/credits/regions/sa/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { calculate, complete, data, type Fixture, input, near } from "./helpers.ts";

const golden: { cases: Fixture[] } = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "golden.json"), "utf8"));
const root = path.join(import.meta.dirname, "inputs");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "imports.json"), "utf8"));
const sha = (value: unknown) =>
  createHash("sha256")
    .update(typeof value === "string" ? value : JSON.stringify(value))
    .digest("hex");

function fixture(id: string) {
  const result = golden.cases.find(c => c.id === id);
  assert.ok(result, id);
  return result;
}

function check(value: ReturnType<typeof input>, c: Fixture) {
  const result = complete(calculate(value));
  const all = [...result.nonrefundableCredits, ...result.refundableCredits];
  for (const [id, expected] of Object.entries(c.expected)) {
    const credit = all.find(c => c.programId === id);
    assert.ok(credit, id);
    near(credit.amount, expected, `${c.id}: ${id}`);
  }
  for (const credit of all)
    if (credit.amount !== 0)
      assert.ok(credit.programId in c.expected, `${c.id}: unexpected credit ${credit.programId}`);
  near(result.netIncomeTax, c.net, c.id);
  assert.equal(result.returnLines.upstreamLine, 123);
  return result;
}

for (const c of golden.cases)
  test(`independent South Atlantic golden: ${c.id}`, () => {
    check(input(c), c);
  });

test("every copied active program has a regional formula, and every excluded program explains its coverage limit", () => {
  assert.equal(jurisdictions.length, 8);
  assert.ok(assumptions.length);
  for (const jurisdiction of data.jurisdictions) {
    assert.ok(stateCreditCoverage.jurisdictions.includes(jurisdiction.jurisdiction));
    for (const set of [jurisdiction.incomeTax.credits, jurisdiction.housingCredits]) {
      assert.equal(set.status, "available");
      if (set.status !== "available") throw new Error("Missing inventory");
      for (const p of set.programs) {
        if (p.params["modelled-at-launch"] === false) {
          assert.ok(p.params["not-modelled-reason"], p.id);
          continue;
        }
        assert.ok(credits[p.program], p.program);
        assert.equal(stateCreditRegistry[p.program], credits[p.program], p.program);
        assert.ok(
          golden.cases.some(
            c => c.jurisdiction === jurisdiction.jurisdiction && (!c.programs || c.programs.includes(p.program)),
          ),
          p.program,
        );
      }
    }
  }
});

test("projected input values match pinned selections after removing only declared supplements", () => {
  assert.match(manifest.commit, /^[a-f0-9]{40}$/);
  for (const projection of manifest.projections) {
    const raw = parse(fs.readFileSync(path.join(root, projection.target), "utf8"));
    for (const addition of manifest.additionalPrograms) {
      if (addition.target !== projection.target) continue;
      const programs = raw.incomeTax.credits.programs;
      const index = programs.findIndex((p: { program: string }) => p.program === addition.program);
      assert.ok(index >= 0, addition.program);
      assert.ok(programs[index].evidence.sources.includes(addition.source));
      programs.splice(index, 1);
    }
    const selected: { incomeTax: Record<string, unknown>; housingCredits: unknown; housing?: Record<string, unknown> } =
      {
        incomeTax: {},
        housingCredits: raw.housingCredits,
      };
    for (const key of projection.selection) {
      if (key.startsWith("incomeTax.")) selected.incomeTax[key.split(".")[1]] = raw.incomeTax[key.split(".")[1]];
      if (key.startsWith("housing.")) {
        selected.housing ??= {};
        selected.housing[key.split(".")[1]] = raw.housing[key.split(".")[1]];
      }
    }
    const programs = [...raw.incomeTax.credits.programs, ...raw.housingCredits.programs];
    for (const supplement of manifest.supplements) {
      const p = programs.find(p => p.program === supplement.program);
      if (p) for (const key of supplement.fields) delete p.params[key];
    }
    assert.equal(sha(selected), projection.selectionSha256, projection.sourcePath);
    assert.match(projection.sourceSha256, /^[a-f0-9]{64}$/);
  }
  assert.equal(sha(fs.readFileSync(path.join(root, manifest.federal.target), "utf8")), manifest.federal.sha256);
});

test("statutory order is independent of the collector's program order", () => {
  for (const id of ["de-offset-election", "ga-order-cap", "md-poverty-order", "sc-order-cap", "va-cli-family"]) {
    const c = fixture(id);
    const value = input(c);
    if (value.data.incomeTax.credits.status !== "available") throw new Error("Missing programs");
    value.data.incomeTax.credits.programs.reverse();
    check(value, c);
  }
});

test("Maryland poverty test includes supplied state additions before eligibility", () => {
  const value = input(fixture("md-poverty-below"));
  value.base.additions = 2;
  near(complete(calculate(value)).netIncomeTax, 1000);
});

test("Maryland child disability certification is not inferred from permanent disability", () => {
  const value = input({ ...fixture("md-unqualified-dependent"), childAges: [10], childrenQualify: true });
  value.filingUnit.dependents[0].permanentlyDisabled = true;
  near(complete(calculate(value)).netIncomeTax, 0);
});

test("Maryland hypothetical ITIN/young federal EITC uses shared national data and propagates its evidence", () => {
  const value = input(fixture("md-young-childless"));
  assert.equal(createStateCreditCalculator()(value).status, "incomplete");
  const result = complete(calculate(value));
  assert.ok(result.refundableCredits[0].evidence.sources.some(s => s.includes("eitc") || s.includes("irs")));
});

test("Maryland housing income is gross wages before federal salary reductions", () => {
  const value = input(fixture("md-owner-marginal-bands"));
  if (value.federal.pass !== "final") throw new Error("Expected final federal return");
  value.federal.lines.adjustedGrossIncome = 10000;
  near(complete(calculate(value)).refundableCredits[0].amount, 770);
});

test("Maryland renter income includes wages deferred to a traditional 401(k)", () => {
  // RTC-1 field 28 includes deferred compensation. Assumed tax is 15% of $9,000.
  // The contribution is $4,000 × 2.5% + $12,000 × 5.5% = $760, leaving $590.
  const c = {
    ...fixture("md-renter-age61-now"),
    income: 18000,
    wages: [20000],
    traditional401k: [2000],
    annualRent: 9000,
    expected: { "md-renters-credit": 590 },
    net: -590,
  };
  check(input(c), c);
});

test("South Carolina EITC rounds a half-dollar credit up", () => {
  // SC Code §12-6-3632 gives $102 × 125% = $127.50, below the $200 cap.
  const c = { ...fixture("sc-eitc-100"), federalEitc: 102, expected: { "sc-capped-eitc": 128 }, net: 172 };
  check(input(c), c);
});

test("older Maryland subsidized renters report the missing occupancy-rent eligibility facts", () => {
  const value = input({ ...fixture("md-renter-age61-now"), subsidy: "subsidized" });
  assert.equal(calculate(value).status, "incomplete");
});

test("missing Virginia worksheet brackets report incomplete coverage", () => {
  const value = input(fixture("va-spouse-published-example"));
  if (value.data.incomeTax.schedule.status !== "available") throw new Error("Missing schedule");
  delete value.data.incomeTax.schedule.programs[0].params.brackets;
  assert.equal(calculate(value).status, "incomplete");
});

test("Maryland default-bill zero retains the consumed bill's evidence", () => {
  const value = input(fixture("md-owner-marginal-bands"));
  const bill = value.jurisdictionInputs.annualOwnerTax;
  if (bill.status !== "available") throw new Error("Missing bill");
  value.jurisdictionInputs.annualOwnerTax = {
    ...bill,
    origin: "Default",
    evidence:
      data.jurisdictions[0].incomeTax.credits.status === "available"
        ? data.jurisdictions[0].incomeTax.credits.programs[0].evidence
        : (() => {
            throw new Error("No evidence");
          })(),
  };
  const credit = complete(calculate(value)).refundableCredits[0];
  assert.equal(credit.amount, 0);
  assert.equal(credit.evidence.estimated, value.jurisdictionInputs.annualOwnerTax.evidence.estimated);
  for (const source of value.jurisdictionInputs.annualOwnerTax.evidence.sources)
    assert.ok(credit.evidence.sources.includes(source));
});

test("required companion programs and numeric supplements fail closed", () => {
  for (const [caseId, collection, key] of [
    ["ga-custody7", "credit", "custody-months-must-exceed"],
    ["md-renter-published-example", "housing", "income-contribution-bands"],
  ] as const) {
    const value = input(fixture(caseId));
    const set = collection === "housing" ? value.data.housingCredits : value.data.incomeTax.credits;
    if (set.status !== "available") throw new Error("Missing programs");
    delete set.programs[0].params[key];
    assert.equal(calculate(value).status, "incomplete");
  }
});

test("Delaware separate columns allocate EITC to the higher tax spouse, including when that spouse is second", () => {
  // PIT-RES table: taxable 6750 gives round(66 + (6775-5000)*.039)=135;
  // taxable 16750 gives round(261 + (16775-10000)*.048)=586. Personal credits leave25 and476.
  const c: Fixture = {
    id: "de-separate",
    jurisdiction: "US-DE",
    income: 30000,
    status: "married-filing-jointly",
    wages: [10000, 20000],
    federalEitc: 1000,
    tax: 0,
    expected: {},
    net: 0,
  };
  const original = input(c);
  const nets: number[] = [];
  const offsets: number[] = [];
  for (const [index, agi] of [10000, 20000].entries()) {
    const value = structuredClone(original);
    value.base = {
      ...value.base,
      unitId: `unit-${index}`,
      adultIds: [`adult-${index}`],
      filingStatus: "married-filing-separately",
      adjustedGrossIncome: agi,
      deduction: 3250,
      taxableIncome: agi - 3250,
      returnLines: { separateOnOneReturn: 1, combinedAdjustedGrossIncome: 30000, combinedDeduction: 6500 },
    };
    value.schedule = complete(calculateStateSchedule(value));
    const result = complete(calculate(value));
    nets.push(result.netIncomeTax);
    offsets.push(result.returnLines["credit:de-eitc-election:nonrefundable:applied"]);
  }
  assert.deepEqual(offsets, [0, 200]);
  assert.deepEqual(nets, [25, 276]);
});

test("filing-unit refunds are allocated once when another state return unit is present", () => {
  const value = input(fixture("md-married-refund"));
  value.base.adultIds = [value.filingUnit.adults[1].id];
  const result = complete(calculate(value));
  near(
    result.refundableCredits.reduce((sum, c) => sum + c.amount, 0),
    0,
  );
  near(
    result.nonrefundableCredits.reduce((sum, c) => sum + c.amount, 0),
    0,
  );
});
