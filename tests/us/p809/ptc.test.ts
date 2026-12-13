import assert from "node:assert/strict";
import test from "node:test";
import { changeHome, parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { neLaunchPtcPayment } from "../../../src/us/engine/state/ne/ptc.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import golden from "./ptc-golden.json" with { type: "json" };

const year = loadYear(2026);
const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-NE") };
const profiles = loadProfiles(2026).profiles;
function launch(profile = "single", tenure: UsScenario["tenure"] = "owner") {
  const row = profiles.find(p => p.id === profile);
  assert.ok(row);
  return profileScenario(row, tenure, "US-NE");
}
function result(s: UsScenario) {
  return calculateHousehold(s, data).results[0];
}
function matches(s: UsScenario, paid: number, state: number, total: number) {
  const r = result(s);
  assert.equal(r.incomeTax.status, "complete");
  assert.equal(r.tax.status, "complete");
  const ret = r.incomeTax.value.stateTaxes[0];
  assert.equal(ret.refundableCredits.find(c => c.programId === "ne-community-college-credit")?.amount, paid);
  assert.equal(ret.netIncomeTax, state);
  assert.equal(Number(r.tax.netYearlyTax.toFixed(2)), total);
  return r.incomeTax.value;
}

test("Form PTC priced launch returns at both tenures, including both Schedule A itemizers", () => {
  for (const [id, [os, ot, rs, rt]] of Object.entries(golden.returns)) {
    const owner = matches(launch(id), golden.launchPaid, os, ot);
    matches(launch(id, "renter"), 0, rs, rt);
    if (id.includes("itemizing")) {
      assert.equal(owner.elections.federal, "itemized-income-tax");
      assert.equal(owner.estimatedStateLocalIncomeTaxPaid.value, os);
    }
  }
});

test("All fifteen owner fixtures have parcel evidence, including returns blocked by care and senior rules", () => {
  for (const p of profiles) {
    const s = launch(p.id);
    const r = result(s);
    const paid = r.inputs.nePtcQualifiedPaid;
    assert.ok(paid?.status === "available" && paid.origin === "Default");
    assert.equal(paid.value, golden.launchPaid);
    assert.match(paid.evidence.derivation ?? "", /first Lancaster County parcel/);
    if (p.id in golden.returns) continue;
    assert.equal(r.incomeTax.status, "incomplete");
    assert.ok(
      r.incomeTax.gaps.some(
        g => g.path === (p.id.includes("senior") ? "filingUnit.adults.age" : "ne-childcare-parent"),
      ),
    );
  }
  for (const [id, [os, ot, rs, rt]] of Object.entries(golden.noCareReservation)) {
    const owner = launch(id),
      renter = launch(id, "renter");
    owner.filingUnit.neForm7203ReservedAmount = renter.filingUnit.neForm7203ReservedAmount = 0;
    matches(owner, golden.launchPaid, os, ot);
    matches(renter, 0, rs, rt);
  }
});

test("Filed line 2a supersedes the launch parcel, including zero and the complete DOR example", () => {
  for (const { paid, state, total } of golden.claim) {
    const s = launch();
    s.homeOverrides = { home: s.home, year: s.year, nePtcQualifiedPaid: paid };
    matches(parseScenario(s), paid, state, total);
    const away = changeHome(s, "US-IA");
    assert.equal(away.homeOverrides, undefined);
    assert.throws(() => parseScenario({ ...away, homeOverrides: { ...s.homeOverrides, home: away.home } }));
    assert.throws(() => parseScenario({ ...s, tenure: "renter" }));
    assert.throws(() => parseScenario({ ...s, homeOverrides: { ...s.homeOverrides, nePtcQualifiedPaid: -1 } }));
    const comparison = calculateHousehold(away, {
      ...year,
      jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-NE" || j.jurisdiction === away.home),
    });
    const awayPayment = comparison.results.find(j => j.jurisdiction === "US-NE")?.inputs.nePtcQualifiedPaid;
    assert.ok(awayPayment?.status === "available" && awayPayment.origin === "Default");
  }
});

test("Unknown payment reports a linked gap, except when the rounded actual bill is within materiality", () => {
  const s = launch();
  delete s.seniorResidence;
  function expectGap() {
    const r = result(s);
    assert.equal(r.tax.eligibleForRanking, false);
    assert.equal(r.incomeTax.status, "incomplete");
    assert.ok(r.incomeTax.gaps.some(g => g.path === "nePtcQualifiedPaid" && g.reason.includes("/issues/736")));
  }
  expectGap();
  s.seniorResidence = "launch-2026";
  s.household.homeValue = 500000;
  expectGap();
  delete s.household.homeValue;
  s.homeOverrides = { home: s.home, year: s.year, annualPropertyBill: 15.5 };
  expectGap();
  s.homeOverrides.annualPropertyBill = 15.49;
  const r = result(s);
  assert.equal(r.tax.status, "complete");
  const paid = r.inputs.nePtcQualifiedPaid;
  assert.ok(paid?.status === "available" && paid.value === 0);
  const care = launch("hoh-child-care");
  delete care.seniorResidence;
  const incomplete = result(care).incomeTax;
  assert.equal(incomplete.status, "incomplete");
  assert.deepEqual(new Set(incomplete.gaps.map(g => g.path)), new Set(["ne-childcare-parent", "nePtcQualifiedPaid"]));
});

test("Round the qualifying share once at the parcel row, including the exact half dollar", () => {
  // Half the published bill gives half its odd-dollar qualifying payment.
  for (const [bill, expected] of [
    [2879.99, 129],
    [2880, 130],
    [2880.01, 130],
  ]) {
    const p = neLaunchPtcPayment(
      { status: "available", origin: "User-entered", estimated: false, unit: "USD/year", value: bill },
      data.jurisdictions[0].housingCredits,
    );
    assert.ok(p.status === "available");
    assert.equal(p.value, expected);
  }
});
