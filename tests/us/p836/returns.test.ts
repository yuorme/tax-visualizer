import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { alabamaHomestead } from "../../../src/us/engine/household/senior-property.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { fieldsFor, type TopicField } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { inputFor, complete as unpack } from "../p6a-sc/helpers.ts";
import { child, complete, household, year } from "../p414-midwest/production.ts";
import golden from "./returns.json" with { type: "json" };

const profiles = loadProfiles(2026).profiles;
const data = (s: UsScenario) => ({ ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) });
const result = (s: UsScenario) => complete(s, data(s));
const base = (s: UsScenario) => result(s).income.stateReturn.bases[0];
const state = (s: UsScenario) => result(s).income.stateTaxes.reduce((sum, t) => sum + t.netIncomeTax, 0);
const single = (home: UsScenario["home"], wage: number, adultAge = 65) => household(home, { wages: [wage], adultAge });
function gap(s: UsScenario, pattern: RegExp) {
  const bar = calculateHousehold(s, data(s)).results[0];
  assert.equal(bar.tax.eligibleForRanking, false);
  assert.match(JSON.stringify(bar.incomeTax), pattern);
}
const status = "married-filing-jointly";
for (const code of ["US-AL", "US-AR", "US-MS"] as const) {
  const g = golden[code];
  for (const [name, values] of Object.entries(g.launch)) {
    const profile = profiles.find(p => p.id === name);
    assert.ok(profile);
    for (const tenure of ["owner", "renter"] as const)
      test(`${code} signed launch return ${name} ${tenure}`, () => {
        const s = profileScenario(profile, tenure, code);
        const r = result(s);
        assert.equal(r.tax("property"), tenure === "renter" ? 0 : code === "US-AL" ? 1160 : 1400);
        assert.equal(state(s), values[tenure][0]);
        assert.equal(r.bar.tax.netYearlyTax?.toFixed(2), values[tenure][1].toFixed(2));
        assert.equal(r.income.elections.federal, "standard");
      });
  }
  test(`${code} age and blindness`, () => {
    const s = single(code, 50000, 64);
    const a = s.filingUnit.adults[0];
    function boxes(count: number) {
      const b = base(s);
      if (code === "US-MS") assert.equal(b.exemptions, 6000 + 1500 * count);
      if (code === "US-AL") assert.equal(b.exemptions, 1500);
      if (code === "US-AR") assert.equal(result(s).credit("ar-personal-credit"), 29 * (1 + count));
    }
    boxes(0);
    a.legallyBlind = true;
    assert.equal(result(s).bar.tax.netYearlyTax?.toFixed(2), g.blind.toFixed(2));
    boxes(1);
    a.januaryFirstBirthday = true;
    boxes(code === "US-AR" ? 3 : 2);
    a.age = 65;
    a.januaryFirstBirthday = false;
    a.legallyBlind = false;
    boxes(code === "US-AR" ? 2 : 1);
  });
  test(`${code} joint itemizer`, () => {
    const s = household(code, {
      wages: [90000, 0],
      status,
      tenure: "owner",
      entries: { annualMortgageInterest: 40000 },
      overrides: { annualPropertyBill: 2000, propertyReliefAlreadyIncluded: true },
    });
    Object.assign(s.filingUnit.adults[1], { age: 64, januaryFirstBirthday: true, legallyBlind: true });
    for (let i = 0; i < 2; i++) {
      const r = result(s);
      assert.equal(r.income.elections.federal, "itemized-income-tax");
      assert.equal(r.income.elections.state, "itemized");
      assert.deepEqual(
        [r.income.federal.netIncomeTax, state(s), Number(r.bar.tax.netYearlyTax?.toFixed(2))],
        g.itemized,
      );
      s.filingUnit.adults.reverse();
    }
  });
  test(`${code} claimable filer`, () => {
    const s = single(code, 60000);
    s.filingUnit.adults[0].claimableAsDependent = true;
    gap(s, /claimableAsDependent|dependent/i);
  });
  test(`${code} saved bills`, () => {
    const s = household(code, { wages: [60000], adultAge: 70, tenure: "owner" });
    gap(s, /annualPropertyBill/);
    s.seniorResidence = "launch-2026";
    const a = s.filingUnit.adults[0];
    a.age = 65;
    gap(s, /annualPropertyBill/);
    a.age = 70;
    a.legallyBlind = true;
    gap(s, /annualPropertyBill/);
    a.legallyBlind = false;
    s.household.homeValue = 300000;
    gap(s, /annualPropertyBill/);
    const bill = s.homeOverrides;
    assert.ok(bill);
    bill.annualPropertyBill = 750;
    bill.propertyReliefAlreadyIncluded = false;
    gap(s, /annualPropertyBill/);
    bill.propertyReliefAlreadyIncluded = true;
    assert.equal(result(s).tax("property"), 750);
    delete bill.propertyReliefAlreadyIncluded;
    assert.equal(result(s).tax("property"), 750);
    bill.propertyReliefAlreadyIncluded = false;
    for (const amount of [0, 15]) {
      bill.annualPropertyBill = amount;
      assert.equal(result(s).tax("property"), amount);
    }
    delete s.homeOverrides;
    delete s.seniorResidence;
    s.tenure = "renter";
    assert.equal(result(s).tax("property"), 0);
  });
  test(`${code} benefit sources`, () => {
    const s = single(code, 80000);
    const a = s.filingUnit.adults[0];
    a.socialSecurityBenefits = { gross: 10000, taxable: 8500, nontaxable: 1500 };
    a.railroadEquivalentBenefits = { gross: 10000, taxable: 8500, nontaxable: 1500 };
    assert.equal(base(s).adjustedGrossIncome, 80000);
    a.annualQualifyingPension = 20000;
    gap(s, /annualQualifyingPension/);
    if (code === "US-MS") {
      a.msPension = "ordinary";
      assert.equal(base(s).adjustedGrossIncome, 80000);
    }
  });
  if (code !== "US-MS")
    test(`${code} pension classes`, () => {
      const s = household(code, { wages: [50000, 40000], adultAge: 70, status });
      for (const [i, a] of s.filingUnit.adults.entries()) {
        a.annualQualifyingPension = 100;
        assert.equal(
          result(s).income.stateReturn.bases.reduce((n, b) => n + b.adjustedGrossIncome, 0),
          code === "US-AR" ? 90100 : 90000,
        );
        a.annualQualifyingPension = 20000;
        gap(s, /annualQualifyingPension/);
        const fields = fieldsFor("Retirement", s, viewSchema.parse({}));
        const key: "alPension" | "arPension" = code === "US-AL" ? "alPension" : "arPension";
        const field: TopicField | undefined = fields.find(f => f.id === `${key}-${i + 1}`);
        assert.ok(field?.set);
        for (const kind of ["ordinary", "railroad", "military", ...(code === "US-AL" ? ["defined-benefit"] : [])]) {
          field.set(kind);
          const r = result(parseScenario(s));
          assert.equal(
            r.income.stateReturn.bases.reduce((n, b) => n + b.adjustedGrossIncome, 0),
            kind === "ordinary" ? 104000 : 90000,
          );
        }
        fields.find(f => f.id === `annualQualifyingPension-${i + 1}`)?.set?.("");
        assert.equal(a[key], undefined);
      }
    });
}

