import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase, stateBaseCandidates } from "../../../src/us/engine/state/base/index.ts";
import { propertyAwards } from "../../../src/us/engine/state/credits/regions/sa/west-virginia-property.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { inputFor, complete as value } from "../p6a-sa/helpers.ts";
import { complete, household, year } from "../p414-midwest/production.ts";
import golden from "./returns.json" with { type: "json" };

const profiles = loadProfiles(2026).profiles;
const data = (s: UsScenario) => ({ ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) });
const result = (s: UsScenario) => complete(s, data(s));
const base = (s: UsScenario) => result(s).income.stateReturn.bases[0];
const opts = { federalData: year.federal };
function gap(s: UsScenario, expected: RegExp) {
  const bar = calculateHousehold(s, data(s)).results[0];
  assert.equal(bar.tax.eligibleForRanking, false);
  assert.match(JSON.stringify(bar.incomeTax), expected);
}
function wages(home: "US-VA" | "US-WV", amounts: number[], age = 65) {
  const s = household(home, {
    wages: amounts,
    status: amounts.length === 2 ? "married-filing-jointly" : "single",
    adultAge: age,
    entries: { monthlyQualifyingRent: 0, qualifyingRentMonths: 12 },
  });
  if (home === "US-VA") for (const a of s.filingUnit.adults) a.vaDisabilityIncome = 0;
  if (home === "US-WV") s.filingUnit.wvHeptcOtherIncome = 0;
  if (home === "US-WV")
    for (const a of s.filingUnit.adults) Object.assign(a, { wvDisabled: false, wvSurvivor: "none" });
  return s;
}
const va = golden["US-VA"],
  wv = golden["US-WV"];
