import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { parse } from "yaml";
import type { ResolvedInput } from "../../../src/us/contracts/values.ts";
import { validateYear } from "../../../src/us/data/load.ts";
import { type JurisdictionData, jurisdictionDataSchema } from "../../../src/us/data/schema.ts";
import { calculateHousehold, type HouseholdJurisdictionResult } from "../../../src/us/engine/household.ts";
import { complete, data as federal, near, scenario } from "../p5/helpers.ts";
import alaskaSales from "./fixtures-alaska-sales.json" with { type: "json" };
import fixtures from "./fixtures-integrated.json" with { type: "json" };

function read(stage: string, file: string) {
  const zipped = stage === "p8a";
  const bytes = readFileSync(new URL(`../${stage}/inputs/2026/${file}.yaml${zipped ? ".gz" : ""}`, import.meta.url));
  return parse((zipped ? gunzipSync(bytes) : bytes).toString());
}
const texas = jurisdictionDataSchema.parse(read("p8a", "south-central/TX"));
const nyPilot = jurisdictionDataSchema.parse(read("p8a", "northeast/NY"));
const nyCredits = jurisdictionDataSchema.parse(read("p6c", "northeast/NY"));
const newYork = {
  ...nyPilot,
  incomeTax: { ...nyPilot.incomeTax, credits: nyCredits.incomeTax.credits },
  housingCredits: nyCredits.housingCredits,
};
const akPayroll = jurisdictionDataSchema.parse(read("p7", "west/AK"));
const alaska = jurisdictionDataSchema.parse({
  ...akPayroll,
  sales: {
    ...akPayroll.sales,
    stateRate: alaskaSales.stateRate,
    weightedLocalRate: alaskaSales.weightedLocalRate,
    combinedRate: alaskaSales.combinedRate,
  },
});
const fixture = validateYear({
  year: 2026,
  sources: Object.assign({}, ...["p5", "p6a-w", "p6c", "p7", "p8a"].map(stage => read(stage, "sources"))),
  federal,
  jurisdictions: [texas, newYork, alaska],
});
function year(...jurisdictions: JurisdictionData[]) {
  return { ...fixture, jurisdictions };
}

// Fix unrelated quantities across the comparison. Each family supplies its own active inputs.
function household(wages: number[]) {
  const s = scenario(wages);
  s.tenure = "renter";
  s.household = { annualMiles: 0, annualTaxableSpending: 0 };
  return s;
}
function input(actual: ResolvedInput, expected: number, origin: "Default" | "User-entered") {
  assert.equal(actual.status, "available");
  assert.equal(actual.origin, origin);
  near(actual.value, expected);
  if (actual.origin === "Default") assert.equal(actual.evidence.estimated, true);
}
function line(bar: HouseholdJurisdictionResult, id: string) {
  const matches = bar.tax.lines.filter(l => l.id === id);
  assert.equal(matches.length, 1, id);
  return matches[0];
}
function amount(bar: HouseholdJurisdictionResult, id: string, expected: number) {
  const actual = line(bar, id);
  assert.ok(actual.amount !== undefined, id);
  near(actual.amount, expected);
}
function total(bar: HouseholdJurisdictionResult, expected: number) {
  assert.equal(bar.tax.status, "complete");
  assert.equal(bar.tax.eligibleForRanking, true);
  near(bar.tax.netYearlyTax, expected);
  near(bar.tax.knownTaxSubtotal, expected);
}

