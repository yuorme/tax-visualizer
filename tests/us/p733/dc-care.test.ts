import assert from "node:assert/strict";
import test from "node:test";
import { editorBlockers, editorSource } from "../../../scripts/us/verify-publication/editor.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateStateCredits } from "../../../src/us/engine/state/credits/index.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { input as filedLines } from "../p6c-sc/helpers.ts";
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

test("DC needs its own payment declaration at $0 or $10 of federal work-related expenses", () => {
  for (const federal of [0, 10]) {
    const s = scenario(federal);
    assert.ok(gaps(s).includes("dcChildCare"));
    s.filingUnit.dependents[0].dcChildCare = facts;
    assert.ok(gaps(s).includes("dcChildCare.payments"));
    s.filingUnit.dependents[0].dcChildCare = { ...facts, payments: [] };
    assert.equal(credit(s), golden.unitemizedDefault);
    s.filingUnit.dependents[0].dcChildCare.payments = [paid(1700, 7)];
    assert.equal(credit(s), golden.launchAward);
    s.filingUnit.dependents[0].dcChildCare.payments = [paid(15.5)];
    assert.equal(credit(s), golden.firstMaterialAward);
  }
});

test("DC sums uncertainty for two missing child declarations, in either order", () => {
  const s = scenario([paid(7.5)], [paid(7.49)]);
  const claim = s.filingUnit.dependentCare;
  assert.ok(claim);
  s.filingUnit.dependents[1].age = claim.persons[1].ageAtCare = 4;
  const defaulted = complete(s, dcYear).bar.tax.netYearlyTax;
  assert.ok(defaulted !== null);
  s.filingUnit.dependents[0].dcChildCare = facts;
  s.filingUnit.dependents[1].dcChildCare = facts;
  const entered = complete(s, dcYear).bar.tax.netYearlyTax;
  assert.ok(entered !== null);
  assert.equal(credit(s), golden.combinedDifference);
  assert.equal(defaulted - entered, golden.combinedDifference);
  for (const person of claim.persons) person.netExpenses = [paid(8)];
  for (const dependent of s.filingUnit.dependents) delete dependent.dcChildCare;
  assert.ok(gaps(s).includes("dcChildCare"), "two $8 declarations can change the award by $16");
  s.filingUnit.dependents.reverse();
  assert.ok(gaps(s).includes("dcChildCare"));
});

test("a missing fourth birthday can change the household cap on a sibling's payments", () => {
  const s = scenario([paid(10)], [paid(2450)]);
  s.filingUnit.dependents[1].age = 2;
  const claim = s.filingUnit.dependentCare;
  assert.ok(claim);
  claim.persons[1].ageAtCare = 2;
  s.filingUnit.dependents[1].dcChildCare = facts;
  assert.ok(gaps(s).includes("dcChildCare"));
  s.filingUnit.dependents.reverse();
  assert.ok(gaps(s).includes("dcChildCare"));
  s.filingUnit.dependents[1].dcChildCare = { ...facts, birthMonth: 9 };
  assert.equal(credit(s), golden.launchAward);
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

test("the unallocated employer benefit bounds the additional credit once on household and filed returns", () => {
  const s = scenario([paid(100)], []);
  const claim = s.filingUnit.dependentCare;
  assert.ok(claim);
  for (const dependent of s.filingUnit.dependents) dependent.dcChildCare = facts;
  const stage = filedLines(
    {
      id: "elc-benefit",
      jurisdiction: "US-DC",
      programs: ["dc-keeping-child-care-affordable-credit-v1"],
      income: 60000,
      tax: 2500,
      expected: {},
      net: 0,
    },
    dcYear,
  );
  stage.filingUnit = s.filingUnit;
  for (const excluded of [1, 15, 16]) {
    claim.excludedDependentCareBenefits = excluded;
    const result = calculateStateCredits(stage);
    if (excluded <= 15) {
      assert.equal(credit(s), golden.smallBenefitAward);
      assert.equal(result.status, "complete");
      assert.equal(
        result.value.returnLines["credit:dc-keeping-child-care-affordable-credit:applied"],
        golden.smallBenefitAward,
      );
    } else {
      assert.ok(gaps(s).includes("dcChildCare.employerBenefits"));
      assert.equal(result.status, "incomplete");
    }
  }
  // An employer amount alone does not establish the child's other DC payments.
  claim.persons = [];
  claim.excludedDependentCareBenefits = 1;
  for (const dependent of s.filingUnit.dependents) delete dependent.dcChildCare;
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
