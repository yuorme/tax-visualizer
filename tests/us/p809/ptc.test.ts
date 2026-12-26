import assert from "node:assert/strict";
import test from "node:test";
import { controlProfiles } from "../../../scripts/us/acceptance/cases.ts";
import { changeHome, parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { neLaunchPtcPayment } from "../../../src/us/engine/state/ne/ptc.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { input as creditInput, entry } from "../p6c-mw/helpers.ts";
import seniors from "../p852/returns.json" with { type: "json" };
import golden from "./ptc-golden.json" with { type: "json" };

const year = loadYear(2026);
const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-NE") };
// Keep the original default parcel and unanswered Form 7203 controls. The
// explicit payments and certificates are exercised in p736/states/NE.
const profiles = controlProfiles().profiles;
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
      assert.equal(owner.estimatedStateLocalIncomeTaxPaid.value, os + golden.launchPaid);
    }
  }
});

test("All fifteen owners have parcel evidence, including seniors and assumed nonclaims", () => {
  for (const p of profiles) {
    const s = launch(p.id);
    const r = result(s);
    const paid = r.inputs.nePtcQualifiedPaid;
    assert.ok(paid?.status === "available" && paid.origin === "Default");
    assert.equal(paid.value, golden.launchPaid);
    assert.match(paid.evidence.derivation ?? "", /Lincoln District 1.*Southeast Community College/);
    if (p.id in golden.returns) continue;
    if (p.id.includes("senior")) {
      const launchCases = seniors["US-NE"].launch;
      const { owner, renter } = launchCases[p.id as keyof typeof launchCases];
      matches(s, golden.launchPaid, owner[0], owner[1]);
      matches(launch(p.id, "renter"), 0, renter[0], renter[1]);
      continue;
    }
    const [state, total] = golden.noCareReservation[p.id as keyof typeof golden.noCareReservation];
    matches(s, golden.launchPaid, state, total);
    assert.equal(r.assumedAnswers?.[0].control, "neReservation");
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
    assert.throws(() =>
      parseScenario({ ...s, tenure: "renter", homeOverrides: { ...s.homeOverrides, annualPropertyBill: 1 } }),
    );
    const former = parseScenario({ ...launch("single", "renter"), homeOverrides: s.homeOverrides });
    const renter = golden.returns.single;
    matches(former, paid, renter[2] - paid, renter[3] - paid);
    assert.throws(() => parseScenario({ ...s, homeOverrides: { ...s.homeOverrides, nePtcQualifiedPaid: -1 } }));
    const comparison = calculateHousehold(away, {
      ...year,
      jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-NE" || j.jurisdiction === away.home),
    });
    const awayPayment = comparison.results.find(j => j.jurisdiction === "US-NE")?.inputs.nePtcQualifiedPaid;
    assert.ok(awayPayment?.status === "available" && awayPayment.origin === "Default");
  }
});

test("Unknown calendar-year payments withhold ranking independently of the current bill", () => {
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
  for (const bill of [0, 15, 15.49, 15.5, 6000]) {
    s.homeOverrides = { home: s.home, year: s.year, annualPropertyBill: bill };
    expectGap();
  }
  const care = launch("hoh-child-care");
  delete care.seniorResidence;
  const incomplete = result(care).incomeTax;
  assert.equal(incomplete.status, "incomplete");
  assert.deepEqual(
    incomplete.gaps.map(g => g.path),
    ["nePtcQualifiedPaid"],
  );
});

test("A prior parcel can supply the entire claim, even with a small current bill", () => {
  const stage = createStateCreditCalculator({ federalData: year.federal });
  const facts = creditInput({
    id: "ne-paid-prior-parcel",
    jurisdiction: "US-NE",
    income: 58328,
    federalTax: 4819,
    tax: 1950,
    taxableIncome: 49478,
    ownerTax: 15,
    expected: {},
    net: 0,
  });
  facts.data = data.jurisdictions[0];
  const blank = stage(facts);
  assert.equal(blank.status, "incomplete");
  assert.ok(blank.gaps.some(g => g.path === "nePtcQualifiedPaid" && g.reason.includes("/issues/736")));
  for (const { bill, paid, state, total } of golden.smallBill) {
    const s = launch();
    s.homeOverrides = { home: s.home, year: s.year, annualPropertyBill: bill, nePtcQualifiedPaid: paid };
    matches(parseScenario(s), paid, state, total);
    facts.jurisdictionInputs.nePtcQualifiedPaid = entry(paid, "USD/year");
    const filed = stage(facts);
    assert.equal(filed.status, "complete");
    assert.equal(filed.value.netIncomeTax, state);
  }
});

test("Round once after allocating bill relief, including the exact half dollar", () => {
  // At the published levies the net rate is 386821/2082855000.
  const ne = data.jurisdictions[0];
  const valuation = ne.housing.medianOwnerValue;
  assert.equal(valuation.status, "available");
  for (const [value, expected] of [
    [279200, 52],
    [1041427499, 193410],
    [1041427500, 193411],
    [1041427501, 193411],
  ]) {
    const p = neLaunchPtcPayment({ ...valuation, value }, ne.housingCredits);
    assert.ok(p.status === "available");
    assert.equal(p.value, expected);
  }
});
