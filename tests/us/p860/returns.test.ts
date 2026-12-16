import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase, stateBaseCandidates } from "../../../src/us/engine/state/base/index.ts";
import { njPensionLimit, njRetirement } from "../../../src/us/engine/state/base/regions/ne/new-jersey.ts";
import { njExample, njPayments } from "../../../src/us/engine/state/credits/regions/ne/new-jersey.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { complete as covered, inputFor } from "../p6a-ne/helpers.ts";
import { complete, household, year } from "../p414-midwest/production.ts";
import g from "./returns.json" with { type: "json" };

const profiles = loadProfiles(2026).profiles;
const code = "US-NJ";
const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === code) };
const nj = data.jurisdictions[0];
const joint = "married-filing-jointly";
const result = (s: UsScenario) => complete(s, data);
const base = (s: UsScenario) => result(s).income.stateReturn.bases[0];
function gap(s: UsScenario, path: RegExp) {
  const bar = calculateHousehold(s, data).results[0];
  assert.equal(bar.tax.eligibleForRanking, false);
  assert.match(JSON.stringify(bar.tax.gaps), path);
}
function personal(wages: number[], age = 65) {
  const s = household(code, {
    wages,
    adultAge: age,
    status: wages.length === 2 ? joint : "single",
    entries: { monthlyQualifyingRent: 0 },
  });
  s.filingUnit.njSpecialExclusion = false;
  s.filingUnit.njPropertyPayments = 0;
  return s;
}
function filed(s: UsScenario, preliminary = false) {
  const fixture = inputFor({
    jurisdiction: code,
    wages: s.filingUnit.adults.map(a => a.grossAnnualWages),
    status: s.filingUnit.filingStatus,
    tenure: s.tenure,
    rent: (s.household.monthlyQualifyingRent ?? 0) * 12,
    preliminary,
  });
  return { ...fixture, data: nj, filingUnit: s.filingUnit };
}

for (const [name, expected] of Object.entries(g.launch)) {
  const profile = profiles.find(p => p.id === name);
  assert.ok(profile);
  for (const tenure of ["owner", "renter"] as const)
    test(`US-NJ ${name} ${tenure} signed return`, () => {
      const s = profileScenario(profile, tenure, code);
      const owner = tenure === "owner";
      for (let i = 0; i < s.filingUnit.adults.length; i++) {
        const r = result(s);
        const b = r.income.stateReturn.bases[0];
        assert.equal(b.adjustedGrossIncome, expected[0]);
        assert.equal(r.income.elections.federal, "standard");
        assert.equal(r.tax("property"), owner ? 9000 : 0);
        assert.equal(r.credit("nj-anchor-prior-year-proxy"), owner ? 1500 : 700);
        assert.equal(r.credit("nj-senior-property-programs"), owner ? 2187.5 : 0);
        assert.equal(r.credit("nj-property-tax-election"), name.endsWith("retired") ? 50 : 0);
        if (expected[0]) assert.equal(b.returnLines.propertyTaxDeduction, g.worksheetH[owner ? 2 : 3]);
        assert.ok(Math.abs(r.income.stateTaxes[0].netIncomeTax - expected[owner ? 1 : 2]) < 1e-7);
        assert.equal(Number(r.bar.tax.netYearlyTax?.toFixed(2)), expected[owner ? 3 : 4]);
        s.filingUnit.adults.reverse();
      }
    });
}

