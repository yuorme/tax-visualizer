import assert from "node:assert/strict";
import test from "node:test";
import { defaultUsScenario, readUsDraft, usScenarioHash } from "../../../src/ui/country/us-scenario.ts";
import { changeHome } from "../../../src/us/contracts/household.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { applyTopicPending, fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { input as midwestInput } from "../p6c-mw/helpers.ts";
import { complete, input as filedInput } from "../p6c-ne/helpers.ts";

const data = loadYear(2026);

// Independent signed totals and credit lines, worked in p1108.md. Blank is
// the existing estimate or gap. Zero is an actual payment of zero.
function owner(
  code: "IL" | "MA" | "ME" | "RI",
  age: number,
  wages: number,
  credit: string,
  label: RegExp,
  basis: RegExp,
) {
  const s = changeHome(defaultUsScenario(), "US-NV");
  Object.assign(s.filingUnit.adults[0], {
    age,
    grossAnnualWages: wages,
    annualHealthPremium: 0,
    traditional401kAnnual: 0,
  });
  s.household = { annualTaxableSpending: 0, annualMiles: 0 };
  const destination = `US-${code}` as const;
  const view = viewSchema.parse({ destination });
  const id = `${code.toLowerCase()}ComparisonPropertyBill`;
  const field = fieldsFor("Home", s, view).find(f => f.id === id);
  assert.ok(field?.alwaysEditable);
  assert.match(field.label, label);
  assert.match(field.hint ?? "", basis);
  const edit = (values: Record<string, string>) => applyTopicPending("Home", s, view, new Map(Object.entries(values)));
  const estimate = () => topicEstimate({ scenario: s, destination, chartMembers: [destination] }, data);
  function check(bill: number, applied: number, total: number) {
    const blank = estimate();
    edit({ [id]: String(bill) });
    const saved = readUsDraft(new URLSearchParams(usScenarioHash(s).slice(1)));
    assert.deepEqual(saved, s);
    const result = estimate();
    assert.deepEqual(result.home, blank.home);
    const column = result.destination;
    assert.equal(column.status, "available");
    assert.equal(column.inputs.propertyReliefAlreadyIncluded, true);
    assert.equal(column.tax.netYearlyTax, total);
    assert.equal(result.chart[0].total, total);
    const jurisdictions = data.jurisdictions.filter(j => j.jurisdiction === s.home || j.jurisdiction === destination);
    const income = calculateHousehold(s, { ...data, jurisdictions }).results.find(
      r => r.jurisdiction === destination,
    )?.incomeTax;
    assert.equal(income?.status, "complete");
    assert.equal(income.value.stateTaxes[0].returnLines[`credit:${credit}:applied`], applied);
    assert.ok(!(id in changeHome(s, destination)));
    edit({ [id]: "" });
    assert.deepEqual(estimate(), blank);
  }
  return { edit, check };
}