for (const code of ["US-VA", "US-WV"] as const) {
  const g = golden[code];
  const key = code === "US-VA" ? "vaPension" : "wvPension";
  for (const [name, values] of Object.entries(g.launch)) {
    const profile = profiles.find(p => p.id === name);
    assert.ok(profile);
    for (const tenure of ["owner", "renter"] as const)
      test(`${code} ${name} ${tenure} signed return`, () => {
        const r = result(profileScenario(profile, tenure, code));
        assert.equal(
          r.income.stateTaxes.reduce((sum, t) => sum + t.netIncomeTax, 0),
          values[tenure][0],
        );
        assert.equal(r.bar.tax.netYearlyTax?.toFixed(2), values[tenure][1].toFixed(2));
        assert.equal(r.tax("property"), tenure === "owner" ? g.bill : 0);
        if (values[tenure][1] < 0) assert.equal(profile.netRefundPossible, true);
      });
  }
  test(`${code} age and blind boxes`, () => {
    const s = wages(code, [50000], 64);
    const a = s.filingUnit.adults[0];
    const amounts = [];
    for (const [age, blind, jan] of [
      [64, false, false],
      [64, true, false],
      [64, true, true],
      [65, false, false],
      [65, true, false],
    ] as const) {
      Object.assign(a, { age, legallyBlind: blind, januaryFirstBirthday: jan });
      amounts.push(base(s).taxableIncome);
    }
    assert.deepEqual(amounts, g.taxable);
  });
  test(`${code} joint itemizer in both orders`, () => {
    const s = household(code, {
      wages: [90000, 0],
      status: "married-filing-jointly",
      tenure: "owner",
      entries: { annualMortgageInterest: 40000 },
      overrides: { annualPropertyBill: 2000, propertyReliefAlreadyIncluded: true },
    });
    Object.assign(s.filingUnit.adults[1], { age: 65, legallyBlind: true });
    if (code === "US-WV") s.filingUnit.adults[0].wvDisabled = false;
    else s.filingUnit.adults[0].vaDisabilityIncome = 0;
    for (let i = 0; i < 2; i++) {
      const r = result(s);
      assert.match(r.income.elections.federal, /^itemized/);
      assert.equal(r.income.elections.state, code === "US-VA" ? "itemized" : "no-deduction");
      assert.equal(base(s).taxableIncome, g.jointItemized);

      s.filingUnit.adults.reverse();
    }
    s.household.annualMortgageInterest = 0;
    assert.equal(result(s).income.elections.federal, "standard");
  });
  test(`${code} claim and pension bounds`, () => {
    for (const i of [0, 1]) {
      const s = wages(code, [80000, 0]);
      s.filingUnit.adults[i].claimableAsDependent = true;
      gap(s, /claimableAsDependent|dependent/i);
    }
    const s = wages(code, [80000]);
    const a = s.filingUnit.adults[0];
    a.annualQualifyingPension = 100;
    assert.equal(base(s).adjustedGrossIncome, 80100);
    a.annualQualifyingPension = 10000;
    gap(parseScenario(s), /annualQualifyingPension/);
    s.seniorResidence = "launch-2026";
    assert.equal(base(s).adjustedGrossIncome, 90000);
    a[key] = "ordinary";
    assert.equal(base(s).adjustedGrossIncome, 90000);
    a[key] = "unclassified";
    gap(s, /annualQualifyingPension/);
    const input = inputFor({ jurisdiction: code, wages: [80000] });
    input.data = data(s).jurisdictions[0];
    Object.assign(input.filingUnit.adults[0], a, { id: "adult-0" });
    assert.equal(calculateStateBase(input, opts).status, "incomplete");
    assert.equal(stateBaseCandidates(input, opts).status, "incomplete");
    input.filingUnit.adults[0].annualQualifyingPension = 100;
    assert.equal(calculateStateBase(input, opts).status, "complete");
  });
  test(`${code} owner overrides`, () => {
    const s = wages(code, [80000], 70);
    s.tenure = "owner";
    gap(parseScenario(s), /annualPropertyBill/);
    s.seniorResidence = "launch-2026";
    assert.equal(result(s).tax("property"), g.bill);
    s.household.homeValue = 100000;
    gap(s, /annualPropertyBill/);
    delete s.household.homeValue;
    s.filingUnit.adults[0].legallyBlind = true;
    gap(s, /annualPropertyBill/);
    const o: NonNullable<UsScenario["homeOverrides"]> = {
      home: code,
      year: 2026,
      annualPropertyBill: 500,
      propertyReliefAlreadyIncluded: false,
    };
    s.homeOverrides = o;
    gap(s, /annualPropertyBill/);
    o.propertyReliefAlreadyIncluded = true;
    assert.equal(result(s).tax("property"), 500);
    delete o.propertyReliefAlreadyIncluded;
    assert.equal(result(s).tax("property"), 500);
    o.propertyReliefAlreadyIncluded = false;
    for (const bill of [0, 15, 16]) {
      o.annualPropertyBill = bill;
      if (bill > 15) gap(s, /annualPropertyBill/);
      else assert.equal(result(s).tax("property"), bill);
    }
    delete s.seniorResidence;
    o.annualPropertyBill = 15;
    s.filingUnit.adults[0].annualQualifyingPension = 100;
    gap(s, /annualPropertyBill/);
    delete s.filingUnit.adults[0].annualQualifyingPension;
    delete s.homeOverrides;
    s.tenure = "renter";
    assert.equal(result(s).tax("property"), 0);
  });
  test(`${code} retirement editor`, () => {
    const s = wages(code, [80000]);
    const a = s.filingUnit.adults[0];
    s.seniorResidence = "launch-2026";
    a.annualQualifyingPension = 40000;
    const fields = () => fieldsFor("Retirement", s, viewSchema.parse({ destination: code }));
    const set = (id: string, v: string) => {
      const f = fields().find(f => f.id === id);
      assert.ok(f?.set, id);
      f.set(v);
    };
    if (code === "US-WV") {
      set("wvDisabled-1", "true");
      set("wvSurvivor-1", "second");
      assert.equal(parseScenario(s).filingUnit.adults[0].wvSurvivor, "second");
    }
    set(`${key}-1`, "military");
    assert.equal(parseScenario(s).filingUnit.adults[0][key], "military");
    s.home = "US-TX";
    delete s.homeOverrides;
    set(`${key}-1`, "ordinary");
    assert.equal(a[key], "ordinary");
    set("annualQualifyingPension-1", "20000");
    assert.equal(a[key], "unclassified");
    set("annualQualifyingPension-1", "");
    assert.equal(a[key], undefined);
    a[key] = "ordinary";
    assert.equal(parseScenario(s).filingUnit.adults[0][key], undefined);
  });
}

