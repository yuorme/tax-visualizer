import assert from "node:assert/strict";
import test from "node:test";
import { wageEdit } from "../../../scripts/us/test-fixtures/ordinary-edits.ts";
import { household } from "../../../scripts/us/test-fixtures/ordinary-households.ts";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { forWageEditor } from "../../../src/us/engine/household/dependent-answers.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { withheldJurisdictions } from "../../../src/us/publication/load.ts";
import { wageComparison } from "../../../src/us/ui/wages/estimate.ts";
import golden from "./golden.json" with { type: "json" };

// The signed totals and individual lines are derived in p1232.md.
const data = productionYear(2026),
  editor = forWageEditor(data),
  held = withheldJurisdictions(2026);
type State = UsScenario["home"];
function family(
  relationship: string,
  age: number,
  pay = 60000,
  changes: Record<string, boolean | number | string> = {},
) {
  const s = household([pay], [40], []);
  s.tenure = "renter";
  s.household = { annualTaxableSpending: 0, annualMiles: 0, monthlyQualifyingRent: 0 };
  s.filingUnit.adults[0].annualHealthPremium = 0;
  return wageEdit(s, { "relationship-1": relationship, "dependent-age-1": age, ...changes }, 1);
}
function strict(s: UsScenario, state: State) {
  const {
    results: [row],
  } = calculateHousehold(
    { ...s, home: state },
    { ...data, jurisdictions: data.jurisdictions.filter(j => j.jurisdiction === state) },
    { requireExplicitAnswers: true },
  );
  assert.equal(row.incomeTax.status, "incomplete");
  return row.incomeTax.gaps;
}

function couple(pay: number, ages: number[], changes: Record<string, string | number | boolean>) {
  const s = household([pay, 0], [40, 38], ages);
  s.tenure = "renter";
  s.household = { annualTaxableSpending: 0, annualMiles: 0, monthlyQualifyingRent: 0 };
  for (const a of s.filingUnit.adults) a.annualHealthPremium = 0;
  return wageEdit(s, changes);
}

test("filed dependency attestations survive a visitor calculation with income", () => {
  for (const [home, scenario, filed, visitor] of [
    ["US-AR", couple(26000, [17], { "relationship-1": "stepchild", "dependent-income-1": 3000 }), 5, 34],
    ["US-AR", couple(28000, [5, 17], { "relationship-2": "sibling", "dependent-income-2": 9000 }), 0, 289],
    ["US-AL", couple(36000, [24], { "relationship-1": "sibling", "dependent-income-1": 6000 }), 1303, 1253],
  ] as const) {
    const year = { ...data, jurisdictions: data.jurisdictions.filter(j => j.jurisdiction === home) };
    for (const estimate of [false, true, false]) {
      const options = estimate ? { typicalSeniorHomes: [home] } : { requireExplicitAnswers: true };
      const { incomeTax } = calculateHousehold({ ...scenario, home }, year, options).results[0];
      assert.equal(incomeTax.status, "complete");
      assert.equal(incomeTax.value.stateTaxes[0].netIncomeTax, estimate ? visitor : filed);
    }
  }
});

