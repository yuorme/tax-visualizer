import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { profileScenario, resultFindings } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import {
  applyCareDraft,
  careDraftFromScenario,
  syncDependentCareWithFilingUnit,
} from "../../../src/us/ui/topics/care.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { applyTopicPending, FieldError, fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import preview from "../p736/states/ME/evidence.json" with { type: "json" };

const data = loadYear(2026);
const { profiles } = loadProfiles(2026);

function example(id = "hoh-child-care", tenure: UsScenario["tenure"] = "owner", home: UsScenario["home"] = "US-ME") {
  const profile = profiles.find(p => p.id === id);
  const fact = preview.facts.find(f => f.profile === id && f.claim.tenure === tenure);
  assert.ok(profile && fact);
  const s = profileScenario(profile, tenure, home, "US-ME");
  // Until #736 publishes Maine, its four launch statements live in the preview.
  if (!profile.caseFacts?.some(f => f.jurisdiction === "US-ME" && f.tenure === tenure))
    Object.assign(s.filingUnit, structuredClone(fact.claim.filingUnit));
  assert.deepEqual(s.filingUnit.meCareProviderExpenses, fact.claim.filingUnit.meCareProviderExpenses);
  return s;
}

function editor(s: UsScenario, destination: UsScenario["home"] | undefined = s.home === "US-ME" ? undefined : "US-ME") {
  const view = viewSchema.parse({ destination });
  const estimate = topicEstimate({ scenario: s, destination }, data);
  const column = destination ? estimate.destination : estimate.home;
  assert.equal(column.status, "available");
  const fields = fieldsFor("Dependent care", s, view, estimate);
  const field = fields.find(f => f.id === "meStar5");
  return {
    field,
    tax: column.tax,
    enter(raw: string) {
      assert.ok(field?.set && field.alwaysEditable);
      applyTopicPending(
        "Dependent care",
        s,
        view,
        new Map([[field.id, raw]]),
        false,
        estimate.federalLimits,
        estimate.meCare,
      );
      assert.deepEqual(parseScenario(JSON.parse(JSON.stringify(s))).filingUnit, s.filingUnit);
    },
  };
}

// Independent home and Maryland-home worksheets and provider deltas in p1052.md.
for (const [profile, tenure, homeTax, columnTax] of [
  ["hoh-child-care", "owner", -482.0462, 163.8172],
  ["hoh-child-care", "renter", -2961.9971, -3749.6654],
  ["mfj-child-care", "owner", 16282.8432, 16948.5383],
  ["mfj-child-care", "renter", 12954.8923, 12942.0557],
] as const)
  for (const home of ["US-ME", "US-MD"] as const)
    test(`${profile} ${tenure} ${home} home reproduces Maine's total from editor entries`, () => {
      const s = example(profile, tenure, home);
      const unit = s.filingUnit;
      const statement = unit.meCareProviderExpenses;
      assert.ok(statement);
      const expected = editor(s).tax.netYearlyTax;
      assert.ok(expected !== null);
      assert.ok(Math.abs(expected - (home === "US-ME" ? homeTax : columnTax)) < 0.0001, String(expected));
      delete unit.meCareProviderExpenses;
      delete unit.meAdultCareExpenses;
      const draft = careDraftFromScenario(unit);
      applyCareDraft(unit, draft, true);
      assert.equal(editor(s).field, undefined);
      applyCareDraft(unit, draft);
      const missing = editor(s);
      assert.equal(missing.tax.status, "incomplete");
      assert.equal(missing.tax.netYearlyTax, null);
      assert.equal(missing.tax.eligibleForRanking, false);
      assert.equal(missing.field?.entered, false);
      missing.enter("0");
      assert.deepEqual(unit.meCareProviderExpenses, statement);
      assert.equal(editor(s).tax.netYearlyTax, expected);
      assert.equal(editor(s).field?.entry, "0");
      const joint = profile === "mfj-child-care";
      for (const [star5, delta] of [
        [statement.regular / 2, joint ? 263 : 130],
        [statement.regular, joint ? 525 : 259],
      ]) {
        editor(s).enter(String(star5));
        assert.deepEqual(unit.meCareProviderExpenses, { regular: statement.regular - star5, star5 });
        assert.equal(editor(s).tax.netYearlyTax, expected - delta);
      }
      editor(s).enter("");
      assert.equal(unit.meCareProviderExpenses, undefined);
      assert.equal(editor(s).tax.netYearlyTax, null);
    });

function payment(amount: number) {
  const s = example();
  delete s.filingUnit.meCareProviderExpenses;
  const draft = careDraftFromScenario(s.filingUnit);
  draft.rows[0].netExpenses = String(amount);
  applyCareDraft(s.filingUnit, draft);
  return s;
}

