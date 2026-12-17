import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";

import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase, stateBaseCandidates } from "../../../src/us/engine/state/base/index.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { applyTopicPending, fieldsFor } from "../../../src/us/ui/topics/fields.ts";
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
for (const code of ["US-KY", "US-LA", "US-OK"] as const) {
  const g = golden[code];
  const key = code === "US-KY" ? "kyExemptPension" : code === "US-LA" ? "laExemptPension" : "okExemptPension";
  const cap = code === "US-KY" ? 31110 : code === "US-LA" ? 12324 : 10000;
  for (const [name, values] of Object.entries(g.launch)) {
    const profile = profiles.find(p => p.id === name);
    assert.ok(profile);
    for (const tenure of ["owner", "renter"] as const)
      test(`${code} signed launch return ${name} ${tenure}`, () => {
        const s = profileScenario(profile, tenure, code);
        const r = result(s);
        assert.equal(r.tax("property"), tenure === "renter" ? 0 : code === "US-LA" ? 1500 : 1600);
        assert.equal(state(s), values[tenure][0]);
        assert.equal(r.bar.tax.netYearlyTax?.toFixed(2), values[tenure][1].toFixed(2));
        assert.equal(r.income.elections.federal, "standard");
      });
  }
  test(`${code} age and blindness`, () => {
    const s = single(code, 50000, 64);
    const a = s.filingUnit.adults[0];
    Object.assign(s.filingUnit, {
      okSalesClaim: "ordinary",
      okOtherReceipts: 0,
      okEitcReceived: { federal: 0, oklahoma: 0 },
    });
    function boxes(count: number) {
      const b = base(s);
      if (code === "US-KY") assert.equal(result(s).credit("ky-personal"), 40 * count);
      if (code === "US-OK") assert.equal(b.exemptions, 1000 + Number(a.legallyBlind ?? false) * 1000);
      if (code === "US-LA") assert.equal(b.exemptions, 0);
    }
    boxes(0);
    a.legallyBlind = true;
    assert.equal(result(s).bar.tax.netYearlyTax?.toFixed(2), g.blind.toFixed(2));
    boxes(1);
    a.januaryFirstBirthday = true;
    boxes(1);
    a.age = 65;
    boxes(2);
    a.januaryFirstBirthday = false;
    a.legallyBlind = false;
    boxes(1);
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
      assert.equal(r.income.elections.state, code === "US-LA" ? "standard" : "itemized");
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
    a.annualQualifyingPension = cap;
    assert.equal(base(s).adjustedGrossIncome, 80000);
  });
  test(`${code} pension bounds`, () => {
    const s = household(code, { status, wages: [50000, 40000], adultAge: 70 });
    const agi = () => result(s).income.stateReturn.bases.reduce((sum, b) => sum + b.adjustedGrossIncome, 0);
    for (const [i, a] of s.filingUnit.adults.entries()) {
      const other = s.filingUnit.adults[1 - i];
      other.annualQualifyingPension = cap - 5000;
      a.annualQualifyingPension = cap + 100;
      assert.equal(agi(), 90100);
      a.annualQualifyingPension = cap + 10000;
      gap(s, /annualQualifyingPension/);
      for (const exempt of [0, 4000, cap + 10000]) {
        a[key] = exempt;
        assert.equal(agi(), 90000 + Math.max(0, 10000 - exempt));
      }
      delete a[key];
      delete a.annualQualifyingPension;
    }
    for (const preliminary of [true, false]) {
      const input = inputFor({ jurisdiction: code, wages: [80000], preliminary });
      input.data = data(s).jurisdictions[0];
      const a = input.filingUnit.adults[0];
      a.age = 70;
      const lines = input.federal.pass === "final" ? input.federal.lines : input.federal.linesBeforeIncomeTaxSalt;
      for (const over of [100, 10000]) {
        a.annualQualifyingPension = cap + over;
        lines.adjustedGrossIncome = 80000 + cap + over;
        for (const f of [calculateStateBase, stateBaseCandidates]) {
          const r = f(input, { federalData: year.federal });
          assert.equal(r.status, over === 100 ? "complete" : "incomplete");
          if (r.status === "incomplete") assert.equal(r.gaps[0].path, "annualQualifyingPension");
        }
      }
      a[key] = 4000;
      assert.equal(unpack(calculateStateBase(input, { federalData: year.federal }))[0].adjustedGrossIncome, 86000);
    }
  });
  test(`${code} pension editor`, () => {
    const s = household(code, { status, wages: [60000, 0], adultAge: 70 });
    for (const [i, a] of s.filingUnit.adults.entries()) {
      a.annualQualifyingPension = cap + 4000;
      const fields = fieldsFor("Retirement", s, viewSchema.parse({}));
      const set = fields.find(f => f.id === `${key}-${i + 1}`)?.set;
      assert.ok(set);
      assert.throws(() => set("99999"));
      set("4000");
      assert.equal(parseScenario(JSON.parse(JSON.stringify(s))).filingUnit.adults[i][key], 4000);
      const amount = fields.find(f => f.id === `annualQualifyingPension-${i + 1}`)?.set;
      assert.ok(amount);
      assert.throws(() => amount("3999"));
      applyTopicPending(
        "Retirement",
        s,
        viewSchema.parse({}),
        new Map([
          [`annualQualifyingPension-${i + 1}`, "2000"],
          [`${key}-${i + 1}`, "1000"],
        ]),
      );
      assert.equal(a[key], 1000);
      amount("");
      assert.equal(a[key], undefined);
    }
  });
  test(`${code} combined uncertainty`, () => {
    const s = household(code, {
      wages: [80000],
      adultAge: 70,
      tenure: "owner",
      overrides: { annualPropertyBill: 12, propertyReliefAlreadyIncluded: false },
    });
    s.filingUnit.adults[0].annualQualifyingPension = cap + 200;
    gap(s, /annualQualifyingPension/);
    gap(s, /annualPropertyBill/);
    s.filingUnit.adults[0][key] = 0;
    assert.equal(result(s).tax("property"), 12);
  });
}

