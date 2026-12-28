import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { defaultUsScenario, readUsDraft } from "../../../src/ui/country/us-scenario.ts";
import { changeHome, type UsScenario } from "../../../src/us/contracts/household.ts";
import { regions } from "../../../src/us/data/load.ts";
import { rosterOf } from "../../../src/us/ui/people.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { applyTopicPending, fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { type TopicView, viewSchema } from "../../../src/us/ui/topics/view.ts";
import { acceptDraft, linkedDraft } from "../../../src/us/ui/wages/draft.ts";
import { readFilingUnit, savedEntries } from "../../../src/us/ui/wages/fields.ts";

function edit(s: UsScenario, view: TopicView, values: Record<string, string>) {
  const copy = structuredClone(s);
  applyTopicPending("Home", copy, view, new Map(Object.entries(values)));
  const { hash } = acceptDraft({ scenario: copy, defaults: [], view }, s);
  const saved = readUsDraft(new URLSearchParams(hash.slice(1)));
  assert.ok(saved);
  assert.deepEqual(linkedDraft(saved, hash).view, view);
  return saved;
}

// From the comparison inventory in p1108, including the three original bills.
const codes = [
  "PA",
  "OK",
  "NM",
  "AL",
  "AR",
  "CA",
  "DE",
  "FL",
  "GA",
  "ID",
  "KY",
  "MS",
  "NC",
  "SC",
  "TX",
  "VA",
  "WA",
  "MA",
  "RI",
  "IL",
  "ME",
] as const;
for (const code of codes) {
  test(`${code} comparison survives leaving its region and an unrelated move, but not moving in or renting`, () => {
    const state = `US-${code}` as const;
    const key = `${code.toLowerCase()}ComparisonPropertyBill`;
    const region = Object.entries(regions).find(([, states]) => states.some(s => s === state))?.[0];
    assert.ok(region);
    const hidden = region === "midwest" ? "west" : "midwest";
    const away = viewSchema.parse({ topic: "Home", region: hidden });
    const s = changeHome(defaultUsScenario(), "US-NV");
    for (const source of [{ region }, { region: hidden, destination: state }]) {
      const view = viewSchema.parse({ topic: "Home", ...source });
      const initial = edit(s, view, { [key]: "3300" });
      for (const value of ["2300.25", "0", ""]) {
        const changed = edit(initial, view, { [key]: value });
        const expected = value ? Number(value) : undefined;
        assert.equal(Reflect.get(changed, key), expected);
        assert.ok(!fieldsFor("Home", changed, away).some(f => f.id === key));
        const moved = edit(changeHome(changed, "US-UT"), away, { homeValue: "100000" });
        assert.equal(Reflect.get(moved, key), expected);
        assert.equal(fieldsFor("Home", moved, view).find(f => f.id === key)?.entry, value);
        assert.ok(!(key in changeHome(moved, state)));
        const renting = edit(moved, away, { tenure: "renter" });
        assert.ok(!(key in renting));
        assert.ok(!(key in edit(renting, away, { tenure: "owner" })));
      }
    }
  });
}

