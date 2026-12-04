import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { parse } from "yaml";
import type { Parameter } from "../../../src/us/data/schema.ts";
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
for (const file of ["round1-golden.json", "round2-golden.json", "round3-golden.json", "round4-golden.json"])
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

test("Oregon Kids Credit rounds the line 7 ratio before the line 38 award", () => {
  for (const [income, award] of [
    [27974, 903],
    [27975, 893],
    [27976, 893],
    [32250, 0],
  ]) {
    const value = input({ ...standard, jurisdiction: "US-OR", programs: ["or-kids-credit"], income, childAges: [4] });
    assert.equal(complete(calculate(value)).refundableCredits[0].amount, award);
  }
});

test("a missing Oregon phaseout width reports a gap for a child in the phaseout band", () => {
  const value = input({
    ...standard,
    jurisdiction: "US-OR",
    programs: ["or-kids-credit"],
    income: 27975,
    childAges: [4],
  });
  const credits = value.data.incomeTax.credits;
  assert.ok(credits.status === "available");
  delete credits.programs[0].params["phaseout-width"];
  const result = calculate(value);
  assert.ok(result.status === "incomplete");
  assert.equal(result.gaps[0].path, "phaseout-width");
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
  const ut = input({
    ...standard,
    jurisdiction: "US-UT",
    income: 28000,
    programs: ["ut-taxpayer-credit"],
    federalElection: "itemized-income-tax",
    federalDeduction: 20008.49,
    allowedSalt: 0,
    missingBill: true,
  });
  assert.equal(complete(calculate(ut)).nonrefundableCredits[0].amount, 1079);
});

test("a county's inclusive income ceiling still needs the housing inputs at the last eligible dollar", () => {
  for (const [jurisdiction, program, county, limit] of [
    ["US-NM", "nm-county-low-income-property-rebate", undefined, 24000],
    ["US-WA", "wa-senior-property-exemption", "county-033", 84000],
    ["US-WY", "wy-property-tax-refund", "county-001", 114043],
  ] as const) {
    for (const missingValue of jurisdiction === "US-WA" ? [false, true] : [false]) {
      const fixture = {
        ...standard,
        jurisdiction,
        programs: [program],
        county,
        adultAge: 62,
        ownerTax: 1000,
        missingBill: !missingValue,
        missingValue,
      };
      const eligible = calculate(input({ ...fixture, income: limit }));
      assert.equal(eligible.status, "incomplete");
      if (eligible.status === "incomplete")
        assert.equal(
          eligible.gaps[0].path,
          missingValue ? "quantities.homeValue" : "jurisdictionInputs.annualOwnerTax",
        );
      assert.equal(complete(calculate(input({ ...fixture, income: limit + 1 }))).refundableCredits[0].amount, 0);
    }
  }
});

