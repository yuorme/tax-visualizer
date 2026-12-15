import assert from "node:assert/strict";
import test from "node:test";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { minCombinedBox5 } from "../../../src/us/engine/federal/seniors.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { decimalSum } from "../../../src/us/engine/wage-arithmetic.ts";
import { complete, household, year } from "../p414-midwest/production.ts";
import goldens from "./returns.json" with { type: "json" };

const moData = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-MO") };
const noLocal = { cityEffectivePercentOfGross: 0, countyEffectivePercentOfGross: 0 };
const rent = { monthlyQualifyingRent: 1000, qualifyingRentMonths: 12 };

function withPensions(
  s: UsScenario,
  moPensions: NonNullable<NonNullable<UsScenario["homeOverrides"]>["moPensions"]>,
): UsScenario {
  const copy = structuredClone(s);
  copy.homeOverrides = { home: "US-MO", year: 2026, ...copy.homeOverrides, moPensions };
  return copy;
}

function withNontaxable(s: UsScenario, updates: Record<number, number>): UsScenario {
  const copy = structuredClone(s);
  for (const [index, value] of Object.entries(updates)) {
    const ss = copy.filingUnit.adults[Number(index)]?.socialSecurityBenefits;
    assert.ok(ss);
    ss.nontaxable = value;
  }
  return copy;
}

function gap(s: UsScenario, path: string) {
  const bar = calculateHousehold(s, moData).results[0];
  assert.equal(bar.tax.netYearlyTax, null);
  assert.ok(
    bar.incomeTax.status === "incomplete" && bar.incomeTax.gaps.some(g => g.path === path),
    `expected ${path} gap, got ${JSON.stringify(bar.incomeTax)}`,
  );
}

function filedInput(s: UsScenario, ref: UsScenario = s) {
  const { bar, income } = complete(ref, moData);
  const { quantities } = calculateHousehold(ref, moData);
  assert.ok(quantities.workers.status === "complete");
  const fedSub =
    income.stateReturn.bases[0].returnLines.combinedFederalTaxSubtraction ??
    income.stateReturn.bases[0].federalTaxSubtraction;
  return {
    input: {
      data: moData.jurisdictions[0],
      quantities,
      workers: quantities.workers.value,
      filingUnit: s.filingUnit,
      jurisdictionInputs: {
        ...bar.inputs,
        moPensions: s.homeOverrides?.moPensions,
        moPtcEligible: s.homeOverrides?.moPtcEligible,
        ordinaryPrivatePension: undefined,
      },
      elections: income.elections,
      pass: "final" as const,
      federal: { pass: "final" as const, lines: income.federal },
      federalTaxSubtraction: fedSub,
    },
    options: {
      federalData: year.federal,
      itemizedIncomeOrSalesTax: income.estimatedStateLocalIncomeTaxPaid.value,
    },
  };
}

function filedStateTax(s: UsScenario, ref: UsScenario = s, moPtcAwardBound?: "high" | "low") {
  const { input: filed, options } = filedInput(s, ref);
  const input = { ...filed, jurisdictionInputs: { ...filed.jurisdictionInputs, moPtcAwardBound } };
  const bases = calculateStateBase(input, options);
  if (bases.status === "incomplete") return bases;
  const selectedUnits = bases.value.map(base => {
    const schedule = calculateStateSchedule({ ...input, base });
    assert.ok(schedule.status === "complete");
    return { base, schedule: schedule.value };
  });
  const credits = createStateCreditCalculator({ federalData: year.federal, selectedUnits });
  let state = 0;
  for (const unit of selectedUnits) {
    const tax = credits({ ...input, ...unit });
    if (tax.status === "incomplete") return tax;
    state = decimalSum(state, tax.value.netIncomeTax);
  }
  return { status: "complete" as const, value: state, bases: bases.value };
}

test("Missouri completes senior itemizer with $100 unclassified pension on both paths", () => {
  const s = household("US-MO", {
    wages: [60000],
    adultAge: 67,
    entries: { ...rent, annualCharitableGifts: 25000 },
    overrides: noLocal,
  });
  const adult = s.filingUnit.adults[0];
  adult.annualQualifyingPension = 100;
  const g = goldens.itemizerSmallPension;
  const r = complete(s, moData);
  assert.equal(r.income.elections.federal, "itemized-income-tax");
  assert.equal(r.income.elections.state, "itemized");
  assert.equal(r.income.federal.netIncomeTax, g.federal);
  assert.equal(r.tax("state-income"), g.state);
  assert.equal(r.bar.tax.netYearlyTax, g.total);

  const filed = filedStateTax(s);
  assert.ok(filed.status === "complete");
  assert.equal(filed.value, g.state);

  for (const type of [{ public: 0 }, { public: 100 }, { public: 0, military: 100 }, { public: 0, railroad: 100 }]) {
    const classified = complete(withPensions(s, { [adult.id]: type }), moData);
    const exempt = Object.values(type).some(Boolean);
    assert.equal(classified.tax("state-income"), exempt ? g.exemptState : g.state);
    assert.equal(classified.bar.tax.netYearlyTax, exempt ? g.exemptTotal : g.total);
  }
});

