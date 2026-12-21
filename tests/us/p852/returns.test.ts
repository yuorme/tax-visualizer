import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { seniorResidenceExample } from "../../../src/us/data/senior-residences.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import type { KansasClaim } from "../../../src/us/engine/state/ks/homestead.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { complete, household, year } from "../p414-midwest/production.ts";
import golden from "./returns.json" with { type: "json" };
import fix from "./review.json" with { type: "json" };
import finalReview from "./round2.json" with { type: "json" };

type Home = keyof typeof golden;
const profiles = loadProfiles(2026).profiles;
const data = (s: UsScenario) => ({ ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) });
const result = (s: UsScenario) => complete(s, data(s));
const base = (s: UsScenario) => result(s).income.stateReturn.bases[0];
const restore = (s: UsScenario) => parseScenario(JSON.parse(JSON.stringify(s)));
function gap(s: UsScenario, path: string, fixture = data(s)) {
  const bar = calculateHousehold(restore(s), fixture).results[0];
  assert.equal(bar.tax.netYearlyTax, null);
  assert.match(JSON.stringify(bar.incomeTax), new RegExp(path));
}
function wages(home: Home, amount: number, age = 65, second?: number) {
  return household(home, {
    wages: second === undefined ? [amount] : [amount, second],
    adultAge: age,
    status: second === undefined ? "single" : "married-filing-jointly",
    entries: { monthlyQualifyingRent: 0 },
  });
}
function filed(s: UsScenario) {
  const { bar, income } = result(s);
  const { quantities } = calculateHousehold(s, data(s));
  assert.equal(quantities.workers.status, "complete");
  return {
    data: data(s).jurisdictions[0],
    quantities,
    workers: quantities.workers.value,
    filingUnit: s.filingUnit,
    jurisdictionInputs: bar.inputs,
    elections: income.elections,
    pass: "final" as const,
    federal: { pass: "final" as const, lines: income.federal },
    federalTaxSubtraction: 0,
  };
}
for (const code of ["US-KS", "US-NE"] as const) {
  const g = golden[code];
  const ks = code === "US-KS";
  for (const [name, amounts] of Object.entries(g.launch)) {
    const profile = profiles.find(p => p.id === name);
    assert.ok(profile);
    for (const tenure of ["owner", "renter"] as const)
      test(`${code} ${name} ${tenure} signed return`, () => {
        const s = profileScenario(profile, tenure, code);
        const r = result(s);
        assert.equal(r.income.stateTaxes[0].netIncomeTax, amounts[tenure][0]);
        assert.equal(r.bar.tax.netYearlyTax?.toFixed(2), amounts[tenure][1].toFixed(2));
        assert.equal(r.income.elections.federal, "standard");
        assert.equal(r.tax("property")?.toFixed(2), tenure === "renter" ? "0.00" : ks ? "3000.00" : "3520.01");
        assert.equal(
          r.credit(ks ? "ks-svr-deferred" : "ne-community-college-credit"),
          tenure === "renter" ? 0 : ks ? (name === "single-senior-working-pension" ? 0 : 400) : 52,
        );
        const input = filed(s);
        const checked = calculateStateBase(input);
        assert.equal(checked.status, "complete");
        assert.equal(checked.value[0].taxableIncome, base(s).taxableIncome);
      });
  }
  test(`${code} age and blind boxes`, () => {
    const s = wages(code, 50000, 64);
    const a = s.filingUnit.adults[0];
    assert.equal(base(s).deduction, g.single[0]);
    a.legallyBlind = true;
    assert.equal(result(s).bar.tax.netYearlyTax, g.blind);
    assert.equal(base(s).deduction, g.single[1]);
    a.januaryFirstBirthday = true;
    assert.equal(base(s).deduction, g.single[2]);
    a.legallyBlind = false;
    assert.equal(base(s).deduction, g.single[1]);
    a.age = 65;
    a.januaryFirstBirthday = false;
    assert.equal(base(s).deduction, g.single[1]);
    s.filingUnit.filingStatus = "head-of-household";
    assert.equal(base(s).deduction, ks ? 7030 : 15000);
    const j = wages(code, 60000, 63, 30000);
    const [x, y] = j.filingUnit.adults;
    for (const [i, change] of [
      () => {},
      () => {
        y.legallyBlind = true;
      },
      () => {
        x.age = 65;
      },
      () => {
        x.legallyBlind = true;
      },
      () => {
        y.age = 64;
        y.januaryFirstBirthday = true;
      },
    ].entries()) {
      change();
      assert.equal(base(j).deduction, g.joint[i]);
      j.filingUnit.adults.reverse();
      assert.equal(base(j).deduction, g.joint[i]);
      j.filingUnit.adults.reverse();
    }
  });
  test(`${code} claimable filer`, () => {
    const s = wages(code, 50000);
    s.filingUnit.adults[0].claimableAsDependent = true;
    gap(s, "claimableAsDependent|dependent");
  });
  test(`${code} joint itemizer in both orders`, () => {
    const s = household(code, {
      wages: [90000, 0],
      status: "married-filing-jointly",
      tenure: "owner",
      entries: { annualMortgageInterest: 40000 },
      overrides: { annualPropertyBill: 2000, ...(ks ? { ksRefundAdvance: 0 } : { nePtcQualifiedPaid: 0 }) },
    });
    Object.assign(s.filingUnit.adults[1], { age: 64, januaryFirstBirthday: true, legallyBlind: true });
    for (let i = 0; i < 2; i++) {
      const r = result(s);
      assert.deepEqual(r.income.elections, { federal: "itemized-income-tax", state: "itemized" });
      assert.equal(base(s).deduction, 42000);
      assert.deepEqual(
        [r.income.federal.netIncomeTax, r.income.stateTaxes[0].netIncomeTax, r.bar.tax.netYearlyTax],
        g.itemized,
      );
      s.filingUnit.adults.reverse();
    }
  });
  test(`${code} retirement classes and bounds`, () => {
    const s = wages(code, 80000, 65, 20000);
    const [a, b] = s.filingUnit.adults;
    const key = ks ? "ksPension" : "nePension";
    a.annualQualifyingPension = 100;
    assert.equal(base(s).subtractions, 0);
    a.annualQualifyingPension = 20000;
    b.annualQualifyingPension = 12000;
    gap(s, "annualQualifyingPension");
    b[key] = "ordinary";
    const destination = { ...s, home: "US-TX" as const, homeOverrides: undefined };
    assert.ok(
      fieldsFor("Retirement", destination, viewSchema.parse({ destination: code })).some(f => f.id === `${key}-1`),
    );
    const field = fieldsFor("Retirement", s, viewSchema.parse({})).find(f => f.id === `${key}-1`);
    assert.ok(field?.set);
    for (const kind of ["ordinary", "public", "military", "railroad"]) {
      field.set(kind);
      assert.equal(base(restore(s)).subtractions, g.pensions[kind === "ordinary" ? 0 : 2]);
    }
    b[key] = "public";
    assert.equal(base(s).subtractions, g.pensions[3]);
    a[key] = "ordinary";
    assert.equal(base(s).subtractions, g.pensions[1]);
    const input = filed(s);
    delete a[key];
    assert.equal(calculateStateBase(input).status, "incomplete");
    gap(s, "annualQualifyingPension");
    a[key] = "military";
    a.railroadEquivalentBenefits = { gross: 10000, taxable: 8500, nontaxable: 1500 };
    b.socialSecurityBenefits = { gross: 20000, taxable: 17000, nontaxable: 3000 };
    assert.equal(base(s).subtractions, 57500);
    s.filingUnit.adults.reverse();
    assert.equal(base(restore(s)).adjustedGrossIncome, 100000);
  });
  test(`${code} saved claims and owner overrides`, () => {
    const s = household(code, { tenure: "owner", wages: [55000], adultAge: 70 });
    gap(s, ks ? "svrBaseYear" : "annualPropertyBill");
    s.seniorResidence = "launch-2026";
    assert.equal(result(s).bar.inputs.seniorLaunchParcel, true);
    s.household.homeValue = 100000;
    gap(s, ks ? "svrBaseYear" : "annualPropertyBill");
    const o = s.homeOverrides;
    assert.ok(o);
    o.annualPropertyBill = 3000;
    o.propertyReliefAlreadyIncluded = false;
    gap(s, ks ? "svrBaseYear" : "annualPropertyBill");
    o.propertyReliefAlreadyIncluded = true;
    gap(s, ks ? "refundAdvance" : "nePtcQualifiedPaid");
    if (ks) o.ksRefundAdvance = 0;
    else o.nePtcQualifiedPaid = 0;
    s.filingUnit.adults[0].grossAnnualWages = 80000;
    assert.equal(result(s).tax("property"), 3000);
    o.annualPropertyBill = 0;
    o.propertyReliefAlreadyIncluded = false;
    assert.equal(result(s).tax("property"), 0);
    delete s.seniorResidence;
    delete s.homeOverrides;
    s.tenure = "renter";
    assert.equal(result(restore(s)).tax("property"), 0);
  });
}