const ky = golden["US-KY"],
  la = golden["US-LA"],
  ok = golden["US-OK"];
test("KY combined", () => {
  const s = household("US-KY", { status, wages: [30000, 0], adultAge: 70, entries: { annualCharitableGifts: 8000 } });
  Object.assign(s.filingUnit.adults[1], { annualQualifyingPension: 45110, kyExemptPension: 4000 });
  const input = inputFor({ jurisdiction: "US-KY", wages: [30000, 0], gifts: 8000, stateElection: "itemized" });
  input.data = data(s).jurisdictions[0];
  input.filingUnit = s.filingUnit;
  assert.equal(input.federal.pass, "final");
  input.federal.lines.adjustedGrossIncome = 75110;
  const opts = { filing: "separate-on-one-return" as const, federalData: year.federal };
  const split = unpack(calculateStateBase(input, opts));
  assert.deepEqual([...split.map(b => b.adjustedGrossIncome), ...split.map(b => b.deduction)], ky.split);
  assert.equal([...unpack(stateBaseCandidates(input, { federalData: year.federal }))].length, 2);
  assert.equal(result(s).income.elections.federal, "standard");
  assert.equal(result(s).income.elections.state, "itemized");
  delete s.household.annualCharitableGifts;
  assert.equal(result(s).income.stateReturn.bases.length, 2);
  s.filingUnit.adults.reverse();
  assert.deepEqual(
    result(s).income.stateReturn.bases.map(b => b.adjustedGrossIncome),
    [10000, 30000],
  );
  s.filingUnit.adults.reverse();
  s.filingUnit.adults[1].kyExemptPension = 45110;
  assert.equal(unpack(calculateStateBase(input, opts))[1].adjustedGrossIncome, 0);
  assert.equal([...unpack(stateBaseCandidates(input, { federalData: year.federal }))].length, 2);
  // The no-income rejection still applies when the second spouse truly has no income.
  delete s.filingUnit.adults[1].annualQualifyingPension;
  delete s.filingUnit.adults[1].kyExemptPension;
  input.federal.lines.adjustedGrossIncome = 30000;
  assert.equal(calculateStateBase(input, opts).status, "incomplete");
  assert.equal([...unpack(stateBaseCandidates(input, { federalData: year.federal }))].length, 1);
  const tiny = inputFor({ jurisdiction: "US-KY", wages: [0.1, 0.1], gifts: 100, stateElection: "itemized" });
  tiny.data = input.data;
  tiny.filingUnit.adults[0].age = 70;
  // Both line 9 amounts round to zero, so no part of the gift needs an owner.
  assert.deepEqual(
    unpack(calculateStateBase(tiny, opts)).map(b => [b.adjustedGrossIncome, b.deduction, b.taxableIncome]),
    [
      [0, 0, 0],
      [0, 0, 0],
    ],
  );
  assert.equal([...unpack(stateBaseCandidates(tiny, { federalData: year.federal }))].length, 2);
});

