import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { calculateHousehold, type HouseholdJurisdictionResult } from "../../../src/us/engine/household.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { complete, scenario } from "../p5/helpers.ts";
import golden from "./golden.json" with { type: "json" };

const year = loadYear(2026);
const home = "US-NJ";
const columns = (...states: UsScenario["home"][]) => ({
  ...year,
  jurisdictions: year.jurisdictions.filter(j => states.includes(j.jurisdiction)),
});
const local = columns(home);

function reported(tenure: UsScenario["tenure"] = "owner") {
  const profile = loadProfiles(2026).profiles.find(p => p.id === "hoh-child-care");
  assert.ok(profile);
  const s = profileScenario(profile, tenure, home);
  s.filingUnit.adults[0].grossAnnualWages = 67200;
  if (tenure === "owner") s.household.annualMortgageInterest = 16000;
  return s;
}

function check(bar: HouseholdJurisdictionResult, expected: typeof golden.owner) {
  const income = complete(bar.incomeTax);
  assert.equal(income.federal.netIncomeTax, expected.federal);
  assert.equal(bar.tax.lines.find(l => l.id === "sales")?.amount?.toFixed(2), expected.sales);
  assert.equal(bar.tax.netYearlyTax?.toFixed(2), expected.annual);
  return income;
}

test("the NJ owner saves the full $12 and carries the same spending to Pennsylvania", () => {
  const s = reported();
  const data = columns(home, "US-PA");
  const { results, quantities } = calculateHousehold(s, data);
  const nj = results.find(b => b.jurisdiction === home);
  const pa = results.find(b => b.jurisdiction === "US-PA");
  assert.ok(nj && pa);
  const elected = check(nj, golden.owner);
  assert.equal(elected.elections.federal, "itemized-income-tax");
  assert.equal(elected.federal.additionalLines.schedule1Line8z, 1500);
  assert.equal(elected.federal.adjustedGrossIncome, 61229);
  check(pa, golden.pennsylvania);
  const spending = quantities.annualTaxableSpending;
  assert.ok(spending.status === "available");
  assert.equal(spending.value, 841 / 0.0663);

  // Lower interest to select standard. Interest does not otherwise enter this household's ledger.
  s.household.annualMortgageInterest = 15500;
  const standard = calculateHousehold(s, local);
  const other = check(standard.results[0], golden.standard);
  assert.equal(other.elections.federal, "standard");
  assert.equal(other.federal.additionalLines.schedule1Line8z, 0);
  assert.deepEqual(standard.quantities.annualTaxableSpending, spending);
  assert.equal(Number(standard.results[0].tax.netYearlyTax) - Number(nj.tax.netYearlyTax), 12);
});

test("a renter keeps the standard deduction and a reported prior recovery still counts", () => {
  const s = reported("renter");
  const renter = check(calculateHousehold(s, local).results[0], golden.renter);
  assert.equal(renter.elections.federal, "standard");
  Object.assign(s.filingUnit, { njPropertyPayments: 1500, njTaxableRecovery: 1500 });
  const filed = check(calculateHousehold(s, local).results[0], golden.reportedRecovery);
  assert.equal(filed.elections.federal, "standard");
  assert.equal(filed.federal.additionalLines.schedule1Line8z, 1500);
});

test("NJ as a destination cannot add a reported recovery to another home's spending", () => {
  const s = reported();
  s.home = "US-PA";
  const data = columns(s.home, home);
  const baseline = calculateHousehold(s, data);
  Object.assign(s.filingUnit, { njPropertyPayments: 1500, njTaxableRecovery: 1500 });
  const comparison = calculateHousehold(s, data);
  assert.deepEqual(comparison.quantities.annualTaxableSpending, baseline.quantities.annualTaxableSpending);
  const nj = comparison.results.find(b => b.jurisdiction === home);
  assert.ok(nj);
  assert.equal(complete(nj.incomeTax).federal.additionalLines.schedule1Line8z, 1500);
});

