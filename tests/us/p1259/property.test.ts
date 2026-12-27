import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { defaultUsScenario, usScenarioHash } from "../../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { jurisdictionSchema } from "../../../src/us/contracts/values.ts";
import { estimatedParcelBill } from "../../../src/us/engine/defaults/property.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { neBillParcel } from "../../../src/us/engine/state/ne/ptc.ts";
import { assumedAnswer } from "../../../src/us/ui/topics/cards.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import golden from "./golden.json" with { type: "json" };

import review from "./review.json" with { type: "json" };

const year = productionYear(2026);

function owner(code: string, annualPropertyBill: number, grossAnnualWages = 40000, age = 70) {
  const s = defaultUsScenario();
  s.home = jurisdictionSchema.parse(`US-${code}`);
  Object.assign(s.filingUnit.adults[0], { age, grossAnnualWages });
  s.homeOverrides = { home: s.home, year: s.year, annualPropertyBill };
  return s;
}

function price(s: UsScenario) {
  const hash = usScenarioHash(s);
  const [r] = calculateHousehold(
    s,
    { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) },
    { typicalSeniorHomes: [s.home] },
  ).results;
  assert.equal(usScenarioHash(s), hash);
  assert.equal(r.tax.status, "complete");
  const answer = (id: string) => r.assumedAnswers?.find(a => a.control === id);
  assert.equal(r.incomeTax.status, "complete");
  return {
    unrounded: r.tax.netYearlyTax,
    total: r.tax.netYearlyTax.toFixed(2),
    display: r.display,
    answer,
    answers: r.assumedAnswers ?? [],
    sales: r.tax.lines.find(l => l.id === "sales")?.amount,
    taxable: r.incomeTax.value.federal.taxableIncome,
    creditLines: r.incomeTax.value.stateTaxes[0].returnLines,
    recovery: r.incomeTax.value.federal.additionalLines.schedule1Line8z,
  };
}

// Derivations in docs/verification/2026/us/p1259.md.
for (const row of golden) {
  const [code, bill, yes, no] = row as [string, number, number, number];
  for (const included of [undefined, true, false])
    test(`${code} bill ${bill} included ${included}`, () => {
      const s = owner(code, bill, code === "NH" ? 15000 : code === "MN" ? 42000 : code === "VT" ? 0 : 40000);
      if (code === "VT") s.household = { annualMiles: 0, annualTaxableSpending: 0 };
      if (code === "NJ" || code === "WV") {
        const nj = code === "NJ";
        s.filingUnit.filingStatus = "married-filing-jointly";
        s.filingUnit.adults = [70, 68].map((age, i) => ({
          ...s.filingUnit.adults[0],
          age,
          id: `adult-${i + 1}`,
          grossAnnualWages: nj ? (i ? 36000 : 54000) : 0,
          ...(!i && { annualQualifyingPension: nj ? 120000 : 11000 }),
          unfiledSocialSecurity: { gross: nj ? 20000 : 12000 },
        }));
      }
      assert.ok(s.homeOverrides);
      if (included !== undefined) s.homeOverrides.propertyReliefAlreadyIncluded = included;
      const r = price(s);
      assert.equal(r.total, ((included ?? code !== "MN") ? yes : no).toFixed(2));
      if (code === "VT") assert.equal(r.display?.vtHomestead?.listedHousesiteValue, bill / 0.016);
    });
}

test("NJ H1 pension qualification alone keeps ordinary ANCHOR", () => {
  const s = owner("NJ", 2000, 25000, 30);
  for (const value of [false, true]) {
    s.filingUnit.adults[0].njPensionDisability = value;
    assert.equal(price(s).total, "4326.88");
  }
  s.filingUnit.njPropertyPayments = 0;
  assert.equal(price(s).total, "5826.88");
});

test("NJ H, prior election, cash ceiling and explicit zero", () => {
  for (const [bill, cash, h] of [
    [900, 850, 800],
    [4500, 1987.5, 4000],
  ]) {
    const s = owner("NJ", bill);
    const r = price(s);
    assert.ok(r.answer("njPropertyPayments")?.effective.includes(`$${cash.toLocaleString("en-US")}`));
    s.filingUnit.njWorksheetH = h;
    assert.equal(price(s).total, r.total);
    s.filingUnit.njPropertyPayments = cash;
    assert.equal(price(s).total, r.total);
    s.filingUnit.njPropertyPayments = 0;
    assert.equal(price(s).total, (Number(r.total) + cash).toFixed(2));
  }
});

test("KS current value and first appraisal have different limits on the claim", () => {
  const s = owner("KS", 8000);
  s.household.homeValue = 252600;
  assert.equal(price(s).total, "14578.91");
  delete s.household.homeValue;
  assert.ok(s.homeOverrides);
  s.homeOverrides.annualPropertyBill = 4500;
  const ans = price(s).answer("");
  assert.ok(ans);
  assert.match(assumedAnswer(ans, s.home, false, s.home).value, /300,000.*3,900/);
  s.homeOverrides.ksHomestead = { svrBaseYear: false };
  assert.equal(price(s).total, "11301.91");
});

