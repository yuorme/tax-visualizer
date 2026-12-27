import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { defaultUsScenario, readUsDraft, usScenarioHash } from "../../../src/ui/country/us-scenario.ts";
import { changeHome, parseScenario } from "../../../src/us/contracts/household.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { applyTopicPending, fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";

let data: ReturnType<typeof productionYear>;

test.beforeEach(() => {
  data = productionYear(2026);
});

const { profiles } = loadProfiles(2026);
const bill = "okComparisonPropertyBill";

for (const chartOnly of [false, true]) {
  test(`all 30 Oklahoma ${chartOnly ? "South Central chart" : "destination"} comparisons complete from editor inputs`, () => {
    const view = viewSchema.parse(chartOnly ? { region: "south-central" } : { destination: "US-OK" });
    let complete = 0;
    let separateBills = 0;
    for (const profile of profiles) {
      for (const tenure of ["owner", "renter"] as const) {
        const s = changeHome(defaultUsScenario(), "US-WA");
        s.filingUnit = structuredClone(profile.filingUnit);
        s.tenure = tenure;
        const label = `${profile.id}/${tenure}`;
        const estimate = () =>
          topicEstimate(
            {
              scenario: parseScenario(s),
              destination: view.destination,
              chartMembers: chartOnly ? ["US-OK"] : [],
            },
            data,
          );
        const totals = () => {
          const { home, destination, chart } = estimate();
          assert.equal(home.status, "available");
          if (chartOnly) return { home: home.tax.netYearlyTax, ok: chart[0].total };
          assert.equal(destination.status, "available");
          return { home: home.tax.netYearlyTax, ok: destination.tax.netYearlyTax };
        };
        const enter = (id: string, value: string) => applyTopicPending("Home", s, view, new Map([[id, value]]));
        const seniorOwner = tenure === "owner" && profile.id.includes("senior");
        if (seniorOwner) {
          assert.ok(fieldsFor("Home", s, view).find(f => f.id === bill)?.alwaysEditable, label);
          enter("annualPropertyBill", "6500");
          assert.equal(totals().ok, null, label);
          enter(bill, "4500");
        }
        // Answer only questions offered by the editor, including the next ones revealed by the bill.
        for (const [i, adult] of s.filingUnit.adults.entries()) {
          if (!adult.annualQualifyingPension) continue;
          const id = `okExemptPension-${i + 1}`;
          assert.ok(
            fieldsFor("Retirement", s, view, estimate()).some(f => f.id === id),
            label,
          );
          applyTopicPending("Retirement", s, view, new Map([[id, "0"]]));
        }
        const answers = new Map<string, string>();
        for (const field of fieldsFor("Household", s, view, estimate())) {
          if (field.id === "okSalesClaim") answers.set(field.id, "ordinary");
          if (field.id === "okOtherReceipts" || field.id.startsWith("okReceived-")) answers.set(field.id, "0");
        }
        applyTopicPending("Household", s, view, answers);
        const first = totals();
        assert.equal(s.seniorResidence, undefined);
        assert.ok(first.ok !== null, label);
        complete++;
        if (!seniorOwner) continue;

        // These households take the standard deduction and have no bill-dependent refund.
        assert.ok(first.home !== null, label);
        enter(bill, "5000");
        const second = totals();
        assert.equal(second.home, first.home, label);
        assert.ok(second.ok !== null);
        assert.equal((second.ok - first.ok).toFixed(2), "500.00", label);
        enter("annualPropertyBill", "6750");
        const third = totals();
        assert.equal(third.ok, second.ok, label);
        assert.ok(third.home !== null);
        assert.equal((third.home - first.home).toFixed(2), "250.00", label);
        enter(bill, "");
        assert.equal(totals().ok, null, label);
        separateBills++;
      }
    }
    assert.equal(complete, 30);
    assert.equal(separateBills, 4);
  });
}

