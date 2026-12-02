import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import type { FederalElection } from "../../../src/us/contracts/stages.ts";
import type { FilingStatus } from "../../../src/us/contracts/values.ts";
import { federalCredits } from "../../../src/us/engine/federal/credits.ts";
import {
  calculateFederal,
  calculateFederalPayroll,
  calculateFederalProvisional,
  calculateWageBases,
  federalCoverage,
} from "../../../src/us/engine/federal/index.ts";
import { earnedIncomeCredit, regularIncomeTax } from "../../../src/us/engine/federal/tables.ts";
import { calculate, candidate, child, complete, data, near, scenario } from "./helpers.ts";

const golden = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "golden.json"), "utf8"));

test("pilot imports retain pinned bytes and load through the production loader", () => {
  const imports = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "inputs/imports.json"), "utf8"));
  assert.equal(imports.commit, "d91273f3f86cb95a4dd8cd26d05d8e4ae517bc97");
  for (const file of imports.files) {
    const bytes = fs.readFileSync(path.join(import.meta.dirname, "inputs", file.fixturePath));
    assert.equal(createHash("sha256").update(bytes).digest("hex"), file.sha256, file.sourcePath);
  }
  assert.equal(data.year, 2026);
});

for (const fixture of golden.wages)
  test(`wage bases: ${fixture.name}`, () => {
    const s = scenario([fixture.gross]);
    const adult = s.filingUnit.adults[0];
    adult.age = fixture.age;
    if (fixture.defaultHealth) delete adult.annualHealthPremium;
    else adult.annualHealthPremium = fixture.premium ?? 0;
    if (fixture.afterTax) adult.healthPremiumTreatment = "after-tax";
    adult.traditional401kAnnual = fixture.traditional;
    adult.roth401kAnnual = fixture.roth;
    const [w] = complete(calculateWageBases(s, data));
    [
      w.federalIncomeWages,
      w.socialSecurityWages,
      w.section125Reduction,
      w.traditional401kReduction,
      w.roth401kPayment,
    ].forEach((value, i) => {
      near(value, fixture.expected[i]);
    });
    assert.equal(w.medicareWages, w.socialSecurityWages);
  });

test("premium assigned once, explicit payer, zeros and provenance survive", () => {
  const s = scenario([60000, 100000]);
  for (const a of s.filingUnit.adults) delete a.annualHealthPremium;
  const workers = complete(calculateWageBases(s, data));
  assert.deepEqual(
    workers.map(w => w.section125Reduction),
    [0, 7471],
  );
  assert.deepEqual(
    workers.map(w => w.healthPremium.status === "available" && w.healthPremium.origin),
    ["Default", "Default"],
  );
  s.filingUnit.defaultPremiumPayerId = "adult-0";
  assert.deepEqual(
    complete(calculateWageBases(s, data)).map(w => w.section125Reduction),
    [7471, 0],
  );
  s.filingUnit.adults[0].annualHealthPremium = 0;
  const zero = complete(calculateWageBases(s, data));
  assert.deepEqual(
    zero.map(w => w.section125Reduction),
    [0, 0],
  );
  assert.ok(zero[0].healthPremium.status === "available" && zero[0].healthPremium.origin === "User-entered");
  const estimated = calculateFederalPayroll({ filingUnit: s.filingUnit, workers, data });
  assert.deepEqual(
    estimated.map(line => line.status),
    ["estimated", "estimated", "estimated"],
  );
});

for (const fixture of golden.payroll)
  test(`FICA: ${fixture.wages.join(" + ")}`, () => {
    const s = scenario(fixture.wages);
    const lines = calculateFederalPayroll({
      filingUnit: s.filingUnit,
      workers: complete(calculateWageBases(s, data)),
      data,
    });
    lines.forEach((line, i) => {
      assert.ok(line.status === "calculated" || line.status === "estimated");
      if (line.status === "calculated" || line.status === "estimated") near(line.amount, fixture.expected[i]);
    });
  });

