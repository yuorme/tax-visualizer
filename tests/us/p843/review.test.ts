import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { filedSeniorState } from "../filed-senior-state.ts";
import { input as filed, complete as unwrap } from "../p6c-sc/helpers.ts";
import { household, year } from "../p414-midwest/production.ts";
import golden from "./review.json" with { type: "json" };

function run(s: UsScenario) {
  const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) };
  const saved = parseScenario(JSON.parse(JSON.stringify(s)));
  const bar = calculateHousehold(saved, data).results[0];
  assert.deepEqual(bar.tax, calculateHousehold(s, data).results[0].tax);
  return bar;
}
function total(s: UsScenario) {
  const bar = run(s);
  assert.ok(bar.tax.netYearlyTax !== null, JSON.stringify(bar.incomeTax));
  return Number(bar.tax.netYearlyTax.toFixed(2));
}
function gap(s: UsScenario, pattern: RegExp) {
  const bar = run(s);
  assert.equal(bar.tax.netYearlyTax, null);
  assert.match(JSON.stringify(bar.incomeTax), pattern);
}
function owner(home: UsScenario["home"], wages: number, bill: number, adultAge = 70) {
  return household(home, {
    wages: [wages],
    adultAge,
    tenure: "owner",
    overrides: { annualPropertyBill: bill, propertyReliefAlreadyIncluded: false },
  });
}
const retirement = (s: UsScenario, id: string) => {
  const field = fieldsFor("Retirement", s, viewSchema.parse({})).find(f => f.id === id);
  assert.ok(field?.set, id);
  return field.set;
};

for (const code of ["US-GA", "US-NC", "US-SC"] as const) {
  const key = code === "US-GA" ? "gaPension" : code === "US-NC" ? "ncPension" : "scPension";
  for (const [i, wages] of [80000, 100000].entries()) {
    test(`${code} filed and saved $100 pension at ${wages}`, () => {
      const s = household(code, { wages: [wages], adultAge: 70 });
      const a = s.filingUnit.adults[0];
      a.annualQualifyingPension = 100;
      const tax = () => filedSeniorState(parseScenario(s), wages + 100).tax.netIncomeTax;
      const ordinary = golden[code].filed[i];
      assert.equal(tax(), ordinary);
      const annual = total(s);
      a[key] = "railroad";
      assert.equal(ordinary - tax(), golden[code].spread[i]);
      assert.equal(annual - total(s), golden[code].spread[i]);
      delete a[key];
      a.annualQualifyingPension = 80000;
      assert.throws(() => filedSeniorState(s, wages + 80000), /annualQualifyingPension/);
      gap(s, /annualQualifyingPension/);
    });
  }
  for (const benefits of [0, 5000])
    test(`${code} claimable with ${benefits} untaxed benefits`, () => {
      const s = household(code, { wages: [0], adultAge: benefits ? 65 : 70 });
      const a = s.filingUnit.adults[0];
      a.claimableAsDependent = true;
      if (benefits) a.socialSecurityBenefits = { gross: benefits, taxable: 0, nontaxable: benefits };
      assert.equal(total(s), 0);
      assert.equal(filedSeniorState(s, 0).tax.netIncomeTax, 0);
    });
  test(`${code} gross $16 itemizer above federal table`, () => {
    const s = owner(code, 170000, 16);
    s.household.annualMortgageInterest = 30000;
    const common = total(s);
    const bill = s.homeOverrides;
    assert.ok(bill);
    bill.propertyReliefAlreadyIncluded = true;
    assert.equal(total(s), common);
    bill.annualPropertyBill = 0;
    const low = total(s);
    assert.ok(common - low <= 12.400001);
    if (code === "US-NC") assert.deepEqual([low, common], [43679.6, 43691.76]);
    bill.annualPropertyBill = 25;
    bill.propertyReliefAlreadyIncluded = false;
    gap(s, /annualPropertyBill/);
  });
  test(`${code} cleared launch pension and personal edits survive save`, () => {
    const s = household(code, { wages: [80000], adultAge: 70 });
    s.seniorResidence = "launch-2026";
    const a = s.filingUnit.adults[0];
    a.annualQualifyingPension = 80000;
    a[key] = "ordinary";
    const ordinary = total(s);
    if (code === "US-NC") assert.equal(ordinary, 38421);
    retirement(s, `${key}-1`)("");
    gap(s, /annualQualifyingPension/);
    assert.throws(() => filedSeniorState(parseScenario(s), 160000), /annualQualifyingPension/);
    retirement(s, `${key}-1`)("ordinary");
    assert.equal(total(s), ordinary);
    retirement(s, "annualQualifyingPension-1")("");
    retirement(s, "annualQualifyingPension-1")("80000");
    gap(s, /annualQualifyingPension/);
  });
}

