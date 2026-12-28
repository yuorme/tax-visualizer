import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { defaultUsScenario } from "../../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { seniorAnswers } from "../../../src/us/engine/household/senior-answers.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { wageComparison } from "../../../src/us/ui/wages/estimate.ts";

const year = productionYear(2026);

function renter(home: UsScenario["home"], wages: number) {
  const s = defaultUsScenario();
  s.home = home;
  s.seniorResidence = "launch-2026";
  s.tenure = "renter";
  s.household.monthlyQualifyingRent = 1137;
  Object.assign(s.filingUnit.adults[0], { age: 71, grossAnnualWages: wages, annualHealthPremium: 0 });
  return s;
}

// The most generous route sets the disclosure boundary even for a single renter.
for (const [state, label, last, key] of [
  ["US-MO", "Missouri property credit income adjustments", 53800, "joint-owner-income-ceiling"],
  ["US-MT", "Montana Schedule 2EC refund history", 44999, "gross-household-income-limit-exclusive"],
] as const) {
  function visible(scenario: UsScenario) {
    const destination = scenario.home === state ? undefined : state;
    const estimate = wageComparison({ scenario, destination }, year, []);
    const column = destination ? estimate.destination : estimate.home;
    assert.equal(column.status, "available");
    assert.equal(column.tax.status, "complete");
    return column.assumedAnswers.some(a => a.label === label);
  }

  for (const home of [state, "US-FL"] as const) {
    test(`${state} from ${home} · $145,000 renter with a zero or blank premium`, () => {
      const s = renter(home, 145000);
      assert.equal(visible(s), false);
      delete s.filingUnit.adults[0].annualHealthPremium;
      assert.equal(visible(s), true);
    });

    for (const order of ["single", "older first", "younger first"])
      test(`${state} from ${home} · ${order} · last possible income and adjacent dollars`, () => {
        // At 71 the deferral is $32,500. At 62 it is $35,750, leaving $10,000 of the second pay.
        const joint = order !== "single";
        const s = renter(home, last + 32500 - (joint ? 10000 : 0));
        const u = s.filingUnit;
        const first = u.adults[0];
        if (joint) {
          u.filingStatus = "married-filing-jointly";
          u.adults.push({ ...first, id: "adult-2", age: 62, grossAnnualWages: 45750 });
          if (order === "younger first") u.adults.reverse();
        }
        const boundary = first.grossAnnualWages;
        for (const delta of [-1, 0, 1, 2]) {
          first.grossAnnualWages = boundary + delta;
          assert.equal(visible(s), delta <= 0);
        }
        first.grossAnnualWages = boundary + 1;
        first.annualHealthPremium = 1;
        assert.equal(visible(s), true);
        first.healthPremiumTreatment = "after-tax";
        assert.equal(visible(s), state === "US-MO");
        first.healthPremiumTreatment = "section125";
        first.traditional401kAnnual = 0;
        assert.equal(visible(s), false);
      });
  }

  test(`${state} · owner with an entered bill uses the same income boundary`, () => {
    const s = renter(state, last);
    s.tenure = "owner";
    s.household = {};
    s.homeOverrides = { year: s.year, home: state, annualPropertyBill: 2000, propertyReliefAlreadyIncluded: true };
    const a = s.filingUnit.adults[0];
    a.traditional401kAnnual = 0;
    assert.equal(visible(s), true);
    a.grossAnnualWages++;
    assert.equal(visible(s), false);
  });

  test(`${state} · age, rent, occupancy, pension and benefits cannot remove the note`, () => {
    const s = renter(state, last);
    s.household.monthlyQualifyingRent = 0;
    s.household.qualifyingRentMonths = 0;
    Object.assign(s.filingUnit.adults[0], {
      age: 60,
      traditional401kAnnual: 0,
      annualQualifyingPension: 50000,
      unfiledSocialSecurity: { gross: 12000 },
    });
    assert.equal(visible(s), true);
  });

  test(`${state} · missing limit keeps the note`, () => {
    const data = productionYear(2026);
    const column = data.jurisdictions.find(j => j.jurisdiction === state);
    assert.ok(column && column.housingCredits.status === "available");
    const rule = column.housingCredits.programs.find(p => key in p.params);
    assert.ok(rule);
    const s = renter(state, 145000);
    const { results, quantities } = calculateHousehold(s, { ...data, jurisdictions: [column] });
    const shown = () => seniorAnswers(s, column, results[0], quantities, data.federal).some(a => a.label === label);
    assert.equal(shown(), false);
    delete rule.params[key];
    assert.equal(shown(), true);
  });
}