function owner(age: number, income: number, bill = 3000) {
  return household("US-KS", {
    tenure: "owner",
    adultAge: age,
    wages: [income],
    entries: { homeValue: 350000 },
    overrides: { annualPropertyBill: bill, propertyReliefAlreadyIncluded: false },
  });
}
function claims(s: UsScenario, claim: KansasClaim) {
  const r = calculateHousehold(restore(s), data(s), { ksHomestead: { year: 2026, claim } }).results[0];
  assert.equal(r.incomeTax.status, "complete", JSON.stringify(r.incomeTax));
  const lines = r.incomeTax.value.stateTaxes[0].returnLines;
  return ["homestead", "safesr", "svr"].map(k => lines[`credit:ks-${k}-deferred:applied`]);
}
const [full, last, none, pt, svr, flat] = golden["US-KS"].refunds;
test("KS homestead receipts and advances", () => {
  const s = owner(40, 6000);
  const a = s.filingUnit.adults[0];
  a.legallyBlind = true;
  gap(s, "disabilityVeteranOrSurvivorQualification");
  const facts = {
    federalEitcReceived: 0,
    disabilityVeteranOrSurvivorQualification: true,
    eligibleGeneralPropertyTax: 3000,
    svrQualification: "none" as const,
  };
  assert.deepEqual(claims(s, facts), [full, 0, 0]);
  assert.deepEqual(claims(s, { ...facts, disabilityVeteranOrSurvivorQualification: false }), [0, 0, 0]);
  a.age = 65;
  delete a.legallyBlind;
  a.ksPension = "public";
  a.annualQualifyingPension = 20000;
  a.socialSecurityBenefits = { gross: 36862, taxable: 0, nontaxable: 36862 };
  assert.deepEqual(claims(s, { ...facts, eligibleSocialSecurityAndSsi: 36862 }), [last, 0, 0]);
  assert.deepEqual(claims(s, { ...facts, eligibleSocialSecurityAndSsi: 36863 }), [none, 0, 0]);
  assert.deepEqual(claims(s, { ...facts, eligibleSocialSecurityAndSsi: 0 }), [70, 0, 0]);
  const old = owner(70, 80000);
  const bar = calculateHousehold(old, data(old), { ksHomestead: { year: 2026, claim: { refundAdvance: 200 } } })
    .results[0];
  assert.equal(bar.incomeTax.status, "complete");
  assert.equal(bar.incomeTax.value.stateTaxes[0].returnLines["credit:ks-homestead-deferred:repayment"], 200);
  assert.equal(bar.tax.netYearlyTax, result(old).bar.tax.netYearlyTax);
});
test("KS relief elections and limits", () => {
  const s = owner(65, 25968);
  const a = s.filingUnit.adults[0];
  a.januaryFirstBirthday = true;
  const facts = {
    federalEitcReceived: 0,
    eligibleGeneralPropertyTax: 3000,
    svrQualification: "none" as const,
    timelyPaidTax: 2002,
    svrBaseYear: { value: 350000, tax: 2600 },
  };
  assert.deepEqual(claims(s, facts), [70, 0, 0]);
  a.age = 66;
  assert.deepEqual(claims(s, facts), [0, pt, 0]);
  const special = calculateHousehold(s, data(s), {
    ksHomestead: { year: 2026, claim: { ...facts, svrQualification: undefined, otherClaimFiled: "K-40SVR" } },
  });
  assert.match(JSON.stringify(special.results[0].incomeTax), /veteran or surviving spouse/);
  assert.deepEqual(claims(s, { ...facts, federalEitcReceived: 1 }), [70, 0, 0]);
  assert.deepEqual(claims(s, { ...facts, timelyPaidTax: 0 }), [70, 0, 0]);
  gap(s, "ksPropertyClaim");
  assert.deepEqual(claims(s, { ...facts, eligibleSocialSecurityAndSsi: 1 }), [70, 0, 0]);
  s.household.homeValue = 350001;
  assert.deepEqual(claims(s, facts), [0, 0, 0]);
  a.age = 67;
  assert.deepEqual(claims(s, facts), [0, 0, svr]);
  s.household.homeValue = 350000;
  assert.deepEqual(claims(s, facts), [0, pt, 0]);
  assert.deepEqual(claims(s, { ...facts, otherClaimFiled: "K-40SVR" }), [0, 0, svr]);
  assert.deepEqual(claims(s, { ...facts, otherClaimFiled: "K-40PT", refundAdvance: 100 }), [0, pt - 100, 0]);
  a.grossAnnualWages = 59436;
  assert.deepEqual(claims(s, facts), [0, 0, svr]);
  assert.deepEqual(claims(s, { ...facts, svrOtherKansasAgi: 1 }), [0, 0, 0]);
  assert.deepEqual(claims(s, { ...facts, svrBaseYear: { value: 350001, tax: 2600 } }), [0, 0, 0]);
  assert.deepEqual(claims(s, { ...facts, svrBaseYear: { value: 350000, tax: 3000 } }), [0, 0, flat]);
  assert.deepEqual(claims(s, { ...facts, svrBaseYear: false }), [0, 0, 0]);
  assert.deepEqual(claims(s, { ...facts, refundAdvance: 200 }), [0, 0, 200]);
  gap(s, "svrBaseYear");
  a.grossAnnualWages++;
  assert.deepEqual(claims(s, {}), [0, 0, 0]);
});
test("KS relief and unclassified pension together exceed the annual limit", () => {
  const s = owner(67, 50000, 15);
  const a = s.filingUnit.adults[0];
  a.annualQualifyingPension = 100;
  gap(s, "annualQualifyingPension");
  a.ksPension = "ordinary";
  assert.equal(result(s).tax("property"), 15);
  delete a.ksPension;
  const o = s.homeOverrides;
  assert.ok(o);
  o.annualPropertyBill = 0;
  assert.equal(result(s).tax("property"), 0);
});
test("KS independent election", () => {
  const s = owner(65, 80000);
  s.household.annualMortgageInterest = 2000;
  const r = result(s);
  assert.equal(r.income.elections.federal, "standard");
  assert.equal(r.income.elections.state, "itemized");
  assert.equal(base(s).deduction, 5000);
  s.filingUnit.adults[0].ksPension = "military";
  s.filingUnit.adults[0].annualQualifyingPension = 20000;
  s.household.annualUnreimbursedMedical = 10000;
  assert.equal(base(s).deduction, 7500);
});
test("NE larger deduction and cap", () => {
  const s = wages("US-NE", 20000, 70);
  assert.equal(result(s).tax("state-income"), 0);
  assert.equal(result(s).credit("ne-federal-liability-cap"), 100);
  const input = filed(s);
  const itemized = {
    ...input,
    elections: { federal: "itemized-income-tax" as const, state: "standard" as const },
    federal: { ...input.federal, lines: { ...input.federal.lines, deduction: 12000 } },
  };
  const standard = calculateStateBase(itemized, { itemizedIncomeOrSalesTax: 1500 });
  assert.equal(standard.status, "complete");
  assert.equal(standard.value[0].deduction, 10900);
  const sales = { ...itemized, elections: { federal: "itemized-sales-tax" as const, state: "itemized" as const } };
  const elected = calculateStateBase(sales, { itemizedIncomeOrSalesTax: 1500 });
  assert.equal(elected.status, "complete");
  assert.equal(elected.value[0].deduction, 12000);
  assert.equal(
    calculateStateBase({ ...sales, elections: itemized.elections }, { itemizedIncomeOrSalesTax: 500 }).status,
    "incomplete",
  );
  assert.equal(
    calculateStateBase({ ...input, elections: { ...input.elections, state: "itemized" } }).status,
    "incomplete",
  );
});
test("NE homestead and college payment", () => {
  const s = household("US-NE", {
    wages: [80000],
    adultAge: 66,
    tenure: "owner",
    overrides: { annualPropertyBill: 3000, propertyReliefAlreadyIncluded: false, nePtcQualifiedPaid: 52 },
  });
  const a = s.filingUnit.adults[0];
  const o = s.homeOverrides;
  assert.ok(o);
  a.januaryFirstBirthday = true;
  // This test varies the homestead ceiling. Keep both boundary probes on its private column.
  const fixture = data(s);
  fixture.jurisdictions = structuredClone(fixture.jurisdictions);
  const credit = () => complete(s, fixture).credit("ne-community-college-credit");
  gap(s, "annualPropertyBill");
  o.propertyReliefAlreadyIncluded = true;
  assert.equal(credit(), 52);
  o.propertyReliefAlreadyIncluded = false;
  a.age = 67;
  gap(s, "annualPropertyBill");
  o.annualPropertyBill = 15;
  assert.equal(credit(), 52);
  a.annualQualifyingPension = 100;
  gap(s, "annualQualifyingPension");
  delete a.annualQualifyingPension;
  o.annualPropertyBill = 3000;
  o.propertyReliefAlreadyIncluded = true;
  for (const paid of golden["US-NE"].ptc) {
    o.nePtcQualifiedPaid = paid;
    assert.equal(credit(), paid);
  }
  delete o.nePtcQualifiedPaid;
  gap(s, "nePtcQualifiedPaid");
  s.seniorResidence = "launch-2026";
  delete o.annualPropertyBill;
  delete o.propertyReliefAlreadyIncluded;
  assert.equal(credit(), 52);
  const programs = fixture.jurisdictions[0].housingCredits;
  assert.equal(programs.status, "available");
  const ceiling = programs.programs[0].params["single-no-relief-from"];
  assert.ok(typeof ceiling === "object" && "value" in ceiling);
  assert.equal(ceiling.value, 52901);
  const joint = programs.programs[0].params["joint-no-relief-from"];
  assert.ok(typeof joint === "object" && "value" in joint);
  assert.equal(joint.value, 62801);
  const previous = ceiling.value;
  try {
    ceiling.value = 70000;
    assert.equal(credit(), 52);
    ceiling.value = 70001;
    gap(s, "annualPropertyBill", fixture);
  } finally {
    ceiling.value = previous;
  }
});

