import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateCredits } from "../../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { child, complete, scenario } from "../p5/helpers.ts";
import golden from "./round1-golden.json" with { type: "json" };

let year: ReturnType<typeof productionYear>;

test.beforeEach(() => {
  year = productionYear(2026);
});

function newJerseyOwner() {
  const s = scenario([26800]);
  s.home = "US-NJ";
  s.filingUnit.adults[0].njPriorDisability = false;
  s.filingUnit.adults[0].age = 62;
  s.household.annualMortgageInterest = 15470;
  s.homeOverrides = { home: s.home, year: s.year, annualPropertyBill: 1200, propertyReliefAlreadyIncluded: false };
  return s;
}

test("each NJ sales cell can elect a different ANCHOR recovery without changing the shared row", () => {
  const s = newJerseyOwner();
  // Hold the independent prior-year claims fixed while varying the ANCHOR recovery.
  s.seniorResidence = "launch-2026";
  s.filingUnit.okSalesClaim = "ordinary"; // No employment disability in the Oklahoma comparison.
  const benefits = { gross: 3200, taxable: 1600 };
  const [low, high] = golden.newJersey.map(row => {
    s.filingUnit.adults[0].socialSecurityBenefits = { ...benefits, nontaxable: row.nontaxable };
    const { results } = calculateHousehold(s, year);
    const home = results.find(r => r.jurisdiction === s.home);
    assert.ok(home);
    const elected = complete(home.incomeTax);
    assert.equal(elected.elections.federal, row.election);
    assert.equal(elected.federal.additionalLines.schedule1Line8z, row.recovery);
    assert.equal(results.find(r => r.jurisdiction === "US-IN")?.tax.netYearlyTax?.toFixed(2), row.indianaAnnual);
    return results;
  });
  s.filingUnit.adults[0].socialSecurityBenefits = benefits;
  const omitted = calculateHousehold(s, year);
  assert.deepEqual(omitted.quantities.spendingRange?.cells, [556, 631]);
  const affected = [];
  for (const [i, bar] of omitted.results.entries()) {
    const a = low[i].tax.netYearlyTax;
    const b = high[i].tax.netYearlyTax;
    if (a === null || b === null || Math.abs(a - b) <= 15) continue;
    affected.push(bar.jurisdiction);
    assert.equal(bar.tax.netYearlyTax, null, bar.jurisdiction);
    assert.equal(bar.tax.lines.find(l => l.id === "sales")?.status, "missing", bar.jurisdiction);
  }
  assert.deepEqual(affected.sort(), [
    "US-AK",
    "US-AL",
    "US-AR",
    "US-AZ",
    "US-CA",
    "US-CO",
    "US-CT",
    "US-DC",
    "US-FL",
    "US-GA",
    "US-IA",
    "US-ID",
    "US-IL",
    "US-IN",
    "US-KS",
    "US-KY",
    "US-LA",
    "US-MA",
    "US-MD",
    "US-ME",
    "US-MI",
    "US-MN",
    "US-MO",
    "US-MS",
    "US-NC",
    "US-ND",
    "US-NE",
    "US-NJ",
    "US-NM",
    "US-NV",
    "US-NY",
    "US-OH",
    "US-OK",
    "US-PA",
    "US-RI",
    "US-SC",
    "US-SD",
    "US-TN",
    "US-TX",
    "US-UT",
    "US-VA",
    "US-VT",
    "US-WI",
    "US-WV",
    "US-WY",
  ]);
});

test("an entered home Schedule A payment fixes the NJ deduction but leaves both spending rows possible", () => {
  const s = newJerseyOwner();
  const data = { ...year, jurisdictions: year.jurisdictions.filter(j => [s.home, "US-IN"].includes(j.jurisdiction)) };
  const options = { salesTaxOverride: { home: s.home, year: s.year, eligibleGeneralSalesTax: 1000 } };
  for (const nontaxable of [1599, 1600, undefined]) {
    s.filingUnit.adults[0].socialSecurityBenefits = { gross: 3200, taxable: 1600, nontaxable };
    const { results } = calculateHousehold(s, data, options);
    const home = results.find(r => r.jurisdiction === s.home);
    assert.ok(home);
    assert.equal(complete(home.incomeTax).federal.additionalLines.schedule1Line8z, golden.newJersey[1].recovery);
    const indiana = results.find(r => r.jurisdiction === "US-IN");
    assert.ok(indiana);
    if (nontaxable === undefined) {
      assert.equal(indiana.tax.netYearlyTax, null);
      assert.equal(indiana.tax.lines.find(l => l.id === "sales")?.status, "missing");
    } else {
      const row = golden.newJersey.find(r => r.nontaxable === nontaxable);
      assert.ok(row);
      assert.equal(indiana.tax.netYearlyTax?.toFixed(2), row.indianaAnnual);
    }
  }
});

test("WA filed lines keep the WFTC when every feasible sales cell establishes a purchase", () => {
  const s = scenario([35000, 0]);
  s.home = "US-WA";
  s.tenure = "renter";
  s.filingUnit.adults[0].age = 62;
  s.filingUnit.dependents = ["a", "b", "c"].map(id => child(id));
  const id = "wa-working-families-credit";
  const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) };
  const endpoints = [2249, 2250].map(nontaxable => {
    s.filingUnit.adults[0].socialSecurityBenefits = { gross: 5000, taxable: 2750, nontaxable };
    const [bar] = calculateHousehold(s, data).results;
    assert.equal(
      complete(bar.incomeTax).stateTaxes[0].returnLines[`credit:${id}:applied`],
      golden.washington.filedCredit,
    );
    const amount = bar.tax.lines.find(l => l.id === "sales")?.amount;
    assert.ok(amount);
    return { sales: amount, election: complete(bar.incomeTax) };
  });
  assert.equal((endpoints[1].sales - endpoints[0].sales).toFixed(2), golden.washington.salesSpread);
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 5000, taxable: 2750 };
  const {
    quantities,
    results: [bar],
  } = calculateHousehold(s, data);
  assert.equal(bar.tax.lines.find(l => l.id === "sales")?.status, "missing");
  assert.equal(bar.tax.netYearlyTax, null);
  const { federal, elections, stateReturn } = endpoints[0].election;
  const filed = {
    data: data.jurisdictions[0],
    quantities,
    filingUnit: s.filingUnit,
    workers: complete(quantities.workers),
    jurisdictionInputs: bar.inputs,
    elections,
    pass: "final" as const,
    federal: { pass: "final" as const, lines: federal },
    federalTaxSubtraction: 0,
    base: stateReturn.bases[0],
  };
  const schedule = complete(calculateStateSchedule(filed));
  const credits = () => calculateStateCredits({ ...filed, schedule });
  assert.equal(
    complete(credits()).refundableCredits.find(c => c.programId === id)?.amount,
    golden.washington.filedCredit,
  );
  // A zero-price cell would leave the payment condition unknown, unless the rate also establishes zero.
  assert.ok(quantities.spendingRange);
  quantities.spendingRange.cells = [0, ...quantities.spendingRange.cells];
  const unknown = credits();
  assert.ok(unknown.status === "incomplete" && unknown.gaps.some(g => g.path === `${id}.salesTaxPaid`));
});