test("Missouri completes joint return with $1 unclassified pension on both paths", () => {
  const s = household("US-MO", {
    status: "married-filing-jointly",
    wages: [40000, 40000],
    adultAge: 67,
    entries: rent,
    overrides: noLocal,
  });
  s.filingUnit.adults[0].annualQualifyingPension = 1;
  const g = goldens.jointDollarPension;
  for (const reversed of [false, true]) {
    if (reversed) s.filingUnit.adults.reverse();
    const r = complete(s, moData);
    assert.equal(r.income.federal.netIncomeTax, g.federal);
    assert.equal(r.tax("state-income"), g.state);
    assert.equal(r.bar.tax.netYearlyTax, g.total);
    const filed = filedStateTax(s);
    assert.ok(filed.status === "complete");
    assert.equal(filed.value, g.state);
  }
  const id = s.filingUnit.adults.find(a => a.annualQualifyingPension === 1)?.id;
  assert.ok(id);
  for (const type of [{ public: 0 }, { public: 1 }, { public: 0, military: 1 }]) {
    assert.equal(complete(withPensions(s, { [id]: type }), moData).bar.tax.netYearlyTax, g.total);
  }
});

test("Missouri Pub. 915 bound completes joint Social Security return with $0 spread on both paths", () => {
  const s = household("US-MO", {
    status: "married-filing-jointly",
    wages: [40000, 40000],
    adultAge: 67,
    entries: rent,
    overrides: noLocal,
  });
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 10000, taxable: 8500, nontaxable: 1500 };
  s.filingUnit.adults[1].socialSecurityBenefits = { gross: 10001, taxable: 8500 };
  const g = goldens.jointRepaymentZeroSpread;
  for (const reversed of [false, true]) {
    if (reversed) s.filingUnit.adults.reverse();
    const r = complete(s, moData);
    assert.equal(r.income.federal.netIncomeTax, g.federal);
    assert.equal(r.tax("state-income"), g.state);
    assert.equal(r.bar.tax.netYearlyTax, g.total);
    const filed = filedStateTax(s);
    assert.ok(filed.status === "complete");
    assert.equal(filed.value, g.state);
  }
  const omittedIdx = s.filingUnit.adults.findIndex(a => a.socialSecurityBenefits?.nontaxable === undefined);
  assert.ok(omittedIdx >= 0);
  for (const nontaxable of [1499.42, 1500, 1501]) {
    assert.equal(complete(withNontaxable(s, { [omittedIdx]: nontaxable }), moData).bar.tax.netYearlyTax, g.total);
  }
});