test("KY personal and family", () => {
  const s = single("US-KY", 16598);
  const a = s.filingUnit.adults[0];
  a.legallyBlind = true;
  assert.equal(result(s).credit("ky-personal"), ky.credits[0]);
  assert.equal(result(s).credit("ky-family-size"), ky.family[0]);
  a.grossAnnualWages++;
  assert.equal(result(s).credit("ky-family-size"), ky.family[1]);
  a.annualQualifyingPension = 6000;
  assert.equal(result(s).credit("ky-family-size"), 0);
  const both = household("US-KY", { status, wages: [12000, 12000], adultAge: 70 });
  for (const adult of both.filingUnit.adults) adult.legallyBlind = true;
  assert.equal(result(both).credit("ky-personal"), 160);
  assert.equal(result(both).credit("ky-family-size"), ky.family[2]);
  const small = household("US-KY", { status, wages: [40000, 3400], adultAge: 70 });
  small.filingUnit.adults[1].legallyBlind = true;
  assert.deepEqual(
    result(small).income.stateTaxes.map(t => t.returnLines["credit:ky-personal:applied"]),
    [ky.credits[1], 1],
  );
  assert.equal(state(single("US-KY", 3400)), ky.credits[2]);
  assert.equal(state(single("US-KY", 30060)), 895);
});

test("LA filing gate", () => {
  for (const [i, limit] of [18150, 16100, 26200, 33850, 35500].entries()) {
    const s = household("US-LA", {
      status: i >= 3 ? status : i === 2 ? "head-of-household" : "single",
      wages: i >= 3 ? [limit - 1, 0] : [limit - 1],
      adultAge: 64,
    });
    const a = s.filingUnit.adults[0];
    a.legallyBlind = true;
    if (i !== 1) a.januaryFirstBirthday = true;
    if (i === 4) s.filingUnit.adults[1].age = 65;
    assert.equal(result(s).line("la-schedule"), 0);
    a.grossAnnualWages++;
    assert.equal(result(s).line("la-schedule"), la.filing[i]);
  }
  const s = single("US-LA", 14000);
  const a = s.filingUnit.adults[0];
  a.annualQualifyingPension = 4150;
  assert.equal(result(s).line("la-schedule"), 35);
  a.annualQualifyingPension = 0;
  a.socialSecurityBenefits = { gross: 40000, taxable: 4500, nontaxable: 35500 };
  assert.equal(result(s).line("la-schedule"), 35);
  const low = single("US-LA", 8000, 64);
  low.filingUnit.adults[0].legallyBlind = true;
  assert.ok(state(low) < 0);
  const couple = household("US-LA", { status, wages: [40000, 0], adultAge: 64 });
  const recipient = couple.filingUnit.adults[1];
  Object.assign(recipient, { januaryFirstBirthday: true, annualQualifyingPension: 20000, laExemptPension: 0 });
  couple.filingUnit.adults[0].age = 70;
  assert.equal(base(couple).adjustedGrossIncome, 40000 + la.pension[0]);
  recipient.age = 65;
  assert.equal(base(couple).adjustedGrossIncome, 40000 + la.pension[1]);
});

