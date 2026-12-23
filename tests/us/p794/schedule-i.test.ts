import assert from "node:assert/strict";
import test from "node:test";
import { filingStatusSchema } from "../../../src/us/contracts/values.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { pilotAmount, pilotFields, pilotPrograms } from "../p4-fed/pilot-parameters.ts";
import { child, complete, household, year } from "../p414-midwest/production.ts";
import golden from "./schedule-i.json" with { type: "json" };

function wisconsin() {
  const wi = year.jurisdictions.find(j => j.jurisdiction === "US-WI");
  assert.ok(wi);
  return { ...year, jurisdictions: [wi] };
}

for (const { status, threshold } of golden.boundaries) {
  test(`WI Schedule I Worksheet B line 6 and first whole-dollar reduction for ${status}`, () => {
    const data = wisconsin();
    const program = pilotPrograms(data.jurisdictions[0].incomeTax.credits).find(p => p.id === "wi-itemized-credit");
    assert.ok(program);
    assert.equal(pilotAmount(pilotFields(program.params["pease-agi-threshold"])[status]), threshold);
    if (status === "married-filing-separately") return; // State parameter only, outside household filing choices.
    // $10,010 gives an exact $500.50 credit until 3% of the excess rounds to $1.
    for (const excess of [-1, 0, 1, 16, 17, 50]) {
      const agi = threshold + excess;
      const s = household("US-WI", {
        status: filingStatusSchema.parse(status),
        wages: status === "married-filing-jointly" ? [agi - 200000, 200000] : [agi],
        dependents: status === "head-of-household" ? [child(10)] : [],
        entries: { annualCharitableGifts: 10010 },
      });
      const result = complete(s, data);
      assert.equal(result.income.federal.adjustedGrossIncome, agi);
      assert.equal(result.credit("wi-itemized-credit"), excess < 17 ? 501 : 500, String(agi));
    }
  });
}

for (const f of golden.owners) {
  test(`WI Worksheet C carries four places after both payment passes at first wage ${f.firstWage}`, () => {
    const profile = loadProfiles(2026).profiles.find(p => p.id === "mfj-high-itemizing");
    assert.ok(profile);
    const s = profileScenario(profile, "owner", "US-WI");
    delete s.seniorResidence;
    s.filingUnit.adults[0].grossAnnualWages = f.firstWage;
    s.household.annualCharitableGifts = 4000000;
    s.household.annualMortgageInterest = 0;
    s.homeOverrides = { home: s.home, year: s.year, annualPropertyBill: 5481, propertyReliefAlreadyIncluded: true };
    const result = complete(s, wisconsin());
    assert.equal(result.income.estimatedStateLocalIncomeTaxPaid.value, f.payment);
    assert.equal(result.credit("wi-itemized-credit"), f.credit);
    assert.equal(result.tax("state-income"), f.state);
    assert.equal(Number(result.bar.tax.netYearlyTax?.toFixed(2)), f.annual);
  });
}