test("Missouri honors exact $15.00 vs $15.01 and $16.00 materiality boundaries across all guards", () => {
  // 1. Standard-deduction single pension: $15 passes, $16 gaps (both household and filed).
  const std15 = household("US-MO", { wages: [60000], adultAge: 67, overrides: noLocal });
  std15.filingUnit.adults[0].annualQualifyingPension = 335;
  const gStd = goldens.standardBoundary15;
  const rStd = complete(std15, moData);
  assert.equal(rStd.tax("state-income"), gStd.state);
  assert.equal(rStd.bar.tax.netYearlyTax, gStd.total);
  const fStd = filedStateTax(std15);
  assert.ok(fStd.status === "complete" && fStd.value === gStd.state);

  const std16 = structuredClone(std15);
  std16.filingUnit.adults[0].annualQualifyingPension = 340;
  gap(std16, "moPensions");
  const fStd16 = filedStateTax(std16, withPensions(std16, { "adult-0": { public: 0 } }));
  assert.ok(fStd16.status === "incomplete" && fStd16.gaps.some(x => x.path === "moPensions"));

  // 2. Itemized-income-tax continuous 32%/35% boundary: $14.98 passes, exact $15.01 gaps.
  const mkHighOwner = (wage: number) => {
    const s = household("US-MO", {
      wages: [wage],
      adultAge: 67,
      tenure: "owner",
      entries: { annualMortgageInterest: 20000 },
      overrides: { ...noLocal, annualPropertyBill: 0, propertyReliefAlreadyIncluded: true },
    });
    s.filingUnit.adults[0].annualQualifyingPension = 489;
    return s;
  };
  const pass1498 = mkHighOwner(287374);
  const gPass = goldens.itemizerCentsBoundary.pass1498;
  const rPass = complete(pass1498, moData);
  assert.equal(rPass.income.federal.netIncomeTax, gPass.federal);
  assert.equal(rPass.tax("state-income"), gPass.state);
  assert.equal(rPass.income.score, gPass.score);
  const rPassMil = complete(withPensions(pass1498, { "adult-0": { public: 0, military: 489 } }), moData);
  assert.equal(rPassMil.income.score, gPass.exemptScore);
  assert.equal(decimalSum(rPass.income.score, -rPassMil.income.score), 14.98);

  const gap1501 = mkHighOwner(287373);
  gap(gap1501, "moPensions");
  const gGap = goldens.itemizerCentsBoundary.gap1501;
  const rGapOrd = complete(withPensions(gap1501, { "adult-0": { public: 0 } }), moData);
  const rGapMil = complete(withPensions(gap1501, { "adult-0": { public: 0, military: 489 } }), moData);
  assert.equal(rGapOrd.income.score, gGap.score);
  assert.equal(rGapMil.income.score, gGap.exemptScore);
  assert.equal(decimalSum(rGapOrd.income.score, -rGapMil.income.score), 15.01);

  // 3. Interior federal tax-table step: endpoints differ by only $6, true spread is $15.00 (passes) vs $16.00 (gaps).
  const mkStep = (wage: number) => {
    const s = household("US-MO", {
      wages: [wage],
      adultAge: 60,
      tenure: "owner",
      entries: { annualMortgageInterest: 20000 },
      overrides: { ...noLocal, annualPropertyBill: 0, propertyReliefAlreadyIncluded: true, moPtcEligible: false },
    });
    s.filingUnit.adults[0].annualQualifyingPension = 362;
    return s;
  };
  const step15 = mkStep(118683);
  const rStep15 = complete(step15, moData);
  assert.equal(rStep15.income.score, goldens.interiorTaxTableStep.pass15.score);
  const rStep15Max = complete(withPensions(step15, { "adult-0": { public: 0, military: 52 } }), moData);
  const rStep15Min = complete(withPensions(step15, { "adult-0": { public: 0, military: 356 } }), moData);
  assert.equal(rStep15Max.income.score, goldens.interiorTaxTableStep.pass15.maxScore);
  assert.equal(rStep15Min.income.score, goldens.interiorTaxTableStep.pass15.minScore);
  assert.equal(decimalSum(rStep15Max.income.score, -rStep15Min.income.score), 15);

  const step16 = mkStep(118684);
  gap(step16, "moPensions");
  const rStep16Max = complete(withPensions(step16, { "adult-0": { public: 0, military: 32 } }), moData);
  const rStep16Min = complete(withPensions(step16, { "adult-0": { public: 0, military: 357 } }), moData);
  assert.equal(rStep16Max.income.score, goldens.interiorTaxTableStep.gap16.maxScore);
  assert.equal(rStep16Min.income.score, goldens.interiorTaxTableStep.gap16.minScore);
  assert.equal(decimalSum(rStep16Max.income.score, -rStep16Min.income.score), 16);

  // 4. Joint Social Security repayment guard: exact $15.00 passes, $16.00 gaps (both household and filed).
  const mkRepay = (gross1: number) => {
    const s = household("US-MO", {
      status: "married-filing-jointly",
      wages: [40000, 40000],
      adultAge: 67,
      overrides: { ...noLocal, moPensions: { "adult-0": { public: 10000 } } },
    });
    s.filingUnit.adults[0].annualQualifyingPension = 10000;
    s.filingUnit.adults[0].socialSecurityBenefits = { gross: 10000, taxable: 8500, nontaxable: 1500 };
    s.filingUnit.adults[1].socialSecurityBenefits = { gross: gross1, taxable: 8500 };
    return s;
  };
  const rep15 = mkRepay(10800);
  const gRep = goldens.jointRepaymentBoundary15;
  const rRep15 = complete(rep15, moData);
  assert.equal(rRep15.tax("state-income"), gRep.state);
  assert.equal(rRep15.bar.tax.netYearlyTax, gRep.total);
  const fRep15 = filedStateTax(rep15);
  assert.ok(fRep15.status === "complete" && fRep15.value === gRep.state);
  assert.equal(complete(withNontaxable(rep15, { 1: 1499.42 }), moData).bar.tax.netYearlyTax, gRep.maxTotal);

  const rep16 = mkRepay(10850);
  gap(rep16, "socialSecurityBenefits.nontaxable");
  const fRep16 = filedStateTax(rep16, withNontaxable(rep16, { 1: 2350 }));
  assert.ok(fRep16.status === "incomplete" && fRep16.gaps.some(x => x.path === "socialSecurityBenefits.nontaxable"));
});

