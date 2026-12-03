import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { parse } from "yaml";
import { calculateStateCredits, createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import {
  credits,
  jurisdictions,
  newJerseyPropertyCredit,
} from "../../../src/us/engine/state/credits/regions/ne/index.ts";
import { calculate, complete, data, type Fixture, input, near } from "./helpers.ts";

const golden: { cases: Fixture[] } = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "golden.json"), "utf8"));
for (const fixture of golden.cases) {
  test(`independent Northeast credit golden: ${fixture.id}`, () => {
    const result = complete(calculate(input(fixture)));
    const applied = [...result.nonrefundableCredits, ...result.refundableCredits];
    const absent = fixture.absentCredits ?? [];
    assert.deepEqual(
      applied.map(c => c.programId).sort(),
      Object.keys(fixture.expected)
        .filter(id => !absent.includes(id))
        .sort(),
    );
    for (const [id, expected] of Object.entries(fixture.expected)) {
      if (absent.includes(id)) {
        assert.equal(expected, 0);
        assert.equal(
          applied.find(c => c.programId === id),
          undefined,
        );
        const value = input(fixture);
        const collections = [value.data.incomeTax.credits, value.data.housingCredits];
        const program = collections
          .map(c => (c.status === "available" ? c.programs.find(p => p.id === id) : undefined))
          .find(p => p !== undefined);
        assert.ok(program);
        assert.equal(program.filingStatuses.includes(value.base.filingStatus), false);
      } else near(applied.find(c => c.programId === id)?.amount ?? NaN, expected, id);
    }
    near(result.netIncomeTax, fixture.net, fixture.id);
    assert.equal(result.returnLines.upstreamLine, 123);
  });
}

function fixture(jurisdiction: Fixture["jurisdiction"], programs?: string[]): Fixture {
  return { id: "target", jurisdiction, programs, income: 20000, tax: 1000, expected: {}, net: 0 };
}

test("production loader validates the eight projected jurisdictions and every referenced source", () => {
  assert.deepEqual(
    data.jurisdictions.map(j => j.jurisdiction),
    jurisdictions,
  );
  assert.ok(Object.keys(data.sources).length);
});

test("all collector program IDs are registered or explicitly excluded by the scope decision", () => {
  for (const state of data.jurisdictions) {
    for (const collection of [state.incomeTax.credits, state.housingCredits]) {
      assert.equal(collection.status, "available");
      if (collection.status !== "available") throw new Error("Missing inventory");
      for (const p of collection.programs) {
        if (p.params["not-yet-modelled"] === true || p.params["modelled-at-launch"] === false) {
          assert.equal(p.params["modelled-at-launch"], false);
          assert.ok(p.params["launch-assumption"]);
        } else assert.ok(credits[p.program], `${state.jurisdiction}: ${p.program}`);
      }
    }
  }
});

test("credit projections preserve the pinned collector subtrees apart from declared supplements", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "inputs/imports.json"), "utf8"));
  for (const projection of manifest.imports) {
    const d = parse(
      fs.readFileSync(path.join(import.meta.dirname, `inputs/2026/northeast/${projection.code}.yaml`), "utf8"),
    );
    const selected = { incomeCredits: d.incomeTax.credits, housingCredits: d.housingCredits };
    for (const supplement of manifest.supplements.filter((s: { code: string }) => s.code === projection.code)) {
      const program = [...selected.incomeCredits.programs, ...selected.housingCredits.programs].find(
        p => p.id === supplement.id,
      );
      assert.ok(program);
      for (const field of supplement.fields) delete program.params[field];
    }
    assert.match(projection.commit, /^[a-f0-9]{40}$/);
    assert.equal(createHash("sha256").update(JSON.stringify(selected)).digest("hex"), projection.selectionSha256);
  }
  const federal = parse(fs.readFileSync(path.join(import.meta.dirname, "inputs/2026/federal.yaml"), "utf8"));
  assert.equal(createHash("sha256").update(JSON.stringify(federal)).digest("hex"), manifest.federal.selectionSha256);
});

for (const state of ["US-NH", "US-VT"] as const) {
  test(`${state} potentially eligible gross owner bill reports the missing town facts`, () => {
    const value = input({ ...fixture(state), ownerTax: 2000, reliefIncluded: false });
    const result = calculate(value);
    assert.equal(result.status, "incomplete");
    if (result.status === "incomplete") assert.match(result.gaps[0].reason, /town/);
  });
}

test("NJ exposes credit-only entitlement to #477 and requires its election before application", () => {
  const value = input({ ...fixture("US-NJ", ["nj-property-tax-election"]), ownerTax: 1000 });
  const set = value.data.housingCredits;
  if (set.status !== "available") throw new Error("Missing NJ credit");
  assert.equal(newJerseyPropertyCredit(value, set.programs[0]), 50);
  const result = calculate(value);
  assert.equal(result.status, "incomplete");
  if (result.status === "incomplete") assert.match(result.gaps[0].path, /propertyTaxCreditElected/);
  value.base = {
    ...value.base,
    filingStatus: "married-filing-separately",
    returnLines: { propertyTaxCreditElected: 1 },
  };
  assert.equal(newJerseyPropertyCredit(value, set.programs[0]), 25);
  assert.equal(complete(calculate(value)).refundableCredits[0].amount, 25);
});

