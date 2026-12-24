import assert from "node:assert/strict";
import test from "node:test";
import { defaultUsScenario, restoreUsScenario } from "../../../src/ui/country/us-scenario.ts";
import { changeHome } from "../../../src/us/contracts/household.ts";
import { jurisdictionSchema } from "../../../src/us/contracts/values.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { child, complete, household, near, year } from "../p414-midwest/production.ts";
import combined from "./combined.json" with { type: "json" };
import golden from "./golden.json" with { type: "json" };

function dataFor(home: ReturnType<typeof household>["home"]) {
  return { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === home) };
}

const { profiles } = loadProfiles(2026);
for (const { state, status, tenure, payment, total } of golden.launch) {
  test(`${state} ${status} high-itemizing ${tenure} retains withholding before refunds`, () => {
    const home = jurisdictionSchema.parse(`US-${state}`);
    const profile = profiles.find(p => p.id === `${status}-high-itemizing`);
    assert.ok(profile && (tenure === "owner" || tenure === "renter"));
    const s = profileScenario(profile, tenure, home);
    const { income, bar, credit } = complete(s, dataFor(home));
    if (state === "NM") assert.equal(credit("nm-child-income-credit"), 54);
    assert.equal(income.elections.federal, "itemized-income-tax");
    assert.equal(income.estimatedStateLocalIncomeTaxPaid.value, payment);
    assert.equal(Number(bar.tax.netYearlyTax?.toFixed(2)), total);
  });
}

function arkansas(wages: number[], interest: number, expenses: number) {
  const s = household("US-AR", {
    status: "married-filing-jointly",
    wages,
    dependents: [child(4), child(2)],
    tenure: "owner",
    entries: { annualMortgageInterest: interest },
    overrides: { annualPropertyBill: 0 },
  });
  s.filingUnit.dependentCare = {
    persons: s.filingUnit.dependents.map(c => ({ personId: c.id, ageAtCare: c.age, netExpenses: expenses / 2 })),
    excludedDependentCareBenefits: expenses ? 0 : 7500,
  };
  return s;
}

for (const { wages, interest, expenses, payments, totals } of golden.arkansas) {
  test(`Arkansas prices both attendance answers at $${interest} interest and $${expenses} expenses`, () => {
    const s = arkansas(wages, interest, expenses);
    const data = dataFor(s.home);
    const blank = calculateHousehold(s, data).results[0];
    if (totals[0] - totals[1] > 15) {
      assert.equal(blank.tax.netYearlyTax, null);
      assert.equal(blank.incomeTax.status, "incomplete");
      assert.ok(blank.incomeTax.gaps.some(g => g.path === "ar2441.attendance" && /certified facility/.test(g.reason)));
    } else near(blank.tax.netYearlyTax, totals[0], "ordinary care");
    for (const approvedDays of [0, 1]) {
      s.filingUnit.ar2441 = { attendance: { approvedDays, otherDays: 1 - approvedDays } };
      const { bar, income, tax } = complete(s, data);
      assert.equal(income.elections.federal, !approvedDays && interest === 29500 ? "standard" : "itemized-income-tax");
      assert.equal(income.estimatedStateLocalIncomeTaxPaid.value, payments[approvedDays]);
      assert.equal(tax("state-income"), payments[0]);
      near(bar.tax.netYearlyTax, totals[approvedDays], "signed tax");
    }
  });
}

for (const { age, pension, bill, totals, payments } of combined) {
  test(`Arkansas combines attendance with ${pension ? "pension type" : "property relief"} on the saved household`, () => {
    const s = changeHome(defaultUsScenario(), "US-AR");
    const data = dataFor(s.home);
    const unit = s.filingUnit;
    unit.filingStatus = "head-of-household";
    unit.dependents = [child(4)];
    unit.dependentCare = { persons: [{ personId: unit.dependents[0].id, ageAtCare: 4, netExpenses: 1500 }] };
    s.household.annualMortgageInterest = 30000;
    const adult = unit.adults[0];
    Object.assign(adult, { grossAnnualWages: 155000, age, annualQualifyingPension: pension });
    for (const other of [undefined, 0, 1]) {
      if (pension) adult.arPension = other === undefined ? undefined : other ? "military" : "ordinary";
      if (bill)
        s.homeOverrides = {
          home: s.home,
          year: s.year,
          annualPropertyBill: other ? 0 : bill,
          propertyReliefAlreadyIncluded: other !== undefined,
        };
      for (const days of [undefined, 0, 1]) {
        unit.ar2441 = days === undefined ? undefined : { attendance: { approvedDays: days, otherDays: 1 - days } };
        const saved = restoreUsScenario(s);
        if (days === undefined && other === undefined) {
          const bar = calculateHousehold(saved, data).results[0];
          assert.equal(bar.tax.netYearlyTax, null);
          assert.equal(bar.tax.eligibleForRanking, false);
          assert.equal(bar.incomeTax.status, "incomplete");
          assert.ok(bar.incomeTax.gaps.some(g => g.path === "ar2441.attendance"));
        } else {
          const { bar, income } = complete(saved, data);
          assert.equal(Number(bar.tax.netYearlyTax?.toFixed(2)), totals[other ?? 0][days ?? 0]);
          assert.equal(income.estimatedStateLocalIncomeTaxPaid.value, payments[other ?? 0][days ?? 0]);
        }
      }
    }
  });
}