test("Missouri preserves gaps for adversarial non-monotone pension and repayment interactions", () => {
  // 1. $1 joint pension at a 0.5% spouse-share rounding cliff ($73 state spread).
  const cliff = household("US-MO", {
    status: "married-filing-jointly",
    wages: [999, 199000],
    adultAge: 67,
    overrides: noLocal,
  });
  cliff.filingUnit.adults[0].annualQualifyingPension = 1;
  gap(cliff, "moPensions");
  const fCliff = filedStateTax(cliff, withPensions(cliff, { "adult-0": { public: 0 } }));
  assert.ok(fCliff.status === "incomplete" && fCliff.gaps.some(x => x.path === "moPensions"));

  // 2. Single filer with SS + pension where public pension is worse than ordinary private.
  const ssPub = household("US-MO", { wages: [15000], adultAge: 67, overrides: noLocal });
  ssPub.filingUnit.adults[0].annualQualifyingPension = 6000;
  ssPub.filingUnit.adults[0].socialSecurityBenefits = { gross: 12000, taxable: 10000, nontaxable: 2000 };
  gap(ssPub, "moPensions");
  const fSsPub = filedStateTax(ssPub, withPensions(ssPub, { "adult-0": { public: 0 } }));
  assert.ok(fSsPub.status === "incomplete" && fSsPub.gaps.some(x => x.path === "moPensions"));

  // 3. Joint lower-earning spouse pension where military is worse than public ($43 spread).
  const lowSpouse = household("US-MO", {
    status: "married-filing-jointly",
    wages: [10000, 50000],
    adultAge: 67,
    overrides: noLocal,
  });
  lowSpouse.filingUnit.adults[0].annualQualifyingPension = 10000;
  gap(lowSpouse, "moPensions");
  const fLow = filedStateTax(lowSpouse, withPensions(lowSpouse, { "adult-0": { public: 10000 } }));
  assert.ok(fLow.status === "incomplete" && fLow.gaps.some(x => x.path === "moPensions"));

  // 4. V-shaped convex public-pension + SS interior kink (endpoints match within $0 tax, interior kink differs by $17).
  const vKink = household("US-MO", {
    status: "married-filing-jointly",
    wages: [40000, 40000],
    adultAge: 67,
    overrides: { ...noLocal, moPensions: { "adult-0": { public: 8850 }, "adult-1": { public: 8150 } } },
  });
  vKink.filingUnit.adults[0].annualQualifyingPension = 8850;
  vKink.filingUnit.adults[1].annualQualifyingPension = 8150;
  vKink.filingUnit.adults[0].socialSecurityBenefits = { gross: 11800, taxable: 8500 };
  vKink.filingUnit.adults[1].socialSecurityBenefits = { gross: 10000, taxable: 8500, nontaxable: 1500 };
  gap(vKink, "socialSecurityBenefits.nontaxable");
  const fVKink = filedStateTax(vKink, withNontaxable(vKink, { 0: 3300 }));
  assert.ok(fVKink.status === "incomplete" && fVKink.gaps.some(x => x.path === "socialSecurityBenefits.nontaxable"));

  // 5. Small pension crossing MO federal-tax deduction $100,000 AGI band (5% -> 15%).
  const band = household("US-MO", { wages: [99950], adultAge: 67, overrides: noLocal });
  band.filingUnit.adults[0].annualQualifyingPension = 100;
  gap(band, "moPensions");
  const fBand = filedStateTax(band, withPensions(band, { "adult-0": { public: 0 } }));
  assert.ok(fBand.status === "incomplete" && fBand.gaps.some(x => x.path === "moPensions"));
});

