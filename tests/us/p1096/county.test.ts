import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import population from "../../../data/us/2026/local/nm/counties.json" with { type: "json" };
import { readUsDraft, usScenarioHash } from "../../../src/ui/country/us-scenario.ts";
import { changeHome, parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { applyTopicPending, fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { complete, household, year } from "../p414-midwest/production.ts";
import golden from "./golden.json" with { type: "json" };

const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-NM") };
const credit = "nm-county-low-income-property-rebate";

function owner(wages: number, annualPropertyBill: number) {
  const s = household("US-NM", {
    wages: [wages],
    tenure: "owner",
    overrides: { annualPropertyBill, propertyReliefAlreadyIncluded: false },
  });
  s.filingUnit.nmPitRc = { additionalHouseholdIncome: 0 };
  return s;
}

function saved(s: UsScenario) {
  const draft = readUsDraft(new URLSearchParams(usScenarioHash(s).slice(1)));
  assert.ok(draft);
  return draft;
}

for (const { county, income, bill, rebate } of golden) {
  test(`Box 18 ${county ?? "statewide"} at $${income} with a $${bill} bill survives link restoration`, () => {
    const s = owner(income, bill);
    if (county !== null) s.filingUnit.nmRebateCounty = county;
    const restored = saved(s);
    assert.equal(restored.filingUnit.nmRebateCounty, county ?? undefined);
    assert.equal(complete(restored, data).credit(credit), rebate);
    if (typeof county === "boolean") {
      const view = viewSchema.parse({});
      const field = fieldsFor("Home", restored, view).find(f => f.id === "nmRebateCounty");
      assert.ok(field?.choices?.some(([key, label]) => key === String(county) && label.includes("saved")));
      applyTopicPending("Home", restored, view, new Map([["nmRebateCounty", county ? "Taos" : "Santa Fe"]]));
      assert.equal(complete(saved(restored), data).credit(credit), county ? 0 : 350);
    }
  });
}

test("The selector covers the Census roster and only the four Box 18 counties pay", () => {
  const source = new URL("../../../docs/verification/2026/sources/p4-w-population-west.txt", import.meta.url);
  const counts = Object.fromEntries(
    readFileSync(source, "utf8")
      .split("\n")
      .filter(row => row.startsWith("050|35|"))
      .map(row => {
        const [, , , , county, count] = row.split("|");
        return [county.replace(/ County$/, ""), Number(count)];
      }),
  );
  assert.deepEqual(population.residents, counts);
  assert.equal(Object.keys(counts).length, 33);
  assert.equal(
    Object.values(counts).reduce((a, b) => a + b, 0),
    2125498,
  );
  const s = owner(19000, 800);
  const field = fieldsFor("Home", s, viewSchema.parse({})).find(f => f.id === "nmRebateCounty");
  assert.ok(field?.set);
  assert.deepEqual(
    field.choices?.map(([name]) => name),
    Object.keys(counts),
  );
  for (const county of Object.keys(counts)) {
    field.set(county);
    const expected = ["Bernalillo", "Doña Ana", "Los Alamos", "Santa Fe"].includes(county) ? 350 : 0;
    assert.equal(complete(saved(s), data).credit(credit), expected, county);
  }
  s.filingUnit.nmRebateCounty = "Unknown county";
  assert.throws(() => parseScenario(s));
});

for (const home of ["US-NM", "US-NJ"] as const) {
  test(`Editing and clearing a county changes only the NM column from ${home}`, () => {
    const s = changeHome(owner(19000, 800), home);
    s.household.homeValue = 293400;
    const destination = home === "US-NM" ? "US-NJ" : "US-NM";
    const view = viewSchema.parse({ destination });
    const estimate = () => topicEstimate({ scenario: s, destination }, year);
    const initial = estimate();
    const nmHome = home === "US-NM";
    const total = (e: ReturnType<typeof estimate>, nm: boolean) => {
      const column = nm === nmHome ? e.home : e.destination;
      assert.equal(column?.status, "available");
      assert.equal(column.tax.status, "complete");
      return column.tax.netYearlyTax;
    };
    const baseline = total(initial, true);
    for (const [county, delta] of [
      ["Taos", 176.689],
      ["Bernalillo", -173.311],
      ["", 0],
    ] as const) {
      applyTopicPending("Home", s, view, new Map([["nmRebateCounty", county]]));
      const updated = estimate();
      assert.equal((total(updated, true) - baseline).toFixed(4), delta.toFixed(4));
      assert.equal(total(updated, false), total(initial, false));
      assert.equal(saved(s).filingUnit.nmRebateCounty, county || undefined);
    }
  });
}