test("entered local facts override inferred assessments and payments", () => {
  const mi = owner("MI", 8000);
  assert.ok(mi.homeOverrides);
  mi.homeOverrides.miHomesteadTaxableValueExcludingFarmland = 0;
  assert.equal(price(mi).total, "12215.23");
  const ma = owner("MA", 15000);
  ma.filingUnit.maAssessedValue = 0;
  assert.equal(price(ma).total, "18930.45");
  const nh = owner("NH", 1000, 15000);
  nh.nhHomesteadRelief = { assessedValueAfterExemptions: 0 };
  assert.equal(price(nh).total, "2209.49");
  const ne = owner("NE", 8000);
  assert.ok(ne.homeOverrides);
  ne.homeOverrides.nePtcQualifiedPaid = 0;
  assert.equal(price(ne).total, "14099.25");
});

test("MN qualifying line 13 and the first excluded dollar, explicit history wins", () => {
  for (const [wages, refund] of [
    [147789, 2422],
    [147790, 0],
  ]) {
    const s = owner("MN", 4000, wages);
    s.filingUnit.adults[0].annualHealthPremium = 0;
    assert.ok(s.homeOverrides);
    const expected = price(s).total;
    s.homeOverrides.propertyReliefAlreadyIncluded = false;
    assert.equal(price(s).total, expected);
    s.homeOverrides.propertyReliefAlreadyIncluded = true;
    const before = Number(price(s).total);
    assert.equal(expected, (before - refund).toFixed(2));
    s.homeOverrides.propertyReliefAlreadyIncluded = false;
    s.homeOverrides.mnHomesteadRefundReceived = { priorYearHouseholdIncome: 45000 };
    assert.equal(price(s).total, (before - 2422).toFixed(2));
  }
});

test("the result names the relief option for a bill before separate payments", () => {
  for (const [code, age, included] of [
    ["KS", 70, true],
    ["NJ", 70, true],
    ["WV", 70, true],
    ["NE", 70, true],
    ["MN", 70, false],
    ["WY", 35, false],
    ["NM", 35, false],
    ["NJ", 35, false],
  ] as const) {
    const s = owner(code, 4000, 40000, age);
    const result = price(s);
    const relief = result.answer("relief");
    assert.ok(relief && s.homeOverrides);
    assert.equal(
      assumedAnswer(relief, s.home, false, s.home).value,
      `On the bill only (select ${included ? "Yes" : "No"} before separate payments)`,
    );
    s.homeOverrides.propertyReliefAlreadyIncluded = included;
    assert.equal(price(s).total, result.total, code);
  }
});

test("NJ does not assume lower prior income when confirming the example", () => {
  for (const [wages, cash] of [
    [210000, 3112.5],
    [510000, 0],
  ]) {
    const s = owner("NJ", 9000, wages);
    const r = price(s);
    assert.ok(r.answer("njPropertyPayments")?.effective.startsWith(`$${cash.toLocaleString("en-US")} total`));
    assert.equal(r.answer("njWorksheetH")?.effective, "$9,000");
    delete s.homeOverrides;
    assert.equal(price(s).total, r.total);
    s.filingUnit.njPropertyPayments = cash;
    s.filingUnit.njWorksheetH = 9000;
    assert.equal(price(s).total, r.total);
  }
});

test("NJ entering a displayed payment preserves the cents used on the return", () => {
  const s = owner("NJ", 8000);
  const result = price(s);
  assert.match(result.answer("njPropertyPayments")?.effective ?? "", /^\$3,348\.61 total/);
  const field = fieldsFor("Home", s, viewSchema.parse({})).find(f => f.id === "njPropertyPayments");
  assert.ok(field?.set);
  field.set("3348.61");
  assert.equal(s.filingUnit.njPropertyPayments, 3348.61);
  assert.equal(price(s).total, result.total);
  field.set("3349");
  assert.equal(price(s).total, (Number(result.total) - 0.39).toFixed(2));
  s.filingUnit.njPropertyPayments = 3348.61;
  assert.equal(price(s).total, result.total);
});

for (const row of review.cutoffs) {
  const [code, value, bill, total] = row as [string, number, number, number];
  test(`${code} whole-dollar estimate at the last eligible levy`, () => {
    const s = owner(code, bill);
    s.household.homeValue = value;
    for (const entered of [undefined, true, false]) {
      if (entered === undefined) delete s.homeOverrides;
      else
        s.homeOverrides = {
          home: s.home,
          year: s.year,
          annualPropertyBill: bill,
          ...(entered && { propertyReliefAlreadyIncluded: true }),
        };
      const r = price(s);
      assert.equal(Number(r.total), total);
      const levy = r.display?.annualOwnerTax;
      assert.ok(levy?.status === "available");
      assert.equal(levy.value, bill);
      confirm(s, r, bill);
    }
  });
}

