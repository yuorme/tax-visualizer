import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase, stateBaseCandidates } from "../../../src/us/engine/state/base/index.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { complete as covered, inputFor } from "../p6a-mw/helpers.ts";
import { complete, household, year } from "../p414-midwest/production.ts";
import g from "./returns.json" with { type: "json" };

const code = "US-IN";
const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === code) };
const profiles = loadProfiles(2026).profiles;
const result = (s: UsScenario) => complete(s, data);
const base = (s: UsScenario) => result(s).income.stateReturn.bases[0];
const claimant = { residentMonths: 6, prisonDays: 179 };
function personal(wages: number[], age = 65, bill?: number) {
  return household(code, {
    wages,
    adultAge: age,
    status: wages.length === 2 ? "married-filing-jointly" : "single",
    tenure: bill === undefined ? "renter" : "owner",
    entries: bill === undefined ? { monthlyQualifyingRent: 0 } : {},
    overrides: { inCountyFips: "057", annualPropertyBill: bill },
  });
}
function gap(s: UsScenario, path: RegExp) {
  const row = calculateHousehold(s, data).results[0];
  assert.equal(row.tax.netYearlyTax, null);
  assert.match(JSON.stringify(row.tax.gaps), path);
}

for (const [name, expected] of Object.entries(g.launch)) {
  const profile = profiles.find(p => p.id === name);
  assert.ok(profile);
  for (const tenure of ["owner", "renter"] as const)
    test(`US-IN ${name} ${tenure} signed return`, () => {
      const s = profileScenario(profile, tenure, code);
      const [taxable, state, county, numerator, aligned, annual] = expected[tenure];
      for (let i = 0; i < s.filingUnit.adults.length; i++) {
        const r = result(s);
        assert.equal(r.income.elections.federal, "standard");
        assert.equal(r.income.stateReturn.bases[0].taxableIncome, taxable);
        assert.equal(r.tax("state-income"), state);
        assert.equal(r.tax("county-income"), numerator / 6973333);
        assert.equal(r.tax("property"), tenure === "owner" ? g.bill : 0);
        assert.equal(Number(r.bar.tax.netYearlyTax?.toFixed(2)), annual);
        const adams = result({ ...s, homeOverrides: { home: code, year: 2026, inCountyFips: "001" } });
        assert.equal(adams.tax("county-income"), county);
        assert.equal(Number(adams.bar.tax.netYearlyTax?.toFixed(2)), aligned);
        s.filingUnit.adults.reverse();
      }
    });
}

test("IN age and blind boxes", () => {
  for (const [age, jan, blind, exempt] of g.boxes) {
    const s = personal([30000], age);
    Object.assign(s.filingUnit.adults[0], { januaryFirstBirthday: !!jan, legallyBlind: !!blind });
    assert.equal(base(s).exemptions, exempt);
  }
  for (const [agi, exempt] of g.cutoff) {
    const s = personal([30000]);
    Object.assign(s.filingUnit.adults[0], {
      annualQualifyingPension: agi - 30000,
      inPension: { military: agi - 30000 },
    });
    assert.equal(base(s).exemptions, exempt);
  }
});

test("IN joint itemizer in both orders", () => {
  const s = personal([41000, 40000], 65, 1000);
  Object.assign(s.filingUnit.adults[0], { age: 64, januaryFirstBirthday: true, legallyBlind: true });
  s.household.annualMortgageInterest = 40000;
  for (const sales of [0, 5000]) {
    s.household.annualTaxableSpending = sales / 0.07;
    for (let i = 0; i < 2; i++) {
      const r = result(s);
      const b = r.income.stateReturn.bases[0];
      assert.deepEqual([b.exemptions, b.taxableIncome, r.tax("state-income"), r.tax("county-income")], g.joint);
      assert.equal(r.income.estimatedStateLocalIncomeTaxPaid.value, 3038);
      assert.equal(r.income.elections.federal, sales ? "itemized-sales-tax" : "itemized-income-tax");
      s.filingUnit.adults.reverse();
    }
  }
});

test("IN claimable filer", () => {
  const s = personal([0]);
  Object.assign(s.filingUnit.adults[0], { claimableAsDependent: true, inElderlyClaim: claimant });
  assert.equal(result(s).bar.tax.netYearlyTax, g.claimable);
  for (const i of [0, 1]) {
    const joint = personal([40000, 40000]);
    joint.filingUnit.adults[i].claimableAsDependent = true;
    gap(joint, /claimableAsDependent/);
  }
});