test("entered spending sets shopper tax and entered eligible sales tax controls Schedule A", () => {
  const s = reported();
  for (const row of golden.spending) {
    s.household.annualTaxableSpending = row.entered;
    const r = calculateHousehold(s, local);
    check(r.results[0], row);
    const spending = r.quantities.annualTaxableSpending;
    assert.ok(spending.status === "available" && spending.origin === "User-entered");
    assert.equal(spending.value, row.entered);
  }
  delete s.household.annualTaxableSpending;
  for (const amount of [0, 5000]) {
    const salesTaxOverride = { home, year: s.year, eligibleGeneralSalesTax: amount } as const;
    const [bar] = calculateHousehold(s, local, { salesTaxOverride }).results;
    const entered = bar.inputs.eligibleGeneralSalesTax;
    assert.ok(entered.status === "available" && entered.origin === "User-entered");
    assert.equal(entered.value, amount);
    const election = check(bar, amount ? golden.deductibleSales : golden.owner);
    assert.equal(election.elections.federal, amount ? "itemized-sales-tax" : "itemized-income-tax");
  }
});

function single(wages: number, bill: number, interest: number) {
  const s = scenario([wages]);
  s.home = home;
  Object.assign(s.filingUnit.adults[0], { age: 62, njPriorDisability: false });
  s.household.annualMortgageInterest = interest;
  s.homeOverrides = { home, year: s.year, annualPropertyBill: bill, propertyReliefAlreadyIncluded: false };
  return s;
}

test("the saved alternating-row case resolves on the lower cell up to the last cent", () => {
  const s = single(18800, 40800, 17000);
  const adult = s.filingUnit.adults[0];
  adult.socialSecurityBenefits = { gross: 600, taxable: 0, nontaxable: 600 };
  const saved = parseScenario(JSON.parse(JSON.stringify(s)));
  const election = check(calculateHousehold(saved, local).results[0], golden.cycle);
  assert.equal(election.elections.federal, "itemized-sales-tax");
  assert.equal(election.federal.additionalLines.schedule1Line8z.toFixed(2), "698.30");
  for (const [wages, cell] of [
    [19399.99, 402],
    [19400, 556],
  ]) {
    adult.grossAnnualWages = wages;
    const spending = calculateHousehold(s, local).quantities.annualTaxableSpending;
    assert.ok(spending.status === "available");
    assert.equal(spending.value, cell / 0.0663);
  }
});

test("the omitted split and every feasible cent below $30,000 give the same NJ and Indiana totals", () => {
  const s = single(26799, 1200, 15520);
  const data = columns(home, "US-IN");
  for (const nontaxable of [undefined, ...Array.from({ length: 101 }, (_, i) => 1599 + i / 100)]) {
    s.filingUnit.adults[0].socialSecurityBenefits = { gross: 3200, taxable: 1600, nontaxable };
    const { results, quantities } = calculateHousehold(s, data);
    assert.equal(quantities.spendingRange, undefined);
    for (const bar of results)
      assert.equal(
        bar.tax.netYearlyTax?.toFixed(2),
        bar.jurisdiction === home ? golden.split.home : golden.split.indiana,
      );
  }
});

test("the ANCHOR recovery admits both benefit splits without moving the spending cutoff", () => {
  const s = single(26000, 6000, 17000);
  const data = columns(home, "US-IN");
  for (const row of golden.recoverySplit) {
    s.filingUnit.adults[0].socialSecurityBenefits = {
      gross: 6000,
      taxable: 2000,
      nontaxable: row.nontaxable ?? undefined,
    };
    const saved = parseScenario(JSON.parse(JSON.stringify(s)));
    const { results, quantities } = calculateHousehold(saved, data);
    const nj = results.find(b => b.jurisdiction === home);
    const indiana = results.find(b => b.jurisdiction === "US-IN");
    assert.ok(nj && indiana);
    assert.equal(nj.tax.netYearlyTax?.toFixed(2) ?? null, row.home);
    assert.equal(indiana.tax.netYearlyTax?.toFixed(2) ?? null, row.indiana);
    if (row.nontaxable === null) {
      assert.equal(nj.incomeTax.status, "incomplete");
      assert.deepEqual(quantities.spendingRange?.cells, [556, 631]);
      for (const bar of results) {
        assert.equal(bar.tax.status, "incomplete");
        assert.ok(bar.tax.gaps.some(g => g.reason.includes("nontaxable Social Security")));
      }
      // A stale zero without its payment leaves the itemized recovery in force.
      saved.filingUnit.njTaxableRecovery = 0;
      const stale = calculateHousehold(parseScenario(saved), data);
      assert.deepEqual(stale.quantities.spendingRange?.cells, [556, 631]);
      for (const bar of stale.results) assert.equal(bar.tax.netYearlyTax, null);
    } else {
      const elected = complete(nj.incomeTax);
      assert.equal(elected.elections.federal, "itemized-sales-tax");
      assert.equal(elected.federal.additionalLines.schedule1Line8z, 1500);
      assert.equal(elected.federal.netIncomeTax, row.federal);
    }
  }
});