test("parcel assumptions", () => {
  const home = year.jurisdictions.find(j => j.jurisdiction === "US-AL")?.housingCredits;
  assert.ok(home?.status === "available");
  const tiers = [
    [12000, 60000],
    [12001, 11999],
    [12001, 12000],
  ];
  assert.deepEqual(
    tiers.map(([federalTaxable, stateAdjusted]) =>
      alabamaHomestead(home.programs[0], { federalTaxable, stateAdjusted }, 30000, 30000),
    ),
    golden["US-AL"].tiers,
  );
  const s = household("US-MS", { wages: [70000], adultAge: 66, tenure: "owner" });
  s.seniorResidence = "launch-2026";
  gap(s, /annualPropertyBill/);
  s.filingUnit.adults[0].januaryFirstBirthday = true;
  assert.equal(result(s).tax("property"), 1400);
  s.home = "US-AR";
  delete s.homeOverrides;
  assert.equal(result(s).tax("property"), 40000 * 0.05 - 600);
});

test("AL income bands", () => {
  const s = single("US-AL", 19999);
  const a = s.filingUnit.adults[0];
  Object.assign(a, { annualQualifyingPension: 12000, alPension: "ordinary" });
  assert.deepEqual(
    [19999, 20000, 29500].map(w => {
      a.grossAnnualWages = w;
      return base(s).deduction;
    }),
    golden["US-AL"].bands,
  );
  const pair = household("US-AL", { wages: [30000, 30000], status });
  Object.assign(pair.filingUnit.adults[0], { age: 64, annualQualifyingPension: 10000, alPension: "ordinary" });
  Object.assign(pair.filingUnit.adults[1], { age: 65, annualQualifyingPension: 5000, alPension: "ordinary" });
  const first = base(pair).subtractions;
  pair.filingUnit.adults[0].januaryFirstBirthday = true;
  assert.deepEqual([first, base(pair).subtractions], golden["US-AL"].pensions);
  pair.filingUnit.adults.reverse();
  assert.equal(base(pair).adjustedGrossIncome, 64000);
});