test("PAS uses NJ line 20a once and excludes previously taxed annuity principal", () => {
  const s = owner("NJ", 9000, 140000);
  Object.assign(s.filingUnit.adults[0], {
    annualHealthPremium: 0,
    annualQualifyingPension: 20000,
    njTaxablePension: 20000,
    njGrossPension: 40000,
  });
  for (const typed of [true, false]) {
    if (!typed) delete s.homeOverrides;
    const r = price(s);
    assert.equal(Number(r.total), review.basis);
    assert.match(
      r.answer("njPropertyPayments")?.effective ?? "",
      /\$3,612\.5 total.*PAS income \$160,000.*Freeze \$500/,
    );
    assert.equal(r.answer("njWorksheetH")?.effective, "$8,000");
  }
  s.filingUnit.adults[0].njTaxablePension = 0;
  assert.match(price(s).answer("njPropertyPayments")?.effective ?? "", /PAS income \$140,000/);
});

test("NJ annuity basis never becomes another state’s property income", () => {
  for (const [code, , bill] of homes) {
    if (code === "NJ") continue;
    const s = owner(code, Math.round(bill), 15000);
    const a = s.filingUnit.adults[0];
    a.annualQualifyingPension = 20000;
    for (const typed of [true, false]) {
      if (!typed) delete s.homeOverrides;
      delete a.njGrossPension;
      const before = price(s);
      a.njGrossPension = 40000;
      const after = price(s);
      assert.equal(after.total, before.total, code);
      assert.deepEqual(after.creditLines, before.creditLines, code);
    }
  }
});

test("NJ a bill displayed as zero earns no $50 credit", () => {
  for (const homeValue of [31, 32]) {
    const bill = homeValue === 31 ? 0 : 1;
    const s = owner("NJ", bill, 49000, 35);
    s.household.homeValue = homeValue;
    const typed = price(s);
    delete s.homeOverrides;
    const blank = price(s);
    for (const r of [blank, typed])
      assert.equal(r.creditLines["credit:nj-property-tax-election:applied"] ?? 0, bill ? 50 : 0);
    assert.equal((blank.unrounded - typed.unrounded).toFixed(2), bill ? "-0.49" : "0.50");
  }
});

for (const withCare of [true, false]) {
  test(`NJ blank share matches zero with ${withCare ? "unused credits" : "negative taxable income"}`, () => {
    const s = owner("NJ", withCare ? 10000 : 12000, withCare ? 43000 : 29900, 35);
    s.filingUnit.adults[0].annualHealthPremium = 0;
    s.household.annualMortgageInterest = withCare ? 19500 : 20000;
    if (withCare) {
      s.filingUnit.filingStatus = "head-of-household";
      s.filingUnit.dependents.push({
        id: "child-1",
        age: 7,
        eligibleSsn: true,
        monthsInHome: 12,
        relationship: "child",
        fullTimeStudent: false,
        permanentlyDisabled: false,
        eitcQualifyingChild: true,
        childTaxCreditQualifyingChild: true,
        otherDependentCreditEligible: false,
      });
      s.filingUnit.dependentCare = { persons: [{ personId: "child-1", ageAtCare: 7, netExpenses: 3000 }] };
    }
    const expected = withCare ? review.njNoBenefit.unusedCredits : review.njNoBenefit.negativeIncome;
    for (const cash of [undefined, 1500]) {
      s.filingUnit.njPropertyPayments = cash;
      const r = price(s);
      assert.equal(r.recovery, 0);
      assert.equal(Number(r.total), expected);
      assert.equal(r.answer("njTaxableRecovery")?.effective, "$0");
    }
    s.filingUnit.njTaxableRecovery = 0;
    const confirmed = price(s);
    assert.equal(Number(confirmed.total), expected);
    assert.equal(confirmed.answer("njTaxableRecovery"), undefined);
    s.filingUnit.njTaxableRecovery = 1500;
    const entered = price(s);
    assert.equal(entered.recovery, 1500);
    assert.equal(entered.total, withCare ? "9966.72" : "14180.98");
    assert.equal(entered.answer("njTaxableRecovery"), undefined);
  });
}

