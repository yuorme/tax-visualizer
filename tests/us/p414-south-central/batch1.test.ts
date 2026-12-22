// South Central batch 1 (KY, LA, OK, TN): imported collector columns, hand-calculated households and probes.
// Expectations come from docs/verification/2026/us/p414-south-central.md, never from an engine capture.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { validateYear } from "../../../src/us/data/load.ts";
import { filedSeniorState } from "../filed-senior-state.ts";
import oklahoma from "../p591/golden.json" with { type: "json" };
import golden from "./golden-batch1.json" with { type: "json" };
import imports from "./imports.json" with { type: "json" };
import { child, complete, household, incomplete, moved, near, registerHouseholdTests, year } from "./production.ts";

const root = path.resolve(import.meta.dirname, "../../..");
const { probes } = golden;

test("South Central batch 1 files match collector commit 89bcccf byte for byte, except reviewed changes", () => {
  assert.equal(imports.commit, "89bcccffca9837c80d18a55f3b03a8ae8230ddb5");
  assert.equal(imports.files.length, 166);
  const changed: string[] = [];
  for (const file of imports.files) {
    const bytes = fs.readFileSync(path.join(root, file.path));
    const expected = "productionSha256" in file ? file.productionSha256 : file.sha256;
    assert.equal(createHash("sha256").update(bytes).digest("hex"), expected, file.path);
    if ("change" in file) changed.push(file.path);
  }
  assert.deepEqual(changed, [
    "data/us/2026/south-central/KY.yaml",
    "data/us/2026/south-central/LA.yaml",
    "data/us/2026/south-central/OK.yaml",
  ]);
  for (const code of imports.jurisdictions) assert.ok(year.jurisdictions.some(j => j.jurisdiction === `US-${code}`));
});

for (const code of ["KY", "LA", "OK", "TN"] as const) registerHouseholdTests(`US-${code}`, golden[code]);

function without(code: string, set: "credits" | "schedule", id: string, key: string) {
  const data = structuredClone(year);
  const column = data.jurisdictions.find(j => j.jurisdiction === `US-${code}`);
  assert.ok(column);
  const programs = column.incomeTax[set];
  assert.equal(programs.status, "available");
  if (programs.status !== "available") throw new Error("missing programs");
  const program = programs.programs.find(p => p.id === id);
  assert.ok(program && Object.hasOwn(program.params, key), `${id}.${key}`);
  if (key === "amount") program.params[key] = { status: "missing", unit: "USD/year", reason: "mutation" };
  else delete program.params[key];
  return validateYear(data);
}

test("South Central batch 1 supplements and the TN verified zero are required by consuming households", () => {
  // The moved family's eight-year-old reads the age and residence tests; only a student reaches the student age.
  const students = {
    KY: household("US-KY", {
      status: "head-of-household",
      wages: [22506],
      dependents: [child(22, { fullTimeStudent: true, eitcQualifyingChild: true })],
    }),
    OK: household("US-OK", {
      status: "head-of-household",
      wages: [20000],
      dependents: [child(20, { fullTimeStudent: true, eitcQualifyingChild: true })],
    }),
  };
  for (const [code, id] of [
    ["KY", "ky-family-size"],
    ["OK", "ok-eitc"],
  ] as const) {
    for (const key of [
      "qualifying-child-age-under",
      "qualifying-student-age-under",
      "qualifying-child-residence-over",
    ]) {
      const scenario =
        key === "qualifying-student-age-under" ? students[code] : moved("tx-renting-family", `US-${code}`);
      const gaps = incomplete(scenario, without(code, "credits", id, key));
      assert.ok(
        gaps.some(gap => gap.path === key),
        `${code} ${key}`,
      );
    }
  }
  incomplete(moved("ny-owner", "US-TN"), without("TN", "schedule", "tn-income-zero", "amount"));
});

const kentucky = (wages: number, age: number, status: UsScenario["filingUnit"]["filingStatus"]) =>
  household("US-KY", {
    status,
    wages: [wages],
    dependents: [
      age < 24
        ? child(age, { fullTimeStudent: true, eitcQualifyingChild: true })
        : child(age, { fullTimeStudent: true }),
    ],
  });

