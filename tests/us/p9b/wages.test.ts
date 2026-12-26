import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario } from "../../../src/us/contracts/household.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { rosterOf } from "../../../src/us/ui/people.ts";
import { linkedDraft, startingDraft, wageHash, wholeDollarScenario } from "../../../src/us/ui/wages/draft.ts";
import { wageComparison, wageEstimate } from "../../../src/us/ui/wages/estimate.ts";
import { readFilingUnit, savedEntries, withCreditDefaults } from "../../../src/us/ui/wages/fields.ts";
import households from "../p8b/households.json" with { type: "json" };

const data = loadYear(2026);

// Independent 2026 federal calculations and California exemption amounts in p1230.md.
for (const { wages, ages, ctc, actc, eitc, federal } of [
  { wages: [60000, 40000], ages: [4, 8], ctc: 4400, actc: 0, eitc: 0, federal: 3243 },
  { wages: [60000, 40000], ages: [16, 17], ctc: 2700, actc: 0, eitc: 0, federal: 4943 },
  { wages: [10000, 10000], ages: [8], ctc: 0, actc: 1700, eitc: 4427, federal: -6127 },
]) {
  test(`joint renters with children aged ${ages.join(" and ")} at home and compared`, () => {
    const scenario = startingDraft().scenario;
    scenario.tenure = "renter";
    scenario.household = { annualTaxableSpending: 0, annualMiles: 0, monthlyQualifyingRent: 0 };
    const unit = scenario.filingUnit;
    unit.filingStatus = "married-filing-jointly";
    unit.adults = wages.map((grossAnnualWages, i) => ({
      id: `adult-${i + 1}`,
      age: 40,
      eligibleSsn: true,
      grossAnnualWages,
      annualHealthPremium: 0,
    }));
    const defaults = new Set<string>();
    unit.dependents = ages.map((age, i) => {
      for (const key of ["childTaxCreditQualifyingChild", "otherDependentCreditEligible", "eitcQualifyingChild"])
        defaults.add(`${key}-${i + 1}`);
      return {
        id: `child-${i + 1}`,
        age,
        eligibleSsn: true,
        relationship: "child",
        monthsInHome: 12,
        fullTimeStudent: false,
        permanentlyDisabled: false,
        childTaxCreditQualifyingChild: false,
        otherDependentCreditEligible: false,
        eitcQualifyingChild: false,
      };
    });
    const saved = savedEntries(scenario);
    const roster = rosterOf(unit);
    if (ages[0] === 4) {
      const before = wageComparison({ scenario, destination: "US-TX" }, data);
      for (const side of [before.home, before.destination]) {
        assert.equal(side.status, "available");
        assert.equal(side.tax.lines.find(l => l.id === "federal-income")?.amount, 7643);
      }
    }
    const read = withCreditDefaults(name => saved[name], defaults, roster, unit);
    scenario.filingUnit = readFilingUnit(unit, read, roster);
    for (const home of ["US-CA", "US-TX"] as const) {
      scenario.home = home;
      const destination = home === "US-CA" ? "US-TX" : "US-CA";
      const result = wageComparison({ scenario, destination }, data);
      for (const side of [result.home, result.destination]) {
        assert.equal(side.status, "available");
        assert.equal(side.tax.status, "complete");
        assert.equal(side.tax.lines.find(l => l.id === "federal-income")?.amount, federal);
      }
      assert.equal(result.states.length, 2);
      for (const state of result.states) {
        assert.equal(state.status, "complete");
        const credit = (id: string) => state.credits.find(c => c.id === id)?.amount ?? 0;
        assert.equal(credit("federal-child-tax-credit"), ctc);
        assert.equal(credit("federal-additional-child-tax-credit"), actc);
        assert.equal(credit("federal-earned-income-credit"), eitc);
        if (state.jurisdiction === "US-CA" && ctc) assert.equal(state.ledger.state.amount, 964);
      }
    }
  });
}

