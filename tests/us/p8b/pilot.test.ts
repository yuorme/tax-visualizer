import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { parse } from "yaml";
import { parseScenario } from "../../../src/us/contracts/household.ts";
import { loadYear, validateYear } from "../../../src/us/data/load.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateFederalSubtraction } from "../../../src/us/engine/state/federal-deduction/index.ts";
import households from "./households.json" with { type: "json" };
import { newYork, pilot } from "./production.ts";

// Keep the original collector column for the two locked missing-credit cases.
const originalNy = parse(
  gunzipSync(readFileSync(new URL("../p8a/inputs/2026/northeast/NY.yaml.gz", import.meta.url))).toString(),
);
const original = validateYear({
  ...pilot,
  jurisdictions: pilot.jurisdictions.map(column => (column.jurisdiction === "US-NY" ? originalNy : column)),
});
const destinations = ["US-CA", "US-NY", "US-TX"] as const;

test("production NY includes every reviewed IT-213 and IT-214 parameter", () => {
  const expected = loadYear(2026, path.join(import.meta.dirname, "../p6c/inputs")).jurisdictions.find(
    column => column.jurisdiction === "US-NY",
  );
  assert.ok(expected);
  assert.equal(expected.incomeTax.credits.status, "available");
  for (const rule of expected.incomeTax.credits.programs) {
    if (rule.id === "ny-earned-income") {
      assert.equal(rule.program, "ny-earned-income");
      rule.program = "ny-earned-income-v2";
      rule.evidence = { ...rule.evidence, sources: [...rule.evidence.sources, "p858-ny-it215", "p858-ny-it201i"] };
    }
    if (!["ny-dependent-care-2026", "nyc-dependent-care-inventory"].includes(rule.id)) continue;
    for (const key of ["coverage-trigger", "modelled-at-launch", "not-yet-modelled", "launch-assumption"])
      delete rule.params[key];
    rule.params["requires-care-claim"] = true;
    rule.params["uses-filed-care-lines"] = true;
    if (rule.id === "ny-dependent-care-2026") {
      rule.params["ordinary-half-year-months"] = {
        status: "available",
        value: 6,
        unit: "months",
        evidence: { sources: ["p4-ne-fix-ny-budget-2026"], vintage: "2026", basis: "published", estimated: false },
      };
    }
    if (rule.id === "nyc-dependent-care-inventory") {
      // The enacted code replaces the prior form's midpoint table. Worksheet 2 still allocates expenses.
      for (const key of [
        "phaseout-agi-step",
        "reduction-per-step-percentage-points",
        "phaseout-start-percent",
        "phaseout-instructions",
        "percentage-table-over-through",
        "full-credit-percent-through25000",
        "zero-over-agi",
        "under-four-expense-allocation",
      ])
        delete rule.params[key];
      for (const key of [
        "maximum-state-credit-percent",
        "state-credit-percent-full-through-agi",
        "federal-agi-cap",
        "child-age-under",
      ]) {
        const datum = rule.params[key];
        assert.ok(typeof datum === "object" && "status" in datum && datum.status === "available");
        datum.evidence = { sources: ["p669-nyc-care-phaseout"], vintage: "2026", basis: "published", estimated: false };
      }
      rule.params.eligibility =
        "Full-year or part-year NYC resident with qualifying expenses for the taxpayer's own dependent under four at year end.";
      rule.params["resident-income-ratio-decimals"] = {
        status: "available",
        value: 4,
        unit: "count",
        evidence: {
          sources: ["p4-ne-fix-ny-care-form", "p669-nyc-care-phaseout"],
          vintage: "2025 instructions and 2026 NYC Administrative Code",
          basis: "carry-forward",
          estimated: true,
          derivation:
            "IT-216-I Worksheet 2 line 12 rounds the resident-period share to four places before prorating excess credit. Verify the revised 2026 return at https://github.com/yuorme/tax-visualizer/issues/700.",
        },
      };
      const precision = rule.params["under-four-expense-ratio-decimals"];
      assert.ok(typeof precision === "object" && "status" in precision && precision.status === "available");
      precision.evidence = {
        ...precision.evidence,
        derivation:
          "IT-216-I Worksheet 2 rounds the under-four share to four decimal places before applying it to the state credit. Verify the 2026 worksheet at https://github.com/yuorme/tax-visualizer/issues/669.",
      };
    }
    rule.evidence = {
      sources: [
        ...rule.evidence.sources,
        ...(rule.id === "nyc-dependent-care-inventory" ? ["p669-nyc-care-law", "p669-nyc-care-phaseout"] : []),
      ],
      vintage: "2026 law and latest published worksheet",
      basis: "carry-forward",
      estimated: true,
      derivation:
        "The 2026 statutory rules use the latest published form for worksheet line selection and whole-dollar entries. See https://github.com/yuorme/tax-visualizer/issues/669.",
    };
  }
  assert.deepEqual(newYork.incomeTax.credits, expected.incomeTax.credits);
  assert.equal(expected.housingCredits.status, "available");
  const property = expected.housingCredits.programs.find(p => p.id === "ny-real-property-credit");
  assert.ok(property);
  assert.equal(property.program, "ny-real-property-credit");
  property.program = "ny-real-property-credit-v2";
  property.params["senior-household-program"] = "net-owner-bill-v1";
  property.params["owner-relief-description"] = "Enhanced STAR and local senior or disability exemptions";
  assert.deepEqual(newYork.housingCredits, expected.housingCredits);
});