function filedCredits(s: UsScenario, claim?: KansasClaim) {
  const { bar, income } = result(s);
  const input = filed(s);
  const base = income.stateReturn.bases[0];
  const schedule = calculateStateSchedule({ ...input, base });
  assert.equal(schedule.status, "complete");
  return createStateCreditCalculator({ federalData: year.federal })({
    ...input,
    base,
    schedule: schedule.value,
    jurisdictionInputs: { ...bar.inputs, ksHomestead: claim },
  });
}

for (const code of ["US-KS", "US-NE"] as const) {
  const key = code === "US-KS" ? "ksPension" : "nePension";
  const portion = code === "US-KS" ? "ksExemptPension" : "neExemptPension";
  test(`${code} edited launch pension and mixed filed amount`, () => {
    const s = wages(code, 100000, 70);
    s.seniorResidence = "launch-2026";
    const a = s.filingUnit.adults[0];
    a.annualQualifyingPension = 20000;
    a[key] = "ordinary";
    const field = fieldsFor("Retirement", s, viewSchema.parse({})).find(f => f.id === "annualQualifyingPension-1");
    assert.ok(field?.set);
    field.set("30000");
    assert.equal(a[key], undefined);
    gap(s, "annualQualifyingPension");
    a[key] = "ordinary";
    const input = filed(s);
    delete a[key];
    assert.equal(calculateStateBase(input).status, "incomplete");
    a[portion] = 10000;
    assert.equal(result(restore(s)).bar.tax.netYearlyTax, fix[code].mixed);
    const checked = calculateStateBase(input);
    assert.equal(checked.status, "complete");
    assert.equal(checked.value[0].subtractions, 10000);
    a[portion] = 30001;
    assert.throws(() => restore(s));
    field.set("28000");
    assert.equal(a[portion], undefined);
    const joint = wages(code, 100000, 70, 0);
    joint.seniorResidence = "launch-2026";
    Object.assign(joint.filingUnit.adults[0], { annualQualifyingPension: 20000, [key]: "ordinary" });
    joint.filingUnit.adults[1].annualQualifyingPension = 12000;
    gap(joint, "annualQualifyingPension");
  });
  test(`${code} saved blank class cannot inherit parcel or filed private default`, () => {
    const s = wages(code, 100000, 70);
    const a = s.filingUnit.adults[0];
    s.seniorResidence = "launch-2026";
    a.annualQualifyingPension = 30000;
    a[key] = "ordinary";
    const input = filed(s);
    delete a[key];
    gap(s, "annualQualifyingPension");
    assert.equal(
      calculateStateBase({
        ...input,
        jurisdictionInputs: { ...input.jurisdictionInputs, ordinaryPrivatePension: true },
      }).status,
      "incomplete",
    );
  });
}
const ksFix = fix["US-KS"];
const neFix = fix["US-NE"];
const roll = { value: 200000, tax: 2600 };
function ksReturn(s: UsScenario, claim: KansasClaim) {
  return calculateHousehold(s, data(s), { ksHomestead: { year: 2026, claim } }).results[0];
}
function savedClaim(s: UsScenario, claim: KansasClaim) {
  assert.ok(s.homeOverrides);
  return restore({ ...s, homeOverrides: { ...s.homeOverrides, ksHomestead: claim } });
}
for (const route of ["veteran", "survivor"] as const) {
  test(`KS SVR ${route} election, filed and restored`, () => {
    const s = owner(66, 55000);
    const claim = { svrBaseYear: roll, eligibleGeneralPropertyTax: 3000, svrQualification: route };
    const saved = savedClaim(s, claim);
    assert.equal(result(saved).bar.tax.netYearlyTax, ksFix.veteran);
    for (const facts of [claim, { ...claim, otherClaimFiled: "K-40SVR" as const }]) {
      assert.equal(ksReturn(s, facts).tax.netYearlyTax, ksFix.veteran);
      const checked = filedCredits(saved, facts);
      assert.equal(checked.status, "complete");
      assert.equal(checked.value.returnLines["credit:ks-svr-deferred:applied"], 400);
    }
    s.filingUnit.adults[0].age = 54;
    assert.deepEqual(claims(s, claim), [0, 0, 400]);
  });
}
test("KS unknown SVR route, special assessments and known flat bill", () => {
  const s = owner(66, 55000);
  const claim = { svrBaseYear: roll, eligibleGeneralPropertyTax: 3000 };
  assert.match(JSON.stringify(ksReturn(s, claim).incomeTax), /veteran or surviving spouse/);
  gap(savedClaim(s, claim), "svrQualification");
  const known = savedClaim(s, { ...claim, svrQualification: "none" });
  assert.equal(filedCredits(known, claim).status, "incomplete");
  assert.equal(result(known).bar.tax.netYearlyTax, 12885.5);
  assert.equal(ksReturn(s, { ...claim, eligibleGeneralPropertyTax: 2600 }).tax.netYearlyTax, 12885.5);
});
test("KS general tax excludes specials on SVR line 7", () => {
  const s = owner(67, 50000);
  const claim = { svrBaseYear: roll };
  const known = { ...claim, eligibleGeneralPropertyTax: 2700 };
  assert.match(JSON.stringify(ksReturn(s, claim).incomeTax), /eligibleGeneralPropertyTax/);
  gap(savedClaim(s, claim), "eligibleGeneralPropertyTax");
  const saved = savedClaim(s, known);
  assert.equal(result(saved).bar.tax.netYearlyTax, ksFix.special);
  assert.equal(filedCredits(saved, claim).status, "incomplete");
  const checked = filedCredits(saved, known);
  assert.equal(checked.status, "complete");
  assert.equal(checked.value.returnLines["credit:ks-svr-deferred:applied"], 100);
  assert.equal(ksReturn(s, { svrBaseYear: { ...roll, tax: 3000 } }).tax.netYearlyTax, 11624);
});
test("KS SVR ceiling fixes the award before qualification, even with repayment", () => {
  for (const age of [54, 66, 67]) {
    const s = owner(age, 80000);
    const claim = { otherClaimFiled: "K-40SVR" as const, refundAdvance: 0 };
    const saved = savedClaim(s, claim);
    assert.equal(ksReturn(s, claim).tax.netYearlyTax, result(s).bar.tax.netYearlyTax);
    assert.equal(result(saved).bar.tax.netYearlyTax, result(s).bar.tax.netYearlyTax);
    if (age === 66) assert.equal(result(saved).bar.tax.netYearlyTax, ksFix.over);
    const checked = filedCredits(s, claim);
    assert.equal(checked.status, "complete");
    assert.equal(checked.value.returnLines["credit:ks-svr-deferred:applied"], 0);
    assert.equal(ksReturn(s, { ...claim, refundAdvance: 200 }).tax.netYearlyTax, result(s).bar.tax.netYearlyTax);
  }
});
test("KS timely payment assumption at the annual limit", () => {
  const s = owner(66, 25000, 20);
  assert.equal(result(restore(s)).bar.tax.netYearlyTax, ksFix.timely);
  assert.equal(ksReturn(s, { timelyPaidTax: 0 }).tax.netYearlyTax, 2610.5);
  assert.match(JSON.stringify(filedCredits(s)), /timely/i);
  assert.match(fieldsFor("Home", s, viewSchema.parse({})).find(f => f.id === "relief")?.hint ?? "", /timely/);
});

