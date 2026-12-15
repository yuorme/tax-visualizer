import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { child, complete, household, year } from "../p414-midwest/production.ts";
import golden from "./returns.json" with { type: "json" };
import review from "./review.json" with { type: "json" };

const profiles = loadProfiles(2026).profiles;
const data = (s: UsScenario) => ({ ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) });
const result = (s: UsScenario) => complete(s, data(s));
const base = (s: UsScenario) => result(s).income.stateReturn.bases[0];
function gap(s: UsScenario, expected: RegExp) {
  const bar = calculateHousehold(s, data(s)).results[0];
  assert.equal(bar.tax.eligibleForRanking, false);
  assert.match(JSON.stringify(bar.incomeTax), expected);
}
const ga = golden["US-GA"],
  nc = golden["US-NC"],
  sc = golden["US-SC"];
for (const code of ["US-GA", "US-NC", "US-SC"] as const) {
  const g = golden[code];
  const key = code === "US-GA" ? "gaPension" : code === "US-NC" ? "ncPension" : "scPension";
  for (const [name, values] of Object.entries(g.launch)) {
    const profile = profiles.find(p => p.id === name);
    assert.ok(profile);
    for (const tenure of ["owner", "renter"] as const)
      test(`${code} ${name} ${tenure} signed return`, () => {
        const r = result(profileScenario(profile, tenure, code));
        assert.equal(r.income.stateTaxes[0].netIncomeTax, values[tenure][0]);
        const corrected = review[code];
        const relief = tenure === "owner" ? corrected.relief : 0;
        const total = r.bar.tax.netYearlyTax;
        assert.ok(total);
        // Keep the original pre-grant worksheet intact and reconcile it to the new net bill.
        assert.equal((total + relief).toFixed(2), values[tenure][1].toFixed(2));
        if (tenure === "owner" && "owner" in corrected)
          assert.equal(total.toFixed(2), corrected.owner[name as keyof typeof corrected.owner].toFixed(2));
        assert.equal(r.tax("property"), tenure === "renter" ? 0 : corrected.bill);
      });
  }
  test(`${code} age and blind boxes`, () => {
    const s = household(code, { wages: [50000], adultAge: 64 });
    const a = s.filingUnit.adults[0];
    const ordinary = code === "US-GA" ? 30000 : code === "US-NC" ? 37250 : 37720;
    assert.equal(base(s).taxableIncome, ordinary);
    a.legallyBlind = true;
    assert.equal(result(s).bar.tax.netYearlyTax, g.blind);
    a.januaryFirstBirthday = true;
    assert.equal(base(s).taxableIncome, ordinary);
    a.age = 65;
    a.januaryFirstBirthday = false;
    for (const blind of [true, false]) {
      a.legallyBlind = blind;
      assert.equal(base(s).taxableIncome, code === "US-SC" ? 22720 : ordinary);
    }
  });
  test(`${code} joint itemizer in both orders`, () => {
    const s = household(code, {
      wages: [90000, 0],
      status: "married-filing-jointly",
      tenure: "owner",
      entries: { annualMortgageInterest: 40000 },
      overrides: { annualPropertyBill: 2000, propertyReliefAlreadyIncluded: true },
    });
    const spouse = s.filingUnit.adults[1];
    Object.assign(spouse, { age: 64, januaryFirstBirthday: true, legallyBlind: true });
    if (code === "US-GA") {
      gap(s, /gaRetirementDisability/);
      s.filingUnit.adults[0].gaRetirementDisability = false;
    }
    for (let i = 0; i < 2; i++) {
      const r = result(s);
      assert.match(r.income.elections.federal, /^itemized/);
      assert.equal(r.income.elections.state, code === "US-GA" ? "itemized" : "standard");
      assert.deepEqual(
        [r.income.federal.netIncomeTax, r.income.stateTaxes[0].netIncomeTax, r.bar.tax.netYearlyTax],
        g.itemized,
      );
      spouse.age = 65;
      assert.equal(base(s).subtractions, code === "US-SC" ? 15000 : 0);
      spouse.age = 64;
      s.filingUnit.adults.reverse();
    }
  });
  test(`${code} claimable filer`, () => {
    for (const index of [0, 1]) {
      const s = household(code, { wages: [50000, 0], status: "married-filing-jointly", adultAge: 65 });
      s.filingUnit.adults[index].claimableAsDependent = true;
      gap(s, /claimableAsDependent|dependent/i);
    }
  });
  test(`${code} saved claims and owner overrides`, () => {
    const s = household(code, { wages: [60000], adultAge: 70, tenure: "owner" });
    gap(s, /annualPropertyBill/);
    s.seniorResidence = "launch-2026";
    s.household.homeValue = 100000;
    gap(s, /annualPropertyBill/);
    const bill: NonNullable<UsScenario["homeOverrides"]> = {
      home: code,
      year: 2026,
      annualPropertyBill: 750,
      propertyReliefAlreadyIncluded: false,
    };
    s.homeOverrides = bill;
    gap(s, /annualPropertyBill/);
    delete s.homeOverrides.propertyReliefAlreadyIncluded;
    assert.equal(result(s).tax("property"), 750);
    bill.propertyReliefAlreadyIncluded = true;
    assert.equal(result(s).tax("property"), 750);
    bill.propertyReliefAlreadyIncluded = false;
    bill.annualPropertyBill = 0;
    assert.equal(result(s).tax("property"), 0);
    bill.annualPropertyBill = 15;
    assert.equal(result(s).tax("property"), 15);
    bill.annualPropertyBill = 16;
    gap(s, /annualPropertyBill/);
    delete s.seniorResidence;
    delete s.homeOverrides;
    const a = s.filingUnit.adults[0];
    a.age = code === "US-GA" ? 62 : 65;
    assert.ok(result(s).tax("property"));
    a.januaryFirstBirthday = true;
    if (code === "US-SC") assert.ok(result(s).tax("property"));
    else gap(s, /annualPropertyBill/);
    a.age = 55;
    a.legallyBlind = true;
    gap(s, /annualPropertyBill/);
    s.tenure = "renter";
    if (code === "US-GA") {
      gap(s, /gaRetirementDisability/);
      a.gaRetirementDisability = false;
    }
    assert.equal(result(s).tax("property"), 0);
  });
  test(`${code} pension bounds`, () => {
    const s = household(code, { wages: [80000], adultAge: 70 });
    const a = s.filingUnit.adults[0];
    a.annualQualifyingPension = 100;
    assert.equal(base(s).adjustedGrossIncome, code === "US-GA" ? 75000 : code === "US-NC" ? 80100 : 65100);
    a.annualQualifyingPension = 80000;
    gap(parseScenario(s), /annualQualifyingPension/);
    const fields = fieldsFor("Retirement", s, viewSchema.parse({}));
    const field = fields.find(f => f.id === `${key}-1`);
    assert.ok(field?.set);
    field.set("ordinary");
    const ordinary = base(parseScenario(s)).subtractions;
    assert.equal(ordinary, code === "US-GA" ? 65000 : code === "US-NC" ? 0 : 15000);
    s.seniorResidence = "launch-2026";
    field.set("railroad");
    assert.equal(base(parseScenario(s)).subtractions, code === "US-GA" ? 85000 : code === "US-NC" ? 80000 : 95000);
    fields.find(f => f.id === "annualQualifyingPension-1")?.set?.("");
    assert.equal(a.annualQualifyingPension, undefined);
    assert.equal(a[key], undefined);
    delete s.seniorResidence;
    a.annualQualifyingPension = code === "US-GA" ? 60200 : 200;
    result(s);
    s.tenure = "owner";
    s.homeOverrides = { home: code, year: 2026, annualPropertyBill: 15, propertyReliefAlreadyIncluded: false };
    gap(s, /annualPropertyBill/);
  });
  test(`${code} benefits and spouse allocation`, () => {
    const s = household(code, { status: "married-filing-jointly", wages: [1200, 90000], adultAge: 65 });
    const [a, b] = s.filingUnit.adults;
    Object.assign(a, {
      annualQualifyingPension: 70000,
      [key]: "ordinary",
      legallyBlind: true,
      socialSecurityBenefits: { gross: 40000, taxable: 5000, nontaxable: 35000 },
    });
    Object.assign(b, {
      annualQualifyingPension: 10000,
      [key]: "railroad",
      legallyBlind: true,
      railroadEquivalentBenefits: { gross: 10000, taxable: 1500, nontaxable: 8500 },
    });
    for (let i = 0; i < 2; i++) {
      assert.equal(base(s).subtractions, 6500 + 10000 + (code === "US-GA" ? 70000 : code === "US-NC" ? 0 : 30000));
      s.filingUnit.adults.reverse();
    }
    b.railroadEquivalentBenefits = { gross: 10000, taxable: 0, nontaxable: 10000 };
    assert.equal(base(s).returnLines.taxableBenefitsExcluded, 5000);
    a.socialSecurityBenefits = undefined;
    assert.equal(base(s).returnLines.taxableBenefitsExcluded, 0);
  });
}