for (const destination of ["US-MA", "US-ME"] as const) {
  test(`${destination} personal bills replace only the example claim and clearing restores it`, () => {
    const s = changeHome(defaultUsScenario(), "US-NV");
    s.seniorResidence = "launch-2026";
    const ma = destination === "US-MA";
    const key = ma ? "maComparisonPropertyBill" : "meComparisonPropertyBill";
    Object.assign(s.filingUnit.adults[0], { age: 70, grossAnnualWages: ma ? 0 : 40000, annualHealthPremium: 0 });
    s.household = { annualTaxableSpending: 0, annualMiles: 0 };
    const view = viewSchema.parse({ destination });
    const edit = (values: Record<string, string>) =>
      applyTopicPending("Home", s, view, new Map(Object.entries(values)));
    const estimate = () => topicEstimate({ scenario: s, destination }, data).destination;
    if (ma) edit({ maAssessedValue: "300000", maWaterSewer: "0" });
    const blank = estimate();
    assert.equal(blank.status, "available");
    assert.equal(blank.inputs.northeastLaunchClaims, true);
    // MA can lose the entire credit. ME can double the excess over 4% of wages.
    const floor = ma ? 0 : 1600;
    edit({ [key]: String(floor + 15) });
    const small = estimate();
    assert.equal(small.status, "available");
    assert.equal(small.tax.netYearlyTax, ma ? 0 : 1657 + 3060 + 200 + 983 + floor);
    edit({ [key]: String(floor + 16) });
    const missing = estimate();
    assert.equal(missing.status, "available");
    assert.equal(missing.tax.status, "incomplete");
    assert.match(JSON.stringify(missing.tax.gaps), ma ? /maAdditionalIncome/ : /meDisabledVeteran/);
    edit({ [key]: "" });
    assert.deepEqual(estimate(), blank);
    // A zero cash payment still leaves a credit on water charges or deferred tax.
    edit({ [key]: "0", [ma ? "maWaterSewer" : "meDeferredTax"]: "2400" });
    const zero = estimate();
    assert.equal(zero.status, "available");
    assert.equal(zero.tax.status, "incomplete");
    assert.match(JSON.stringify(zero.tax.gaps), ma ? /maAdditionalIncome/ : /meDisabledVeteran/);
    const home = changeHome(s, destination);
    home.homeOverrides = {
      home: destination,
      year: home.year,
      annualPropertyBill: 0,
      propertyReliefAlreadyIncluded: true,
    };
    const local = topicEstimate({ scenario: home }, data).home;
    assert.equal(local.status, "available");
    assert.equal(local.inputs.northeastLaunchClaims, true);
    assert.equal(local.tax.netYearlyTax, ma ? -1200 : 5100);
    home.homeOverrides.annualPropertyBill = 100;
    const paid = topicEstimate({ scenario: home }, data).home;
    assert.equal(paid.status, "available");
    assert.equal(paid.inputs.northeastLaunchClaims, true);
    assert.equal(paid.tax.netYearlyTax, ma ? -1200 : 5100);
    for (const alternate of [false, true]) {
      edit(ma ? { maAdditionalIncome: alternate ? "12700" : "0" } : { meDisabledVeteran: String(alternate) });
      const priced = estimate();
      assert.equal(priced.status, "available");
      assert.equal(priced.tax.netYearlyTax, ma ? (alternate ? 0 : -1200) : alternate ? 4300 : 5100);
    }
    edit({ [ma ? "maWaterSewer" : "meDeferredTax"]: "0" });
    if (ma) edit({ maAdditionalIncome: "10700" });
    else edit({ meDisabledVeteran: "true" });
    edit({ [key]: "2400" });
    const answered = estimate();
    assert.equal(answered.status, "available");
    assert.equal(answered.tax.netYearlyTax, ma ? 1000 : 1657 + 3060 + 200 + 983 + 2400 - 1600);
  });
}

test("chart defaults follow Maine and Rhode Island launch claims, including explicit zero bills", () => {
  const s = changeHome(defaultUsScenario(), "US-NV");
  s.seniorResidence = "launch-2026";
  s.filingUnit.adults[0].age = 70;
  const view = viewSchema.parse({ region: "northeast" });
  const defaults = () => {
    const fields = fieldsFor("Home", s, view);
    return ["meDisabledVeteran", "riAdditionalMember"].map(id => fields.find(f => f.id === id)?.effective);
  };
  assert.deepEqual(defaults(), ["No", "No"]);
  s.meComparisonPropertyBill = 0;
  assert.deepEqual(defaults(), ["Unknown", "No"]);
  s.riComparisonPropertyBill = 765;
  assert.deepEqual(defaults(), ["Unknown", "Unknown"]);
  s.household = { annualTaxableSpending: 0, annualMiles: 0 };
  Object.assign(s.filingUnit, { riPropertyClaim: "eligible", riAdditionalIncome: 15000 });
  const ri = () => topicEstimate({ scenario: s, chartMembers: ["US-RI"] }, data).chart[0].total;
  assert.equal(ri(), 765);
  s.riComparisonPropertyBill = 766;
  assert.equal(ri(), null);
  s.filingUnit.riAdditionalMember = true;
  assert.equal(ri(), 750);
});

