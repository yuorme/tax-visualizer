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

function editor(s: UsScenario, destination: UsScenario["home"] | undefined = s.home === "US-NH" ? undefined : "US-NH") {
  const view = viewSchema.parse({ topic: "Home", destination });
  const estimate = topicEstimate({ scenario: s, destination }, data);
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

  // 5. Senior launch example hides DP-8 until replaced; a stale nhHomesteadRelief without a bill recovers.
  const senior = ownerProfile("single-senior-retired", "US-NH");
  assert.equal(editor(senior).town, undefined);
  assert.equal(editor(senior).tax.status, "complete");
  senior.nhHomesteadRelief = { assessedValueAfterExemptions: 100000 };
  const seniorRecovered = editor(senior);
  assert.equal(seniorRecovered.estimate.clearStaleNhDp8, true);
  assert.equal(seniorRecovered.tax.status, "complete");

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
