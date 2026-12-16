import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import {
  calculateFederal,
  calculateFederalProvisional,
  calculateWageBases,
} from "../../../src/us/engine/federal/index.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase, stateBaseCandidates } from "../../../src/us/engine/state/base/index.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { candidate } from "../p5/helpers.ts";
import { complete as covered, inputFor } from "../p6a-mw/helpers.ts";
import { complete, household, year } from "../p414-midwest/production.ts";
import g from "./review.json" with { type: "json" };

const code = "US-IN";
const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === code) };
function personal(age: number, wage: number, pension: number, bill?: number, county = "001") {
  const s = household(code, {
    wages: [wage],
    adultAge: age,
    tenure: bill === undefined ? "renter" : "owner",
    entries: bill === undefined ? { monthlyQualifyingRent: 0 } : {},
    overrides: { inCountyFips: county, annualPropertyBill: bill },
  });
  const a = s.filingUnit.adults[0];
  if (pension) Object.assign(a, { annualQualifyingPension: pension, inPension: {} });
  assert.ok(s.homeOverrides);
  return { s, a, o: s.homeOverrides };
}
const saved = (s: UsScenario) => parseScenario(JSON.parse(JSON.stringify(s)));
function signed(s: UsScenario, expected: number | RegExp) {
  for (const input of [s, saved(s)]) {
    if (typeof expected === "number") {
      assert.equal(complete(input, data).bar.tax.netYearlyTax, expected);
    } else {
      const row = calculateHousehold(input, data).results[0];
      assert.equal(row.tax.netYearlyTax, null);
      assert.match(JSON.stringify(row.tax.gaps), expected);
    }
  }
}
function set(s: UsScenario, topic: "Home" | "Retirement", key: string, value: string) {
  const field = fieldsFor(topic, s, viewSchema.parse({})).find(f => f.id === key);
  assert.ok(field?.set, key);
  field.set(value);
}
function filed(s: UsScenario, preliminary: boolean) {
  const f = inputFor({
    jurisdiction: code,
    wages: s.filingUnit.adults.map(a => a.grossAnnualWages),
    preliminary,
    ownerTax: s.homeOverrides?.annualPropertyBill,
    renter: s.tenure === "renter",
    rent: (s.household.monthlyQualifyingRent ?? 0) * 12,
  });
  f.data = data.jurisdictions[0];
  f.filingUnit = saved(s).filingUnit;
  const lines = f.federal.pass === "final" ? f.federal.lines : f.federal.linesBeforeIncomeTaxSalt;
  lines.adjustedGrossIncome += s.filingUnit.adults[0].annualQualifyingPension ?? 0;
  Object.assign(f.jurisdictionInputs, {
    inCountyFips: s.homeOverrides?.inCountyFips,
    countyEffectivePercentOfGross:
      data.jurisdictions[0].localIncome.status === "available"
        ? { ...data.jurisdictions[0].localIncome.countyEffectivePercentOfGross, origin: "Default" }
        : undefined,
    inLakeResidentialCreditClaimed: s.homeOverrides?.inLakeResidentialCreditClaimed,
    propertyReliefAlreadyIncluded: s.homeOverrides?.propertyReliefAlreadyIncluded ?? true,
  });
  return f;
}
function checkFiled(f: ReturnType<typeof filed>, expected: number | RegExp) {
  const direct = calculateStateBase(f),
    candidates = stateBaseCandidates(f);
  if (typeof expected === "number") {
    assert.equal(covered(direct)[0].taxableIncome, expected);
    assert.equal([...covered(candidates)][0].bases[0].taxableIncome, expected);
  } else
    for (const answer of [direct, candidates]) {
      assert.equal(answer.status, "incomplete");
      assert.match(JSON.stringify(answer.gaps), expected);
    }
}

for (const age of [50, 60])
  test(`IN line 1h at ${age} and payroll confirmation survive reload`, () => {
    const { s, a } = personal(age, 0, 6000);
    a.inPension = { disability: 5200 };
    signed(s, /disabilityLine1h/);
    set(s, "Retirement", "disabilityLine1h-1", "0");
    signed(s, g.disability[0]);
    set(s, "Retirement", "disabilityLine1h-1", "6000");
    signed(s, /disabilityPayrollExempt/);
    set(s, "Retirement", "disabilityPayrollExempt-1", "true");
    signed(s, g.disability[1]);
    const r = complete(s, data);
    assert.equal(r.income.federal.earnedIncomeCredit, 461);
    assert.equal(r.credit("in-eitc"), 46);
    set(s, "Retirement", "disabilityLine1h-1", "");
    signed(s, /disabilityLine1h/);
  });