test("VA age worksheet", () => {
  const deductions = (inputs: number[]) => base(wages("US-VA", inputs)).subtractions;
  assert.deepEqual(
    [50000, 50001, 61999, 62000].map(n => deductions([n])),
    va.single,
  );
  assert.deepEqual(
    [75000, 75001, 98999, 99000].map(n => deductions([40000, n - 40000])),
    va.joint,
  );
  // A .50 schedule tax rounds up. One senior, $80,000 taxable after a fully phased-out subtraction.
  const half = wages("US-VA", [90480]);
  assert.equal(base(half).taxableIncome, 80000);
  assert.equal(result(half).income.stateTaxes[0].netIncomeTax, 4343);
  const s = wages("US-VA", [40000, 35001]);
  const [a, b] = s.filingUnit.adults;
  const shares = () => s.filingUnit.adults.map(t => base(s).returnLines[`ageDeduction:${t.id}`]);
  assert.deepEqual(shares(), [12000, 11999]);
  a.age = 87;
  a.januaryFirstBirthday = true;
  const first = shares();
  b.grossAnnualWages = 60000;
  assert.deepEqual([...first, ...shares()], va.mixed);
  a.januaryFirstBirthday = false;
  assert.deepEqual(shares(), [0, 0]);
  b.age = 64;
  b.grossAnnualWages = 35001;
  assert.deepEqual(shares(), [11999, 0]);
  a.age = 88;
  assert.deepEqual(shares(), [12000, 0]);
});

test("VA retirement columns", () => {
  const s = wages("US-VA", [10000]);
  const a = s.filingUnit.adults[0];
  assert.deepEqual(
    (
      [
        ["military", 10000],
        ["military", 40000],
        ["military", 45000],
        ["ordinary", 45000],
        ["railroad", 45000],
      ] as const
    ).map(([type, amount]) => {
      a.vaPension = type;
      a.annualQualifyingPension = amount;
      return base(s).returnLines["pensionExclusion:adult-0"];
    }),
    va.military,
  );
  a.vaPension = "military";
  for (const taxable of [0, 5000, 8500]) {
    a.socialSecurityBenefits = { gross: 10000, taxable, nontaxable: 10000 - taxable };
    assert.equal(base(s).subtractions, 40000 + 7000 + taxable);
  }
  const joint = wages("US-VA", [4000, 4500]);
  for (const person of joint.filingUnit.adults)
    Object.assign(person, {
      annualQualifyingPension: 20000,
      vaPension: "ordinary",
      railroadEquivalentBenefits: { gross: 5000, taxable: 2500, nontaxable: 2500 },
    });
  for (let i = 0; i < 2; i++) {
    const r = result(joint);
    assert.equal(r.income.stateReturn.bases[0].adjustedGrossIncome, 24500);
    assert.ok(r.credit("va-spouse-tax-adjustment") > 0);
    joint.filingUnit.adults.reverse();
  }
  const input = inputFor({ jurisdiction: "US-VA", wages: [4000, 4500] });
  input.data = data(joint).jurisdictions[0];
  input.filingUnit = joint.filingUnit;
  if (input.federal.pass === "final") input.federal.lines.adjustedGrossIncome = 53500;
  const splits = value(calculateStateBase(input, { ...opts, filing: "independent-returns" }));
  assert.deepEqual(
    splits.map(b => b.taxableIncome),
    va.separate,
  );
  assert.deepEqual(
    splits.map(b => b.returnLines.belowFilingThreshold),
    [0, 0],
  );
  for (const person of joint.filingUnit.adults)
    Object.assign(person, { annualQualifyingPension: 45000, vaPension: "military" });
  assert.equal(base(joint).subtractions, 85500);
});

test("VA credit election", () => {
  const taxes = [11949, 15000].map(n => {
    const s = wages("US-VA", [n], 45);
    s.filingUnit.adults[0].legallyBlind = true;
    const r = result(s);
    assert.equal(base(s).exemptions, 930);
    return r.income.stateTaxes[0].netIncomeTax;
  });
  assert.deepEqual(taxes, va.credit);
});