test("NJ age and blind boxes", () => {
  const s = personal([50000], 64);
  const a = s.filingUnit.adults[0];
  for (const januaryFirstBirthday of [true, false]) {
    a.januaryFirstBirthday = januaryFirstBirthday;
    assert.equal(base(s).exemptions, g.boxes[0]);
    a.legallyBlind = true;
    assert.equal(base(s).exemptions, g.boxes[1]);
    a.legallyBlind = false;
  }
  a.age = 65;
  assert.equal(base(s).exemptions, g.boxes[1]);
  a.legallyBlind = true;
  assert.equal(base(s).exemptions, g.boxes[2]);
  assert.equal(result(s).income.elections.federal, "standard");
});
test("NJ joint itemizer in both orders", () => {
  const s = personal([90000, 0], 40);
  s.tenure = "owner";
  s.household = { annualMortgageInterest: 40000, annualMiles: 0, annualTaxableSpending: 0 };
  s.homeOverrides = { home: code, year: 2026, annualPropertyBill: 8000, propertyReliefAlreadyIncluded: true };
  Object.assign(s.filingUnit, { njWorksheetH: 5000, njPropertyPayments: 1000 });
  const [earner, b] = s.filingUnit.adults;
  Object.assign(b, { age: 65, legallyBlind: true });
  for (let i = 0; i < 2; i++) {
    const r = result(s);
    assert.equal(r.income.elections.federal, "itemized-income-tax");
    assert.equal(r.income.elections.state, "no-deduction");
    assert.equal(r.income.stateReturn.bases[0].taxableIncome, 81000);
    assert.equal(r.income.federal.additionalLines.schedule1Line8z, g.claims[0]);
    assert.equal(r.line("priorYearPropertyTaxRefund"), g.claims[0]);
    Object.assign(earner, { age: 65, legallyBlind: true });
    assert.equal(base(s).exemptions, g.boxes[3]);
    Object.assign(earner, { age: 40, legallyBlind: false });
    s.filingUnit.adults.reverse();
  }
});
test("NJ claimable filer", () => {
  for (const index of [0, 1]) {
    const s = personal([80000, 0]);
    s.filingUnit.adults[index].claimableAsDependent = true;
    gap(s, /dependent/i);
    for (const calc of [calculateStateBase, stateBaseCandidates]) {
      const r = calc(filed(s));
      assert.equal(r.status, "incomplete");
      assert.equal(r.gaps[0].path, "claimableAsDependent");
    }
  }
});
test("NJ pension tiers", () => {
  const set = nj.incomeTax.base;
  assert.equal(set.status, "available");
  const p = set.programs[0].params;
  for (const status of Object.keys(g.pension) as (keyof typeof g.pension)[]) {
    assert.deepEqual(
      [100000, 100001, 125000, 125001, 150000, 150001].map(gross =>
        njPensionLimit(p, status, gross, gross === 100000 ? 100000 : 20004),
      ),
      g.pension[status],
    );
  }
});
test("NJ recipient limits and benefits", () => {
  const s = personal([109000, 0], 61);
  const [a, b] = s.filingUnit.adults;
  Object.assign(a, { age: 64, annualQualifyingPension: 10000, njTaxablePension: 10000 });
  Object.assign(b, { januaryFirstBirthday: true, annualQualifyingPension: 8000, njTaxablePension: 8000 });
  for (let i = 0; i < 2; i++) {
    assert.equal(base(s).returnLines.pensionExclusion, g.spouses[0]);
    b.legallyBlind = true;
    assert.equal(base(s).returnLines.pensionExclusion, g.spouses[1]);
    b.legallyBlind = false;
    b.age = 62;
    assert.equal(base(s).returnLines.pensionExclusion, g.spouses[1]);
    b.age = 61;
    s.filingUnit.adults.reverse();
  }
  Object.assign(a, { age: 63, annualQualifyingPension: 40500, njTaxablePension: 40500, grossAnnualWages: 6000 });
  Object.assign(b, { annualQualifyingPension: 28000, njTaxablePension: 28000 });
  assert.equal(base(s).returnLines.pensionExclusion, g.spouses[2]);
  assert.equal(base(s).adjustedGrossIncome, 34000);
  a.njTaxablePension = 0;
  b.njTaxablePension = 20000;
  assert.equal(base(s).adjustedGrossIncome, 26000);
  Object.assign(a, { socialSecurityBenefits: { gross: 10000, taxable: 3000, nontaxable: 7000 } });
  Object.assign(b, { railroadEquivalentBenefits: { gross: 10000, taxable: 3000, nontaxable: 7000 } });
  assert.equal(base(s).adjustedGrossIncome, 26000);
});
test("NJ Worksheet D", () => {
  const s = personal([3000], 62);
  const a = s.filingUnit.adults[0];
  assert.equal(base(s).returnLines.otherRetirementExclusion, g.worksheetD[0]);
  a.grossAnnualWages = 3001;
  assert.equal(base(s).returnLines.otherRetirementExclusion, g.worksheetD[1]);
  a.grossAnnualWages = 3000;
  a.age = 61;
  a.legallyBlind = true;
  assert.equal(base(s).returnLines.otherRetirementExclusion, 0);
  Object.assign(a, { age: 62, annualQualifyingPension: 80000, njTaxablePension: 80000 });
  assert.equal(base(s).returnLines.otherRetirementExclusion, 0);
  a.grossAnnualWages = 100000;
  s.filingUnit.njSpecialExclusion = true;
  assert.equal(base(s).returnLines.otherRetirementExclusion, g.worksheetD[4]);
  const couple = personal([500, 1500], 58);
  const [x, y] = couple.filingUnit.adults;
  Object.assign(x, { annualQualifyingPension: 18000, njTaxablePension: 18000 });
  Object.assign(y, { age: 63, annualQualifyingPension: 6000, njTaxablePension: 6000 });
  assert.equal(base(couple).returnLines.otherRetirementExclusion, g.worksheetD[2]);
  couple.filingUnit.adults.reverse();
  assert.equal(base(couple).adjustedGrossIncome, 18500);
  y.grossAnnualWages = 170000;
  couple.filingUnit.njSpecialExclusion = true;
  assert.equal(base(couple).returnLines.otherRetirementExclusion, g.worksheetD[3]);
  y.socialSecurityBenefits = { gross: 10000, taxable: 8500, nontaxable: 1500 };
  assert.equal(base(couple).returnLines.otherRetirementExclusion, 0);
});
test("NJ saved pensions", () => {
  const s = personal([120000]);
  const a = s.filingUnit.adults[0];
  a.annualQualifyingPension = 10;
  assert.equal(base(s).adjustedGrossIncome, 120006);
  a.annualQualifyingPension = 20000;
  gap(parseScenario(s), /njTaxablePension/);
  for (const preliminary of [false, true]) {
    const f = filed(s, preliminary);
    for (const calc of [calculateStateBase, stateBaseCandidates]) {
      const r = calc(f, { federalData: year.federal });
      assert.equal(r.status, "incomplete");
      assert.equal(r.gaps[0].path, "njTaxablePension");
    }
  }
  s.seniorResidence = "launch-2026";
  assert.equal(base(s).adjustedGrossIncome, 136250);
  a.njTaxablePension = 0;
  assert.equal(base(s).adjustedGrossIncome, 120000);
  delete s.filingUnit.njSpecialExclusion;
  gap(s, /njSpecialExclusion/);
  s.filingUnit.njSpecialExclusion = false;
  assert.equal(covered(calculateStateBase(filed(s)))[0].adjustedGrossIncome, 120000);
});
test("NJ Worksheet H and nonfilers", () => {
  const s = personal([10000], 64);
  const a = s.filingUnit.adults[0];
  const credit = () => result(s).credit("nj-property-tax-election");
  s.household.monthlyQualifyingRent = 100;
  for (const wages of [9999, 10000, 10001]) {
    a.grossAnnualWages = wages;
    a.januaryFirstBirthday = true;
    assert.equal(credit(), g.worksheetH[wages > 10000 ? 0 : 1]);
    a.legallyBlind = true;
    assert.equal(credit(), g.worksheetH[0]);
    a.legallyBlind = false;
    a.age = 65;
    assert.equal(credit(), g.worksheetH[0]);
    a.age = 64;
  }
  a.age = 65;
  a.grossAnnualWages = 0;
  assert.equal(credit(), 50);
  s.household.monthlyQualifyingRent = 0;
  assert.equal(credit(), 0);
  Object.assign(a, { grossAnnualWages: 100000, annualQualifyingPension: 20000, njTaxablePension: 20000 });
  s.household.annualUnreimbursedMedical = 5000;
  assert.equal(base(s).returnLines.medicalDeduction, 2750);
  const couple = personal([20000, 0], 40);
  couple.household.monthlyQualifyingRent = 1000;
  couple.filingUnit.adults[1].legallyBlind = true;
  assert.equal(result(couple).credit("nj-property-tax-election"), 50);
  const choices = [...covered(stateBaseCandidates(filed(couple)))];
  assert.equal(choices.length, 1);
  assert.equal(choices[0].bases[0].returnLines.propertyTaxCreditElected, 1);
});

