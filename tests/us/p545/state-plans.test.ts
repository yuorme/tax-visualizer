import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { gunzipSync } from "node:zlib";
import { parse } from "yaml";
import { changeHome, parseScenario } from "../../../src/us/contracts/household.ts";
import { validateYear } from "../../../src/us/data/load.ts";
import { type JurisdictionData, jurisdictionDataSchema } from "../../../src/us/data/schema.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { complete, near, scenario } from "../p5/helpers.ts";
import households from "../p8b/households.json" with { type: "json" };
import { pilot } from "../p8b/production.ts";

function read(stage: string, file: string) {
  return parse(readFileSync(new URL(`../${stage}/inputs/2026/${file}.yaml`, import.meta.url), "utf8"));
}

const co = parse(gunzipSync(readFileSync(new URL("./co-owner-inputs.yaml.gz", import.meta.url))).toString());
const sources = {
  ...pilot.sources,
  ...co.sources,
  "p545-wa-supplemental-pension": {
    label: "WAC 296-17-920, worker assessment for the supplemental pension fund",
    publisher: "Washington State Legislature",
    url: "https://app.leg.wa.gov/WAC/default.aspx?cite=296-17-920",
    vintage: "2026",
    retrievedOn: "2026-12-03",
    publicationStatus: "final",
  },
};
for (const stage of ["p6a-w", "p6b", "p6c-w", "p7"]) Object.assign(sources, read(stage, "sources"));

function west(code: "AK" | "CO" | "WA"): JurisdictionData {
  const stage = (name: string) => jurisdictionDataSchema.parse(read(name, `west/${code}`));
  const base = stage("p6a-w");
  const credits = stage("p6c-w");
  assert.equal(base.incomeTax.base.status, "available");
  return {
    ...base,
    incomeTax: {
      ...base.incomeTax,
      schedule: stage("p6b").incomeTax.schedule,
      credits: credits.incomeTax.credits,
      federalSubtraction: {
        status: "inapplicable",
        reason: "No federal income tax subtraction",
        evidence: base.incomeTax.base.programs[0].evidence,
      },
    },
    housingCredits: credits.housingCredits,
    employeePayroll: stage("p7").employeePayroll,
  };
}

function year(column: JurisdictionData) {
  return validateYear({ ...pilot, sources, jurisdictions: [column] });
}

test("moved Colorado owner deducts FAMLI federally and adds it back on DR 0104", () => {
  const column = west("CO");
  column.localIncome = co.localIncome;
  column.sales.combinedRate = co.combinedRate;
  column.housing.ownerEffectiveRate = co.ownerEffectiveRate;
  column.driving.gasoline = co.gasoline;
  const saved = households.find(h => h.id === "ny-owner");
  assert.ok(saved);
  const owner = changeHome(parseScenario(saved.scenario), "US-CO");
  const [bar] = calculateHousehold(owner, year(column)).results;
  const winner = complete(bar.incomeTax);
  assert.equal(winner.elections.federal, "itemized-income-tax");
  near(bar.tax.lines.find(l => l.id === "co-famli")?.amount ?? NaN, 444.4);
  near(winner.estimatedStateLocalIncomeTaxPaid.value, 3971.036323004457);
  near(winner.federal.taxableIncome, 75922.57173135574);
  assert.equal(winner.federal.netIncomeTax, 11416);
  const [base] = winner.stateReturn.bases;
  assert.equal(base.returnLines.stateIncomeTaxAddback, 3959);
  assert.equal(base.taxableIncome, 79882);
  assert.equal(winner.stateTaxes[0].netIncomeTax, 3515);
  assert.equal(bar.tax.netYearlyTax?.toFixed(2), "26884.68");
});

function washington() {
  const wa = west("WA");
  assert.equal(wa.employeePayroll.status, "available");
  const wc = wa.employeePayroll.programs.find(p => p.id === "wa-workers-compensation-employee");
  assert.ok(wc);
  wc.params["supplemental-pension-hourly-rate"] = {
    status: "available",
    value: 0.0956,
    unit: "USD",
    evidence: { sources: ["p545-wa-supplemental-pension"], vintage: "2026", basis: "published", estimated: false },
  };
  return wa;
}

function owner(column: JurisdictionData, wages = [100000], annualMortgageInterest = 20000) {
  const s = scenario(wages);
  s.home = column.jurisdiction;
  s.household = { annualMortgageInterest, annualTaxableSpending: 0, annualMiles: 0, homeValue: 400000 };
  s.homeOverrides = {
    home: s.home,
    year: s.year,
    annualPropertyBill: 0,
    cityEffectivePercentOfGross: 0,
    countyEffectivePercentOfGross: 0,
    combinedSalesPercent: 0,
  };
  return calculateHousehold(s, year(column)).results[0];
}