for (const c of fixtures.localities) {
  test(`NY local income on gross wages: ${c.place}`, () => {
    const s = household([100000]);
    s.home = "US-NY";
    Object.assign(s.filingUnit.adults[0], { annualHealthPremium: 2000, traditional401kAnnual: 8000 });
    s.homeOverrides = { home: s.home, year: s.year, cityEffectivePercentOfGross: c.percent };
    const [ny, tx] = calculateHousehold(s, year(newYork, texas)).results;
    const election = complete(ny.incomeTax);
    assert.deepEqual(complete(ny.selectedElections), { federal: "standard", state: "standard" });
    input(ny.inputs.cityEffectivePercentOfGross, c.city / 1000, c.percent === undefined ? "Default" : "User-entered");
    amount(ny, "county-income", 0);
    amount(ny, "city-income", c.city);
    amount(ny, "ny-paid-family-leave", 411.91);
    amount(ny, "ny-disability", 31.2);
    amount(ny, "state-income", 4271);
    amount(ny, "federal-income", 10976);
    near(election.estimatedStateLocalIncomeTaxPaid.value, c.payment);
    near(election.score, c.score);
    total(ny, c.total);
    amount(tx, "city-income", 0);
    total(tx, 18473);
  });
}

for (const c of fixtures.crossover) {
  test(`TX Schedule A crossover: eligible sales ${c.actualSales ?? "cleared"}`, () => {
    const s = household([150000]);
    s.tenure = "owner";
    s.household.annualTaxableSpending = 17600;
    s.household.annualMortgageInterest = 15000;
    s.homeOverrides = { home: s.home, year: s.year, combinedSalesPercent: 6.25, annualPropertyBill: 0 };
    const options =
      c.actualSales === undefined
        ? {}
        : { salesTaxOverride: { home: s.home, year: s.year, eligibleGeneralSalesTax: c.actualSales } };
    const [bar] = calculateHousehold(s, year(texas), options).results;
    input(
      bar.inputs.eligibleGeneralSalesTax,
      c.eligibleSales,
      c.actualSales === undefined ? "Default" : "User-entered",
    );
    amount(bar, "sales", 1100);
    assert.equal(complete(bar.selectedElections).federal, c.election);
    const best = complete(bar.incomeTax);
    near(best.federal.allowedSalt, c.salt);
    near(best.federal.taxableIncome, c.taxable);
    near(best.score, c.tax);
    total(bar, c.total);
  });
}

for (const c of fixtures.salt) {
  test(`TX property tax through SALT phase-down at MAGI ${c.wages}`, () => {
    const s = household([c.wages]);
    s.tenure = "owner";
    s.household.annualMortgageInterest = 12000;
    s.homeOverrides = { home: s.home, year: s.year, annualPropertyBill: 45000 };
    const [bar] = calculateHousehold(s, year(texas)).results;
    const best = complete(bar.incomeTax);
    assert.equal(complete(bar.selectedElections).federal, "itemized-income-tax");
    near(best.federal.allowedSalt, c.salt);
    near(best.federal.taxableIncome, c.taxable);
    near(best.federal.alternativeMinimumTax, 0);
    near(best.score, c.tax);
    amount(bar, "property", 45000);
    total(bar, c.total);
  });
}

for (const c of fixtures.housing) {
  test(`TX tenure: ${c.name}`, () => {
    const s = household([150000]);
    s.tenure = c.tenure === "owner" ? "owner" : "renter";
    if (c.bill !== undefined) s.homeOverrides = { home: s.home, year: s.year, annualPropertyBill: c.bill };
    if (s.tenure === "renter") Object.assign(s.household, { monthlyQualifyingRent: 1100, qualifyingRentMonths: 8 });
    const [bar] = calculateHousehold(s, year(texas)).results;
    input(bar.inputs.annualOwnerTax, c.property, c.bill === undefined ? "Default" : "User-entered");
    amount(bar, "property", c.property);
    if (s.tenure === "renter") input(bar.inputs.annualQualifyingRent, 8800, "User-entered");
    assert.equal(complete(bar.selectedElections).federal, c.election);
    const best = complete(bar.incomeTax);
    near(best.federal.allowedSalt, c.salt);
    near(best.score, c.tax);
    total(bar, c.total);
  });
}