test("Arkansas W-2 allocations span $15 for ordinary care and $21 for certified care", () => {
  const s = arkansas([16000, 75000], 33042, 0);
  const data = dataFor(s.home);
  assert.equal(calculateHousehold(s, data).results[0].tax.netYearlyTax, null);
  s.filingUnit.ar2441 = { attendance: { approvedDays: 0, otherDays: 1 } };
  assert.equal(complete(s, data).bar.tax.status, "complete");
  const attendance = { approvedDays: 1, otherDays: 0 };
  s.filingUnit.ar2441 = { attendance };
  assert.equal(calculateHousehold(s, data).results[0].tax.netYearlyTax, null);
  for (const { first, payment, total } of golden.arkansasSplit) {
    s.filingUnit.ar2441 = { attendance, firstSpouseWageAddition: first };
    const { bar, income } = complete(s, data);
    assert.equal(income.estimatedStateLocalIncomeTaxPaid.value, payment);
    assert.equal(bar.tax.netYearlyTax, total);
  }
});

test("Arkansas includes the W-2 split even with ordinary attendance confirmed", () => {
  const s = arkansas([16000, 75000], 33042, 0);
  const data = dataFor(s.home);
  s.filingUnit.ar2441 = { attendance: { approvedDays: 0, otherDays: 1 } };
  s.homeOverrides = { home: s.home, year: s.year, annualPropertyBill: 1, propertyReliefAlreadyIncluded: false };
  assert.equal(calculateHousehold(s, data).results[0].tax.netYearlyTax, null);
  s.homeOverrides.propertyReliefAlreadyIncluded = true;
  assert.equal(complete(s, data).bar.tax.status, "complete");
  s.homeOverrides.propertyReliefAlreadyIncluded = false;
  s.filingUnit.ar2441.firstSpouseWageAddition = 17;
  assert.equal(complete(s, data).bar.tax.netYearlyTax, 10221.5);
});

test("Arkansas combines reimbursed recipients with gross bills at $15 and $16", () => {
  const s = household("US-AR", {
    wages: [50000, 0],
    status: "married-filing-jointly",
    dependents: [child(8), child(9)],
    tenure: "owner",
    overrides: { annualPropertyBill: 9, propertyReliefAlreadyIncluded: false },
  });
  const data = dataFor(s.home);
  const unit = s.filingUnit;
  unit.adults[1].careFullTimeStudent = true;
  unit.dependentCare = {
    persons: unit.dependents.map((c, i) => ({ personId: c.id, ageAtCare: c.age, netExpenses: i ? 0 : 1400 })),
    excludedDependentCareBenefits: 500,
    deemedEarningsMonths: [1, 2, 3, 4, 5].map(month => ({ workerId: unit.adults[1].id, month, reason: "student" })),
  };
  assert.equal(complete(s, data).credit("ar-dependent-care"), 50);
  assert.ok(s.homeOverrides);
  s.homeOverrides.annualPropertyBill = 10;
  assert.equal(calculateHousehold(s, data).results[0].tax.netYearlyTax, null);
  unit.dependentCare.persons[1].netExpenses = 1;
  assert.equal(complete(s, data).credit("ar-dependent-care"), 56);
});

const examples = {
  HI: { wages: [90000, 60000], age: 35, interest: 27000, children: [3, 1] },
  MO: { wages: [40000], age: 68, interest: 15000, children: [] },
  OR: { wages: [50000], age: 33, interest: 11000, children: [4] },
};