for (const fixture of golden.federal)
  test(`federal golden: ${fixture.name}`, () => {
    const s = scenario(fixture.wages, fixture.status);
    s.household = fixture.household ?? {};
    s.filingUnit.dependents = Array.from({ length: fixture.children ?? 0 }, (_, i) => child(`child-${i}`));
    s.filingUnit.adults.forEach((a, i) => {
      a.eligibleSsn = fixture.adultSsns?.[i] ?? true;
      a.age = fixture.age ?? a.age;
      a.traditional401kAnnual = fixture.traditional ?? 0;
    });
    const result = calculate(s, candidate(fixture.election, fixture.incomeTax, fixture.salesTax, fixture.propertyTax));
    for (const [key, expected] of Object.entries(fixture.expected)) {
      const [first, second] = key.split(".");
      const actual = second ? result.additionalLines[second] : result[first as keyof typeof result];
      assert.equal(typeof actual, "number", key);
      near(actual as number, expected as number);
    }
    near(
      result.netIncomeTax,
      result.taxBeforeCredits -
        result.nonrefundableCredits -
        result.earnedIncomeCredit -
        result.additionalChildTaxCredit -
        result.otherRefundableCredits,
    );
  });

for (const fixture of golden.salt)
  test(`SALT cap at MAGI ${fixture.agi}`, () => {
    for (const election of ["itemized-income-tax", "itemized-sales-tax"] as const) {
      const result = calculate(scenario([fixture.agi]), candidate(election, 100000, 100000));
      near(result.allowedSalt, fixture.cap);
    }
  });

for (const fixture of golden.savers)
  test(`saver bands: ${fixture.status} ${fixture.agi}`, () => {
    const status = fixture.status as FilingStatus;
    const s = scenario(
      status === "married-filing-jointly" ? [fixture.agi / 2, fixture.agi / 2] : [fixture.agi],
      status,
    );
    for (const a of s.filingUnit.adults) a.roth401kAnnual = 2000;
    const result = federalCredits(
      s.filingUnit,
      complete(calculateWageBases(s, data)),
      fixture.agi,
      10000,
      0,
      () => 0,
      data,
    );
    near(result.saversCredit, fixture.credit);
  });

test("saver liability limit and order preserve refundable ACTC", () => {
  const s = scenario([22000]);
  s.filingUnit.adults[0].traditional401kAnnual = 2000;
  s.filingUnit.dependents = [child("child")];
  const result = calculate(s);
  assert.equal(result.additionalLines.saversCredit, 393);
  assert.equal(result.childTaxCredit, 0);
  assert.equal(result.additionalChildTaxCredit, 1700);
  assert.equal(result.netIncomeTax, -6127);
  s.filingUnit.adults[0].age = 17;
  assert.equal(calculate(s).additionalLines.saversCredit, 0);
  s.filingUnit.adults[0].age = 18;
  assert.equal(calculate(s).additionalLines.saversCredit, 393);
});

test("income/sales SALT elections, cap, standard independence and provisional pass", () => {
  const s = scenario([100000]);
  near(calculate(s, candidate("itemized-income-tax", 8000, 3000, 2000)).allowedSalt, 10000);
  near(calculate(s, candidate("itemized-sales-tax", 8000, 3000, 2000)).allowedSalt, 5000);
  near(calculate(s, candidate("itemized-sales-tax", 0, 3000, 50000)).allowedSalt, 40400);
  const c = candidate("standard");
  c.estimatedStateLocalIncomeTaxPaid = { status: "incomplete", gaps: [{ path: "state", reason: "pending" }] };
  c.eligibleGeneralSalesTax = { status: "missing", unit: "USD/year", reason: "pending" };
  c.deductibleRealPropertyTax = { status: "missing", unit: "USD/year", reason: "pending" };
  assert.equal(calculate(s, c).allowedSalt, 0);
  const { estimatedStateLocalIncomeTaxPaid: _ignored, ...provisionalCandidate } = candidate(
    "itemized-income-tax",
    99000,
    0,
    5000,
  );
  const provisional = complete(
    calculateFederalProvisional({
      scenario: s,
      filingUnit: s.filingUnit,
      workers: complete(calculateWageBases(s, data)),
      data,
      candidate: provisionalCandidate,
    }),
  );
  assert.equal(provisional.pass, "preliminary");
  assert.equal(provisional.linesBeforeIncomeTaxSalt.allowedSalt, 5000);
  assert.equal(provisional.linesBeforeIncomeTaxSalt.adjustedGrossIncome, 100000);
});

