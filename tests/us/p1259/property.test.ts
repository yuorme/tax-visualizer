import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { defaultUsScenario, usScenarioHash } from "../../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { jurisdictionSchema } from "../../../src/us/contracts/values.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { assumedAnswer } from "../../../src/us/ui/topics/cards.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import golden from "./golden.json" with { type: "json" };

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
  return { total: r.tax.netYearlyTax.toFixed(2), display: r.display, answer };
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

test("NJ entering a displayed payment differs only by the editor's whole-dollar rounding", () => {
  const s = owner("NJ", 8000);
  const result = price(s);
  assert.match(result.answer("njPropertyPayments")?.effective ?? "", /^\$3,348\.61 total/);
  const field = fieldsFor("Home", s, viewSchema.parse({})).find(f => f.id === "njPropertyPayments");
  assert.ok(field?.set);
  field.set("3348.61");
  assert.equal(s.filingUnit.njPropertyPayments, 3349);
  assert.equal(price(s).total, (Number(result.total) - 0.39).toFixed(2));
  s.filingUnit.njPropertyPayments = 3348.61;
  assert.equal(price(s).total, result.total);
});