test("SC launch first age claim follows the prior December 31 test", () => {
  const s = household("US-SC", { wages: [0], tenure: "owner", adultAge: 66 });
  s.seniorResidence = "launch-2026";
  assert.equal(total(s), 1500);
  s.filingUnit.adults[0].age = 67;
  assert.equal(total(s), 1350);
  s.homeOverrides = { home: "US-SC", year: 2026, annualPropertyBill: 1500 };
  assert.equal(total(s), 1500);
});
test("GA retirement disability is independent of legal blindness, including filed lines", () => {
  const s = household("US-GA", { wages: [0], adultAge: 60 });
  const a = s.filingUnit.adults[0];
  Object.assign(a, { legallyBlind: true, annualQualifyingPension: 50000, gaPension: "ordinary" });
  gap(s, /gaRetirementDisability/);
  assert.throws(() => filedSeniorState(s, 50000), /gaRetirementDisability/);
  for (const [choice, annual, state] of [
    ["true", 3577, 0],
    ["false", 5324, 1747],
  ] as const) {
    retirement(s, "gaRetirementDisability-1")(choice);
    assert.equal(total(s), annual);
    assert.equal(filedSeniorState(parseScenario(s), 50000).tax.netIncomeTax, state);
  }
  retirement(s, "gaRetirementDisability-1")("");
  a.legallyBlind = false;
  gap(s, /gaRetirementDisability/);
  a.annualQualifyingPension = 15300;
  assert.equal(filedSeniorState(s, 15300).tax.netIncomeTax, 10);
});
for (const code of ["US-NC", "US-SC"] as const)
  test(`${code} disabled owner before age cutoff`, () => {
    const s = owner(code, 0, 3000, 64);
    const a = s.filingUnit.adults[0];
    Object.assign(a, {
      januaryFirstBirthday: true,
      annualQualifyingPension: 18000,
      ncPension: "ordinary",
      scPension: "ordinary",
    });
    gap(s, /annualPropertyBill/);
    assert.ok(s.homeOverrides);
    s.homeOverrides.propertyReliefAlreadyIncluded = true;
    if (code === "US-NC")
      for (const [bill, annual] of [
        [3000, 3209],
        [1500, 1709],
        [1200, 1409],
      ]) {
        s.homeOverrides.annualPropertyBill = bill;
        assert.equal(total(s), annual);
      }
  });
