import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase, stateBaseCandidates } from "../../../src/us/engine/state/base/index.ts";
import { filedTax } from "../../../src/us/engine/state/base/regions/sc/filed.ts";
import { pensionChoices } from "../../../src/us/engine/state/base/regions/sc/retirement.ts";
import { federalLines } from "../../../src/us/engine/state/base/shared.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { inputFor, complete as unpack } from "../p6a-sc/helpers.ts";
import { child, complete, household, year } from "../p414-midwest/production.ts";
import golden from "./review.json" with { type: "json" };
import round2 from "./round2.json" with { type: "json" };

const status = "married-filing-jointly";
const data = (s: UsScenario) => ({ ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) });
const result = (s: UsScenario) => complete(s, data(s));
const total = (s: UsScenario) => Number(result(s).bar.tax.netYearlyTax?.toFixed(2));
const saved = (s: UsScenario) => parseScenario(JSON.parse(JSON.stringify(s)));
const options = { federalData: year.federal };
function filed(s: UsScenario, preliminary = false) {
  const { filingUnit: unit } = s;
  const input = inputFor({
    jurisdiction: s.home,
    wages: unit.adults.map(a => a.grossAnnualWages),
    status: unit.filingStatus,
    preliminary,
    ownerTax: s.homeOverrides?.annualPropertyBill,
    mortgage: s.household.annualMortgageInterest,
    stateElection: s.household.annualMortgageInterest ? "itemized" : "standard",
  });
  input.data = data(s).jurisdictions[0];
  input.filingUnit = unit;
  input.workers = input.workers.map((worker, i) => ({ ...worker, workerId: unit.adults[i].id }));
  input.federalCareSource = "filed";
  for (const a of unit.adults)
    federalLines(input).adjustedGrossIncome +=
      (a.annualQualifyingPension ?? 0) +
      (a.socialSecurityBenefits?.taxable ?? 0) +
      (a.railroadEquivalentBenefits?.taxable ?? 0);
  return input;
}
function missing(s: UsScenario) {
  const bar = calculateHousehold(s, data(s)).results[0];
  assert.equal(bar.tax.eligibleForRanking, false);
  assert.match(JSON.stringify(bar.incomeTax), /annualQualifyingPension/);
}
for (const [w, gross, taxable, expected] of golden.ceilings) {
  const joint = w === 29500;
  const s = household("US-AR", {
    wages: joint ? [w, 0] : [w],
    status: joint ? status : "head-of-household",
    adultAge: 65,
    dependents: [child(5), child(7)],
  });
  s.filingUnit.adults[0].socialSecurityBenefits = { gross, taxable, nontaxable: gross - taxable };
  for (const [route, scenario] of [
    ["household", s],
    ["saved", saved(s)],
  ] as const)
    test(`AR ${route} ${w + gross} gross including taxable SSA`, () => {
      const r = result(scenario);
      assert.equal(
        r.income.stateTaxes.reduce((n, t) => n + t.netIncomeTax, 0),
        expected,
      );
      assert.equal(r.income.stateReturn.bases[0].returnLines.arAllSourceIncome, w + gross);
    });
  test(`AR filed ${w + gross} gross including taxable SSA`, () => {
    for (const pass of [true, false]) {
      const input = filed(s, pass);
      assert.equal(unpack(calculateStateBase(input, options))[0].returnLines.arAllSourceIncome, w + gross);
      for (const c of unpack(stateBaseCandidates(input, options)))
        assert.equal(c.bases[0].returnLines.arAllSourceIncome, w + gross);
    }
  });
}
for (const [w, age, kind, pension, expected] of [
  [16000, 64, "ordinary", 100, 6],
  [13600, 60, "ordinary", 1000, 0],
  [23600, 60, "ordinary", 1000, 0],
  [23600, 65, "military", 1000, 0],
] as const) {
  const s = household("US-AR", {
    wages: w === 23600 ? [w, 0] : [w],
    status: w === 23600 ? status : "single",
    adultAge: age,
  });
  Object.assign(s.filingUnit.adults[0], {
    annualQualifyingPension: pension,
    arPension: kind,
    legallyBlind: age === 64,
  });
  for (const [route, scenario] of [
    ["household", s],
    ["saved", saved(s)],
  ] as const)
    test(`AR ${route} ${w} ${kind} waiver`, () => {
      const r = result(scenario);
      assert.equal(r.income.stateTaxes[0].netIncomeTax, expected);
      assert.equal(r.line("arLine28"), w + pension);
      if (age === 64) assert.equal(total(scenario), golden.blind);
    });
  test(`AR filed ${w} ${kind} waiver`, () => {
    for (const pass of [true, false]) {
      const input = filed(s, pass);
      const candidates = [...unpack(stateBaseCandidates(input, options))];
      assert.ok(candidates.some(c => c.bases[0].returnLines.arWaived === 1));
      const b = unpack(calculateStateBase(input, options))[0];
      assert.equal(b.adjustedGrossIncome, w + pension);
      assert.equal(b.returnLines.arWaived, 1);
      assert.equal(b.returnLines.arAdditionalBoxes ?? 0, age === 65 ? 4 : Number(age === 64));
    }
  });
}
test("AR equivalent railroad benefits cross the ceiling", () => {
  const s = household("US-AR", { wages: [16000], adultAge: 64 });
  const a = s.filingUnit.adults[0];
  a.legallyBlind = true;
  assert.deepEqual(
    [1500, 1501].map(gross => {
      a.railroadEquivalentBenefits = { gross, taxable: 0, nontaxable: gross };
      assert.equal(unpack(calculateStateBase(filed(s), options))[0].returnLines.arAllSourceIncome, 16000 + gross);
      return total(saved(s));
    }),
    golden.railroad,
  );
});
for (const code of ["US-AR", "US-MS"] as const) {
  const s = household(code, { wages: [50000], adultAge: 58 });
  Object.assign(s.filingUnit.adults[0], { legallyBlind: true, annualQualifyingPension: 6000 });
  test(`${code} early IRA unknown`, () => {
    missing(s);
    missing(saved(s));
  });
  test(`${code} filed early IRA unknown`, () => {
    for (const f of [calculateStateBase, stateBaseCandidates]) assert.equal(f(filed(s), options).status, "incomplete");
  });
  test(`${code} saved taxable early IRA`, () => {
    const edited = saved(s);
    const key = code === "US-AR" ? "arPension" : "msPension";
    const fields = fieldsFor("Retirement", edited, viewSchema.parse({}));
    fields.find(f => f.id === `${key}-1`)?.set?.("taxable");
    const scenario = saved(edited);
    assert.equal(total(scenario), golden.early[code]);
    const input = filed(scenario);
    assert.equal(unpack(calculateStateBase(input, options))[0].adjustedGrossIncome, 56000);
    assert.equal([...unpack(stateBaseCandidates(input, options))][0].bases[0].adjustedGrossIncome, 56000);
    fields.find(f => f.id === "annualQualifyingPension-1")?.set?.("");
    assert.equal(edited.filingUnit.adults[0][key], undefined);
  });
}
for (const code of ["US-AL", "US-AR"] as const) {
  const s = household(code, { wages: [51000], adultAge: 70 });
  s.filingUnit.adults[0].annualQualifyingPension = code === "US-AL" ? 6000 : 1;
  test(`${code} unclassified immaterial household`, () => {
    assert.equal(total(s), golden.immaterial[code]);
    assert.equal(total(saved(s)), golden.immaterial[code]);
  });
  test(`${code} unclassified immaterial filed`, () => {
    for (const pass of [true, false]) {
      const input = filed(s, pass);
      assert.equal(unpack(calculateStateBase(input, options))[0].adjustedGrossIncome, code === "US-AL" ? 51000 : 51001);
      assert.ok([...unpack(stateBaseCandidates(input, options))].length);
    }
  });
}
for (const code of ["US-AL", "US-AR", "US-MS"] as const) {
  test(`${code} itemizer gross bill after deductions`, () => {
    const s = household(code, {
      wages: [210000],
      adultAge: 70,
      tenure: "owner",
      entries: { annualMortgageInterest: 50000 },
      overrides: { annualPropertyBill: 16, propertyReliefAlreadyIncluded: false },
    });
    const confirmed = saved(s);
    const bill = confirmed.homeOverrides;
    assert.ok(bill);
    bill.propertyReliefAlreadyIncluded = true;
    const totals = Array.from({ length: 17 }, (_, i) => {
      bill.annualPropertyBill = i;
      return total(confirmed);
    });
    assert.equal(Number((Math.max(...totals) - Math.min(...totals)).toFixed(2)), golden.grossSpread[code]);
    assert.equal(total(s), totals[16]);
    assert.equal(total(saved(s)), totals[16]);
    bill.propertyReliefAlreadyIncluded = false;
    bill.annualPropertyBill = 23;
    assert.match(JSON.stringify(calculateHousehold(confirmed, data(s)).results[0].incomeTax), /annualPropertyBill/);
  });
}
test("AL mixed pension across the federal table step", () => {
  const s = household("US-AL", {
    wages: [90015],
    adultAge: 70,
    tenure: "owner",
    entries: { annualMortgageInterest: 22000 },
    overrides: { annualPropertyBill: 2000, propertyReliefAlreadyIncluded: true },
  });
  s.filingUnit.adults[0].annualQualifyingPension = 6500;
  missing(s);
  missing(saved(s));
  // A smaller pension crosses the same federal step. Its state spread is only $5.
  s.filingUnit.adults[0].annualQualifyingPension = 6100;
  s.household.annualMortgageInterest = 21575;
  const ordinary = saved(s);
  ordinary.filingUnit.adults[0].alPension = "ordinary";
  assert.equal(total(saved(s)), total(ordinary));
});

