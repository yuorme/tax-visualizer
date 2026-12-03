import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { parse } from "yaml";
import {
  calculateStateCredits,
  stateCreditCoverage,
  stateCreditRegistry,
} from "../../../src/us/engine/state/credits/index.ts";
import { credits, jurisdictions } from "../../../src/us/engine/state/credits/regions/w/index.ts";
import { calculate, complete, data, entry, input, near, type WestFixture } from "./helpers.ts";

const root = path.join(import.meta.dirname, "inputs");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "imports.json"), "utf8"));
const golden: { cases: WestFixture[] } = JSON.parse(
  fs.readFileSync(path.join(import.meta.dirname, "golden.json"), "utf8"),
);
const cases: WestFixture[] = [...golden.cases];
for (const file of ["round1-golden.json", "round2-golden.json"])
  cases.push(...JSON.parse(fs.readFileSync(path.join(import.meta.dirname, file), "utf8")).cases);
const sha = (value: string) => createHash("sha256").update(value).digest("hex");
const standard: WestFixture = { id: "ordinary", jurisdiction: "US-AZ", income: 20000, tax: 5000, expected: {}, net: 0 };

test("golden fixture IDs are unique across original and review cases", () => {
  const ids = cases.map(c => c.id);
  assert.equal(new Set(ids).size, ids.length);
});

for (const c of cases)
  test(`independent West golden: ${c.id}`, () => {
    const result = complete(calculate(input(c)));
    const actual = [...result.nonrefundableCredits, ...result.refundableCredits];
    for (const [id, expected] of Object.entries(c.expected)) {
      const credit = actual.find(p => p.programId === id);
      assert.ok(credit, id);
      near(credit.amount, expected, id);
      near(result.returnLines[`credit:${id}:applied`], expected, id);
    }
    near(result.netIncomeTax, c.net, c.id);
    assert.equal(result.returnLines.upstreamLine, 123);
  });