for (const expected of probes.kyFamilySize) {
  test(`South Central batch 1 KY family size credit, ${expected.studentAge}-year-old student at $${expected.wages}`, () => {
    const ky = complete(kentucky(expected.wages, expected.studentAge, expected.status as "single"));
    assert.equal(ky.line("ky-schedule"), expected.tax);
    assert.equal(ky.credit("ky-family-size"), expected.credit);
    assert.equal(ky.tax("state-income"), expected.state);
    near(ky.bar.tax.netYearlyTax, expected.yearly, "yearly tax");
  });
}

test("South Central batch 1 KY itemizes independently while the federal return takes standard", () => {
  const expected = probes.kyItemizer;
  const ky = complete(
    household("US-KY", {
      wages: [60000],
      tenure: "owner",
      entries: { annualTaxableSpending: 0, annualMiles: 0, annualMortgageInterest: 8000, homeValue: 200000 },
      overrides: { annualPropertyBill: 2000 },
    }),
  );
  assert.deepEqual(ky.income.elections, { federal: "standard", state: "itemized" });
  assert.equal(ky.income.stateReturn.bases[0].taxableIncome, expected.stateTaxable);
  assert.equal(ky.tax("state-income"), expected.state);
  near((ky.tax("county-income") ?? 0) + (ky.tax("city-income") ?? 0), expected.local, "local occupational tax");
  assert.equal(ky.income.federal.taxableIncome, expected.federalTaxable);
  assert.equal(ky.tax("federal-income"), expected.federal);
  near(ky.bar.tax.netYearlyTax, expected.yearly, "yearly tax");
});

for (const expected of probes.laFilingGate) {
  test(`South Central batch 1 LA filing gate before the refundable EITC at $${expected.wages}`, () => {
    const la = complete(household("US-LA", { wages: [expected.wages] }));
    assert.equal(la.line("la-schedule"), expected.schedule);
    assert.equal(la.tax("federal-income"), -expected.eitc);
    assert.equal(la.credit("la-eitc"), expected.laEitc);
    assert.equal(la.tax("state-income"), expected.state);
    near(la.bar.tax.netYearlyTax, expected.yearly, "yearly tax");
  });
}

test("South Central batch 1 LA deducts only federal medical above the standard deduction", () => {
  const expected = probes.laMedical;
  const la = complete(
    household("US-LA", {
      wages: [100000],
      tenure: "owner",
      entries: {
        annualTaxableSpending: 0,
        annualMiles: 0,
        annualMortgageInterest: 20000,
        annualUnreimbursedMedical: 30000,
        homeValue: 300000,
      },
      overrides: { annualPropertyBill: 3000 },
    }),
  );
  assert.equal(la.income.elections.federal, "itemized-income-tax");
  assert.equal(la.income.stateReturn.bases[0].taxableIncome, expected.stateTaxable);
  assert.equal(la.tax("state-income"), expected.state);
  assert.equal(la.income.federal.taxableIncome, expected.federalTaxable);
  assert.equal(la.tax("federal-income"), expected.federal);
  near(la.bar.tax.netYearlyTax, expected.yearly, "yearly tax");
});

for (const expected of probes.okSalesRelief) {
  test(`South Central batch 1 OK Form 538-S household income with a ${expected.retirement} 401(k)`, () => {
    const retirement = expected.retirement === "roth" ? { roth401k: 3000 } : { traditional401k: 3000 };
    const scenario = household("US-OK", {
      status: "head-of-household",
      wages: [52000],
      dependents: [child(8)],
      ...retirement,
    });
    if (expected.retirement === "traditional") scenario.filingUnit.okEitcReceived = { federal: 410, oklahoma: 0 };
    const ok = complete(scenario);
    assert.equal(ok.income.stateReturn.bases[0].adjustedGrossIncome, expected.stateAgi);
    assert.equal(ok.line("ok-schedule-joint"), expected.schedule);
    assert.equal(ok.credit("ok-child-credit"), expected.child);
    assert.equal(ok.credit("ok-sales-relief"), expected.relief);
    assert.equal(ok.tax("state-income"), expected.state);
    near(ok.bar.tax.netYearlyTax, expected.yearly, "yearly tax");
  });
}