function savedScenario(id: string) {
  const saved = households.find(h => h.id === id);
  assert.ok(saved);
  return parseScenario(saved.scenario);
}

function near(actual: number | undefined | null, expected: number, field: string) {
  assert.ok(typeof actual === "number" && Math.abs(actual - expected) < 1e-8, `${field}: ${actual} != ${expected}`);
}

for (const household of households) {
  test(`pilot comparison: ${household.id}`, async t => {
    const scenario = parseScenario(household.scenario);
    if (scenario.tenure === "renter") scenario.filingUnit.caRenterEligible = true;
    const { results } = calculateHousehold(scenario, pilot);
    assert.deepEqual(results.map(r => r.jurisdiction).sort(), destinations);
    for (const code of destinations) {
      await t.test(code, () => {
        const bar = results.find(r => r.jurisdiction === code);
        assert.ok(bar);
        const expected = household.expected[code];
        if (bar.incomeTax.status === "incomplete") assert.fail(JSON.stringify(bar.incomeTax.gaps));
        const winner = bar.incomeTax.value;
        near(winner.score, expected.score, "combined income tax");
        assert.deepEqual(bar.selectedElections, { status: "complete", value: expected.elections });
        near(winner.estimatedStateLocalIncomeTaxPaid.value, expected.payment, "preliminary payment");
        near(winner.federal.taxableIncome, expected.federalTaxable, "federal taxable income");
        assert.deepEqual(
          winner.stateReturn.bases.map(b => b.taxableIncome),
          [expected.stateTaxable],
        );
        assert.deepEqual(
          winner.stateReturn.bases.map(b => b.federalTaxSubtraction),
          [0],
        );

        const lines: Record<string, number> = { ...household.commonLines, ...expected.lines };
        assert.deepEqual(bar.tax.lines.map(l => l.id).sort(), Object.keys(lines).sort());
        for (const line of bar.tax.lines) near(line.amount, lines[line.id], line.id);
        assert.equal(bar.tax.status, "complete");
        assert.equal(bar.tax.eligibleForRanking, true);
        near(bar.tax.netYearlyTax, expected.netYearlyTax, "yearly tax");
        near(bar.tax.knownTaxSubtotal, expected.netYearlyTax, "known subtotal");
        assert.equal(bar.healthCost.status, "complete");
        assert.equal(bar.healthCost.value.annualEmployeePremium, household.annualHealthPremium);
      });
    }
  });

  test(`unsupplemented NY pilot preserves its credit gap: ${household.id}`, () => {
    const { results } = calculateHousehold(parseScenario(household.scenario), original);
    const ny = results.find(r => r.jurisdiction === "US-NY");
    assert.ok(ny);
    assert.equal(ny.incomeTax.status, "incomplete");
    assert.deepEqual(
      ny.incomeTax.gaps.map(g => g.path),
      [household.unsupplementedNyGap],
    );
    assert.equal(ny.selectedElections.status, "incomplete");
    assert.equal(ny.tax.status, "incomplete");
    assert.equal(ny.tax.eligibleForRanking, false);
    assert.equal(ny.tax.netYearlyTax, null);
    const { netYearlyTax, lines } = household.expected["US-NY"];
    // Without a New York return the withheld column still shows the $75,000 percentage of gross wages (p1180.md).
    const benchmark = household.id === "tx-renting-family" ? 1318.1762042989415 - lines["city-income"] : 0;
    near(
      ny.tax.knownTaxSubtotal,
      netYearlyTax - lines["federal-income"] - lines["state-income"] + benchmark,
      "known NY subtotal",
    );
  });
}