test("NC federal row inside the pension and property interval", () => {
  const s = owner("US-NC", 90048, 15);
  const a = s.filingUnit.adults[0];
  s.household.annualCharitableGifts = 30000;
  a.annualQualifyingPension = 200;
  gap(s, /annualPropertyBill/);
  assert.ok(s.homeOverrides);
  s.homeOverrides.propertyReliefAlreadyIncluded = true;
  a.ncPension = "ordinary";
  assert.equal(total(s), 15735.67);
  a.ncPension = "bailey";
  s.homeOverrides.annualPropertyBill = 1;
  assert.equal(total(s), 15714.67);
});
test("NC $16 bill crossing the federal table still fits the annual limit", () => {
  const s = owner("US-NC", 50000, 16, 65);
  s.filingUnit.adults[0].januaryFirstBirthday = true;
  s.household.annualMortgageInterest = 30000;
  const common = total(s);
  assert.ok(s.homeOverrides);
  s.homeOverrides.propertyReliefAlreadyIncluded = true;
  const overrides = s.homeOverrides;
  const prices = Array.from({ length: 17 }, (_, i) => {
    overrides.annualPropertyBill = i;
    return total(s);
  });
  assert.deepEqual([Math.min(...prices), Math.max(...prices), common], [6311, 6323, prices[16]]);
});
test("GA filed care exposure after senior low-income and itemizer credits", () => {
  const input = filed(
    {
      id: "ga-care",
      jurisdiction: "US-GA",
      income: 18000,
      adultAge: 70,
      childAges: [9],
      tax: 330,
      expected: {},
      net: 15,
    },
    year,
  );
  assert.equal(input.federal.pass, "final");
  input.base.election = "itemized";
  input.federal.lines.taxBeforeCredits = 500;
  input.federal.lines.additionalLines = { careTentativeCredit: 200 };
  const tax = unwrap(createStateCreditCalculator({ federalData: year.federal })(input));
  assert.equal(tax.returnLines["credit:ga-low-income-credit:applied"], 15);
  assert.equal(tax.returnLines["credit:ga-eligible-itemizer:applied"], 300);
  assert.equal(tax.netIncomeTax, 15);
});

for (const [code, wages, first, other, ordinary, mixed] of [
  ["US-GA", 75004, 60400, 0, 16119.81, 16103.81],
  ["US-NC", 120004, 420, 90, 19826.31, 19809.31],
  ["US-SC", 120034, 310, 90, 19396.6, 19380.6],
] as const) {
  test(`${code} intermediate pension exemption crosses a federal row`, () => {
    const s = household(code, {
      wages: [wages, 0],
      adultAge: 70,
      status: "married-filing-jointly",
      entries: { annualCharitableGifts: 40000 },
    });
    const [a, b] = s.filingUnit.adults;
    const key = code === "US-GA" ? "gaPension" : code === "US-NC" ? "ncPension" : "scPension";
    a.annualQualifyingPension = first;
    b.annualQualifyingPension = other;
    gap(s, /annualQualifyingPension/);
    s.filingUnit.adults.reverse();
    gap(s, /annualQualifyingPension/);
    a[key] = "ordinary";
    b[key] = "ordinary";
    assert.equal(total(s), ordinary);
    if (code === "US-GA") {
      // Move the exempt portion to the other spouse to price the same joint subtraction independently.
      a.annualQualifyingPension -= 350;
      b.annualQualifyingPension = 350;
      b[key] = "railroad";
    } else a[key] = "railroad";
    assert.equal(total(s), mixed);
  });
}

for (const code of ["US-GA", "US-NC", "US-SC"] as const)
  test(`${code} working-age gross bill keeps the entered relief flag`, () => {
    const bar = run(owner(code, 50000, 6000, 40));
    assert.equal(bar.tax.status, "complete");
    assert.equal(bar.inputs.propertyReliefAlreadyIncluded, false);
    assert.equal(bar.tax.lines.find(l => l.id === "property")?.amount, 6000);
  });

test("NC federal row inside the property interval with a known pension class", () => {
  const s = owner("US-NC", 50000, 20, 65);
  s.filingUnit.adults[0].januaryFirstBirthday = true;
  s.household.annualMortgageInterest = 30000;
  gap(s, /annualPropertyBill/);
  assert.ok(s.homeOverrides);
  s.homeOverrides.propertyReliefAlreadyIncluded = true;
  for (const [bill, expected] of [
    [0, 6313],
    [4, 6311],
    [20, 6327],
  ]) {
    s.homeOverrides.annualPropertyBill = bill;
    assert.equal(total(s), expected);
  }
});
