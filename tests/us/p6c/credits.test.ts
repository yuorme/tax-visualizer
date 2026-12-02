import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { parse } from "yaml";
import { parseScenario } from "../../../src/us/contracts/household.ts";
import type { StateCreditCalculator } from "../../../src/us/contracts/stages.ts";
import { calculateFederal } from "../../../src/us/engine/federal/index.ts";
import { group } from "../../../src/us/engine/federal/parameters.ts";
import {
  calculateStateCredits,
  combineCreditRegistries,
  createStateCreditCalculator,
  stateCreditRegistry,
} from "../../../src/us/engine/state/credits/index.ts";
import { credits as mw } from "../../../src/us/engine/state/credits/regions/mw/index.ts";
import { credits as ne } from "../../../src/us/engine/state/credits/regions/ne/index.ts";
import { credits as sa } from "../../../src/us/engine/state/credits/regions/sa/index.ts";
import { credits as sc } from "../../../src/us/engine/state/credits/regions/sc/index.ts";
import { credits as w } from "../../../src/us/engine/state/credits/regions/w/index.ts";
import { federalEitcCredit } from "../../../src/us/engine/state/credits/shared.ts";
import { calculate, complete, data, entry, type Fixture, input, near } from "./helpers.ts";

const golden: { year: number; cases: Fixture[] } = JSON.parse(
  fs.readFileSync(path.join(import.meta.dirname, "golden.json"), "utf8"),
);
const fixture = (id: string): Fixture => {
  const found = golden.cases.find(c => c.id === id);
  assert.ok(found, id);
  return found;
};

for (const f of golden.cases) {
  test(`independent golden: ${f.id}`, () => {
    const result = complete(calculate(input(f)));
    const credits = [...result.nonrefundableCredits, ...result.refundableCredits];
    assert.deepEqual(credits.map(c => c.programId).sort(), Object.keys(f.expected).sort());
    for (const credit of credits) near(credit.amount, f.expected[credit.programId], credit.programId);
    near(result.netIncomeTax, f.net, "signed net income tax");
    assert.equal(result.returnLines.upstreamLine, 123);
  });
}

test("only the four pilot jurisdictions are copied and all exercised data uses the production loader", () => {
  assert.equal(golden.year, 2026);
  assert.deepEqual(
    data.jurisdictions.map(j => j.jurisdiction),
    ["US-CA", "US-DC", "US-NY", "US-TX"],
  );
  const manifest = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "inputs/imports.json"), "utf8"));
  const sha = (s: string) => createHash("sha256").update(s).digest("hex");
  for (const projection of manifest.projections) {
    assert.match(projection.commit, /^[a-f0-9]{40}$/);
    const raw = fs.readFileSync(path.join(import.meta.dirname, "inputs", projection.target), "utf8");
    if (projection.sha256) assert.equal(sha(raw), projection.sha256);
    else {
      const d = parse(raw);
      if (projection.supplement) {
        const p = d.incomeTax.credits.programs.find(
          (p: { program: string }) => p.program === projection.supplement.program,
        );
        for (const field of projection.supplement.fields) delete p.params[field];
      }
      assert.equal(sha(JSON.stringify([d.incomeTax.credits, d.housingCredits])), projection.selectionSha256);
    }
  }
});

test("statutory order is stable when the collector reverses YAML order", () => {
  const value = input(fixture("ca-order-protect-surcharge"));
  const income = value.data.incomeTax.credits;
  const housing = value.data.housingCredits;
  assert.equal(income.status, "available");
  assert.equal(housing.status, "available");
  if (income.status !== "available" || housing.status !== "available") throw new Error("Missing programs");
  const renter = housing.programs[0];
  // Move the housing entry into the income list to prove that stage/list order does not drive application.
  income.programs.unshift({ ...renter, stage: "state-credit" });
  housing.programs = [];
  const result = complete(calculate(value));
  assert.deepEqual(
    result.nonrefundableCredits.map(c => [c.programId, c.amount]),
    [
      ["ca-exemption-credits", 158],
      ["ca-renter-credit", 42],
    ],
  );
  assert.equal(result.netIncomeTax, 50);
});

test("NY subtracts only household credit allowed by Worksheet B, including zero-tax and cap cases", () => {
  const value = input(fixture("ny-eitc-order-20"));
  const result = complete(calculate(value));
  assert.equal(result.returnLines["credit:ny-household:entitlement"], 45);
  assert.equal(result.returnLines["credit:ny-household:applied"], 20);
  assert.equal(result.refundableCredits[0].amount, 280);
});

test("preliminary state pass consumes only the supplied provisional federal lines", () => {
  const value = input(fixture("ny-eitc-order-20"));
  assert.equal(value.federal.pass, "final");
  if (value.federal.pass !== "final") throw new Error("Expected final fixture");
  const expected = calculate(value);
  value.federal = { pass: "preliminary", linesBeforeIncomeTaxSalt: value.federal.lines };
  assert.deepEqual(calculate(value), expected);
});

