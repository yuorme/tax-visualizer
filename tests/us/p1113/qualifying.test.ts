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