for (const expected of probes.okStudent) {
  test(`South Central batch 1 OK frozen EITC with a ${expected.studentAge}-year-old student`, () => {
    const student =
      expected.studentAge < 24
        ? child(expected.studentAge, { fullTimeStudent: true, eitcQualifyingChild: true })
        : child(expected.studentAge, {
            fullTimeStudent: true,
            eitcQualifyingChild: false,
            otherDependentCreditEligible: false,
          });
    const scenario = household("US-OK", { status: expected.status as "single", wages: [20000], dependents: [student] });
    scenario.filingUnit.okEitcReceived =
      expected.studentAge === 20 ? { federal: 4427, oklahoma: 174 } : { federal: 0, oklahoma: 0 };
    const ok = complete(scenario);
    const schedule = expected.status === "single" ? "ok-schedule-single" : "ok-schedule-joint";
    assert.equal(ok.line(schedule), expected.schedule);
    assert.equal(ok.credit("ok-eitc"), expected.eitc);
    assert.equal(ok.credit("ok-sales-relief"), expected.relief);
    assert.equal(ok.tax("state-income"), expected.state);
    near(ok.bar.tax.netYearlyTax, expected.yearly, "yearly tax");
  });
}

// These worksheets assume payments equal to the two awards (p1023.md).
for (const expected of oklahoma.childlessAge) {
  test(`OK childless EITC at age ${expected.age}, January 1 birthday ${expected.januaryFirstBirthday}`, () => {
    const scenario = household("US-OK", { wages: [19360] });
    Object.assign(scenario.filingUnit.adults[0], {
      age: expected.age,
      januaryFirstBirthday: expected.januaryFirstBirthday,
      annualHealthPremium: 11360,
    });
    if (expected.yearly === null) {
      // Preserve the old null total with its archived housing coverage, then check the enabled return.
      const archived = structuredClone(year.jurisdictions.filter(d => d.jurisdiction === "US-OK"));
      const set = archived[0].housingCredits;
      assert.equal(set.status, "available");
      set.programs = set.programs.filter(p => p.program !== "ok-senior-parcel-v1");
      const gaps = incomplete(scenario, { ...year, jurisdictions: archived });
      assert.ok(gaps.some(gap => gap.reason.includes("#696")));
      // The worksheet assumes an ordinary claim and actual receipts equal to these two awards.
      Object.assign(scenario.filingUnit, {
        okSalesClaim: "ordinary",
        okOtherReceipts: 0,
        okEitcReceived: { federal: 614, oklahoma: 27 },
      });
      const { base, tax } = filedSeniorState(scenario, 8000, 614);
      assert.equal(base.adjustedGrossIncome, 8000);
      assert.equal(tax.returnLines["credit:ok-eitc:applied"], expected.stateEitc);
      assert.equal(tax.returnLines["credit:ok-sales-relief:applied"], expected.relief);
      // $612 FICA less $614 federal EIC, $27 state EIC and $40 sales relief.
      near(complete(scenario).bar.tax.netYearlyTax, -69, "January 1 OK return");
      return;
    }
    if (expected.januaryFirstBirthday) {
      scenario.filingUnit.okSalesClaim = "ordinary";
      assert.ok(incomplete(scenario, year).some(gap => gap.path.includes("okOtherReceipts")));
      scenario.filingUnit.okOtherReceipts = 0;
    }
    scenario.filingUnit.okEitcReceived = expected.januaryFirstBirthday
      ? { federal: 614, oklahoma: 27 }
      : { federal: 0, oklahoma: 0 };
    const ok = complete(scenario);
    assert.equal(ok.income.federal.adjustedGrossIncome, 8000);
    assert.equal(ok.credit("ok-eitc"), expected.stateEitc);
    assert.equal(ok.credit("ok-sales-relief"), expected.relief);
    near(ok.bar.tax.netYearlyTax, expected.yearly, "yearly tax");
  });
}

test("OK Form 511-EIC uses the married joint column for two children at $25,000", () => {
  const { wages, agi, stateEitc } = oklahoma.jointTwoChildren;
  const scenario = household("US-OK", { status: "married-filing-jointly", wages, dependents: [child(8), child(10)] });
  scenario.filingUnit.okEitcReceived = { federal: 7316, oklahoma: 296 };
  const ok = complete(scenario);
  assert.equal(ok.income.federal.adjustedGrossIncome, agi);
  assert.equal(ok.credit("ok-eitc"), stateEitc);
});

