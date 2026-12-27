import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { changeHome, parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { publicationCaseSchema } from "../../../src/us/data/schema.ts";
import {
  calculateHousehold,
  type HouseholdJurisdictionResult,
  type HouseholdOptions,
} from "../../../src/us/engine/household.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { applyTopicPending, fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import senior from "../p852/returns.json" with { type: "json" };
import golden from "./golden.json" with { type: "json" };

let year: ReturnType<typeof productionYear>;
let data: ReturnType<typeof productionYear>;

test.beforeEach(() => {
  year = productionYear(2026);
  data = {
    ...year,
    jurisdictions: year.jurisdictions.filter(j => ["US-IN", "US-KS", "US-MO"].includes(j.jurisdiction)),
  };
});

const profiles = loadProfiles(2026).profiles;
const view = viewSchema.parse({ topic: "Home", destination: "US-KS" });
const field = "ksFederalEitcReceived";

function profile(id: string) {
  const p = profiles.find(p => p.id === id);
  assert.ok(p);
  return { ...p, caseFacts: undefined };
}

function price(s: UsScenario, options?: HouseholdOptions, states: typeof year = data) {
  const results = calculateHousehold(s, states, options).results;
  const ks = results.find(r => r.jurisdiction === "US-KS");
  assert.ok(ks);
  return { ks, others: results.filter(r => r !== ks) };
}

function signed(r: HouseholdJurisdictionResult, refund: number) {
  assert.equal(r.incomeTax.status, "complete");
  const credits = r.incomeTax.value.stateTaxes.flatMap(t => t.refundableCredits);
  assert.equal(credits.find(c => c.programId === "ks-homestead-deferred")?.amount, refund);
  assert.equal(r.tax.status, "complete");
  return r.tax.netYearlyTax;
}

function missing(s: UsScenario) {
  const { ks, others } = price(s);
  assert.equal(ks.tax.netYearlyTax, null);
  assert.equal(ks.incomeTax.status, "incomplete");
  assert.ok(ks.incomeTax.gaps.some(g => g.path === "ksHomestead.federalEitcReceived"));
  return others;
}

for (const { profile: id, received, refund, signedHome } of golden) {
  test(`${id} with $${received} received on the Kansas return and Indiana comparison`, () => {
    const base = profile(id);
    const staged = {
      ...base,
      caseFacts: [
        publicationCaseSchema.parse({
          jurisdiction: "US-KS",
          tenure: "owner",
          filingUnit: { ksFederalEitcReceived: received },
        }),
      ],
    };
    const home = profileScenario(staged, "owner", "US-KS");
    assert.equal(signed(price(home).ks, refund).toFixed(2), signedHome.toFixed(2));
    const column = profileScenario(staged, "owner", "US-IN", "US-KS");
    const result = price(column);
    assert.deepEqual(result.ks.inputs.ksHomestead, { federalEitcReceived: received });
    const total = signed(result.ks, refund);
    const edited = profileScenario(base, "owner", "US-IN", "US-KS");
    assert.deepEqual(result.others, missing(edited));
    const write = (text: string) => applyTopicPending("Home", edited, view, new Map([[field, text]]));
    write(String(received));
    assert.deepEqual(parseScenario(JSON.parse(JSON.stringify(edited))), column);
    // Indiana defaults differ. Measure the signed Kansas change against the first ineligible dollar.
    const wages = edited.filingUnit.adults.reduce((sum, a) => sum + a.grossAnnualWages, 0);
    write(String(44432 - (wages - 7471)));
    const over = signed(price(edited).ks, 0);
    assert.ok(Math.abs(over - total - refund) < 0.000001);
    write("");
    missing(edited);
  });
}

test("Only the receipt from a Kansas home fixture follows the owner into the comparison", () => {
  const p = profile("hoh-eitc-two-children");
  const staged = {
    ...p,
    caseFacts: [
      publicationCaseSchema.parse({
        jurisdiction: "US-KS",
        tenure: "owner",
        homeOverrides: {
          home: "US-KS",
          year: 2026,
          annualPropertyBill: 2500,
          ksRefundAdvance: 200,
          ksPriorYearRefundAwarded: true,
          ksHomestead: { federalEitcReceived: 7152, eligibleGeneralPropertyTax: 100, wagesOrKansasAgi: 0 },
        },
      }),
    ],
  };
  const column = profileScenario(staged, "owner", "US-IN", "US-KS");
  assert.equal(column.homeOverrides, undefined);
  const { ks } = price(column);
  assert.deepEqual(ks.inputs.ksHomestead, { federalEitcReceived: 7152 });
  signed(ks, 140);
  assert.equal(profileScenario(staged, "owner", "US-IN", "US-MO").filingUnit.ksFederalEitcReceived, undefined);
  assert.equal(profileScenario(staged, "renter", "US-IN", "US-KS").filingUnit.ksFederalEitcReceived, undefined);
});

test("Only a current-year options receipt or projected Kansas zero overrides a saved receipt", () => {
  const p = profile("hoh-eitc-two-children");
  p.filingUnit = { ...p.filingUnit, ksFederalEitcReceived: 7152 };
  const column = profileScenario(p, "owner", "US-IN", "US-KS");
  const zero = { federalEitcReceived: 0 };
  const options = (year: number) => ({ ksHomestead: { year: year as UsScenario["year"], claim: zero } });
  const saved = signed(price(column, options(2025)).ks, 140);
  const filed = signed(price(column, options(2026)).ks, 385);
  assert.ok(Math.abs(saved - filed - 245) < 0.000001);
  const staged = {
    ...p,
    caseFacts: [
      publicationCaseSchema.parse({
        jurisdiction: "US-KS",
        tenure: "owner",
        homeOverrides: { home: "US-KS", year: 2026, ksHomestead: zero },
      }),
    ],
  };
  const projected = profileScenario(staged, "owner", "US-IN", "US-KS");
  assert.equal(projected.filingUnit.ksFederalEitcReceived, 0);
  assert.equal(signed(price(projected).ks, 385), filed);
});

test("A filed line wins over a saved amount until corrected or cleared in the Kansas editor", () => {
  const home = profileScenario(profile("hoh-eitc-two-children"), "owner", "US-KS");
  home.filingUnit.ksFederalEitcReceived = 7152;
  home.homeOverrides = { home: home.home, year: home.year, ksHomestead: { federalEitcReceived: 0 } };
  signed(price(home).ks, 385);
  const local = viewSchema.parse({});
  signed(price(changeHome(home, "US-IN")).ks, 385);
  const cleared = structuredClone(home);
  applyTopicPending("Home", cleared, local, new Map([["annualPropertyBill", ""]]));
  signed(price(cleared).ks, 385);
  const renter = structuredClone(home);
  applyTopicPending("Home", renter, local, new Map([["tenure", "renter"]]));
  assert.ok(!fieldsFor("Home", renter, local).some(f => f.id === field));
  const rented = price(renter).ks;
  assert.equal(rented.inputs.ksHomestead, undefined);
  signed(rented, 0);
  applyTopicPending("Home", renter, local, new Map([["tenure", "owner"]]));
  signed(price(renter).ks, 385);
  const entry = () => fieldsFor("Home", home, local).find(f => f.id === field);
  assert.equal(entry()?.entry, "0");
  applyTopicPending("Home", home, local, new Map([[field, "7152"]]));
  signed(price(home).ks, 140);
  const away = changeHome(home, "US-IN");
  signed(price(away).ks, 140);
  assert.ok(!fieldsFor("Home", away, local).some(f => f.id === field));
  applyTopicPending("Home", home, local, new Map([[field, ""]]));
  missing(home);
  assert.throws(() => applyTopicPending("Home", home, local, new Map([[field, "-1"]])));
});

function seniorOwner(home: "US-KS" | "US-IN") {
  const s = profileScenario(profile("single-senior-retired"), "owner", home, "US-KS");
  s.filingUnit.adults = [
    { id: "adult-1", age: 66, eligibleSsn: true, grossAnnualWages: 41430, annualHealthPremium: 0 },
  ];
  return s;
}

function missingSeniorReceipt(ks: HouseholdJurisdictionResult) {
  assert.equal(ks.tax.netYearlyTax, null);
  assert.equal(ks.incomeTax.status, "incomplete");
  assert.ok(ks.incomeTax.gaps.some(g => g.reason.includes("EITC")));
}

test("Empty Kansas claims leave the senior parcel intact, including a saved zero receipt", () => {
  const s = seniorOwner("US-KS");
  s.homeOverrides = { home: s.home, year: s.year, ksHomestead: {} };
  missingSeniorReceipt(price(s).ks);
  s.filingUnit.ksFederalEitcReceived = 0;
  assert.equal(signed(price(s).ks, 35).toFixed(2), "10636.44");
  const options = { ksHomestead: { year: s.year, claim: { federalEitcReceived: 3002 } } };
  assert.equal(signed(price(s, options).ks, 0).toFixed(2), "10671.44");
});

test("Kansas refund history reaches the refund calculation without replacing the senior parcel", () => {
  const s = seniorOwner("US-KS");
  const parcel = price(s).ks.inputs.ksHomestead;
  for (const answer of [false, true]) {
    for (const history of [
      { priorYearRefundReceived: answer },
      { priorYearRefundAwarded: answer },
      { priorYearRefundAwarded: answer, priorYearRefundReceived: false },
    ]) {
      s.homeOverrides = { home: s.home, year: s.year, ksHomestead: history };
      delete s.filingUnit.ksFederalEitcReceived;
      const blank = price(s).ks;
      missingSeniorReceipt(blank);
      assert.deepEqual(blank.inputs.ksHomestead, { ...parcel, ...history });
      s.filingUnit.ksFederalEitcReceived = 0;
      assert.equal(signed(price(s).ks, 35).toFixed(2), "10636.44");
      s.filingUnit.ksFederalEitcReceived = 3002;
      assert.equal(signed(price(s).ks, 0).toFixed(2), "10671.44");
    }
    s.homeOverrides = { home: s.home, year: s.year, ksPriorYearRefundAwarded: answer };
    s.filingUnit.ksFederalEitcReceived = 3002;
    const { ks } = price(s);
    assert.equal(ks.inputs.ksHomestead?.priorYearRefundAwarded, answer);
    assert.equal(ks.inputs.ksHomestead?.eligibleGeneralPropertyTax, 3000);
    assert.equal(signed(ks, 0).toFixed(2), "10671.44");
  }
});

test("Kansas refund history stays home when Indiana supplies the comparison defaults", () => {
  const s = seniorOwner("US-IN");
  s.filingUnit.ksFederalEitcReceived = 0;
  const history = { priorYearRefundAwarded: true, priorYearRefundReceived: false };
  const baseline = price(s);
  assert.deepEqual(price(s, { ksHomestead: { year: s.year, claim: history } }), baseline);
  assert.equal(signed(baseline.ks, 35).toFixed(2), "10560.26");
  const claim = { ...history, federalEitcReceived: 3002 };
  const { ks } = price(s, { ksHomestead: { year: s.year, claim } });
  assert.deepEqual(ks.inputs.ksHomestead, { ...baseline.ks.inputs.ksHomestead, federalEitcReceived: 3002 });
  assert.equal(signed(ks, 0).toFixed(2), "10595.26");
});

test("Editing a Kansas receipt preserves personal parcel facts, including zero and false", () => {
  const s = seniorOwner("US-KS");
  const facts = { timelyPaidTax: 0, svrBaseYear: false } as const;
  s.homeOverrides = { home: s.home, year: s.year, ksHomestead: { ...facts, federalEitcReceived: 3002 } };
  applyTopicPending("Home", s, view, new Map([[field, ""]]));
  assert.deepEqual(s.homeOverrides.ksHomestead, facts);
  const { inputs } = price(s).ks;
  assert.deepEqual(inputs.ksHomestead, facts);
  assert.ok(!inputs.seniorLaunchParcel);
});

for (const home of ["US-KS", "US-IN"] as const) {
  test(`A legacy receipt survives reload and edits without replacing the senior parcel with ${home} home`, () => {
    const legacy = seniorOwner("US-KS");
    legacy.homeOverrides = { home: legacy.home, year: legacy.year, ksHomestead: { federalEitcReceived: 3002 } };
    const s = changeHome(legacy, home);
    const editor = home === "US-KS" ? viewSchema.parse({}) : view;
    const [zero, over] = home === "US-KS" ? ["10636.44", "10671.44"] : ["10560.26", "10595.26"];
    const baseline = price(seniorOwner(home), undefined, year).others;
    const check = (expected?: string, refund = 0) => {
      const saved = parseScenario(JSON.parse(JSON.stringify(s)));
      const { ks, others } = price(saved, undefined, year);
      assert.deepEqual(others, baseline);
      assert.equal(ks.inputs.seniorLaunchParcel, true);
      assert.equal(ks.inputs.ksHomestead?.eligibleGeneralPropertyTax, 3000);
      if (expected === undefined) missingSeniorReceipt(ks);
      else assert.equal(signed(ks, refund).toFixed(2), expected);
    };
    check(over);
    for (const received of [0, 3002]) {
      applyTopicPending("Home", s, editor, new Map([[field, ""]]));
      assert.equal(s.homeOverrides?.ksHomestead, undefined);
      check();
      applyTopicPending("Home", s, editor, new Map([[field, String(received)]]));
      assert.equal(s.homeOverrides?.ksHomestead, undefined);
      if (received === 0) check(zero, 35);
      else check(over);
    }
  });

  test(`Clearing a material receipt preserves the senior parcel with ${home} home`, () => {
    const s = seniorOwner(home);
    const editor = home === "US-KS" ? viewSchema.parse({}) : view;
    const edit = (text: string) => {
      applyTopicPending("Home", s, editor, new Map([[field, text]]));
      return price(parseScenario(JSON.parse(JSON.stringify(s)))).ks;
    };
    const [, lastBand, ineligible] = senior["US-KS"].refunds;
    const over = edit("3002");
    const total = signed(over, ineligible);
    assert.equal(over.inputs.seniorLaunchParcel, true);
    assert.equal(over.inputs.ksHomestead?.eligibleGeneralPropertyTax, 3000);
    const cleared = edit("");
    missingSeniorReceipt(cleared);
    const parcel = { ...over.inputs.ksHomestead };
    delete parcel.federalEitcReceived;
    assert.deepEqual(cleared.inputs.ksHomestead, parcel);
    assert.deepEqual(cleared.inputs.annualOwnerTax, over.inputs.annualOwnerTax);
    assert.doesNotMatch(JSON.stringify(cleared.inputs.annualOwnerTax), /EITC receipts/);
    if (home === "US-KS") {
      const bill = fieldsFor("Home", s, editor).find(f => f.id === "annualPropertyBill");
      assert.ok(bill?.hint);
      assert.match(bill.hint, /timely general bill/);
      assert.doesNotMatch(bill.hint, /EITC receipts/);
    }
    assert.ok(Math.abs(total - signed(edit("0"), lastBand) - 35) < 0.000001);
    assert.ok(Math.abs(total - signed(edit("3001"), lastBand) - 35) < 0.000001);
  });
}

test("A receipt alone preserves the Kansas senior example parcel and competing refund", () => {
  const s = profileScenario(profile("single-senior-retired"), "owner", "US-IN", "US-KS");
  const before = price(s).ks;
  assert.equal(before.tax.status, "complete");
  s.filingUnit.ksFederalEitcReceived = 7152;
  const after = price(s).ks;
  assert.deepEqual(after.inputs.ksHomestead, { ...before.inputs.ksHomestead, federalEitcReceived: 7152 });
  assert.equal(after.tax.netYearlyTax, before.tax.netYearlyTax);
});