for (const preliminary of [true, false]) {
  test(`IN federal disability classification before filed pass preliminary=${preliminary}`, () => {
    const { s, a } = personal(50, 0, 6000);
    a.inPension = { disability: 5200 };
    const run = () =>
      (preliminary ? calculateFederalProvisional : calculateFederal)({
        scenario: s,
        filingUnit: s.filingUnit,
        workers: covered(calculateWageBases(s, data.federal)),
        candidate: candidate(),
        data: data.federal,
      });
    assert.equal(run().status, "incomplete");
    for (const pay of [0, 6000]) {
      a.disabilityLine1h = pay;
      a.disabilityPayrollExempt = true;
      const result = run();
      assert.equal(result.status, "complete");
      const lines = "pass" in result.value ? result.value.linesBeforeIncomeTaxSalt : result.value;
      assert.equal(lines.earnedIncomeCredit, pay ? 461 : 0);
      const f = filed(s, preliminary);
      Object.assign(f.federal.pass === "final" ? f.federal.lines : f.federal.linesBeforeIncomeTaxSalt, lines);
      checkFiled(f, 0);
    }
  });
  test(`IN filed missing Lake and explicit answers preliminary=${preliminary}`, () => {
    const { s } = personal(70, 0, 12000, 400, "089");
    const f = filed(s, preliminary);
    checkFiled(f, /inLakeResidentialCreditClaimed/);
    f.jurisdictionInputs.inLakeResidentialCreditClaimed = false;
    checkFiled(f, 9100);
    f.jurisdictionInputs.inLakeResidentialCreditClaimed = true;
    checkFiled(f, 9500);
    assert.equal(covered(calculateStateBase(f))[0].returnLines.lakeResidentialCredit, 300);
  });
  test(`IN filed Lake ceiling before payment provenance preliminary=${preliminary}`, () => {
    const { s, o } = personal(70, 50000, 12000, 1905.3, "089");
    o.inLakeResidentialCreditClaimed = true;
    const f = filed(s, preliminary);
    f.jurisdictionInputs.annualOwnerTax = complete(
      { ...s, seniorResidence: "launch-2026", homeOverrides: undefined },
      data,
    ).bar.inputs.annualOwnerTax;
    checkFiled(f, 58095);
  });
}

for (const unclassified of [undefined, "unclassified"] as const) {
  test(`IN ${unclassified} pension includes disability earnings`, () => {
    const { s, a } = personal(50, 3000, 500);
    s.household.monthlyQualifyingRent = 500;
    a.inPension = unclassified;
    signed(s, /inPension/);
    a.inPension = {};
    signed(s, g.unclassified[0]);
    a.inPension = { disability: 500 };
    a.disabilityLine1h = 500;
    a.disabilityPayrollExempt = true;
    signed(s, g.unclassified[1]);
    // Filed federal lines already establish earned income and EIC.
    for (const preliminary of [true, false]) {
      const f = filed(s, preliminary);
      f.filingUnit.adults[0].inPension = unclassified;
      checkFiled(f, 0);
    }
  });
  test(`IN ${unclassified} $200 pension stays within $9 in Adams`, () => {
    const { s, a } = personal(65, 50000, 200);
    a.inPension = unclassified;
    a.disabilityPayrollExempt = true;
    signed(s, g.small[0]);
    for (const preliminary of [true, false]) checkFiled(filed(s, preliminary), 48200);
    a.inPension = { military: 200 };
    signed(s, g.small[1]);
  });
}

for (const disabled of [true, false]) {
  function owner() {
    const x = disabled ? personal(64, 0, 18000, 3000) : personal(64, 50000, 0, 2040);
    if (disabled)
      Object.assign(x.a, { januaryFirstBirthday: true, inPension: { disability: 5200 }, disabilityLine1h: 0 });
    x.o.inLakeResidentialCreditClaimed = false;
    return x;
  }
  const name = disabled ? "disabled" : "surviving spouse";
  test(`IN gross ${name} bill and net correction`, () => {
    const { s, o } = owner();
    const totals = disabled ? g.disabledOwner : g.survivor;
    signed(s, totals[0]);
    o.propertyReliefAlreadyIncluded = false;
    signed(s, /annualPropertyBill/);
    o.propertyReliefAlreadyIncluded = true;
    o.annualPropertyBill = disabled ? 2875 : 1905;
    signed(s, totals[1]);
  });
  for (const preliminary of [true, false])
    test(`IN filed gross ${name} preliminary=${preliminary}`, () => {
      const { s, o } = owner();
      o.propertyReliefAlreadyIncluded = false;
      checkFiled(filed(s, preliminary), /annualPropertyBill/);
      o.propertyReliefAlreadyIncluded = true;
      o.annualPropertyBill = disabled ? 2875 : 1905;
      checkFiled(filed(s, preliminary), disabled ? 10800 : 47095);
    });
}