test("form ordering is independent of collector array order", () => {
  const f = golden.cases.find(f => f.id === "ct-order");
  assert.ok(f);
  const value = input(f);
  if (value.data.incomeTax.credits.status === "available") value.data.incomeTax.credits.programs.reverse();
  assert.deepEqual(complete(calculate(value)), complete(calculate(input(f))));
});

test("shared EITC formula still reads entry refundability", () => {
  const value = input({ ...fixture("US-RI"), federalEitc: 1000, tax: 10 });
  if (value.data.incomeTax.credits.status !== "available") throw new Error("Missing RI EITC");
  value.data.incomeTax.credits.programs[0].params.refundable = false;
  const result = complete(calculate(value));
  assert.equal(result.nonrefundableCredits[0].amount, 10);
  assert.equal(result.netIncomeTax, 0);
});

test("Maine default gross rent deducts unknown utilities; qualifying entered rent does not", () => {
  const value = input({ ...fixture("US-ME", ["me-property-fairness"]), tenure: "renter", annualRent: 12000 });
  assert.equal(complete(calculate(value)).refundableCredits[0].amount, 1000);
  const evidence = {
    sources: ["p4-ne-me-fairness-2025"],
    vintage: "2025",
    basis: "survey-proxy",
    estimated: true,
    derivation: "Gross-rent proxy",
  } as const;
  value.jurisdictionInputs.annualQualifyingRent = {
    status: "available",
    value: 12000,
    unit: "USD/year",
    origin: "Default",
    evidence: { ...evidence, sources: [...evidence.sources] },
  };
  const credit = complete(calculate(value)).refundableCredits[0];
  // 12000 - 15% utilities =10200; 15% tax-equivalent1530 less income-share800 =730.
  assert.equal(credit.amount, 730);
  assert.equal(credit.evidence.estimated, true);
  assert.ok(credit.evidence.sources.includes("p4-ne-me-fairness-2025"));
});

test("expanded state EITC fails explicitly without national parameters", () => {
  for (const state of ["US-ME", "US-NJ", "US-VT"] as const) {
    const result = calculateStateCredits(
      input({
        ...fixture(state, [
          state === "US-ME" ? "me-earned-income" : state === "US-NJ" ? "nj-earned-income" : "vt-earned-income",
        ]),
        adultAge: 18,
        eligibleSsn: false,
      }),
    );
    assert.equal(result.status, "incomplete");
  }
});

test("bound hypothetical EITC retains consumed national parameter evidence", () => {
  const value = input({ ...fixture("US-VT", ["vt-earned-income"]), eligibleSsn: false, childAges: [8] });
  const credit = complete(calculate(value)).refundableCredits[0];
  assert.ok(credit.evidence.sources.some(s => s.startsWith("p4-fed-")));
});

test("ordinary complete returns reconcile with disabled inventory present", () => {
  for (const state of jurisdictions) {
    const value = input({ ...fixture(state), propertyElection: 1, ownerTax: 2000 });
    complete(calculate(value));
  }
});

test("state-unit forgiveness applies on both PA spouse returns using combined eligibility income", () => {
  const value = input({
    ...fixture("US-PA", ["pa-tax-forgiveness"]),
    income: 13001,
    status: "married-filing-jointly",
    wages: [6500, 6501],
    tax: 100,
  });
  for (const adult of value.filingUnit.adults) {
    value.base = { ...value.base, filingStatus: "married-filing-separately", adultIds: [adult.id] };
    assert.equal(complete(calculate(value)).nonrefundableCredits[0].amount, 90);
  }
});

test("Vermont unknown subsidy status is a genuine coverage gap at eligible renter income", () => {
  const value = input({
    ...fixture("US-VT", ["vt-renter-credit"]),
    tenure: "renter",
    annualRent: 12000,
    subsidy: "unknown",
  });
  const result = calculate(value);
  assert.equal(result.status, "incomplete");
});

test("separate MA and ME returns receive no excluded low-income/fairness awards", () => {
  for (const [state, programs] of [
    ["US-MA", ["ma-low-income", "ma-child-family"]],
    ["US-ME", ["me-property-fairness"]],
  ] as const) {
    const value = input({ ...fixture(state, [...programs]), income: 5000, childAges: [5], ownerTax: 1000 });
    value.base = { ...value.base, filingStatus: "married-filing-separately" };
    const result = complete(calculate(value));
    assert.equal(
      [...result.nonrefundableCredits, ...result.refundableCredits].reduce((n, c) => n + c.amount, 0),
      0,
    );
  }
});

test("unsupported active program stays incomplete", () => {
  const value = input(fixture("US-RI"));
  if (value.data.incomeTax.credits.status !== "available") throw new Error("Missing credits");
  value.data.incomeTax.credits.programs[0].program = "future-ne-credit";
  assert.equal(createStateCreditCalculator({ federalData: data.federal })(value).status, "incomplete");
});
