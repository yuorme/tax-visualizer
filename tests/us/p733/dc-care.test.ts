import assert from "node:assert/strict";
import test from "node:test";
import { editorBlockers, editorSource } from "../../../scripts/us/verify-publication/editor.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { child, complete, household, incomplete, year } from "../p414-south-central/production.ts";
import golden from "./golden.json" with { type: "json" };

const dcYear = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-DC") };
const credit = (s: UsScenario) => complete(s, dcYear).credit("dc-keeping-child-care-affordable-credit");
const gaps = (s: UsScenario) => incomplete(s, dcYear).map(gap => gap.path);
const facts = { birthMonth: 10, receivedDistrictSubsidy: false, claimedByAnotherTaxpayer: false };
type Expenses = NonNullable<UsScenario["filingUnit"]["dependentCare"]>["persons"][number]["netExpenses"];
const paid = (amountPaid: number, serviceMonth = 8, qualifiedDcFacility = true) => ({
  amountPaid,
  serviceMonth,
  qualifiedDcFacility,
});

function scenario(...expenses: Expenses[]) {
  const dependents = expenses.map((_, index) => child(4 - index));
  const input = household("US-DC", {
    status: "head-of-household",
    wages: [60000],
    dependents,
    entries: { monthlyQualifyingRent: 0 },
  });
  input.filingUnit.dependentCare = {
    persons: dependents.map(({ id, age }, index) => ({ personId: id, ageAtCare: age, netExpenses: expenses[index] })),
  };
  return input;
}

test("DC's annual care total needs itemization when the possible rounded award exceeds $15", () => {
  const s = scenario(15.49);
  assert.equal(credit(s), golden.unitemizedDefault);
  s.filingUnit.dependents[0].dcChildCare = facts;
  assert.equal(credit(s), golden.unitemizedDefault);
  const person = s.filingUnit.dependentCare?.persons[0];
  assert.ok(person);
  person.netExpenses = 15.5;
  assert.ok(gaps(s).includes("dcChildCare.payments"));
  delete s.filingUnit.dependents[0].dcChildCare;
  assert.ok(gaps(s).includes("dcChildCare"));
  s.filingUnit.dependents[0].dcChildCare = { ...facts, payments: [paid(15.5)] };
  assert.equal(credit(s), golden.firstMaterialAward);
});

test("DC measures missing child facts and payment details together after rounding each child's award", () => {
  const s = scenario([paid(7.5)], 7.49);
  s.filingUnit.dependents[1].dcChildCare = facts;
  const defaulted = complete(s, dcYear).bar.tax.netYearlyTax;
  assert.ok(defaulted !== null);
  assert.equal(credit(s), golden.unitemizedDefault);
  s.filingUnit.dependents[0].dcChildCare = facts;
  s.filingUnit.dependents[1].dcChildCare = { ...facts, payments: [paid(7.49)] };
  const entered = complete(s, dcYear).bar.tax.netYearlyTax;
  assert.ok(entered !== null);
  assert.equal(defaulted - entered, golden.combinedDifference);
  const person = s.filingUnit.dependentCare?.persons[1];
  assert.ok(person);
  person.netExpenses = 7.5;
  delete s.filingUnit.dependents[0].dcChildCare;
  s.filingUnit.dependents[1].dcChildCare = facts;
  assert.ok(gaps(s).includes("dcChildCare"));
});

test("DC uses the possible service window for the bound and the January window for the default", () => {
  const s = scenario([paid(500, 9)], [paid(14.5), paid(500, 8, false)]);
  assert.equal(credit(s), golden.itemizedDefault);
  const person = s.filingUnit.dependentCare?.persons[1];
  assert.ok(person);
  person.netExpenses = [paid(7.5), paid(6.5, 9)];
  assert.equal(credit(s), golden.januaryDefault);
  s.filingUnit.dependents[1].dcChildCare = { ...facts, claimedByAnotherTaxpayer: true };
  assert.equal(credit(s), 0);
  s.filingUnit.dependents[0].dcChildCare = facts;
  s.filingUnit.dependents[1].dcChildCare = { ...facts, receivedDistrictSubsidy: true };
  assert.equal(credit(s), 0);
  person.netExpenses = [paid(16, 9)];
  delete s.filingUnit.dependents[1].dcChildCare;
  assert.ok(gaps(s).includes("dcChildCare"), "a child turning three after September may count September care");
});

test("DC keeps the employer benefit gap when the remaining possible award exceeds $15", () => {
  const s = scenario([paid(1210)]);
  s.filingUnit.dependents[0].dcChildCare = facts;
  const claim = s.filingUnit.dependentCare;
  assert.ok(claim);
  claim.excludedDependentCareBenefits = 5000;
  assert.equal(credit(s), golden.employerDefault);
  claim.persons[0].netExpenses = [paid(1209)];
  assert.ok(gaps(s).includes("dcChildCare.employerBenefits"));
});

test("both DC launch profiles resolve Schedule ELC for owners and renters and pass the editable-inputs check", () => {
  const launch = loadProfiles(2026);
  for (const id of ["hoh-child-care", "mfj-child-care"]) {
    const profile = launch.profiles.find(p => p.id === id);
    assert.ok(profile);
    for (const tenure of profile.tenures) {
      const s = profileScenario(profile, tenure, "US-DC");
      const away = profileScenario(profile, tenure, "US-CT");
      const dcColumn = profileScenario(profile, tenure, "US-CT", "US-DC");
      assert.equal(away.filingUnit.dependents[0].dcChildCare, undefined);
      assert.deepEqual(dcColumn.filingUnit, s.filingUnit);
      assert.deepEqual(away.filingUnit.dependentCare, s.filingUnit.dependentCare);
      if (id === "hoh-child-care" && tenure === "renter") {
        // Schedule H needs the independent rental facts tracked in #702.
        assert.deepEqual(gaps(s), ["quantities.housingSubsidyStatus"]);
        s.housingSubsidyStatus = "unsubsidized";
        s.household.monthlyQualifyingRent = 1800;
        s.household.qualifyingRentMonths = 12;
      }
      assert.equal(credit(s), golden.launchAward, `${id}/${tenure}`);
    }
  }
  assert.deepEqual(editorBlockers(launch, editorSource()), []);
});