test("CA's verified zero ending November 30 leaves the final return and yearly total incomplete", () => {
  const data = structuredClone(pilot);
  const ca = data.jurisdictions.find(j => j.jurisdiction === "US-CA");
  assert.ok(ca);
  const set = ca.incomeTax.federalSubtraction;
  assert.equal(set.status, "available");
  const rule = set.programs.find(p => p.program === "verified-zero");
  assert.ok(rule);
  rule.effective.through = "2026-11-30";
  const scenario = savedScenario("ny-owner");
  const { quantities, results } = calculateHousehold(scenario, data);
  const bar = results.find(r => r.jurisdiction === ca.jurisdiction);
  assert.ok(bar);
  assert.equal(quantities.workers.status, "complete");
  assert.deepEqual(
    calculateFederalSubtraction({
      pass: "preliminary",
      data: ca,
      filingUnit: scenario.filingUnit,
      workers: quantities.workers.value,
      elections: { federal: "itemized-income-tax", state: "itemized" },
      quantities,
      jurisdictionInputs: bar.inputs,
    }),
    { status: "complete", value: 0 },
  );
  assert.equal(bar.incomeTax.status, "incomplete");
  assert.ok(bar.incomeTax.gaps.some(g => g.path === rule.id && g.reason.includes("Partial-year")));
  assert.equal(bar.tax.netYearlyTax, null);
  assert.equal(bar.tax.eligibleForRanking, false);
});

test("an uncollected NY disability contribution leaves the Schedule A election unresolved", () => {
  const data = structuredClone(pilot);
  const ny = data.jurisdictions.find(j => j.jurisdiction === "US-NY");
  assert.ok(ny);
  const payroll = ny.employeePayroll;
  assert.equal(payroll.status, "available");
  const disability = payroll.programs.find(p => p.program === "ny-disability");
  assert.ok(disability);
  disability.params.rate = { status: "missing", reason: "Rate unavailable", unit: "percent" };
  const bar = calculateHousehold(savedScenario("ny-owner"), data).results.find(r => r.jurisdiction === ny.jurisdiction);
  assert.ok(bar);
  assert.equal(bar.incomeTax.status, "incomplete");
  assert.ok(bar.incomeTax.gaps.some(g => g.path === disability.id));
  assert.equal(bar.tax.netYearlyTax, null);
});

for (const gap of ["employeePayroll", "ny-disability"] as const) {
  test(`the NY owner is unranked when the payroll inventory lacks ${gap}`, () => {
    const data = structuredClone(pilot);
    const ny = data.jurisdictions.find(j => j.jurisdiction === "US-NY");
    assert.ok(ny);
    if (gap === "employeePayroll") {
      ny.employeePayroll = { status: "missing", reason: "Payroll inventory unavailable" };
    } else {
      const payroll = ny.employeePayroll;
      assert.equal(payroll.status, "available");
      payroll.programs = payroll.programs.filter(p => p.program !== gap);
    }
    const { results } = calculateHousehold(savedScenario("ny-owner"), validateYear(data));
    const bar = results.find(r => r.jurisdiction === ny.jurisdiction);
    assert.ok(bar);
    assert.equal(bar.tax.netYearlyTax, null);
    assert.equal(bar.tax.eligibleForRanking, false);
    assert.equal(bar.tax.status, "incomplete");
    assert.equal(bar.incomeTax.status, "incomplete");
    assert.ok(bar.incomeTax.gaps.some(g => g.path === gap));
  });
}