// Signed totals worked in p1113.md. The page uses the full payment for expenses in both columns.
const data = productionYear(2026);
for (const [code, key, comparison, age, full, partial, none] of [
  ["ME", "meEligiblePropertyTax", "meComparisonPropertyBill", 70, 7500, 8500, 9200],
  ["IL", "ilEligiblePropertyTax", "ilComparisonPropertyBill", 70, 9638, 9688, 9803],
  ["ME", "meEligiblePropertyTax", "meComparisonPropertyBill", 35, 9285, 9585, 10285],
  ["IL", "ilEligiblePropertyTax", "ilComparisonPropertyBill", 35, 10653, 10703, 10818],
] as const) {
  const state = `US-${code}` as const;
  for (const local of [true, false]) {
    test(`${code}, age ${age}, ${local ? "home" : "comparison"} · bill first or qualifying amount first`, () => {
      const view = viewSchema.parse({ topic: "Home", ...(!local && { destination: state }) });
      const bill = local ? "annualPropertyBill" : comparison;
      const start = changeHome(defaultUsScenario(), local ? state : "US-NV");
      const entries = savedEntries(start);
      entries["age-1"] = age;
      entries["wages-1"] = 40000;
      start.filingUnit = readFilingUnit(start.filingUnit, id => entries[id], rosterOf(start.filingUnit));
      for (const [topic, entries] of [
        ["Household", { "premium-1": "0", "traditional401kAnnual-1": "0", annualTaxableSpending: "0" }],
        ["Driving", { annualMiles: "0" }],
      ] as const)
        applyTopicPending(topic, start, view, new Map(Object.entries(entries)));
      assert.equal(start.household.annualTaxableSpending, 0);
      assert.equal(start.household.annualMiles, 0);
      assert.equal(start.filingUnit.adults[0].annualHealthPremium, 0);
      const change = (s: UsScenario, values: Record<string, string>) => edit(s, view, values);
      function check(s: UsScenario, expected: number, amount?: number) {
        const result = topicEstimate({ scenario: s, destination: view.destination, chartMembers: [state] }, data, [
          "US-DC",
        ]);
        const column = local ? result.home : result.destination;
        assert.equal(column.status, "available");
        assert.equal(column.tax.netYearlyTax, expected);
        assert.equal(result.chart[0].total, expected);
        assert.equal(column.tax.lines.find(l => l.id === "property")?.amount, 3300);
        const answers = column.assumedAnswers.filter(a => a.control === key);
        assert.deepEqual(
          answers.map(a => a.blank?.value),
          amount === undefined ? [3300] : [],
        );
        const box = fieldsFor("Home", s, view, result).find(f => f.id === key);
        assert.ok(box?.set);
        assert.equal(box.entered, amount !== undefined);
        assert.equal(box.entry, amount?.toString() ?? "");
        assert.equal(s.filingUnit[key], amount);
        if (amount === undefined) {
          assert.equal(box.effective, "3,300");
          assert.equal(box.resolved, "3300");
        }
      }
      for (const value of ["0", "2300"])
        assert.throws(() => change(start, { [key]: value }), { fieldId: key, message: /bill/ });
      const paid = change(start, { [bill]: "3300" });
      check(paid, full);
      const entered = change(paid, { [key]: "2300" });
      assert.deepEqual(change(start, { [key]: "2300", [bill]: "3300" }), entered);
      check(entered, partial, 2300);
      check(change(entered, { [key]: "0" }), none, 0);
      check(change(entered, { [key]: "4000" }), full, 4000);
      assert.deepEqual(change(entered, { [key]: "" }), paid);
      if (code === "ME" && age === 70) check(change(entered, { meDeferredTax: "100" }), 8400, 2300);
      for (const invalid of ["-1", "1,5x0"]) {
        assert.throws(() => change(entered, { [key]: invalid }), { fieldId: key });
        const cleared = change(entered, { [key]: invalid, [bill]: "" });
        assert.equal(cleared.filingUnit[key], undefined);
        assert.deepEqual(change(cleared, { [bill]: "3300" }), paid);
      }
      const zero = change(entered, { [bill]: "0", [key]: "0" });
      assert.equal(zero.filingUnit[key], 0);
      assert.deepEqual(change(zero, { [bill]: "3300" }), paid);
      const fresh = change(entered, { [key]: "500", [bill]: "5000" });
      assert.equal(fresh.filingUnit[key], 500);
      assert.deepEqual(change(change(entered, { [bill]: "5000" }), { [key]: "500" }), fresh);
      if (age === 70)
        assert.equal(
          topicEstimate({ scenario: fresh, chartMembers: [state] }, data, ["US-DC"]).chart[0].total,
          code === "ME" ? 10900 : 11478,
        );
    });
  }
}

// #1120. The veteran and benefit answers are independent of the qualifying payment.
// The page fills the missing split and pension kinds. The raw return tests remain in qualifying.test.ts.
for (const joint of [false, true]) {
  test(`Maine ${joint ? "joint" : "single"} repayment range with a personal comparison bill`, () => {
    const view = viewSchema.parse({ destination: "US-ME" });
    const start = changeHome(defaultUsScenario(), "US-NV");
    start.household = { annualMiles: 0, annualTaxableSpending: 0 };
    const unit = start.filingUnit;
    const first = unit.adults[0];
    Object.assign(first, { age: 70, grossAnnualWages: joint ? 96000 : 60000, annualHealthPremium: 0 });
    if (joint) {
      unit.filingStatus = "married-filing-jointly";
      unit.adults.push({ ...first, id: "second", grossAnnualWages: 0, annualQualifyingPension: 45 });
      first.annualQualifyingPension = 300;
    }
    first.socialSecurityBenefits = { gross: joint ? 1030 : 1500, taxable: 850 };
    const s = edit(start, view, {
      meDisabledVeteran: "false",
      meComparisonPropertyBill: joint ? "35009" : "19502",
      meEligiblePropertyTax: joint ? "3980" : "2557",
    });
    const check = (expected: number) => {
      const result = topicEstimate({ scenario: s, destination: "US-ME" }, data, ["US-DC"]).destination;
      assert.equal(result.status, "available");
      assert.equal(result.tax.netYearlyTax, expected);
    };
    check(joint ? 50788 : 30113);
    const [a, b] = s.filingUnit.adults;
    assert.ok(a.socialSecurityBenefits);
    for (const [n, expected] of joint
      ? [
          [150, 50787],
          [168, 50805],
          [180, 50808],
        ]
      : [
          [150, 30093],
          [175, 30094],
          [650, 30113],
        ]) {
      a.socialSecurityBenefits.nontaxable = n;
      if (joint) {
        a.mePension = n === 150 ? "ordinary" : "ineligible";
        b.mePension = n === 180 ? "ineligible" : "ordinary";
      }
      check(expected);
    }
  });
}