test("the upper row's recovery cannot qualify a lower railroad split that would elect standard", () => {
  const s = single(26000, 6000, 11000);
  s.filingUnit.adults[0].railroadEquivalentBenefits = { gross: 6000, taxable: 2000 };
  const { results, quantities } = calculateHousehold(s, local);
  assert.equal(quantities.spendingRange, undefined);
  const elected = check(results[0], golden.upperOnly);
  assert.equal(elected.federal.additionalLines.schedule1Line8z, 1500);

  // An actual Schedule A payment makes itemizing win even on the lower row.
  const salesTaxOverride = { home, year: s.year, eligibleGeneralSalesTax: 1000 } as const;
  const fixed = calculateHousehold(s, local, { salesTaxOverride });
  assert.deepEqual(fixed.quantities.spendingRange?.cells, [556, 631]);
  assert.equal(fixed.results[0].tax.netYearlyTax, null);
});

test("a stale recovery above the payment cannot raise destination spending", () => {
  const s = single(49999, 23000, 17000);
  Object.assign(s.filingUnit, { njSpecialExclusion: false, njPropertyPayments: 1500, njTaxableRecovery: 1501 });
  const saved = parseScenario(JSON.parse(JSON.stringify(s)));
  const { results } = calculateHousehold(saved, columns(home, "US-IN"));
  const nj = results.find(b => b.jurisdiction === home);
  assert.ok(nj?.incomeTax.status === "incomplete");
  assert.ok(nj.incomeTax.gaps.some(g => g.path === "njTaxableRecovery"));
  const indiana = results.find(b => b.jurisdiction === "US-IN");
  assert.equal(indiana?.tax.lines.find(l => l.id === "sales")?.amount?.toFixed(2), "732.73");
});

test("prior disability unanswered still tests the recovery on the row that itemizes", () => {
  const s = single(26000, 6000, 11000);
  const adult = s.filingUnit.adults[0];
  delete adult.njPriorDisability;
  adult.railroadEquivalentBenefits = { gross: 6000, taxable: 2000 };
  const data = columns(home, "US-IN");
  const indiana = () => calculateHousehold(s, data).results.find(b => b.jurisdiction === "US-IN");
  assert.equal(indiana()?.tax.netYearlyTax?.toFixed(2), golden.upperOnlyIndiana);
  s.household.annualMortgageInterest = 17000;
  assert.equal(indiana()?.tax.netYearlyTax, null);
});

test("the taxable share of a reported payment can settle the row even after the split is known", () => {
  const s = single(26000, 6000, 17000);
  const data = columns(home, "US-IN");
  s.filingUnit.njPropertyPayments = 0.01;
  for (const nontaxable of [undefined, 2499.99]) {
    s.filingUnit.adults[0].socialSecurityBenefits = { gross: 3999.99, taxable: 1500, nontaxable };
    for (const amount of [undefined, 0, 0.01]) {
      s.filingUnit.njTaxableRecovery = amount;
      const { results, quantities } = calculateHousehold(s, data);
      const indiana = results.find(b => b.jurisdiction === "US-IN");
      assert.ok(indiana);
      if (amount === undefined) {
        assert.equal(indiana.tax.netYearlyTax, null);
        assert.ok(indiana.tax.gaps.some(g => g.reason.includes("taxable part of NJ")));
      } else if (!amount || nontaxable !== undefined) {
        const spending = quantities.annualTaxableSpending;
        assert.ok(spending.status === "available");
        assert.equal(spending.value, (amount ? 631 : 556) / 0.0663);
      }
    }
  }
});