for (const c of fixtures.driving) {
  test(`TX gasoline: ${c.name}`, () => {
    const s = household([150000]);
    s.household.annualMiles = 12500;
    s.household.litresPer100Km = c.efficiency;
    const column: JurisdictionData = c.missingRate
      ? { ...texas, driving: { ...texas.driving, gasoline: { status: "missing", reason: "State rate unpublished" } } }
      : texas;
    const {
      quantities,
      results: [bar],
    } = calculateHousehold(s, year(column));
    near(complete(quantities.annualGasolineUsGallons), c.gallons);
    input(quantities.litresPer100Km, c.efficiency ?? 9, c.efficiency === undefined ? "Default" : "User-entered");
    amount(bar, "federal-gasoline", c.federal);
    near(complete(bar.incomeTax).score, 24734);
    if (c.state === undefined) {
      assert.equal(line(bar, "state-gasoline").status, "missing");
      assert.equal(bar.tax.status, "incomplete");
      assert.deepEqual(
        bar.tax.gaps.map(g => g.path),
        ["state-gasoline"],
      );
      assert.equal(bar.tax.netYearlyTax, null);
      assert.equal(bar.tax.eligibleForRanking, false);
      near(bar.tax.knownTaxSubtotal, c.subtotal);
    } else {
      amount(bar, "state-gasoline", c.state);
      total(bar, c.subtotal);
    }
  });
}

for (const c of fixtures.premiums) {
  test(`Joint worker wage bases and separate health cost: ${c.name}`, () => {
    const s = household([80000, 207471]);
    const [first, second] = s.filingUnit.adults;
    delete first.annualHealthPremium;
    first.roth401kAnnual = 5000;
    second.annualHealthPremium = c.entered;
    second.traditional401kAnnual = 10000;
    if (c.afterTax) second.healthPremiumTreatment = "after-tax";
    const {
      quantities,
      results: [bar],
    } = calculateHousehold(s, year(texas));
    assert.equal(bar.tax.grossAnnualWageDenominator, 287471);
    const workers = complete(quantities.workers);
    assert.deepEqual(
      workers.map(w => [w.federalIncomeWages, w.socialSecurityWages, w.medicareWages]),
      [
        [80000, 80000, 80000],
        [c.payerIncomeWages, c.payerFicaWages, c.payerFicaWages],
      ],
    );
    const health = complete(bar.healthCost);
    assert.equal(health.annualEmployeePremium, c.paid);
    assert.deepEqual(
      health.payments.map(p => p.workerId),
      [first.id, second.id],
    );
    input(health.payments[0].premium, 0, "Default");
    input(health.payments[1].premium, c.paid, c.entered === undefined ? "Default" : "User-entered");
    amount(bar, "federal-social-security", 16399);
    amount(bar, "federal-medicare", c.medicare);
    amount(bar, "federal-additional-medicare", c.additional);
    near(complete(bar.incomeTax).score, c.tax);
    total(bar, c.total);
  });
}

test("AK taxes shared spending at its local rate when the home rate is explicitly zero", () => {
  const expected = fixtures.alaskaSales;
  const s = household([50000]);
  s.household.annualTaxableSpending = 20000;
  s.homeOverrides = { home: s.home, year: s.year, combinedSalesPercent: 0 };
  const [tx, ak] = calculateHousehold(s, year(texas, alaska)).results;
  input(tx.inputs.combinedSalesPercent, 0, "User-entered");
  amount(tx, "sales", 0);
  total(tx, expected.texasTotal);
  input(ak.inputs.combinedSalesPercent, expected.localPercent, "Default");
  amount(ak, "sales", expected.sales);
  input(ak.inputs.eligibleGeneralSalesTax, expected.sales, "Default");
  amount(ak, "ak-unemployment-employee", expected.unemployment);
  assert.equal(ak.incomeTax.status, "incomplete");
  assert.deepEqual(ak.incomeTax.gaps.map(g => g.path).sort(), ["city-income", "county-income"]);
  assert.equal(ak.tax.status, "incomplete");
  assert.deepEqual(ak.tax.gaps.map(g => g.path).sort(), ["city-income", "county-income", "income-election"]);
  assert.equal(ak.tax.netYearlyTax, null);
  assert.equal(ak.tax.eligibleForRanking, false);
  near(ak.tax.knownTaxSubtotal, expected.knownSubtotal);
});
