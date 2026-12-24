import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { profileScenario, resultFindings } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { applyTopicPending, FieldError, fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";

const data = loadYear(2026);
const { profiles } = loadProfiles(2026);
const manchester = data.nhDp8Towns?.find(t => t.id === "manchester");

function ownerProfile(id: string, home: UsScenario["home"] = "US-NH") {
  const profile = profiles.find(p => p.id === id);
  assert.ok(profile, `missing profile ${id}`);
  return profileScenario(profile, "owner", home, home === "US-NH" ? undefined : "US-NH");
}

function editor(
  s: UsScenario,
  destination: UsScenario["home"] | undefined = s.home === "US-NH" ? undefined : "US-NH",
  yearData = data,
) {
  const view = viewSchema.parse({ topic: "Home", destination });
  const estimate = topicEstimate({ scenario: s, destination }, yearData);
  const column = destination ? estimate.destination : estimate.home;
  assert.equal(column.status, "available");
  const fields = fieldsFor("Home", s, view, estimate);
  const byId = (id: string) => fields.find(f => f.id === id);
  return {
    estimate,
    tax: column.tax,
    town: byId("nhDp8Town"),
    rates: byId("nhDp8Rates"),
    assessment: byId("nhDp8Assessment"),
    share: byId("nhDp8Share"),
    enter(entries: Record<string, string>) {
      applyTopicPending(
        "Home",
        s,
        view,
        new Map(Object.entries(entries)),
        false,
        estimate.federalLimits,
        estimate.meCare,
        estimate.nhDp8,
      );
      assert.deepEqual(parseScenario(JSON.parse(JSON.stringify(s))).nhHomesteadRelief, s.nhHomesteadRelief);
    },
  };
}

test("NH DP-8 town lookup loads Manchester 2026 from data/us/2026/local/nh/dp8.yaml", () => {
  assert.ok(manchester);
  assert.equal(manchester.label, "Manchester");
  assert.equal(manchester.equalizationRatio, 0.99);
  assert.equal(manchester.stateEducationTaxPerThousand, 0.99);
  assert.equal(manchester.estimated, true);
});

// Independent DP-8 amounts from p732.md for all four below-cap working-age launch owners.
for (const [id, lowRebate, fullRebate] of [
  ["single-eitc", 48.22, 215.62],
  ["hoh-eitc-two-children", 48.22, 215.62],
  ["hoh-child-care", 28.93, 129.37],
  ["mfj-eitc-two-children", 48.22, 215.62],
] as const) {
  for (const home of ["US-NH", "US-MA"] as const) {
    test(`${id} (${home} home) reproduces NH DP-8 profile totals from editor entries`, () => {
      const s = ownerProfile(id, home);
      const blank = editor(s);
      assert.equal(blank.tax.status, "incomplete");
      assert.equal(blank.tax.netYearlyTax, null);
      assert.equal(blank.tax.eligibleForRanking, false);
      assert.ok(blank.town?.alwaysEditable && blank.assessment?.alwaysEditable && blank.share?.alwaysEditable);
      assert.equal(blank.rates, undefined);

      // Selecting Manchester supplies both equalizationRatio and stateEducationTaxPerThousand.
      blank.enter({ nhDp8Town: "manchester" });
      assert.deepEqual(s.nhHomesteadRelief, {
        town: "manchester",
        equalizationRatio: 0.99,
        stateEducationTaxPerThousand: 0.99,
      });
      const withTown = editor(s);
      assert.equal(withTown.tax.status, "incomplete");
      assert.equal(withTown.rates?.effective, "Ratio 0.99 · $0.99/$1,000");

      // Enter net assessed value and 100% share, then 10% share, and match engine totals exactly.
      withTown.enter({ nhDp8Assessment: "487100", nhDp8Share: "100" });
      const full = editor(s);
      assert.equal(full.tax.status, "complete");
      assert.equal(full.tax.eligibleForRanking, true);
      assert.ok(full.tax.netYearlyTax !== null);

      const baseline = ownerProfile(id, home);
      const nhOnly = {
        ...data,
        jurisdictions: data.jurisdictions.filter(j => j.jurisdiction === home || j.jurisdiction === "US-NH"),
      };
      const engineTotal = (share: number) => {
        const copy = structuredClone(baseline);
        if (home === "US-NH") {
          copy.homeOverrides = {
            ...copy.homeOverrides,
            home: "US-NH",
            year: copy.year,
            nhHomesteadRelief: {
              assessedValueAfterExemptions: 487100,
              qualifyingHomesteadPercent: share,
              equalizationRatio: 0.99,
              stateEducationTaxPerThousand: 0.99,
            },
          };
        } else {
          copy.nhHomesteadRelief = {
            assessedValueAfterExemptions: 487100,
            qualifyingHomesteadPercent: share,
            equalizationRatio: 0.99,
            stateEducationTaxPerThousand: 0.99,
          };
        }
        const row = calculateHousehold(copy, nhOnly).results.find(r => r.jurisdiction === "US-NH");
        assert.ok(row?.tax.netYearlyTax !== null && row?.tax.netYearlyTax !== undefined);
        return row.tax.netYearlyTax;
      };

      assert.equal(full.tax.netYearlyTax, engineTotal(100));

      full.enter({ nhDp8Share: "10" });
      const low = editor(s);
      assert.equal(low.tax.status, "complete");
      assert.equal(low.tax.netYearlyTax, engineTotal(10));
      assert.ok(
        Math.abs(Number(low.tax.netYearlyTax) - Number(full.tax.netYearlyTax) - (fullRebate - lowRebate)) < 1e-6,
      );

      // Non-NH comparison column hides NH DP-8 fields and stays unaffected.
      if (home === "US-MA") {
        const away = editor(s, "US-TX");
        assert.equal(away.town, undefined);
        assert.equal(away.assessment, undefined);
        assert.equal(away.share, undefined);
      }
    });
  }
}

test("missing material inputs stay incomplete while immaterial ones complete, including $15.00 vs $15.01", () => {
  // Single 100% band (single-eitc, AGI $13,328): Manchester R=0.99, E=0.99.
  // $15,156 * 0.99 / 1000 = $15.00444 -> $15.00 (complete); $15,157 -> $15.00543 -> $15.01 (incomplete).
  for (const [id, assessment, material] of [
    ["single-eitc", 15156, false],
    ["single-eitc", 15157, true],
    // HoH 60% band (hoh-child-care, AGI $34,529): $25,252 -> $25.00 * 60% = $15.00; $25,268 -> $25.02 * 60% = $15.01.
    ["hoh-child-care", 25252, false],
    ["hoh-child-care", 25268, true],
  ] as const) {
    const s = ownerProfile(id, "US-NH");
    editor(s).enter({ nhDp8Town: "manchester", nhDp8Assessment: String(assessment) });
    const current = editor(s);
    const nhOnly = { ...data, jurisdictions: data.jurisdictions.filter(j => j.jurisdiction === "US-NH") };
    const result = calculateHousehold(s, nhOnly).results[0];
    const findings = resultFindings(result, {
      filingUnit: s.filingUnit,
      sources: data.sources,
      netRefundPossible: true,
    });
    assert.equal(
      findings.some(f => f.check === "complete" && f.path === "nh-low-moderate-property-relief"),
      material,
    );
    assert.equal(current.tax.eligibleForRanking, !material);
    assert.equal(current.tax.status, material ? "incomplete" : "complete");
    // Fields stay visible so the user can still finish typing or enter a share.
    assert.ok(current.share);
    assert.equal(current.share.emptyOrigin, material ? "Required" : "Optional");
    assert.match(current.share.hint ?? "", /at most \$15/);

    // Entering 100% share resolves the material case with the exact $15.01 rebate.
    if (material) {
      const zeroCopy = structuredClone(s);
      editor(zeroCopy).enter({ nhDp8Share: "0" });
      const zeroTax = editor(zeroCopy).tax.netYearlyTax;
      assert.ok(zeroTax !== null);
      current.enter({ nhDp8Share: "100" });
      const fullTax = editor(s).tax.netYearlyTax;
      assert.ok(fullTax !== null);
      assert.equal(Number((zeroTax - fullTax).toFixed(2)), 15.01);
    }
  }

  // Explicit zero net assessment or zero qualifying share completes even without a town.
  for (const entry of [{ nhDp8Assessment: "0" }, { nhDp8Share: "0" }] as Record<string, string>[]) {
    const s = ownerProfile("single-eitc", "US-NH");
    editor(s).enter(entry);
    const done = editor(s);
    assert.equal(done.tax.status, "complete");
    assert.equal(done.tax.eligibleForRanking, true);
  }
});

test("clearing town, switching to renter, over-cap income, and stale links recover cleanly", () => {
  // 1. Clearing town removes stale equalizationRatio and stateEducationTaxPerThousand.
  const s = ownerProfile("single-eitc", "US-NH");
  editor(s).enter({ nhDp8Town: "manchester", nhDp8Assessment: "487100", nhDp8Share: "100" });
  editor(s).enter({ nhDp8Town: "" });
  assert.deepEqual(s.nhHomesteadRelief, {
    assessedValueAfterExemptions: 487100,
    qualifyingHomesteadPercent: 100,
  });
  assert.equal(editor(s).tax.status, "incomplete");
  assert.equal(editor(s).rates, undefined);

  // 2. Switching to renter clears nhHomesteadRelief even with an invalid pending DP-8 entry.
  editor(s).enter({ nhDp8Town: "manchester" });
  editor(s).enter({ tenure: "renter", nhDp8Share: "999" });
  assert.equal(s.tenure, "renter");
  assert.equal(s.nhHomesteadRelief, undefined);
  assert.equal(editor(s).town, undefined);

  // 3. Raising income above the DP-8 cap hides fields and flags stale values for clearing.
  const overCap = ownerProfile("single-eitc", "US-NH");
  editor(overCap).enter({ nhDp8Town: "manchester", nhDp8Assessment: "487100", nhDp8Share: "100" });
  overCap.filingUnit.adults[0].grossAnnualWages = 50000;
  const recovered = editor(overCap);
  assert.equal(recovered.estimate.clearStaleNhDp8, true);
  assert.equal(recovered.town, undefined);
  assert.equal(recovered.tax.status, "complete");

  // 4. Saved renter link with stale nhHomesteadRelief recovers cleanly.
  const staleRenter = ownerProfile("single-eitc", "US-NH");
  staleRenter.tenure = "renter";
  staleRenter.nhHomesteadRelief = {
    town: "manchester",
    assessedValueAfterExemptions: 487100,
    qualifyingHomesteadPercent: 100,
    equalizationRatio: 0.99,
    stateEducationTaxPerThousand: 0.99,
  };
  const renterRecovered = editor(staleRenter);
  assert.equal(renterRecovered.estimate.clearStaleNhDp8, true);
  assert.equal(renterRecovered.town, undefined);
  assert.equal(renterRecovered.tax.status, "complete");

  // 5. Senior launch example hides DP-8 until replaced; clearing a personal bill preserves the parcel and bill gap.
  const senior = ownerProfile("single-senior-retired", "US-NH");
  const launchView = editor(senior);
  assert.equal(launchView.town, undefined);
  assert.equal(launchView.tax.status, "complete");
  assert.equal(Number(launchView.tax.netYearlyTax?.toFixed(2)), 2402.81);

  // Personal senior parcel with bill $1,500 vs $2,500 ($1,000 spread). Clearing the bill must keep the parcel & hold.
  const seniorPersonal = ownerProfile("single-senior-retired", "US-NH");
  seniorPersonal.homeOverrides = { home: "US-NH", year: 2026, annualPropertyBill: 1500 };
  editor(seniorPersonal).enter({ nhDp8Town: "manchester", nhDp8Assessment: "487100", nhDp8Share: "100" });
  const bill1500 = editor(seniorPersonal).tax.netYearlyTax;
  assert.equal(Number(bill1500?.toFixed(2)), 1560.52);
  seniorPersonal.homeOverrides.annualPropertyBill = 2500;
  const bill2500 = editor(seniorPersonal).tax.netYearlyTax;
  assert.equal(Number(bill2500?.toFixed(2)), 2560.52);
  // Clear annualPropertyBill: parcel stays, no silent revert to $2,402.81 launch example.
  delete seniorPersonal.homeOverrides;
  const billCleared = editor(seniorPersonal);
  assert.equal(billCleared.estimate.clearStaleNhDp8, false);
  assert.equal(billCleared.tax.status, "incomplete");
  assert.equal(billCleared.tax.netYearlyTax, null);
  assert.ok(billCleared.town && billCleared.assessment && billCleared.share);
  // Raising wages to $50,000 and returning to $0 (including after reload) must keep the parcel & bill gap.
  seniorPersonal.filingUnit.adults[0].grossAnnualWages = 50000;
  const overCapSenior = editor(seniorPersonal);
  assert.equal(overCapSenior.estimate.clearStaleNhDp8, false);
  assert.equal(overCapSenior.tax.status, "incomplete");
  assert.equal(overCapSenior.tax.netYearlyTax, null);
  assert.ok(overCapSenior.town && overCapSenior.assessment && overCapSenior.share);
  // At $50,000 wages, $1,500 and $2,500 bills yield +$10,859.99 and +$11,859.99 ($1,000 spread).
  for (const [bill, expected] of [
    [1500, 10859.99],
    [2500, 11859.99],
  ] as const) {
    const withBill = structuredClone(seniorPersonal);
    withBill.homeOverrides = { home: "US-NH", year: 2026, annualPropertyBill: bill };
    assert.equal(Number(editor(withBill).tax.netYearlyTax?.toFixed(2)), expected);
  }
  // Returning wages to $0 and reloading still preserves the personal parcel and bill hold (never $2,402.81).
  seniorPersonal.filingUnit.adults[0].grossAnnualWages = 0;
  const reloadedSenior = parseScenario(JSON.parse(JSON.stringify(seniorPersonal)));
  const returnedSenior = editor(reloadedSenior);
  assert.equal(returnedSenior.estimate.clearStaleNhDp8, false);
  assert.equal(returnedSenior.tax.status, "incomplete");
  assert.equal(returnedSenior.tax.netYearlyTax, null);
  // Explicitly clearing all three DP-8 fields returns to the launch senior residence.
  returnedSenior.enter({ nhDp8Town: "", nhDp8Assessment: "", nhDp8Share: "" });
  assert.equal(reloadedSenior.nhHomesteadRelief, undefined);
  assert.equal(Number(editor(reloadedSenior).tax.netYearlyTax?.toFixed(2)), 2402.81);

  // Legacy homeOverrides.nhHomesteadRelief on senior without a bill also preserves the parcel and bill gap,
  // including when wages are above the DP-8 cap.
  const seniorLegacy = ownerProfile("single-senior-retired", "US-NH");
  seniorLegacy.homeOverrides = {
    home: "US-NH",
    year: 2026,
    nhHomesteadRelief: {
      assessedValueAfterExemptions: 487100,
      qualifyingHomesteadPercent: 100,
      equalizationRatio: 0.99,
      stateEducationTaxPerThousand: 0.99,
    },
  };
  const legacySeniorView = editor(seniorLegacy);
  assert.equal(legacySeniorView.estimate.clearStaleNhDp8, false);
  assert.equal(legacySeniorView.tax.status, "incomplete");
  assert.equal(legacySeniorView.tax.netYearlyTax, null);
  assert.equal(legacySeniorView.town?.entry, "manchester");

  // Raising senior income above the DP-8 cap on a legacy link without a bill still preserves the parcel & bill gap.
  seniorLegacy.filingUnit.adults[0].grossAnnualWages = 50000;
  const overCapLegacy = editor(seniorLegacy);
  assert.equal(overCapLegacy.estimate.clearStaleNhDp8, false);
  assert.equal(overCapLegacy.tax.status, "incomplete");
  assert.equal(overCapLegacy.tax.netYearlyTax, null);

  // Entering an actual bill on the senior profile exposes the DP-8 fields.
  const seniorCustom = ownerProfile("single-senior-retired", "US-NH");
  seniorCustom.homeOverrides = { home: "US-NH", year: 2026, annualPropertyBill: 1500 };
  const seniorEdit = editor(seniorCustom);
  assert.ok(seniorEdit.town && seniorEdit.assessment && seniorEdit.share);
  assert.equal(seniorEdit.tax.status, "incomplete");

  // 6. Custom or stale-year town rates on an incoming link are preserved until replaced.
  const custom = ownerProfile("single-eitc", "US-NH");
  custom.nhHomesteadRelief = {
    town: "manchester",
    assessedValueAfterExemptions: 487100,
    qualifyingHomesteadPercent: 100,
    equalizationRatio: 0.647,
    stateEducationTaxPerThousand: 1.51,
  };
  const customView = editor(custom);
  assert.equal(customView.town?.entry, "custom");
  assert.equal(customView.rates?.effective, "Ratio 0.647 · $1.51/$1,000");
  customView.enter({ nhDp8Town: "manchester" });
  assert.equal(custom.nhHomesteadRelief?.equalizationRatio, 0.99);
  assert.equal(custom.nhHomesteadRelief?.stateEducationTaxPerThousand, 0.99);

  // 7. Invalid numeric entries throw FieldError.
  const bad = ownerProfile("single-eitc", "US-NH");
  for (const invalid of [{ nhDp8Assessment: "-5" }, { nhDp8Share: "101" }, { nhDp8Share: "abc" }] as Record<
    string,
    string
  >[])
    assert.throws(() => editor(bad).enter(invalid), FieldError);
});

test("saved town-only parcels resolve immediately, blank towns bound listed towns, and unknown towns stay held", () => {
  // Saved scenario with only town, assessment, and share (no explicit rates) resolves immediately without reselection.
  const saved = ownerProfile("single-eitc", "US-NH");
  saved.nhHomesteadRelief = {
    town: "manchester",
    assessedValueAfterExemptions: 487100,
    qualifyingHomesteadPercent: 100,
  };
  const view = editor(saved);
  assert.equal(view.tax.status, "complete");
  assert.equal(Number(view.tax.netYearlyTax?.toFixed(2)), 7172.0);
  assert.equal(view.town?.entry, "manchester");
  assert.equal(view.rates?.effective, "Ratio 0.99 · $0.99/$1,000");

  // Keep the original Manchester-only list for its $15.00/$15.01 boundary.
  assert.ok(manchester);
  const original = structuredClone(data);
  const nh = original.jurisdictions.find(j => j.jurisdiction === "US-NH");
  assert.ok(nh);
  original.nhDp8Towns = [manchester];
  nh.nhDp8Towns = original.nhDp8Towns;
  for (const [assessment, complete] of [
    [15156, true],
    [15157, false],
  ] as const) {
    const blankTown = ownerProfile("single-eitc", "US-NH");
    blankTown.nhHomesteadRelief = { assessedValueAfterExemptions: assessment };
    const result = editor(blankTown, undefined, original);
    assert.equal(result.tax.status, complete ? "complete" : "incomplete");
    assert.equal(result.tax.eligibleForRanking, complete);
  }

  // An unlisted town ID has genuinely unknown rates and stays incomplete even at $15,156.
  const unknownTown = ownerProfile("single-eitc", "US-NH");
  unknownTown.nhHomesteadRelief = { town: "hooksett", assessedValueAfterExemptions: 15156 };
  assert.equal(editor(unknownTown).tax.status, "incomplete");
});

test("the full NH list bounds a blank parcel using Alton and offers both Concord districts (#732)", () => {
  // $8,067 × 1.86 / 1,000 = $15.00462, then $15.00648 at $8,068.
  for (const [assessment, status] of [
    [8067, "complete"],
    [8068, "incomplete"],
    [15156, "incomplete"],
  ] as const) {
    const scenario = ownerProfile("single-eitc");
    scenario.nhHomesteadRelief = { assessedValueAfterExemptions: assessment };
    const result = editor(scenario);
    assert.equal(result.tax.status, status);
    assert.equal(result.town?.entry, "");
    assert.deepEqual(
      result.town?.choices,
      data.nhDp8Towns?.map(t => [t.id, t.label]),
    );
  }
});

test("clearing fields never revives a shadowed legacy homeOverrides.nhHomesteadRelief", () => {
  const s = ownerProfile("single-eitc", "US-NH");
  s.nhHomesteadRelief = { qualifyingHomesteadPercent: 0 };
  s.homeOverrides = {
    home: "US-NH",
    year: 2026,
    nhHomesteadRelief: {
      assessedValueAfterExemptions: 487100,
      qualifyingHomesteadPercent: 100,
      equalizationRatio: 0.99,
      stateEducationTaxPerThousand: 0.99,
    },
  };
  // Top-level 0% takes precedence over legacy 100% ($7,387.62 vs $7,172.00).
  const initial = editor(s);
  assert.equal(Number(initial.tax.netYearlyTax?.toFixed(2)), 7387.62);
  // Clearing town, assessment and share removes both parcels and restores the incomplete hold.
  initial.enter({ nhDp8Town: "", nhDp8Assessment: "", nhDp8Share: "" });
  assert.equal(s.nhHomesteadRelief, undefined);
  assert.equal(s.homeOverrides, undefined);
  assert.equal(editor(s).tax.status, "incomplete");
  assert.equal(editor(s).tax.netYearlyTax, null);
});

test("unequal town rates, zero education rate alone, and cap-without-assessment bounds kill mutations", () => {
  // Build a two-town dataset where the second town has distinct ratio (0.80) and education rate ($2.00/$1,000).
  const twoTowns = structuredClone(data);
  const concord = {
    id: "concord",
    label: "Concord",
    equalizationRatio: 0.8,
    stateEducationTaxPerThousand: 2.0,
  };
  twoTowns.nhDp8Towns = [...(twoTowns.nhDp8Towns ?? []), concord];
  const nhCol = twoTowns.jurisdictions.find(j => j.jurisdiction === "US-NH");
  assert.ok(nhCol);
  nhCol.nhDp8Towns = twoTowns.nhDp8Towns;

  // 1. Selecting Concord assigns 0.80 to equalizationRatio and 2.00 to stateEducationTaxPerThousand (not swapped).
  const s = ownerProfile("single-eitc", "US-NH");
  editor(s, undefined, twoTowns).enter({
    nhDp8Town: "concord",
    nhDp8Assessment: "250000",
    nhDp8Share: "100",
  });
  assert.equal(s.nhHomesteadRelief?.equalizationRatio, 0.8);
  assert.equal(s.nhHomesteadRelief?.stateEducationTaxPerThousand, 2.0);
  // localCap = 220,000 * 0.80 = 176,000; 176,000 * 2.00 / 1,000 = $352.00 rebate -> $7,387.62 - $352.00 = $7,035.62.
  assert.equal(Number(editor(s, undefined, twoTowns).tax.netYearlyTax?.toFixed(2)), 7035.62);

  // 2. With two listed towns, blank town at $15,156 stays incomplete (Concord gives $30.31 > $15),
  //    while $7,500 completes (max($7.43, $15.00) = $15.00 <= $15).
  const blankHigh = ownerProfile("single-eitc", "US-NH");
  blankHigh.nhHomesteadRelief = { assessedValueAfterExemptions: 15156 };
  assert.equal(editor(blankHigh, undefined, twoTowns).tax.status, "incomplete");
  const blankLow = ownerProfile("single-eitc", "US-NH");
  blankLow.nhHomesteadRelief = { assessedValueAfterExemptions: 7500 };
  assert.equal(editor(blankLow, undefined, twoTowns).tax.status, "complete");

  // 3. Zero stateEducationTaxPerThousand alone (with assessment and share blank) completes with $0 DP-8.
  const zeroRate = ownerProfile("single-eitc", "US-NH");
  zeroRate.nhHomesteadRelief = { stateEducationTaxPerThousand: 0 };
  assert.equal(editor(zeroRate).tax.status, "complete");
  assert.equal(Number(editor(zeroRate).tax.netYearlyTax?.toFixed(2)), 7387.62);

  // 4. Local cap without assessment: ratio 0.50 -> localCap $110,000; at $0.13/$1,000 max is $14.30 <= $15 (complete);
  //    at $0.14/$1,000 max is $15.40 > $15 (incomplete).
  const capUnder = ownerProfile("single-eitc", "US-NH");
  capUnder.nhHomesteadRelief = { equalizationRatio: 0.5, stateEducationTaxPerThousand: 0.13 };
  assert.equal(editor(capUnder).tax.status, "complete");
  const capOver = ownerProfile("single-eitc", "US-NH");
  capOver.nhHomesteadRelief = { equalizationRatio: 0.5, stateEducationTaxPerThousand: 0.14 };
  assert.equal(editor(capOver).tax.status, "incomplete");
});
