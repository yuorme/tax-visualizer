import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { calculateStateCredits, createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { input } from "../p6c-mw/helpers.ts";
import { complete, household, year } from "../p414-midwest/production.ts";
import golden from "./review.json" with { type: "json" };
import round2 from "./round2.json" with { type: "json" };

const { mi, oh } = golden;
const data = (s: UsScenario) => ({ ...year, jurisdictions: year.jurisdictions.filter(d => d.jurisdiction === s.home) });
const saved = (s: UsScenario) => parseScenario(JSON.parse(JSON.stringify(s)));
const total = (s: UsScenario) => Number(complete(s, data(s)).bar.tax.netYearlyTax?.toFixed(2));
function filed(s: UsScenario, tax = 2000) {
  const wages = s.filingUnit.adults.map(a => a.grossAnnualWages);
  const income = s.filingUnit.adults.reduce(
    (sum, a) =>
      sum +
      a.grossAnnualWages +
      (a.annualQualifyingPension ?? 0) +
      (a.socialSecurityBenefits?.taxable ?? 0) +
      (a.railroadEquivalentBenefits?.taxable ?? 0),
    0,
  );
  const f = input({
    id: "filed",
    jurisdiction: s.home,
    income,
    wages,
    status: s.filingUnit.filingStatus,
    tenure: s.tenure,
    ownerTax: s.homeOverrides?.annualPropertyBill,
    homeValue: s.household.homeValue,
    annualRent: (s.household.monthlyQualifyingRent ?? 0) * 12,
    tax,
    expected: {},
    net: 0,
  });
  f.data = data(s).jurisdictions[0];
  f.filingUnit = s.filingUnit;
  f.jurisdictionInputs.miHomesteadTaxableValueExcludingFarmland =
    s.homeOverrides?.miHomesteadTaxableValueExcludingFarmland;
  f.elections.state = "no-deduction";
  return f;
}
function filedBase(s: UsScenario) {
  const f = filed(s);
  assert.equal(f.federal.pass, "final");
  const r = calculateStateBase(
    { ...f, federal: f.federal, pass: "final", federalTaxSubtraction: 0 },
    { federalData: year.federal },
  );
  assert.equal(r.status, "complete", JSON.stringify(r));
  return r.value[0];
}
function credit(s: UsScenario, id: string, value: number, tax = 2000) {
  const r = calculateStateCredits(filed(s, tax));
  assert.equal(r.status, "complete", JSON.stringify(r));
  assert.equal(r.value.returnLines[`credit:${id}:applied`], value);
  for (const scenario of [s, saved(s)]) assert.equal(complete(scenario, data(s)).credit(id), value);
}
function gap(s: UsScenario, path: string) {
  for (const r of [
    calculateStateCredits(filed(s)),
    ...[s, saved(s)].map(v => calculateHousehold(v, data(s)).results[0].incomeTax),
  ]) {
    assert.equal(r.status, "incomplete", path);
    assert.ok(
      r.gaps.some(g => g.path.includes(path)),
      JSON.stringify(r.gaps),
    );
  }
}
function enter(s: UsScenario, id: string, value: string) {
  const field = fieldsFor("Retirement", s, viewSchema.parse({})).find(f => f.id === id);
  assert.ok(field?.set, id);
  field.set(value);
}
const home = (w: number, bill: number, age = 65) =>
  household("US-MI", {
    adultAge: age,
    wages: [w],
    tenure: "owner",
    entries: { homeValue: 400000 },
    overrides: {
      annualPropertyBill: bill,
      propertyReliefAlreadyIncluded: true,
      miHomesteadTaxableValueExcludingFarmland: 100000,
    },
  });
function rent(w: number, monthly: number, age = 65) {
  const s = household("US-MI", { adultAge: age, wages: [w], entries: { monthlyQualifyingRent: monthly } });
  s.filingUnit.miPreviousMonthlyRent = monthly;
  return s;
}
const cr = "mi-homestead-credit";
test("MI line 33 stops both Worksheet 5 and regular rent at exhaustion", () => {
  for (const [i, [w, r, award]] of mi.ceilings.entries()) {
    const s = rent(w, r, w === 90000 ? 66 : 70);
    credit(s, cr, award);
    if (i >= 2) assert.equal(total(s), mi.high[i - 2]);
  }
});
test("MI nonblind disability requires a material parcel value even below 65", () => {
  const s = home(25000, 2000, 50);
  s.filingUnit.adults[0].miSpecialExemption = true;
  assert.ok(s.homeOverrides);
  for (const [i, v] of [200000, 100000].entries()) {
    s.homeOverrides.miHomesteadTaxableValueExcludingFarmland = v;
    assert.equal(total(s), mi.disability[i]);
  }
  delete s.homeOverrides.miHomesteadTaxableValueExcludingFarmland;
  gap(s, "miHomesteadTaxableValueExcludingFarmland");
  s.homeOverrides.annualPropertyBill = 10;
  credit(s, cr, 0);
});
test("MI January 1 age 65 applies to renters and owners", () => {
  const r = rent(25000, 1000, 64);
  r.filingUnit.adults[0].januaryFirstBirthday = true;
  credit(r, cr, 1900);
  assert.equal(total(r), mi.birthday[0]);
  const o = home(0, 2000, 64);
  Object.assign(o.filingUnit.adults[0], {
    annualQualifyingPension: 25000,
    miPension: "ordinary",
    miCityQualifiedPension: true,
    januaryFirstBirthday: true,
  });
  credit(o, cr, 1008);
  assert.equal(total(o), mi.birthday[1]);
});
test("MI January 1 age 67 leaves birth cohorts intact", () => {
  const s = rent(50000, 0, 66);
  const a = s.filingUnit.adults[0];
  a.januaryFirstBirthday = true;
  for (const age of [66, 73, 80]) {
    a.age = age;
    assert.equal(filedBase(s).taxableIncome, age === 80 ? 24100 : 30000);
    assert.equal(complete(s, data(s)).income.stateReturn.bases[0].taxableIncome, age === 80 ? 24100 : 30000);
    assert.equal(total(saved(s)), age === 80 ? total(rent(50000, 0, 80)) : mi.birthday[2]);
  }
});
test("MI Worksheet 4 uses only line 27 receipts before phaseout", () => {
  for (const [w, aid, bill, award, expected] of mi.assistance) {
    const s = home(w, bill);
    s.filingUnit.miOtherReceipts = aid;
    s.filingUnit.miPublicAssistance = aid;
    credit(s, cr, award);
    assert.equal(total(s), expected);
  }
});
test("MI saved assistance split, no double count, and award cap before proration", () => {
  const s = home(20000, 5000);
  s.filingUnit.miOtherReceipts = 10000;
  gap(s, "miPublicAssistance");
  enter(s, "miPublicAssistance", "6000");
  credit(s, cr, 1520);
  enter(s, "miPublicAssistance", "0");
  credit(s, cr, 1900);
});
test("MI saved former rent distinguishes unconfirmed from no move and known rent", () => {
  const s = household("US-MI", { wages: [40000], adultAge: 65, entries: { monthlyQualifyingRent: 1500 } });
  gap(s, "miPreviousMonthlyRent");
  enter(s, "miNoMove", "true");
  credit(s, cr, 1900);
  assert.equal(total(s), mi.move[0]);
  enter(s, "miNoMove", "false");
  enter(s, "miPreviousMonthlyRent", "1200");
  credit(s, cr, 1716);
  assert.equal(total(s), mi.move[1]);
});
test("MI legal net benefit bounds preserve a known total for either statement", () => {
  for (const name of ["socialSecurityBenefits", "railroadEquivalentBenefits"] as const) {
    const s = household("US-MI", { wages: [52000], adultAge: 65, entries: { monthlyQualifyingRent: 1500 } });
    s.filingUnit.adults[0][name] = { gross: 20000, taxable: 17000 };
    credit(s, cr, 220);
    assert.equal(total(saved(s)), mi.benefits);
    assert.equal(filedBase(s).taxableIncome, 46100);
  }
});
test("MI safety and other public payments share the unrestricted public election in both orders", () => {
  const s = household("US-MI", {
    status: "married-filing-jointly",
    adultAge: 70,
    wages: [50000, 0],
    entries: { monthlyQualifyingRent: 0 },
  });
  for (const [i, a] of s.filingUnit.adults.entries())
    Object.assign(a, {
      annualQualifyingPension: i ? 150000 : 1000,
      miPension: i ? "public" : "safety",
      miCityQualifiedPension: true,
    });
  for (let i = 0; i < 2; i++) {
    s.filingUnit.adults.reverse();
    assert.equal(filedBase(s).subtractions, mi.mixed);
    assert.equal(complete(saved(s), data(s)).income.stateReturn.bases[0].subtractions, mi.mixed);
  }
});
const zero = { ohMunicipalRatePercent: 0, ohSchoolDistrict: { base: "traditional" as const, ratePercent: 0 } };
function ohio(w: number, pension = 0) {
  const s = household("US-OH", { adultAge: 70, wages: [w], overrides: zero });
  s.filingUnit.ohPriorLumpSumDistributionCredit = false;
  if (pension)
    Object.assign(s.filingUnit.adults[0], {
      annualQualifyingPension: pension,
      ohRetirementIncome: pension,
      ohLumpSum: "retirement",
    });
  return s;
}
test("OH second election uses the lower product once and preserves line 4", () => {
  for (const [carry, award, expected] of oh.second) {
    const s = ohio(60000, 20000);
    Object.assign(s.filingUnit, { ohPriorLumpSumRetirementCredit: true, ohAnnualLumpSumCarryforward: carry });
    credit(s, "oh-retirement", award);
    credit(s, "oh-lump-sum-retirement-carryforward", 0);
    credit(s, "oh-senior", 50);
    assert.equal(total(s), expected);
  }
});
test("OH Table 2 compares the statutory quotient at each side of a tier", () => {
  for (const [amount, award] of oh.average) credit(ohio(60000, amount), "oh-retirement", award);
});
test("OH one line 3 recipient replaces the whole return's annual credit before joint credit", () => {
  const s = household("US-OH", { status: "married-filing-jointly", wages: [50000, 0], adultAge: 70, overrides: zero });
  s.filingUnit.ohPriorLumpSumDistributionCredit = false;
  Object.assign(s.filingUnit.adults[0], {
    annualQualifyingPension: 20000,
    ohRetirementIncome: 20000,
    ohLumpSum: "retirement",
  });
  Object.assign(s.filingUnit.adults[1], { annualQualifyingPension: 10000, ohRetirementIncome: 10000 });
  for (let i = 0; i < 2; i++) {
    s.filingUnit.adults.reverse();
    credit(s, "oh-retirement", oh.joint[0], 1697);
    const r = complete(saved(s), data(s));
    assert.equal(r.bar.tax.netYearlyTax, oh.jointTotal);
    assert.deepEqual(
      [r.credit("oh-retirement"), r.credit("oh-senior"), r.credit("oh-joint-credit"), r.tax("state-income")],
      oh.joint,
    );
  }
});
test("OH missing private pension split cannot change tax below the first tier", () => {
  for (const [w, expected] of oh.tiny) {
    const s = ohio(w);
    s.filingUnit.adults[0].annualQualifyingPension = 1;
    credit(s, "oh-retirement", 0);
    assert.equal(filedBase(s).adjustedGrossIncome, w + 1);
    assert.equal(total(saved(s)), expected);
    s.homeOverrides = { home: s.home, year: 2026, ...zero, ohSchoolDistrict: { base: "traditional", ratePercent: 1 } };
    assert.equal(complete(saved(s), data(s)).tax("county-income"), Math.round((w + 1 - 2150) / 100) - 50);
  }
});
test("OH missing carryforward and retirement classification respect remaining tax", () => {
  const s = ohio(0);
  s.filingUnit.ohPriorLumpSumRetirementCredit = true;
  credit(s, "oh-lump-sum-retirement-carryforward", 0, 0);
  assert.equal(total(saved(s)), 0);
  s.filingUnit.adults[0].annualQualifyingPension = 10000;
  credit(s, "oh-retirement", 0, 0);
});

test("MI section 520(7) limits the reduction to assistance actually received", () => {
  const s = home(500, 3000);
  Object.assign(s.filingUnit, { miOtherReceipts: 500, miPublicAssistance: 500 });
  credit(s, cr, mi.aidLimit);
});
test("MI former rent and owner uncertainty stop exactly at the materiality boundary", () => {
  const s = home(25000, 815, 50);
  s.filingUnit.adults[0].miSpecialExemption = true;
  assert.ok(s.homeOverrides);
  delete s.homeOverrides.miHomesteadTaxableValueExcludingFarmland;
  credit(s, cr, 0);
  s.homeOverrides.annualPropertyBill = 816;
  gap(s, "miHomesteadTaxableValueExcludingFarmland");
  const r = household("US-MI", { wages: [85000], adultAge: 70, entries: { monthlyQualifyingRent: 3000 } });
  credit(r, cr, 0);
});
test("OH line 3 income limit leaves the existing carryforward above the cutoff", () => {
  const s = ohio(81900, 20000);
  Object.assign(s.filingUnit, { ohPriorLumpSumRetirementCredit: true, ohAnnualLumpSumCarryforward: 26 });
  credit(s, "oh-lump-sum-retirement-carryforward", 26);
  credit(s, "oh-retirement", 0);
  s.filingUnit.adults[0].grossAnnualWages--;
  const f = filed(s);
  f.base.exemptions = 1900;
  const r = calculateStateCredits(f);
  assert.equal(r.status, "complete");
  assert.equal(r.value.returnLines["credit:oh-retirement:applied"], 400);
  assert.equal(complete(saved(s), data(s)).credit("oh-retirement"), 400);
});
test("OH two second elections require an allocation only when it changes applied tax", () => {
  const s = household("US-OH", { status: "married-filing-jointly", wages: [40000, 0], adultAge: 70, overrides: zero });
  Object.assign(s.filingUnit, {
    ohPriorLumpSumDistributionCredit: false,
    ohPriorLumpSumRetirementCredit: true,
    ohAnnualLumpSumCarryforward: 10,
  });
  for (const a of s.filingUnit.adults)
    Object.assign(a, { annualQualifyingPension: 20000, ohRetirementIncome: 20000, ohLumpSum: "retirement" });
  gap(s, "ohPriorRetirementRecipient");
  enter(s, "ohPriorRetirementRecipient", "both");
  credit(s, "oh-retirement", oh.allocation);
  s.filingUnit.ohAnnualLumpSumCarryforward = 40;
  gap(s, "ohAnnualLumpSumCarryforward");
});
test("OH a fixed tier, a binding liability or an income ceiling resolves omitted facts", () => {
  const s = ohio(50000, 20000);
  s.filingUnit.adults[0].ohLumpSum = "both";
  delete s.filingUnit.ohPriorLumpSumDistributionCredit;
  const f = filed(s, 415);
  const r = calculateStateCredits(f);
  assert.equal(r.status, "complete");
  assert.equal(r.value.netIncomeTax, 0);
  f.schedule.taxBeforeCredits = 416;
  assert.equal(calculateStateCredits(f).status, "incomplete");
  const joint = household("US-OH", {
    status: "married-filing-jointly",
    wages: [50000, 0],
    adultAge: 70,
    overrides: zero,
  });
  joint.filingUnit.ohPriorLumpSumDistributionCredit = false;
  Object.assign(joint.filingUnit.adults[0], { annualQualifyingPension: 10000, ohRetirementIncome: 10000 });
  joint.filingUnit.adults[1].annualQualifyingPension = 5000;
  credit(joint, "oh-retirement", 200);
  const over = ohio(110000);
  over.filingUnit.adults[0].annualQualifyingPension = 10000;
  credit(over, "oh-retirement", 0);
});

function jointElection() {
  const s = household("US-OH", { status: "married-filing-jointly", wages: [50000, 0], adultAge: 70, overrides: zero });
  Object.assign(s.filingUnit, {
    ohPriorLumpSumRetirementCredit: true,
    ohAnnualLumpSumCarryforward: 26,
    ohPriorLumpSumDistributionCredit: false,
  });
  Object.assign(s.filingUnit.adults[0], {
    annualQualifyingPension: 40000,
    ohRetirementIncome: 40000,
    ohLumpSum: "retirement",
  });
  Object.assign(s.filingUnit.adults[1], { annualQualifyingPension: 5000, ohRetirementIncome: 5000 });
  return s;
}
const ohioLines = ["oh-retirement", "oh-lump-sum-retirement-carryforward", "oh-senior", "oh-joint-credit"];
for (const path of ["filed", "household", "saved"])
  test(`OH prior recipient keeps the other spouse's first election on ${path}`, () => {
    const s = jointElection();
    const [first, other] = s.filingUnit.adults;
    for (const [recipient, expected] of [
      [other, round2.otherSpouse],
      [first, round2.sameSpouse],
    ] as const) {
      for (const adult of s.filingUnit.adults)
        Object.assign(adult, { ohPriorRetirementRecipient: adult === recipient ? true : undefined });
      for (let i = 0; i < 2; i++) {
        s.filingUnit.adults.reverse();
        if (path === "filed") {
          const f = filed(s, 2124);
          f.base.exemptions = 3800;
          const r = calculateStateCredits(f);
          assert.equal(r.status, "complete", JSON.stringify(r));
          assert.deepEqual(
            [...ohioLines.map(id => r.value.returnLines[`credit:${id}:applied`]), r.value.netIncomeTax],
            expected.slice(0, -1),
          );
        } else {
          const r = complete(path === "saved" ? saved(s) : s, data(s));
          assert.deepEqual([...ohioLines.map(r.credit), r.tax("state-income"), r.bar.tax.netYearlyTax], expected);
        }
      }
    }
  });
test("OH legacy joint history needs an owner only for a material difference", () => {
  const s = jointElection();
  gap(s, "ohPriorRetirementRecipient");
  enter(s, "ohPriorRetirementRecipient", "adult:adult-1");
  assert.equal(total(saved(s)), round2.otherSpouse[5]);
  enter(s, "ohPriorRetirementRecipient", "adult:adult-0");
  assert.equal(total(saved(s)), round2.sameSpouse[5]);
  enter(s, "ohPriorLumpSumRetirementCredit", "false");
  assert.ok(s.filingUnit.adults.every(a => !a.ohPriorRetirementRecipient));
  const unknown = jointElection();
  assert.equal(calculateStateCredits(filed(unknown, 300)).status, "incomplete");
  enter(unknown, "ohPriorRetirementRecipient", "both");
  gap(unknown, "ohAnnualLumpSumCarryforward");
  // A zero tier on the new distribution can still leave the other spouse's $26 intact.
  Object.assign(unknown.filingUnit.adults[0], { annualQualifyingPension: 8000, ohRetirementIncome: 8000 });
  gap(unknown, "ohAnnualLumpSumCarryforward");
  unknown.filingUnit.ohAnnualLumpSumCarryforward = 15;
  credit(unknown, "oh-retirement", 0);
  const fixed = calculateStateCredits(filed(jointElection(), 50));
  assert.equal(fixed.status, "complete");
  assert.equal(fixed.value.netIncomeTax, 0);
});
test("OH each spouse has independent line 3 and line 5 histories", () => {
  const s = jointElection();
  const [first, other] = s.filingUnit.adults;
  first.ohLumpSum = "both";
  s.filingUnit.ohPriorLumpSumDistributionCredit = true;
  enter(s, "ohPriorRetirementRecipient", `adult:${other.id}`);
  gap(s, "ohPriorDistributionRecipient");
  enter(s, "ohPriorDistributionRecipient", `adult:${other.id}`);
  credit(s, "oh-senior", 800, 2124);
  credit(s, "oh-retirement", 800, 2124);
  enter(s, "ohPriorDistributionRecipient", `adult:${first.id}`);
  credit(s, "oh-senior", 0, 2124);
  other.ohLumpSum = "retirement";
  credit(s, "oh-retirement", 800, 2124);
  credit(s, "oh-lump-sum-retirement-carryforward", 0, 2124);
});
for (const kind of ["socialSecurityBenefits", "railroadEquivalentBenefits"] as const)
  test(`MI standalone and bound Worksheet 1 agree for ${kind}`, () => {
    const s = rent(25000, 1500);
    const a = s.filingUnit.adults[0];
    a[kind] = { gross: 22000, taxable: 6000 };
    for (const [net, amount, expected] of round2.worksheet) {
      a[kind].nontaxable = net;
      credit(s, cr, amount);
      assert.equal(total(saved(s)), expected);
    }
    delete a[kind].nontaxable;
    for (const calculator of [calculateStateCredits, createStateCreditCalculator({ federalData: year.federal })]) {
      const r = calculator(filed(s, 812));
      assert.equal(r.status, "complete");
      assert.equal(r.value.returnLines["credit:mi-homestead-credit:applied"], round2.worksheet[1][1]);
      assert.equal(r.value.netIncomeTax, -770);
    }
    assert.equal(filedBase(s).taxableIncome, 19100);
    assert.equal(total(saved(s)), round2.worksheet[1][2]);
    credit(s, cr, round2.worksheet[1][1]);
    a[kind].gross = 23000;
    gap(s, "nontaxable");
  });