function neOwner(bill: number, paid = 0) {
  return household("US-NE", {
    tenure: "owner",
    wages: [80000],
    adultAge: 66,
    overrides: { annualPropertyBill: bill, propertyReliefAlreadyIncluded: false, nePtcQualifiedPaid: paid },
  });
}
for (const [gross, net, total] of [
  [1000, 0, neFix.full],
  [3000, 1500, neFix.half],
]) {
  test(`NE current assessment paid in December, gross ${gross}`, () => {
    const s = neOwner(gross);
    gap(s, "annualPropertyBill");
    const o = s.homeOverrides;
    assert.ok(o);
    o.annualPropertyBill = net;
    o.propertyReliefAlreadyIncluded = true;
    assert.equal(result(restore(s)).bar.tax.netYearlyTax, total);
    const input = filed(s);
    input.jurisdictionInputs.annualOwnerTax = {
      status: "available",
      origin: "User-entered",
      unit: "USD/year",
      estimated: false,
      value: gross,
    };
    input.jurisdictionInputs.propertyReliefAlreadyIncluded = false;
    assert.equal(calculateStateBase(input).status, "incomplete");
    s.filingUnit.adults[0].age = 65;
    o.annualPropertyBill = gross;
    o.propertyReliefAlreadyIncluded = false;
    assert.equal(result(s).tax("property"), gross);
  });
}
test("NE Schedule I line 39, per-person service and payment", () => {
  const s = wages("US-NE", 80000, 70);
  const a = s.filingUnit.adults[0];
  Object.assign(a, {
    annualQualifyingPension: 20000,
    nePension: "ordinary",
    annualHealthPremium: 2000,
    healthPremiumTreatment: "after-tax",
  });
  gap(s, "neRetiredPublicSafety");
  a.neRetiredPublicSafety = true;
  a.neEligibleHealthPremium = 2000;
  assert.equal(result(restore(s)).bar.tax.netYearlyTax, neFix.officer);
  const input = filed(s);
  const checked = calculateStateBase(input);
  assert.equal(checked.status, "complete");
  assert.equal(checked.value[0].taxableIncome, 87100);
  delete a.neRetiredPublicSafety;
  assert.equal(calculateStateBase(input).status, "incomplete");
  a.neRetiredPublicSafety = false;
  assert.equal(result(restore(s)).bar.tax.netYearlyTax, 21432);
  a.neRetiredPublicSafety = true;
  a.healthPremiumTreatment = "section125";
  assert.equal(base(s).subtractions, 0);
  a.healthPremiumTreatment = "after-tax";
  a.age = 59;
  a.januaryFirstBirthday = true;
  assert.equal(base(s).subtractions, 0);
  a.age = 60;
  assert.equal(base(s).subtractions, 2000);
  const j = wages("US-NE", 80000, 62, 30000);
  const [x, y] = j.filingUnit.adults;
  Object.assign(x, { annualHealthPremium: 1000, healthPremiumTreatment: "after-tax", neRetiredPublicSafety: false });
  Object.assign(y, {
    annualHealthPremium: 2000,
    healthPremiumTreatment: "after-tax",
    neRetiredPublicSafety: true,
    neEligibleHealthPremium: 2000,
  });
  assert.equal(base(j).subtractions, 2000);
  j.filingUnit.adults.reverse();
  assert.equal(base(j).subtractions, 2000);
});
test("NE payment does not replace launch parcel", () => {
  const s = household("US-NE", { wages: [80000], adultAge: 70, tenure: "owner" });
  s.seniorResidence = "launch-2026";
  const o = s.homeOverrides;
  assert.ok(o);
  for (const paid of [52, 0, 150]) {
    o.nePtcQualifiedPaid = paid;
    const saved = restore(s);
    const r = result(saved);
    assert.equal(r.bar.inputs.seniorLaunchParcel, true);
    assert.equal(r.bar.tax.netYearlyTax?.toFixed(2), (neFix.launch + 52 - paid).toFixed(2));
    const checked = filedCredits(saved);
    assert.equal(checked.status, "complete");
    assert.equal(checked.value.returnLines["credit:ne-community-college-credit:applied"], paid);
  }
  s.household.homeValue = 40000;
  gap(s, "annualPropertyBill");
});
test("NE former owner keeps PTC on moving to rent", () => {
  const s = neOwner(0, 52);
  fieldsFor("Home", s, viewSchema.parse({}))
    .find(f => f.id === "tenure")
    ?.set?.("renter");
  assert.equal(s.homeOverrides?.nePtcQualifiedPaid, 52);
  assert.ok(fieldsFor("Home", s, viewSchema.parse({})).some(f => f.id === "nePtcQualifiedPaid"));
  const saved = restore(s);
  assert.equal(result(saved).bar.tax.netYearlyTax, neFix.former);
  const checked = filedCredits(saved);
  assert.equal(checked.status, "complete");
  assert.equal(checked.value.returnLines["credit:ne-community-college-credit:applied"], 52);
});
test("NE joint prior-income threshold and small gross bill disclosure", () => {
  const residence = seniorResidenceExample("US-NE");
  assert.ok(residence);
  const prior = residence.priorRefundIncome;
  try {
    residence.priorRefundIncome = 55000;
    for (const joint of [false, true]) {
      const s = household("US-NE", {
        tenure: "owner",
        adultAge: 70,
        wages: joint ? [80000, 0] : [80000],
        status: joint ? "married-filing-jointly" : "single",
      });
      s.seniorResidence = "launch-2026";
      if (joint) gap(s, "annualPropertyBill");
      else assert.equal(result(s).bar.inputs.seniorLaunchParcel, true);
    }
  } finally {
    residence.priorRefundIncome = prior;
  }
  const small = neOwner(15);
  assert.equal(result(restore(small)).bar.tax.netYearlyTax, 15873);
  assert.match(fieldsFor("Home", small, viewSchema.parse({})).find(f => f.id === "relief")?.hint ?? "", /gross.*paid/);
});