const calculateFiled = createStateCreditCalculator({ federalData: data.federal });
for (const state of ["US-ME", "US-IL"] as const) {
  const me = state === "US-ME";
  const id = me ? "meEligiblePropertyTax" : "ilEligiblePropertyTax";
  for (const home of [state, "US-NV"] as const) {
    test(`${state} qualifying amount follows only its own bill from ${home}`, () => {
      const view = viewSchema.parse(home === state ? {} : { destination: state });
      const bill = home === state ? "annualPropertyBill" : me ? "meComparisonPropertyBill" : "ilComparisonPropertyBill";
      const otherBill = me ? "ilComparisonPropertyBill" : "meComparisonPropertyBill";
      const otherId = me ? "ilEligiblePropertyTax" : "meEligiblePropertyTax";
      const s = changeHome(defaultUsScenario(), home);
      s[otherBill] = 900;
      s.filingUnit[otherId] = 800;
      const edit = (values: Record<string, string>) =>
        applyTopicPending("Home", s, view, new Map(Object.entries(values)));
      const reload = () => readUsDraft(new URLSearchParams(usScenarioHash(s).slice(1)));
      const paymentField = () => fieldsFor("Home", s, view).find(f => f.id === id);
      assert.equal(paymentField(), undefined);
      edit({ [bill]: "3300", [id]: "2300" });
      assert.equal(reload()?.filingUnit[id], 2300);
      // A partial edit can temporarily put the bill below the qualifying amount.
      for (const value of ["0", "3", "3300"]) {
        edit({ [bill]: value });
        assert.equal(paymentField()?.entry, "2300");
        assert.equal(reload()?.filingUnit[id], 2300);
      }
      const moved = changeHome(s, home === state ? "US-NV" : state);
      assert.equal(moved.filingUnit[id], undefined);
      assert.equal(moved[otherBill], 900);
      assert.equal(moved.filingUnit[otherId], 800);
      edit({ [id]: "2400", [bill]: "" });
      assert.equal(paymentField(), undefined);
      assert.equal(s.filingUnit[id], undefined);
      assert.equal(s[otherBill], 900);
      assert.equal(s.filingUnit[otherId], 800);
      s.filingUnit[id] = 2300;
      const restored = reload();
      assert.ok(restored);
      assert.equal(restored.filingUnit[id], undefined);
      assert.equal(restored.filingUnit[otherId], 800);
      edit({ [id]: "2300", [bill]: "3300" });
      assert.equal(reload()?.filingUnit[id], 2300);
      edit({ [bill]: "", [id]: "invalid" });
      assert.equal(s.filingUnit[id], undefined);
      edit({ [bill]: "3300", [id]: "2300" });
      edit({ tenure: "renter", [id]: "invalid" });
      edit({ tenure: "owner" });
      assert.equal(paymentField(), undefined);
      assert.equal(s.filingUnit[id], undefined);
      assert.equal(s.filingUnit[otherId], undefined);
    });
  }
  const line = me ? "credit:me-property-fairness:applied" : "credit:il-property-credit:applied";
  for (const age of [35, 70]) {
    const senior = age === 70;
    const tax = me ? (senior ? 983 : 1102) : senior ? 1786 : 1835;
    const other = (senior ? 4717 : 5683) + (me ? 200 : 0);
    for (const home of [state, "US-NV"] as const) {
      test(`${state} qualifying payment at ${age} from ${home} on household and filed returns`, () => {
        const s = changeHome(defaultUsScenario(), home);
        Object.assign(s.filingUnit.adults[0], { age, grossAnnualWages: 40000, annualHealthPremium: 0 });
        s.household = { annualTaxableSpending: 0, annualMiles: 0 };
        const view = viewSchema.parse(home === state ? {} : { destination: state });
        const edit = (key: string, value: string) => applyTopicPending("Home", s, view, new Map([[key, value]]));
        if (me) edit("meDisabledVeteran", "false");
        edit(
          home === state ? "annualPropertyBill" : me ? "meComparisonPropertyBill" : "ilComparisonPropertyBill",
          "3300",
        );
        const field = fieldsFor("Home", s, view).find(f => f.id === id);
        assert.match(field?.hint ?? "", me ? /full bill.*10 acres/ : /full bill/);
        const jurisdictions = data.jurisdictions.filter(j => j.jurisdiction === home || j.jurisdiction === state);
        const jurisdiction = jurisdictions.find(j => j.jurisdiction === state);
        assert.ok(jurisdiction);
        const input = me ? filedInput : midwestInput;
        const filed = input({ id, jurisdiction: state, income: 40000, adultAge: age, tax, expected: {}, net: 0 });
        const check = (eligible: string, award: number, total: number) => {
          edit(id, eligible);
          assert.deepEqual(readUsDraft(new URLSearchParams(usScenarioHash(s).slice(1))), s);
          const row = calculateHousehold(s, { ...data, jurisdictions }).results.find(r => r.jurisdiction === state);
          assert.ok(row);
          assert.equal(row.tax.netYearlyTax, total);
          assert.equal(complete(row.incomeTax).stateTaxes[0].returnLines[line], award);
          const result = complete(
            calculateFiled({
              ...filed,
              data: jurisdiction,
              jurisdictionInputs: row.inputs,
              filingUnit: { ...s.filingUnit, adults: filed.filingUnit.adults },
            }),
          );
          assert.equal(result.returnLines[line], award);
          assert.equal(other + 3300 + result.netIncomeTax, total);
        };
        const gross = other + tax + 3300;
        const full = me ? (senior ? 1700 : 1000) : 165;
        check("2300", me ? 700 : 115, me ? (senior ? 8500 : 9585) : senior ? 9688 : 10703);
        check("0", 0, gross);
        check("4000", full, gross - full);
        check("", full, gross - full);
        if (me && senior) {
          edit("meDeferredTax", "100");
          check("2300", 800, 8400);
        }
        if (!me) check("3010", 151, gross - 151);
      });
    }
  }
}