test("AR pension election", () => {
  const s = single("US-AR", 50000);
  const a = s.filingUnit.adults[0];
  Object.assign(a, { annualQualifyingPension: 100, arPension: "ordinary" });
  assert.equal(base(s).adjustedGrossIncome, golden["US-AR"].small);
  assert.equal(result(s).credit("ar-personal-credit"), 87);
  a.annualQualifyingPension = 6000;
  assert.equal(base(s).adjustedGrossIncome, 50000);
  assert.equal(result(s).credit("ar-personal-credit"), 58);
  for (const kind of ["military", "railroad"] as const) {
    a.arPension = kind;
    assert.equal(base(s).adjustedGrossIncome, 50000);
    assert.equal(result(s).credit("ar-personal-credit"), 87);
  }
  const pair = household("US-AR", { wages: [40000, 40000], status, adultAge: 65 });
  for (const [i, p] of pair.filingUnit.adults.entries())
    Object.assign(p, { arPension: "ordinary", annualQualifyingPension: i ? 10000 : 100, legallyBlind: true });
  for (let i = 0; i < 2; i++) {
    const bases = result(pair).income.stateReturn.bases;
    assert.deepEqual(
      bases
        .map(b => b.returnLines.arAdditionalBoxes)
        .sort()
        .reverse(),
      golden["US-AR"].boxes,
    );
    assert.deepEqual(bases.map(b => b.adjustedGrossIncome).sort(), [40100, 44000]);
    pair.filingUnit.adults.reverse();
  }
});
test("AR low income", () => {
  const s = single("US-AR", 16000);
  const a = s.filingUnit.adults[0];
  assert.deepEqual(
    [1500, 1501].map(gross => {
      a.socialSecurityBenefits = { gross, taxable: 0, nontaxable: gross };
      return result(s).line("arLine28");
    }),
    golden["US-AR"].table,
  );
  delete a.socialSecurityBenefits;
  Object.assign(a, { age: 60, legallyBlind: true, arPension: "ordinary", annualQualifyingPension: 1000 });
  assert.equal(result(s).line("arLine28"), 13530);
  a.arPension = "military";
  assert.equal(result(s).line("arLine28"), 13530);
  a.arPension = "railroad";
  assert.equal(result(s).line("arLine28"), 16000);
  delete a.annualQualifyingPension;
  delete a.arPension;
  assert.deepEqual(
    [28970, 28971, 30070, 30071].map(w => {
      a.grossAnnualWages = w;
      return result(s).credit("ar-additional-credit");
    }),
    golden["US-AR"].credits,
  );
  a.grossAnnualWages = 12000;
  assert.equal(state(s), 0);
});
test("AR split itemizer", () => {
  const s = household("US-AR", {
    wages: [50000, 40000],
    status,
    adultAge: 65,
    tenure: "owner",
    overrides: { annualPropertyBill: 2000 },
    entries: { annualMortgageInterest: 38000 },
  });
  Object.assign(s.filingUnit.adults[0], { arPension: "ordinary", annualQualifyingPension: 16000 });
  const r = result(s);
  assert.equal(r.income.elections.federal, "itemized-income-tax");
  assert.equal(r.income.elections.state, "itemized");
  assert.deepEqual(
    r.income.stateReturn.bases.map(b => b.taxableIncome),
    golden["US-AR"].split,
  );
  assert.equal(r.income.estimatedStateLocalIncomeTaxPaid.value, state(s));
});