for (const age of [35, 62]) {
  test(`NJ age ${age} ordinary bill confirmation stays under the $50,000 sales boundary`, () => {
    const s = owner("NJ", 40015, 49000, age);
    s.filingUnit.adults[0].annualHealthPremium = 0;
    s.household.homeValue = 2496895;
    const typed = price(s);
    delete s.homeOverrides;
    const blank = price(s);
    const expected = review.njOrdinary;
    assert.equal(Number(typed.total), expected.typed);
    assert.equal(Number(blank.total), expected.blank);
    assert.equal(blank.sales, typed.sales);
    for (const r of [blank, typed]) {
      assert.equal(r.recovery, expected.share);
      assert.equal(r.answer("njTaxableRecovery")?.effective, "$0");
    }
    s.filingUnit.njPropertyPayments = 1500;
    s.filingUnit.njTaxableRecovery = 0;
    assert.equal(price(s).total, blank.total);
    s.homeOverrides = { home: s.home, year: s.year, annualPropertyBill: 40015 };
    assert.equal(price(s).total, typed.total);
  });

  test(`NJ age ${age} blank line 8z stays zero for every current election`, () => {
    const s = owner("NJ", 16000, 49000, age);
    s.filingUnit.adults[0].annualHealthPremium = 0;
    s.filingUnit.njPropertyPayments = 1500;
    const blank = price(s);
    const expected = review.njItemized;
    assert.equal(blank.answer("njTaxableRecovery")?.effective, "$0");
    assert.equal(blank.recovery, expected.share);
    assert.equal(Number(blank.total), expected.total);
    const field = fieldsFor("Home", s, view).find(f => f.id === "njTaxableRecovery");
    assert.ok(field?.set);
    field.set("785.16");
    assert.equal(price(s).recovery, 785.16);
    assert.equal(Number(price(s).total), expected.enteredCents);
    field.set("0");
    assert.equal(price(s).total, blank.total);
    assert.equal(Number(price(s).total), expected.total);
  });

  test(`NJ age ${age} Schedule A spending includes the same line 8z with every entry order`, () => {
    for (const order of [
      ["bill", "cash", "share"],
      ["cash", "bill", "share"],
      ["cash", "share", "bill"],
    ]) {
      const s = owner("NJ", 20000, 49000, age);
      s.filingUnit.adults[0].annualHealthPremium = 0;
      const bill = s.homeOverrides;
      delete s.homeOverrides;
      for (const step of order) {
        if (step === "bill") s.homeOverrides = bill;
        if (step === "cash") s.filingUnit.njPropertyPayments = 1500;
        if (step === "share") s.filingUnit.njTaxableRecovery = 1500;
        const r = price(s);
        if (!s.homeOverrides) continue;
        const entered = s.filingUnit.njTaxableRecovery !== undefined;
        assert.equal(r.recovery, entered ? 1500 : 0);
        assert.equal(Number(r.total), entered ? review.salesBand.entered : review.salesBand.blank);
      }
    }
  });
}

test("NJ offsetting recovery cents keep the first dollar of the federal table row", () => {
  const s = owner("NJ", 16101, 48500, 62);
  s.household.homeValue = 1004696;
  s.filingUnit.adults[0].annualHealthPremium = 0;
  const expected = review.njTable;
  for (const share of [undefined, expected.share]) {
    s.filingUnit.njPropertyPayments = share === undefined ? undefined : 1500;
    s.filingUnit.njTaxableRecovery = share;
    for (const bill of [undefined, 16101]) {
      s.homeOverrides = bill === undefined ? undefined : { home: s.home, year: s.year, annualPropertyBill: bill };
      const r = price(s);
      assert.equal(r.recovery, share ?? 0);
      assert.equal(r.taxable, share === undefined ? 31524.94 : expected.taxable);
      assert.equal(Number(r.total), share === undefined ? expected.blank : expected.total);
    }
  }
});

test("the NJ home sets the shared sales band at the first eligible dollar, even when priced second", () => {
  const data = {
    ...year,
    jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-IN" || j.jurisdiction === "US-NJ"),
  };
  for (const wages of [48499, 48500]) {
    const s = owner("NJ", 20000, wages, 35);
    s.filingUnit.adults[0].annualHealthPremium = 0;
    for (const share of [undefined, 1500, 0]) {
      if (share !== undefined) Object.assign(s.filingUnit, { njPropertyPayments: 1500, njTaxableRecovery: share });
      const { results, quantities } = calculateHousehold(s, data, { typicalSeniorHomes: ["US-IN", "US-NJ"] });
      const spending = quantities.annualTaxableSpending;
      assert.ok(spending.status === "available");
      assert.equal(spending.value, (wages === 48500 && share === 1500 ? 748 : 694) / 0.0663);
      const nj = results.find(r => r.jurisdiction === s.home);
      assert.ok(nj?.incomeTax.status === "complete");
      assert.equal(nj.incomeTax.value.federal.adjustedGrossIncome, wages + (share ?? 0));
    }
  }
});

test("value-derived and typed bills use one original roll", () => {
  for (const [i, value] of [126300, 505200].entries()) {
    const s = owner("KS", i ? 6000 : 1500);
    if (!i) s.filingUnit.adults[0].annualHealthPremium = 0;
    s.household.homeValue = value;
    assert.equal(Number(price(s).total), review.ksByValue[i]);
    delete s.homeOverrides;
    assert.equal(Number(price(s).total), review.ksByValue[i]);
  }
  for (const [i, pension] of [42000, 30000].entries()) {
    const s = owner("NJ", 4500);
    if (!i) s.filingUnit.adults[0].annualHealthPremium = 0;
    s.household.homeValue = 265400;
    assert.equal(Number(price(s).total), review.halfNj[i]);
    delete s.homeOverrides;
    assert.equal(Number(price(s).total), review.halfNj[i]);
    const p = owner("NJ", 9001, 0);
    p.filingUnit.adults[0].annualQualifyingPension = pension;
    assert.equal(Number(price(p).total), review.priorElection[i]);
    assert.match(price(p).answer("njPropertyPayments")?.effective ?? "", /NJ gross \$40,000.*ANCHOR \$1,550/);
  }
});

