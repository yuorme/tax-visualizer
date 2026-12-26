import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { withheldJurisdictions } from "../../../src/us/publication/load.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import golden from "./golden.json" with { type: "json" };
import { examples, household } from "./households.ts";

const data = productionYear(2026);
const withheld = withheldJurisdictions(2026);
function strict(s: UsScenario, path: string) {
  const {
    results: [row],
  } = calculateHousehold(
    s,
    { ...data, jurisdictions: data.jurisdictions.filter(j => j.jurisdiction === s.home) },
    { requireExplicitAnswers: true },
  );
  assert.equal(row.incomeTax.status, "incomplete");
  assert.ok(
    row.incomeTax.gaps.some(g => g.path === path || g.reason.startsWith(path + ":")),
    JSON.stringify(row.incomeTax.gaps),
  );
}
function read(s: UsScenario, expected: number, label: RegExp, assumed = true) {
  const before = structuredClone(s);
  const estimate = topicEstimate({ scenario: s, chartMembers: [s.home] }, data, withheld);
  const row = estimate.states[0];
  assert.equal(row.status, "complete", JSON.stringify("questions" in row ? row.questions : []));
  assert.equal(row.netTax?.toFixed(2), expected.toFixed(2));
  const note = row.assumedAnswers.find(a => label.test(a.label));
  assert.equal(!!note, assumed);
  if (note) {
    assert.ok(estimate.chart[0].assumption?.includes(note.note));
    if (!note.control) assert.match(note.note, /not covered/i);
  }
  assert.deepEqual(s, before);
  return { note, estimate };
}

// Independent ledgers in docs/verification/2026/us/p1238.md.
for (const g of golden.arkansas)
  test(`Arkansas Single with ${g.children.length} children`, () => {
    const s = household([g.pay], [35], g.children);
    s.home = "US-AR";
    s.tenure = "renter";
    s.household = { annualTaxableSpending: 0, annualMiles: 0 };
    s.filingUnit.adults[0].annualHealthPremium = 0;
    strict(s, "filingUnit.arkansasHomeMaintenance");
    const { note } = read(s, g.total, /Arkansas home upkeep/);
    assert.match(note?.effective ?? "", /Single/);
    s.filingUnit.filingStatus = "head-of-household";
    const {
      results: [home],
    } = calculateHousehold(
      s,
      { ...data, jurisdictions: data.jurisdictions.filter(j => j.jurisdiction === s.home) },
      { typicalSeniorHomes: [s.home] },
    );
    assert.ok(!home.assumedAnswers?.some(a => a.label.includes("Arkansas home upkeep")));
    assert.equal(home.incomeTax.status, "complete");
    assert.equal(home.incomeTax.value.stateReturn.bases[0].filingStatus, "head-of-household");
  });

for (const g of golden.ohio)
  test(`Ohio ordinary premiums with ${g.pay.length} earners and a filed alternative`, () => {
    const s = household(g.pay, g.ages, g.children);
    s.home = "US-OH";
    s.tenure = "renter";
    s.household = { annualTaxableSpending: 0, annualMiles: 0 };
    s.filingUnit.ohPriorLumpSumRetirementCredit = false;
    Object.assign(s.filingUnit.adults[0], { annualHealthPremium: g.premium, healthPremiumTreatment: "after-tax" });
    if (s.filingUnit.adults[1]) s.filingUnit.adults[1].annualHealthPremium = 0;
    strict(s, "ohMedicalPremiums");
    const label = /Ohio medical/;
    read(s, g.total, label);
    s.filingUnit.ohMedicalPremiums = {
      withoutMedicareOrEmployerPlan: g.premium,
      federalEligibleLine1: g.premium,
      longTermCare: 0,
      includedInOtherMedical: 0,
    };
    read(s, g.line1, label, false);
    s.filingUnit.ohMedicalPremiums = { withoutMedicareOrEmployerPlan: 0, longTermCare: 0, includedInOtherMedical: 0 };
    read(s, g.total, label, false);
    delete s.filingUnit.ohMedicalPremiums;
    s.filingUnit.adults[0].annualHealthPremium = 0;
    s.household.annualUnreimbursedMedical = 2000;
    read(s, g.total, label);
  });

for (const g of golden.newMexico)
  test(`New Mexico $${g.medical} medical plus $${g.premium} after tax`, () => {
    const s = examples().retired;
    s.home = "US-NM";
    s.filingUnit.adults[0].grossAnnualWages = g.premium;
    s.nmCoveredQuarters = { "adult-1": g.premium ? 4 : 0 };
    s.household = { annualTaxableSpending: 0, annualMiles: 0, annualUnreimbursedMedical: g.medical };
    s.homeOverrides = { year: s.year, home: s.home, annualPropertyBill: g.bill, propertyReliefAlreadyIncluded: true };
    Object.assign(s.filingUnit.adults[0], {
      annualQualifyingPension: g.pension,
      annualHealthPremium: g.premium,
      healthPremiumTreatment: "after-tax",
      nmPension: "ordinary",
    });
    s.filingUnit.nmPitRc = { pensionBasis: 0, additionalHouseholdIncome: 0 };
    strict(s, "nmMedical");
    const label = /New Mexico qualifying medical/;
    const { note, estimate } = read(s, g.total, label);
    assert.equal(note?.control, "nmMedical");
    assert.ok(note.effective.includes(g.medical.toLocaleString("en-US")));
    const field = fieldsFor("Household", s, viewSchema.parse({}), estimate).find(f => f.id === note.control);
    assert.ok(field?.set);
    field.set("0");
    const beforeCredit = g.bill + (g.premium ? 85.5 : 0);
    read(s, beforeCredit, label, false);
    field.set("28000");
    read(s, beforeCredit - 2800, label, false);
    field.set("");
    read(s, g.total, label);
  });