test("NE underage gross bill cannot combine with an immaterial pension", () => {
  const s = neOwner(15);
  const a = s.filingUnit.adults[0];
  a.age = 65;
  a.annualQualifyingPension = 100;
  assert.equal(result(restore(s)).tax("property"), 15);
  assert.equal(calculateStateBase(filed(s)).status, "complete");
});
test("NE filed after-tax premium without a duplicate adult treatment", () => {
  const s = wages("US-NE", 80000, 70);
  const a = s.filingUnit.adults[0];
  Object.assign(a, {
    annualHealthPremium: 2000,
    healthPremiumTreatment: "after-tax",
    neRetiredPublicSafety: true,
    neEligibleHealthPremium: 2000,
  });
  const input = filed(s);
  delete a.healthPremiumTreatment;
  delete a.annualHealthPremium;
  delete a.neRetiredPublicSafety;
  assert.equal(calculateStateBase(input).status, "incomplete");
  a.neRetiredPublicSafety = true;
  const result = calculateStateBase(input);
  assert.equal(result.status, "complete");
  assert.equal(result.value[0].subtractions, 2000);
});
test("KS age route never substitutes for a missing special route on a filed base", () => {
  const s = owner(60, 55000);
  const facts = { svrBaseYear: roll, eligibleGeneralPropertyTax: 3000 };
  gap(savedClaim(s, facts), "svrQualification");
  assert.deepEqual(claims(s, { ...facts, svrQualification: "veteran" }), [0, 0, 400]);
});