test("NE gross levy preserves the half-cent on the printed general credit", () => {
  const s = owner("NE", 0);
  delete s.homeOverrides;
  s.household.homeValue = 94500;
  const bill = price(s).display?.annualOwnerTax;
  assert.ok(bill?.status === "available");
  const rules = year.jurisdictions.find(j => j.jurisdiction === s.home)?.housingCredits;
  assert.ok(rules);
  const { credit } = neBillParcel(rules, 279200, 1132.25, 1574.63838, true);
  assert.equal(credit, 383.23);
  assert.equal((1574.63838 - credit).toFixed(5), "1191.40838");
  assert.equal(bill.value, 1191);
});

test("the Kansas Home field offers the claim value and explains the comparison", () => {
  const s = owner("KS", 8000, 20000);
  s.filingUnit.adults[0].annualHealthPremium = 0;
  const estimate = topicEstimate({ scenario: s, destination: "US-NJ", chartMembers: [s.home, "US-NJ"] }, year, [
    "US-DC",
  ]);
  const field = fieldsFor("Home", s, viewSchema.parse({ destination: "US-NJ" }), estimate).find(
    f => f.id === "homeValue",
  );
  assert.ok(field?.set);
  assert.equal(field.entry, "673600");
  assert.match(field.hint ?? "", /shared value of \$252,600/);
  assert.equal(Number(price(s).total), review.ksByBill);
  field.set(field.entry);
  assert.equal(Number(price(s).total), review.ksByBill);
});

test("PAS line 27 and M1PR lines 6, 10 and 13 follow accepted contributions", () => {
  for (const code of ["NJ", "MN"] as const) {
    const s = owner(code, code === "NJ" ? 9000 : 4000, code === "NJ" ? 180000 : 160000);
    Object.assign(s.filingUnit.adults[0], { traditional401kAnnual: 20000, annualHealthPremium: 0 });
    assert.equal(Number(price(s).total), review.deferred[code]);
    delete s.homeOverrides;
    assert.equal(Number(price(s).total), review.deferred[code]);
  }
  for (const joint of [false, true]) {
    const limit = joint ? 15000 : 7500;
    for (const amount of [limit - 1, limit, limit + 1, 20000]) {
      const s = owner("MN", 4000, 147790 + Math.min(amount, limit) + 1000);
      const a = s.filingUnit.adults[0];
      Object.assign(a, {
        annualHealthPremium: 1000,
        healthPremiumTreatment: "section125",
        traditional401kAnnual: amount,
      });
      if (joint) {
        s.filingUnit.filingStatus = "married-filing-jointly";
        s.filingUnit.adults.push({
          ...a,
          id: "other",
          annualHealthPremium: 0,
          grossAnnualWages: 0,
          traditional401kAnnual: 0,
        });
      }
      const history = () => price(s).answers.find(a => a.label === "Minnesota example’s M1PR history")?.effective ?? "";
      assert.match(history(), /\$142,490/);
      a.grossAnnualWages--;
      assert.match(history(), /\$45,000/);
    }
  }
});

test("NJ Freeze cutoffs use PAS wages before Section 125 but after traditional deferrals", () => {
  for (const income of [168268, 168269, 172475, 172476]) {
    const s = owner("NJ", 9000, income + 20000);
    Object.assign(s.filingUnit.adults[0], {
      traditional401kAnnual: 20000,
      annualHealthPremium: 1000,
      healthPremiumTreatment: "section125",
    });
    const r = price(s);
    assert.match(r.answer("njPropertyPayments")?.effective ?? "", income <= 168268 ? /Freeze \$500/ : /Freeze \$0/);
    assert.equal(r.answer("njWorksheetH")?.effective, income <= 172475 ? "$8,000" : "$9,000");
  }
});

test("M1PR line 10 also counts Roth contributions without a second line 6 addback", () => {
  const s = owner("MN", 4000, 155290);
  const a = s.filingUnit.adults[0];
  Object.assign(a, { roth401kAnnual: 8000, annualHealthPremium: 0 });
  const history = () => price(s).answers.find(a => a.label === "Minnesota example’s M1PR history")?.effective ?? "";
  assert.match(history(), /\$142,490/);
  a.grossAnnualWages--;
  assert.match(history(), /\$45,000/);
});

