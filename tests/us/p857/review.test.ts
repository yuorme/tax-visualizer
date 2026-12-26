import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase, stateBaseCandidates } from "../../../src/us/engine/state/base/index.ts";
import { federalLines } from "../../../src/us/engine/state/base/shared.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { inputFor, complete as value } from "../p6a-sa/helpers.ts";
import { complete, household, year } from "../p414-midwest/production.ts";
import g from "./review.json" with { type: "json" };
import round2 from "./round2.json" with { type: "json" };

const opts = { federalData: year.federal };
function sample(home: "US-VA" | "US-WV", age: number, ...wages: number[]) {
  const s = household(home, {
    wages,
    adultAge: age,
    status: wages.length === 1 ? "single" : "married-filing-jointly",
    entries: { monthlyQualifyingRent: 0, qualifyingRentMonths: 12 },
  });
  for (const a of s.filingUnit.adults)
    Object.assign(a, home === "US-VA" ? { vaDisabilityIncome: 0 } : { wvDisabled: false, wvSurvivor: "none" });
  return s;
}
const data = (s: UsScenario) => ({ ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) });
const saved = (s: UsScenario) => parseScenario(JSON.parse(JSON.stringify(s)));
const run = (s: UsScenario) => complete(saved(s), data(s));
function total(s: UsScenario, n: number) {
  for (const input of [s, saved(s)])
    assert.equal(complete(input, data(input)).bar.tax.netYearlyTax?.toFixed(2), n.toFixed(2));
}
function missing(s: UsScenario, path: RegExp) {
  for (const input of [s, saved(s)]) {
    const r = calculateHousehold(input, data(s)).results[0];
    assert.equal(r.tax.eligibleForRanking, false);
    assert.match(JSON.stringify(r.incomeTax), path);
  }
}
function filed(s: UsScenario, preliminary: boolean, extra = 0, itemize = false) {
  const adults = s.filingUnit.adults;
  const input = inputFor({
    jurisdiction: s.home,
    wages: adults.map(a => a.grossAnnualWages),
    premiums: adults.map(a => a.annualHealthPremium ?? 0),
    afterTax: true,
    medical: s.household.annualUnreimbursedMedical,
    ...(itemize && { federalElection: "itemized-sales-tax", stateElection: "itemized" }),
    preliminary,
    ownerTax: s.homeOverrides?.annualPropertyBill,
  });
  input.data = data(s).jurisdictions[0];
  input.filingUnit = structuredClone(s.filingUnit);
  input.quantities.tenure = s.tenure;
  input.jurisdictionInputs.wvSctcTax = s.homeOverrides?.wvSctcTax;
  input.jurisdictionInputs.propertyReliefAlreadyIncluded = s.homeOverrides?.propertyReliefAlreadyIncluded ?? true;
  federalLines(input).adjustedGrossIncome +=
    extra +
    adults.reduce((sum, a) => sum + (a.annualQualifyingPension ?? 0) + (a.socialSecurityBenefits?.taxable ?? 0), 0);
  return input;
}
function bases(input: ReturnType<typeof filed>) {
  return [value(calculateStateBase(input, opts))[0], [...value(stateBaseCandidates(input, opts))][0].bases[0]];
}
function filedGap(input: ReturnType<typeof filed>, path: RegExp) {
  for (const r of [calculateStateBase(input, opts), stateBaseCandidates(input, opts)]) {
    assert.equal(r.status, "incomplete");
    assert.match(JSON.stringify(r.gaps), path);
  }
}
function credits(input: ReturnType<typeof filed>) {
  const base = bases(input)[0];
  const schedule = value(calculateStateSchedule({ ...input, base }));
  return createStateCreditCalculator(opts)({ ...input, base, schedule });
}