test("IN pension categories", () => {
  for (const [military, railroad, taxable] of g.pensions) {
    const s = personal([50000]);
    Object.assign(s.filingUnit.adults[0], { annualQualifyingPension: 20000, inPension: { military, railroad } });
    assert.equal(base(s).taxableIncome, taxable);
    assert.equal(result(s).tax("county-income"), Math.round((taxable * 11) / 1000));
  }
  const s = personal([50000]);
  Object.assign(s.filingUnit.adults[0], {
    annualQualifyingPension: 2000,
    inPension: { military: 1000.5, railroad: 999.5 },
  });
  assert.equal(base(s).subtractions, 2001);
  s.filingUnit.adults[0].inPension = { military: 1500, civil: 501 };
  assert.throws(() => parseScenario(s), /Indiana pension portions/);
});

test("IN civil annuities", () => {
  for (const [age, jan, amount] of g.civil) {
    const s = personal([0], age);
    const a = s.filingUnit.adults[0];
    Object.assign(a, { annualQualifyingPension: 20000, januaryFirstBirthday: !!jan, inPension: { civil: 20000 } });
    assert.equal(base(s).subtractions, amount);
    a.inPension = { civil: 8000, survivor: 12000 };
    assert.equal(base(s).subtractions, age < 62 ? 12000 : 16000);
  }
  const s = personal([0, 0], 68);
  const [a, b] = s.filingUnit.adults;
  Object.assign(a, {
    annualQualifyingPension: 13700,
    inPension: { civil: 13700 },
    socialSecurityBenefits: { gross: 17500, taxable: 0, nontaxable: 17500 },
  });
  Object.assign(b, {
    annualQualifyingPension: 21900,
    inPension: { civil: 21900 },
    socialSecurityBenefits: { gross: 6300, taxable: 0, nontaxable: 6300 },
  });
  for (let i = 0; i < 2; i++) {
    assert.equal(base(s).subtractions, g.offsets[1]);
    s.filingUnit.adults.reverse();
  }
  a.inPension = { civil: 6000 };
  a.socialSecurityBenefits = { gross: 1200, taxable: 0, nontaxable: 1200 };
  assert.equal(base(s).subtractions, g.offsets[0] + g.offsets[1]);
  b.inPension = { civil: 18000, railroad: 2000, railroadExtra: 500 };
  b.socialSecurityBenefits = { gross: 2000, taxable: 1000, nontaxable: 1000 };
  b.railroadEquivalentBenefits = { gross: 1500, taxable: 500, nontaxable: 1000 };
  assert.equal(base(s).subtractions, g.offsets[0] + g.offsets[2] + 1500);
});

test("IN disability retirement", () => {
  for (const [agi, allowed] of g.disability) {
    const s = personal([agi - 12000, 0]);
    for (const a of s.filingUnit.adults)
      Object.assign(a, { annualQualifyingPension: 6000, inPension: { disability: 6000 }, disabilityLine1h: 0 });
    assert.equal(base(s).subtractions, allowed);
  }
  const s = personal([12000]);
  Object.assign(s.filingUnit.adults[0], {
    annualQualifyingPension: 780,
    inPension: { disability: 600 },
    disabilityLine1h: 0,
  });
  assert.equal(base(s).subtractions, 600);
});

test("IN elderly tables and saved claims", () => {
  for (const [agi, one, both] of g.elderly) {
    for (const count of [1, 2]) {
      const s = personal(count === 1 ? [0] : [0, 0]);
      Object.assign(s.filingUnit.adults[0], { annualQualifyingPension: agi, inPension: { military: agi } });
      if (one) gap(s, /inElderlyClaim/);
      for (const a of s.filingUnit.adults) a.inElderlyClaim = claimant;
      assert.equal(result(s).credit("in-elderly"), count === 1 ? one : both);
      s.filingUnit.adults[0].age = 64;
      Object.assign(s.filingUnit.adults[0], { januaryFirstBirthday: true, legallyBlind: true });
      assert.equal(result(s).credit("in-elderly"), count === 1 ? 0 : one);
    }
  }
  const s = personal([0, 0]);
  const [a, b] = s.filingUnit.adults;
  a.inElderlyClaim = claimant;
  gap(s, /adult-1.inElderlyClaim/);
  b.inElderlyClaim = { residentMonths: 6 };
  assert.equal(result(s).credit("in-elderly"), 140);
  b.inElderlyClaim = { residentMonths: 5 };
  assert.equal(result(s).credit("in-elderly"), 100);
  a.inElderlyClaim = { residentMonths: 6, prisonDays: 180 };
  assert.equal(result(s).credit("in-elderly"), 0);
  b.age = 60;
  delete b.inElderlyClaim;
  gap(s, /adult-1.inElderlyClaim/);
  b.inElderlyClaim = claimant;
  assert.equal(result(s).credit("in-elderly"), 100);
});

