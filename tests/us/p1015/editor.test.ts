import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { readUsDraft } from "../../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { applyTopicPending, FieldError, fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { wageHash, wholeDollarScenario } from "../../../src/us/ui/wages/draft.ts";

let data: ReturnType<typeof productionYear>;

test.beforeEach(() => {
  data = productionYear(2026);
});

const profiles = loadProfiles(2026).profiles;
const view = viewSchema.parse({});
const wbf = "or-workers-benefit-fund";
function family(tenure: UsScenario["tenure"], home: UsScenario["home"] = "US-OR") {
  const profile = profiles.find(p => p.id === "mfj-two-children");
  assert.ok(profile);
  const s = profileScenario(profile, tenure, home);
  delete s.orWbfHours;
  return s;
}

function restore(s: UsScenario) {
  const hash = wageHash({ scenario: s, defaults: [] });
  const draft = readUsDraft(new URLSearchParams(hash.slice(1)));
  assert.ok(draft);
  return wholeDollarScenario(draft);
}

// Signed totals before WBF from the independent worksheets in p1015.md and p1203-or.md.
for (const [tenure, subtotal] of [
  ["owner", 20303.5172],
  ["renter", 16244.6032],
] as const) {
  for (const baker of [false, true]) {
    test(`Oregon Household WBF edits, ${tenure}, ${baker ? "Baker" : "statewide"}`, () => {
      let s = family(tenure);
      if (baker)
        s.homeOverrides = {
          home: s.home,
          year: s.year,
          countyEffectivePercentOfGross: 0,
          cityEffectivePercentOfGross: 0,
        };
      function check(expected: number, changes: Record<string, string> = {}) {
        applyTopicPending("Household", s, view, new Map(Object.entries(changes)));
        s = restore(s);
        const { home, chart } = topicEstimate({ scenario: s, chartMembers: ["US-OR"] }, data);
        assert.equal(home.status, "available");
        const { tax } = home;
        const line = tax.lines.find(l => l.id === wbf);
        assert.ok(line);
        assert.equal(tax.eligibleForRanking, true);
        assert.equal(chart[0].total, tax.netYearlyTax);
        const before = subtotal - (baker ? 31.8775 : 0);
        assert.equal(line.status, "estimated");
        assert.equal(line.amount, expected);
        assert.equal(
          Boolean(line.assumption),
          s.filingUnit.adults.some(a => s.orWbfHours?.[a.id] === undefined),
        );
        assert.equal(tax.status, "complete");
        assert.ok(Math.abs(tax.netYearlyTax - before - expected) < 0.0001, String(tax.netYearlyTax));
        assert.equal(tax.knownTaxSubtotal, tax.netYearlyTax);
      }
      check(37.44);
      check(29.52, { "orWbfHours-1": "1200" });
      check(21.6, { "orWbfHours-2": "1200" });
      check(29.52, { "orWbfMethod-1": "untracked-flat" });
      check(37.44, { "orWbfMethod-2": "untracked-flat" });
      check(37.44, { "orWbfMethod-2": "" });
      check(18.72, { "orWbfHours-2": "0" });
      check(29.94, { "orWbfHours-2": "1246.5" });
      assert.deepEqual(s.orWbfHours, { "adult-1": "untracked-flat", "adult-2": 1246.5 });
      check(37.44, { "orWbfHours-2": "" });
      check(37.44, { "orWbfMethod-1": "" });
      assert.equal(s.orWbfHours, undefined);
    });
  }
}

test("Oregon annual hours tooltip limits extra hours to tracked work", () => {
  const hint = fieldsFor("Household", family("owner"), view).find(f => f.id === "orWbfHours-1")?.hint;
  assert.ok(hint);
  assert.match(hint, /For tracked hours, include overtime, orientation, required training and paid travel/);
  assert.match(hint, /For flat reporting, enter your employer’s annual total without adding hours/);
});

test("Oregon comparison matches IDs, ignores nonworkers and leaves home unchanged", () => {
  const s = family("owner", "US-TX");
  const [first, second] = s.filingUnit.adults;
  first.id = "unpaid";
  second.id = "paid";
  first.grossAnnualWages = 0;
  s.orWbfHours = { unpaid: 1200 };
  const destination = "US-OR";
  const compare = viewSchema.parse({ destination });
  const ids = (v: typeof view) =>
    fieldsFor("Household", s, v)
      .filter(f => f.id.startsWith("orWbf"))
      .map(f => f.id);
  assert.deepEqual(ids(view), []);
  assert.deepEqual(ids(compare), ["orWbfMethod-2", "orWbfHours-2"]);
  const before = topicEstimate({ scenario: s, destination }, data);
  assert.equal(before.destination.status, "available");
  const assumed = before.destination.tax.lines.find(l => l.id === wbf);
  assert.equal(assumed?.status, "estimated");
  assert.equal(assumed.amount, 18.72);
  assert.match(assumed.assumption ?? "", /earner 2 \(2,080 hours/);
  applyTopicPending("Household", s, compare, new Map([["orWbfHours-2", "29.5"]]));
  assert.equal(s.orWbfHours.paid, 29.5);
  const after = topicEstimate({ scenario: restore(s), destination }, data);
  assert.deepEqual(after.home, before.home);
  assert.equal(after.destination.status, "available");
  assert.equal(after.destination.tax.lines.find(l => l.id === wbf)?.amount, 0.27);
});

test("Reject invalid hours and retain pay-period links until the method changes", () => {
  const s = family("owner");
  s.orWbfHours = { "adult-1": [15, 15, 29.5, 39.25] };
  const fields = fieldsFor("Household", s, view);
  assert.equal(fields.find(f => f.id === "orWbfMethod-1")?.entry, "periods");
  assert.ok(!fields.some(f => f.id === "orWbfHours-1"));
  const hours = fields.find(f => f.id === "orWbfHours-2");
  assert.ok(hours?.set);
  for (const raw of ["-1", "NaN", "Infinity", "1e999", "0x10", "1.2.3"])
    assert.throws(() => hours.set?.(raw), FieldError);
  hours.set(".125");
  assert.deepEqual(restore(s).orWbfHours, { "adult-1": [15, 15, 29.5, 39.25], "adult-2": 0.125 });
  fields.find(f => f.id === "orWbfMethod-1")?.set?.("");
  assert.deepEqual(s.orWbfHours, { "adult-2": 0.125 });
});