test("Missouri covers every entry and early-return path in retirement, base and MO-PTS guards", () => {
  // 1. Direct MO-PTS credit Pub. 915 tightening (both household and direct filed credit calculator).
  const pts = household("US-MO", { wages: [24000], adultAge: 67, entries: rent, overrides: noLocal });
  pts.filingUnit.adults[0].socialSecurityBenefits = { gross: 12000, taxable: 10200 };
  const gPts = goldens.moPtsPub915;
  const rPts = complete(pts, moData);
  assert.equal(rPts.credit("mo-property-relief-deferred"), gPts.credit);
  assert.equal(rPts.tax("state-income"), gPts.state);
  assert.equal(rPts.bar.tax.netYearlyTax, gPts.total);
  const fPts = filedStateTax(pts);
  assert.ok(fPts.status === "complete" && fPts.value === gPts.state);

  // 2. Deduction absorbs all income (boundedHousehold / line6 <= deduction): bypasses both guards.
  const lowJoint = household("US-MO", {
    status: "married-filing-jointly",
    wages: [12000, 12000],
    adultAge: 67,
    entries: { monthlyQualifyingRent: 0, qualifyingRentMonths: 0 },
    overrides: noLocal,
  });
  lowJoint.filingUnit.adults[0].annualQualifyingPension = 2000;
  lowJoint.filingUnit.adults[0].socialSecurityBenefits = { gross: 5000, taxable: 500 };
  lowJoint.filingUnit.adults[1].socialSecurityBenefits = { gross: 5000, taxable: 500 };
  const rLow = complete(lowJoint, moData);
  assert.equal(rLow.tax("state-income"), 0);
  const fLow = filedStateTax(lowJoint);
  assert.ok(fLow.status === "complete" && fLow.value === 0);

  // 3. Partially classified joint pensions: preserves spouse 0 public classification while bounding spouse 1.
  const partial = household("US-MO", {
    status: "married-filing-jointly",
    wages: [30000, 30000],
    adultAge: 67,
    overrides: { ...noLocal, moPensions: { "adult-0": { public: 20000 } } },
  });
  partial.filingUnit.adults[0].annualQualifyingPension = 20000;
  partial.filingUnit.adults[1].annualQualifyingPension = 100;
  const rPartial = complete(partial, moData);
  assert.equal(rPartial.income.stateReturn.bases[0].returnLines.pensionAndSocialSecurityExemption, 20000);
  const fPartial = filedStateTax(partial);
  assert.ok(fPartial.status === "complete" && fPartial.value === rPartial.tax("state-income"));

  // 4. Both spouses unclassified: $100 each ($9 spread -> completes), $200 each ($19 spread -> gaps).
  const bothSmall = household("US-MO", {
    status: "married-filing-jointly",
    wages: [40000, 40000],
    adultAge: 67,
    overrides: noLocal,
  });
  bothSmall.filingUnit.adults[0].annualQualifyingPension = 100;
  bothSmall.filingUnit.adults[1].annualQualifyingPension = 100;
  assert.ok(complete(bothSmall, moData).bar.tax.eligibleForRanking);
  assert.equal(filedStateTax(bothSmall).status, "complete");

  const bothBig = structuredClone(bothSmall);
  bothBig.filingUnit.adults[0].annualQualifyingPension = 200;
  bothBig.filingUnit.adults[1].annualQualifyingPension = 200;
  gap(bothBig, "moPensions");

  // 5. Invalid explicit moPensions (classified > pension) still throws on both paths.
  const invalid = household("US-MO", {
    wages: [60000],
    adultAge: 67,
    overrides: { ...noLocal, moPensions: { "adult-0": { public: 200 } } },
  });
  invalid.filingUnit.adults[0].annualQualifyingPension = 100;
  gap(invalid, "moPensions");
  const badFiled = filedStateTax(invalid, withPensions(invalid, { "adult-0": { public: 0 } }));
  assert.ok(badFiled.status === "incomplete" && badFiled.gaps.some(g => g.path === "moPensions"));

  // 6. Under-62 SSDI guard is preserved and never hidden by pension or net-benefit guards.
  const ssdi = household("US-MO", {
    status: "married-filing-jointly",
    wages: [40000, 40000],
    adultAge: 60,
    overrides: { ...noLocal, moPtcEligible: false },
  });
  ssdi.filingUnit.adults[0].annualQualifyingPension = 100;
  ssdi.filingUnit.adults[0].socialSecurityBenefits = { gross: 10000, taxable: 8500, nontaxable: 1500 };
  ssdi.filingUnit.adults[1].socialSecurityBenefits = { gross: 10001, taxable: 8500 };
  gap(ssdi, "moFullYearSsdi");
  const older = structuredClone(ssdi);
  for (const adult of older.filingUnit.adults) adult.age = 67;
  const missingSsdi = filedStateTax(ssdi, older);
  assert.ok(missingSsdi.status === "incomplete" && missingSsdi.gaps.some(g => g.path === "moFullYearSsdi"));

  // 7. Single-spouse Social Security on joint return has no allocation uncertainty.
  const oneSs = household("US-MO", {
    status: "married-filing-jointly",
    wages: [40000, 40000],
    adultAge: 67,
    overrides: noLocal,
  });
  oneSs.filingUnit.adults[0].socialSecurityBenefits = { gross: 10000, taxable: 8500 };
  assert.ok(complete(oneSs, moData).bar.tax.eligibleForRanking);
  assert.equal(filedStateTax(oneSs).status, "complete");

  // 8. Combined sub-$15 pension ($5) + sub-$15 repayment ($12) = $17 > $15 gaps.
  const combined = household("US-MO", {
    status: "married-filing-jointly",
    wages: [40000, 40000],
    adultAge: 67,
    overrides: { ...noLocal, moPensions: { "adult-0": { public: 10000 } } },
  });
  combined.filingUnit.adults[0].annualQualifyingPension = 10000;
  combined.filingUnit.adults[1].annualQualifyingPension = 100;
  combined.filingUnit.adults[0].socialSecurityBenefits = { gross: 10000, taxable: 8500, nontaxable: 1500 };
  combined.filingUnit.adults[1].socialSecurityBenefits = { gross: 10650, taxable: 8500 };
  gap(combined, "moPensions");
});

