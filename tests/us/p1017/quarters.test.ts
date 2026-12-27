import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { readUsDraft } from "../../../src/ui/country/us-scenario.ts";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { applyTopicPending, FieldError, fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { wageHash, wholeDollarScenario } from "../../../src/us/ui/wages/draft.ts";
import golden from "./golden.json" with { type: "json" };

let year: ReturnType<typeof productionYear>;
let data: ReturnType<typeof productionYear>;

test.beforeEach(() => {
  year = productionYear(2026);
  data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-NM") };
});

const profiles = loadProfiles(2026).profiles;
const id = "nm-workers-compensation-assessment";
const view = viewSchema.parse({});

function scenario(tenure: UsScenario["tenure"], name = "mfj-two-children") {
  const profile = profiles.find(p => p.id === name);
  assert.ok(profile);
  const s = profileScenario(profile, tenure, "US-NM");
  delete s.nmCoveredQuarters;
  return s;
}

function check(s: UsScenario, assessment: number | null) {
  const { tax } = calculateHousehold(parseScenario(s), data).results[0];
  const line = tax.lines.find(l => l.id === id);
  assert.ok(line);
  assert.equal(tax.eligibleForRanking, assessment !== null);
  if (assessment === null) {
    assert.equal(line.status, "missing");
    assert.match(line.reason, /NM covered quarter-ends/);
    assert.equal(tax.status, "incomplete");
    assert.equal(tax.netYearlyTax, null);
  } else {
    assert.equal(line.amount, assessment);
    assert.equal(tax.status, "complete");
    assert.equal(tax.netYearlyTax, tax.knownTaxSubtotal);
  }
  return tax;
}

for (const tenure of ["owner", "renter"] as const) {
  test(`NM ${tenure} launch coverage follows the sole worker and excludes nonworkers`, () => {
    for (const profile of profiles) {
      const paid = profile.filingUnit.adults.filter(a => a.grossAnnualWages > 0);
      if (paid.length > 1) continue;
      const expected = paid.length ? { [paid[0].id]: 4 } : undefined;
      const s = profileScenario(profile, tenure, "US-NM");
      assert.deepEqual(s.nmCoveredQuarters, expected, profile.id);
      assert.deepEqual(profileScenario(profile, tenure, "US-TX", "US-NM").nmCoveredQuarters, expected, profile.id);
      assert.equal(profileScenario(profile, tenure, "US-TX").nmCoveredQuarters, undefined, profile.id);
      const line = calculateHousehold(s, data).results[0].tax.lines.find(l => l.id === id);
      assert.equal(line?.amount, paid.length ? 9 : 0, profile.id);
    }
  });
  test(`NM ${tenure} launch worksheet assumes four covered dates for each of two earners`, () => {
    const joint = profiles.filter(p => p.filingUnit.adults.filter(a => a.grossAnnualWages > 0).length === 2);
    assert.deepEqual(joint.map(p => p.id).sort(), [
      "mfj-child-care",
      "mfj-high-itemizing",
      "mfj-no-children",
      "mfj-two-children",
    ]);
    for (const profile of joint) {
      const s = profileScenario(profile, tenure, "US-NM");
      const away = profileScenario(profile, tenure, "US-TX", "US-NM");
      assert.deepEqual(s.nmCoveredQuarters, { "adult-1": 4, "adult-2": 4 });
      assert.deepEqual(away.nmCoveredQuarters, s.nmCoveredQuarters);
      assert.equal(profileScenario(profile, tenure, "US-TX").nmCoveredQuarters, undefined);
      const full = check(s, 18);
      delete s.nmCoveredQuarters;
      check(s, 9);
      s.nmCoveredQuarters = { "adult-1": 0, "adult-2": 0 };
      const none = check(s, 0);
      assert.ok(Math.abs(full.knownTaxSubtotal - none.knownTaxSubtotal - 18) < 1e-8);
    }
  });
  for (const row of golden.cases) {
    test(`NM ${tenure} ${row.id} through Household and shared link`, () => {
      const s = scenario(tenure);
      const pending = new Map<string, string>();
      for (const [i, count] of row.quarters.entries())
        pending.set(`nmCoveredQuarters-${i + 1}`, count === null ? "" : String(count));
      applyTopicPending("Household", s, view, pending);
      const draft = readUsDraft(new URLSearchParams(wageHash({ scenario: s, defaults: [] }).slice(1)));
      assert.ok(draft);
      const restored = wholeDollarScenario(draft);
      assert.deepEqual(
        restored.filingUnit.adults.map(a => restored.nmCoveredQuarters?.[a.id] ?? null),
        row.quarters,
      );
      const tax = check(restored, row.assessment);
      const total = golden.beforeAssessment[tenure] + (row.assessment ?? 0);
      assert.ok(Math.abs(tax.knownTaxSubtotal - total) < 0.0001, String(tax.knownTaxSubtotal));
    });
  }
  for (const row of golden.single) {
    test(`NM ${tenure} ${row.id} prices one missing count independently of the health election`, () => {
      const s = scenario(tenure, "single");
      const adult = s.filingUnit.adults[0];
      adult.grossAnnualWages = row.wages;
      adult.annualHealthPremium = row.premium;
      check(s, row.assessment);
      s.nmCoveredQuarters = { [adult.id]: 0 };
      check(s, 0);
      delete s.nmCoveredQuarters;
      adult.healthPremiumTreatment = "after-tax";
      check(s, 9);
    });
  }
}

test("NM comparison shows only paid workers, retains zero and clears to unknown", () => {
  const s = scenario("renter");
  const [first, second] = s.filingUnit.adults;
  first.grossAnnualWages = 0;
  s.nmCoveredQuarters = { [first.id]: 4 };
  second.grossAnnualWages = 100000;
  s.home = "US-TX";
  const compare = viewSchema.parse({ destination: "US-NM" });
  const fields = (v: typeof view) => fieldsFor("Household", s, v).filter(f => f.id.startsWith("nmCoveredQuarters"));
  assert.deepEqual(fields(view), []);
  const [field] = fields(compare);
  assert.deepEqual(
    fields(compare).map(f => f.id),
    ["nmCoveredQuarters-2"],
  );
  assert.match(field.hint ?? "", /last working day/);
  assert.deepEqual(
    field.choices?.map(([value]) => value),
    ["0", "1", "2", "3", "4"],
  );
  assert.ok(field.set);
  field.set("0");
  assert.equal(fields(compare)[0].entry, "0");
  const pair = { ...year, jurisdictions: year.jurisdictions.filter(j => [s.home, "US-NM"].includes(j.jurisdiction)) };
  const price = () => calculateHousehold(s, pair).results;
  const zero = price();
  assert.equal(zero.find(r => r.jurisdiction === "US-NM")?.tax.lines.find(l => l.id === id)?.amount, 0);
  field.set("");
  assert.deepEqual(s.nmCoveredQuarters, { [first.id]: 4 });
  const blank = price();
  assert.equal(blank.find(r => r.jurisdiction === "US-NM")?.tax.lines.find(l => l.id === id)?.amount, 9);
  assert.deepEqual(
    blank.find(r => r.jurisdiction === s.home),
    zero.find(r => r.jurisdiction === s.home),
  );
});

test("NM rejects invalid counts in saved and edited households", () => {
  const s = scenario("owner");
  const field = fieldsFor("Household", s, view).find(f => f.id === "nmCoveredQuarters-1");
  assert.ok(field?.set);
  for (const invalid of [-1, 0.5, 5, Infinity, null, "unknown"]) {
    assert.throws(() => field.set?.(String(invalid)), FieldError);
    assert.throws(() => parseScenario({ ...s, nmCoveredQuarters: { "adult-1": invalid } }), /nmCoveredQuarters/);
  }
});