test("AR unclassified military waiver and working-age editor default", () => {
  const s = household("US-AR", { wages: [23600, 0], status, adultAge: 65 });
  const a = s.filingUnit.adults[0];
  a.annualQualifyingPension = 1000;
  const input = filed(s);
  const base = input.data.incomeTax.base;
  assert.ok(base.status === "available");
  assert.deepEqual(
    pensionChoices(input.filingUnit, input.jurisdictionInputs, base.programs[0]).map(c => c[a.id]),
    ["ordinary", "railroad", "military"],
  );
  assert.equal(total(saved(s)), 1805.4);
  assert.equal(unpack(calculateStateBase(input, options))[0].returnLines.arWaived, 1);
  for (const p of s.filingUnit.adults) p.age = 60;
  s.seniorResidence = "launch-2026";
  assert.equal(
    fieldsFor("Retirement", s, viewSchema.parse({})).find(f => f.id === "arPension-1")?.effective,
    "Unclassified",
  );
});

test("MS taxable payments belong to the recipient, including a spouse without wages", () => {
  const s = household("US-MS", { wages: [50000, 0], status, adultAge: 58 });
  Object.assign(s.filingUnit.adults[1], { annualQualifyingPension: 20000, msPension: "taxable" });
  for (let i = 0; i < 2; i++) {
    const input = filed(s);
    const split = unpack(calculateStateBase(input, { ...options, filing: "separate-on-one-return" }));
    assert.deepEqual(
      split.map(b => b.adjustedGrossIncome),
      i ? [20000, 50000] : [50000, 20000],
    );
    assert.equal(
      result(saved(s)).income.stateTaxes.reduce((n, t) => n + t.netIncomeTax, 0),
      1336,
    );
    s.filingUnit.adults.reverse();
  }
});