test("IN county and Lake elections", () => {
  for (const [modified, expected] of g.lake) {
    const s = personal([modified + 2500], 65, 400);
    Object.assign(s.filingUnit.adults[0], { annualQualifyingPension: 5000, inPension: { military: 5000 } });
    Object.assign(s.homeOverrides ?? {}, { inLakeResidentialCreditClaimed: true, inCountyFips: "089" });
    const r = result(s);
    assert.equal(r.credit("in-lake-county"), expected);
    assert.equal(r.tax("county-income"), Math.round(((modified - (expected ? 0 : 400)) * 15) / 1000));
  }
  const s = personal([50000]);
  s.homeOverrides = { home: code, year: 2026, countyEffectivePercentOfGross: 1 };
  Object.assign(s.filingUnit.adults[0], { annualQualifyingPension: 10000 });
  gap(s, /inPension/);
  s.filingUnit.adults[0].inPension = {};
  assert.equal(result(s).tax("county-income"), 500);
});

test("IN saved pensions", () => {
  const s = personal([50000]);
  const a = s.filingUnit.adults[0];
  a.annualQualifyingPension = 200;
  a.disabilityPayrollExempt = true;
  assert.equal(base(s).taxableIncome, g.saved[0]);
  delete a.disabilityPayrollExempt;
  a.annualQualifyingPension = 1000;
  gap(s, /inPension/);
  s.seniorResidence = "launch-2026";
  assert.equal(base(s).taxableIncome, g.saved[2]);
  a.inPension = "unclassified";
  gap(s, /inPension/);
  a.inPension = { railroad: 1000 };
  assert.equal(base(s).taxableIncome, g.saved[1]);
  const joint = personal([25000, 25000]);
  for (const adult of joint.filingUnit.adults) adult.annualQualifyingPension = 250;
  gap(joint, /inPension/);
  const combined = personal([50000], 65, 12);
  assert.ok(combined.homeOverrides);
  combined.homeOverrides.propertyReliefAlreadyIncluded = false;
  combined.filingUnit.adults[0].annualQualifyingPension = 200;
  gap(combined, /annualPropertyBill/);
});

test("IN owner overrides", () => {
  const s = personal([50000], 68);
  s.tenure = "owner";
  delete s.household.monthlyQualifyingRent;
  gap(s, /annualPropertyBill/);
  s.seniorResidence = "launch-2026";
  assert.equal(result(s).tax("property"), g.bill);
  const dest = calculateHousehold({ ...s, home: "US-IA", homeOverrides: undefined }, year).results.find(
    r => r.jurisdiction === code,
  );
  assert.equal(dest?.inputs.annualOwnerTax.status === "available" && dest.inputs.annualOwnerTax.value, g.bill);
  s.household.homeValue = 250000;
  gap(s, /annualPropertyBill/);
  delete s.household.homeValue;
  s.filingUnit.adults[0].age = 65;
  gap(s, /annualPropertyBill/);
  s.filingUnit.adults[0].age = 70;
  s.filingUnit.adults[0].legallyBlind = true;
  gap(s, /annualPropertyBill/);
  assert.ok(s.homeOverrides);
  s.homeOverrides.annualPropertyBill = 2100;
  assert.equal(result(s).tax("property"), 2100);
  s.homeOverrides.propertyReliefAlreadyIncluded = false;
  gap(s, /annualPropertyBill/);
  for (const bill of g.gross) {
    s.homeOverrides.annualPropertyBill = bill;
    assert.equal(result(s).tax("property"), bill);
  }
});