test("LA medical", () => {
  const s = single("US-LA", 80000);
  assert.equal(base(s).returnLines.excessMedicalDeduction, la.medical[0]);
  s.household.annualUnreimbursedMedical = 24000;
  s.household.annualCharitableGifts = 5000;
  assert.equal(base(s).returnLines.excessMedicalDeduction, la.medical[1]);
  assert.equal(base(s).deduction, 14738);
  assert.equal(state(single("US-LA", 32888)), 602);
});

function confirmed(s: UsScenario) {
  Object.assign(s.filingUnit, {
    okSalesClaim: "ordinary",
    okOtherReceipts: 0,
    okEitcReceived: { federal: 0, oklahoma: 0 },
  });
  return s;
}
test("OK special limits", () => {
  for (const [i, limit] of ok.special.entries()) {
    const s = confirmed(
      household("US-OK", {
        status: i === 2 ? status : i === 1 ? "head-of-household" : "single",
        wages: i === 2 ? [limit, 0] : [limit],
        adultAge: 64,
      }),
    );
    const adults = s.filingUnit.adults;
    for (const a of adults) Object.assign(a, { legallyBlind: true, januaryFirstBirthday: true });
    assert.equal(base(s).exemptions, 3000 * adults.length);
    adults[0].annualQualifyingPension = 1;
    assert.equal(base(s).exemptions, 2000 * adults.length);
  }
});

test("OK itemization", () => {
  for (const [i, mortgage] of [16000, 18000].entries()) {
    for (const preliminary of [true, false]) {
      const input = inputFor({
        jurisdiction: "US-OK",
        wages: [80000],
        mortgage,
        preliminary,
        stateElection: "itemized",
        federalElection: "itemized-income-tax",
        options: { itemizedIncomeOrSalesTax: 3000 },
      });
      input.data = data(single("US-OK", 80000)).jurisdictions[0];
      input.filingUnit.adults[0].legallyBlind = true;
      const b = unpack(calculateStateBase(input, { federalData: year.federal, itemizedIncomeOrSalesTax: 3000 }))[0];
      assert.equal(b.deduction, ok.itemizedCap[i]);
      assert.equal(b.returnLines.excludedIncomeOrSalesTax, preliminary ? 0 : 3000);
      assert.equal(b.exemptions, 2000);
    }
  }
});

test("OK sales relief", () => {
  const s = confirmed(single("US-OK", 20000, 60));
  const a = s.filingUnit.adults[0];
  a.legallyBlind = true;
  const credit = () => result(s).credit("ok-sales-relief");
  assert.equal(credit(), ok.sales[0]);
  a.grossAnnualWages++;
  assert.equal(credit(), 0);
  s.filingUnit.okSalesClaim = "disability";
  assert.equal(credit(), 40);
  s.filingUnit.okSalesClaim = "ordinary";
  a.age = 65;
  a.grossAnnualWages = 25000;
  a.annualQualifyingPension = 5000;
  a.socialSecurityBenefits = { gross: 20000, taxable: 9600, nontaxable: 10400 };
  assert.equal(credit(), 40);
  s.filingUnit.okEitcReceived = { federal: 0.25, oklahoma: 0.25 };
  assert.equal(credit(), 0);
  s.filingUnit.okSalesClaim = "excluded";
  s.filingUnit.okEitcReceived = { federal: 0, oklahoma: 0 };
  assert.equal(credit(), 0);
  const joint = confirmed(household("US-OK", { status, wages: [30000, 0] }));
  joint.filingUnit.adults[1].age = 65;
  assert.equal(result(joint).credit("ok-sales-relief"), ok.sales[1]);
  joint.filingUnit.adults.reverse();
  assert.equal(result(joint).credit("ok-sales-relief"), ok.sales[1]);
  joint.filingUnit.adults[0].age = 40;
  joint.filingUnit.dependents = [child(8)];
  assert.equal(result(joint).credit("ok-sales-relief"), ok.sales[2]);
});