for (const kind of ["ordinary", "military", "railroad", undefined] as const) {
  const s = household("US-AR", {
    wages: [28700],
    status: "head-of-household",
    adultAge: 65,
    dependents: [child(5), child(7)],
  });
  const a = s.filingUnit.adults[0];
  a.annualQualifyingPension = 1;
  if (kind) a.arPension = kind;
  for (const [route, scenario] of [
    ["household", s],
    ["saved", saved(s)],
  ] as const)
    test(`AR ${route} regular table with 65 Special, ${kind ?? "unclassified"}`, () => {
      const r = result(scenario);
      assert.equal(r.income.estimatedStateLocalIncomeTaxPaid.value, round2.ar.state);
      assert.equal(r.income.stateTaxes[0].netIncomeTax, round2.ar.state);
      assert.equal(r.line("arLine28"), kind === "railroad" || kind === "military" ? 26230 : 26231);
      assert.equal(total(scenario), round2.ar.total);
    });
  for (const direct of [true, false])
    test(`AR filed ${direct ? "base" : "candidates"} regular table, ${kind ?? "unclassified"}`, () => {
      for (const pass of [true, false]) {
        const input = filed(s, pass);
        const base = input.data.incomeTax.base;
        assert.ok(base.status === "available");
        const context = { input, options, programs: base.programs, program: base.programs[0] };
        const returns = direct
          ? [unpack(calculateStateBase(input, options))]
          : [...unpack(stateBaseCandidates(input, options))].map(c => c.bases);
        const taxes = returns.map(bases => filedTax(context, bases));
        assert.equal(Math.min(...taxes), round2.ar.state);
        if (!direct && kind === "ordinary")
          assert.deepEqual(
            taxes.sort((a, b) => a - b),
            round2.ar.alternatives,
          );
      }
    });
}