for (const away of [false, true]) {
  const side = away ? "compared" : "home";
  function price(s: UsScenario, state: State) {
    const scenario = { ...s, home: away ? ("US-FL" as const) : state };
    const before = structuredClone(scenario);
    const result = wageComparison({ scenario, destination: away ? state : "US-FL" }, editor, held);
    assert.deepEqual(scenario, before);
    const row = result.states.find(r => r.jurisdiction === state);
    assert.ok(row);
    assert.equal(row.status, "complete", JSON.stringify("questions" in row ? row.questions : []));
    const column = away ? result.destination : result.home;
    assert.equal(column.status, "available");
    assert.equal(column.tax.netYearlyTax, row.netTax);
    return {
      total: row.netTax,
      state: column.tax.lines.find(l => l.id === "state-income")?.amount,
      credit: (id: string) => row.credits.find(c => c.id === id)?.amount ?? 0,
      notes: row.assumedAnswers.map(a => a.note).join(" "),
    };
  }
  test(`Texas federal and payroll, ${side}`, () => {
    assert.equal(
      price(family("stepchild", 5, 25000, { filing: "head-of-household" }), "US-TX").total,
      golden.texasStepchild,
    );
    assert.equal(
      price(family("descendant", 19, 25000, { "fullTimeStudent-1": true }), "US-TX").total,
      golden.texasStudent,
    );
    assert.equal(price(family("child", 5, 60000, { "eligibleSsn-1": false }), "US-TX").total, golden.texasItin);
    assert.equal(price(family("sibling", 24), "US-TX").total, golden.texasOlder);
    assert.equal(
      price(family("other", 70, 60000, { "otherDependentCreditEligible-1": false }), "US-TX").total,
      golden.texasNoClaim,
    );
    const itin = price(family("child", 5, 25000, { "eligibleSsn-1": false }), "US-TX");
    assert.equal(itin.credit("federal-earned-income-credit"), 0);
    assert.equal(itin.credit("federal-child-tax-credit"), 500);
  });
  test(`Alabama sibling since birth and Mississippi supported parent, ${side}`, () => {
    const sibling = family("sibling", 0, 60000, { filing: "head-of-household", "months-1": 3 });
    const al = price(sibling, "US-AL");
    assert.match(al.notes, /brother or sister.*since birth/);
    // Deduct $65 of occupational taxes here. The local zero below crosses a table row.
    assert.equal(al.state, 2463);
    if (!away) {
      sibling.homeOverrides = {
        home: "US-AL",
        year: 2026,
        cityEffectivePercentOfGross: 0,
        countyEffectivePercentOfGross: 0,
      };
      assert.equal(price(sibling, "US-AL").total, golden.alabamaSibling);
    }
    const parent = family("other", 70, 60000, { filing: "head-of-household" });
    assert.equal(price(parent, "US-MS").total, golden.mississippiParent);
  });
  test(`Arkansas tests a single stepchild's income even when the table stays the same, ${side}`, () => {
    for (const income of [undefined, 0, 2999, 3000, 9000]) {
      const s = couple(26000, [17], {
        "relationship-1": "stepchild",
        ...(income !== undefined && { "dependent-income-1": income }),
      });
      const ar = price(s, "US-AR");
      const eligible = (income ?? 0) < 3000;
      assert.equal(ar.credit("federal-earned-income-credit"), 4427);
      assert.equal(ar.state, eligible ? 5 : 34);
      assert.equal(ar.total, eligible ? golden.arkansasStepchildBelowLimit : golden.arkansasStepchildAtLimit);
      assert.equal(ar.notes.includes("Arkansas gross income for dependent 1"), income === undefined);
    }
  });
  test(`Arkansas line 7B tests income before the table and personal credits, ${side}`, () => {
    for (const income of [undefined, 0, 2999, 3000, 9000]) {
      const s = couple(28000, [5, 17], {
        "relationship-2": "sibling",
        ...(income !== undefined && { "dependent-income-2": income }),
      });
      const ar = price(s, "US-AR");
      assert.equal(ar.credit("federal-earned-income-credit"), 7316);
      assert.equal(ar.total, (income ?? 0) < 3000 ? golden.arkansasTwoClaims : golden.arkansasOneClaim);
      assert.equal(ar.notes.includes("gross income for dependent 2"), income === undefined);
    }
    for (const relationship of ["child", "stepchild", "descendant", "foster-child"]) {
      const s = couple(28000, [5, 17], { "relationship-2": relationship, "dependent-income-2": 9000 });
      const ar = price(s, "US-AR");
      assert.equal(ar.credit("federal-earned-income-credit"), 7316);
      assert.equal(ar.total, golden.arkansasOneClaim);
    }
    // Regular schedule at $60k, $1,762 less only the taxpayer's $29.
    const sibling = family("sibling", 17, 60000, { "dependent-income-1": 9000, "eligibleSsn-1": false });
    assert.equal(price(sibling, "US-AR").state, 1733);
    sibling.filingUnit.filingStatus = "head-of-household";
    assert.equal(price(sibling, "US-AR").state, 1733);
    for (const [age, student] of [
      [18, false],
      [19, false],
      [23, true],
      [24, true],
    ] as const) {
      const s = family("stepchild", age, 60000, {
        "dependent-income-1": 3000,
        "fullTimeStudent-1": student,
        "otherDependentCreditEligible-1": true,
      });
      assert.equal(price(s, "US-AR").state, 1733);
    }
  });
  test(`Alabama line 14 allows a supported relative above the federal income limit, ${side}`, () => {
    // Federal ODC consumes $383, leaving no federal subtraction. No Alabama foster exemption.
    const foster = couple(36000, [24], { "relationship-1": "foster-child", "dependent-income-1": 0 });
    assert.equal(price(foster, "US-AL").state, 1323);
    for (const relationship of ["sibling", "other", "foster-child"]) {
      const s = couple(36000, [24], { "relationship-1": relationship, "dependent-income-1": 6000 });
      if (!away)
        s.homeOverrides = {
          home: "US-AL",
          year: 2026,
          cityEffectivePercentOfGross: 0,
          countyEffectivePercentOfGross: 0,
        };
      const al = price(s, "US-AL");
      assert.equal(al.state, relationship === "foster-child" ? 1303 : 1253);
      assert.equal(al.notes.includes("Alabama support exceptions"), relationship !== "foster-child");
      if (!away && relationship === "sibling") assert.equal(al.total, golden.alabamaSupportedSibling);
      s.filingUnit.dependents[0].providedOverHalfOwnSupport = true;
      assert.equal(price(s, "US-AL").state, 1303);
    }
  });
  test(`Arkansas 7B documentation and household membership, ${side}`, () => {
    for (const [s, total] of [
      [family("foster-child", 0, 60000, { "months-1": 3 }), golden.arkansasFoster],
      [family("other", 0, 60000, { "months-1": 3 }), golden.arkansasRelative],
      [family("child", 5, 60000, { "eligibleSsn-1": false }), golden.arkansasItin],
    ] as const) {
      const ar = price(s, "US-AR");
      assert.equal(ar.total, total);
      assert.match(ar.notes, /Arkansas line 7B/);
      if (!s.filingUnit.dependents[0].eligibleSsn) assert.match(ar.notes, /timely ITIN/);
      assert.ok(strict(s, "US-AR").length);
    }
    const pair = household([30000, 0], [40, 38], [5, 9]);
    pair.tenure = "renter";
    for (const a of pair.filingUnit.adults) a.annualHealthPremium = 0;
    const ar = price(wageEdit(pair, { "eligibleSsn-1": false }), "US-AR");
    assert.equal(ar.state, golden.arkansasTwo);
    assert.match(ar.notes, /ITIN/);
  });
  test(`Massachusetts parent, disability and release, ${side}`, () => {
    const s = family("other", 70, 0, { "months-1": 7 });
    const ma = price(s, "US-MA");
    assert.equal(ma.total, golden.massachusettsParent);
    assert.match(ma.notes, /at home at year end/);
    const id = s.filingUnit.dependents[0].id;
    s.filingUnit.maForm1 = { people: { [id]: { memberAtYearEnd: false } } };
    assert.equal(price(s, "US-MA").total, 0);
    s.filingUnit.maForm1 = { people: { [id]: { dependency: "released-to-other-parent" } } };
    assert.equal(price(s, "US-MA").total, 0);
    const disabled = family("sibling", 40, 0, {
      "permanentlyDisabled-1": true,
      "otherDependentCreditEligible-1": true,
    });
    assert.equal(price(disabled, "US-MA").total, 0);
    disabled.filingUnit.maForm1 = { people: { [disabled.filingUnit.dependents[0].id]: { incapableAtYearEnd: true } } };
    assert.equal(price(disabled, "US-MA").total, golden.massachusettsParent);
  });
  test(`South Carolina limits care to the lower earner unless qualifying months are supplied, ${side}`, () => {
    for (const lower of [0, 1000]) {
      const s = wageEdit(household([101000 - lower, lower], [40, 38], [8, 10]), { "relationship-1": "stepchild" });
      for (const a of s.filingUnit.adults) a.annualHealthPremium = 0;
      s.tenure = "renter";
      const u = s.filingUnit;
      u.dependentCare = { persons: u.dependents.map(d => ({ personId: d.id, ageAtCare: d.age, netExpenses: 1000 })) };
      const assumed = price(s, "US-SC");
      assert.equal(assumed.state, lower ? golden.southCarolinaTwo : golden.southCarolinaOne);
      assert.match(assumed.notes, /No deemed earnings/);
      u.dependentCare.deemedEarningsMonths = [];
      const entered = price(s, "US-SC");
      assert.equal(entered.total, assumed.total);
      assert.doesNotMatch(entered.notes, /No deemed earnings/);
    }
  });
  test(`Pennsylvania Schedule SP follows entered kinship, ${side}`, () => {
    const s = family("descendant", 8, 16000);
    const id = s.filingUnit.dependents[0].id;
    const assumed = price(s, "US-PA");
    assert.match(assumed.notes, /Grandchild assumed.*Schedule SP/);
    assert.equal(assumed.state, golden.pennsylvaniaGrandchild);
    assert.ok(strict(s, "US-PA").some(g => g.path === "paDescendantRelationships"));
    s.filingUnit.paDescendantRelationships = { [id]: "grandchild" };
    const confirmed = price(s, "US-PA");
    assert.equal(confirmed.total, assumed.total);
    assert.doesNotMatch(confirmed.notes, /Grandchild assumed/);
    s.filingUnit.paDescendantRelationships[id] = "other-descendant";
    const other = price(s, "US-PA");
    assert.equal(other.state, golden.pennsylvaniaOther);
    assert.doesNotMatch(other.notes, /Grandchild assumed/);
  });
  test(`Maryland RTC-1 child proof only for a positive award, ${side}`, () => {
    const s = family("child", 6, 23000, { "eligibleSsn-1": false });
    s.filingUnit.dependents.push({ ...s.filingUnit.dependents[0], id: "youngest", age: 1 });
    s.household.monthlyQualifyingRent = 1000;
    s.filingUnit.mdRtcEligible = false;
    s.filingUnit.mdRtcIncome = 23000;
    const md = price(s, "US-MD");
    assert.match(md.notes, /ITIN.*Maryland RTC-1 child documentation/);
    assert.equal(md.credit("md-renters-credit"), golden.marylandRent);
    assert.ok(strict(s, "US-MD").some(g => g.reason.includes("ITIN")));
    s.household.monthlyQualifyingRent = 0;
    assert.doesNotMatch(price(s, "US-MD").notes, /ITIN.*Maryland RTC-1 child documentation/);
  });
}