test("only a material missing split blocks completeness, including the exact $15 boundary", () => {
  for (const [paid, difference] of [
    [0, 0],
    [150, 15],
    [153, 16],
  ]) {
    const s = payment(paid);
    const blank = editor(s);
    const jurisdictions = data.jurisdictions.filter(j => j.jurisdiction === "US-ME");
    const result = calculateHousehold(s, { ...data, jurisdictions }).results[0];
    const findings = resultFindings(result, {
      filingUnit: s.filingUnit,
      sources: data.sources,
      netRefundPossible: true,
    });
    assert.equal(
      findings.some(f => f.check === "complete" && f.path === "me-child-dependent-care"),
      difference > 15,
    );
    assert.equal(!!blank.field, difference > 15);
    assert.equal(blank.tax.eligibleForRanking, difference <= 15);
    s.filingUnit.meCareProviderExpenses = { regular: paid, star5: 0 };
    const regular = editor(s);
    assert.equal(!!regular.field, difference > 15);
    if (difference <= 15) assert.equal(blank.tax.netYearlyTax, regular.tax.netYearlyTax);
    s.filingUnit.meCareProviderExpenses = { regular: 0, star5: paid };
    assert.equal(Number(regular.tax.netYearlyTax) - Number(editor(s).tax.netYearlyTax), difference);
  }
});

test("an interior split can matter when the largest possible Star 5 payment alone is within $15", () => {
  const s = payment(157);
  const unit = s.filingUnit;
  assert.ok(unit.dependentCare);
  unit.dependentCare.persons[0].netExpenses = [
    { amountPaid: 3, serviceMonth: 1, qualifiedDcFacility: true },
    { amountPaid: 154, serviceMonth: 2, qualifiedDcFacility: false },
  ];
  const missing = editor(s);
  assert.equal(missing.tax.netYearlyTax, null);
  for (const raw of ["-1", "155", "NaN"]) assert.throws(() => missing.enter(raw), FieldError);
  missing.enter("0");
  const regular = editor(s).tax.netYearlyTax;
  editor(s).enter("154");
  assert.equal(editor(s).tax.netYearlyTax, Number(regular) - 15);
  editor(s).enter("153");
  assert.equal(editor(s).tax.netYearlyTax, Number(regular) - 16);
});

test("an itemized return crosses a federal table boundary between the best split and all Star 5", () => {
  const s = example("mfj-child-care");
  s.household.annualMortgageInterest = 35001;
  s.filingUnit.dependentCare = { persons: [{ personId: "child-1", ageAtCare: 2, netExpenses: 185 }] };
  delete s.filingUnit.meCareProviderExpenses;
  const missing = editor(s);
  assert.equal(missing.tax.netYearlyTax, null);
  for (const [star5, expected] of [
    [0, 17416.8432],
    [169, 17400.8432],
    [185, 17405.8432],
  ]) {
    editor(s).enter(String(star5));
    const total = editor(s).tax.netYearlyTax;
    assert.ok(total !== null && Math.abs(total - expected) < 0.0001);
  }
});

test("a different comparison hides Maine, and changed bills or Clear dependent care discard the old split", () => {
  const s = example("hoh-child-care", "owner", "US-MD");
  assert.equal(editor(s, "US-TX").field, undefined);
  const draft = careDraftFromScenario(s.filingUnit);
  applyCareDraft(s.filingUnit, draft);
  assert.equal(editor(s).field?.entry, "0");
  draft.rows[0].netExpenses = "4000";
  applyCareDraft(s.filingUnit, draft);
  assert.equal(s.filingUnit.meCareProviderExpenses, undefined);
  editor(s).enter("500");
  applyCareDraft(s.filingUnit, draft, true);
  assert.equal(s.filingUnit.meCareProviderExpenses, undefined);
  assert.equal(editor(s).field, undefined);
});

test("the split follows qualifying bills only, and disappears when the last recipient leaves", () => {
  const s = example("mfj-child-care");
  const original = structuredClone(s.filingUnit);
  s.filingUnit.dependents[0].monthsInHome = 4;
  syncDependentCareWithFilingUnit(original, s.filingUnit);
  assert.equal(s.filingUnit.meCareProviderExpenses, undefined);
  const current = editor(s);
  assert.throws(() => current.enter("5001"), FieldError);
  current.enter("1000");
  assert.deepEqual(s.filingUnit.meCareProviderExpenses, { regular: 4000, star5: 1000 });
  const previous = structuredClone(s.filingUnit);
  s.filingUnit.dependents = [];
  syncDependentCareWithFilingUnit(previous, s.filingUnit);
  assert.equal(s.filingUnit.meCareProviderExpenses, undefined);
  assert.equal(editor(s).field, undefined);
});
