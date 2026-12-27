import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { defaultUsScenario } from "../../../src/ui/country/us-scenario.ts";
import { changeHome, parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { type TopicEstimate, topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { applyTopicPending, fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";

let data: ReturnType<typeof productionYear>;

test.beforeEach(() => {
  data = productionYear(2026);
});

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
  // 56 Pa.B. 4456: https://www.pacodeandbulletin.gov/secure/pabulletin/data/vol56/56-30/1061.html
  // $15,000 line 13 falls in the $8,901–$16,700 PA-1000 tier ($770 maximum rebate). 20% × $15,948 = $3,189.60 >= $770.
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
        const missing = columnTax(topicEstimate({ scenario: s, destination: "US-PA" }, data), "destination");
        assert.equal(missing.status, "incomplete");
        assert.ok(missing.gaps.some(g => g.path === "annualPropertyBill" || g.reason.includes("annualPropertyBill")));
        applyTopicPending("Home", s, view, new Map([["paComparisonPropertyBill", "4500"]]));
        assert.equal(s.homeOverrides, undefined);
      }

      assert.equal(s.seniorResidence, undefined);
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

test("PA chart-only senior owner uses a separate final bill and honors explicit line 14", () => {
  const profile = profiles.find(p => p.id === "single-senior-retired");
  assert.ok(profile);
  const s = changeHome(defaultUsScenario(), "US-OR");
  s.filingUnit = structuredClone(profile.filingUnit);
  s.homeOverrides = { home: "US-OR", year: 2026, annualPropertyBill: 6500, propertyReliefAlreadyIncluded: false };
  const view = viewSchema.parse({ region: "northeast", destination: "US-WA" });
  assert.ok(fieldsFor("Home", s, view).find(f => f.id === "paComparisonPropertyBill")?.alwaysEditable);
  applyTopicPending("Retirement", s, view, new Map([["paPension-1", "ordinary"]]));
  applyTopicPending("Retirement", s, view, new Map([["paTaxablePension-1", "0"]]));
  applyTopicPending(
    "Home",
    s,
    view,
    new Map([
      ["householdIncomeLine13", "32000"],
      ["qualifyingPropertyTaxPaid", "100"],
      ["supplementalCityResident", "false"],
    ]),
  );
  const estimate = () =>
    topicEstimate({ scenario: parseScenario(s), destination: "US-WA", chartMembers: ["US-PA"] }, data);
  const before = estimate();
  assert.equal(before.chart[0].total, null);
  const bill = (value: string) => {
    applyTopicPending("Home", s, view, new Map([["paComparisonPropertyBill", value]]));
    const after = estimate();
    assert.deepEqual(after.home, before.home);
    assert.deepEqual(after.destination, before.destination);
    return after.chart[0].total;
  };
  const first = bill("3000");
  assert.ok(first !== null);
  const replaced = bill("4500");
  assert.ok(replaced !== null);
  // The new bill gets the full $380 rebate. Change = $1,500 - ($380 - $100).
  assert.equal((replaced - first).toFixed(2), "1220.00");
  assert.equal(s.pa1000?.qualifyingPropertyTaxPaid, undefined);
  applyTopicPending("Home", s, view, new Map([["qualifyingPropertyTaxPaid", "100"]]));
  const second = bill("4500");
  assert.ok(second !== null);
  // Standard deduction, fixed $100 eligible payment. Only the $1,500 bill difference changes tax.
  assert.equal((second - first).toFixed(2), "1500.00");
  applyTopicPending("Home", s, view, new Map([["qualifyingPropertyTaxPaid", ""]]));
  // $32,000 income, no city or high-burden supplement. The bill now supports $380 instead of $100.
  const fallback = estimate().chart[0].total;
  assert.ok(fallback !== null);
  assert.equal((second - fallback).toFixed(2), "280.00");
  const zero = bill("0");
  assert.ok(zero !== null);
  assert.equal((fallback - zero).toFixed(2), "4120.00");
  assert.equal(bill(""), null);
  bill("4500");
  const moved = changeHome(s, "US-PA");
  assert.equal(moved.homeOverrides, undefined);
  assert.equal(moved.paComparisonPropertyBill, undefined);
  assert.ok(!fieldsFor("Home", moved, view).some(f => f.id === "paComparisonPropertyBill"));
  assert.throws(() => parseScenario({ ...moved, paComparisonPropertyBill: 4500 }), /Pennsylvania comparison bill/);
  assert.throws(
    () => parseScenario({ ...s, tenure: "renter", homeOverrides: undefined }),
    /Pennsylvania comparison bill/,
  );
});

test("the implicit Northeast chart follows the home until another region is selected", () => {
  const s = changeHome(defaultUsScenario(), "US-NJ");
  const shown = (region?: string) =>
    fieldsFor("Home", s, viewSchema.parse({ region })).some(f => f.id === "householdIncomeLine13");
  assert.equal(shown(), true);
  assert.equal(shown("west"), false);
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

test("a legacy PA renter prices before migration and keeps untouched answers on edit", () => {
  const facts = {
    householdIncomeLine13: 15000,
    qualifyingRentPaid: 15948,
    landlordPaidTaxOrPilt: true,
    permanentlyDisabledUnableToWork: true,
  };
  const legacy = parseScenario({
    ...changeHome(defaultUsScenario(), "US-PA"),
    tenure: "renter",
    filingUnit: buildOregonWorkingRenter().s.filingUnit,
    homeOverrides: { home: "US-PA", year: 2026, pa1000: facts },
  });
  const price = () =>
    columnTax(topicEstimate({ scenario: parseScenario(legacy) }, data), "home").netYearlyTax?.toFixed(2);
  assert.equal(price(), "1039.56");
  applyTopicPending("Home", legacy, viewSchema.parse({}), new Map([["permanentlyDisabledUnableToWork", "false"]]));
  assert.deepEqual(legacy.pa1000, { ...facts, permanentlyDisabledUnableToWork: false });
  assert.equal(legacy.homeOverrides, undefined);
  assert.equal(price(), "1809.56");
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
      ["paComparisonPropertyBill", "4500"],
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
      ["paComparisonPropertyBill", "not-a-number"],
    ]),
  );
  assert.equal(s.tenure, "renter");
  assert.equal(s.paComparisonPropertyBill, undefined);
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
  const base = profileScenario(nyProfile, "renter", "US-NY");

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

  // CT's launch renter grant depends on northeastLaunchClaims (p859, single retired renter).
  const retired = profiles.find(p => p.id === "single-senior-retired");
  assert.ok(retired);
  const ct = profileScenario(retired, "renter", "US-CT");
  const total = () =>
    columnTax(topicEstimate({ scenario: ct, destination: "US-PA" }, data), "home").netYearlyTax?.toFixed(2);
  assert.equal(total(), "414.01");
  applyTopicPending("Home", ct, viewSchema.parse({}), new Map([["householdIncomeLine13", "32000"]]));
  assert.equal(ct.pa1000?.householdIncomeLine13, 32000);
  assert.equal(total(), "414.01");
});