test("election equality and medical/charity floor and ceiling boundaries", () => {
  const s = scenario([100000]);
  assert.equal(calculate(s, candidate("itemized-income-tax", 16100)).deduction, calculate(s).deduction);
  s.household = { annualUnreimbursedMedical: 7500, annualCharitableGifts: 500 };
  let result = calculate(s, candidate("itemized-income-tax"));
  assert.equal(result.additionalLines.medicalDeduction, 0);
  assert.equal(result.additionalLines.charityDeduction, 0);
  s.household = { annualUnreimbursedMedical: 7501, annualCharitableGifts: 501 };
  result = calculate(s, candidate("itemized-income-tax"));
  assert.equal(result.deduction, 2);
  s.household.annualCharitableGifts = 60001;
  assert.equal(calculate(s, candidate("itemized-income-tax")).additionalLines.charityDeduction, 59500);
  const joint = scenario([50000, 50000]);
  joint.household.annualCharitableGifts = 2001;
  assert.equal(calculate(joint).deduction, 34200);
  // Mortgage interest is an eligible interest amount, not a principal amount subject to the debt ceiling.
  s.household = { annualMortgageInterest: 800000 };
  assert.equal(calculate(s, candidate("itemized-income-tax")).deduction, 800000);
});

test("section 68 threshold, lesser-of branches and AMT exemption boundaries", () => {
  const s = scenario([640600]);
  s.household.annualMortgageInterest = 100;
  near(calculate(s, candidate("itemized-sales-tax")).additionalLines.section68Reduction, 0);
  s.filingUnit.adults[0].grossAnnualWages++;
  near(calculate(s, candidate("itemized-sales-tax")).additionalLines.section68Reduction, 2 / 37);
  s.filingUnit.adults[0].grossAnnualWages = 700000;
  near(calculate(s, candidate("itemized-sales-tax")).additionalLines.section68Reduction, 200 / 37);
  for (const fixture of golden.amtExemptions) {
    near(calculate(scenario(fixture.wages)).additionalLines.amtExemption, fixture.exemption);
  }
});

test("identification rules: either joint SSN, all EITC SSNs, dependent ITIN and ODC fallback", () => {
  const s = scenario([50000, 0]);
  s.filingUnit.dependents = [child("child")];
  for (const ssns of [
    [true, false],
    [false, true],
    [true, true],
    [false, false],
  ]) {
    s.filingUnit.adults.forEach((a, i) => {
      a.eligibleSsn = ssns[i];
    });
    const r = calculate(s);
    assert.equal(r.additionalLines.childCreditBeforePhaseout, ssns.some(Boolean) ? 2200 : 0);
    assert.equal(r.additionalLines.otherDependentCreditBeforePhaseout, ssns.some(Boolean) ? 0 : 500);
    assert.equal(r.earnedIncomeCredit > 0, ssns.every(Boolean));
  }
  s.filingUnit.adults.forEach(a => {
    a.eligibleSsn = true;
  });
  s.filingUnit.dependents[0].eligibleSsn = false;
  let result = calculate(s);
  assert.equal(result.additionalLines.childCreditBeforePhaseout, 0);
  assert.equal(result.childTaxCredit, 500);
  assert.equal(result.additionalChildTaxCredit, 0);
  assert.equal(result.earnedIncomeCredit, 0);
  s.filingUnit.dependents[0] = child("older", { age: 17, otherDependentCreditEligible: true });
  result = calculate(s);
  assert.equal(result.additionalLines.childCreditBeforePhaseout, 0);
  assert.equal(result.childTaxCredit, 500);
});

test("child credit stepped phaseout and ACTC earned-income floor", () => {
  for (const fixture of golden.childPhaseouts) {
    const s = scenario([fixture.income]);
    s.filingUnit.dependents = [child("child")];
    assert.equal(calculate(s).childTaxCredit, fixture.credit);
  }
  for (const [income, actc] of [
    [2499, 0],
    [2500, 0],
    [2501, 0.15],
  ]) {
    const s = scenario([income]);
    s.filingUnit.dependents = [child("child")];
    near(calculate(s).additionalChildTaxCredit, actc);
  }
  const s = scenario([30000]);
  s.filingUnit.adults[0].age = 60;
  s.filingUnit.adults[0].traditional401kAnnual = 30000;
  s.filingUnit.dependents = [child("older", { age: 18, otherDependentCreditEligible: true })];
  assert.equal(calculate(s).additionalChildTaxCredit, 0);
});