test("NJ payment years and limits", () => {
  const set = nj.housingCredits;
  assert.equal(set.status, "available");
  const anchor = set.programs.find(p => p.id === "nj-anchor-prior-year-proxy");
  const senior = set.programs.find(p => p.id === "nj-senior-property-programs");
  assert.ok(anchor && senior);
  const example = njExample();
  const pay = (changes: Partial<typeof example>, age = 70, owner = true) =>
    njPayments(anchor.params, senior.params, { ...example, ...changes }, age, owner);
  assert.deepEqual(Object.values(pay({})), g.owner);
  assert.deepEqual(
    [
      pay({}, 65, false).anchor,
      pay({ gross2025: 150000 }, 66, false).anchor,
      pay({ gross2025: 150001 }, 66, false).anchor,
    ],
    g.tenant,
  );
  for (const [gross2025, expected] of [
    [150000, 1500],
    [150001, 1000],
    [250000, 1000],
    [250001, 0],
  ])
    assert.equal(pay({ gross2025 }).anchor, expected);
  assert.equal(pay({ baseTax: 400 }).anchor, 400);
  assert.equal(pay({ income2024: 168268, income2025: 172475 }, 66).freeze, g.freeze[0]);
  for (const changes of [{ income2024: 168269 }, { income2025: 172476 }, { tax2025: 8000 }, { tax2025: 7999 }])
    assert.equal(pay(changes).freeze, g.freeze[1]);
  assert.equal(pay({}, 65).freeze, 0);
  assert.equal(pay({}, 66).stay, 0);
  assert.equal(pay({}, 67).stay, g.owner[2]);
  assert.equal(pay({ tax2024: 3000 }).stay, g.stay[0]);
  assert.equal(pay({ tax2024: 15000, baseTax: 15000 }).stay, g.stay[1]);
  assert.equal(pay({ income2024: 499999, gross2024: 300000, tax2024: 15000 }).stay, g.stay[2]);
  assert.equal(pay({ income2024: 500000 }).stay, g.stay[0]);
  assert.equal(pay({ income2024: 500001 }).stay, 0);
  assert.equal(pay({ tax2024: 9000 }).stay, 1312.5);
});
test("NJ saved claims and bills", () => {
  const s = personal([80000], 70);
  delete s.filingUnit.njPropertyPayments;
  gap(parseScenario(s), /njPropertyPayments/);
  s.seniorResidence = "launch-2026";
  gap(s, /njPropertyPayments/);
  delete s.household.monthlyQualifyingRent;
  assert.equal(result(s).credit("nj-anchor-prior-year-proxy"), 700);
  s.tenure = "owner";
  assert.equal(result(s).tax("property"), g.claims[2]);
  s.household.homeValue = 300000;
  gap(s, /annualPropertyBill/);
  delete s.household.homeValue;
  s.homeOverrides = { home: code, year: 2026, annualPropertyBill: 9000, propertyReliefAlreadyIncluded: false };
  gap(s, /annualPropertyBill/);
  s.homeOverrides.annualPropertyBill = 5;
  gap(s, /annualPropertyBill/);
  s.homeOverrides.annualPropertyBill = 9000;
  s.homeOverrides.propertyReliefAlreadyIncluded = true;
  gap(s, /njPropertyPayments/);
  s.filingUnit.njPropertyPayments = 0;
  gap(s, /njWorksheetH/);
  s.filingUnit.njWorksheetH = 8000;
  assert.equal(base(s).returnLines.propertyTaxDeduction, 8000);
  assert.equal(result(s).credit("nj-anchor-prior-year-proxy"), g.claims[1]);
  s.filingUnit.njWorksheetH = 9500;
  gap(s, /njWorksheetH/);
  delete s.filingUnit.njWorksheetH;
  s.filingUnit.njPropertyPayments = 1000;
  for (const bill of [0, 5, 15]) {
    s.homeOverrides.annualPropertyBill = bill;
    assert.equal(result(s).tax("property"), bill);
    assert.equal(result(s).credit("nj-senior-property-programs"), g.claims[0]);
    assert.equal(result(s).credit("nj-property-tax-election"), bill ? 50 : 0);
  }
});
test("NJ editor and reload", () => {
  const s = personal([100000]);
  s.tenure = "owner";
  const field = (id: string, topic: "Home" | "Retirement" = "Home") => {
    const f = fieldsFor(topic, s, viewSchema.parse({})).find(x => x.id === id);
    assert.ok(f?.set, id);
    return f.set;
  };
  field("njWorksheetH")("8000");
  field("njPropertyPayments")("1000");
  field("njSpecialExclusion", "Retirement")("false");
  field("annualQualifyingPension-1", "Retirement")("20000");
  field("njTaxablePension-1", "Retirement")("12000");
  const u = parseScenario(s).filingUnit;
  assert.deepEqual(
    [u.njWorksheetH, u.njPropertyPayments, u.njSpecialExclusion, u.adults[0].njTaxablePension],
    [8000, 1000, false, 12000],
  );
  s.seniorResidence = "launch-2026";
  const stale = field("njTaxablePension-1", "Retirement");
  field("annualQualifyingPension-1", "Retirement")("30000");
  stale("12000");
  assert.equal(parseScenario(s).filingUnit.adults[0].njTaxablePension, "unclassified");
  field("annualQualifyingPension-1", "Retirement")("");
  assert.equal(parseScenario(s).filingUnit.adults[0].njTaxablePension, undefined);
});

test("NJ Worksheet D care wages follow the recipient", () => {
  const s = personal([500, 500], 62);
  const u = s.filingUnit;
  Object.assign(u.adults[1], { age: 60, annualQualifyingPension: 19500, njTaxablePension: 19500 });
  u.dependentCare = { persons: [], excludedDependentCareBenefits: 2000 };
  u.njTaxableCareBenefits = 2000;
  const set = nj.incomeTax.base;
  assert.equal(set.status, "available");
  const p = set.programs[0].params;
  const f = filed(s);
  const calc = () => njRetirement(f, p, 3000).otherRetirementExclusion;
  assert.equal(calc(), g.care[0]);
  f.jurisdictionInputs.northeastClaimBound = "maximum";
  assert.equal(calc(), g.care[1]);
  delete f.jurisdictionInputs.northeastClaimBound;
  u.njFirstWorkerExcludedCareBenefits = 1500;
  assert.equal(calc(), g.care[2]);
  u.adults.reverse();
  u.njFirstWorkerExcludedCareBenefits = 500;
  assert.equal(calc(), g.care[2]);
});