for (const i of [0, 1]) {
  const s = household("US-MS", { wages: [50000, 27000], status, adultAge: 61 });
  s.filingUnit.adults[i].annualQualifyingPension = 6000;
  test(`MS household unclassified deferred compensation, spouse ${i + 1}`, () => missing(s));
  test(`MS saved unclassified deferred compensation, spouse ${i + 1}`, () => missing(saved(s)));
  for (const [name, price] of [
    ["base", calculateStateBase],
    ["candidates", stateBaseCandidates],
  ] as const)
    test(`MS filed ${name} deferred compensation, spouse ${i + 1}`, () => {
      for (const pass of [true, false]) {
        const value = price(filed(s, pass), options);
        assert.ok(value.status === "incomplete");
        assert.equal(value.gaps[0].path, "annualQualifyingPension");
      }
    });
  for (const kind of ["ordinary", "taxable"] as const)
    test(`MS ${kind} deferred compensation, spouse ${i + 1}`, () => {
      const edited = saved(s);
      fieldsFor("Retirement", edited, viewSchema.parse({}))
        .find(f => f.id === `msPension-${i + 1}`)
        ?.set?.(kind);
      const scenario = saved(edited);
      assert.equal(total(scenario), round2.ms[kind]);
      const input = filed(scenario);
      const expected = kind === "ordinary" ? 77000 : 83000;
      assert.equal(unpack(calculateStateBase(input, options))[0].adjustedGrossIncome, expected);
      const candidates = unpack(stateBaseCandidates(input, options));
      for (const c of candidates)
        assert.equal(
          c.bases.reduce((n, b) => n + b.adjustedGrossIncome, 0),
          expected,
        );
    });
}

test("MS senior deferred compensation at and above the materiality limit", () => {
  const s = household("US-MS", { wages: [50000], adultAge: 65 });
  s.filingUnit.adults[0].annualQualifyingPension = 375;
  assert.equal(total(s), round2.ms.boundary);
  assert.equal(total(saved(s)), round2.ms.boundary);
  for (const price of [calculateStateBase, stateBaseCandidates])
    assert.equal(price(filed(s), options).status, "complete");
  s.filingUnit.adults[0].annualQualifyingPension = 400;
  missing(s);
  missing(saved(s));
  for (const price of [calculateStateBase, stateBaseCandidates])
    assert.equal(price(filed(s), options).status, "incomplete");
});

const itemizer = household("US-AL", {
  wages: [90015],
  adultAge: 70,
  tenure: "owner",
  entries: { annualMortgageInterest: 24004 },
  overrides: { annualPropertyBill: 18, propertyReliefAlreadyIncluded: false },
});
Object.assign(itemizer.filingUnit.adults[0], { annualQualifyingPension: 6500, alPension: "defined-benefit" });
const nearbyItemizer = {
  ...itemizer,
  household: { ...itemizer.household, annualMortgageInterest: 24002 },
};
for (const [route, scenario] of [
  ["household", itemizer],
  ["saved", saved(itemizer)],
] as const)
  test(`AL ${route} gross $18 bill stays within $15 at the corrected occupational rate`, () => {
    const bar = calculateHousehold(scenario, data(scenario)).results[0];
    assert.equal(bar.tax.eligibleForRanking, true);
    assert.equal(total(scenario), round2.al[2]);
  });
for (const [route, scenario] of [
  ["household", nearbyItemizer],
  ["saved", saved(nearbyItemizer)],
] as const)
  test(`AL ${route} gross $18 bill needs the $17 intermediate payment at $24,002 interest`, () => {
    const bar = calculateHousehold(scenario, data(scenario)).results[0];
    assert.equal(bar.tax.eligibleForRanking, false);
    assert.match(JSON.stringify(bar.incomeTax), /annualPropertyBill/);
  });
for (const [scenario, expected, intermediateSpread] of [
  [itemizer, round2.al, 6],
  [nearbyItemizer, round2.alNearby, 17],
] as const)
  test(`AL confirmed bills include federal table repricing and filed itemization at $${scenario.household.annualMortgageInterest} interest`, () => {
    const confirmed = saved(scenario);
    const bill = confirmed.homeOverrides;
    assert.ok(bill);
    bill.propertyReliefAlreadyIncluded = true;
    const totals = [0, 17, 18].map(amount => {
      bill.annualPropertyBill = amount;
      for (const pass of [true, false]) {
        const input = filed(confirmed, pass);
        assert.equal(unpack(calculateStateBase(input, options))[0].returnLines.propertyDeduction, amount);
        for (const c of unpack(stateBaseCandidates(input, options)))
          assert.equal(c.bases[0].returnLines.propertyDeduction, amount);
      }
      return total(confirmed);
    });
    assert.deepEqual(totals, expected);
    assert.equal(totals[2] - totals[0], 7);
    assert.equal(totals[1] - totals[0], intermediateSpread);
  });