test("saved PA and OK bills stay separate from each other and the home relief choice", () => {
  const s = changeHome(defaultUsScenario(), "US-WA");
  s.filingUnit.adults[0].grossAnnualWages = 100000;
  const view = viewSchema.parse({ destination: "US-PA", region: "south-central" });
  const edit = (id: string, value: string) => applyTopicPending("Home", s, view, new Map([[id, value]]));
  edit("annualPropertyBill", "6500");
  edit("relief", "false");
  edit("paComparisonPropertyBill", "4000");
  const saved = () => readUsDraft(new URLSearchParams(usScenarioHash(s).slice(1)));
  const legacy = saved();
  assert.deepEqual(legacy, s);
  const estimate = () => topicEstimate({ scenario: s, destination: "US-PA", chartMembers: ["US-OK"] }, data);
  const before = estimate();
  edit(bill, "0");
  const zero = estimate();
  assert.ok(zero.chart[0].total !== null);
  edit(bill, "3000.25");
  const paid = estimate();
  assert.deepEqual(paid.home, before.home);
  assert.deepEqual(paid.destination, before.destination);
  assert.ok(paid.chart[0].total !== null);
  assert.equal((paid.chart[0].total - zero.chart[0].total).toFixed(2), "3000.25");
  const { home, destination } = topicEstimate({ scenario: s, destination: "US-OK" }, data);
  assert.equal(home.status, "available");
  assert.equal(destination.status, "available");
  assert.equal(home.inputs.propertyReliefAlreadyIncluded, false);
  assert.equal(destination.inputs.propertyReliefAlreadyIncluded, true);
  assert.equal(destination.tax.netYearlyTax, paid.chart[0].total);
  assert.deepEqual(saved(), { ...legacy, okComparisonPropertyBill: 3000.25 });
  const moved = changeHome(s, "US-OK");
  assert.equal(moved.okComparisonPropertyBill, undefined);
  assert.equal(moved.paComparisonPropertyBill, 4000);
  assert.equal(moved.homeOverrides, undefined);
  assert.ok(!fieldsFor("Home", moved, view).some(f => f.id === bill));
  assert.throws(() => parseScenario({ ...moved, okComparisonPropertyBill: 0 }), /Oklahoma comparison bill/);
  assert.throws(
    () => parseScenario({ ...defaultUsScenario(), tenure: "renter", okComparisonPropertyBill: 0 }),
    /Oklahoma comparison bill/,
  );
  applyTopicPending(
    "Home",
    s,
    view,
    new Map([
      ["tenure", "renter"],
      [bill, "invalid"],
    ]),
  );
  assert.equal(s.okComparisonPropertyBill, undefined);
  assert.equal(s.paComparisonPropertyBill, undefined);
  assert.ok(!fieldsFor("Home", s, view).some(f => f.id === bill));
});

test("the home region offers the Oklahoma pension question until a different chart is selected", () => {
  const s = changeHome(defaultUsScenario(), "US-TX");
  const profile = profiles.find(p => p.id === "single-senior-working-pension");
  assert.ok(profile);
  s.filingUnit = structuredClone(profile.filingUnit);
  s.tenure = "renter";
  const id = "okExemptPension-1";
  const visible = (region?: string) =>
    fieldsFor("Retirement", s, viewSchema.parse({ region, destination: "US-WA" })).some(f => f.id === id);
  assert.equal(visible(), true);
  assert.equal(visible("west"), false);

  const estimate = () => topicEstimate({ scenario: s, destination: "US-WA", chartMembers: ["US-OK"] }, data);
  const before = estimate();
  assert.equal(before.chart[0].total, null);
  applyTopicPending("Retirement", s, viewSchema.parse({ destination: "US-WA" }), new Map([[id, "0"]]));
  const after = estimate();
  assert.notEqual(after.chart[0].total, null);
  assert.deepEqual(after.home, before.home);
  assert.deepEqual(after.destination, before.destination);
});