test("KS senior K-40H also excludes specials before the PT age", () => {
  const s = owner(65, 6000);
  const facts = { federalEitcReceived: 0 };
  const known = savedClaim(s, { ...facts, eligibleGeneralPropertyTax: 400 });
  gap(savedClaim(s, facts), "eligibleGeneralPropertyTax");
  assert.equal(filedCredits(known, facts).status, "incomplete");
  assert.deepEqual(claims(s, { ...facts, eligibleGeneralPropertyTax: 400 }), [400, 0, 0]);
});
test("KS non-age evidence before the SVR age cannot certify the claim", () => {
  const s = owner(66, 55000);
  const facts = { disabilityVeteranOrSurvivorQualification: true, eligibleGeneralPropertyTax: 3000 };
  gap(savedClaim(s, facts), "svrQualification");
  const noClaim = savedClaim(s, { ...facts, svrQualification: "none" });
  assert.equal(result(noClaim).bar.tax.netYearlyTax, 12885.5);
  assert.equal(filedCredits(noClaim, facts).status, "incomplete");
});

const pendingRoute = {
  disabilityVeteranOrSurvivorQualification: true,
  eligibleGeneralPropertyTax: 3000,
  refundAdvance: 0,
};
const street = { svrBaseYear: roll, eligibleGeneralPropertyTax: 2700, refundAdvance: 0 };
function itemizerNE(bill: number, net = false) {
  return household("US-NE", {
    wages: [200000],
    tenure: "owner",
    adultAge: 66,
    entries: { annualMortgageInterest: 40000 },
    overrides: { annualPropertyBill: bill, propertyReliefAlreadyIncluded: net, nePtcQualifiedPaid: 0 },
  });
}
function officerNE() {
  const s = wages("US-NE", 80000, 70);
  Object.assign(s.filingUnit.adults[0], {
    annualQualifyingPension: 20000,
    nePension: "ordinary",
    annualHealthPremium: 5000,
    healthPremiumTreatment: "after-tax",
    neRetiredPublicSafety: true,
    neEligibleHealthPremium: 2000,
  });
  return s;
}
for (const path of ["household", "saved", "filed"] as const) {
  test(`KS younger K-40H qualification keeps SVR open, ${path}`, () => {
    const s = owner(60, 55000);
    const none = savedClaim(s, { ...pendingRoute, svrQualification: "none" });
    assert.equal(result(none).bar.tax.netYearlyTax, finalReview.KS.ordinary);
    if (path === "household") assert.match(JSON.stringify(ksReturn(s, pendingRoute).incomeTax), /svrQualification/);
    if (path === "saved") gap(savedClaim(s, pendingRoute), "svrQualification");
    if (path === "filed") assert.equal(filedCredits(none, pendingRoute).status, "incomplete");
    for (const svrQualification of ["survivor", "veteran"] as const) {
      const claim = { ...pendingRoute, svrQualification, svrBaseYear: roll };
      if (path === "filed") {
        const c = filedCredits(none, claim);
        assert.equal(c.status, "complete");
        assert.equal(c.value.returnLines["credit:ks-svr-deferred:applied"], 400);
      } else {
        const bar = path === "saved" ? result(savedClaim(s, claim)).bar : ksReturn(s, claim);
        assert.equal(bar.tax.netYearlyTax, finalReview.KS.younger);
      }
    }
  });
  test(`KS street construction in neither itemization, ${path}`, () => {
    const s = owner(67, 50000);
    s.household.annualMortgageInterest = 24000;
    if (path === "filed") {
      const b = calculateStateBase(filed(savedClaim(s, street)));
      assert.equal(b.status, "complete");
      assert.equal(b.value[0].deduction, 26700);
    } else {
      const bar = path === "saved" ? result(savedClaim(s, street)).bar : ksReturn(s, street);
      assert.equal(bar.tax.netYearlyTax, finalReview.KS.itemized);
      assert.equal(bar.incomeTax.status, "complete");
      assert.equal(bar.incomeTax.value.federal.allowedSalt, 3435);
      assert.equal(bar.incomeTax.value.stateTaxes[0].returnLines["credit:ks-svr-deferred:applied"], 100);
    }
  });
  test(`NE itemizer can use gross after Form 458 comparison, ${path}`, () => {
    if (path === "filed") {
      const input = filed(itemizerNE(17, true));
      input.jurisdictionInputs.propertyReliefAlreadyIncluded = false;
      const b = calculateStateBase(input, { itemizedIncomeOrSalesTax: 6802, federalData: year.federal });
      assert.equal(b.status, "complete");
      assert.equal(b.value[0].deduction, 40017);
    } else {
      const s = itemizerNE(17);
      const r = result(path === "saved" ? restore(s) : s);
      assert.equal(r.bar.tax.netYearlyTax?.toFixed(2), finalReview.NE.gross.toFixed(2));
      assert.deepEqual(r.income.elections, { federal: "itemized-income-tax", state: "itemized" });
    }
  });
  test(`NE only remaining eligible premiums on line 39, ${path}`, () => {
    const s = officerNE();
    if (path === "filed") {
      const input = filed(s);
      const b = calculateStateBase(input);
      assert.equal(b.status, "complete");
      assert.equal(b.value[0].subtractions, 2000);
      delete s.filingUnit.adults[0].neEligibleHealthPremium;
      assert.equal(calculateStateBase(input).status, "incomplete");
    } else {
      const r = result(path === "saved" ? restore(s) : s);
      assert.equal(r.bar.tax.netYearlyTax, finalReview.NE.officer);
      delete s.filingUnit.adults[0].neEligibleHealthPremium;
      gap(s, "neEligibleHealthPremium");
    }
  });
}