test("Wyoming joint refund excludes the nonpayer's zero premium and needs an identifiable SSN applicant", () => {
  const fixture = cases.find(c => c.id === "WY-albany-joint-nonpayer");
  assert.ok(fixture);
  const value = input(fixture);
  const refund = complete(calculate(value)).refundableCredits[0];
  assert.equal(refund.amount, 487.5);
  assert.ok(!refund.evidence.sources.includes("p4-fed-kff"));
  for (const i of [0, 1]) {
    const mixed = input(fixture);
    mixed.filingUnit.adults[i].eligibleSsn = false;
    const result = calculate(mixed);
    assert.equal(result.status, "incomplete");
    if (result.status === "incomplete") assert.match(result.gaps[0].reason, /applicant's SSN/);
  }
});

test("Hawaii food bands and Washington county tiers require the selected array slot", () => {
  const hi = input({
    ...standard,
    jurisdiction: "US-HI",
    programs: ["hi-refundable-food-excise"],
    status: "married-filing-jointly",
    income: 60000,
  });
  assert.equal(complete(calculate(hi)).refundableCredits[0].amount, 0);
  const food = hi.data.incomeTax.credits;
  assert.ok(food.status === "available");
  const joint = food.programs[0].params["joint-hoh-per-qualified-person"];
  assert.ok(Array.isArray(joint));
  joint.pop();
  const missingBand = calculate(hi);
  assert.equal(missingBand.status, "incomplete");
  if (missingBand.status === "incomplete") assert.equal(missingBand.gaps[0].path, "joint-hoh-per-qualified-person[7]");

  const wa = input({
    ...standard,
    jurisdiction: "US-WA",
    programs: ["wa-senior-property-exemption"],
    county: "county-033",
    adultAge: 62,
    income: 80000,
    homeValue: 100000,
    ownerTax: 1000,
  });
  near(complete(calculate(wa)).refundableCredits[0].amount, 358.48179);
  const housing = wa.data.housingCredits;
  assert.ok(housing.status === "available");
  const counties = housing.programs[0].params["county-weights-and-limits"];
  assert.ok(Array.isArray(counties));
  const king = counties[0];
  assert.ok(typeof king === "object" && "fields" in king);
  const thresholds = king.fields["income-thresholds"];
  assert.ok(Array.isArray(thresholds));
  thresholds.pop();
  const missingTier = calculate(wa);
  assert.equal(missingTier.status, "incomplete");
  if (missingTier.status === "incomplete") assert.equal(missingTier.gaps[0].path, "income-thresholds[2]");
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

test("Washington caps child count once across the WFTC columns", () => {
  const fixture = cases.find(c => c.id === "WA-four-children-last-column");
  assert.ok(fixture);
  const value = input(fixture);
  const income = value.data.incomeTax.credits;
  assert.ok(income.status === "available");
  const maxima = income.programs[0].params["maximum-by-eitc-children"];
  assert.ok(Array.isArray(maxima));
  maxima.pop();
  const result = calculate(value);
  assert.equal(result.status, "incomplete");
  if (result.status === "incomplete") assert.equal(result.gaps[0].path, "maximum-by-eitc-children[3]");
});

test("truncating all related columns together cannot redefine a published award category", () => {
  for (const [id, keys, path] of [
    [
      "HI-joint-food-ceiling",
      ["income-band-from", "single-per-qualified-person", "joint-hoh-per-qualified-person"],
      "income-band-from[7]",
    ],
    [
      "WA-four-children-last-column",
      [
        "federal-income-ceiling-single-hoh",
        "federal-income-ceiling-joint",
        "maximum-by-eitc-children",
        "phaseout-width-by-children",
        "phaseout-rate-by-children",
      ],
      "federal-income-ceiling-single-hoh[3]",
    ],
  ] as const) {
    const fixture = cases.find(c => c.id === id);
    assert.ok(fixture);
    const value = input(fixture);
    const credits = value.data.incomeTax.credits;
    assert.ok(credits.status === "available");
    for (const key of keys) {
      const row: Parameter = credits.programs[0].params[key];
      assert.ok(Array.isArray(row));
      row.pop();
    }
    const result = calculate(value);
    assert.ok(result.status === "incomplete");
    assert.equal(result.gaps[0].path, path);
  }
});

test("Hawaii N-311 food awards reach each filing status's published ceiling", () => {
  for (const [lowerBound, single, joint] of [
    [0, 220, 220],
    [15000, 200, 200],
    [20000, 170, 170],
    [25000, 140, 140],
    [30000, 110, 110],
    [40000, 0, 90],
    [50000, 0, 70],
    [60000, 0, 0],
  ]) {
    for (const status of ["single", "head-of-household", "married-filing-jointly"] as const) {
      const value = input({
        ...standard,
        jurisdiction: "US-HI",
        programs: ["hi-refundable-food-excise"],
        income: lowerBound,
        status,
        ...(status === "head-of-household" ? { childAges: [8] } : {}),
      });
      const award = status === "single" ? single : 2 * joint;
      assert.equal(complete(calculate(value)).refundableCredits[0].amount, award);
    }
  }
});

test("Arizona and New Mexico require the published terminal household-count column", () => {
  for (const id of ["AZ-joint-final-dependent-band", "AZ-head-final-dependent-band", "NM-six-plus"]) {
    const fixture = cases.find(c => c.id === id);
    assert.ok(fixture);
    const value = input(fixture);
    const credits = value.data.incomeTax.credits;
    assert.ok(credits.status === "available");
    const params = credits.programs[0].params;
    const group = Array.isArray(params.rows) ? params.rows[0] : params["income-limits"];
    assert.ok(group && typeof group === "object" && "fields" in group);
    const key = fixture.jurisdiction === "US-NM" ? "amounts" : value.base.filingStatus;
    const row = group.fields[key];
    assert.ok(Array.isArray(row));
    row.pop();
    const result = calculate(value);
    assert.ok(result.status === "incomplete");
    assert.equal(result.gaps[0].path, `${key}[${row.length}]`);
  }
});

test("a missing NM rebate row inside the published income range reports a gap", () => {
  const fixture = cases.find(c => c.id === "NM-six-plus");
  assert.ok(fixture);
  const value = input(fixture);
  const credits = value.data.incomeTax.credits;
  assert.ok(credits.status === "available");
  const rows = credits.programs[0].params.rows;
  assert.ok(Array.isArray(rows));
  rows.shift();
  const result = calculate(value);
  assert.ok(result.status === "incomplete");
  assert.equal(result.gaps[0].path, "rows");
});

test("Montana elderly renter with zero rent needs no month count", () => {
  const fixture = cases.find(c => c.id === "MT-schedule-2ec-rent-line");
  assert.ok(fixture);
  const value = input({ ...fixture, annualRent: 0 });
  value.quantities.qualifyingRentMonths = { status: "missing", unit: "months", reason: "Unknown months" };
  assert.equal(complete(calculate(value)).returnLines["credit:mt-elderly-homeowner-renter-credit:applied"], 0);
});

test("King uses federal AGI after both workers' payroll reductions", () => {
  const fixture = cases.find(c => c.id === "WA-county-payroll-over-limit");
  assert.ok(fixture);
  const joint: WestFixture = {
    ...fixture,
    status: "married-filing-jointly",
    wages: [42031, 42000],
    traditionalDeferrals: [20, 0],
    healthPremiums: [10, 0],
  };
  assert.equal(complete(calculate(input(joint))).refundableCredits[0].amount, 0);
  const differentAgi = input({ ...joint, agiFromPayroll: false, income: 84000 });
  assert.equal(complete(calculate(differentAgi)).refundableCredits[0].amount, 100);
});

// Pinned 2025 ACS aggregate taxes / aggregate owner value (West collector bcc261f7).
const utOwnerRate = 2477550600 / 533131889400;
const utScheduleABill = 645665 * utOwnerRate;
// This worksheet stages the $299.96 local payment as the entire income-tax payment on Schedule A.
const utStagedIncomeTaxPaid = 29996 * 0.01;
const utSalt = utScheduleABill + utStagedIncomeTaxPaid;
const utSalesElectionBill = 645661 * utOwnerRate;
for (const [id, household] of [
  ["NM-county-line-18a-cents", { homeValue: 55900, ownerTax: 55900 * (1231812600 / 205853532800) }],
  [
    "UT-tc40-schedule-a-lines",
    {
      wages: [29996],
      healthPremiums: [1996],
      agiFromPayroll: true,
      homeValue: 645665,
      ownerTax: utScheduleABill,
      allowedSalt: utSalt,
      federalDeduction: 17008 + utSalt,
    },
  ],
  [
    "UT-tc40-line10-cents",
    {
      homeValue: 645661,
      ownerTax: utSalesElectionBill,
      allowedSalt: utSalesElectionBill,
      federalDeduction: 17008 + utSalesElectionBill,
    },
  ],
] satisfies [string, Partial<WestFixture>][]) {
  test(`whole-dollar home and payments: ${id}`, () => {
    const fixture = cases.find(c => c.id === id);
    assert.ok(fixture);
    const result = complete(calculate(input({ ...fixture, ...household })));
    near(result.netIncomeTax, fixture.net);
    for (const [program, expected] of Object.entries(fixture.expected)) {
      near(result.returnLines[`credit:${program}:applied`], expected, program);
    }
  });
}
