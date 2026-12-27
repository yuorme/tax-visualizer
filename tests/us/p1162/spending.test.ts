import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold, type HouseholdJurisdictionResult } from "../../../src/us/engine/household.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { complete, scenario } from "../p5/helpers.ts";
import golden from "./golden.json" with { type: "json" };

let year: ReturnType<typeof productionYear>;

const home = "US-NJ";
const columns = (...states: UsScenario["home"][]) => ({
  ...year,
  jurisdictions: year.jurisdictions.filter(j => states.includes(j.jurisdiction)),
});
let local: ReturnType<typeof columns>;

test.beforeEach(() => {
  year = productionYear(2026);
  local = columns(home);
});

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

test("the railroad split can prompt even when only the upper row would itemize", () => {
  const s = single(26000, 6000, 11000);
  s.filingUnit.adults[0].railroadEquivalentBenefits = { gross: 6000, taxable: 2000 };
  const { results, quantities } = calculateHousehold(s, local);
  assert.deepEqual(quantities.spendingRange?.cells, [556, 631]);
  assert.equal(results[0].tax.netYearlyTax, null);
  assert.ok(
    results[0].tax.status === "incomplete" &&
      results[0].tax.gaps.some(g => g.reason.includes("Annual taxable spending")),
  );
  s.filingUnit.adults[0].railroadEquivalentBenefits.nontaxable = 4000;
  const elected = check(calculateHousehold(s, local).results[0], golden.upperOnly);
  delete s.filingUnit.adults[0].railroadEquivalentBenefits.nontaxable;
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

test("an unanswered disability question cannot narrow Indiana's spending range", () => {
  const s = single(26000, 6000, 11000);
  const adult = s.filingUnit.adults[0];
  delete adult.njPriorDisability;
  adult.railroadEquivalentBenefits = { gross: 6000, taxable: 2000 };
  const data = columns(home, "US-IN");
  const indiana = () => calculateHousehold(s, data).results.find(b => b.jurisdiction === "US-IN");
  assert.equal(indiana()?.tax.netYearlyTax, null);
  adult.railroadEquivalentBenefits.nontaxable = 4000;
  assert.equal(indiana()?.tax.netYearlyTax?.toFixed(2), golden.upperOnlyIndiana);
  delete adult.railroadEquivalentBenefits.nontaxable;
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
  // The proxy can still be zero. A reported taxable share fixes it.
  assert.deepEqual(calculateHousehold(s, local).quantities.spendingRange?.cells, [556, 631]);
  Object.assign(s.filingUnit, { njPropertyPayments: 1500, njTaxableRecovery: 1500 });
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

function edit(s: UsScenario, topic: "Home" | "Retirement", id: string, amount: number) {
  const field = fieldsFor(topic, s, viewSchema.parse({})).find(f => f.id === id);
  assert.ok(field?.set, id);
  field.set(String(amount));
}

function pair(s: UsScenario) {
  const { results } = calculateHousehold(parseScenario(JSON.parse(JSON.stringify(s))), columns(home, "US-IN"));
  return [home, "US-IN"].map(id => {
    const bar = results.find(b => b.jurisdiction === id);
    assert.ok(bar);
    return bar.tax;
  });
}

const amounts = (s: UsScenario) => pair(s).map(t => t.netYearlyTax?.toFixed(2) ?? null);

test("a valid reported recovery reaches Indiana even when NJ needs the special exclusion", () => {
  const s = single(49999, 23000, 17000);
  Object.assign(s.filingUnit, { njPropertyPayments: 1500, njTaxableRecovery: 1500 });
  for (const answer of [undefined, false, true]) {
    s.filingUnit.njSpecialExclusion = answer;
    const [nj, indiana] = amounts(s);
    assert.equal(indiana, "13969.50");
    assert.equal(nj === null, answer === undefined);
  }
});

test("zero prior payment still combines the pension and split across $50,000", () => {
  const s = single(47796, 5123, 0);
  assert.ok(s.homeOverrides);
  s.homeOverrides.combinedSalesPercent = 1;
  const a = s.filingUnit.adults[0];
  a.age = 61;
  a.socialSecurityBenefits = { gross: 2004, taxable: 1703 };
  edit(s, "Home", "njPropertyPayments", 0);
  edit(s, "Retirement", "annualQualifyingPension-1", 200);
  edit(s, "Retirement", "njGrossPension-1", 200);
  const [nj] = pair(s);
  assert.equal(nj.netYearlyTax, null);
  assert.ok(
    nj.status === "incomplete" && nj.gaps.some(g => g.reason.includes("Earner 1 nontaxable Social Security benefits")),
  );
  edit(s, "Retirement", "socialSecurityNontaxable-1", 300);
  assert.notEqual(amounts(s)[0], null);
  edit(s, "Retirement", "njTaxablePension-1", 0);
  assert.equal(amounts(s)[0], "14139.67");
  edit(s, "Retirement", "socialSecurityNontaxable-1", 301);
  edit(s, "Retirement", "njTaxablePension-1", 200);
  assert.equal(amounts(s)[0], "14158.81");
});

test("a known split with zero on line 6b still needs the taxable recovery", () => {
  const s = single(18999, 8740, 0);
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 1000, taxable: 0, nontaxable: 1000 };
  edit(s, "Home", "njPropertyPayments", 10);
  for (const bar of pair(s)) {
    assert.equal(bar.netYearlyTax, null);
    assert.ok(bar.status === "incomplete" && bar.gaps.some(g => g.reason.includes("taxable part of NJ")));
  }
  edit(s, "Home", "njTaxableRecovery", 0);
  assert.deepEqual(amounts(s), ["11378.12", "7057.10"]);
  edit(s, "Home", "njTaxableRecovery", 10);
  assert.deepEqual(amounts(s), ["11539.00", "7219.70"]);
  // On one row leave the $7 income tax uncertainty to the existing NJ check.
  s.filingUnit.adults[0].grossAnnualWages = 18989;
  delete s.filingUnit.njTaxableRecovery;
  const assumed = amounts(s);
  assert.ok(assumed.every(v => v !== null));
  s.filingUnit.njTaxableRecovery = 0;
  assert.deepEqual(amounts(s), assumed);
});

test("independent recovery and split limits can conservatively ask across a $5 spread", () => {
  const s = single(26630, 8740, 0);
  s.filingUnit.njPropertyPayments = 45;
  const a = s.filingUnit.adults[0];
  a.socialSecurityBenefits = { gross: 3450, taxable: 1675 };
  for (const bar of pair(s)) {
    assert.ok(bar.status === "incomplete" && bar.gaps.some(g => g.reason.includes("Annual taxable spending")));
  }
  s.household.annualTaxableSpending = 9517;
  assert.ok(amounts(s).every(v => v !== null));
  delete s.household.annualTaxableSpending;
  for (const [recovery, nontaxable, nj] of [
    [0, 1765, "13320.20"],
    [45, 1675, "13325.20"],
  ] as const) {
    s.filingUnit.njTaxableRecovery = recovery;
    assert.deepEqual(amounts(s), [nj, "9222.62"]);
    a.socialSecurityBenefits.nontaxable = nontaxable;
    assert.deepEqual(amounts(s), [nj, "9222.62"]);
    delete a.socialSecurityBenefits.nontaxable;
  }
});

test("seeded NJ blanks cover explicit split, recovery, embedded relief and pension answers", () => {
  let seed = 1162;
  const draw = (limit: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 2 ** 32) * limit);
  };
  let material = 0,
    available = 0;
  for (let i = 0; i < 32; i++) {
    const cutoff = [20000, 50000, 60000, 70000, 80000, 90000, 100000][draw(7)];
    // Above the lower tier, gross ending in 4 modulo 20 and one dollar
    // less round to the same taxable amount at 85%.
    const gross = 20 * (50 + draw(140)) + 4;
    const taxable = cutoff === 20000 ? 0 : Math.round(gross * 0.85);
    const pension = 1 + draw(240);
    const payment = [0, 0.01, 1, 5, 10][draw(5)];
    const s = single(cutoff - gross - pension - draw(3), 4000 + draw(12000), draw(20000));
    const o = s.homeOverrides;
    assert.ok(o);
    o.combinedSalesPercent = [0, 0.5, 1, 1.5, 6.625][draw(5)];
    o.propertyReliefAlreadyIncluded = i % 2 === 0;
    const u = s.filingUnit;
    u.njPropertyPayments = payment;
    const a = u.adults[0];
    Object.assign(a, { age: 61, annualQualifyingPension: pension, njGrossPension: pension, inPension: {} });
    const split = gross - taxable;
    const run = (mask: number, answers: number) => {
      a.socialSecurityBenefits = { gross, taxable, nontaxable: mask & 1 ? undefined : split - Number(!!(answers & 1)) };
      u.njTaxableRecovery = mask & 2 ? undefined : answers & 2 ? payment : 0;
      o.njEmbeddedRelief = !o.propertyReliefAlreadyIncluded || mask & 4 ? undefined : answers & 4 ? payment : 0;
      a.njTaxablePension = mask & 8 ? undefined : answers & 8 ? pension : 0;
      return pair(s).map(bar => bar.netYearlyTax);
    };
    for (const mask of [15, 1 + draw(14)]) {
      const fixed = draw(16) & ~mask;
      const blank = run(mask, fixed);
      const explicit = [];
      for (let bits = mask; ; bits = (bits - 1) & mask) {
        explicit.push(run(0, fixed | bits));
        if (!bits) break;
      }
      for (const [col, total] of blank.entries()) {
        const values = explicit.map(row => {
          const value = row[col];
          assert.ok(value !== null, `incomplete explicit group ${i}, column ${col}`);
          return value;
        });
        if (total !== null) {
          available++;
          values.push(total);
        }
        if (Math.max(...values) - Math.min(...values) > 15 + 1e-8) {
          material++;
          assert.equal(total, null, `group ${i}, mask ${mask}, column ${col}`);
        }
      }
    }
  }
  assert.ok(material > 0 && available > 0);
});