test("NE signed spread includes interior deductions, both endpoints and combined uncertainties", () => {
  const amounts = Array.from({ length: 18 }, (_, i) =>
    Number(result(itemizerNE(i, true)).bar.tax.netYearlyTax?.toFixed(2)),
  );
  assert.deepEqual([Math.min(...amounts), Math.max(...amounts)], [finalReview.NE.net, finalReview.NE.gross]);
  gap(itemizerNE(25), "annualPropertyBill");
  const s = itemizerNE(17);
  s.filingUnit.adults[0].annualQualifyingPension = 200;
  gap(s, "annualPropertyBill");
});

test("KS saved non-age evidence only needs resolving when the claim can change", () => {
  for (const age of [54, 60, 64, 66]) {
    const s = owner(age, 55000);
    gap(savedClaim(s, pendingRoute), "svrQualification");
    const known = savedClaim(s, { ...pendingRoute, svrBaseYear: false });
    assert.equal(filedCredits(known, { ...pendingRoute, svrBaseYear: false }).status, "complete");
    const noIncrease = { ...pendingRoute, svrBaseYear: { ...roll, tax: 3000 } };
    assert.equal(ksReturn(s, noIncrease).tax.netYearlyTax, result(known).bar.tax.netYearlyTax);
    const saved = savedClaim(s, { ...pendingRoute, svrBaseYear: roll });
    fieldsFor("Home", saved, viewSchema.parse({}))
      .find(f => f.id === "svrQualification")
      ?.set?.("veteran");
    assert.equal(result(restore(saved)).credit("ks-svr-deferred"), 400);
  }
});

