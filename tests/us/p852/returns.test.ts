import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import type { KansasClaim } from "../../../src/us/engine/state/ks/homestead.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { complete, household, year } from "../p414-midwest/production.ts";
import golden from "./returns.json" with { type: "json" };

type Home = keyof typeof golden;
const profiles = loadProfiles(2026).profiles;
const data = (s: UsScenario) => ({ ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) });
const result = (s: UsScenario) => complete(s, data(s));
const base = (s: UsScenario) => result(s).income.stateReturn.bases[0];
const restore = (s: UsScenario) => parseScenario(JSON.parse(JSON.stringify(s)));
function gap(s: UsScenario, path: string) {
  const bar = calculateHousehold(restore(s), data(s)).results[0];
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
  const facts = { federalEitcReceived: 0, disabilityVeteranOrSurvivorQualification: true };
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
  const facts = { federalEitcReceived: 0, timelyPaidTax: 2002, svrBaseYear: { value: 350000, tax: 2600 } };
  assert.deepEqual(claims(s, facts), [70, 0, 0]);
  a.age = 66;
  assert.deepEqual(claims(s, facts), [0, pt, 0]);
  const special = calculateHousehold(s, data(s), {
    ksHomestead: { year: 2026, claim: { ...facts, otherClaimFiled: "K-40SVR" } },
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
  const credit = () => result(s).credit("ne-community-college-credit");
  assert.equal(credit(), 52);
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
  const programs = data(s).jurisdictions[0].housingCredits;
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
    gap(s, "annualPropertyBill");
  } finally {
    ceiling.value = previous;
  }
});