for (const { wages, stateEitc } of oklahoma.rounding) {
  test(`OK Form 511-EIC rounds worksheet income and the 5% credit at $${wages} of wages`, () => {
    const scenario = household("US-OK", {
      status: "head-of-household",
      wages: [wages],
      dependents: [child(8), child(10)],
    });
    scenario.filingUnit.okEitcReceived = { federal: 10, oklahoma: stateEitc };
    const ok = complete(scenario);
    assert.equal(ok.credit("ok-eitc"), stateEitc);
  });
}

for (const expected of oklahoma.salesRelief) {
  test(`OK Form 538-S receipts with two children and $${expected.gross} in wages`, () => {
    const scenario = household("US-OK", {
      status: "head-of-household",
      wages: [expected.gross],
      dependents: [child(8), child(10)],
    });
    scenario.filingUnit.adults[0].annualHealthPremium = expected.premium;
    scenario.filingUnit.okEitcReceived = { federal: 2370, oklahoma: 1 };
    const ok = complete(scenario);
    assert.equal(ok.income.federal.adjustedGrossIncome, 47399);
    assert.equal(ok.income.federal.earnedIncomeCredit, 2370);
    assert.equal(ok.credit("ok-eitc"), 1);
    assert.equal(ok.credit("ok-sales-relief"), expected.relief);
    assert.equal(ok.tax("state-income"), expected.state);
    near(ok.bar.tax.netYearlyTax, expected.yearly, "yearly tax");
  });
}

for (const expected of probes.okWorksheet) {
  test(`South Central batch 1 OK final Form 511 worksheet, ${expected.status} at $${expected.stateTaxable}`, () => {
    const ok = complete(household("US-OK", { status: expected.status as "single", wages: expected.wages }));
    assert.equal(ok.income.stateReturn.bases[0].taxableIncome, expected.stateTaxable);
    assert.equal(ok.tax("state-income"), expected.state);
    assert.equal(ok.tax("federal-income"), expected.federal);
    near(ok.bar.tax.netYearlyTax, expected.yearly, "yearly tax");
  });
}

test("South Central batch 1 TN home sales rate and property bill on federal Schedule A", () => {
  const expected = probes.tnItemizer;
  const tn = complete(
    household("US-TN", {
      wages: [150000],
      tenure: "owner",
      entries: { annualTaxableSpending: 40000, annualMiles: 0, annualMortgageInterest: 20000, homeValue: 500000 },
      overrides: { annualPropertyBill: 3000, combinedSalesPercent: 9.75 },
    }),
  );
  assert.deepEqual(tn.income.elections, { federal: "itemized-sales-tax", state: "no-deduction" });
  near(tn.tax("sales"), expected.sales, "sales");
  assert.equal(tn.tax("state-income"), 0);
  assert.equal(tn.income.federal.taxableIncome, expected.federalTaxable);
  assert.equal(tn.tax("federal-income"), expected.federal);
  near(tn.bar.tax.netYearlyTax, expected.yearly, "yearly tax");
});

test("South Central batch 1 TN sales election under the phased-down federal SALT cap", () => {
  const expected = probes.tnSaltCap;
  const tn = complete(
    household("US-TN", {
      wages: [600000],
      tenure: "owner",
      entries: { annualTaxableSpending: 200000, annualMiles: 0, annualMortgageInterest: 30000, homeValue: 1500000 },
      overrides: { annualPropertyBill: 5000 },
    }),
  );
  assert.deepEqual(tn.income.elections, { federal: "itemized-sales-tax", state: "no-deduction" });
  near(tn.tax("sales"), expected.sales, "sales");
  assert.equal(tn.income.federal.taxableIncome, expected.federalTaxable);
  near(tn.tax("federal-income"), expected.federal, "federal income tax");
  near(tn.tax("federal-additional-medicare"), expected.additionalMedicare, "additional Medicare");
  near(tn.bar.tax.netYearlyTax, expected.yearly, "yearly tax");
});
