import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase, stateBaseCandidates } from "../../../src/us/engine/state/base/index.ts";
import { njPensionLimit, njRetirement } from "../../../src/us/engine/state/base/regions/ne/new-jersey.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { njExample, njPayments } from "../../../src/us/engine/state/credits/regions/ne/new-jersey.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { complete as covered, inputFor } from "../p6a-ne/helpers.ts";
import { complete, household, year } from "../p414-midwest/production.ts";
import g from "./returns.json" with { type: "json" };
import review from "./review.json" with { type: "json" };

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
    ownerTax: s.homeOverrides?.annualPropertyBill,
    rent: (s.household.monthlyQualifyingRent ?? 0) * 12,
    preliminary,
  });
  return {
    ...fixture,
    data: nj,
    filingUnit: s.filingUnit,
    quantities: { ...fixture.quantities, housingSubsidyStatus: s.housingSubsidyStatus ?? ("unknown" as const) },
  };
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
        const prior = review.priorDeduction[name as keyof typeof review.priorDeduction];
        const b = r.income.stateReturn.bases[0];
        assert.equal(b.adjustedGrossIncome, expected[0]);
        assert.equal(r.income.elections.federal, "standard");
        assert.equal(r.tax("property"), owner ? 9000 : 0);
        assert.equal(r.credit("nj-anchor-prior-year-proxy"), owner ? 1550 : 700);
        assert.equal(r.credit("nj-senior-property-programs"), owner ? 2187.5 : 0);
        assert.equal(r.credit("nj-property-tax-election"), name.endsWith("retired") ? 50 : 0);
        if (expected[0]) assert.equal(b.returnLines.propertyTaxDeduction, g.worksheetH[owner ? 2 : 3]);
        assert.ok(Math.abs(r.income.stateTaxes[0].netIncomeTax - (owner ? prior[0] : expected[2])) < 1e-7);
        assert.equal(Number(r.bar.tax.netYearlyTax?.toFixed(2)), owner ? prior[1] : expected[4]);
        if (owner) {
          // Preserve the original comparison for a household that already claimed the prior credit.
          const paid = structuredClone(s);
          paid.filingUnit.njPropertyPayments = 3687.5;
          paid.filingUnit.njTaxableRecovery = 0;
          const original = result(paid);
          assert.equal(original.income.stateTaxes[0].netIncomeTax, expected[1]);
          assert.equal(Number(original.bar.tax.netYearlyTax?.toFixed(2)), expected[3]);
        }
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
  s.homeOverrides = {
    home: code,
    year: 2026,
    annualPropertyBill: 8000,
    propertyReliefAlreadyIncluded: true,
    njEmbeddedRelief: 0,
  };
  Object.assign(s.filingUnit, { njWorksheetH: 5000, njPropertyPayments: 1000, njTaxableRecovery: 1000 });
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
  a.njGrossPension = 10;
  assert.equal(base(s).adjustedGrossIncome, 120006);
  delete a.njGrossPension;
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
  assert.deepEqual(Object.values(pay({ ownerCreditClaimed: true })), g.owner);
  assert.deepEqual(Object.values(pay({})), [1550, 500, 1687.5]);
  assert.equal(pay({ gross2024: 150001 }).stay, review.reducedStay);
  assert.equal(pay({ tenantCreditClaimed: false }, 70, false).anchor, 750);
  assert.equal(pay({ priorDisability: true }, 55).freeze, 500);
  assert.equal(pay({ priorDisability: true }, 55).anchor, 1500);
  assert.equal(pay({ priorDisability: true }, 55).stay, 0);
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
  ]) {
    assert.equal(pay({ gross2025, ownerCreditClaimed: true }).anchor, expected);
    assert.equal(pay({ gross2025 }).anchor, expected ? expected + 50 : 0);
  }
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
  gap(s, /njPropertyPayments/);
  s.homeOverrides.annualPropertyBill = 5;
  gap(s, /njPropertyPayments/);
  s.homeOverrides.annualPropertyBill = 9000;
  s.homeOverrides.propertyReliefAlreadyIncluded = true;
  gap(s, /njPropertyPayments/);
  s.filingUnit.njPropertyPayments = 0;
  gap(s, /njWorksheetH/);
  s.filingUnit.njWorksheetH = 8000;
  assert.equal(base(s).returnLines.propertyTaxDeduction, 8000);
  assert.equal(result(s).credit("nj-anchor-prior-year-proxy"), g.claims[1]);
  s.filingUnit.njWorksheetH = 9500;
  assert.equal(base(s).returnLines.propertyTaxDeduction, 9500);
  delete s.filingUnit.njWorksheetH;
  s.homeOverrides.njEmbeddedRelief = 0;
  s.filingUnit.njPropertyPayments = 1000;
  s.filingUnit.njTaxableRecovery = 0;
  for (const bill of [0, 5, 15]) {
    s.homeOverrides.annualPropertyBill = bill;
    s.filingUnit.njWorksheetH = bill;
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
  field("njTaxableRecovery")("125");
  field("njGrossPension-1", "Retirement")("25000");
  field("njTaxablePension-1", "Retirement")("12000");
  for (const id of ["njPriorDisability", "njDisabled", "njPensionDisability"]) field(`${id}-1`, "Retirement")("true");
  const u = parseScenario(s).filingUnit;
  const [a] = u.adults;
  assert.deepEqual(
    [u.njTaxableRecovery, a.njGrossPension, a.njDisabled, a.njPriorDisability, a.njPensionDisability],
    [125, 25000, true, true, true],
  );
  const staleRecovery = field("njTaxableRecovery");
  field("njPropertyPayments")("500");
  staleRecovery("125");
  assert.equal(parseScenario(s).filingUnit.njTaxableRecovery, undefined);
  assert.deepEqual(
    [u.njWorksheetH, u.njPropertyPayments, u.njSpecialExclusion, u.adults[0].njTaxablePension],
    [8000, 1000, false, 12000],
  );
  s.seniorResidence = "launch-2026";
  const stale = field("njTaxablePension-1", "Retirement");
  field("annualQualifyingPension-1", "Retirement")("30000");
  stale("12000");
  assert.equal(parseScenario(s).filingUnit.adults[0].njGrossPension, undefined);
  assert.equal(parseScenario(s).filingUnit.adults[0].njTaxablePension, "unclassified");
  field("annualQualifyingPension-1", "Retirement")("");
  assert.equal(parseScenario(s).filingUnit.adults[0].njTaxablePension, undefined);
  s.tenure = "renter";
  field("njTaxableRental")("false");
  assert.equal(parseScenario(s).filingUnit.njTaxableRental, false);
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

function owner(wages: number[], bill: number, h?: number, age = 70) {
  const s = personal(wages, age);
  s.tenure = "owner";
  delete s.household.monthlyQualifyingRent;
  s.homeOverrides = {
    home: code,
    year: 2026,
    annualPropertyBill: bill,
    propertyReliefAlreadyIncluded: true,
    njEmbeddedRelief: 0,
  };
  s.filingUnit.njWorksheetH = h;
  return s;
}
function filedCredit(s: UsScenario, pass: boolean) {
  const input = filed(parseScenario(s), pass);
  const [
    {
      bases: [base],
    },
  ] = covered(stateBaseCandidates(input));
  const schedule = covered(calculateStateSchedule({ ...input, base }));
  return createStateCreditCalculator({ federalData: year.federal })({ ...input, base, schedule });
}
const signed = (s: UsScenario) => Number(result(s).bar.tax.netYearlyTax?.toFixed(2));
function checkBases(s: UsScenario, check: (b: ReturnType<typeof base>) => void) {
  for (const variant of [s, parseScenario(s)]) {
    check(base(variant));
    for (const preliminary of [true, false]) {
      const f = filed(variant, preliminary);
      check(covered(calculateStateBase(f))[0]);
      for (const c of covered(stateBaseCandidates(f))) check(c.bases[0]);
    }
  }
}

test("NJ disability, line 8 and pension eligibility are independent", () => {
  const s = personal([0], 60);
  const a = s.filingUnit.adults[0];
  Object.assign(a, {
    annualQualifyingPension: 120000,
    njTaxablePension: 120000,
    njDisabled: true,
    njPensionDisability: true,
  });
  checkBases(s, b => {
    assert.equal(b.returnLines.pensionExclusion, review.disability[0]);
    assert.equal(b.exemptions, review.disability[1]);
  });
  assert.equal(result(s).income.stateTaxes[0].netIncomeTax, review.disability[2]);
  a.legallyBlind = true;
  assert.equal(base(s).exemptions, 2000);
  a.legallyBlind = false;
  a.njPensionDisability = false;
  assert.equal(base(s).returnLines.pensionExclusion, 0);
  a.njDisabled = false;
  a.njPensionDisability = true;
  assert.equal(base(s).exemptions, 1000);
  assert.equal(base(s).returnLines.pensionExclusion, 45000);
});
test("NJ disabled IRA recipient follows either spouse", () => {
  const s = personal([80000, 0], 50);
  Object.assign(s.filingUnit.adults[1], {
    annualQualifyingPension: 20000,
    njTaxablePension: 20000,
    njDisabled: true,
    njPensionDisability: true,
  });
  for (let i = 0; i < 2; i++) {
    checkBases(s, b => {
      assert.equal(b.adjustedGrossIncome, 80000);
      assert.equal(b.exemptions, 3000);
    });
    assert.equal(signed(s), review.disability[3]);
    s.filingUnit.adults.reverse();
  }
});
test("NJ disability qualifies for HW and prior SSDI or railroad requires actual PTR cash", () => {
  for (const key of ["socialSecurityBenefits", "railroadEquivalentBenefits"] as const) {
    const s = owner([0], 8500, 8000, 55);
    const a = s.filingUnit.adults[0];
    a[key] = { gross: 8000, taxable: 0, nontaxable: 8000 };
    delete s.filingUnit.njPropertyPayments;
    gap(parseScenario(s), /njPropertyPayments/);
    a.njDisabled = true;
    a.njPriorDisability = true;
    gap(s, /njPropertyPayments/);
    for (const pass of [true, false]) {
      const missing = filedCredit(s, pass);
      assert.equal(missing.status, "incomplete");
      assert.equal(missing.gaps[0].path, "njPropertyPayments");
    }
    s.filingUnit.njPropertyPayments = 2000;
    s.filingUnit.njTaxableRecovery = 0;
    assert.equal(signed(parseScenario(s)), review.disability[4]);
    for (const pass of [true, false]) {
      assert.equal(covered(filedCredit(s, pass)).netIncomeTax, -2050);
      const choices = [...covered(stateBaseCandidates(filed(s, pass)))];
      assert.equal(choices.length, 1);
      assert.equal(choices[0].bases[0].returnLines.propertyTaxCreditElected, 1);
    }
  }
});
test("NJ exempt rental, taxable subsidized rental and unknown proxy", () => {
  for (const blind of [false, true]) {
    const s = personal([0], blind ? 50 : 70);
    s.filingUnit.adults[0].legallyBlind = blind;
    delete s.household.monthlyQualifyingRent;
    s.housingSubsidyStatus = "subsidized";
    s.filingUnit.njTaxableRental = false;
    assert.equal(signed(parseScenario(s)), 0);
    s.household.monthlyQualifyingRent = 1000;
    checkBases(s, b => assert.equal(b.returnLines.propertyTaxCreditElected, undefined));
    for (const pass of [true, false]) assert.equal(covered(filedCredit(s, pass)).netIncomeTax, 0);
    s.filingUnit.njTaxableRental = true;
    assert.equal(signed(s), -50);
    delete s.filingUnit.njTaxableRental;
    delete s.household.monthlyQualifyingRent;
    s.housingSubsidyStatus = "unknown";
    assert.equal(signed(s), -50);
    s.household.monthlyQualifyingRent = 0;
    assert.equal(signed(s), 0);
  }
});
test("NJ PAS can exceed current bill, subject to H cap", () => {
  const s = owner([120000], 8000, 9500);
  for (const h of [9500, 18000]) {
    s.filingUnit.njWorksheetH = h;
    const expected = Math.min(h, 15000);
    assert.equal(base(parseScenario(s)).returnLines.propertyTaxDeduction, expected);
    for (const pass of [true, false]) {
      const f = filed(s, pass);
      assert.equal(covered(calculateStateBase(f))[0].taxableIncome, 118000);
      assert.equal([...covered(stateBaseCandidates(f))][0].bases[0].returnLines.propertyTaxDeduction, expected);
    }
    if (h === 9500) assert.equal(signed(s), review.property[0]);
  }
});
test("NJ filed tiny Worksheet H needs no unrelated federal parameters", () => {
  const s = owner([80000], 5, 5);
  checkBases(s, b => assert.equal(b.adjustedGrossIncome, 80000));
  assert.equal(result(s).credit("nj-property-tax-election"), 50);
  assert.ok(s.homeOverrides);
  s.homeOverrides.annualPropertyBill = 9000;
  delete s.filingUnit.njWorksheetH;
  for (const calc of [calculateStateBase, stateBaseCandidates]) {
    const r = calc(filed(s));
    assert.equal(r.status, "incomplete");
    assert.equal(r.gaps[0].path, "njWorksheetH");
  }
});
test("NJ municipal wage floor applies to both spouses", () => {
  const s = owner([120000], 9000, 9000);
  assert.ok(s.homeOverrides);
  s.homeOverrides.propertyReliefAlreadyIncluded = false;
  assert.equal(signed(parseScenario(s)), review.property[1]);
  const j = owner([5000, 5000], 9000, 9000);
  assert.ok(j.homeOverrides);
  j.homeOverrides.propertyReliefAlreadyIncluded = false;
  gap(j, /annualPropertyBill/);
  j.filingUnit.adults[1].grossAnnualWages++;
  assert.equal(result(j).tax("property"), 9000);
});
test("NJ claimable retired nonfiler is a known zero", () => {
  const s = personal([0], 70);
  Object.assign(s.filingUnit.adults[0], {
    claimableAsDependent: true,
    annualQualifyingPension: 2000,
    njTaxablePension: 2000,
  });
  checkBases(s, b => assert.equal(b.adjustedGrossIncome, 0));
  assert.equal(signed(s), review.property[2]);
});
test("NJ basis recovery can exceed federal taxable annuity on either pass", () => {
  const s = personal([9090], 60);
  const a = s.filingUnit.adults[0];
  a.annualQualifyingPension = 900;
  for (const gross of [1000, undefined]) {
    a.njGrossPension = gross;
    gap(parseScenario(s), /njTaxablePension/);
    for (const pass of [true, false])
      for (const calc of [calculateStateBase, stateBaseCandidates]) {
        const r = calc(filed(s, pass), { federalData: year.federal });
        assert.equal(r.status, "incomplete");
        assert.equal(r.gaps[0].path, "njTaxablePension");
      }
  }
  a.njTaxablePension = 900;
  assert.equal(signed(s), review.basis[0]);
  a.njTaxablePension = 1000;
  assert.equal(signed(s), review.basis[1]);
  checkBases(s, b => assert.equal(b.adjustedGrossIncome, 10090));
  for (const pass of [true, false]) {
    const high = covered(filedCredit(s, pass)).netIncomeTax;
    a.njTaxablePension = 900;
    assert.equal(high - covered(filedCredit(s, pass)).netIncomeTax, 127);
    a.njTaxablePension = 1000;
  }
});
test("NJ recovery follows prior tax benefit across both current elections and moves", () => {
  for (const joint of [true, false]) {
    const s = joint ? owner([90000, 0], 8000, 5000, 40) : owner([110000], 8000, 8000, 66);
    if (joint) Object.assign(s.filingUnit.adults[1], { age: 65, legallyBlind: true });
    s.household.annualMortgageInterest = 40000;
    const cash = joint ? 1000 : 1500;
    s.filingUnit.njPropertyPayments = cash;
    gap(parseScenario(s), /njTaxableRecovery/);
    for (const recovery of [0, cash]) {
      s.filingUnit.njTaxableRecovery = recovery;
      assert.equal(signed(parseScenario(s)), review.recovery[(joint ? 0 : 2) + Number(recovery > 0)]);
      assert.equal(result(s).income.federal.additionalLines.schedule1Line8z, recovery);
    }
    s.household.annualMortgageInterest = 0;
    assert.equal(result(s).income.elections.federal, "standard");
    assert.equal(result(s).income.federal.additionalLines.schedule1Line8z, cash);
    s.tenure = "renter";
    s.household = { annualMiles: 0, annualTaxableSpending: 0, monthlyQualifyingRent: 0 };
    delete s.homeOverrides;
    assert.equal(result(s).income.federal.additionalLines.schedule1Line8z, cash);
    s.filingUnit.njTaxableRecovery = cash + 1;
    gap(s, /njTaxableRecovery/);
  }
});
test("NJ percentage tier uses gross for Worksheet D", () => {
  const s = personal([3000], 62);
  Object.assign(s.filingUnit.adults[0], { annualQualifyingPension: 112000, njTaxablePension: 112000 });
  checkBases(s, b =>
    assert.deepEqual(
      [b.returnLines.pensionExclusion, b.returnLines.otherRetirementExclusion, b.adjustedGrossIncome],
      review.worksheetD,
    ),
  );
});
test("NJ a changed rental cannot reuse the taxable launch claim", () => {
  const s = personal([0], 70);
  s.seniorResidence = "launch-2026";
  delete s.filingUnit.njPropertyPayments;
  delete s.household.monthlyQualifyingRent;
  s.filingUnit.njTaxableRental = false;
  gap(s, /njPropertyPayments/);
  s.filingUnit.njPropertyPayments = 0;
  assert.equal(signed(s), 0);
});
test("NJ prior disability follows either owner independently of age and current disability", () => {
  const s = owner([0, 0], 8500, 8000, 55);
  const a = s.filingUnit.adults[1];
  a.njPriorDisability = true;
  for (let order = 0; order < 2; order++) {
    delete s.filingUnit.njPropertyPayments;
    gap(parseScenario(s), /njPropertyPayments/);
    s.filingUnit.njPropertyPayments = 2000;
    assert.equal(signed(s), 6500);
    a.njDisabled = true;
    assert.equal(signed(s), 6450);
    a.njDisabled = false;
    s.filingUnit.adults.reverse();
  }
});
test("NJ filed invalid recovery or gross cannot bypass validation with all other facts supplied", () => {
  const s = owner([80000], 5000, 5000);
  s.filingUnit.njPropertyPayments = 50;
  s.filingUnit.njTaxableRecovery = 51;
  for (const path of ["njTaxableRecovery", "njTaxablePension"]) {
    gap(parseScenario(s), new RegExp(path));
    for (const pass of [true, false])
      for (const calc of [calculateStateBase, stateBaseCandidates]) {
        const r = calc(filed(s, pass));
        assert.equal(r.status, "incomplete");
        assert.equal(r.gaps[0].path, path);
      }
    s.filingUnit.njTaxableRecovery = 0;
    Object.assign(s.filingUnit.adults[0], {
      annualQualifyingPension: 900,
      njGrossPension: 1000,
      njTaxablePension: 1001,
    });
  }
});

test("NJ distribution can remain taxable after federal pay falls to zero", () => {
  const s = personal([9090], 60);
  const a = s.filingUnit.adults[0];
  a.njGrossPension = 1000;
  gap(parseScenario(s), /njTaxablePension/);
  a.njTaxablePension = 1000;
  checkBases(s, b => assert.equal(b.adjustedGrossIncome, 10090));
  const fields = fieldsFor("Retirement", s, viewSchema.parse({}));
  assert.ok(fields.some(f => f.id === "njGrossPension-1"));
  assert.ok(fields.some(f => f.id === "njTaxablePension-1"));
});

test("NJ prior disability is unresolved for a nonworking 64-year-old beneficiary", () => {
  const s = owner([0], 8500, 8000, 64);
  const a = s.filingUnit.adults[0];
  a.socialSecurityBenefits = { gross: 8000, taxable: 0, nontaxable: 8000 };
  delete s.filingUnit.njPropertyPayments;
  gap(parseScenario(s), /njPropertyPayments/);
  a.njPriorDisability = true;
  s.filingUnit.njPropertyPayments = 2000;
  assert.equal(signed(s), 6500);
});

test("NJ blank Worksheet H spans the PAS cap even on a small current bill", () => {
  for (const bill of [5, 700]) {
    const s = owner([80000], bill);
    for (const variant of [s, parseScenario(s)]) {
      gap(variant, /njWorksheetH/);
      for (const pass of [true, false])
        for (const calc of [calculateStateBase, stateBaseCandidates]) {
          const r = calc(filed(variant, pass));
          assert.equal(r.status, "incomplete");
          assert.equal(r.gaps[0].path, "njWorksheetH");
        }
    }
    s.filingUnit.njWorksheetH = 2000;
    assert.equal(base(s).returnLines.propertyTaxDeduction, 2000);
    if (bill === 700) assert.equal(signed(parseScenario(s)), 17134.4);
  }
  assert.equal(signed(owner([0], 5)), -45);
});

test("NJ work at 64 cannot resolve prior SSDI or railroad Freeze payments", () => {
  for (const key of ["socialSecurityBenefits", "railroadEquivalentBenefits"] as const) {
    const s = owner([5000], 8500, 8000, 64);
    const a = s.filingUnit.adults[0];
    a[key] = { gross: 8000, taxable: 0, nontaxable: 8000 };
    a.njDisabled = a.njPensionDisability = false;
    delete s.filingUnit.njPropertyPayments;
    gap(s, /njPropertyPayments/);
    gap(parseScenario(s), /njPropertyPayments/);
    for (const pass of [true, false]) {
      const r = filedCredit(s, pass);
      assert.equal(r.status, "incomplete");
      assert.equal(r.gaps[0].path, "njPropertyPayments");
    }
    s.filingUnit.njPropertyPayments = 2000;
    s.filingUnit.njTaxableRecovery = 0;
    assert.equal(signed(parseScenario(s)), 6386.75);
    for (const pass of [true, false]) assert.equal(covered(filedCredit(s, pass)).netIncomeTax, -2154);
  }
});

test("NJ working-age proxy rent needs affirmative taxability for Worksheet H", () => {
  const s = personal([80000], 40);
  delete s.household.monthlyQualifyingRent;
  assert.equal(signed(s), 18069.4);
  assert.equal(signed(parseScenario(s)), 18069.4);
  for (const pass of [true, false]) {
    const f = filed(s, pass);
    const proxy = {
      ...f,
      quantities: { ...f.quantities, rentBasis: "acs-gross-rent-proxy" as const },
      jurisdictionInputs: {
        ...f.jurisdictionInputs,
        annualQualifyingRent: { ...f.jurisdictionInputs.annualQualifyingRent, value: 22620 },
      },
    };
    for (const calc of [calculateStateBase, stateBaseCandidates]) {
      const r = calc(proxy);
      assert.equal(r.status, "incomplete");
      assert.equal(r.gaps[0].path, "njTaxableRental");
    }
    s.filingUnit.njTaxableRental = false;
    assert.equal([...covered(stateBaseCandidates(proxy))][0].bases[0].returnLines.propertyTaxDeduction, undefined);
    delete s.filingUnit.njTaxableRental;
  }
  s.filingUnit.njTaxableRental = false;
  assert.equal(signed(parseScenario(s)), 18330.4);
  s.filingUnit.njTaxableRental = true;
  assert.equal(signed(s), 18069.4);
  s.filingUnit.adults[0].grossAnnualWages = 0;
  delete s.filingUnit.njTaxableRental;
  assert.equal(signed(s), 0);
  delete s.filingUnit.njPropertyPayments;
  assert.equal(signed(parseScenario(s)), -450);
  s.filingUnit.njTaxableRental = true;
  assert.equal(signed(s), -450);
});

test("NJ explicit line 20a survives blank gross and zero federal pension", () => {
  const s = personal([9090], 60);
  const a = s.filingUnit.adults[0];
  for (const federal of [0, undefined]) {
    a.annualQualifyingPension = federal;
    a.njTaxablePension = 1000;
    checkBases(s, b => assert.equal(b.adjustedGrossIncome, 10090));
    assert.equal(signed(parseScenario(s)), -30.8);
    for (const pass of [true, false]) {
      const tax = covered(filedCredit(s, pass)).netIncomeTax;
      a.njTaxablePension = 0;
      assert.equal(tax - covered(filedCredit(s, pass)).netIncomeTax, 127);
      a.njTaxablePension = 1000;
    }
  }
  const edit = (id: string, value: string) => {
    const f = fieldsFor("Retirement", s, viewSchema.parse({})).find(f => f.id === id);
    assert.ok(f?.set);
    f.set(value);
  };
  delete a.njTaxablePension;
  edit("njTaxablePension-1", "1000");
  edit("njGrossPension-1", "1100");
  edit("njGrossPension-1", "");
  edit("annualQualifyingPension-1", "0");
  edit("annualQualifyingPension-1", "");
  assert.equal(parseScenario(s).filingUnit.adults[0].njTaxablePension, 1000);
});

test("NJ pension alone can rule out municipal relief on a gross bill", () => {
  const s = owner([0], 9000, 9000);
  assert.ok(s.homeOverrides);
  s.homeOverrides.propertyReliefAlreadyIncluded = false;
  Object.assign(s.filingUnit.adults[0], { annualQualifyingPension: 120000, njTaxablePension: 120000 });
  assert.equal(signed(s), 27444);
  assert.equal(signed(parseScenario(s)), 27444);
  checkBases(s, b => assert.equal(b.adjustedGrossIncome, 75000));
  const a = s.filingUnit.adults[0];
  a.annualQualifyingPension = 0;
  a.njTaxablePension = 59824;
  gap(s, /annualPropertyBill/);
  a.njTaxablePension++;
  assert.equal(result(parseScenario(s)).tax("property"), 9000);
});

test("NJ claimed working retiree owes payroll only and cannot receive NJEITC", () => {
  for (const key of ["claimableAsDependent", "ohExemptionAllowableToAnother"] as const) {
    const s = personal([400], 70);
    Object.assign(s.filingUnit.adults[0], { [key]: true, annualQualifyingPension: 2000, njTaxablePension: 2000 });
    checkBases(s, b => assert.equal(b.adjustedGrossIncome, 0));
    assert.equal(signed(parseScenario(s)), 33.98);
    assert.equal(result(s).credit("nj-earned-income"), 0);
    for (const pass of [true, false]) assert.equal(covered(filedCredit(s, pass)).netIncomeTax, 0);
  }
});