test("VA code 114 payer, eligibility boundaries and after-tax premiums", () => {
  const s = sample("US-VA", 66, 30000);
  const a = s.filingUnit.adults[0];
  Object.assign(a, { annualHealthPremium: 5000, healthPremiumTreatment: "after-tax" });
  total(s, g.vaTotals[0]);
  for (const [i, age, wage] of [
    [0, 65, 30000],
    [1, 66, 30000],
    [2, 66, 30001],
  ]) {
    Object.assign(a, { age, grossAnnualWages: wage });
    assert.equal(run(s).income.stateReturn.bases[0].taxableIncome, g.vaPremium[i]);
    for (const p of [false, true]) for (const b of bases(filed(s, p))) assert.equal(b.taxableIncome, g.vaPremium[i]);
  }
  for (const wage of [19999, 20000]) {
    Object.assign(a, { grossAnnualWages: wage, annualQualifyingPension: 30000 - wage, vaPension: "ordinary" });
    assert.equal(run(s).income.stateReturn.bases[0].taxableIncome, g.vaPremium[Number(wage === 20000)]);
  }
  a.healthPremiumTreatment = "section125";
  assert.equal(run(s).income.stateReturn.bases[0].deduction, 8750);
});
for (const joint of [true, false])
  test(`VA disability subtraction and saved unknown, joint=${joint}`, () => {
    const s = sample("US-VA", joint ? 59 : 58, ...(joint ? [0, 45000] : [20000]));
    const [a, b] = s.filingUnit.adults;
    Object.assign(a, { legallyBlind: true, vaDisabilityIncome: 20000 });
    if (b) {
      b.age = 68;
      Object.assign(a, { annualQualifyingPension: 20000, vaPension: "ordinary" });
    } else Object.assign(a, { annualQualifyingPension: 30000, vaPension: "ordinary" });
    total(s, g.vaTotals[joint ? 2 : 1]);
    for (const p of [true, false])
      for (const base of bases(filed(s, p))) assert.equal(base.taxableIncome, joint ? 12040 : 19520);
    if (b) {
      s.filingUnit.adults.reverse();
      total(s, g.vaTotals[2]);
    }
    delete a.vaDisabilityIncome;
    const zero = saved(s);
    for (const adult of zero.filingUnit.adults) adult.vaDisabilityIncome ??= 0;
    total(s, Number(run(zero).bar.tax.netYearlyTax));
    for (const p of [true, false]) filedGap(filed(s, p), /vaDisabilityIncome/);
  });
test("VA age versus disability, cap and fully exempt pension", () => {
  const s = sample("US-VA", 68, 50000);
  const a = s.filingUnit.adults[0];
  assert.deepEqual(
    [10000, 20000, 25000].map(amount => {
      a.vaDisabilityIncome = amount;
      return run(s).income.stateReturn.bases[0].subtractions;
    }),
    g.vaDisability,
  );
  Object.assign(a, { annualQualifyingPension: 20000, vaPension: "exempt", vaDisabilityIncome: 0 });
  assert.equal(run(s).income.stateReturn.bases[0].subtractions, 20000);
});
test("WV younger wage-only survivor in both passes", () => {
  const s = sample("US-WV", 45, 50000);
  const a = s.filingUnit.adults[0];
  delete a.wvSurvivor;
  total(s, g.wvSurvivor[0]);
  for (const p of [true, false]) filedGap(filed(s, p), /wvSurvivor/);
  a.wvSurvivor = "none";
  total(s, g.wvSurvivor[0]);
  a.wvSurvivor = "first-qualified";
  total(s, g.wvSurvivor[1]);
  for (const p of [true, false]) for (const b of bases(filed(s, p))) assert.equal(b.taxableIncome, 38000);
});
test("WV unallocated filed interest, one recipient and joint bounds", () => {
  for (const p of [true, false]) {
    const input = filed(sample("US-WV", 70, 0), p, 20000);
    for (const b of bases(input)) assert.equal(b.taxableIncome, g.wvInterest[0]);
    assert.equal(value(credits(input)).netIncomeTax, g.wvInterest[1]);
    const joint = sample("US-WV", 70, 0, 0);
    filedGap(filed(joint, p, 40000), /allocation/i);
    // At $20,000 the family credit clears either allocation.
    assert.equal(value(credits(filed(joint, p, 20000))).netIncomeTax, 0);
    for (const b of bases(filed(joint, p, 7000))) assert.equal(b.taxableIncome, 0);
    for (const a of joint.filingUnit.adults) a.grossAnnualWages = 10000;
    for (const b of bases(filed(joint, p, 20000))) assert.equal(b.taxableIncome, 20000);
  }
});
for (const [kind, amount] of [
  ["ordinary", 5000],
  ["railroad", 1000],
] as const)
  test(`WV dependent zero after ${kind} exclusion`, () => {
    const s = sample("US-WV", 70, 0);
    Object.assign(s.filingUnit.adults[0], {
      claimableAsDependent: true,
      annualQualifyingPension: amount,
      wvPension: kind,
    });
    total(s, 0);
    for (const p of [true, false]) for (const b of bases(filed(s, p))) assert.equal(b.taxableIncome, 0);
  });