for (const state of ["HI", "MO", "OR"] as const) {
  test(`${state} fixes the preliminary payment before recomputing the state return`, () => {
    const { wages, age, interest, children } = examples[state];
    const s = household(`US-${state}`, {
      wages,
      adultAge: age,
      status: state === "HI" ? "married-filing-jointly" : "single",
      dependents: children.map(age => child(age, state === "HI" ? { hiPresenceMonths: 12 } : {})),
      tenure: "owner",
      entries: {
        homeValue: 300000,
        annualTaxableSpending: state === "OR" ? 3500 : 5000,
        annualMortgageInterest: interest,
      },
      overrides: { annualPropertyBill: 6000, ...(state === "MO" && { propertyReliefAlreadyIncluded: true }) },
    });
    if (children.length) {
      for (const a of s.filingUnit.adults) {
        if (state === "HI") Object.assign(a, { hiPresenceMonths: 12, hiDisability: false });
        else a.orSevereDisability = false;
      }
      s.filingUnit.dependentCare = {
        persons: s.filingUnit.dependents.map(c => ({ personId: c.id, ageAtCare: c.age, netExpenses: 6000 })),
      };
    }
    const { income, tax } = complete(s, dataFor(s.home));
    const g = golden.feedback[state];
    near(income.estimatedStateLocalIncomeTaxPaid.value, g.payment, "preliminary payment");
    near(tax("federal-income"), g.federal, "final federal");
    assert.equal(income.stateReturn.bases[0].taxableIncome, g.taxable);
    assert.equal(tax("state-income"), g.state);
  });
}

test("MI withholding before homestead relief can move a standard filer to itemizing", () => {
  for (const g of golden.michigan) {
    const s = household("US-MI", {
      wages: [65000],
      tenure: "owner",
      entries: { homeValue: 300000, annualMortgageInterest: g.interest, annualTaxableSpending: 0 },
      overrides: { annualPropertyBill: 6000, cityEffectivePercentOfGross: 0 },
    });
    const { income, tax } = complete(s, dataFor(s.home));
    assert.equal(income.estimatedStateLocalIncomeTaxPaid.value, 2512);
    assert.equal(tax("state-income"), 802);
    assert.equal(income.elections.federal, g.election);
    assert.equal(income.federal.taxableIncome, g.taxable);
    assert.equal(tax("federal-income"), g.tax);
  }
});

test("MI compares sales with withholding before homestead relief and applies the SALT cap once", () => {
  // Both $1,500 and $3,000 exceed the $802 signed state balance. Only the latter beats $2,512.
  for (const [sales, bill, election, salt] of [
    [1500, 6000, "itemized-income-tax", 8512],
    [3000, 6000, "itemized-sales-tax", 9000],
    [1500, 39000, "itemized-income-tax", 40400],
  ] as const) {
    const home = "US-MI";
    const s = household(home, {
      wages: [65000],
      tenure: "owner",
      entries: { homeValue: 300000, annualMortgageInterest: 15000 },
      overrides: { annualPropertyBill: bill, cityEffectivePercentOfGross: 0 },
    });
    const [r] = calculateHousehold(s, dataFor(home), {
      salesTaxOverride: { home, year: 2026, eligibleGeneralSalesTax: sales },
    }).results;
    assert.equal(r.incomeTax.status, "complete");
    const { federal, elections, stateTaxes } = r.incomeTax.value;
    assert.equal(elections.federal, election);
    assert.equal(federal.allowedSalt, salt);
    assert.equal(federal.adjustedGrossIncome, 65000);
    assert.equal(stateTaxes[0].netIncomeTax, 802);
  }
});

test("IA uses line 18 and both entered local rates even when EITC exceeds gross liability", () => {
  const s = household("US-IA", {
    wages: [20000],
    adultAge: 17,
    dependents: [child(8)],
    overrides: { cityEffectivePercentOfGross: 0.0125, countyEffectivePercentOfGross: 0.00625 },
  });
  const { income, credit } = complete(s, dataFor(s.home));
  assert.equal(credit("ia-eitc"), 664);
  assert.equal(income.estimatedStateLocalIncomeTaxPaid.value, 68 + 2.5 + 1.25);
});

test("DC actual payment including cents and explicit zero replaces the entire estimate", () => {
  for (const payment of [0, 4000.37]) {
    const s = household("US-DC", {
      wages: [80050],
      tenure: "owner",
      adultAge: 69,
      entries: { annualMortgageInterest: 25000 },
      overrides: { annualPropertyBill: 2550, dcIncomeTaxPaid: payment },
    });
    const { income, tax } = complete(s, dataFor(s.home));
    assert.equal(income.estimatedStateLocalIncomeTaxPaid.value, payment);
    assert.equal(income.estimatedStateLocalIncomeTaxPaid.estimated, false);
    near(income.federal.taxableIncome, 46803 - payment, "actual payment");
    assert.equal(tax("state-income"), 2644);
  }
});