for (const [i, [age, wages, pension, bill, mortgage, interior]] of [
  [60, 111625, 415, 37495, 0, 341],
  [67, 289540, 100, 30100, 20000, 90],
  [67, 288950, 600, 30101, 20000, 60],
].entries()) {
  test(`MO-A Part 2 checks interior payments at the SALT cap ($${wages} wages)`, () => {
    const s = household("US-MO", {
      wages: [wages],
      adultAge: age,
      tenure: "owner",
      entries: { annualMortgageInterest: mortgage },
      overrides: { ...noLocal, annualPropertyBill: bill, propertyReliefAlreadyIncluded: true, moPtcEligible: false },
    });
    s.filingUnit.adults[0].annualQualifyingPension = pension;
    const g = goldens.saltCap[i];
    const totals = [0, interior, pension].map(military => {
      const ref = withPensions(s, { "adult-0": { public: 0, military } });
      const r = complete(ref, moData);
      assert.equal(r.income.elections.federal, "itemized-income-tax");
      assert.equal(r.income.elections.state, "itemized");
      const filed = filedStateTax(ref);
      assert.ok(filed.status === "complete" && filed.value === r.tax("state-income"));
      return Math.round(Number(r.bar.tax.netYearlyTax) * 100) / 100;
    });
    assert.deepEqual(totals, [g.ordinary, g.interior, g.military]);
    assert.equal(decimalSum(Math.max(...totals), -Math.min(...totals)), g.spread);
    gap(s, "moPensions");
    const fixed = filedStateTax(s, withPensions(s, { "adult-0": { public: 0 } }));
    // Filed Schedule A holds the ordinary payment fixed. Only the $100 pension fits the limit.
    if (pension === 100) assert.ok(fixed.status === "complete" && fixed.value === 10315);
    else assert.ok(fixed.status === "incomplete" && fixed.gaps.some(g => g.path === "moPensions"));
  });
}

for (const [i, [w0, w1, p0, p1]] of [
  [40400, 39600, 1, 1],
  [40385, 39595, 10, 10],
  [40980, 40000, 1, 0],
].entries()) {
  test(`MO joint rounded shares with small pensions and $${w0} first wages agree on both paths`, () => {
    const s = household("US-MO", {
      status: "married-filing-jointly",
      wages: [w0, w1],
      adultAge: 67,
      entries: rent,
      overrides: noLocal,
    });
    const [a, b] = s.filingUnit.adults;
    a.annualQualifyingPension = p0;
    b.annualQualifyingPension = p1;
    if (!p1) {
      a.socialSecurityBenefits = { gross: 10000, taxable: 8500, nontaxable: 1500 };
      b.socialSecurityBenefits = { gross: 10050, taxable: 8500 };
    }
    const g = goldens.jointShare[i];
    const ref = withPensions(s, { [a.id]: { public: 0 }, [b.id]: { public: 0 } });
    const filed = filedStateTax(s, p1 ? ref : withNontaxable(ref, { 1: 1550 }));
    assert.ok(filed.status === "complete" && filed.value === g.state);
    const totals = new Set();
    for (const first of [{ public: 0 }, { public: p0 }, { public: 0, military: p0 }]) {
      for (const second of [{ public: 0 }, { public: p1 }, { public: 0, military: p1 }]) {
        const alt = withPensions(s, { [a.id]: first, [b.id]: second });
        for (const n of p1 ? [0] : [1499.42, 1550]) {
          totals.add(
            Math.round(Number(complete(p1 ? alt : withNontaxable(alt, { 1: n }), moData).bar.tax.netYearlyTax) * 100) /
              100,
          );
        }
      }
    }
    assert.deepEqual(totals, new Set([g.total, g.other]));
    const r = complete(s, moData);
    assert.equal(r.tax("state-income"), g.state);
    assert.equal(Math.round(Number(r.bar.tax.netYearlyTax) * 100) / 100, g.total);
  });
}

test("MO-PTS uses reachable Worksheet 1 taxable benefits on household, filed and direct credit paths", () => {
  const s = household("US-MO", { wages: [24000], adultAge: 67, entries: rent, overrides: noLocal });
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 12000, taxable: 2500 };
  const g = goldens.worksheetOne;
  const r = complete(s, moData);
  assert.equal(r.credit("mo-property-relief-deferred"), g.credit);
  assert.equal(r.bar.tax.netYearlyTax, g.total);
  assert.equal(r.tax("state-income"), g.state);
  const filed = filedStateTax(s);
  assert.ok(filed.status === "complete" && filed.value === g.state);
});

test("MO-A mixed public and private pension exposes $30 spread on both paths", () => {
  const s = household("US-MO", {
    wages: [24400],
    adultAge: 67,
    entries: { monthlyQualifyingRent: 0, qualifyingRentMonths: 0 },
    overrides: noLocal,
  });
  const a = s.filingUnit.adults[0];
  a.annualQualifyingPension = 1000;
  a.socialSecurityBenefits = { gross: 800, taxable: 400, nontaxable: 400 };
  const g = goldens.publicOverlap;
  for (const [pub, military, tax] of [
    [0, 0, g.ordinary],
    [1000, 0, g.ordinary],
    [0, 1000, g.military],
    [400, 0, g.mixed],
  ]) {
    const ref = withPensions(s, { [a.id]: { public: pub, military } });
    assert.equal(complete(ref, moData).tax("state-income"), tax);
    const filed = filedStateTax(ref);
    assert.ok(filed.status === "complete" && filed.value === tax);
  }
  gap(s, "moPensions");
  const filed = filedStateTax(s, withPensions(s, { [a.id]: { public: 0 } }));
  assert.ok(filed.status === "incomplete" && filed.gaps.some(g => g.path === "moPensions"));
});

