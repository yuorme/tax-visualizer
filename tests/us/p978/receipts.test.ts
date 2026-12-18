import assert from "node:assert/strict";
import test from "node:test";
import { changeHome, parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { publicationCaseSchema } from "../../../src/us/data/schema.ts";
import { calculateHousehold, type HouseholdJurisdictionResult } from "../../../src/us/engine/household.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { applyTopicPending, fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import golden from "./golden.json" with { type: "json" };

const year = loadYear(2026);
const data = {
  ...year,
  jurisdictions: year.jurisdictions.filter(j => ["US-IN", "US-KS", "US-MO"].includes(j.jurisdiction)),
};
const profiles = loadProfiles(2026).profiles;
const view = viewSchema.parse({ topic: "Home", destination: "US-KS" });
const field = "ksFederalEitcReceived";

function profile(id: string) {
  const p = profiles.find(p => p.id === id);
  assert.ok(p);
  return { ...p, caseFacts: undefined };
}

function price(s: UsScenario) {
  const results = calculateHousehold(s, data).results;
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
  signed(price(renter).ks, 0);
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

test("A receipt alone preserves the Kansas senior example parcel and competing refund", () => {
  const s = profileScenario(profile("single-senior-retired"), "owner", "US-IN", "US-KS");
  const before = price(s).ks;
  assert.equal(before.tax.status, "complete");
  s.filingUnit.ksFederalEitcReceived = 7152;
  const after = price(s).ks;
  assert.deepEqual(after.inputs.ksHomestead, { ...before.inputs.ksHomestead, federalEitcReceived: 7152 });
  assert.equal(after.tax.netYearlyTax, before.tax.netYearlyTax);
});