test("credit projections preserve collector values after removing declared supplements", () => {
  assert.equal(data.jurisdictions.length, 12);
  for (const p of manifest.projections) {
    assert.match(p.commit, /^[a-f0-9]{40}$/);
    assert.match(p.sourceSha256, /^[a-f0-9]{64}$/);
    assert.match(p.sourcePath, /^data\/us\/2026\/west\//);
    const raw = parse(fs.readFileSync(path.join(root, p.target), "utf8"));
    for (const supplement of manifest.supplements.filter((s: { target: string }) => s.target === p.target)) {
      const program = [...raw.incomeTax.credits.programs, ...raw.housingCredits.programs].find(
        c => c.program === supplement.program,
      );
      for (const key of supplement.fields) {
        assert.ok(key in program.params, key);
        delete program.params[key];
      }
    }
    assert.equal(
      sha(JSON.stringify({ income: raw.incomeTax.credits, housing: raw.housingCredits })),
      p.selectionSha256,
      p.target,
    );
  }
  assert.equal(sha(fs.readFileSync(path.join(root, manifest.federal.target), "utf8")), manifest.federal.sha256);
});

test("every active formula is registered and independently exercised; every inventory exclusion is explicit", () => {
  for (const jurisdiction of data.jurisdictions) {
    assert.ok(jurisdictions.includes(jurisdiction.jurisdiction));
    assert.ok(stateCreditCoverage.jurisdictions.includes(jurisdiction.jurisdiction));
    for (const collection of [jurisdiction.incomeTax.credits, jurisdiction.housingCredits]) {
      assert.equal(collection.status, "available");
      if (collection.status !== "available") continue;
      for (const p of collection.programs) {
        if (p.params["model-enabled"] === false) {
          assert.ok(p.params["launch-assumption"] || p.params.assumptions);
          continue;
        }
        assert.ok(stateCreditRegistry[p.program], p.program);
        if (p.program !== "verified-zero") {
          assert.equal(stateCreditRegistry[p.program], credits[p.program]);
          assert.ok(
            golden.cases.some(c => c.jurisdiction === jurisdiction.jurisdiction && p.id in c.expected),
            p.id,
          );
        }
      }
    }
    const value = input({ ...standard, jurisdiction: jurisdiction.jurisdiction });
    const before = structuredClone(value);
    const result = complete(calculate(value));
    assert.deepEqual(value, before, "calculation must be pure");
    for (const set of [value.data.incomeTax.credits, value.data.housingCredits])
      if (set.status === "available") set.programs.reverse();
    assert.deepEqual(complete(calculate(value)), result, "statutory order must ignore collection order");
  }
});

test("nonrefundable entitlement is preserved separately from the allowed offset", () => {
  const result = complete(calculate(input(golden.cases.find(c => c.id === "AZ-ordering-and-refund") as WestFixture)));
  assert.equal(result.returnLines["credit:az-dependent-credit:entitlement"], 125);
  assert.equal(result.returnLines["credit:az-dependent-credit:applied"], 100);
  assert.equal(result.netIncomeTax, -50);
});

test("notional EITC requires national data and respects the child's own eligibility fact", () => {
  const value = input({
    ...standard,
    jurisdiction: "US-CO",
    programs: ["co-earned-income-credit"],
    income: 20000,
    eligibleSsn: false,
    childAges: [5],
  });
  assert.equal(calculateStateCredits(value).status, "incomplete");
  assert.equal(complete(calculate(value)).refundableCredits[0].amount, 1107);
  value.filingUnit.dependents[0].eitcQualifyingChild = false;
  assert.equal(complete(calculate(value)).refundableCredits[0].amount, 0);
});

test("housing default evidence propagates and an included actual bill suppresses only bill relief", () => {
  const value = input({ ...standard, jurisdiction: "US-MT", adultAge: 62, income: 10000, ownerTax: 1000 });
  const bill = value.jurisdictionInputs.annualOwnerTax;
  assert.equal(bill.status, "available");
  if (bill.status !== "available") return;
  value.jurisdictionInputs.annualOwnerTax = {
    status: "available",
    value: bill.value,
    unit: "USD/year",
    origin: "Default",
    evidence: { sources: ["p4-w-mt-ptap-2026"], vintage: "2026", basis: "survey-proxy", estimated: true },
  };
  value.jurisdictionInputs.propertyReliefAlreadyIncluded = true;
  const result = complete(calculate(value));
  assert.equal(
    result.refundableCredits.find(c => c.programId === "mt-property-tax-assistance")?.amount,
    802.6315789473684,
  );
  assert.ok(
    result.refundableCredits.find(c => c.programId === "mt-elderly-homeowner-renter-credit")?.evidence.estimated,
  );
  value.jurisdictionInputs.annualOwnerTax = entry(1000, "USD/year");
  const actual = complete(calculate(value));
  assert.equal(actual.refundableCredits.find(c => c.programId === "mt-property-tax-assistance")?.amount, 0);
  assert.equal(actual.refundableCredits.find(c => c.programId === "mt-elderly-homeowner-renter-credit")?.amount, 1000);
});

test("Albany refund uses the Section 125 default and cites only deductions that feed taxable wages", () => {
  const fixture = cases.find(c => c.id === "WY-albany-default-premium");
  assert.ok(fixture);
  for (const [premium, treatment, refund] of [
    [null, "section125", 750],
    [0, "section125", 487.5],
    [null, "after-tax", 487.5],
  ] as const) {
    const usesPremium = premium === null && treatment === "section125";
    const value = input({
      ...fixture,
      income: usesPremium ? 97328 : 99000,
      healthPremiums: [premium],
      healthPremiumTreatment: treatment,
      traditionalDeferrals: [0],
    });
    const credit = complete(calculate(value)).refundableCredits[0];
    assert.equal(credit.amount, refund);
    assert.equal(credit.evidence.sources.includes("p4-fed-kff"), usesPremium);
    assert.ok(!credit.evidence.sources.includes("p4-fed-model-defaults"), "Roth default is outside W-2 income");
  }
});

test("payroll-dependent credits carry deductions through wage, AGI, federal match and income-limit paths", () => {
  for (const [jurisdiction, tenure, age, expected] of [
    ["US-AZ", "owner", 40, ["az-dependent-credit", "az-family-income-credit", "az-increased-excise-credit"]],
    ["US-CO", "owner", 40, ["co-earned-income-credit", "co-child-credit"]],
    ["US-HI", "renter", 40, ["hi-earned-income-credit", "hi-refundable-food-excise", "hi-low-income-renter-credit"]],
    ["US-ID", "owner", 40, []],
    [
      "US-MT",
      "owner",
      62,
      ["mt-property-tax-assistance", "mt-earned-income-credit", "mt-elderly-homeowner-renter-credit"],
    ],
    ["US-MT", "renter", 40, ["mt-earned-income-credit"]],
    ["US-WA", "owner", 62, ["wa-senior-property-exemption", "wa-working-families-credit"]],
    ["US-WA", "owner", 40, ["wa-working-families-credit"]],
    ["US-WY", "renter", 62, []],
    ["US-NM", "owner", 40, ["nm-working-families-credit", "nm-child-income-credit"]],
    ["US-OR", "owner", 40, ["or-personal-exemption-credit", "or-earned-income-credit", "or-kids-credit"]],
    ["US-UT", "owner", 40, ["ut-taxpayer-credit", "ut-earned-income-credit", "ut-child-credit", "ut-at-home-parent"]],
  ] as const) {
    const value = input({
      ...standard,
      jurisdiction,
      tenure,
      adultAge: age,
      wages: [51672],
      income: 50000,
      ownerTax: 1000,
      healthPremiums: [null],
    });
    const result = complete(calculate(value));
    for (const source of ["p4-fed-kff", "p4-fed-model-defaults"]) {
      const affected = [...result.refundableCredits, ...result.nonrefundableCredits]
        .filter(c => c.evidence.sources.includes(source))
        .map(c => c.programId);
      assert.deepEqual(affected.sort(), [...expected].sort(), `${jurisdiction} ${tenure} ${age} ${source}`);
    }
  }
});

test("missing consumed housing parameters and inputs report gaps", () => {
  const value = input({ ...standard, jurisdiction: "US-WY", ownerTax: 1000 });
  value.jurisdictionInputs.annualOwnerTax = { status: "missing", unit: "USD/year", reason: "No bill" };
  assert.equal(calculate(value).status, "incomplete");
  const malformed = input({
    ...standard,
    jurisdiction: "US-OR",
    programs: ["or-earned-income-credit"],
    childAges: [2],
  });
  if (malformed.data.incomeTax.credits.status === "available")
    delete malformed.data.incomeTax.credits.programs[0].params["young-dependent-age-under"];
  assert.equal(calculate(malformed).status, "incomplete");
});

test("filing-unit awards are paid once when state returns split", () => {
  const value = input({ ...standard, jurisdiction: "US-ID", status: "married-filing-jointly", childAges: [5] });
  value.base.adultIds = ["adult-0"];
  const first = complete(calculate(value));
  value.base.adultIds = ["adult-1"];
  const second = complete(calculate(value));
  assert.equal(first.refundableCredits[0].amount, 465);
  assert.equal(second.refundableCredits[0].amount, 0);
});