test("Combined Box 5 inverts whole-dollar and exact-cent line 6b at their different lower limits", () => {
  const { filingUnit } = household("US-MO", { wages: [25000], adultAge: 67, overrides: noLocal });
  const a = filingUnit.adults[0];
  a.socialSecurityBenefits = { gross: 15000, taxable: 2500 };
  assert.equal(minCombinedBox5(filingUnit, year.federal, 27500), 9998);
  assert.equal(minCombinedBox5(filingUnit, year.federal), 2940.59);
  assert.equal(minCombinedBox5(filingUnit), 0);
  a.socialSecurityBenefits.taxable = 2500.25;
  assert.equal(minCombinedBox5(filingUnit, year.federal, 27500.25), 10001);
  a.socialSecurityBenefits.taxable = 8500.01;
  assert.equal(minCombinedBox5(filingUnit, year.federal, 108500.01), 10000.02);
});

test("MO joint share change one dollar inside the classification interval makes a $16 gap", () => {
  const s = household("US-MO", {
    status: "married-filing-jointly",
    wages: [38000, 41687],
    adultAge: 67,
    entries: rent,
    overrides: noLocal,
  });
  s.filingUnit.adults[1].annualQualifyingPension = 314;
  const g = goldens.jointInterior;
  const known = (pub: number, military: number) => withPensions(s, { "adult-1": { public: pub, military } });
  for (const [pub, military, state] of [
    [0, 0, g.ordinary],
    [314, 0, g.public],
    [0, 314, g.military],
    [0, 1, g.interior],
  ]) {
    assert.equal(complete(known(pub, military), moData).tax("state-income"), state);
  }
  gap(s, "moPensions");
  const filed = filedStateTax(s, known(0, 0));
  assert.ok(filed.status === "incomplete" && filed.gaps.some(g => g.path === "moPensions"));
});

test("MO standard zero chart covers every share for two pension-only seniors", () => {
  const s = household("US-MO", {
    status: "married-filing-jointly",
    wages: [0, 0],
    adultAge: 68,
    entries: { monthlyQualifyingRent: 0, qualifyingRentMonths: 12 },
    overrides: noLocal,
  });
  const [a, b] = s.filingUnit.adults;
  a.annualQualifyingPension = 25000;
  b.age = 66;
  b.annualQualifyingPension = 15000;
  const r = complete(s, moData);
  assert.equal(r.income.elections.federal, "standard");
  assert.equal(r.bar.tax.netYearlyTax, goldens.jointZeroChart);
  const filed = filedStateTax(s);
  assert.ok(filed.status === "complete" && filed.value === 0);
});

function cents(total: number | null) {
  assert.ok(total !== null);
  return Math.round(total * 100) / 100;
}

for (const kind of ["socialSecurityBenefits", "railroadEquivalentBenefits"] as const) {
  test(`Worksheet 1 admits both sides of the MO-PTS renter cutoff for ${kind}`, () => {
    const s = household("US-MO", { wages: [34197], adultAge: 67, entries: rent, overrides: noLocal });
    const a = s.filingUnit.adults[0];
    a[kind] = { gross: 4004, taxable: 3403 };
    const ref = structuredClone(s);
    const g = goldens.renterCutoff;
    for (const [nontaxable, award, total] of [
      [600, g.credit, g.repaid],
      [601, 0, g.gross],
    ]) {
      ref.filingUnit.adults[0][kind] = { ...a[kind], nontaxable };
      const r = complete(ref, moData);
      assert.equal(r.credit("mo-property-relief-deferred"), award);
      assert.equal(r.tax("state-income"), g.beforeCredit - award);
      assert.equal(cents(r.bar.tax.netYearlyTax), total);
      const filed = filedStateTax(ref);
      assert.ok(filed.status === "complete" && filed.value === g.beforeCredit - award);
    }
    gap(s, "moPtcHouseholdIncome");
    const filed = filedStateTax(s, ref);
    assert.ok(filed.status === "incomplete" && filed.gaps.some(g => g.path === "moPtcHouseholdIncome"));
    assert.equal(minCombinedBox5(s.filingUnit, year.federal, 37600), g.minNet);
  });
}