for (const [code, bill, wages, id, amount] of [
  ["KS", 4500, 40000, "ks-svr-deferred", 600],
  ["NE", 8000, 40000, "ne-community-college-credit", 118],
  ["MA", 5000, 40000, "ma-senior-circuit-breaker", 1070],
  ["MI", 3000, 40000, "mi-homestead-credit", 1032],
  ["NH", 1000, 15000, "nh-low-moderate-property-relief", 68.94],
  ["WV", 1000, 15000, "wv-senior-citizens-property-tax-credit", 200],
  ["WV", 1000, 15000, "wv-homestead-excess-property-tax-credit", 200],
  ["VT", 4000, 40000, "vt-owner-property-credit", 0],
] as const) {
  test(`${id} on equivalent Box 1 pay with and without deferrals and premiums`, () => {
    for (const [traditional401kAnnual, annualHealthPremium] of [
      [0, 0],
      [20000, 0],
      [0, 1000],
      [20000, 1000],
    ]) {
      const s = owner(code, bill, wages + traditional401kAnnual + annualHealthPremium);
      Object.assign(s.filingUnit.adults[0], {
        traditional401kAnnual,
        annualHealthPremium,
        healthPremiumTreatment: "section125",
      });
      assert.equal(
        price(s).creditLines[`credit:${id}:applied`] ?? 0,
        amount,
        `${traditional401kAnnual}, ${annualHealthPremium}`,
      );
    }
  });
}

test("a confirmed NJ payment keeps a zero taxable share for a younger owner with a blank bill", () => {
  const s = owner("NJ", 0, 175000, 35);
  delete s.homeOverrides;
  s.household.annualMortgageInterest = 16000;
  const before = price(s);
  assert.equal(before.recovery, 0);
  s.filingUnit.njPropertyPayments = 1000;
  const confirmed = price(s);
  assert.equal(confirmed.recovery, 0);
  assert.equal(confirmed.total, before.total);
  s.filingUnit.njTaxableRecovery = 0;
  assert.equal(price(s).total, before.total);
  s.filingUnit.njTaxableRecovery = 1000;
  assert.equal(price(s).total, (Number(before.total) + 240).toFixed(2));
});

test("NJ only taxes an entered share of the payment, including when itemizing", () => {
  for (const [bill, wages, premium, cash, expected, zero] of review.recovery) {
    assert.ok(bill && wages && cash && expected && zero);
    const s = owner("NJ", bill, wages, 62);
    if (premium !== null) s.filingUnit.adults[0].annualHealthPremium = premium;
    for (const entry of [undefined, cash]) {
      s.filingUnit.njPropertyPayments = entry;
      const r = price(s);
      assert.equal(Number(r.total), zero);
      assert.equal(r.recovery, 0);
      assert.equal(r.answer("njTaxableRecovery")?.effective, "$0");
    }
    s.filingUnit.njTaxableRecovery = cash;
    assert.equal(Number(price(s).total), expected);
    assert.equal(price(s).recovery, cash);
    s.filingUnit.njTaxableRecovery = 0;
    assert.equal(Number(price(s).total), zero);
  }
  for (const bill of [6000, 37500, 40000]) {
    const s = owner("NJ", bill, 100000, 62);
    s.filingUnit.adults[0].annualHealthPremium = 0;
    s.household.annualMortgageInterest = bill === 6000 ? 0 : 18000;
    for (const cash of [undefined, 1500]) {
      s.filingUnit.njPropertyPayments = cash;
      assert.equal(price(s).recovery, 0);
    }
    const field = fieldsFor("Home", s, view).find(f => f.id === "njTaxableRecovery");
    assert.ok(field?.set);
    const before = price(s);
    field.set("0");
    assert.equal(s.filingUnit.njTaxableRecovery, 0);
    assert.equal(price(s).total, before.total);
    field.set("582.64");
    assert.equal(s.filingUnit.njTaxableRecovery, 582.64);
    assert.equal(price(s).recovery, 582.64);
  }
});

// Independent inverses of the nine published examples. Dollar amounts
// before fixed exemptions are used only to construct Home inputs.
const homes = [
  ["KS", 252600, 3000, 0, 40000],
  ["NJ", 530800, 9000, 0, 40000],
  ["MN", 353800, 4000, 0, 42000],
  ["NE", 279200, 3520.014928, 0, 40000],
  ["MA", 626900, 5000, 0, 40000],
  ["MI", 269500, 3000, 0, 40000],
  ["NH", 487100, 5744, 3446.4, 15000],
  ["VT", 359800, 4000, 0, 40000],
  ["WV", 176300, 2200, 200, 15000],
] as const;

// The only upward cliffs for these households. The last qualifying
// dollar is included. The H limit and the SVR limit are independent.
const cliffs: Record<string, number[]> = {
  KS: [(350000 * 3000) / 252600, (350000 * 3000) / 200000],
  MA: [1371000 * 0.01],
  MI: [169800 * 0.03],
};
test("the nine example bills round once at the Home precision", () => {
  for (const [code] of homes) {
    const state = jurisdictionSchema.parse(`US-${code}`);
    assert.equal(estimatedParcelBill(state, 3000.499), 3000);
    assert.equal(estimatedParcelBill(state, 3000.5), 3001);
  }
});

