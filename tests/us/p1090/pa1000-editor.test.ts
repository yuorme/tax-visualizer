import assert from "node:assert/strict";
import test from "node:test";
import { defaultUsScenario } from "../../../src/ui/country/us-scenario.ts";
import { changeHome, parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { type TopicEstimate, topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { applyTopicPending, fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";

const data = loadYear(2026);
const { profiles } = loadProfiles(2026);

function columnTax(estimate: TopicEstimate, where: "home" | "destination") {
  const column = estimate[where];
  assert.ok(column);
  assert.equal(column.status, "available");
  return column.tax;
}

function buildOregonWorkingRenter() {
  const s = changeHome(defaultUsScenario(), "US-OR");
  s.tenure = "renter";
  s.filingUnit.filingStatus = "single";
  s.filingUnit.adults = [{ id: "adult-1", age: 30, eligibleSsn: true, grossAnnualWages: 15000 }];
  s.filingUnit.dependents = [];
  const view = viewSchema.parse({ destination: "US-PA" });
  applyTopicPending(
    "Household",
    s,
    view,
    new Map([
      ["orWbfMethod-1", "untracked-flat"],
      ["orSevereDisability-1", "false"],
    ]),
  );
  return { s, view };
}

test("OR home + PA destination: single renter completes from defaultUsScenario() once PA-1000 disability is answered", () => {
  const { s, view } = buildOregonWorkingRenter();

  const before = topicEstimate({ scenario: s, destination: "US-PA" }, data);
  const orBefore = columnTax(before, "home");
  assert.equal(orBefore.status, "complete");
  const paBefore = columnTax(before, "destination");
  assert.equal(paBefore.status, "incomplete");
  assert.equal(paBefore.netYearlyTax, null);
  assert.ok(
    paBefore.gaps.some(g => g.reason.includes("pa1000.permanentlyDisabledUnableToWork")),
    JSON.stringify(paBefore.gaps),
  );

  // PA-1000 fields are offered in Home (and editable in Basic mode) when PA is the comparison destination.
  const homeFields = fieldsFor("Home", s, view, before);
  for (const id of [
    "widowedDuringYear",
    "permanentlyDisabledUnableToWork",
    "householdIncomeLine13",
    "qualifyingRentPaid",
    "landlordPaidTaxOrPilt",
  ]) {
    const field = homeFields.find(f => f.id === id);
    assert.ok(field, `expected ${id} in Home fields`);
    assert.equal(field.alwaysEditable, true, `${id} should be editable in Basic mode`);
  }
  assert.ok(!homeFields.some(f => f.id === "qualifyingPropertyTaxPaid" || f.id === "supplementalCityResident"));

  // Switching destination away from PA hides PA-1000 fields.
  const waView = viewSchema.parse({ destination: "US-WA" });
  assert.ok(!fieldsFor("Home", s, waView).some(f => f.id === "permanentlyDisabledUnableToWork"));

  // Answering No to PA-1000 disability completes PA and leaves OR unchanged.
  applyTopicPending("Home", s, view, new Map([["permanentlyDisabledUnableToWork", "false"]]));
  assert.deepEqual(s.pa1000, { permanentlyDisabledUnableToWork: false });
  assert.equal(s.homeOverrides, undefined);
  assert.deepEqual(parseScenario(JSON.parse(JSON.stringify(s))).pa1000, { permanentlyDisabledUnableToWork: false });

  const after = topicEstimate({ scenario: s, destination: "US-PA" }, data);
  assert.equal(columnTax(after, "home").netYearlyTax, orBefore.netYearlyTax);
  const paAfter = columnTax(after, "destination");
  assert.equal(paAfter.status, "complete");
  assert.equal(paAfter.netYearlyTax?.toFixed(2), "1856.09");
});

test("$770 PA-1000 rebate toggles cleanly in both PA comparison column (non-PA home) and PA home", () => {
  // 1. Non-PA home (OR), PA comparison column, starting from defaultUsScenario().
  const { s: orScenario, view: orView } = buildOregonWorkingRenter();
  applyTopicPending(
    "Home",
    orScenario,
    orView,
    new Map([
      ["householdIncomeLine13", "15000"],
      ["qualifyingRentPaid", "15948"],
      ["landlordPaidTaxOrPilt", "true"],
      ["permanentlyDisabledUnableToWork", "false"],
    ]),
  );
  const orNo = columnTax(topicEstimate({ scenario: orScenario, destination: "US-PA" }, data), "destination");
  assert.equal(orNo.status, "complete");
  assert.notEqual(orNo.netYearlyTax, null);

  applyTopicPending("Home", orScenario, orView, new Map([["permanentlyDisabledUnableToWork", "true"]]));
  const orYes = columnTax(topicEstimate({ scenario: orScenario, destination: "US-PA" }, data), "destination");
  assert.equal(orYes.status, "complete");
  assert.notEqual(orYes.netYearlyTax, null);
  // $15,000 line 13 falls in the $8,901–$16,740 PA-1000 tier ($770 maximum rebate); 20% × $15,948 = $3,189.60 >= $770.
  assert.equal((orNo.netYearlyTax - orYes.netYearlyTax).toFixed(2), "770.00");

  // 2. PA home reproduces the sign-off review figures ($1,809.56 -> $1,039.56, delta $770.00).
  const paScenario = changeHome(defaultUsScenario(), "US-PA");
  paScenario.tenure = "renter";
  paScenario.filingUnit.filingStatus = "single";
  paScenario.filingUnit.adults = [{ id: "adult-1", age: 30, eligibleSsn: true, grossAnnualWages: 15000 }];
  paScenario.filingUnit.dependents = [];
  const paView = viewSchema.parse({});
  applyTopicPending(
    "Home",
    paScenario,
    paView,
    new Map([
      ["householdIncomeLine13", "15000"],
      ["qualifyingRentPaid", "15948"],
      ["landlordPaidTaxOrPilt", "true"],
      ["permanentlyDisabledUnableToWork", "false"],
    ]),
  );
  const paNo = columnTax(topicEstimate({ scenario: paScenario }, data), "home");
  assert.equal(paNo.status, "complete");
  assert.equal(paNo.netYearlyTax?.toFixed(2), "1809.56");

  applyTopicPending("Home", paScenario, paView, new Map([["permanentlyDisabledUnableToWork", "true"]]));
  const paYes = columnTax(topicEstimate({ scenario: paScenario }, data), "home");
  assert.equal(paYes.status, "complete");
  assert.equal(paYes.netYearlyTax?.toFixed(2), "1039.56");
  assert.equal((paNo.netYearlyTax - paYes.netYearlyTax).toFixed(2), "770.00");
});

test("all 30 PA comparison columns complete from defaultUsScenario() with a non-PA home once answered", () => {
  const view = viewSchema.parse({ destination: "US-PA", advanced: ["Retirement", "Home"] });
  let checked = 0;

  for (const profile of profiles) {
    for (const tenure of ["renter", "owner"] as const) {
      const s = changeHome(defaultUsScenario(), "US-OR");
      s.tenure = tenure;
      s.filingUnit = structuredClone(profile.filingUnit);
      const isSenior = s.filingUnit.adults.some(a => a.age >= 65);
      // Senior owners in any comparison column rely on the #794 assumed senior parcel for the
      // non-home property bill (annualPropertyBill remains a home-only override).
      if (isSenior && tenure === "owner") s.seniorResidence = "launch-2026";

      for (const [i, adult] of s.filingUnit.adults.entries()) {
        if ((adult.annualQualifyingPension ?? 0) > 0) {
          applyTopicPending("Retirement", s, view, new Map([[`paPension-${i + 1}`, "ordinary"]]));
          applyTopicPending("Retirement", s, view, new Map([[`paTaxablePension-${i + 1}`, "0"]]));
        }
      }

      if (!isSenior) {
        applyTopicPending("Home", s, view, new Map([["permanentlyDisabledUnableToWork", "false"]]));
      } else if (tenure === "renter") {
        const line13 = s.filingUnit.adults.reduce(
          (sum, a) =>
            sum + a.grossAnnualWages + (a.annualQualifyingPension ?? 0) + (a.socialSecurityBenefits?.gross ?? 0) / 2,
          0,
        );
        applyTopicPending(
          "Home",
          s,
          view,
          new Map([
            ["householdIncomeLine13", String(line13)],
            ["qualifyingRentPaid", "15000"],
            ["landlordPaidTaxOrPilt", "true"],
          ]),
        );
      } else {
        // Senior owner with launch parcel: verify PA-1000 editor answers override launch assumptions and complete.
        const line13 = s.filingUnit.adults.reduce(
          (sum, a) =>
            sum + a.grossAnnualWages + (a.annualQualifyingPension ?? 0) + (a.socialSecurityBenefits?.gross ?? 0) / 2,
          0,
        );
        applyTopicPending(
          "Home",
          s,
          view,
          new Map([
            ["householdIncomeLine13", String(line13)],
            ["qualifyingPropertyTaxPaid", "4000"],
            ["supplementalCityResident", "false"],
          ]),
        );
      }

      const pa = columnTax(topicEstimate({ scenario: s, destination: "US-PA" }, data), "destination");
      assert.equal(
        pa.status,
        "complete",
        `${profile.id}/${tenure} gaps: ${pa.status === "incomplete" ? JSON.stringify(pa.gaps) : ""}`,
      );
      assert.notEqual(pa.netYearlyTax, null, `${profile.id}/${tenure}`);
      checked++;
    }
  }
  assert.equal(checked, 30);
});

test("homeOverrides.pa1000 stays home-only, empty scenario.pa1000 is rejected, and clearing never revives legacy overrides", () => {
  // Home-only override on non-PA home is still rejected.
  const bad = changeHome(defaultUsScenario(), "US-OR");
  assert.throws(
    () =>
      parseScenario({
        ...bad,
        homeOverrides: { home: "US-OR", year: 2026, pa1000: { permanentlyDisabledUnableToWork: false } },
      }),
    /PA-1000 requires a Pennsylvania home/,
  );

  // Empty top-level pa1000 is rejected.
  assert.throws(() => parseScenario({ ...bad, pa1000: {} }), /PA-1000 entry must include at least one field/);

  // Legacy homeOverrides.pa1000 on PA home migrates on edit and clears cleanly without reviving shadowed fields.
  const legacy: UsScenario = parseScenario({
    ...changeHome(defaultUsScenario(), "US-PA"),
    homeOverrides: {
      home: "US-PA",
      year: 2026,
      pa1000: { permanentlyDisabledUnableToWork: false },
    },
  });
  const paView = viewSchema.parse({});
  applyTopicPending("Home", legacy, paView, new Map([["permanentlyDisabledUnableToWork", ""]]));
  assert.equal(legacy.pa1000, undefined);
  assert.equal(legacy.homeOverrides, undefined);

  // parseScenario drops shadowed legacy homeOverrides.pa1000 when top-level pa1000 is present.
  const shadowed = parseScenario({
    ...changeHome(defaultUsScenario(), "US-PA"),
    pa1000: { permanentlyDisabledUnableToWork: true },
    homeOverrides: {
      home: "US-PA",
      year: 2026,
      pa1000: { permanentlyDisabledUnableToWork: false },
    },
  });
  assert.deepEqual(shadowed.pa1000, { permanentlyDisabledUnableToWork: true });
  assert.equal(shadowed.homeOverrides, undefined);
});

test("switching tenure clears tenure-specific PA-1000 fields in comparison columns and ignores stale pending values", () => {
  const { s, view } = buildOregonWorkingRenter();
  applyTopicPending(
    "Home",
    s,
    view,
    new Map([
      ["householdIncomeLine13", "15000"],
      ["qualifyingRentPaid", "15948"],
      ["landlordPaidTaxOrPilt", "true"],
      ["permanentlyDisabledUnableToWork", "true"],
    ]),
  );

  // Switch renter -> owner with an invalid pending qualifyingRentPaid: must clear rent fields and keep income/disability.
  applyTopicPending(
    "Home",
    s,
    view,
    new Map([
      ["tenure", "owner"],
      ["qualifyingRentPaid", "not-a-number"],
    ]),
  );
  assert.equal(s.tenure, "owner");
  assert.deepEqual(s.pa1000, {
    householdIncomeLine13: 15000,
    permanentlyDisabledUnableToWork: true,
  });

  // Fill owner PA-1000 fields, then switch owner -> renter with invalid pending qualifyingPropertyTaxPaid.
  applyTopicPending(
    "Home",
    s,
    view,
    new Map([
      ["qualifyingPropertyTaxPaid", "4000"],
      ["supplementalCityResident", "false"],
    ]),
  );
  applyTopicPending(
    "Home",
    s,
    view,
    new Map([
      ["tenure", "renter"],
      ["qualifyingPropertyTaxPaid", "not-a-number"],
    ]),
  );
  assert.equal(s.tenure, "renter");
  assert.deepEqual(s.pa1000, {
    householdIncomeLine13: 15000,
    permanentlyDisabledUnableToWork: true,
  });

  // Top-level pa1000 survives changeHome.
  const moved = changeHome(s, "US-WA");
  assert.deepEqual(moved.pa1000, {
    householdIncomeLine13: 15000,
    permanentlyDisabledUnableToWork: true,
  });
});

test("scenario.pa1000 does not suppress northeastLaunchClaims in other Northeast states", () => {
  const nyProfile = profiles.find(p => p.id === "single-eitc");
  assert.ok(nyProfile);
  const base = changeHome(defaultUsScenario(), "US-NY");
  base.tenure = "renter";
  base.filingUnit = structuredClone(nyProfile.filingUnit);
  base.seniorResidence = "launch-2026";

  const withoutPa = columnTax(topicEstimate({ scenario: base, destination: "US-PA" }, data), "home");
  const withPa = columnTax(
    topicEstimate(
      { scenario: { ...base, pa1000: { permanentlyDisabledUnableToWork: false } }, destination: "US-PA" },
      data,
    ),
    "home",
  );
  assert.equal(withoutPa.status, "complete");
  assert.equal(withPa.status, "complete");
  assert.equal(withPa.netYearlyTax, withoutPa.netYearlyTax);
});
