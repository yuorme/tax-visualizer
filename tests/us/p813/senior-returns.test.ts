import assert from "node:assert/strict";
import test from "node:test";
import { seniorResidenceExample } from "../../../src/us/data/senior-residences.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { complete, household, year } from "../p414-midwest/production.ts";
import goldens from "./returns.json" with { type: "json" };

const profiles = loadProfiles(2026).profiles;
for (const code of ["IA", "IL", "MO"] as const) {
  const home = `US-${code}` as const;
  const column = { ...year, jurisdictions: year.jurisdictions.filter(d => d.jurisdiction === home) };
  test(`${code} blind standard filer and January 1 joint itemizer match the worksheets`, () => {
    const overrides = { cityEffectivePercentOfGross: 0, countyEffectivePercentOfGross: 0 };
    const single = household(home, { wages: [50000], overrides });
    single.seniorResidence = "launch-2026";
    single.filingUnit.adults[0].legallyBlind = true;
    const blind = complete(single, column);
    assert.equal(blind.tax("state-income"), goldens.boundaries[code].blind.state);
    assert.equal(blind.bar.tax.netYearlyTax, goldens.boundaries[code].blind.total);
    for (const order of [0, 1]) {
      const joint = household(home, {
        status: "married-filing-jointly",
        wages: order ? [90000, 0] : [0, 90000],
        tenure: "owner",
        entries: { annualMortgageInterest: 40000 },
        overrides: { ...overrides, annualPropertyBill: 2000, propertyReliefAlreadyIncluded: true },
      });
      joint.seniorResidence = "launch-2026";
      Object.assign(joint.filingUnit.adults[order], { age: 64, januaryFirstBirthday: true, legallyBlind: true });
      const result = complete(joint, column);
      assert.equal(result.tax("state-income"), goldens.boundaries[code].joint.state);
      assert.equal(result.bar.tax.netYearlyTax, goldens.boundaries[code].joint.total);
    }
  });
  for (const [id, cases] of Object.entries(goldens[code])) {
    const profile = profiles.find(p => p.id === id);
    assert.ok(profile);
    for (const tenure of ["renter", "owner"] as const) {
      test(`${code} ${id} ${tenure} matches the filed state and signed annual worksheets`, () => {
        const r = complete(profileScenario(profile, tenure, home), column);
        assert.equal(r.tax("property"), tenure === "owner" ? { IA: 1838, IL: 3000, MO: 2000 }[code] : 0);
        assert.equal(r.tax("state-income"), cases[tenure].state);
        assert.equal(r.bar.tax.netYearlyTax?.toFixed(2), cases[tenure].total.toFixed(2));
      });
    }
  }
}

test("Iowa September installment uses actual age on January 1 of the assessment year", () => {
  const s = household("US-IA", { wages: [0], adultAge: 66, tenure: "owner" });
  s.seniorResidence = "launch-2026";
  const column = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) };
  for (const januaryFirstBirthday of [false, true]) {
    s.filingUnit.adults[0].januaryFirstBirthday = januaryFirstBirthday;
    const r = complete(s, column);
    const bill = goldens.boundaries.IA.september[januaryFirstBirthday ? "eligible" : "ineligible"];
    assert.equal(r.tax("property"), bill);
    assert.equal(r.bar.tax.netYearlyTax, bill);
  }
});

test("Jackson County code 001 charges the district levy before the enrolled owner's ceiling", () => {
  const parcel = seniorResidenceExample("US-MO");
  assert.ok(parcel);
  const [levy] = parcel.levies;
  assert.equal((levy.taxableValue * levy.mills) / 1000, goldens.boundaries.MO.countyBills.beforeFreeze);
  assert.equal(levy.ceiling, goldens.boundaries.MO.countyBills.afterFreeze);
});