function owner(age = 70, wage = 20000, bill = 2000, paid?: number) {
  const s = sample("US-WV", age, wage);
  s.tenure = "owner";
  s.homeOverrides = { home: s.home, year: 2026, annualPropertyBill: bill, wvSctcTax: paid };
  s.filingUnit.wvHeptcOtherIncome = 0;
  return s;
}
for (const [i, n] of [0, 10000, 20000].entries())
  test(`WV HEPTC-1 additional receipts ${n}`, () => {
    const s = owner(65, 20000, 2000, 200);
    s.filingUnit.wvHeptcOtherIncome = n;
    total(s, g.wvOwner[i]);
    for (const p of [true, false])
      assert.equal(
        value(credits(filed(s, p))).returnLines["credit:wv-homestead-excess-property-tax-credit:applied"],
        1000 - n * 0.04,
      );
  });
test("WV missing HEPTC receipts block only material awards", () => {
  const s = owner(65, 20000, 2000, 200);
  delete s.filingUnit.wvHeptcOtherIncome;
  missing(s, /wvHeptcOtherIncome/);
  for (const p of [true, false]) assert.match(JSON.stringify(credits(filed(s, p))), /wvHeptcOtherIncome/);
  if (s.homeOverrides) s.homeOverrides.annualPropertyBill = 1015;
  assert.equal(run(s).credit("wv-homestead-excess-property-tax-credit"), 12);
});
test("WV minimum net benefits at federal taxable ceiling", () => {
  const s = owner(70, 40000, 2200);
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 8000, taxable: 6800 };
  total(s, g.wvKnown[0]);
  for (const p of [true, false])
    assert.equal(
      value(credits(filed(s, p))).returnLines["credit:wv-homestead-excess-property-tax-credit:applied"],
      280,
    );
});
test("WV claim year, January 1 and disability-only owners", () => {
  for (const paid of [undefined, 200]) {
    const s = owner(64, 20000, 2000, paid);
    const a = s.filingUnit.adults[0];
    a.januaryFirstBirthday = true;
    total(s, g.wvKnown[1]);
    for (const p of [true, false])
      assert.equal(value(credits(filed(s, p))).returnLines["credit:wv-senior-citizens-property-tax-credit:applied"], 0);
    delete s.homeOverrides;
    s.seniorResidence = "launch-2026";
    assert.equal(run(s).tax("property"), g.wvBill[0]);
    a.age = 48;
    a.januaryFirstBirthday = false;
    a.wvDisabled = true;
    assert.equal(run(s).tax("property"), g.wvBill[1]);
    assert.equal(run(s).credit("wv-senior-citizens-property-tax-credit"), 200);
  }
});
for (const [i, wage, bill, paid] of [
  [2, 20000, 15, 5],
  [3, 0, 401, 200],
])
  test(`WV feasible gross bill from ${paid}`, () => {
    const s = owner(70, wage, bill, paid);
    assert.ok(s.homeOverrides);
    s.homeOverrides.propertyReliefAlreadyIncluded = false;
    total(s, g.wvKnown[i]);
    for (const p of [true, false]) value(credits(filed(s, p)));
  });
test("WV HEPTC subtracts entitlement even below the SCTC refund floor", () => {
  const r = run(owner(70, 0, 20, 9));
  assert.deepEqual(
    [r.credit("wv-senior-citizens-property-tax-credit"), r.credit("wv-homestead-excess-property-tax-credit")],
    g.wvOffset,
  );
});
test("VA and WV saved claim editor", () => {
  for (const home of ["US-VA", "US-WV"] as const) {
    const s = sample(home, 58, 20000);
    s.tenure = "owner";
    const field = fieldsFor("Retirement", s, viewSchema.parse({ destination: home })).find(
      f => f.id === (home === "US-VA" ? "vaDisabilityIncome-1" : "wvHeptcOtherIncome"),
    );
    assert.ok(field?.set);
    field.set("10000");
    const unit = saved(s).filingUnit;
    assert.equal(home === "US-VA" ? unit.adults[0].vaDisabilityIncome : unit.wvHeptcOtherIncome, 10000);
  }
});