test("Alaska owner deducts employee unemployment up to the wage cap", () => {
  const bar = owner(west("AK"));
  const winner = complete(bar.incomeTax);
  assert.equal(winner.elections.federal, "itemized-income-tax");
  assert.equal(winner.estimatedStateLocalIncomeTaxPaid.value, 271);
  assert.equal(winner.federal.taxableIncome, 79729);
  assert.equal(winner.federal.netIncomeTax, 12252);
  assert.equal(bar.tax.netYearlyTax, 20173);
});

test("two Alaska earners itemizing jointly deduct both unemployment contributions", () => {
  const bar = owner(west("AK"), [50000, 50000], 40000);
  const winner = complete(bar.incomeTax);
  assert.equal(winner.elections.federal, "itemized-income-tax");
  assert.equal(winner.estimatedStateLocalIncomeTaxPaid.value, 500);
  assert.equal(winner.federal.taxableIncome, 59500);
  assert.equal(winner.federal.netIncomeTax, 6647);
  assert.equal(bar.tax.netYearlyTax, 14797);
});

test("Washington owner deducts paid leave and supplemental pension and pays the full payroll assessment", () => {
  const bar = owner(washington());
  const winner = complete(bar.incomeTax);
  assert.equal(winner.elections.federal, "itemized-income-tax");
  near(winner.estimatedStateLocalIncomeTaxPaid.value, 1006.007);
  near(winner.federal.taxableIncome, 78993.993);
  assert.equal(winner.federal.netIncomeTax, 12087);
  near(bar.tax.lines.find(l => l.id === "wa-workers-compensation-employee")?.amount ?? NaN, 209.456);
  near(bar.tax.netYearlyTax ?? NaN, 21333.615);
});

for (const missing of ["supplemental-pension-hourly-rate", "wa-paid-family-medical-leave"]) {
  test(`Washington income-tax election reports missing ${missing}`, () => {
    const wa = missing === "supplemental-pension-hourly-rate" ? west("WA") : washington();
    assert.equal(wa.employeePayroll.status, "available");
    wa.employeePayroll.programs = wa.employeePayroll.programs.filter(p => p.id !== missing);
    const bar = owner(wa);
    assert.equal(bar.incomeTax.status, "incomplete");
    assert.ok(bar.incomeTax.gaps.some(gap => gap.path === missing));
    assert.equal(bar.tax.netYearlyTax, null);
    assert.equal(bar.tax.eligibleForRanking, false);
  });
}

// Isolate line 5a from state income tax by pairing each P7 payroll inventory with a zero state return.
for (const [region, code, payment] of [
  ["northeast", "CT", 500],
  ["south-atlantic", "DE", 400],
  ["northeast", "MA", 460],
  ["northeast", "ME", 500],
  ["midwest", "MN", 440],
  ["northeast", "NJ", 591.36],
  ["west", "OR", 700],
  ["northeast", "PA", 70],
  ["northeast", "RI", 1100],
  ["west", "HI", 0],
  ["west", "NM", 0],
  ["northeast", "VT", 0],
] as const) {
  test(`line 5a for the ${code} payroll inventory at $100,000`, () => {
    const payroll = jurisdictionDataSchema.parse(read("p7", `${region}/${code}`));
    const bar = owner({ ...west("AK"), jurisdiction: payroll.jurisdiction, employeePayroll: payroll.employeePayroll });
    const winner = complete(bar.incomeTax);
    assert.equal(winner.elections.federal, "itemized-income-tax");
    near(winner.estimatedStateLocalIncomeTaxPaid.value, payment);
  });
}

test("Minnesota requires the paid-leave fund even if another assessment uses the same wage formula", () => {
  const mn = jurisdictionDataSchema.parse(read("p7", "midwest/MN"));
  assert.equal(mn.employeePayroll.status, "available");
  const leave = mn.employeePayroll.programs.find(p => p.id === "mn-paid-leave");
  assert.ok(leave);
  leave.id = "unrelated-assessment";
  const bar = owner({ ...west("AK"), jurisdiction: mn.jurisdiction, employeePayroll: mn.employeePayroll });
  assert.equal(bar.incomeTax.status, "incomplete");
  assert.ok(bar.incomeTax.gaps.some(gap => gap.path === "mn-paid-leave"));
  assert.equal(bar.tax.netYearlyTax, null);
});