test("DC childless EITC survives a zero federal EITC and consumes actual P5 wage/credit outputs", () => {
  const value = input({ ...fixture("dc-childless-23839"), programs: undefined, income: 20000, tax: 0 });
  const scenario = parseScenario({
    country: "US",
    year: 2026,
    home: "US-DC",
    residenceAndWork: "full-year-same-jurisdiction",
    employment: "ordinary-covered-private-sector",
    tenure: "owner",
    household: {},
    filingUnit: value.filingUnit,
  });
  const federal = complete(
    calculateFederal({
      filingUnit: value.filingUnit,
      workers: value.workers,
      data: data.federal,
      scenario,
      candidate: {
        elections: value.elections,
        eligibleGeneralSalesTax: entry(0, "USD/year"),
        deductibleRealPropertyTax: entry(0, "USD/year"),
        estimatedStateLocalIncomeTaxPaid: {
          status: "complete",
          value: {
            value: 0,
            unit: "USD/year",
            estimated: true,
            method: "preliminary-liabilities-federal-subtraction-disabled",
            evidence: [],
          },
        },
      },
    }),
  );
  assert.equal(federal.earnedIncomeCredit, 0);
  value.federal = { pass: "final", lines: federal };
  assert.equal(complete(calculate(value)).netIncomeTax, -664);
});

test("DC refunds are claimed once across separate units of a federal joint filing unit", () => {
  const whole = input({
    ...fixture("dc-children-percent"),
    programs: undefined,
    status: "married-filing-jointly",
    wages: [12000, 8000],
    ownerTax: 2000,
    tax: 50,
  });
  const expected = complete(calculate(whole));
  const first = structuredClone(whole);
  first.base.adultIds = ["adult-0"];
  first.base.filingStatus = "married-filing-separately";
  first.base.adjustedGrossIncome = 12000;
  const second = structuredClone(whole);
  second.base.unitId = second.schedule.unitId = "spouse-return";
  second.base.adultIds = ["adult-1"];
  second.base.filingStatus = "married-filing-separately";
  second.base.adjustedGrossIncome = 8000;
  const a = complete(calculate(first));
  const b = complete(calculate(second));
  assert.equal(
    a.refundableCredits.reduce((n, c) => n + c.amount, 0),
    expected.refundableCredits.reduce((n, c) => n + c.amount, 0),
  );
  assert.equal(
    b.refundableCredits.reduce((n, c) => n + c.amount, 0),
    0,
  );
  assert.equal(a.netIncomeTax + b.netIncomeTax, expected.netIncomeTax + 50);
});

test("owner relief already reflected on a bill is not deducted again, and does not suppress Schedule H", () => {
  const value = input(fixture("dc-housing-10000-1775"));
  value.jurisdictionInputs.propertyReliefAlreadyIncluded = false;
  const a = calculate(value);
  value.jurisdictionInputs.propertyReliefAlreadyIncluded = true;
  assert.deepEqual(calculate(value), a);
  assert.equal(complete(a).refundableCredits[0].amount, 1475);
});

test("unknown and subsidized DC rent report gaps; irrelevant rent facts do not block owners or over-cap households", () => {
  const value = input(fixture("dc-rent-excess"));
  for (const status of ["unknown", "subsidized"] as const) {
    value.quantities.housingSubsidyStatus = status;
    const result = calculate(value);
    assert.equal(result.status, "incomplete");
    if (result.status === "incomplete") assert.equal(result.gaps[0].path, "quantities.housingSubsidyStatus");
  }
  value.quantities.tenure = "owner";
  assert.equal(calculate(value).status, "complete");
  value.quantities.tenure = "renter";
  if (value.federal.pass === "final") value.federal.lines.adjustedGrossIncome = 67601;
  assert.equal(calculate(value).status, "complete");
});

test("missing housing inputs, parameters, prerequisites and federal reference data never become zero", () => {
  const missingRent = input(fixture("ny-rent-monthly-cap"));
  missingRent.jurisdictionInputs.annualQualifyingRent = { status: "missing", unit: "USD/year", reason: "No rent" };
  assert.equal(calculate(missingRent).status, "incomplete");
  assert.equal(calculateStateCredits(input(fixture("dc-childless-10000"))).status, "incomplete");
  for (const id of ["ny-eitc-order-20", "ca-yctc-28357"]) {
    const value = input(fixture(id));
    assert.equal(value.data.incomeTax.credits.status, "available");
    if (value.data.incomeTax.credits.status !== "available") throw new Error("Missing programs");
    value.data.incomeTax.credits.programs.shift();
    assert.equal(calculate(value).status, "incomplete");
  }
  const missingMaximum = structuredClone(data.federal);
  assert.equal(missingMaximum.incomeTax.status, "available");
  if (missingMaximum.incomeTax.status !== "available") throw new Error("No federal programs");
  const eitc = missingMaximum.incomeTax.programs.find(p => p.program === "us-federal-eitc-v1");
  assert.ok(eitc);
  assert.ok(Array.isArray(eitc.params.categories));
  group(eitc.params.categories[0], "childless")["maximum-credit"] = {
    status: "missing",
    unit: "USD/year",
    reason: "Unavailable",
  };
  assert.equal(
    createStateCreditCalculator({ federalData: missingMaximum })(input(fixture("dc-childless-10000"))).status,
    "incomplete",
  );
});