test("KS deductible maintenance, advance and bill edits stay separate from general tax", () => {
  const s = owner(67, 50000);
  s.household.annualMortgageInterest = 24000;
  const advanced = { ...street, refundAdvance: 200 };
  for (const net of [false, true]) {
    const o = s.homeOverrides;
    assert.ok(o);
    o.annualPropertyBill = net ? 2800 : 3000;
    o.propertyReliefAlreadyIncluded = net;
    const paid = savedClaim(s, advanced);
    assert.equal(result(paid).tax("property"), 2800);
    assert.equal(base(paid).deduction, 26500);
    const fields = fieldsFor("Home", paid, viewSchema.parse({}));
    fields.find(f => f.id === "deductiblePropertyTaxPaid")?.set?.("2600");
    const maintenance = restore(paid);
    const r = result(maintenance);
    assert.equal(r.income.stateReturn.bases[0].deduction, 26600);
    assert.equal(r.income.federal.allowedSalt, 2600 + r.income.stateTaxes[0].returnLines.incomeTaxAfterCredits);
    const lines = r.income.stateTaxes[0].returnLines;
    assert.equal(lines["credit:ks-svr-deferred:entitlement"], 100);
    assert.equal(lines["credit:ks-svr-deferred:repayment"], 100);
    assert.equal(r.credit("ks-svr-deferred"), 0);
    const b = calculateStateBase(filed(maintenance));
    assert.equal(b.status, "complete");
    assert.equal(b.value[0].deduction, 26600);
    fields.find(f => f.id === "annualPropertyBill")?.set?.("3200");
    assert.equal(paid.homeOverrides?.ksHomestead?.eligibleGeneralPropertyTax, undefined);
    assert.equal(paid.homeOverrides?.ksHomestead?.deductiblePropertyTaxPaid, undefined);
  }
  const independent = owner(67, 50000);
  independent.household.annualMortgageInterest = 4000;
  const r = result(savedClaim(independent, street));
  assert.deepEqual(r.income.elections, { federal: "standard", state: "itemized" });
  assert.equal(r.income.stateReturn.bases[0].deduction, 6700);
});

test("NE Form 458 itemization threshold and filed SALT confirmation", () => {
  assert.equal(result(itemizerNE(20)).bar.tax.netYearlyTax?.toFixed(2), "50521.72");
  gap(itemizerNE(21), "annualPropertyBill");
  const input = filed(itemizerNE(17, true));
  input.jurisdictionInputs.propertyReliefAlreadyIncluded = false;
  assert.equal(calculateStateBase(input, { itemizedIncomeOrSalesTax: 6801 }).status, "incomplete");
  const capped = { ...input.federal.lines, additionalLines: { ...input.federal.lines.additionalLines, saltCap: 6819 } };
  assert.equal(
    calculateStateBase({ ...input, federal: { pass: "final", lines: capped } }, { itemizedIncomeOrSalesTax: 6802 })
      .status,
    "incomplete",
  );
});

test("NE premium entry, zero, overstatement and itemized medical expenses", () => {
  const s = officerNE();
  const a = s.filingUnit.adults[0];
  delete a.neEligibleHealthPremium;
  const field = fieldsFor("Retirement", s, viewSchema.parse({})).find(f => f.id === "neEligibleHealthPremium-1");
  assert.ok(field?.set);
  field.set("0");
  assert.equal(result(restore(s)).bar.tax.netYearlyTax, 21432);
  field.set("5001");
  assert.throws(() => restore(s), /Eligible premiums/);
  field.set("2000");
  s.household.annualUnreimbursedMedical = 30000;
  const r = result(restore(s));
  assert.equal(r.income.federal.additionalLines.medicalDeduction, 24500);
  assert.equal(r.income.stateReturn.bases[0].subtractions, 2000);
  fieldsFor("Household", s, viewSchema.parse({}))
    .find(f => f.id === "premium-1")
    ?.set?.("6000");
  assert.equal(a.neEligibleHealthPremium, undefined);
  gap(s, "neEligibleHealthPremium");
  a.annualHealthPremium = 100;
  s.household.annualUnreimbursedMedical = 0;
  assert.equal(base(restore(s)).subtractions, 0);
});