for (const age of [35, 70]) {
  const senior = age === 70;
  // $40,000 wages, federal table plus employee FICA.
  const federal = (senior ? 1657 : 2623) + 3060;
  test(`IL uses the payment after exemptions and freeze once for ICR at ${age}`, () => {
    const { check } = owner("IL", age, 40000, "il-property-credit", /before Schedule ICR/, /senior assessment freeze/);
    const base = federal + (senior ? 1786 : 1835);
    check(0, 0, base);
    if (senior) check(3000, 150, base + 2850);
    else check(4200, 210, base + 3990);
    check(3010, 151, base + 2859);
    // The credit exhausts IL liability. Itemized property tax exhausts federal taxable income.
    check(40000, senior ? 1786 : 1835, 3060 + 40000);
  });

  test(`MA Schedule CB uses net local tax and separate water charges at ${age}`, () => {
    const { edit, check } = owner("MA", age, 0, "ma-senior-circuit-breaker", /before Circuit Breaker/, /abatements/);
    if (senior) edit({ maAdditionalIncome: "10700", maAssessedValue: "300000", maWaterSewer: "1001" });
    check(0, 0, 0);
    check(2000, senior ? 1501 : 0, senior ? 499 : 2000);
    if (senior) {
      edit({ maEligiblePropertyTax: "1500" });
      check(2000, 1001, 999);
      edit({ maAssessedValue: "1371001" });
      check(2000, 0, 2000);
    }
  });

  test(`ME counts deferred tax only in the fairness credit at ${age}`, () => {
    const { edit, check } = owner(
      "ME",
      age,
      40000,
      "me-property-fairness",
      /before Property Tax Fairness/,
      /Exclude deferred tax/,
    );
    const base = federal + 200 + (senior ? 983 : 1102);
    edit({ meDisabledVeteran: "false" });
    check(0, 0, base);
    check(2400, 800, base + 1600);
    if (senior) {
      edit({ meDeferredTax: "2400" });
      check(0, 800, base - 800);
      edit({ meDeferredTax: "0" });
    }
    edit({ meDisabledVeteran: "true" });
    check(2400, 1600, base + 800);
  });

  test(`RI uses the bill after municipal relief and pays RI-1040H separately at ${age}`, () => {
    const { edit, check } = owner("RI", age, 0, "ri-elderly-disabled-property", /before RI-1040H/, /local exemptions/);
    edit({ riPropertyClaim: "eligible", riAdditionalIncome: "10000", riAdditionalMember: "false" });
    check(0, 0, 0);
    check(1000, senior ? 600 : 0, senior ? 400 : 1000);
    if (!senior) edit({ riPropertyClaim: "disabled" });
    check(1200, 715, 485);
    edit({ riEligibleTax: "850" });
    check(1200, 450, 750);
  });
}