test("a low recovery that cannot explain line 6b keeps the statutory bound", () => {
  const s = single(26001, 16000, 2000);
  assert.ok(s.homeOverrides);
  s.homeOverrides.propertyReliefAlreadyIncluded = true;
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 5000, taxable: 2000 };
  assert.deepEqual(calculateHousehold(s, local).quantities.spendingRange?.cells, [556, 631]);
  s.homeOverrides.njEmbeddedRelief = 1500;
  assert.equal(calculateHousehold(s, local).quantities.spendingRange, undefined);
});

test("a reported net payment and the split can be material only together", () => {
  const s = single(26800, 6020, 17000);
  assert.ok(s.homeOverrides);
  Object.assign(s.homeOverrides, { propertyReliefAlreadyIncluded: true, combinedSalesPercent: 0.663 });
  Object.assign(s.filingUnit, { njPropertyPayments: 10, njTaxableRecovery: 0 });
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 4800, taxable: 1600 };
  const salesTaxOverride = { home, year: s.year, eligibleGeneralSalesTax: 1000 } as const;
  const total = () => calculateHousehold(s, local, { salesTaxOverride }).results[0].tax.netYearlyTax;
  assert.equal(total(), null);
  s.homeOverrides.njEmbeddedRelief = 0;
  assert.notEqual(total(), null);
});

test("combine the NJ election range with the sales spread even with a fixed Schedule A payment", () => {
  const s = single(26000, 14000, 4000);
  assert.ok(s.homeOverrides);
  const salesTaxOverride = { home, year: s.year, eligibleGeneralSalesTax: 1000 } as const;
  for (const [key, relief, nontaxable, rate] of [
    ["lower", 1500, 1999, 0.0884],
    ["upper", 0, 4000, 0.0884],
    ["tie", undefined, undefined, 0.0884],
    ["over", undefined, undefined, 0.089284],
  ] as const) {
    Object.assign(s.homeOverrides, {
      propertyReliefAlreadyIncluded: true,
      njEmbeddedRelief: relief,
      combinedSalesPercent: rate,
    });
    s.filingUnit.adults[0].socialSecurityBenefits = { gross: 6000, taxable: 2000, nontaxable };
    const bar = calculateHousehold(s, local, { salesTaxOverride }).results[0];
    assert.equal(bar.tax.netYearlyTax?.toFixed(2) ?? null, golden.combined[key], key);
  }
});

for (const example of golden.netBill) {
  test(`the split and relief both blank on a $${example.bill} net bill still price Indiana`, () => {
    const s = single(26000, example.bill, example.interest);
    assert.ok(s.homeOverrides);
    s.homeOverrides.propertyReliefAlreadyIncluded = true;
    const data = columns(home, "US-IN");
    for (const [answer, nontaxable] of [
      ["blank", undefined],
      ["lower", 1999],
      ["upper", 2000],
    ] as const) {
      s.filingUnit.adults[0].socialSecurityBenefits = { gross: 6000, taxable: 2000, nontaxable };
      const saved = parseScenario(JSON.parse(JSON.stringify(s)));
      const { results, quantities } = calculateHousehold(saved, data);
      const bars = [home, "US-IN"].map(id => results.find(b => b.jurisdiction === id));
      assert.deepEqual(
        bars.map(b => b?.tax.netYearlyTax?.toFixed(2) ?? null),
        example[answer],
      );
      if (answer === "blank") {
        assert.deepEqual(quantities.spendingRange?.cells, [556, 631]);
        for (const bar of bars) {
          assert.ok(bar?.tax.status === "incomplete");
          assert.ok(bar.tax.gaps.some(g => g.reason.includes("nontaxable Social Security")));
        }
      }
    }
  });
}