test("IN filed pensions", () => {
  for (const preliminary of [true, false]) {
    const f = inputFor({ jurisdiction: code, wages: [50000], preliminary, renter: true, rent: 0 });
    f.data = data.jurisdictions[0];
    const a = f.filingUnit.adults[0];
    a.age = 65;
    const lines = f.federal.pass === "final" ? f.federal.lines : f.federal.linesBeforeIncomeTaxSalt;
    for (const amount of [200, 1000]) {
      a.annualQualifyingPension = amount;
      lines.adjustedGrossIncome = 50000 + amount;
      for (const answer of [calculateStateBase(f), stateBaseCandidates(f)])
        assert.equal(answer.status, amount === 200 ? "complete" : "incomplete");
    }
    a.inPension = { military: 1000 };
    assert.equal(covered(calculateStateBase(f))[0].taxableIncome, g.saved[1]);
    assert.equal([...covered(stateBaseCandidates(f))][0].bases[0].taxableIncome, g.saved[1]);
    f.data = structuredClone(f.data);
    assert.ok(f.data.incomeTax.base.status === "available");
    f.data.incomeTax.base.programs[0].program = "in-resident-income-v3";
    assert.equal(calculateStateBase(f).status, "incomplete");
  }
});

test("IN editor and reload", () => {
  const s = personal([0, 0]);
  const field = (id: string) => {
    const f = fieldsFor("Retirement", s, viewSchema.parse({})).find(x => x.id === id);
    assert.ok(f?.set, id);
    return f.set;
  };
  for (const n of [1, 2]) {
    field(`inElderly-residentMonths-${n}`)("6");
    field(`inElderly-prisonDays-${n}`)("179");
  }
  assert.equal(result(parseScenario(s)).credit("in-elderly"), 140);
  field("inElderly-residentMonths-2")("");
  gap(s, /inElderlyClaim/);
  field("annualQualifyingPension-2")("20000");
  field("inPension-2")("parts");
  gap(s, /inPension/);
  field("inPension-military-2")("10000");
  const old = field("inPension-civil-2");
  old("5000");
  assert.equal(base(parseScenario(s)).subtractions, 15000);
  field("annualQualifyingPension-2")("22000");
  old("9000");
  gap(s, /inPension/);
  field("inPension-2")("ordinary");
  assert.equal(base(s).subtractions, 0);
  field("annualQualifyingPension-2")("");
  assert.equal(parseScenario(s).filingUnit.adults[1].inPension, undefined);
});

test("IN Lake editor retires a cleared claim", () => {
  const s = personal([20800], 65, 400);
  const set = (id: string, value: string) => {
    const f = fieldsFor("Home", s, viewSchema.parse({})).find(x => x.id === id);
    assert.ok(f?.set, id);
    f.set(value);
  };
  set("inLakeResidentialCreditClaimed", "true");
  assert.equal(result(parseScenario(s)).credit("in-lake-county"), 150);
  set("annualPropertyBill", "");
  assert.equal(s.homeOverrides?.inLakeResidentialCreditClaimed, undefined);
});

test("IN filed gross payment and missing classifications share one limit", () => {
  for (const preliminary of [true, false]) {
    const f = inputFor({ jurisdiction: code, wages: [50000], ownerTax: 10, preliminary });
    f.data = data.jurisdictions[0];
    Object.assign(f.filingUnit.adults[0], { age: 68, annualQualifyingPension: 300 });
    const lines = f.federal.pass === "final" ? f.federal.lines : f.federal.linesBeforeIncomeTaxSalt;
    lines.adjustedGrossIncome = 50300;
    for (const run of [calculateStateBase, stateBaseCandidates]) {
      assert.equal(run(f).status, "incomplete");
      f.jurisdictionInputs.propertyReliefAlreadyIncluded = true;
      assert.equal(run(f).status, "complete");
      f.jurisdictionInputs.propertyReliefAlreadyIncluded = false;
    }
  }
});

test("IN mixed-age owner and rounded pension cutoff", () => {
  const s = personal([20000, 19000], 64, 1000);
  Object.assign(s.filingUnit.adults[1], {
    januaryFirstBirthday: true,
    annualQualifyingPension: 999.5,
    inPension: { military: 999.5 },
  });
  for (let i = 0; i < 2; i++) {
    assert.equal(base(s).exemptions, 3000);
    assert.equal(base(s).taxableIncome, 35000);
    assert.equal(result(s).tax("county-income"), 385);
    s.filingUnit.adults.reverse();
  }
});