test("OK property refund", () => {
  const s = confirmed(
    household("US-OK", {
      status,
      wages: [11950, 0],
      tenure: "owner",
      overrides: { annualPropertyBill: 0, propertyReliefAlreadyIncluded: true },
    }),
  );
  const unit = s.filingUnit;
  unit.adults[1].age = 65;
  unit.okPropertyClaim = "eligible";
  const refund = () => result(s).credit("ok-property-refund");
  assert.ok(s.homeOverrides);
  for (const [i, bill] of [120, 121, 319, 320, 500].entries()) {
    s.homeOverrides.annualPropertyBill = bill;
    assert.equal(refund(), ok.refund[i]);
  }
  unit.okOtherReceipts = 50;
  assert.equal(refund(), 200);
  unit.okOtherReceipts++;
  assert.equal(refund(), 0);
  unit.okOtherReceipts = 0;
  unit.okPropertyClaim = "excluded";
  assert.equal(refund(), 0);
  unit.okPropertyClaim = "eligible";
  unit.adults[1].age = 50;
  unit.adults[1].legallyBlind = true;
  assert.equal(refund(), 200);
  s.tenure = "renter";
  delete s.homeOverrides;
  assert.equal(refund(), 0);
});

test("OK saved claims", () => {
  const s = household("US-OK", {
    wages: [10000],
    adultAge: 70,
    tenure: "owner",
    overrides: { annualPropertyBill: 300, propertyReliefAlreadyIncluded: true },
  });
  gap(s, /okSalesClaim/);
  for (const [id, value] of [
    ["okSalesClaim", "ordinary"],
    ["okReceived-federal", "0"],
    ["okReceived-oklahoma", "0"],
    ["okOtherReceipts", "0"],
    ["okPropertyClaim", "eligible"],
  ]) {
    const field = fieldsFor("Retirement", s, viewSchema.parse({})).find(f => f.id === id);
    assert.ok(field?.set, id);
    field.set(value);
    if (id === "okSalesClaim") gap(s, /okOtherReceipts/);
    if (id === "okOtherReceipts") gap(s, /okPropertyClaim/);
  }
  const restored = parseScenario(JSON.parse(JSON.stringify(s)));
  assert.equal(result(restored).credit("ok-property-refund"), 200);
  assert.equal(result(restored).credit("ok-sales-relief"), 40);
});

test("parcel assumptions", () => {
  const s = household("US-OK", { wages: [70000], tenure: "owner", adultAge: 66 });
  s.seniorResidence = "launch-2026";
  assert.equal(result(s).tax("property"), 1600);
  const column = structuredClone(data(s));
  const housing = column.jurisdictions[0].housingCredits;
  assert.equal(housing.status, "available");
  const p = housing.programs.find(p => p.id === "ok-senior-parcel")?.params["additional-income-limit"];
  assert.ok(p && typeof p === "object" && "value" in p);
  p.value--;
  assert.equal(complete(s, column).tax("property"), 1700);
  for (const home of ["US-LA", "US-KY"] as const) {
    const owner = household(home, { wages: [145000], tenure: "owner", adultAge: 74 });
    owner.seniorResidence = "launch-2026";
    assert.equal(result(owner).tax("property"), home === "US-LA" ? 1500 : 1600);
    owner.filingUnit.adults[0].age++;
    gap(owner, /annualPropertyBill/);
  }
});

test("KY personal and family before care in either order", () => {
  for (const wages of [
    [5400, 80000],
    [80000, 5400],
  ]) {
    const s = household("US-KY", { status, wages, adultAge: 65, dependents: [child(5)] });
    s.filingUnit.dependentCare = { persons: [{ personId: "child-5", ageAtCare: 5, netExpenses: 3000 }] };
    const r = result(s);
    assert.equal(r.income.stateReturn.bases.length, 2);
    assert.equal(r.credit("ky-personal"), 80);
    assert.equal(r.credit("ky-dependent-care"), 210);
  }
});
