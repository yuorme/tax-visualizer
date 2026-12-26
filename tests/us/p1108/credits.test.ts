import assert from "node:assert/strict";
import test from "node:test";
import { defaultUsScenario, readUsDraft, usScenarioHash } from "../../../src/ui/country/us-scenario.ts";
import { changeHome } from "../../../src/us/contracts/household.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { applyTopicPending, fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";

const data = loadYear(2026);

// Independent signed totals and credit lines, worked in p1108.md. Blank is
// the existing estimate or gap. Zero is an actual payment of zero.
function owner(code: "MA" | "RI", age: number, credit: string, label: RegExp, basis: RegExp) {
  const s = changeHome(defaultUsScenario(), "US-NV");
  Object.assign(s.filingUnit.adults[0], {
    age,
    grossAnnualWages: 0,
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
  function check(bill: number, applied: number, total: number, parcel: Record<string, string> = {}) {
    edit(parcel);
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
    for (const key of Object.keys(parcel)) assert.ok(!(key in s.filingUnit), key);
    // A fresh answer against the estimate still reproduces the pre-bill calculation.
    edit(parcel);
    assert.deepEqual(estimate(), blank);
  }
  return { edit, check };
}

test("MA personal bills replace only the example claim and clearing restores it", () => {
  const destination = "US-MA";
  const s = changeHome(defaultUsScenario(), "US-NV");
  s.seniorResidence = "launch-2026";
  Object.assign(s.filingUnit.adults[0], { age: 70, grossAnnualWages: 0, annualHealthPremium: 0 });
  s.household = { annualTaxableSpending: 0, annualMiles: 0 };
  const view = viewSchema.parse({ destination });
  const edit = (values: Record<string, string>) => applyTopicPending("Home", s, view, new Map(Object.entries(values)));
  const estimate = () => topicEstimate({ scenario: s, destination }, data).destination;
  edit({ maAssessedValue: "300000", maWaterSewer: "0" });
  const blank = estimate();
  assert.equal(blank.status, "available");
  assert.equal(blank.inputs.northeastLaunchClaims, true);
  edit({ maComparisonPropertyBill: "15" });
  const small = estimate();
  assert.equal(small.status, "available");
  assert.equal(small.tax.netYearlyTax, 0);
  edit({ maComparisonPropertyBill: "16" });
  assert.equal(s.filingUnit.maAssessedValue, undefined);
  assert.equal(s.filingUnit.maWaterSewer, undefined);
  edit({ maAssessedValue: "300000", maWaterSewer: "0" });
  const missing = estimate();
  assert.equal(missing.status, "available");
  assert.equal(missing.tax.status, "incomplete");
  assert.match(JSON.stringify(missing.tax.gaps), /maAdditionalIncome/);
  edit({ maComparisonPropertyBill: "" });
  assert.equal(s.filingUnit.maAssessedValue, undefined);
  assert.equal(s.filingUnit.maWaterSewer, undefined);
  edit({ maAssessedValue: "300000", maWaterSewer: "0" });
  assert.deepEqual(estimate(), blank);
  // A zero cash payment still leaves a credit on water charges.
  edit({ maComparisonPropertyBill: "0", maWaterSewer: "2400" });
  const zero = estimate();
  assert.equal(zero.status, "available");
  assert.equal(zero.tax.status, "incomplete");
  assert.match(JSON.stringify(zero.tax.gaps), /maAdditionalIncome/);
  const home = changeHome(s, destination);
  assert.equal(home.filingUnit.maWaterSewer, undefined);
  assert.equal(home.filingUnit.maAssessedValue, undefined);
  // The new home has the same charges. Half of $2,400 is still a $1,200 credit.
  applyTopicPending(
    "Home",
    home,
    viewSchema.parse({}),
    new Map([
      ["maAssessedValue", "300000"],
      ["maWaterSewer", "2400"],
    ]),
  );
  home.homeOverrides = {
    home: destination,
    year: home.year,
    annualPropertyBill: 0,
    propertyReliefAlreadyIncluded: true,
  };
  const local = topicEstimate({ scenario: home }, data).home;
  assert.equal(local.status, "available");
  assert.equal(local.inputs.northeastLaunchClaims, true);
  assert.equal(local.tax.netYearlyTax, -1200);
  home.homeOverrides.annualPropertyBill = 100;
  const paid = topicEstimate({ scenario: home }, data).home;
  assert.equal(paid.status, "available");
  assert.equal(paid.inputs.northeastLaunchClaims, true);
  assert.equal(paid.tax.netYearlyTax, -1200);
  for (const alternate of [false, true]) {
    edit({ maAdditionalIncome: alternate ? "12700" : "0" });
    const priced = estimate();
    assert.equal(priced.status, "available");
    assert.equal(priced.tax.netYearlyTax, alternate ? 0 : -1200);
  }
  edit({ maWaterSewer: "0" });
  edit({ maAdditionalIncome: "10700" });
  edit({ maComparisonPropertyBill: "2400" });
  edit({ maAssessedValue: "300000", maWaterSewer: "0" });
  const answered = estimate();
  assert.equal(answered.status, "available");
  assert.equal(answered.tax.netYearlyTax, 1000);
});

test("RI chart default follows launch claims, including explicit zero bills", () => {
  const s = changeHome(defaultUsScenario(), "US-NV");
  s.seniorResidence = "launch-2026";
  s.filingUnit.adults[0].age = 70;
  const view = viewSchema.parse({ region: "northeast" });
  const defaultAnswer = () => fieldsFor("Home", s, view).find(f => f.id === "riAdditionalMember")?.effective;
  assert.equal(defaultAnswer(), "No");
  s.riComparisonPropertyBill = 0;
  assert.equal(defaultAnswer(), "Unknown");
  s.riComparisonPropertyBill = 765;
  assert.equal(defaultAnswer(), "Unknown");
  s.household = { annualTaxableSpending: 0, annualMiles: 0 };
  Object.assign(s.filingUnit, { riPropertyClaim: "eligible", riAdditionalIncome: 15000 });
  const ri = () => topicEstimate({ scenario: s, chartMembers: ["US-RI"] }, data).chart[0].total;
  assert.equal(ri(), 765);
  s.riComparisonPropertyBill = 766;
  assert.equal(ri(), null);
  s.filingUnit.riAdditionalMember = true;
  assert.equal(ri(), 750);
});

for (const age of [35, 70]) {
  const senior = age === 70;
  test(`MA Schedule CB uses net local tax and separate water charges at ${age}`, () => {
    const { edit, check } = owner("MA", age, "ma-senior-circuit-breaker", /before Circuit Breaker/, /abatements/);
    const parcel = senior ? { maAssessedValue: "300000", maWaterSewer: "1001" } : undefined;
    if (senior) edit({ maAdditionalIncome: "10700" });
    check(0, 0, 0, parcel);
    check(2000, senior ? 1501 : 0, senior ? 499 : 2000, parcel);
    if (senior) {
      const adjusted = { ...parcel, maEligiblePropertyTax: "1500" };
      check(2000, 1001, 999, adjusted);
      check(2000, 0, 2000, { ...adjusted, maAssessedValue: "1371001" });
    }
  });

  test(`RI uses the bill after municipal relief and pays RI-1040H separately at ${age}`, () => {
    const { edit, check } = owner("RI", age, "ri-elderly-disabled-property", /before RI-1040H/, /local exemptions/);
    edit({ riPropertyClaim: "eligible", riAdditionalIncome: "10000", riAdditionalMember: "false" });
    check(0, 0, 0);
    check(1000, senior ? 600 : 0, senior ? 400 : 1000);
    if (!senior) edit({ riPropertyClaim: "disabled" });
    check(1200, 715, 485);
    check(1200, 450, 750, { riEligibleTax: "850" });
  });
}
