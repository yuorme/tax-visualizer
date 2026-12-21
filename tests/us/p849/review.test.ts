import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import type { StateTaxBase } from "../../../src/us/contracts/stages.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase, stateBaseCandidates } from "../../../src/us/engine/state/base/index.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { complete, inputFor } from "../p6a-sc/helpers.ts";
import { child, household, year } from "../p414-midwest/production.ts";
import g from "./review.json" with { type: "json" };

import r from "./round2.json" with { type: "json" };

const status = "married-filing-jointly";
const options = { federalData: year.federal };
const restore = (s: UsScenario) => parseScenario(JSON.parse(JSON.stringify(s)));
const column = (s: UsScenario) => year.jurisdictions.filter(j => j.jurisdiction === s.home);
const bar = (s: UsScenario) => calculateHousehold(s, { ...year, jurisdictions: column(s) }).results[0];
const editor = (s: UsScenario, id: string) => fieldsFor("Retirement", s, viewSchema.parse({})).find(f => f.id === id);
function filed(s: UsScenario, preliminary: boolean, agi?: number) {
  const input = inputFor({
    jurisdiction: s.home,
    wages: s.filingUnit.adults.map(a => a.grossAnnualWages),
    status: s.filingUnit.filingStatus,
    ownerTax: s.homeOverrides?.annualPropertyBill,
    preliminary,
  });
  input.data = column(s)[0];
  input.filingUnit = s.filingUnit;
  input.workers = input.workers.map((w, i) => ({ ...w, workerId: s.filingUnit.adults[i].id }));
  input.quantities.tenure = s.tenure;
  input.jurisdictionInputs.propertyReliefAlreadyIncluded = s.homeOverrides?.propertyReliefAlreadyIncluded ?? true;
  if (s.seniorResidence) input.jurisdictionInputs.okLaunchClaims = true;
  const lines = input.federal.pass === "final" ? input.federal.lines : input.federal.linesBeforeIncomeTaxSalt;
  if (agi !== undefined) lines.adjustedGrossIncome = agi;
  lines.earnedIncomeCredit = 0;
  if (s.filingUnit.dependents.length) lines.childTaxCredit = 500;
  return input;
}
function taxes(input: ReturnType<typeof filed>, split = false) {
  const bases = complete(
    calculateStateBase(input, { ...options, filing: split ? "separate-on-one-return" : "federal-unit" }),
  );
  return credits(input, bases);
}
function credits(input: ReturnType<typeof filed>, bases: readonly StateTaxBase[]) {
  const selectedUnits = bases.map(base => ({ base, schedule: complete(calculateStateSchedule({ ...input, base })) }));
  const credit = createStateCreditCalculator({ ...options, selectedUnits });
  return selectedUnits.map(unit => credit({ ...input, ...unit }));
}
function owner(home: UsScenario["home"], wage: number, bill: number, adultAge = 70) {
  return household(home, {
    wages: [wage],
    tenure: "owner",
    adultAge,
    overrides: { annualPropertyBill: bill, propertyReliefAlreadyIncluded: true },
  });
}
function confirmed(s: UsScenario) {
  Object.assign(s.filingUnit, {
    okSalesClaim: "ordinary",
    okOtherReceipts: 0,
    okEitcReceived: { federal: 0, oklahoma: 0 },
  });
  return s;
}
const paths = ["household", "saved", "preliminary", "filed"] as const;
for (const path of paths) {
  const standalone = path === "filed" || path === "preliminary";
  const load = (s: UsScenario) => (path === "saved" ? restore(s) : s);
  const input = (s: UsScenario, agi?: number) => filed(s, path === "preliminary", agi);
  function candidateTax(s: UsScenario, agi?: number) {
    const i = input(s, agi);
    const [candidate] = complete(stateBaseCandidates(i, options));
    return credits(i, candidate.bases)[0];
  }
  function check(s: UsScenario, expected: number, agi?: number) {
    if (standalone) {
      assert.equal(complete(taxes(input(s, agi))[0]).netIncomeTax, expected);
      if (s.home === "US-OK") assert.equal(complete(candidateTax(s, agi)).netIncomeTax, expected);
    } else
      assert.equal(
        complete(bar(load(s)).incomeTax).stateTaxes.reduce((v, t) => v + t.netIncomeTax, 0),
        expected,
      );
  }
  function gap(s: UsScenario, key: string) {
    const result = standalone ? taxes(input(s))[0] : bar(load(s)).incomeTax;
    assert.equal(result.status, "incomplete");
    assert.match(JSON.stringify(result), new RegExp(key));
    if (standalone && s.home === "US-OK") {
      const candidate = candidateTax(s);
      assert.equal(candidate.status, "incomplete");
      assert.equal(candidate.gaps[0].path, key);
    }
  }
  test(`${path} KY claimant after Schedule P and M`, () => {
    const s = household("US-KY", { wages: [0], adultAge: 70 });
    const a = s.filingUnit.adults[0];
    Object.assign(a, { claimableAsDependent: true, annualQualifyingPension: 5000, kyExemptPension: 0 });
    check(s, r.ky.zero, 5000);
    if (standalone) assert.equal(stateBaseCandidates(input(s, 5000), options).status, "complete");
    else assert.equal(bar(load(s)).tax.netYearlyTax, r.ky.zero);
  });
  for (const home of ["US-LA", "US-OK"] as const)
    test(`${path} ${home} claimable pension fully excluded`, () => {
      const s = household(home, { wages: [0], adultAge: 70 });
      Object.assign(s.filingUnit.adults[0], { claimableAsDependent: true, annualQualifyingPension: 5000 });
      s.filingUnit.okSalesClaim = "excluded";
      check(s, 0, 5000);
      if (!standalone) assert.equal(bar(load(s)).tax.netYearlyTax, 0);
    });
  if (standalone) {
    for (const candidates of [false, true]) {
      test(`${path} KY line 5 by adult, candidates ${candidates}`, () => {
        const s = household("US-KY", { status, wages: [50000, 0], adultAge: 50 });
        const [worker, pensioner] = s.filingUnit.adults;
        Object.assign(pensioner, { age: 70, annualQualifyingPension: 31200, kyExemptPension: 31200 });
        for (let n = 0; n < 2; n++) {
          const i = input(s, 77200);
          const split = { ...options, filing: "separate-on-one-return" as const };
          const unallocated = candidates ? stateBaseCandidates(i, options) : calculateStateBase(i, split);
          assert.equal(unallocated.status, "incomplete");
          assert.equal(unallocated.gaps[0].path, "kyFederalAgiByAdult");
          const wrong = { ...split, kyFederalAgiByAdult: { [worker.id]: 50000, [pensioner.id]: 31200 } };
          assert.equal(calculateStateBase(i, wrong).status, "incomplete");
          i.workers = [...i.workers].reverse();
          for (const [idx, wages] of [50000, 46000].entries()) {
            const allocation = { kyFederalAgiByAdult: { [worker.id]: wages, [pensioner.id]: 77200 - wages } };
            const bases = candidates
              ? [...complete(stateBaseCandidates(i, { ...options, ...allocation }))][1].bases
              : complete(calculateStateBase(i, { ...split, ...allocation }));
            const state = credits(i, bases).reduce((sum, t) => sum + complete(t).netIncomeTax, 0);
            assert.equal(state, r.ky.combined[idx]);
          }
          s.filingUnit.adults.reverse();
        }
      });
      test(`${path} LA filed interest and gross before IRA, candidates ${candidates}`, () => {
        const s = household("US-LA", { wages: [16000], adultAge: 66 });
        for (const [idx, agi] of [19000, 17000].entries()) {
          const i = input(s, agi);
          const lines = i.federal.pass === "final" ? i.federal.lines : i.federal.linesBeforeIncomeTaxSalt;
          if (idx) lines.additionalLines = { ...lines.additionalLines, federalGrossIncome: 19000 };
          const bases = candidates
            ? [...complete(stateBaseCandidates(i, options))][0].bases
            : complete(calculateStateBase(i, options));
          assert.equal(complete(credits(i, bases)[0]).netIncomeTax, r.la.interest[idx]);
        }
      });
    }
  }
  test(`${path} LA 49E needs material family receipts in either order`, () => {
    const s = household("US-LA", {
      status,
      wages: [25000, 25000],
      tenure: "owner",
      overrides: { annualPropertyBill: 1300, propertyReliefAlreadyIncluded: true },
    });
    const claimant = s.filingUnit.adults[1];
    claimant.legallyBlind = true;
    for (let n = 0; n < 2; n++) {
      delete s.filingUnit.laOtherFamilyIncome;
      claimant.laHomeAdaptations = 5000;
      if (standalone) {
        for (const f of [calculateStateBase, stateBaseCandidates]) {
          const result = f(input(s), options);
          assert.equal(result.status, "incomplete");
          assert.equal(result.gaps[0].path, "laOtherFamilyIncome");
        }
      } else gap(s, "laOtherFamilyIncome");
      for (const receipts of [0, 1]) {
        s.filingUnit.laOtherFamilyIncome = receipts;
        check(s, r.la.adapted[receipts]);
        if (!standalone) assert.equal(bar(load(s)).tax.netYearlyTax, r.la.total[receipts]);
      }
      delete s.filingUnit.laOtherFamilyIncome;
      if (standalone) {
        // The extra dollar is taxable interest on the return itself. Family income already fails.
        check(s, r.la.adapted[1], 50001);
      }
      claimant.laHomeAdaptations = 500;
      check(s, r.la.small);
      s.filingUnit.adults.reverse();
    }
  });
  test(`${path} OK 538-H working-age owner with missing disability claim`, () => {
    const s = confirmed(owner("US-OK", 0, 500, 60));
    Object.assign(s.filingUnit, { okSalesClaim: "excluded", okOtherReceipts: 10000 });
    gap(s, "okPropertyClaim");
    for (const [idx, claim] of (["excluded", "eligible"] as const).entries()) {
      s.filingUnit.okPropertyClaim = claim;
      check(s, r.ok.property[idx] - 500);
      if (!standalone) assert.equal(bar(load(s)).tax.netYearlyTax, r.ok.property[idx]);
    }
    delete s.filingUnit.okPropertyClaim;
    assert.ok(s.homeOverrides);
    s.homeOverrides.annualPropertyBill = 115;
    check(s, 0);
    s.homeOverrides.annualPropertyBill++;
    gap(s, "okPropertyClaim");
  });
  test(`${path} OK 538-H does not assume current EIC was received`, () => {
    const s = owner("US-OK", 11950, 500, 45);
    s.filingUnit.okEitcReceived = { federal: 0, oklahoma: 0 };
    if (standalone) {
      const i = input(s);
      const lines = i.federal.pass === "final" ? i.federal.lines : i.federal.linesBeforeIncomeTaxSalt;
      lines.earnedIncomeCredit = 500;
      const result = taxes(i)[0];
      assert.equal(result.status, "incomplete");
      assert.equal(result.gaps[0].path, "okPropertyClaim");
    } else gap(s, "okPropertyClaim");
  });
  test(`${path} OK 538-S dependent domicile controls ceiling and headcount`, () => {
    const s = confirmed(
      household("US-OK", { adultAge: 64, wages: [30000], dependents: [child(30, { monthsInHome: 7 })] }),
    );
    const d = s.filingUnit.dependents[0];
    gap(s, "okSalesResident");
    for (const [idx, resident] of [false, true].entries()) {
      d.okSalesResident = resident;
      check(s, r.ok.sales[idx]);
      if (!standalone) assert.equal(bar(load(s)).tax.netYearlyTax, r.ok.total[idx]);
    }
    delete d.okSalesResident;
    d.monthsInHome = 0;
    s.filingUnit.adults[0].age = 70;
    gap(s, "okSalesResident");
    d.eligibleSsn = false;
    check(s, r.ok.sales[0] - 40);
  });
  test(`${path} KY combined filing before subtractions`, () => {
    const s = household("US-KY", { status, wages: [50000, 0], adultAge: 50 });
    const a = s.filingUnit.adults[1];
    Object.assign(a, { age: 70, annualQualifyingPension: 31200 });
    for (const [index, exempt] of [undefined, 31200, 0].entries()) {
      a.kyExemptPension = exempt;
      for (let n = 0; n < 2; n++) {
        if (standalone) {
          const i = input(s, 81200);
          assert.equal(
            taxes(i, true).reduce((sum, t) => sum + complete(t).netIncomeTax, 0),
            g.ky.split,
          );
          assert.equal([...complete(stateBaseCandidates(i, options))].length, 2);
        } else check(s, g.ky.joint[index]);
        s.filingUnit.adults.reverse();
      }
    }
  });
  for (const home of ["US-KY", "US-LA", "US-OK"] as const) {
    test(`${path} ${home} working-age disability gross bill`, () => {
      const s = owner(home, 0, 2000, 64);
      Object.assign(s.filingUnit.adults[0], {
        annualQualifyingPension: 20000,
        kyExemptPension: 0,
        laExemptPension: 0,
        okExemptPension: 0,
      });
      s.filingUnit.okSalesClaim = "excluded";
      assert.ok(s.homeOverrides);
      s.homeOverrides.propertyReliefAlreadyIncluded = false;
      if (standalone) {
        for (const f of [calculateStateBase, stateBaseCandidates]) {
          const r = f(input(s, 20000), options);
          assert.equal(r.status, "incomplete");
          assert.match(JSON.stringify(r), /annualPropertyBill/);
        }
      } else {
        assert.match(JSON.stringify(bar(load(s)).incomeTax), /annualPropertyBill/);
        if (home === "US-KY") {
          // With two pension endpoints the household prices the bill itself, bypassing
          // the standalone guard. Even the ordinary $890 residual is below standard.
          const a = s.filingUnit.adults[0];
          a.annualQualifyingPension = 32000;
          delete a.kyExemptPension;
          assert.match(JSON.stringify(bar(load(s)).incomeTax), /annualPropertyBill/);
          a.annualQualifyingPension = 20000;
          a.kyExemptPension = 0;
        }
      }
      s.homeOverrides.propertyReliefAlreadyIncluded = true;
      s.homeOverrides.annualPropertyBill = 1607.2;
      if (home === "US-KY") {
        check(s, 0, 20000);
        if (!standalone) assert.equal(bar(load(s)).tax.netYearlyTax, g.ky.owner);
      }
    });
    if (!standalone)
      test(`${path} ${home} working launch gross bill`, () => {
        const s = owner(home, 60000, 6000, 35);
        assert.ok(s.homeOverrides);
        s.homeOverrides.propertyReliefAlreadyIncluded = false;
        s.seniorResidence = "launch-2026";
        const result = bar(load(s));
        assert.equal(result.inputs.propertyReliefAlreadyIncluded, false);
        assert.equal(result.tax.eligibleForRanking, true);
        s.filingUnit.adults[0].annualQualifyingPension = 100;
        assert.match(JSON.stringify(bar(load(s)).incomeTax), /annualPropertyBill/);
      });
    test(`${path} ${home} known zero claimable return`, () => {
      const s = household(home, { wages: [0], adultAge: 70 });
      s.filingUnit.adults[0].claimableAsDependent = true;
      s.filingUnit.okSalesClaim = "excluded";
      check(s, 0);
      if (!standalone) assert.equal(bar(load(s)).tax.netYearlyTax, 0);
    });
  }
  for (const [i, [wage, agi]] of [
    [18500, 17500],
    [21000, 17000],
  ].entries()) {
    test(`${path} LA Chart A gross ${wage}`, () => {
      const s = household("US-LA", { wages: [wage], adultAge: 66 - i });
      if (standalone) check(s, g.la.filed[i], agi);
      else check(s, g.la.wages[i]);
    });
  }
  test(`${path} LA certified home adaptations`, () => {
    const s = owner("US-LA", 40000, 1300, 50);
    const a = s.filingUnit.adults[0];
    a.legallyBlind = true;
    s.filingUnit.laOtherFamilyIncome = 0;
    Object.assign(a, { laHomeAdaptations: 5000 });
    check(s, g.la.adapted);
    if (!standalone) assert.equal(bar(load(s)).tax.netYearlyTax, g.la.total);
    Object.assign(a, { laHomeAdaptations: 6000 });
    a.grossAnnualWages = 50000;
    check(s, g.la.limit);
    a.grossAnnualWages++;
    check(s, g.la.over);
  });
  for (const age of [55, 60])
    test(`${path} OK confirmed disabled owner ${age}`, () => {
      const s = confirmed(owner("US-OK", 0, age === 60 ? 500 : 600, age));
      Object.assign(s.filingUnit, {
        okSalesClaim: "excluded",
        okOtherReceipts: age === 60 ? 10000 : 11000,
        okPropertyClaim: "eligible",
      });
      check(s, -g.ok.cap);
      if (!standalone) assert.equal(bar(load(s)).tax.netYearlyTax, age === 60 ? 300 : 400);
    });
  test(`${path} OK January birthday and missing employment disability`, () => {
    const s = confirmed(household("US-OK", { adultAge: 64, wages: [30000] }));
    s.filingUnit.adults[0].januaryFirstBirthday = true;
    delete s.filingUnit.okSalesClaim;
    gap(s, "okSalesClaim");
    s.filingUnit.okSalesClaim = "ordinary";
    check(s, g.ok.ordinary);
    s.filingUnit.okSalesClaim = "disability";
    check(s, g.ok.ordinary - 40);
    s.filingUnit.okSalesClaim = "ordinary";
    s.filingUnit.adults[0].age = 65;
    check(s, g.ok.ordinary - 40);
  });
  test(`${path} OK receipts at sales ceiling`, () => {
    const s = confirmed(household("US-OK", { adultAge: 65, wages: [50000] }));
    delete s.filingUnit.okEitcReceived;
    gap(s, "okEitcReceived");
    s.filingUnit.okEitcReceived = { federal: 0 };
    gap(s, "okEitcReceived");
    s.filingUnit.okEitcReceived = { oklahoma: 1 };
    check(s, g.ok.above);
    if (!standalone) assert.equal(bar(load(s)).tax.netYearlyTax, g.ok.total);
  });
  test(`${path} OK dependent residence and SSN independent of 511`, () => {
    const s = confirmed(
      household("US-OK", {
        adultAge: 70,
        wages: [35000],
        dependents: [child(30, { monthsInHome: 0, okSalesResident: false })],
      }),
    );
    const d = s.filingUnit.dependents[0];
    check(s, g.ok.away);
    if (!standalone) assert.equal(bar(load(s)).tax.netYearlyTax, g.ok.awayTotal);
    delete d.okSalesResident;
    d.monthsInHome = 12;
    d.eligibleSsn = false;
    check(s, g.ok.away);
    d.eligibleSsn = true;
    check(s, g.ok.away - 40);
    if (standalone) {
      d.age = 0;
      d.monthsInHome = 2;
      check(s, g.ok.away - 40);
    }
  });
  test(`${path} OK adult dependent at $25,000`, () => {
    const s = confirmed(
      household("US-OK", {
        adultAge: 70,
        wages: [25000],
        dependents: [child(30, { monthsInHome: 0, okSalesResident: false })],
      }),
    );
    const relief = () =>
      (standalone ? complete(taxes(input(s))[0]) : complete(bar(load(s)).incomeTax).stateTaxes[0]).returnLines[
        "credit:ok-sales-relief:applied"
      ];
    assert.equal(relief(), 40);
    const field = editor(s, "okSalesResident-1");
    assert.ok(field?.set);
    field.set("true");
    assert.equal(relief(), 80);
    field.set("false");
    assert.equal(relief(), 40);
  });
  for (const [i, [wages, bill, eic]] of [
    [11950, 121, 0],
    [11000, 125, 0],
    [11950, 500, 51],
  ].entries()) {
    test(`${path} OK bounded refund ${bill}`, () => {
      const s = confirmed(owner("US-OK", wages, bill));
      s.filingUnit.okSalesClaim = i === 1 ? "ordinary" : "excluded";
      s.filingUnit.okEitcReceived = { federal: eic, oklahoma: 0 };
      check(s, i === 1 ? -40 : 0);
      if (!standalone) {
        const total = bar(load(s)).tax.netYearlyTax;
        assert.ok(total);
        // Check the exact half-cent before rounding the display to cents.
        const mills = Math.round(total * 1000);
        assert.equal(mills, (wages * 765) / 10 + bill * 1000 - (i === 1 ? 40000 : 0));
        assert.equal(Math.round(mills / 10) / 100, g.ok.bounded[i]);
      }
      if (i !== 2) {
        s.filingUnit.okPropertyClaim = "eligible";
        check(s, i === 1 ? -55 : -1);
        delete s.filingUnit.okPropertyClaim;
        assert.ok(s.homeOverrides);
        s.homeOverrides.annualPropertyBill = i === 1 ? 126 : 136;
        gap(s, "okPropertyClaim");
      }
    });
  }
  test(`${path} OK fully refunded gross bill`, () => {
    const s = confirmed(owner("US-OK", 0, 100));
    s.filingUnit.okSalesClaim = "excluded";
    s.filingUnit.okPropertyClaim = "eligible";
    assert.ok(s.homeOverrides);
    s.homeOverrides.propertyReliefAlreadyIncluded = false;
    check(s, -100);
    if (!standalone) assert.equal(bar(load(s)).tax.netYearlyTax, 0);
  });
  test(`${path} LA family receipts and second claimant`, () => {
    const s = household("US-LA", { status, wages: [20000, 20000], adultAge: 65 });
    s.filingUnit.adults[1].laHomeAdaptations = 6000;
    s.filingUnit.laOtherFamilyIncome = 10000;
    check(s, 280);
    s.filingUnit.laOtherFamilyIncome++;
    check(s, 430);
  });
  test(`${path} OK age-ineligible launch owner`, () => {
    const s = owner("US-OK", 11000, 500, 64);
    s.seniorResidence = "launch-2026";
    s.filingUnit.adults[0].januaryFirstBirthday = true;
    s.filingUnit.okSalesClaim = "excluded";
    gap(s, "okPropertyClaim");
    s.filingUnit.okPropertyClaim = "excluded";
    check(s, g.ok.january);
  });
}