test("EITC age gate, joint age rule and explicit qualifying-child facts", () => {
  const s = scenario([10000]);
  s.filingUnit.adults[0].age = 24;
  assert.equal(calculate(s).earnedIncomeCredit, 0);
  s.filingUnit.adults[0].age = 25;
  assert.equal(calculate(s).earnedIncomeCredit, 664);
  const joint = scenario([10000, 0]);
  joint.filingUnit.adults[0].age = 24;
  joint.filingUnit.adults[1].age = 25;
  assert.equal(calculate(joint).earnedIncomeCredit, 664);
  s.filingUnit.dependents = [child("not-qualified", { eitcQualifyingChild: false })];
  assert.equal(calculate(s).earnedIncomeCredit, 664);
  s.filingUnit.dependents[0].eitcQualifyingChild = true;
  assert.equal(calculate(s).earnedIncomeCredit, 3409);
  // Worksheet A applies a separate AGI phaseout lookup, without treating AGI as additional earned income.
  assert.equal(earnedIncomeCredit(s.filingUnit, 10000, 40000, data), 1849);
});

test("missing/unknown parameters produce gaps and payroll preserves known lines", () => {
  const s = scenario();
  const missing = structuredClone(data);
  if (missing.incomeTax.status !== "available" || missing.payroll.status !== "available") throw new Error("fixture");
  const ordinary = missing.incomeTax.programs.find(p => p.program === "us-federal-ordinary-income-v1");
  assert.ok(ordinary);
  ordinary.program = "unknown-rule-v1";
  const input = {
    filingUnit: s.filingUnit,
    workers: complete(calculateWageBases(s, data)),
    data: missing,
    scenario: s,
    candidate: candidate(),
  };
  assert.equal(calculateFederal(input).status, "incomplete");
  const socialSecurity = missing.payroll.programs.find(p => p.program === "us-federal-social-security-v1");
  assert.ok(socialSecurity);
  socialSecurity.params["employee-rate"] = {
    status: "missing",
    unit: "fraction",
    reason: "Not collected",
  };
  const payroll = calculateFederalPayroll({ ...input, data: missing });
  assert.deepEqual(
    payroll.map(p => p.status),
    ["missing", "calculated", "calculated"],
  );
  assert.equal(calculateFederal({ ...input, data, workers: [] }).status, "incomplete");
  const c = candidate("itemized-income-tax");
  c.estimatedStateLocalIncomeTaxPaid = { status: "incomplete", gaps: [{ path: "state", reason: "Not calculated" }] };
  assert.equal(calculateFederal({ ...input, data, candidate: c }).status, "incomplete");
  const unknownPayroll = structuredClone(data);
  if (unknownPayroll.payroll.status !== "available") throw new Error("fixture");
  unknownPayroll.payroll.programs.push({
    ...unknownPayroll.payroll.programs[0],
    id: "unknown-payroll",
    program: "unknown-payroll-v1",
  });
  assert.equal(calculateFederal({ ...input, data: unknownPayroll }).status, "complete");
  const badUnits = structuredClone(data);
  if (badUnits.incomeTax.status !== "available") throw new Error("fixture");
  const saver = badUnits.incomeTax.programs.find(p => p.program === "us-federal-savers-credit-v1");
  assert.ok(saver);
  saver.params["contribution-cap-per-adult"] = {
    status: "available",
    value: 2000,
    unit: "USD",
    evidence: badUnits.incomeTax.programs[0].evidence,
  };
  assert.equal(calculateFederal({ ...input, data: badUnits }).status, "incomplete");
  const noPremium = structuredClone(data);
  noPremium.defaults.health.singleAnnualPremium = { status: "missing", unit: "USD/year", reason: "Pending" };
  const noWork = scenario([0]);
  delete noWork.filingUnit.adults[0].annualHealthPremium;
  assert.equal(complete(calculateWageBases(noWork, noPremium))[0].federalIncomeWages, 0);
  assert.ok(federalCoverage.assumptions.length >= 5);
});