test("unmodelled collector inventories are excluded while unknown active formulas block totals", () => {
  for (const jurisdiction of ["US-CA", "US-NY", "US-DC", "US-TX"] as const) {
    const value = input({ id: "inventory", jurisdiction, income: 50000, tax: 1000, expected: {}, net: 1000 });
    assert.equal(calculate(value).status, "complete");
  }
  const value = input(fixture("ca-personal-260778"));
  const collection = value.data.incomeTax.credits;
  if (collection.status !== "available") throw new Error("Missing programs");
  collection.programs[0].program = "unregistered-rule-v1";
  assert.equal(calculate(value).status, "incomplete");
  value.data.housingCredits = { status: "missing", reason: "Not collected" };
  assert.equal(calculate(value).status, "incomplete");
});

test("invalid period, refundability, duplicate credit and mismatched return units report gaps", () => {
  for (const mutate of [
    (value: ReturnType<typeof input>) => {
      value.schedule.unitId = "wrong";
    },
    (value: ReturnType<typeof input>) => {
      if (value.data.incomeTax.credits.status === "available")
        value.data.incomeTax.credits.programs[0].effective.from = "2026-07-01";
    },
    (value: ReturnType<typeof input>) => {
      if (value.data.incomeTax.credits.status === "available")
        value.data.incomeTax.credits.programs[0].params.refundable = true;
    },
    (value: ReturnType<typeof input>) => {
      if (value.data.incomeTax.credits.status === "available")
        value.data.incomeTax.credits.programs.push(value.data.incomeTax.credits.programs[0]);
    },
  ]) {
    const value = input(fixture("ca-personal-260778"));
    mutate(value);
    assert.equal(calculate(value).status, "incomplete");
  }
});

test("regional registry stubs accept local additions and the shared EITC shape supports either refundability", () => {
  for (const region of [w, sc, ne, sa, mw]) assert.deepEqual(region, {});
  assert.throws(() => combineCreditRegistries(stateCreditRegistry, stateCreditRegistry), /Duplicate/);
  for (const refundable of [true, false]) {
    const value = input(fixture("ny-eitc-order-20"));
    if (value.data.incomeTax.credits.status !== "available") throw new Error("No programs");
    value.data.incomeTax.credits.programs = value.data.incomeTax.credits.programs.filter(
      p => p.program === "ny-earned-income",
    );
    const p = value.data.incomeTax.credits.programs[0];
    p.program = "regional-example-v1";
    p.params.refundable = refundable;
    const calculator: StateCreditCalculator = createStateCreditCalculator({
      registry: combineCreditRegistries(stateCreditRegistry, {
        "regional-example-v1": { ...federalEitcCredit, refundable },
      }),
    });
    const result = complete(calculator(value));
    assert.equal(result.netIncomeTax, refundable ? -280 : 0);
    assert.equal(
      (refundable ? result.refundableCredits : result.nonrefundableCredits)[0].amount,
      refundable ? 300 : 20,
    );
  }
});

test("credit results retain estimated parameter evidence and calculation does not mutate inputs", () => {
  const value = input(fixture("ca-yctc-28407"));
  const saved = structuredClone(value);
  const result = complete(calculate(value));
  assert.deepEqual(value, saved);
  assert.equal(result.refundableCredits[0].evidence.estimated, true);
  assert.equal(result.refundableCredits[1].evidence.estimated, true);
  assert.ok(result.refundableCredits[0].evidence.sources.includes("p4-w-ca-eitc"));
  const dc = complete(calculate(input(fixture("dc-repealed-child-default"))));
  assert.equal(dc.refundableCredits[0].evidence.estimated, true);
});

test("estimated housing inputs propagate their sources into the credit evidence", () => {
  const value = input(fixture("dc-rent-excess"));
  value.jurisdictionInputs.annualQualifyingRent = {
    status: "available",
    value: 10000,
    unit: "USD/year",
    origin: "Default",
    evidence: {
      sources: ["p4-sa-dc-housing-law"],
      vintage: "2025",
      basis: "survey-proxy",
      estimated: true,
      derivation: "Synthetic proxy input exercising the P8a provenance contract",
    },
  };
  const result = complete(calculate(value));
  assert.equal(result.refundableCredits[0].amount, 800);
  assert.equal(result.refundableCredits[0].evidence.estimated, true);
  assert.ok(result.refundableCredits[0].evidence.sources.includes("p4-sa-dc-housing-law"));
});