test("LA adaptation editor saves per claimant", () => {
  const s = owner("US-LA", 40000, 1300, 50);
  const family = editor(s, "laOtherFamilyIncome");
  assert.ok(family?.set);
  family.set("0");
  const field = editor(s, "laHomeAdaptations-1");
  assert.ok(field?.set);
  field.set("5000");
  assert.equal(complete(bar(restore(s)).incomeTax).stateTaxes[0].netIncomeTax, g.la.adapted);
});
test("OK FERS annuity supplement editor and saved A3 exclusion", () => {
  const s = household("US-OK", { status, wages: [115000, 0], adultAge: 65 });
  Object.assign(s.filingUnit.adults[1], { age: 59, annualQualifyingPension: 30000, okExemptPension: 0 });
  const field = editor(s, "okExemptPension-2");
  assert.match(field?.hint ?? "", /FERS Annuity Supplement/);
  assert.ok(field?.set);
  const before = bar(s).tax.netYearlyTax;
  field.set("10000");
  const saved = restore(s);
  const after = bar(saved).tax.netYearlyTax;
  assert.ok(before && after);
  assert.equal(before - after, g.ok.fers);
  for (const preliminary of [true, false])
    assert.equal(complete(taxes(filed(saved, preliminary, 145000))[0]).netIncomeTax, g.ok.a3);
});
test("OK working-age disability editor saves the claim", () => {
  const s = confirmed(owner("US-OK", 0, 500, 60));
  s.filingUnit.okOtherReceipts = 10000;
  const field = editor(s, "okPropertyClaim");
  assert.ok(field?.set);
  field.set("eligible");
  assert.equal(bar(restore(s)).tax.netYearlyTax, 260);
});