test("publisher tax/EITC rows validate lookup generation independently", () => {
  const text = fs.readFileSync(path.join(import.meta.dirname, "inputs/reference-tables.txt"), "utf8");
  const [beforeTax, afterTax] = text.split("Tax TableCAUTION");
  assert.ok(afterTax, "Pinned publisher contains tax table");
  let eitcRows = 0,
    taxRows = 0;
  for (const line of beforeTax.split("\n")) {
    if (!/^\d[\d,]* \d[\d,]*(?: [\d,]+){8}$/.test(line)) continue;
    const [from, through, ...values] = line.split(" ").map(v => Number(v.replaceAll(",", "")));
    for (const status of ["single", "married-filing-jointly"] as const) {
      for (let children = 0; children <= 3; children++) {
        const s = scenario(status === "single" ? [from] : [from, 0], status);
        s.filingUnit.dependents = Array.from({ length: children }, (_, i) => child(`child-${i}`));
        for (const income of [from, through - 1]) {
          assert.equal(
            earnedIncomeCredit(s.filingUnit, income, income, data),
            values[children + (status === "single" ? 0 : 4)],
            `${status}, ${children} children, income ${income}`,
          );
        }
      }
    }
    eitcRows++;
  }
  for (const line of afterTax.split("\n")) {
    if (!/^\d[\d,]* \d[\d,]*(?: [\d,]+){4}$/.test(line)) continue;
    const [from, through, single, joint, _separate, hoh] = line.split(" ").map(v => Number(v.replaceAll(",", "")));
    for (const [status, expected] of [
      ["single", single],
      ["married-filing-jointly", joint],
      ["head-of-household", hoh],
    ] as const) {
      for (const income of [from, through - 1])
        assert.equal(regularIncomeTax(income, status, data), expected, `${status} ${income}`);
    }
    taxRows++;
  }
  assert.ok(eitcRows > 100 && taxRows > 50, `${eitcRows} EITC, ${taxRows} tax rows`);
  const s = scenario([70200, 0]);
  s.filingUnit.dependents = [child("a"), child("b"), child("c")];
  for (const [income, expected] of [
    [70200, 5],
    [70243, 5],
    [70244, 0],
  ]) {
    assert.equal(earnedIncomeCredit(s.filingUnit, income, income, data), expected);
  }
});

test("published EITC plateau transitions and every final partial row", () => {
  for (const fixture of golden.eitcRows) {
    for (const status of ["single", "head-of-household", "married-filing-jointly"] as const) {
      const s = scenario(status === "married-filing-jointly" ? [fixture.income, 0] : [fixture.income], status);
      for (let children = 0; children <= 4; children++) {
        s.filingUnit.dependents = Array.from({ length: children }, (_, i) => child(`child-${i}`));
        assert.equal(
          earnedIncomeCredit(s.filingUnit, fixture.income, fixture.income, data),
          fixture.credits[Math.min(children, 3) + (status === "married-filing-jointly" ? 4 : 0)],
        );
      }
    }
  }
  for (const fixture of golden.eitcFinalRows) {
    const s = scenario(fixture.status === "single" ? [0] : [0, 0], fixture.status);
    s.filingUnit.dependents = Array.from({ length: fixture.children }, (_, i) => child(`child-${i}`));
    for (const income of [fixture.from, fixture.throughExclusive - 1]) {
      assert.equal(earnedIncomeCredit(s.filingUnit, income, income, data), fixture.credit);
    }
    for (const income of [fixture.throughExclusive, fixture.throughExclusive + 1]) {
      assert.equal(earnedIncomeCredit(s.filingUnit, income, income, data), 0);
    }
  }
});

test("AMT rate breakpoint applies after exemption and medical floors do not add Section 125 premiums", () => {
  for (const [income, tmt] of [
    [334599, 63569.74],
    [334600, 63570],
    [334601, 63570.28],
  ]) {
    near(calculate(scenario([income])).additionalLines.tentativeMinimumTax, tmt);
  }
  const s = scenario([110000]);
  s.filingUnit.adults[0].annualHealthPremium = 10000;
  s.household.annualUnreimbursedMedical = 7500;
  assert.equal(calculate(s, candidate("itemized-income-tax")).additionalLines.medicalDeduction, 0);
});

test("tax-table and schedule boundary retains actual entered income", () => {
  const s = scenario([116099]);
  const below = calculate(s);
  assert.equal(below.taxableIncome, 99999);
  assert.equal(below.regularIncomeTax, 16707);
  s.filingUnit.adults[0].grossAnnualWages = 116100;
  assert.equal(calculate(s).regularIncomeTax, 16712);
  // Every election is calculated even when its deduction is less than the standard deduction.
  for (const election of ["itemized-income-tax", "itemized-sales-tax"] as FederalElection[]) {
    assert.equal(calculate(s, candidate(election)).deduction, 0);
  }
});