for (const [parent, monthsInHome, federalCredit, federalTax, nyCredit, nyTax, yearlyTax] of [
  ["custodial", 11, 0, 7043, 500, 3431, 20760.569806401993],
  ["noncustodial", 1, 2200, 4843, 0, 3877, 18991.905884768883],
] as const) {
  test(`NY IT-213 after a Form 8332 release: ${parent} parent`, () => {
    const scenario = savedScenario("tx-renting-family");
    Object.assign(scenario.filingUnit.dependents[0], {
      monthsInHome,
      childTaxCreditQualifyingChild: parent === "noncustodial",
      eitcQualifyingChild: parent === "custodial",
    });
    const bar = calculateHousehold(scenario, pilot).results.find(r => r.jurisdiction === "US-NY");
    assert.ok(bar);
    assert.equal(bar.incomeTax.status, "complete");
    const { federal, stateTaxes } = bar.incomeTax.value;
    assert.equal(federal.childTaxCredit, federalCredit);
    assert.equal(federal.netIncomeTax, federalTax);
    near(bar.tax.netYearlyTax, yearlyTax, "yearly NY tax");
    assert.equal(stateTaxes[0].returnLines["credit:ny-empire-child:applied"], nyCredit);
    assert.equal(stateTaxes[0].netIncomeTax, nyTax);
  });
}

test("NY IT-213 assumes ordinary support for a 16-year-old with only the EITC child flag", () => {
  const scenario = savedScenario("tx-renting-family");
  Object.assign(scenario.filingUnit.dependents[0], {
    age: 16,
    monthsInHome: 11,
    eitcQualifyingChild: true,
    childTaxCreditQualifyingChild: false,
    otherDependentCreditEligible: false,
  });
  const bar = calculateHousehold(scenario, pilot).results.find(r => r.jurisdiction === "US-NY");
  assert.ok(bar);
  assert.equal(bar.incomeTax.status, "complete");
  const { federal, stateTaxes } = bar.incomeTax.value;
  assert.equal(federal.adjustedGrossIncome, 95000);
  assert.equal(federal.netIncomeTax, 7043);
  assert.equal(stateTaxes[0].returnLines["credit:ny-empire-child:applied"], 500);
  assert.equal(stateTaxes[0].netIncomeTax, 3431);
  near(bar.tax.netYearlyTax, 20760.569806401993, "yearly NY tax");
});

test("NY IT-213 requires a qualifying relationship even with a qualifying-child flag", () => {
  const scenario = savedScenario("tx-renting-family");
  scenario.filingUnit.dependents[0].relationship = "other";
  const bar = calculateHousehold(scenario, pilot).results.find(r => r.jurisdiction === "US-NY");
  assert.ok(bar);
  assert.equal(bar.incomeTax.status, "complete");
  assert.equal(bar.incomeTax.value.stateTaxes[0].returnLines["credit:ny-empire-child:applied"], 0);
});

for (const [label, age, months, eitcQualifyingChild, nyCredit, yearlyTax] of [
  ["exactly half the year", 8, 6, false, 0, 18991.905884768883],
  ["more than half the year", 8, 7, true, 500, 18491.023689373294],
  ["December newborn living with the parent since birth", 0, 1, true, 1000, 17990.130865117517],
] as const) {
  test(`NY IT-213 residence: ${label}`, () => {
    const scenario = savedScenario("tx-renting-family");
    Object.assign(scenario.filingUnit.dependents[0], { age, monthsInHome: months, eitcQualifyingChild });
    const bar = calculateHousehold(scenario, pilot).results.find(r => r.jurisdiction === "US-NY");
    assert.ok(bar);
    assert.equal(bar.incomeTax.status, "complete");
    const { federal, stateTaxes } = bar.incomeTax.value;
    assert.equal(federal.childTaxCredit, 2200);
    assert.equal(stateTaxes[0].returnLines["credit:ny-empire-child:applied"], nyCredit);
    near(bar.tax.netYearlyTax, yearlyTax, "yearly NY tax");
  });
}