test("GA exclusion tiers and military", () => {
  const s = household("US-GA", { wages: [17500], adultAge: 61 });
  const a = s.filingUnit.adults[0];
  a.annualQualifyingPension = 62000;
  a.gaPension = "ordinary";
  a.januaryFirstBirthday = true;
  gap(s, /gaRetirementDisability/);
  a.gaRetirementDisability = false;
  for (const [i, age] of [61, 62, 64, 65].entries()) {
    a.age = age;
    assert.equal(base(s).subtractions, ga.tiers[i]);
  }
  a.grossAnnualWages = 1000;
  assert.equal(base(s).subtractions, 63000);
  a.age = 61;
  a.gaPension = "military";
  for (const [i, wage] of [17500, 17501].entries()) {
    a.grossAnnualWages = wage;
    assert.equal(base(s).subtractions, ga.military[i]);
  }
  a.age = 62;
  assert.equal(base(s).subtractions, 35000);
  a.gaPension = "veteran-survivor";
  assert.equal(base(s).subtractions, 67000);
  const both = household("US-GA", { wages: [8000, 8000], adultAge: 65, status: "married-filing-jointly" });
  for (const adult of both.filingUnit.adults)
    Object.assign(adult, { gaPension: "ordinary", annualQualifyingPension: 70000 });
  assert.equal(base(both).subtractions, 130000);
});
test("GA low income", () => {
  for (const [i, wage] of [5999, 6000, 8000, 10000, 15000, 20000].entries()) {
    const s = household("US-GA", { wages: [wage], adultAge: 65 });
    assert.equal(result(s).line("credit:ga-low-income-credit:entitlement"), ga.low[i]);
    assert.equal(result(s).credit("ga-low-income-credit"), 0);
  }
  const s = household("US-GA", { wages: [5000, 0], adultAge: 65, status: "married-filing-jointly" });
  assert.equal(result(s).line("credit:ga-low-income-credit:entitlement"), 104);
  Object.assign(s.filingUnit.adults[1], { age: 64, januaryFirstBirthday: true });
  assert.equal(result(s).line("credit:ga-low-income-credit:entitlement"), 78);
});
test("NC pension and deduction elections", () => {
  const s = household("US-NC", { wages: [0], adultAge: 65, dependents: [child(10)] });
  const a = s.filingUnit.adults[0];
  a.annualQualifyingPension = 20000;
  for (const [i, type] of (["bailey", "ordinary", "military", "railroad"] as const).entries()) {
    a.ncPension = type;
    assert.equal(base(s).subtractions, nc.pensions[i]);
  }
  for (const [i, wage] of [0, 1].entries()) {
    a.grossAnnualWages = wage;
    assert.equal(base(s).returnLines.childDeduction, nc.child[i]);
  }
  a.grossAnnualWages = 40000;
  s.tenure = "owner";
  s.homeOverrides = { home: s.home, year: 2026, annualPropertyBill: 0 };
  s.household.annualMortgageInterest = 15000;
  assert.equal(result(s).income.elections.federal, "standard");
  assert.equal(base(s).deduction, 15000);
  s.household.annualMortgageInterest = 30000;
  assert.equal(base(s).deduction, 20000);
  const half = household("US-NC", { wages: [17750], adultAge: 65 });
  assert.equal(result(half).income.stateTaxes[0].netIncomeTax, 200);
});
test("SC retirement coordination", () => {
  const s = household("US-SC", { wages: [80000], adultAge: 64 });
  const a = s.filingUnit.adults[0];
  a.januaryFirstBirthday = true;
  for (const [i, [age, type, pension]] of (
    [
      [64, "ordinary", 20000],
      [65, "ordinary", 20000],
      [65, "military", 13000],
      [65, "military", 36000],
      [65, "exempt", 20000],
    ] as const
  ).entries()) {
    Object.assign(a, { age, scPension: type, annualQualifyingPension: pension });
    const lines = base(s).returnLines;
    assert.deepEqual([lines["generalRetirement:adult-0"], lines["ageDeduction:adult-0"]], sc.retirement[i]);
    assert.equal(lines["militaryRetirement:adult-0"], type === "military" ? pension : 0);
  }
  assert.equal(base(s).subtractions, 35000);
  a.scPension = "survivor";
  assert.equal(base(s).subtractions, 18000);
  a.scPension = "survivor-senior";
  assert.equal(base(s).subtractions, 25000);
  a.scPension = "ordinary";
  a.annualQualifyingPension = 24000;
  a.scMilitaryPortion = 16000;
  assert.equal(base(parseScenario(s)).subtractions, sc.mixed[0]);
  a.scMilitaryPortion = 4000;
  assert.equal(base(s).returnLines["generalRetirement:adult-0"], sc.mixed[1]);
  a.scMilitaryPortion = 24001;
  assert.throws(() => parseScenario(s), /military portion/);
  delete a.scMilitaryPortion;
  a.annualQualifyingPension = 900;
  assert.equal(base(s).returnLines["ageDeduction:adult-0"], 14100);
  const joint = household("US-SC", { wages: [60000, 0], adultAge: 65, status: "married-filing-jointly" });
  Object.assign(joint.filingUnit.adults[1], { annualQualifyingPension: 36000, scPension: "military" });
  assert.equal(base(joint).subtractions, 51000);
  joint.filingUnit.adults.reverse();
  assert.equal(base(joint).subtractions, 51000);
});
test("SC federal AGI phaseout", () => {
  const s = household("US-SC", { wages: [35000], adultAge: 65 });
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 10000, taxable: 5000, nontaxable: 5000 };
  for (const [i, agi] of [40000, 40036, 40037, 94999, 95000].entries()) {
    s.filingUnit.adults[0].grossAnnualWages = agi - 5000;
    assert.equal(base(s).deduction, sc.phaseout[i]);
  }
});