test("IN saved Lake eligibility is independent of January county", () => {
  const { s, o } = personal(70, 0, 12000, 400, "089");
  signed(s, /inLakeResidentialCreditClaimed/);
  set(s, "Home", "inLakeResidentialCreditClaimed", "false");
  signed(s, g.lake[0]);
  set(s, "Home", "inLakeResidentialCreditClaimed", "true");
  signed(s, g.lake[1]);
  set(s, "Home", "inLakeResidentialCreditClaimed", "");
  o.inCountyFips = "057";
  signed(s, /inLakeResidentialCreditClaimed/);
  delete o.inCountyFips;
  signed(s, /inLakeResidentialCreditClaimed/);
});

test("IN Lake income ceiling resolves a default bill", () => {
  const { s, o } = personal(70, 50000, 12000, 1905.3, "089");
  s.seniorResidence = "launch-2026";
  o.inLakeResidentialCreditClaimed = true;
  signed(s, g.high);
  delete o.annualPropertyBill;
  signed(s, g.high);
});

test("IN an edited bill requires a new Lake answer", () => {
  const { s, o } = personal(70, 0, 12000, 400, "089");
  o.inLakeResidentialCreditClaimed = false;
  set(s, "Home", "annualPropertyBill", "450");
  signed(s, /inLakeResidentialCreditClaimed/);
});

test("IN Lake eligibility matters only above the combined $15 limit", () => {
  for (const [pension, expected] of [
    [21034, 1207],
    [21033, /inLakeResidentialCreditClaimed/],
  ] as const) {
    const { s } = personal(70, 0, pension, 400, "089");
    signed(s, expected);
    for (const preliminary of [true, false])
      checkFiled(filed(s, preliminary), pension === 21034 ? 18134 : /inLakeResidentialCreditClaimed/);
  }
});

test("IN the deduction beats the last dollar of Lake credit on the assumed parcel", () => {
  const { s, o } = personal(70, 0, 21099, 1905.3, "089");
  s.seniorResidence = "launch-2026";
  delete o.annualPropertyBill;
  o.inLakeResidentialCreditClaimed = true;
  signed(s, 2647.3);
  for (const preliminary of [true, false]) {
    const f = filed(s, preliminary);
    f.jurisdictionInputs.annualOwnerTax = complete({ ...s, homeOverrides: undefined }, data).bar.inputs.annualOwnerTax;
    checkFiled(f, 16694);
  }
});

test("IN line 1h and payroll can matter independently of EIC", () => {
  const { s, a } = personal(50, 50000, 500);
  a.inPension = { disability: 500 };
  signed(s, /disabilityLine1h/);
  a.disabilityLine1h = 500;
  signed(s, /disabilityPayrollExempt/);
  a.disabilityPayrollExempt = false;
  signed(s, /disabilityPayrollExempt/);
  delete a.disabilityPayrollExempt;
  a.annualQualifyingPension = 100;
  a.inPension = { disability: 100 };
  a.disabilityLine1h = 100;
  signed(s, 9894);
  delete a.disabilityLine1h;
  signed(s, 9894);
});

test("IN working launch owners keep the gross bill only below the prior-roll survivor age", () => {
  const { s, a, o } = personal(60, 50000, 0, 2040);
  s.seniorResidence = "launch-2026";
  o.propertyReliefAlreadyIncluded = false;
  signed(s, g.survivor[0]);
  assert.equal(complete(s, data).bar.inputs.propertyReliefAlreadyIncluded, false);
  a.age = 61;
  signed(s, /annualPropertyBill/);
  a.age = 50;
  a.annualQualifyingPension = 6000;
  a.inPension = { disability: 5200 };
  a.disabilityLine1h = 0;
  signed(s, /annualPropertyBill/);
});