test("VA dependent filer with exempt income is below the filing threshold", () => {
  const s = sample("US-VA", 70, 0);
  Object.assign(s.filingUnit.adults[0], {
    claimableAsDependent: true,
    annualQualifyingPension: 20000,
    vaPension: "railroad",
  });
  for (const p of [true, false]) for (const b of bases(filed(s, p))) assert.equal(b.taxableIncome, 0);
  // The federal dependent deduction also clears $9,000 of pension in a household.
  s.filingUnit.adults[0].annualQualifyingPension = 9000;
  total(s, 0);
  for (const p of [true, false]) for (const b of bases(filed(s, p))) assert.equal(b.taxableIncome, 0);
});
test("VA one disability election changes both age columns", () => {
  const s = sample("US-VA", 68, 40000, 40000);
  s.filingUnit.adults[0].vaDisabilityIncome = 20000;
  for (const p of [true, false]) {
    const input = filed(s, p);
    for (const b of bases(input)) {
      assert.equal(b.subtractions, 27000);
      assert.equal(b.returnLines["ageDeduction:adult-1"], 7000);
      assert.equal(b.returnLines["ageDeduction:adult-0"], 0);
    }
    const separate = value(calculateStateBase(input, { ...opts, filing: "independent-returns" }));
    assert.deepEqual(
      separate.map(b => b.subtractions),
      [20000, 7000],
    );
  }
});
test("VA 114 excludes the federally deducted portion and follows the payer", () => {
  const s = sample("US-VA", 66, 25000, 5000);
  Object.assign(s.filingUnit.adults[0], { annualHealthPremium: 5000, healthPremiumTreatment: "after-tax" });
  for (const p of [true, false]) {
    const input = filed(s, p);
    const split = value(calculateStateBase(input, { ...opts, filing: "independent-returns" }));
    assert.deepEqual(
      split.map(b => b.deduction),
      [13750, 8750],
    );
    input.elections.federal = "itemized-sales-tax";
    input.elections.state = "itemized";
    const lines = federalLines(input);
    lines.additionalLines = { ...lines.additionalLines, medicalDeduction: 2750 };
    for (const b of bases(input)) assert.equal(b.returnLines["premiumDeduction:adult-0"], 2250);
  }
});
test("WV material gross bill on filed and saved returns, positive and unknown receipts", () => {
  const s = owner(70, 20000, 216, 200);
  assert.ok(s.homeOverrides);
  s.homeOverrides.propertyReliefAlreadyIncluded = false;
  missing(s, /annualPropertyBill/);
  for (const p of [true, false]) filedGap(filed(s, p), /annualPropertyBill/);
  delete s.homeOverrides.wvSctcTax;
  missing(s, /wvSctcTax/);
  for (const p of [true, false]) filedGap(filed(s, p), /wvSctcTax/);
  s.filingUnit.adults[0].grossAnnualWages = 50000;
  missing(s, /annualPropertyBill/);
  for (const p of [true, false]) filedGap(filed(s, p), /annualPropertyBill/);
});
test("WV zero SCTC-A confirms the gross bill even for an eligible owner", () => {
  const [bill, tax, signed] = round2.wvUnenrolled;
  const s = owner(70, 20000, bill, 0);
  assert.ok(s.homeOverrides);
  s.homeOverrides.propertyReliefAlreadyIncluded = false;
  total(s, signed);
  assert.equal(run(s).tax("property"), bill);
  for (const p of [true, false]) assert.equal(value(credits(filed(s, p))).netIncomeTax, tax);
  // No enrollment still permits the independent HEPTC.
  s.homeOverrides.annualPropertyBill = 1200;
  assert.equal(run(s).credit("wv-homestead-excess-property-tax-credit"), 400);
  for (const p of [true, false]) assert.equal(value(credits(filed(s, p))).netIncomeTax, tax - 400);
  s.seniorResidence = "launch-2026";
  total(s, signed + 1200 - bill - 400);
});
test("WV ineligible January birthday cannot reduce a gross bill", () => {
  const s = owner(64, 20000, 2000, 200);
  s.filingUnit.adults[0].januaryFirstBirthday = true;
  assert.ok(s.homeOverrides);
  s.homeOverrides.propertyReliefAlreadyIncluded = false;
  total(s, g.wvKnown[1]);
});
test("WV disability alone routes younger working owners to the assumed parcel", () => {
  const s = sample("US-WV", 50, 20000);
  s.filingUnit.adults[0].wvDisabled = true;
  s.tenure = "owner";
  s.seniorResidence = "launch-2026";
  assert.equal(run(s).tax("property"), 2000);
});

test("VA joint filed interest can change the spouse adjustment even when both endpoints agree", () => {
  for (const p of [false, true]) {
    const s = sample("US-VA", 68, 0, 0);
    filedGap(filed(s, p, 100000), /allocation/i);
    for (const b of bases(filed(s, p, 20000))) assert.equal(b.taxableIncome, 0);
    for (const a of s.filingUnit.adults) a.grossAnnualWages = 100000;
    for (const b of bases(filed(s, p, 5000))) assert.equal(b.taxableIncome, 184040);
  }
});
test("WV omitted disability on a wage-only return remains material after a negative survivor answer", () => {
  const s = sample("US-WV", 50, 50000);
  delete s.filingUnit.adults[0].wvDisabled;
  total(s, g.wvSurvivor[0]);
  for (const p of [false, true]) filedGap(filed(s, p), /wvDisabled/);
});