const view = viewSchema.parse({});
function confirmationTopic(id: string) {
  return /^(njSpecialExclusion|njDisabled-|njPriorDisability-|njPensionDisability-|mnDisabilityIncome-|wvSurvivor|wvHeptcOtherIncome|miSpecialExemption|miOtherReceipts|miAdditionalPremiums)/.test(
    id,
  )
    ? "Retirement"
    : "Home";
}

function confirm(s: UsScenario, r: ReturnType<typeof price>, bill: number) {
  const entries: [string, string][] = [];
  const code = s.home.slice(3);
  for (const a of r.answers) {
    if (!a.control) continue;
    const money = /^\$([\d,.]+)/.exec(a.effective)?.[1]?.replaceAll(",", "");
    const value =
      a.control === "annualPropertyBill" || a.effective === "Full bill before advances"
        ? String(bill)
        : a.reliefChoice
          ? String(a.reliefChoice === "Yes")
          : a.control === "nhDp8Town"
            ? "manchester"
            : a.control === "nhDp8Share"
              ? "100"
              : a.effective === "No" || a.effective === "Yes"
                ? String(a.effective === "Yes")
                : a.effective === "None"
                  ? "none"
                  : money;
    assert.ok(value, `${code} ${a.control} ${a.effective}`);
    entries.push([a.control, value]);
  }
  if (r.display?.ksExampleValue !== undefined)
    entries.push(["homeValue", String(Math.round(r.display.ksExampleValue))]);
  const edit = (draft: UsScenario, id: string, value: string) => {
    if (id === "njTaxableRecovery" && !draft.filingUnit.njPropertyPayments) {
      const payment = entries.find(([key]) => key === "njPropertyPayments");
      assert.ok(payment);
      edit(draft, ...payment);
    }
    const topic = confirmationTopic(id);
    const nh =
      code === "NH"
        ? {
            towns: [
              { id: "manchester", label: "Manchester", equalizationRatio: 0.648, stateEducationTaxPerThousand: 0.99 },
            ],
            incomplete: false,
          }
        : undefined;
    const field = () =>
      fieldsFor(topic, draft, view, undefined, false, undefined, undefined, nh).find(f => f.id === id);
    if (!field() && draft.homeOverrides?.annualPropertyBill === undefined)
      edit(draft, "annualPropertyBill", String(bill));
    const f = field();
    assert.ok(f?.set, `${code} ${id}`);
    f.set(value);
  };
  for (const group of [...entries.map(e => [e]), entries]) {
    const copy = structuredClone(s);
    for (const e of group) edit(copy, ...e);
    const next = price(copy);
    assert.ok(next.total === r.total, `${code} ${bill} ${JSON.stringify(group)} ${r.total} -> ${next.total}`);
  }
}