test("MS combined", () => {
  const s = household("US-MS", { wages: [50000, 40000], status, adultAge: 65 });
  for (const a of s.filingUnit.adults)
    Object.assign(a, { legallyBlind: true, annualQualifyingPension: 10000, msPension: "ordinary" });
  assert.equal(state(s), golden["US-MS"].split);
  assert.equal(result(s).income.stateReturn.bases.length, 2);
  const input = inputFor({ jurisdiction: "US-MS", wages: [39000, 1000] });
  input.data = data(s).jurisdictions[0];
  for (const a of input.filingUnit.adults) a.age = 65;
  const split = unpack(calculateStateBase(input, { filing: "separate-on-one-return", federalData: year.federal }));
  assert.deepEqual(
    split.map(b => b.taxableIncome),
    golden["US-MS"].negative,
  );
  s.filingUnit.adults[1].grossAnnualWages = 0;
  assert.equal(result(s).income.stateReturn.bases.length, 1);
});
test("MS head and medical", () => {
  const s = household("US-MS", { wages: [50000], status: "head-of-household", adultAge: 65, dependents: [child(9)] });
  assert.equal(base(s).taxableIncome, golden["US-MS"].head);
  s.filingUnit.dependents = [child(0, { monthsInHome: 5 })];
  gap(s, /mississippiHeadOfFamilyResidence/);
  s.filingUnit.dependents = [child(9, { monthsInHome: 8 })];
  assert.equal(base(s).filingStatus, "single");
  const m = single("US-MS", 50020);
  m.filingUnit.adults[0].annualQualifyingPension = 10000;
  m.filingUnit.adults[0].msPension = "ordinary";
  m.household.annualUnreimbursedMedical = 10000;
  assert.equal(base(m).deduction, golden["US-MS"].medical);
  assert.equal(result(m).income.elections.federal, "standard");
  m.household.annualUnreimbursedMedical = 30000;
  assert.equal(base(m).deduction, 25498);
  assert.match(result(m).income.elections.federal, /itemized/);
});

test("AL combined pension and gross bill uncertainty", () => {
  const s = household("US-AL", {
    wages: [50000],
    adultAge: 70,
    tenure: "owner",
    overrides: { annualPropertyBill: 15, propertyReliefAlreadyIncluded: false },
  });
  const a = s.filingUnit.adults[0];
  a.annualQualifyingPension = 6200;
  gap(s, /annualQualifyingPension/);
  gap(s, /annualPropertyBill/);
  const bill = s.homeOverrides;
  assert.ok(bill);
  bill.propertyReliefAlreadyIncluded = true;
  assert.equal(base(s).adjustedGrossIncome, 50200);
  a.alPension = "defined-benefit";
  assert.equal(base(s).adjustedGrossIncome, 50000);
});
test("AR personal credit transfer and zero-income spouse", () => {
  const s = household("US-AR", {
    status,
    wages: [90000, 0],
    tenure: "owner",
    entries: { annualMortgageInterest: 40000 },
    overrides: { annualPropertyBill: 2000 },
  });
  Object.assign(s.filingUnit.adults[1], { age: 65, legallyBlind: true });
  const r = result(s);
  assert.equal(r.income.stateReturn.bases.length, 2);
  assert.equal(r.credit("ar-personal-credit"), 145);
  assert.equal(r.credit("ar-additional-credit"), 60);
  assert.equal(r.line("arLine28"), 0);
});