test("VA joint filed losses need a spouse allocation only when material", () => {
  const [taxable, endpoint, balanced] = round2.vaLoss;
  const s = sample("US-VA", 68, 50000, 50000);
  for (const p of [true, false]) {
    const input = filed(s, p, -40000);
    filedGap(input, /incomeAllocation/);
    const separate = calculateStateBase(input, { ...opts, filing: "independent-returns" });
    assert.equal(separate.status, "incomplete");
    assert.match(JSON.stringify(separate), /incomeAllocation/);
    input.jurisdictionInputs.saRetirementBound = "ordinary";
    for (const share of [0, -20000, -40000]) {
      input.jurisdictionInputs.vaFirstOtherIncome = share;
      for (const b of bases(input)) assert.equal(b.taxableIncome, taxable);
      assert.equal(value(credits(input)).netIncomeTax, share === -20000 ? balanced : endpoint);
    }
    for (const b of bases(filed(s, p, -1))) assert.equal(b.taxableIncome, 79039);
  }
});

test("VA claimable itemizer owes only payroll when medical expenses exhaust income", () => {
  const [federal, deduction, signed] = round2.vaDependent;
  const s = sample("US-VA", 40, 12000);
  s.filingUnit.adults[0].claimableAsDependent = true;
  // inputFor computes the federal credit before the dependent flag is copied over.
  function dependent(p: boolean, itemize: boolean) {
    const input = filed(s, p, 0, itemize);
    federalLines(input).earnedIncomeCredit = 0;
    return input;
  }
  s.household.annualUnreimbursedMedical = 21000;
  total(s, signed);
  for (const p of [true, false]) {
    const input = dependent(p, true);
    assert.equal(federalLines(input).additionalLines.medicalDeduction, federal);
    for (const b of bases(input)) {
      assert.equal(b.deduction, deduction);
      assert.equal(b.taxableIncome, 0);
    }
    filedGap(dependent(p, false), /claimableAsDependent/);
  }
  s.household.annualUnreimbursedMedical = 13200;
  total(s, signed);
  s.household.annualUnreimbursedMedical = 12000;
  missing(s, /claimableAsDependent/);
  for (const p of [true, false]) filedGap(dependent(p, true), /claimableAsDependent/);
});

test("VA code 114 covers the payer's prepaid funeral policy separately from medical premiums", () => {
  const [taxable, tax, signed] = round2.vaFuneral;
  const s = sample("US-VA", 66, 30000);
  const a = s.filingUnit.adults[0];
  a.vaFuneralPremium = 5000;
  total(s, signed);
  for (const p of [true, false]) {
    const input = filed(s, p);
    for (const b of bases(input)) assert.equal(b.taxableIncome, taxable);
    assert.equal(value(credits(input)).netIncomeTax, tax);
  }
  a.vaFuneralPremium = 4999.5;
  assert.equal(run(s).income.stateReturn.bases[0].taxableIncome, taxable);
  a.vaFuneralPremium = 5000;
  a.age = 65;
  assert.equal(run(s).income.stateReturn.bases[0].taxableIncome, 7520);
  a.age = 66;
  Object.assign(a, { annualHealthPremium: 1000, healthPremiumTreatment: "after-tax" });
  assert.equal(run(s).income.stateReturn.bases[0].taxableIncome, taxable - 1000);
  s.household.annualUnreimbursedMedical = 21000;
  for (const p of [true, false])
    for (const b of bases(filed(s, p, 0, true))) assert.equal(b.returnLines["premiumDeduction:adult-0"], 5000);
});

test("VA funeral premium editor follows the payer on separate returns and clears on request", () => {
  for (const wages of [
    [25000, 5000],
    [5000, 25000],
  ]) {
    const s = sample("US-VA", 66, ...wages);
    const fields = fieldsFor("Retirement", s, viewSchema.parse({ destination: s.home }));
    const premiums = fields.filter(f => f.id.startsWith("vaFuneralPremium-"));
    assert.equal(premiums.length, 2);
    for (const f of premiums) {
      assert.ok(f.set);
      f.set("5000");
    }
    for (const p of [true, false]) {
      const split = value(calculateStateBase(filed(saved(s), p), { ...opts, filing: "independent-returns" }));
      assert.deepEqual(
        split.map(b => b.deduction),
        wages.map(w => (w === 25000 ? 13750 : 8750)),
      );
    }
    for (const f of premiums) f.set?.("");
    for (const a of saved(s).filingUnit.adults) assert.equal(a.vaFuneralPremium, undefined);
  }
});
