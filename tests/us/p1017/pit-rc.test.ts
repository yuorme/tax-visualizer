import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { selectElection } from "../../../src/us/engine/household/elections.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { child, household, year } from "../p414-midwest/production.ts";
import golden from "./pit-rc.json" with { type: "json" };

const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-NM") };
const assessment = "nm-workers-compensation-assessment";
const comprehensive = "credit:nm-low-income-comprehensive-rebate:applied";

function owner(row: (typeof golden)[number]) {
  const care = row.id === "care-cutoff";
  const parent = care || row.id === "dependent";
  const s = household("US-NM", {
    wages: [row.wages],
    adultAge: row.age,
    status: parent ? "head-of-household" : "single",
    dependents: parent ? [child(5)] : [],
    tenure: "owner",
    overrides: { annualPropertyBill: row.bill, propertyReliefAlreadyIncluded: row.age === 65 },
  });
  const adult = s.filingUnit.adults[0];
  adult.legallyBlind = row.id === "blind";
  adult.annualHealthPremium = row.premium;
  if (row.county !== null) s.filingUnit.nmRebateCounty = row.county;
  s.filingUnit.nmPitRc = { pensionBasis: 0, additionalHouseholdIncome: 0 };
  if (parent) s.filingUnit.nmPitRc.qualifyingCare = care ? { "child-5": [{ days: 100, dailyFee: 8 }] } : {};
  return parseScenario(s);
}

function result(s: UsScenario) {
  return calculateHousehold(s, data).results[0].tax;
}

test("Only the conditional PIT-CG amount up to the available days counts toward the spread", () => {
  const row = golden.find(g => g.id === "care-cutoff");
  assert.ok(row);
  const s = owner(row);
  const entry = { days: 2, dailyFee: 8 };
  s.filingUnit.nmPitRc = { additionalHouseholdIncome: 0, qualifyingCare: { custodial: [entry] } };
  // Unknown December age. Two days yield at most round(16 × 40%) = 6, three yield 10 and four yield 13.
  assert.equal(result(s).status, "complete");
  entry.days = 3;
  assert.equal(result(s).status, "complete");
  assert.equal(result(s).lines.find(l => l.id === assessment)?.amount, 4.5);
  entry.days = 4;
  assert.equal(result(s).status, "incomplete");
  s.filingUnit.nmPitRc.custodialYearEndAges = { custodial: 15 };
  assert.equal(result(s).status, "complete");
});

test("PIT-RC uses December age and counts qualifying dependents with an ITIN", () => {
  const age = golden.find(g => g.id === "age");
  const dependent = golden.find(g => g.id === "dependent");
  assert.ok(age && dependent);
  const s = owner(age);
  const adult = s.filingUnit.adults[0];
  adult.age = 64;
  for (const january of [true, false]) {
    adult.januaryFirstBirthday = january;
    assert.equal(result(s).status, "complete");
  }
  adult.age = 65;
  assert.equal(result(s).status, "complete");
  const award = (scenario: UsScenario) => {
    const { incomeTax } = calculateHousehold(scenario, data).results[0];
    assert.equal(incomeTax.status, "complete");
    return incomeTax.value.stateTaxes[0].returnLines[comprehensive];
  };
  assert.equal(award(s), 219);
  adult.age = 64;
  assert.equal(award(s), 124);
  const parent = owner(dependent);
  parent.filingUnit.dependents = [child(17, { eligibleSsn: false, eitcQualifyingChild: false })];
  assert.equal(result(parseScenario(parent)).status, "complete");
  assert.equal(award(parent), 183);
});

for (const row of golden) {
  test(`NM unknown quarters and PIT-RC ${row.id}`, () => {
    const s = owner(row);
    const {
      results: [bar],
      quantities,
    } = calculateHousehold(s, data);
    const { tax, incomeTax } = bar;
    assert.equal(incomeTax.status, "complete");
    assert.equal(quantities.workers.status, "complete");
    const full = incomeTax.value;
    assert.equal(full.stateTaxes[0].returnLines[comprehensive], row.line14);
    const alternative = selectElection({
      scenario: s,
      quantities,
      workers: quantities.workers.value,
      data: data.jurisdictions[0],
      federalData: year.federal,
      jurisdictionInputs: { ...bar.inputs, nmPitRcTrial: {} },
      eligibleGeneralSalesTax: bar.inputs.eligibleGeneralSalesTax,
      localIncomeTax: 0,
      paymentEvidence: [],
    });
    assert.equal(alternative.status, "complete");
    const lines = alternative.value.stateTaxes[0].returnLines;
    assert.equal(lines[comprehensive], row.alternative14);
    const extra = ["nm-county-low-income-property-rebate", "nm-senior-property-rebate", "nm-child-day-care"];
    // In the five blank cases, row.other is the participating county award alone.
    const award = row.county === null ? row.other * (1073006 / 2125498) : row.other;
    assert.equal(
      extra.reduce((sum, id) => sum + lines[`credit:${id}:applied`], 0),
      award,
    );
    assert.equal(
      extra.reduce((sum, id) => sum + full.stateTaxes[0].returnLines[`credit:${id}:applied`], 0),
      award,
    );
    assert.equal(9 + full.score - alternative.value.score, row.spread);
    const ranked = row.spread <= 15;
    assert.equal(tax.eligibleForRanking, ranked);
    assert.equal(tax.status, ranked ? "complete" : "incomplete");
    assert.equal(tax.netYearlyTax, ranked ? tax.knownTaxSubtotal : null);
    const line = tax.lines.find(l => l.id === assessment);
    assert.ok(line);
    if (ranked) assert.equal(line.amount, 9);
    else {
      assert.equal(line.status, "missing");
      assert.match(line.reason, /NM covered quarter-ends/);
    }
    // Confirming the dates clears only the payroll question. The PIT-RC awards stay fixed.
    s.nmCoveredQuarters = { "adult-0": 4 };
    const confirmed = result(s);
    assert.equal(confirmed.status, "complete");
    assert.equal(confirmed.netYearlyTax, tax.knownTaxSubtotal + (ranked ? 0 : 9));
    if (row.county === null) {
      const participating = structuredClone(s);
      participating.filingUnit.nmRebateCounty = "Doña Ana";
      const { incomeTax } = calculateHousehold(participating, data).results[0];
      assert.equal(incomeTax.status, "complete");
      assert.equal(
        incomeTax.value.stateTaxes[0].returnLines["credit:nm-county-low-income-property-rebate:applied"],
        row.other,
      );
    }
    if (row.full !== undefined) {
      assert.equal(confirmed.netYearlyTax, row.full - award);
      s.filingUnit.nmRebateCounty = "Taos";
      assert.equal(result(s).netYearlyTax, row.full);
      s.nmCoveredQuarters = { "adult-0": 0 };
      s.filingUnit.nmRebateCounty = true;
      assert.equal(result(s).netYearlyTax, row.zero);
      delete s.nmCoveredQuarters;
      assert.equal(result(s).netYearlyTax, row.zero + 9);
    }
  });
}