for (const [code, median, gross, exemption, wages] of homes) {
  test(`${code} levy continuity and independent Home answer confirmations`, () => {
    const typical = owner(code, 0, wages);
    delete typical.homeOverrides;
    const original = price(typical);
    const estimate = Math.round(gross - exemption);
    const originalLevy = original.display?.annualOwnerTax;
    assert.ok(originalLevy?.status === "available");
    assert.equal(originalLevy.value, estimate);
    confirm(typical, original, estimate);
    const amounts = new Set(Array.from({ length: 20 }, (_, i) => (i + 1) * 1000));
    for (const center of [estimate, ...(code === "NJ" ? [4500] : code === "KS" ? [1500, 6000] : [])])
      for (const d of [-1, 0, 1]) amounts.add(center + d);
    const previous = new Map<string, { bill: number; total: number }>();
    for (const bill of [...amounts].sort((a, b) => a - b)) {
      const blank = structuredClone(typical);
      blank.household.homeValue = Math.round((median * (bill + exemption)) / gross);
      const typed = owner(code, bill, wages);
      const confirmed = structuredClone(typed);
      assert.ok(confirmed.homeOverrides);
      confirmed.homeOverrides.propertyReliefAlreadyIncluded = code !== "MN";
      const estimated = price(blank);
      const levy = estimated.display?.annualOwnerTax;
      assert.ok(levy?.status === "available");
      assert.equal(levy.value, bill);
      for (const [path, s] of [
        ["blank", blank],
        ["typed", typed],
        ["confirmed", confirmed],
      ] as const) {
        const r = path === "blank" ? estimated : price(s);
        // The market value and the estimated bill are both whole dollars.
        const actual: number = path === "blank" ? levy.value : bill;
        const total = r.unrounded;
        const last = previous.get(path);
        const boundary = last && cliffs[code]?.find(limit => last.bill <= limit && limit < actual);
        if (last && !boundary)
          assert.ok(
            Math.round(Math.abs(total - last.total) * 100) <= Math.round((actual - last.bill) * 100),
            `${path} ${last.bill} -> ${bill}: ${last.total} -> ${total}`,
          );
        previous.set(path, { bill: actual, total });
        assert.equal(r.total, estimated.total, `${path} ${bill} vs blank ${estimated.total} -> ${total}`);
        confirm(s, r, bill);
      }
    }
  });
}
// Re-enter every editable NJ answer, including prerequisites. Visit every
// reachable prefix through length three and a complete confirmation. Orders
// that produce the exact same draft can reuse its deterministic price.
function confirmNj(s: UsScenario) {
  const initial = price(s);
  const levy = initial.display?.annualOwnerTax;
  assert.ok(levy?.status === "available");
  const bill = String(Math.round(levy.value));
  const entries = new Map([["annualPropertyBill", bill]]);
  for (const a of initial.answers) {
    if (!a.control) continue;
    const value =
      a.control === "annualPropertyBill" || a.effective === "Home bill"
        ? bill
        : a.reliefChoice
          ? String(a.reliefChoice === "Yes")
          : a.effective === "No"
            ? "false"
            : /^\$([\d,.]+)/.exec(a.effective)?.[1].replaceAll(",", "");
    assert.ok(value, JSON.stringify(a));
    entries.set(a.control, value);
  }
  const seen = new Set<string>();
  function visit(before: UsScenario, left: string[], order: string[]) {
    let reachable = false;
    for (const key of left) {
      if (key === "njTaxableRecovery" && !before.filingUnit.njPropertyPayments) continue;
      const draft = structuredClone(before);
      const topic = confirmationTopic(key);
      const field = fieldsFor(topic, draft, view).find(f => f.id === key);
      assert.ok(field?.set, key);
      const value = entries.get(key);
      assert.ok(value);
      field.set(value);
      const next = [...order, key];
      reachable = true;
      const id = JSON.stringify(draft);
      if (!seen.has(id)) {
        seen.add(id);
        const result = price(draft);
        const tolerance = next.includes("annualPropertyBill") && !initial.display?.seniorLaunchParcel ? 500 : 0;
        const delta = Math.round(Number(result.total) * 100) - Math.round(Number(initial.total) * 100);
        assert.ok(Math.abs(delta) <= tolerance, `${id} ${next} ${initial.total} -> ${result.total}`);
        assert.equal(result.recovery, initial.recovery, id);
        assert.equal(result.sales, initial.sales, id);
      }
      if (left.length > 1 && (next.length < 3 || next.every((k, i) => k === [...entries.keys()][i])))
        visit(
          draft,
          left.filter(k => k !== key),
          next,
        );
    }
    assert.ok(reachable, JSON.stringify(left));
  }
  visit(s, [...entries.keys()], []);
}

for (const status of ["single", "married-filing-jointly", "head-of-household"] as const) {
  test(`NJ ${status} confirms the displayed owner history in every order`, () => {
    // Rotate through both sides of the ANCHOR cap, Worksheet H ceiling,
    // standard deduction, SALT cap and $50,000 sales band. Include the
    // PAS example's different relation between home value and levy.
    const wages = [30000, 48500, 49000, 49500, 50000, 100000, 150000, 150001, 168268, 172475, 200000];
    const standard = status === "single" ? 16100 : status === "head-of-household" ? 24150 : 32200;
    for (const age of [25, 35, 62, 65, 70, 75]) {
      const rate = age === 70 ? 9000 / 530800 : 23015962900 / 1436187203700;
      const centers = [1000, 1500, 4500, 15000, standard - 885.16, standard, 40400 - 885.16, 40015, 40400];
      for (const [i, cash] of [undefined, 0, 500, 1500].entries()) {
        for (const [j, center] of centers.entries()) {
          for (const side of [-1, 0, 1]) {
            const pay = wages[(age + i + 3 * j + side) % wages.length];
            const s = owner("NJ", 0, pay, age);
            delete s.homeOverrides;
            s.household.homeValue = Math.round((center + side) / rate);
            const u = s.filingUnit;
            u.filingStatus = status;
            u.adults[0].annualHealthPremium = 0;
            if (cash !== undefined) u.njPropertyPayments = cash;
            if (status === "married-filing-jointly") {
              const second = Math.floor(pay / 3);
              u.adults[0].grossAnnualWages -= second;
              u.adults.push({ ...u.adults[0], id: "adult-2", grossAnnualWages: second });
            } else if (status === "head-of-household") {
              u.dependents.push({
                id: "child-1",
                age: 4,
                eligibleSsn: true,
                monthsInHome: 12,
                relationship: "child",
                fullTimeStudent: false,
                permanentlyDisabled: false,
                eitcQualifyingChild: true,
                childTaxCreditQualifyingChild: true,
                otherDependentCreditEligible: false,
              });
            }
            confirmNj(s);
          }
        }
      }
    }
  });
}
