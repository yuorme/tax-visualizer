import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase, stateBaseCandidates } from "../../../src/us/engine/state/base/index.ts";
import { complete as covered, inputFor } from "../p6a-mw/helpers.ts";
import { complete, household, year } from "../p414-midwest/production.ts";
import g from "./round2.json" with { type: "json" };

const indiana = "US-IN";
const texas = "US-TX";
const data = {
  ...year,
  jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === indiana || j.jurisdiction === texas),
};

function renter(amount: number, wages = 50000) {
  const s = household(indiana, {
    wages: [wages],
    adultAge: 50,
    entries: { monthlyQualifyingRent: 0 },
    overrides: { inCountyFips: "001" },
  });
  const a = s.filingUnit.adults[0];
  a.annualQualifyingPension = amount;
  a.inPension = { disability: amount };
  return { s, a };
}

function check(s: UsScenario, code: typeof indiana | typeof texas, expected: number | RegExp) {
  for (const input of [s, parseScenario(JSON.parse(JSON.stringify(s)))]) {
    const row = calculateHousehold(input, data).results.find(r => r.jurisdiction === code);
    assert.ok(row);
    if (typeof expected === "number") assert.equal(row.tax.netYearlyTax, expected);
    else {
      assert.equal(row.tax.netYearlyTax, null);
      assert.match(JSON.stringify(row.tax.gaps), expected);
    }
  }
}

test("IN blank line 1h is bounded separately for Texas", () => {
  const { s, a } = renter(100);
  a.disabilityPayrollExempt = true;
  for (const pay of [undefined, 0, 50, 100]) {
    a.disabilityLine1h = pay;
    check(s, texas, g.texas);
    check(s, indiana, g.nonexempt[0]);
  }
  const low = renter(6000, 0);
  low.a.disabilityPayrollExempt = true;
  check(low.s, texas, /disabilityLine1h/);
  low.a.disabilityLine1h = 6000;
  check(low.s, texas, -461);
});

for (const answer of [undefined, "unclassified"] as const)
  test(`IN ${answer} pension includes payroll-taxable disability`, () => {
    const { s, a } = renter(300);
    a.inPension = answer;
    check(s, indiana, /inPension/);
    a.disabilityPayrollExempt = true;
    check(s, indiana, g.unclassified[0]);
    a.inPension = { disability: 300 };
    a.disabilityLine1h = 300;
    check(s, indiana, g.unclassified[0]);
    a.disabilityPayrollExempt = false;
    check(s, indiana, /disabilityPayrollExempt/);
    // At this AGI IT-2440 is zero. The all-wage return holds AGI fixed
    // and independently prices the full Social Security and Medicare bases.
    check(renter(0, 50300).s, indiana, g.unclassified[1]);
  });

test("IN explicit payroll No tests the unknown taxable portion", () => {
  const { s, a } = renter(100);
  a.disabilityLine1h = 100;
  a.disabilityPayrollExempt = false;
  check(s, indiana, g.nonexempt[0]);
  check(s, texas, g.texas);
  assert.equal(a.disabilityPayrollExempt, false);
  check(renter(0, 50100).s, indiana, g.nonexempt[1]);
  a.annualQualifyingPension = 200;
  a.inPension = { disability: 200 };
  a.disabilityLine1h = 200;
  check(s, indiana, /disabilityPayrollExempt/);
  check(s, texas, /disabilityPayrollExempt/);
});

for (const preliminary of [true, false])
  test(`IN filed gross default bill preliminary=${preliminary}`, () => {
    const s = household(indiana, {
      wages: [50000],
      adultAge: 70,
      tenure: "owner",
      overrides: { inCountyFips: "001", inLakeResidentialCreditClaimed: false, annualPropertyBill: 2040 },
    });
    assert.equal(complete(s, data).bar.tax.netYearlyTax, g.owner[0]);
    const f = inputFor({ jurisdiction: indiana, wages: [50000], ownerTax: 2040, preliminary });
    f.filingUnit = s.filingUnit;
    f.data = data.jurisdictions.find(j => j.jurisdiction === indiana) ?? assert.fail();
    const assumed = complete({ ...s, seniorResidence: "launch-2026", homeOverrides: undefined }, data).bar.inputs;
    const bill = assumed.annualOwnerTax;
    assert.ok(bill.status === "available" && bill.origin === "Default");
    f.jurisdictionInputs = {
      ...assumed,
      inCountyFips: "001",
      inLakeResidentialCreditClaimed: false,
      annualOwnerTax: { ...bill, value: 2040 },
      propertyReliefAlreadyIncluded: false,
    };
    for (const result of [calculateStateBase(f), stateBaseCandidates(f)]) {
      assert.equal(result.status, "incomplete");
      assert.match(JSON.stringify(result.gaps), /annualPropertyBill/);
    }
    f.jurisdictionInputs.propertyReliefAlreadyIncluded = true;
    f.jurisdictionInputs.annualOwnerTax = { ...bill, value: 1905 };
    assert.equal(covered(calculateStateBase(f))[0].taxableIncome, 46095);
    assert.equal([...covered(stateBaseCandidates(f))][0].bases[0].taxableIncome, 46095);
    assert.ok(s.homeOverrides);
    s.homeOverrides.annualPropertyBill = 1905;
    check(s, indiana, g.owner[1]);
  });

test("IN payroll and pension treatment share the same $15 limit", () => {
  const { s, a } = renter(150);
  a.inPension = "unclassified";
  check(s, indiana, /inPension/);
  a.disabilityPayrollExempt = true;
  check(s, indiana, 9902);
  a.inPension = { military: 150 };
  check(s, indiana, 9896);
  delete a.disabilityPayrollExempt;
  a.inPension = { disability: 150 };
  a.disabilityLine1h = 150;
  check(s, indiana, 9902);
});

test("IN a senior's $200 unclassified pension needs the payroll fact", () => {
  const { s, a } = renter(200);
  a.age = 65;
  a.inPension = "unclassified";
  check(s, indiana, /inPension/);
  a.disabilityPayrollExempt = true;
  check(s, indiana, 8899);
});