for (const fixture of households) {
  test(`worker returns the independently verified ${fixture.id} home total and input origins`, () => {
    const scenario = parseScenario(fixture.scenario);
    const expected = fixture.expected[scenario.home as keyof typeof fixture.expected];
    const result = wageEstimate(scenario, data);
    assert.equal(result.status, "available");
    assert.equal(result.tax.status, "complete");
    assert.ok(Math.abs(result.tax.netYearlyTax - expected.netYearlyTax) < 1e-8);
    assert.equal(result.assumptions.find(a => a.label === "Taxable spending")?.input.status, "available");
    const premium = result.assumptions.find(a => a.label === "Earner 1 health premium")?.input;
    assert.ok(premium?.status === "available" && premium.origin === "User-entered");
    const efficiency = result.assumptions.find(a => a.label === "Fuel consumption");
    if (efficiency?.input.status !== "available") assert.fail("Missing driving efficiency");
    assert.equal(efficiency.input.origin, scenario.household.litresPer100Km === undefined ? "Default" : "User-entered");
    if (efficiency.input.origin === "Default") {
      assert.ok(efficiency.sources.length > 0);
      assert.equal(efficiency.input.evidence.estimated, true);
    }
  });
}

test("whole dollars on both earners and every saved monetary entry; fractional rates and quantities survive", () => {
  const scenario = parseScenario(households[1].scenario);
  scenario.tenure = "owner";
  Object.assign(scenario.filingUnit.adults[0], {
    grossAnnualWages: 12345.49,
    annualHealthPremium: 1000.5,
    traditional401kAnnual: 237.5,
    roth401kAnnual: 7.3,
  });
  scenario.filingUnit.adults[1].grossAnnualWages = 999.5;
  scenario.household = {
    annualTaxableSpending: 5000.4,
    homeValue: 222222.5,
    monthlyQualifyingRent: 2.77,
    annualMortgageInterest: 100.5,
    annualCharitableGifts: 999.49,
    annualUnreimbursedMedical: 5.43,
    annualMiles: 1234.5,
    litresPer100Km: 7.88,
    qualifyingRentMonths: 5,
  };
  scenario.homeOverrides = {
    home: scenario.home,
    year: scenario.year,
    annualPropertyBill: 0.49,
    combinedSalesPercent: 8.125,
    countyEffectivePercentOfGross: 0.275,
    cityEffectivePercentOfGross: 0.155,
  };
  const normalized = wholeDollarScenario(scenario);
  assert.deepEqual(normalized.filingUnit.adults[0], {
    ...scenario.filingUnit.adults[0],
    grossAnnualWages: 12345,
    annualHealthPremium: 1001,
    traditional401kAnnual: 238,
    roth401kAnnual: 7,
  });
  assert.deepEqual(normalized.filingUnit.adults[1], { ...scenario.filingUnit.adults[1], grossAnnualWages: 1000 });
  assert.deepEqual(normalized.household, {
    ...scenario.household,
    annualTaxableSpending: 5000,
    homeValue: 222223,
    monthlyQualifyingRent: 3,
    annualMortgageInterest: 101,
    annualCharitableGifts: 999,
    annualUnreimbursedMedical: 5,
  });
  assert.deepEqual(normalized.homeOverrides, { ...scenario.homeOverrides, annualPropertyBill: 0 });
  assert.equal(scenario.filingUnit.adults[0].grossAnnualWages, 12345.49);
});

test("missing jurisdiction and partially collected tax data never produce a complete zero", () => {
  const scenario = parseScenario(households[0].scenario);
  assert.deepEqual(wageEstimate(scenario, { ...data, jurisdictions: [] }), { status: "missing" });
  const ny = structuredClone(data.jurisdictions.find(j => j.jurisdiction === scenario.home));
  assert.ok(ny);
  ny.employeePayroll = { status: "missing", reason: "Payroll collection pending" };
  const partial = wageEstimate(scenario, { ...data, jurisdictions: [ny] });
  assert.equal(partial.status, "available");
  assert.equal(partial.tax.status, "incomplete");
  assert.equal(partial.tax.netYearlyTax, null);
  assert.ok(partial.tax.knownTaxSubtotal > 0);
  assert.ok(partial.tax.gaps.some(gap => gap.reason.includes("Payroll collection pending")));
});

test("versioned wage links distinguish a starting zero from an entered zero and cap the complete envelope", () => {
  const fresh = startingDraft();
  assert.deepEqual(linkedDraft(fresh.scenario, "#s=1&country=US&year=2026"), fresh);
  const edited = { ...fresh, defaults: fresh.defaults.filter(key => key !== "wages-1") };
  assert.deepEqual(linkedDraft(edited.scenario, wageHash(edited)), edited);
  assert.throws(() => wageHash({ ...edited, defaults: ["x".repeat(50000)] }), RangeError);
});