test("MO share crossover limits the subtotal to the attainable $15 spread on both paths", () => {
  const s = household("US-MO", {
    status: "married-filing-jointly",
    wages: [37852, 41835],
    adultAge: 67,
    entries: rent,
    overrides: noLocal,
  });
  const a = s.filingUnit.adults[1];
  a.annualQualifyingPension = 314;
  const g = goldens.attainableShare;
  for (const [pub, exempt, share, state] of [
    [0, 0, 0.47, g.ordinary],
    [314, 0, 0.47, g.public],
    [0, 312.57, 0.47, g.military],
    [0, 312.58, 0.48, g.military],
    [0, 314, 0.48, g.military],
  ]) {
    const ref = withPensions(s, { [a.id]: { public: pub, military: exempt } });
    const r = complete(ref, moData);
    assert.equal(r.income.stateReturn.bases[0].returnLines.spouseAgiShare, share);
    assert.equal(r.tax("state-income"), state);
    assert.equal(cents(r.bar.tax.netYearlyTax), cents(g.total + state - g.ordinary));
  }
  for (const reversed of [false, true]) {
    if (reversed) s.filingUnit.adults.reverse();
    const ref = withPensions(s, { [a.id]: { public: 0 } });
    const filed = filedStateTax(s, ref);
    assert.ok(filed.status === "complete" && filed.value === g.ordinary);
    assert.equal(cents(complete(s, moData).bar.tax.netYearlyTax), g.total);
  }
});

test("Worksheet 1 upper tier can contribute on either side of the full lower band", () => {
  const cases = [
    [33000, 2850],
    [33000, 2850.37],
    [32000, 4775],
  ];
  for (const [i, [wages, taxable]] of cases.entries()) {
    const { filingUnit } = household("US-MO", { wages: [wages], adultAge: 67, overrides: noLocal });
    filingUnit.adults[0].socialSecurityBenefits = { gross: 8000, taxable };
    assert.equal(minCombinedBox5(filingUnit, year.federal, decimalSum(wages, taxable)), goldens.upperTier[i]);
  }
});

test("MO line 12 band changes before the spouse share in a mixed pension", () => {
  const s = household("US-MO", {
    status: "married-filing-jointly",
    wages: [44109, 5573],
    adultAge: 67,
    entries: rent,
    overrides: noLocal,
  });
  const a = s.filingUnit.adults[1];
  a.annualQualifyingPension = 319;
  const g = goldens.line12Band;
  const known = (pub: number, military: number) => withPensions(s, { [a.id]: { public: pub, military } });
  for (const [pub, military, state] of [
    [0, 0, g.ordinary],
    [319, 0, g.public],
    [0, 319, g.military],
    [318, 1, g.mixed],
  ]) {
    const ref = known(pub, military);
    assert.equal(complete(ref, moData).tax("state-income"), state);
    const filed = filedStateTax(ref);
    assert.ok(filed.status === "complete" && filed.value === state);
  }
  gap(s, "moPensions");
  const filed = filedStateTax(s, known(0, 0));
  assert.ok(filed.status === "incomplete" && filed.gaps.some(g => g.path === "moPensions"));
});

test("MO-PTS first chart row beats both endpoints of a missing repayment", () => {
  const s = household("US-MO", {
    wages: [14000],
    adultAge: 67,
    entries: { ...rent, monthlyQualifyingRent: 42 },
    overrides: noLocal,
  });
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 1000, taxable: 0 };
  const g = goldens.firstRow;
  for (const [net, award] of [
    [0, g.actual],
    [301, g.first],
    [1000, g.second],
  ]) {
    const ref = withNontaxable(s, { 0: net });
    assert.equal(complete(ref, moData).credit("mo-property-relief-deferred"), award);
    const filed = filedStateTax(ref);
    assert.ok(filed.status === "complete" && filed.value === -award);
  }
  const ref = withNontaxable(s, { 0: 1000 });
  for (const bound of ["high", "low"] as const) {
    const filed = filedStateTax(s, ref, bound);
    assert.ok(filed.status === "complete" && filed.value === -(bound === "high" ? g.first : g.second));
  }
});

test("MO benefit allocation bounds exemption and spouse share together at $15", () => {
  const s = household("US-MO", {
    status: "married-filing-jointly",
    wages: [14444, 65556],
    adultAge: 67,
    entries: rent,
    overrides: { ...noLocal, moPensions: { "adult-0": { public: 10000 } } },
  });
  const [a, b] = s.filingUnit.adults;
  a.annualQualifyingPension = 10000;
  a.socialSecurityBenefits = { gross: 10000, taxable: 8500, nontaxable: 1500 };
  b.socialSecurityBenefits = { gross: 10760, taxable: 8500 };
  const g = goldens.benefitShare;
  for (const [net, state] of [
    [10760, g.state],
    [9999.42, g.maxState],
  ]) {
    const ref = withNontaxable(s, { 1: decimalSum(net, -8500) });
    assert.equal(complete(ref, moData).tax("state-income"), state);
    const filed = filedStateTax(ref);
    assert.ok(filed.status === "complete" && filed.value === state);
  }
  const filed = filedStateTax(s, withNontaxable(s, { 1: 2260 }));
  assert.ok(filed.status === "complete" && filed.value === g.state);
  assert.equal(complete(s, moData).bar.tax.netYearlyTax, g.total);
});