test("WV modification columns", () => {
  const s = wages("US-WV", [60000]);
  const a = s.filingUnit.adults[0];
  a.annualQualifyingPension = 15000;
  assert.deepEqual(
    (["ordinary", "public", "military", "public-safety", "railroad"] as const).map(type => {
      a.wvPension = type;
      const b = base(s);
      if (type === "public") assert.equal(b.returnLines["pensionExclusion:adult-0"], 2000);
      return b.subtractions;
    }),
    wv.columns,
  );
  delete a.annualQualifyingPension;
  for (const wage of [30000, 150000]) {
    a.grossAnnualWages = wage;
    assert.deepEqual(
      [0, 5000, 8500].map(taxable => {
        a.socialSecurityBenefits = { gross: 10000, taxable, nontaxable: 10000 - taxable };
        return base(s).subtractions;
      }),
      wv.benefits,
    );
  }
  const joint = wages("US-WV", [1000, 105000]);
  joint.filingUnit.adults[1].railroadEquivalentBenefits = { gross: 10000, taxable: 8500, nontaxable: 1500 };
  for (let i = 0; i < 2; i++) {
    assert.equal(base(joint).subtractions, 17500);
    joint.filingUnit.adults.reverse();
  }
  assert.equal(base(wages("US-WV", [10000])).subtractions, 10000);
  assert.equal(base(wages("US-WV", [10001])).subtractions, 8000);
});

test("WV disability and survivor", () => {
  const s = wages("US-WV", [50000], 50);
  const a = s.filingUnit.adults[0];
  a.legallyBlind = true;
  assert.deepEqual(
    (["none", "first", "second", "first-qualified"] as const).map(status => {
      a.wvSurvivor = status;
      return base(s).taxableIncome;
    }),
    wv.survivor,
  );
  a.wvDisabled = true;
  assert.equal(base(s).taxableIncome, 38000);
  a.wvSurvivor = "none";
  assert.equal(base(s).taxableIncome, 40000);
  delete a.wvDisabled;
  assert.equal(base(parseScenario(s)).taxableIncome, 48000);
  a.age = 65;
  delete a.wvSurvivor;
  assert.equal(base(parseScenario(s)).taxableIncome, 40000);
  a.wvSurvivor = "first-qualified";
  assert.equal(base(s).taxableIncome, 38000);
  const joint = wages("US-WV", [40000, 40000], 50);
  joint.filingUnit.adults[1].wvDisabled = true;
  assert.equal(base(joint).subtractions, 8000);
  joint.filingUnit.adults.reverse();
  assert.equal(base(joint).subtractions, 8000);
});

test("WV property credits", () => {
  const s = wages("US-WV", [23940]);
  s.tenure = "owner";
  const o = s.homeOverrides;
  assert.ok(o);
  o.annualPropertyBill = 2000;
  gap(parseScenario(s), /wvSctcTax/);
  o.wvSctcTax = 200;
  const credits = () => {
    const r = result(s);
    return [r.credit("wv-senior-citizens-property-tax-credit"), r.credit("wv-homestead-excess-property-tax-credit")];
  };
  assert.deepEqual(
    [23940, 23941, 47880, 47881].map(n => {
      s.filingUnit.adults[0].grossAnnualWages = n;
      return credits();
    }),
    wv.property,
  );
  const a = s.filingUnit.adults[0];
  a.grossAnnualWages = 20000;
  a.socialSecurityBenefits = { gross: 10000, taxable: 0, nontaxable: 10000 };
  assert.deepEqual(credits(), [200, 600]);
  a.socialSecurityBenefits.taxable = 1000;
  delete a.socialSecurityBenefits.nontaxable;
  gap(s, /nontaxable/);
  delete a.socialSecurityBenefits;
  a.grossAnnualWages = 0;
  o.wvSctcTax = 0;
  assert.deepEqual(
    [9, 10, 1001].map(bill => {
      o.annualPropertyBill = bill;
      return credits()[1];
    }),
    wv.refund,
  );
  for (const bill of [9, 10]) {
    o.wvSctcTax = o.annualPropertyBill = bill;
    assert.deepEqual(credits(), [bill === 9 ? 0 : 10, 0]);
  }
  const input = inputFor({ jurisdiction: "US-WV", wages: [20000], ownerTax: 2000 });
  input.data = data(s).jurisdictions[0];
  input.jurisdictionInputs.wvSctcTax = 200;
  Object.assign(input.filingUnit.adults[0], { age: 70, wvDisabled: false, wvSurvivor: "none" });
  input.filingUnit.wvHeptcOtherIncome = 0;
  input.jurisdictionInputs.propertyReliefAlreadyIncluded = true;
  const [b] = value(calculateStateBase(input, opts));
  const schedule = value(calculateStateSchedule({ ...input, base: b }));
  if (input.federal.pass === "final") input.federal.lines.alternativeMinimumTax = 1;
  assert.deepEqual(
    propertyAwards({ input: { ...input, base: b, schedule }, applied: new Map(), entitlements: new Map() }),
    { senior: 0, excess: 0 },
  );
});
