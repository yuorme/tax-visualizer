import assert from "node:assert/strict";
import test from "node:test";
import { readUsDraft, usScenarioHash } from "../../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { wholeDollarScenario } from "../../../src/us/ui/wages/draft.ts";
import { child, household, year } from "../p414-midwest/production.ts";
import golden from "./golden.json" with { type: "json" };

const profiles = loadProfiles(2026).profiles;
const cents = (n: number | undefined | null) => Number(n?.toFixed(2));

function maryland(s: UsScenario) {
  const jurisdictions = year.jurisdictions.filter(j => j.jurisdiction === "US-MD" || j.jurisdiction === s.home);
  const result = calculateHousehold(s, { ...year, jurisdictions }).results.find(r => r.jurisdiction === "US-MD");
  assert.ok(result?.tax.eligibleForRanking);
  assert.equal(result.incomeTax.status, "complete");
  const amount = (id: string) => cents(result.tax.lines.find(line => line.id === id)?.amount);
  return {
    local: [amount("county-income"), amount("city-income")],
    annual: cents(result.tax.netYearlyTax),
    income: result.incomeTax.value,
  };
}

// Independently calculated from Form 502 and the Census file in p1181.md.
for (const row of golden.households) {
  test(`Maryland saved ${row.profile} ${row.wages ?? "launch"}`, () => {
    const profile = profiles.find(p => p.id === row.profile);
    assert.ok(profile);
    const s = profileScenario(profile, row.owner ? "owner" : "renter", "US-MD");
    row.wages?.forEach((grossAnnualWages, i) => {
      Object.assign(s.filingUnit.adults[i], {
        age: 35,
        grossAnnualWages,
        annualHealthPremium: 0,
        healthPremiumTreatment: "section125",
      });
    });
    const draft = readUsDraft(new URLSearchParams(usScenarioHash(s).slice(1)));
    assert.ok(draft);
    const { income, local, annual } = maryland(wholeDollarScenario(draft));
    assert.equal(income.stateReturn.bases[0].taxableIncome, row.taxable);
    assert.deepEqual(local, [row.county, row.city]);
    assert.equal(annual, row.annual);
    if (row.salt) assert.equal(cents(income.federal.allowedSalt), row.salt);
  });
}

test("Maryland comparison prices the household even at the benchmark wage and ignores home overrides", () => {
  const { wages, county, city, annual } = golden.destination;
  const s = household("US-TX", {
    wages: [wages],
    overrides: { countyEffectivePercentOfGross: 0, cityEffectivePercentOfGross: 1 },
  });
  const result = maryland(s);
  assert.deepEqual(result.local, [county, city]);
  assert.equal(result.annual, annual);
});

test("Each entered percentage replaces just its own bill on gross wages", () => {
  const s = household("US-MD", { wages: [60000] });
  s.filingUnit.adults[0].annualHealthPremium = 1672;
  assert.ok(s.homeOverrides);
  for (const percent of [0, 2]) {
    s.homeOverrides.cityEffectivePercentOfGross = percent;
    assert.deepEqual(maryland(s).local, [1451, 600 * percent]);
    s.homeOverrides.countyEffectivePercentOfGross = percent;
    assert.deepEqual(maryland(s).local, [600 * percent, 600 * percent]);
    delete s.homeOverrides.cityEffectivePercentOfGross;
    assert.deepEqual(maryland(s).local, [600 * percent, 150.57]);
    delete s.homeOverrides.countyEffectivePercentOfGross;
  }
});

test("Worksheet 19C clears each bill through the poverty limit", () => {
  for (const [wage, county, city] of golden.poverty) {
    const s = household("US-MD", { status: "head-of-household", wages: [wage], dependents: [child(20), child(21)] });
    assert.deepEqual(maryland(s).local, [county, city]);
  }
});

test("A head uses the joint local schedules above the first Anne Arundel band", () => {
  const s = household("US-MD", { status: "head-of-household", wages: [88251], dependents: [child(8)] });
  assert.deepEqual(maryland(s).local, [2096.04, 218.34]);
});

test("A dollar of unclassified pension matters only on crossing Frederick's upper threshold", () => {
  const s = household("US-MD", { wages: [154399], adultAge: 70 });
  s.filingUnit.mdRtcIncome = 90000;
  const adult = s.filingUnit.adults[0];
  adult.annualQualifyingPension = 1;
  adult.mdPension = "unclassified";
  assert.deepEqual(maryland(s).local, [4230.08, 436.69]);
  adult.grossAnnualWages++;
  const jurisdictions = year.jurisdictions.filter(j => j.jurisdiction === s.home);
  const [unknown] = calculateHousehold(s, { ...year, jurisdictions }).results;
  assert.equal(unknown.tax.netYearlyTax, null);
  assert.equal(unknown.tax.eligibleForRanking, false);
  adult.mdPension = "ordinary";
  assert.deepEqual(maryland(s).local, [4230.08, 436.69]);
  adult.mdPension = "ineligible";
  assert.deepEqual(maryland(s).local, [4247.48, 436.69]);
});

test("Frederick changes rates on the full joint base with wages and a taxable pension", () => {
  for (const [taxable, county, city] of golden.joint) {
    const s = household("US-MD", { status: "married-filing-jointly", wages: [60000, 0] });
    const exemptions = taxable <= 100001 ? 6400 : 0;
    Object.assign(s.filingUnit.adults[0], {
      annualQualifyingPension: taxable + 6850 + exemptions - 60000,
      mdPension: "ineligible",
    });
    const result = maryland(s);
    assert.equal(result.income.stateReturn.bases[0].taxableIncome, taxable);
    assert.deepEqual(result.local, [county, city]);
  }
});
