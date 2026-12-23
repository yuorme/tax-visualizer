import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { defaultUsScenario, readUsDraft, usScenarioHash } from "../../../src/ui/country/us-scenario.ts";
import { changeHome } from "../../../src/us/contracts/household.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { applyTopicPending } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { child } from "../p5/helpers.ts";
import { input as midwestInput } from "../p6c-mw/helpers.ts";
import { complete, input as northeastInput } from "../p6c-ne/helpers.ts";

interface Golden {
  id: string;
  state: "US-ME" | "US-IL";
  why: string;
  status: "single" | "joint";
  age: number;
  kids: number;
  wages: number;
  bill: number;
  qualifying: number | null;
  deferral?: number;
  veteran?: boolean;
  // State tax before credits, the applied property credit and the signed annual total, all worked in p1113.md.
  stateTax: number;
  credit: number;
  total: number;
}
const cases: Golden[] = JSON.parse(readFileSync(new URL("golden.json", import.meta.url), "utf8"));
const data = loadYear(2026);
const calculateFiled = createStateCreditCalculator({ federalData: data.federal });

// Standalone filed lines can retain a qualifying amount even when the cash bill is unknown.
// A null credit means the possible net taxes differ by more than $15 (see p1113.md).
for (const [state, qualifying, deferred, veteran, tax, credit] of [
  ["US-ME", 0, 2400, false, 983, 800],
  ["US-ME", 0, 2400, true, 983, 1600],
  ["US-ME", 0, 2400, undefined, 983, null],
  ["US-ME", 1615, 0, false, 983, 0],
  ["US-ME", 1616, 0, false, 983, null],
  ["US-ME", 7, 2400, true, 983, 1600],
  ["US-ME", 8, 2400, true, 983, null],
  ["US-ME", 5, 1605, undefined, 983, 5],
  ["US-ME", 6, 1605, undefined, 983, null],
  ["US-ME", undefined, 3600, false, 983, 2000],
  ["US-ME", undefined, 3985, true, 983, 3985],
  ["US-ME", undefined, 3984, true, 983, null],
  ["US-IL", 0, 0, false, 1786, 0],
  ["US-IL", 309, 0, false, 1786, 0],
  ["US-IL", 310, 0, false, 1786, null],
  ["US-IL", undefined, 0, false, 15, 0],
  ["US-IL", undefined, 0, false, 16, null],
] as const) {
  test(`${state} missing bill, eligible ${qualifying}, deferral ${deferred}, veteran ${veteran}, liability ${tax}`, () => {
    const me = state === "US-ME";
    const jurisdiction = data.jurisdictions.find(j => j.jurisdiction === state);
    assert.ok(jurisdiction);
    const filed = (me ? northeastInput : midwestInput)({
      id: "missing-bill",
      jurisdiction: state,
      income: 40000,
      adultAge: 70,
      tax,
      expected: {},
      net: 0,
    });
    filed.jurisdictionInputs.annualOwnerTax = { status: "missing", unit: "USD/year", reason: "Unknown bill" };
    const result = calculateFiled({
      ...filed,
      data: jurisdiction,
      filingUnit: {
        ...filed.filingUnit,
        ...(me
          ? { meEligiblePropertyTax: qualifying, meDeferredTax: deferred, meDisabledVeteran: veteran }
          : { ilEligiblePropertyTax: qualifying }),
      },
    });
    if (credit === null) {
      assert.equal(result.status, "incomplete");
      const paths = result.gaps.map(gap => gap.path);
      assert.equal(paths.includes("jurisdictionInputs.annualOwnerTax"), qualifying !== 0);
      if (veteran === undefined) assert.ok(paths.includes("meDisabledVeteran"));
      return;
    }
    const value = complete(result);
    assert.equal(
      value.returnLines[me ? "credit:me-property-fairness:applied" : "credit:il-property-credit:applied"],
      credit,
    );
    assert.equal(value.netIncomeTax, tax - credit);
  });
}

for (const c of cases) {
  const me = c.state === "US-ME";
  const joint = c.status === "joint";
  const key = me ? "meEligiblePropertyTax" : "ilEligiblePropertyTax";
  const line = me ? "credit:me-property-fairness:applied" : "credit:il-property-credit:applied";
  for (const home of [c.state, "US-NV"] as const) {
    test(`${c.id} as ${home === c.state ? "home" : "a comparison"}. ${c.why}`, () => {
      const s = changeHome(defaultUsScenario(), home);
      s.household = { annualTaxableSpending: 0, annualMiles: 0 };
      const unit = s.filingUnit;
      const [adult] = unit.adults;
      Object.assign(adult, { age: c.age, grossAnnualWages: c.wages, annualHealthPremium: 0, traditional401kAnnual: 0 });
      if (joint) {
        unit.filingStatus = "married-filing-jointly";
        unit.adults = [adult, { ...adult, id: "adult-2", grossAnnualWages: 0 }];
      }
      unit.dependents = Array.from({ length: c.kids }, (_, i) => child(`child-${i}`));
      // Enter the facts through the editor, exactly as offered for that column.
      const bill =
        home === c.state ? "annualPropertyBill" : me ? "meComparisonPropertyBill" : "ilComparisonPropertyBill";
      const edits = new Map([[bill, String(c.bill)]]);
      if (c.qualifying !== null) edits.set(key, String(c.qualifying));
      if (me) edits.set("meDisabledVeteran", String(!!c.veteran));
      if (c.deferral) edits.set("meDeferredTax", String(c.deferral));
      applyTopicPending("Home", s, viewSchema.parse(home === c.state ? {} : { destination: c.state }), edits);
      assert.equal(unit[key], c.qualifying ?? undefined);
      assert.deepEqual(readUsDraft(new URLSearchParams(usScenarioHash(s).slice(1))), s);

      const jurisdictions = data.jurisdictions.filter(j => j.jurisdiction === home || j.jurisdiction === c.state);
      const row = calculateHousehold(s, { ...data, jurisdictions }).results.find(r => r.jurisdiction === c.state);
      assert.ok(row);
      assert.equal(complete(row.incomeTax).stateTaxes[0].returnLines[line], c.credit);
      assert.ok(row.tax.netYearlyTax !== null);
      assert.equal(Math.round(row.tax.netYearlyTax * 100) / 100, c.total);

      // The filed calculation starts from the published return lines.
      const jurisdiction = jurisdictions.find(j => j.jurisdiction === c.state);
      assert.ok(jurisdiction);
      const filed = (me ? northeastInput : midwestInput)({
        id: c.id,
        jurisdiction: c.state,
        income: c.wages,
        adultAge: c.age,
        ...(joint && { status: "married-filing-jointly" }),
        childAges: unit.dependents.map(d => d.age),
        tax: c.stateTax,
        expected: {},
        net: 0,
      });
      const { meDeferredTax, meDisabledVeteran } = unit;
      const result = complete(
        calculateFiled({
          ...filed,
          data: jurisdiction,
          jurisdictionInputs: row.inputs,
          filingUnit: { ...filed.filingUnit, [key]: unit[key], ...(me && { meDeferredTax, meDisabledVeteran }) },
        }),
      );
      assert.equal(result.returnLines[line], c.credit);
    });
  }
}

test("the Illinois credit rounds every half dollar up", () => {
  const rule = data.jurisdictions.find(j => j.jurisdiction === "US-IL")?.housingCredits;
  assert.ok(rule?.status === "available");
  const rate = rule.programs[0].params.rate as { value: number };
  for (let payment = 10; payment < 100000; payment += 20)
    assert.equal(Math.round(payment * rate.value), (payment + 10) / 20, String(payment));
});
