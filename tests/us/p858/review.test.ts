import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { readUsDraft, usScenarioHash } from "../../../src/ui/country/us-scenario.ts";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase, stateBaseCandidates } from "../../../src/us/engine/state/base/index.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { wholeDollarScenario } from "../../../src/us/ui/wages/draft.ts";
import { entry, input, complete as unwrap } from "../p6c-sc/helpers.ts";
import { child, complete, household, year } from "../p414-midwest/production.ts";
import golden from "./review.json" with { type: "json" };
import round2 from "./round2.json" with { type: "json" };

const ny = "US-NY",
  pa = "US-PA";
const noRent = { monthlyQualifyingRent: 0 };
const local = { cityEffectivePercentOfGross: 1, countyEffectivePercentOfGross: 0 };
const data = (s: UsScenario) => ({ ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) });
const total = (s: UsScenario) => Number(complete(s, data(s)).bar.tax.netYearlyTax?.toFixed(2));
function saved(s: UsScenario) {
  const draft = readUsDraft(new URLSearchParams(usScenarioHash(s).slice(1)));
  assert.ok(draft);
  return wholeDollarScenario(draft);
}
function filed(s: UsScenario, income: number) {
  const x = input(
    {
      id: "review",
      jurisdiction: s.home,
      income,
      wages: s.filingUnit.adults.map(a => a.grossAnnualWages),
      status: s.filingUnit.filingStatus,
      tenure: s.tenure,
      annualRent: (s.household.monthlyQualifyingRent ?? 0) * 12,
      ownerTax: s.homeOverrides?.annualPropertyBill,
      tax: 0,
      net: 0,
      expected: {},
    },
    year,
  );
  assert.equal(x.federal.pass, "final");
  return {
    ...x,
    filingUnit: s.filingUnit,
    workers: x.workers.map((w, i) => ({ ...w, workerId: s.filingUnit.adults[i].id })),
    federal: x.federal,
    pass: "final" as const,
    federalTaxSubtraction: 0,
    elections: { ...x.elections, state: s.home === pa ? ("no-deduction" as const) : ("standard" as const) },
    jurisdictionInputs: {
      ...x.jurisdictionInputs,
      pa1000: s.homeOverrides?.pa1000,
      cityEffectivePercentOfGross: entry(s.homeOverrides?.cityEffectivePercentOfGross ?? 0, "percent"),
    },
  };
}
function credits(x: ReturnType<typeof filed>) {
  const [base] = unwrap(calculateStateBase(x));
  const schedule = unwrap(calculateStateSchedule({ ...x, base }));
  return createStateCreditCalculator({ federalData: year.federal })({ ...x, base, schedule });
}
function gap(s: UsScenario, pattern: RegExp) {
  const bar = calculateHousehold(s, data(s)).results[0];
  assert.equal(bar.tax.eligibleForRanking, false);
  assert.match(JSON.stringify(bar.tax.gaps), pattern);
}
for (const path of ["household", "saved", "filed"]) {
  const restore = (s: UsScenario) => (path === "saved" ? saved(s) : s);
  test("NY mixed government and private " + path, () => {
    for (const [wages, pension, exempt, tax, annual] of golden.nyMixed) {
      const s = household(ny, { wages: [wages], adultAge: 70, entries: noRent });
      Object.assign(s.filingUnit.adults[0], {
        annualQualifyingPension: pension,
        nyPension: "ordinary",
        nyExemptPension: exempt,
      });
      // Compare the exact filed table figure after reconciling the existing NY estimated schedule.
      const x = filed(s, wages + pension);
      const taxable =
        path === "filed"
          ? unwrap(calculateStateBase(x))[0].taxableIncome
          : complete(restore(s), data(s)).income.stateReturn.bases[0].taxableIncome;
      assert.equal(taxable, wages + pension - exempt - 20000 - 8000);
      const tableDifference = taxable === 47000 ? 2375 - Math.round(586 + 0.054 * (47000 - 13900)) : 0;
      if (path === "filed") assert.equal(unwrap(credits(x)).netIncomeTax + tableDifference, tax);
      else assert.equal(Number((total(restore(s)) + tableDifference).toFixed(2)), annual);
    }
  });
  for (const mixed of [true, false])
    test("PA " + (mixed ? "mixed" : "taxable") + " compensation and EIT " + path, () => {
      for (const [wages, pension, taxable, tax, eit, annual] of golden.paCompensation.filter(
        r => (r[1] !== r[2]) === mixed,
      )) {
        const s = household(pa, { wages: [wages], adultAge: 70, entries: noRent, overrides: local });
        Object.assign(s.filingUnit.adults[0], {
          annualQualifyingPension: pension,
          paLocalTaxablePension: taxable,
          ...(mixed ? { paPension: "ordinary", paTaxablePension: taxable } : { paPension: "taxable" }),
        });
        if (path === "filed") {
          const x = filed(s, wages + pension);
          assert.equal(unwrap(credits(x)).netIncomeTax, tax);
          assert.equal(unwrap(calculateStateBase(x))[0].returnLines.paTaxableRetirement, taxable);
        } else {
          const r = restore(s);
          assert.equal(complete(r, data(r)).tax("city-income"), eit);
          assert.equal(total(r), annual);
        }
      }
    });
  test("NY IT-221 " + path, () => {
    const s = household(ny, { wages: [0], adultAge: 55, entries: noRent });
    const a = s.filingUnit.adults[0];
    Object.assign(a, { annualQualifyingPension: 14000, nyPension: "ordinary", legallyBlind: true });
    if (path === "filed") assert.equal(calculateStateBase(filed(s, 14000)).status, "incomplete");
    else gap(restore(s), /nyDisability/);
    Object.assign(a, { nyDisabilityLine5: golden.nyDisability[0], disabilityLine1h: 0 });
    if (path === "filed") {
      const x = filed(s, 14000);
      assert.equal(unwrap(calculateStateBase(x))[0].taxableIncome, golden.nyDisability[1]);
      assert.equal(unwrap(credits(x)).netIncomeTax, 0);
    } else assert.equal(total(restore(s)), golden.nyDisability[2]);
  });
  test("NY IT-214 public housing " + path, () => {
    const s = household(ny, { wages: [0], adultAge: 65, entries: { monthlyQualifyingRent: 400 } });
    Object.assign(s.filingUnit.adults[0], { annualQualifyingPension: 3000, nyPension: "ordinary" });
    if (path === "filed") assert.equal(credits(filed(s, 3000)).status, "incomplete");
    else gap(restore(s), /nyTaxableRental/);
    for (const taxable of [false, true]) {
      Object.assign(s.filingUnit, { nyTaxableRental: taxable, nyResidenceMonths: 12, nyRealPropertyValue: 0 });
      assert.equal(
        path === "filed" ? unwrap(credits(filed(s, 3000))).netIncomeTax : total(restore(s)),
        golden[path === "filed" ? "nyRental" : "nyRentalAnnual"][Number(taxable)],
      );
    }
  });
  for (const age of [42, 45])
    test("PA disability omitted " + age + " " + path, () => {
      const claim = {
        householdIncomeLine13: age === 42 ? 8000 : 4000,
        qualifyingRentPaid: 6000,
        landlordPaidTaxOrPilt: true,
      };
      const s = household(pa, { wages: [0], adultAge: age, overrides: { pa1000: claim } });
      if (age === 42) s.filingUnit.adults[0].socialSecurityBenefits = { gross: 16000, taxable: 0, nontaxable: 16000 };
      if (path === "filed") assert.equal(credits(filed(s, 0)).status, "incomplete");
      else gap(restore(s), /permanentlyDisabledUnableToWork/);
      for (const disabled of [false, true]) {
        Object.assign(s.homeOverrides?.pa1000 ?? {}, { permanentlyDisabledUnableToWork: disabled });
        assert.equal(
          path === "filed" ? unwrap(credits(filed(s, 0))).netIncomeTax : total(restore(s)),
          golden.paDisability[Number(disabled)],
        );
      }
    });
  test("PA payment caps and missing claim facts " + path, () => {
    const s = household(pa, { wages: [0], adultAge: 70, overrides: { pa1000: { qualifyingRentPaid: 60 } } });
    assert.equal(path === "filed" ? unwrap(credits(filed(s, 0))).netIncomeTax : total(restore(s)), golden.paSmall[0]);
    for (const [i, [income, bill, wages]] of [
      [8000, 1010, 0],
      [25000, 390, 25000],
    ].entries()) {
      const o = household(pa, {
        wages: [wages],
        adultAge: 70,
        tenure: "owner",
        overrides: { annualPropertyBill: bill, pa1000: { householdIncomeLine13: income } },
      });
      if (path === "filed")
        assert.equal(
          unwrap(credits(filed(o, wages))).refundableCredits.find(c => c.programId === "pa-property-tax-rent-rebate")
            ?.amount,
          bill - 10,
        );
      else assert.equal(total(restore(o)), golden.paSmall[i + 1]);
    }
  });
  test("PA launch net benefits fixed award " + path, () => {
    const s = household(pa, { wages: [0], adultAge: 70 });
    s.seniorResidence = "launch-2026";
    Object.assign(s.filingUnit.adults[0], {
      annualQualifyingPension: 40000,
      paPension: "ordinary",
      socialSecurityBenefits: { gross: 1000, taxable: 850 },
    });
    if (path === "filed") {
      const x = filed(s, 40850);
      Object.assign(x.jurisdictionInputs, {
        northeastLaunchClaims: true,
        annualQualifyingRent: entry(15948, "USD/year"),
      });
      assert.equal(unwrap(credits(x)).netIncomeTax, -380);
    } else assert.equal(total(restore(s)), golden.paSmall[3]);
  });
  for (const [index, code] of ([ny, pa] as const).entries())
    test(code + " pension offset after credits " + path, () => {
      const wages = index ? 0 : 8000;
      const s = household(code, {
        wages: [wages],
        adultAge: 70,
        entries: noRent,
        overrides: index ? { ...local, cityEffectivePercentOfGross: 0 } : {},
      });
      s.filingUnit.adults[0].annualQualifyingPension = 600;
      if (path === "filed") {
        const x = filed(s, wages + 600);
        assert.equal(unwrap(credits(x)).netIncomeTax, 0);
        assert.ok([...unwrap(stateBaseCandidates(x))].length);
      } else assert.equal(total(restore(s)), golden.offset[index]);
    });
}
test("PA SP leaves local EIT material on its own", () => {
  const s = household(pa, { wages: [0], adultAge: 70, entries: noRent, overrides: local });
  s.filingUnit.adults[0].annualQualifyingPension = 1501;
  gap(saved(s), /paPension/);
  const x = filed(s, 1501);
  assert.equal(calculateStateBase(x).status, "incomplete");
});

test("NY mixed payments respect separate caps, timing, ineligible portions and saved validation", () => {
  const s = household(ny, { status: "married-filing-jointly", wages: [60000, 0], adultAge: 70, entries: noRent });
  const [a, b] = s.filingUnit.adults;
  Object.assign(a, {
    age: 59,
    annualQualifyingPension: 40000,
    nyPension: "ordinary",
    nyExemptPension: 10000,
    nyIneligiblePension: 5000,
    nyAfterBirthday: 9200,
  });
  Object.assign(b, { annualQualifyingPension: 35000, nyPension: "ordinary", nyExemptPension: 12000 });
  gap(saved(s), /nyDisabilityPay/);
  a.disabilityLine1h = 0;
  for (let n = 0; n < 2; n++) {
    const r = saved(s);
    assert.equal(complete(r, data(r)).income.stateReturn.bases[0].subtractions, 51200);
    assert.equal(unwrap(calculateStateBase(filed(r, 135000)))[0].subtractions, 51200);
    s.filingUnit.adults.reverse();
  }
  a.nyAfterBirthday = 25001;
  assert.throws(() => parseScenario(s));
  a.nyAfterBirthday = 25000;
  b.nyPension = "exempt";
  assert.throws(() => parseScenario(s));
});
test("NY IT-221 reduces line 6 by joint FAGI excess and stops at calendar 65", () => {
  const s = household(ny, { wages: [0], adultAge: 64, entries: noRent });
  const a = s.filingUnit.adults[0];
  Object.assign(a, {
    januaryFirstBirthday: true,
    nyPension: "ineligible",
    annualQualifyingPension: 17000,
    nyDisabilityLine5: 5200,
  });
  for (const [age, pension, deduction] of [
    [64, 15000, 5200],
    [64, 17000, 3200],
    [64, 20200, 0],
    [65, 15000, 0],
  ]) {
    Object.assign(a, { age, annualQualifyingPension: pension });
    assert.equal(unwrap(calculateStateBase(filed(saved(s), pension)))[0].subtractions, deduction);
  }
  const j = household(ny, { status: "married-filing-jointly", wages: [0, 0], adultAge: 55, entries: noRent });
  const [first, second] = j.filingUnit.adults;
  Object.assign(first, {
    nyPension: "ordinary",
    annualQualifyingPension: 12000,
    nyDisabilityPay: 6000,
    nyDisabilityLine5: 5200,
  });
  Object.assign(second, {
    nyPension: "ineligible",
    annualQualifyingPension: 4000,
    nyDisabilityPay: 4000,
    nyDisabilityLine5: 4000,
  });
  assert.equal(unwrap(calculateStateBase(filed(saved(j), 16000)))[0].subtractions, 8200);
});
test("PA benefits and payments at the combined materiality boundary", () => {
  const s = household(pa, { wages: [0], adultAge: 70, overrides: { ...local, pa1000: { qualifyingRentPaid: 60 } } });
  const a = s.filingUnit.adults[0];
  a.annualQualifyingPension = 300;
  assert.equal(total(saved(s)), 0);
  a.annualQualifyingPension++;
  gap(saved(s), /paPension/);
  assert.equal(calculateStateBase(filed(s, 301)).status, "incomplete");
  delete a.annualQualifyingPension;
  const claim = s.homeOverrides?.pa1000;
  assert.ok(claim);
  claim.qualifyingRentPaid = 75;
  assert.equal(total(saved(s)), 0);
  claim.qualifyingRentPaid = 75.03;
  gap(saved(s), /householdIncomeLine13/);
  claim.householdIncomeLine13 = 8000;
  gap(saved(s), /landlordPaidTaxOrPilt/);
  claim.landlordPaidTaxOrPilt = true;
  assert.equal(total(saved(s)), -15.01);
});
test("PA taxable distribution affects EIT and Schedule A but leaves fee, FICA and UC on wages", () => {
  const s = household(pa, {
    wages: [50000],
    adultAge: 70,
    tenure: "owner",
    entries: { annualMortgageInterest: 30000 },
    overrides: { annualPropertyBill: 1000, cityEffectivePercentOfGross: 1.1, paCityIncomeTaxPercentOfGross: 1 },
  });
  const a = s.filingUnit.adults[0];
  Object.assign(a, {
    annualQualifyingPension: 30000,
    paPension: "ordinary",
    paTaxablePension: 15000,
    paLocalTaxablePension: 15000,
  });
  const r = complete(saved(s), data(s));
  assert.equal(r.tax("city-income"), 700);
  assert.equal(r.tax("pa-employee-unemployment"), 50000 * (0.07 / 100));
  assert.equal(r.tax("federal-social-security"), 3100);
  assert.equal(r.income.elections.federal, "itemized-income-tax");
  assert.equal(r.income.estimatedStateLocalIncomeTaxPaid.value, 1996 + 650 + 35);
  assert.equal(r.income.federal.allowedSalt, 1996 + 650 + 35 + 1000);
  assert.equal(r.income.score, r.income.federal.netIncomeTax + 1996 + 700);
  a.paTaxablePension = 30001;
  assert.throws(() => parseScenario(s));
});
test("PA mixed spouse on split Schedule SP, with the worker order reversed", () => {
  const s = household(pa, {
    wages: [6500, 0],
    status: "married-filing-jointly",
    adultAge: 70,
    entries: noRent,
    overrides: local,
  });
  Object.assign(s.filingUnit.adults[1], {
    annualQualifyingPension: 30000,
    paPension: "ordinary",
    paTaxablePension: 15000,
    paLocalTaxablePension: 15000,
  });
  for (let n = 0; n < 2; n++) {
    const r = saved(s);
    const candidates = [...unwrap(stateBaseCandidates(filed(r, 36500)))];
    assert.deepEqual(
      candidates[1].bases.map(b => b.taxableIncome),
      n ? [15000, 6500] : [6500, 15000],
    );
    assert.equal(complete(r, data(s)).tax("city-income"), 215);
    assert.equal(complete(r, data(s)).credit("pa-tax-forgiveness"), 0);
    s.filingUnit.adults.reverse();
  }
});

test("PA split working credit follows taxable compensation including the mixed amount", () => {
  const s = household(pa, {
    wages: [11000, 10000],
    status: "married-filing-jointly",
    adultAge: 70,
    entries: noRent,
    overrides: local,
  });
  Object.assign(s.filingUnit.adults[1], {
    annualQualifyingPension: 4000,
    paPension: "ordinary",
    paTaxablePension: 2000,
    paLocalTaxablePension: 2000,
  });
  const x = filed(saved(s), 25000);
  x.federal.lines = { ...x.federal.lines, earnedIncomeCredit: 664 };
  const bases = [...unwrap(stateBaseCandidates(x))][1].bases;
  const units = bases.map(base => ({ base, schedule: unwrap(calculateStateSchedule({ ...x, base })) }));
  const calculate = createStateCreditCalculator({ federalData: year.federal, selectedUnits: units });
  assert.deepEqual(
    units.map(unit => unwrap(calculate({ ...x, ...unit })).returnLines["credit:pa-working-pennsylvanians:applied"]),
    [0, 66],
  );
});

test("NY fully exempt and ineligible portions leave less than the private cap", () => {
  const s = household(ny, { wages: [90000], adultAge: 70, entries: noRent });
  Object.assign(s.filingUnit.adults[0], {
    annualQualifyingPension: 30000,
    nyPension: "ordinary",
    nyExemptPension: 10000,
    nyIneligiblePension: 7000,
  });
  assert.equal(unwrap(calculateStateBase(filed(saved(s), 120000)))[0].subtractions, 23000);
  assert.equal(complete(saved(s), data(s)).income.stateReturn.bases[0].taxableIncome, 89000);
});

for (const path of ["household", "saved", "filed", "candidate"]) {
  const restore = (s: UsScenario) => (path === "saved" ? saved(s) : s);
  const direct = path === "filed" || path === "candidate";
  function state(x: ReturnType<typeof filed>) {
    const base =
      path === "candidate" ? [...unwrap(stateBaseCandidates(x))][0].bases[0] : unwrap(calculateStateBase(x))[0];
    const schedule = unwrap(calculateStateSchedule({ ...x, base }));
    return {
      base,
      tax: unwrap(createStateCreditCalculator({ federalData: year.federal })({ ...x, base, schedule })).netIncomeTax,
    };
  }
  test("IT-215 line 14 and federal line 1h " + path, () => {
    const s = household(ny, { wages: [0], adultAge: 55, entries: noRent });
    const a = s.filingUnit.adults[0];
    Object.assign(a, {
      legallyBlind: true,
      annualQualifyingPension: 9000,
      nyPension: "ordinary",
      nyDisabilityPay: 9000,
      nyDisabilityLine5: 5200,
      disabilityLine1h: 9000,
      disabilityPayrollExempt: true,
    });
    if (direct) {
      const x = filed(s, 9000);
      x.federal.lines = { ...x.federal.lines, earnedIncomeCredit: round2.eic.federal };
      assert.equal(state(x).tax, -round2.eic.ny);
    } else {
      const r = restore(s);
      assert.equal(total(r), round2.eic.total);
      const ret = complete(r, data(r)).income.federal;
      assert.equal(ret.earnedIncomeCredit, round2.eic.federal);
      assert.equal(ret.adjustedGrossIncome, 9000);
      assert.equal(ret.additionalLines.earnedIncome, 9000);
      Object.assign(a, { disabilityPayrollExempt: undefined });
      gap(restore(s), /disabilityPayrollExempt/);
      Object.assign(a, { disabilityLine1h: undefined });
      gap(restore(s), /disabilityLine1h/);
      Object.assign(a, { disabilityLine1h: 0 });
      assert.equal(total(restore(s)), -round2.nycFixed);
    }
  });
  test("IT-221 overlap with line 29 " + path, () => {
    const s = household(ny, { wages: [0], adultAge: 61, entries: noRent });
    const a = s.filingUnit.adults[0];
    Object.assign(a, {
      annualQualifyingPension: 18000,
      nyPension: "ordinary",
      nyIneligiblePension: 11000,
      nyDisabilityPay: 7000,
      nyDisabilityLine5: 5200,
      nyDisabilityOverlap: 2200,
      disabilityLine1h: 0,
    });
    const r = restore(s);
    const result = direct ? state(filed(r, 18000)) : undefined;
    const base = result?.base ?? complete(r, data(r)).income.stateReturn.bases[0];
    assert.equal(base.subtractions, round2.overlap.subtraction);
    assert.equal(base.taxableIncome, 3000);
    assert.equal(result ? result.tax : total(r), result ? round2.overlap.state : round2.overlap.total);
    Object.assign(a, { nyDisabilityOverlap: 0 });
    assert.equal(
      direct
        ? state(filed(s, 18000)).base.subtractions
        : complete(restore(s), data(s)).income.stateReturn.bases[0].subtractions,
      9200,
    );
    Object.assign(a, { nyDisabilityOverlap: undefined });
    if (direct)
      assert.match(
        JSON.stringify(
          path === "candidate" ? stateBaseCandidates(filed(s, 18000)) : calculateStateBase(filed(s, 18000)),
        ),
        /nyDisabilityOverlap/,
      );
    else gap(restore(s), /nyDisabilityOverlap/);
  });
  for (const tenure of ["owner", "renter"] as const)
    test("IT-214 residence and all property " + tenure + " " + path, () => {
      const owner = tenure === "owner";
      const s = household(ny, {
        wages: [0],
        adultAge: 70,
        tenure,
        entries: owner ? { homeValue: 80000 } : { monthlyQualifyingRent: 400 },
        overrides: owner ? { annualPropertyBill: 1000 } : {},
      });
      Object.assign(s.filingUnit.adults[0], { annualQualifyingPension: 3000, nyPension: "ordinary" });
      const bill = owner ? 1000 : 0;
      // The household total also includes the weighted $63 NYC school credit. See p1180.md.
      const amount = () =>
        direct ? state(filed(s, 3000)).tax + bill : Number((total(restore(s)) + round2.nycFixed).toFixed(2));
      Object.assign(s.filingUnit, {
        nyTaxableRental: true,
        nyResidenceMonths: owner ? 5 : 12,
        nyRealPropertyValue: owner ? 80000 : 100000,
      });
      assert.equal(amount(), round2[tenure][0]);
      if (owner && direct) {
        const x = filed(s, 3000);
        const itemized = { ...x, elections: { ...x.elections, state: "itemized" as const } };
        assert.equal(unwrap(calculateStateBase(itemized))[0].returnLines.realEstateTaxDeduction, bill);
      }
      Object.assign(s.filingUnit, { nyResidenceMonths: 6, nyRealPropertyValue: 85000 });
      assert.equal(amount(), round2[tenure][1]);
      Object.assign(s.filingUnit, { nyRealPropertyValue: 85001 });
      assert.equal(amount(), bill);
      for (const key of ["nyResidenceMonths", "nyRealPropertyValue"]) {
        Object.assign(s.filingUnit, { nyResidenceMonths: 6, nyRealPropertyValue: 85000, [key]: undefined });
        if (direct) assert.match(JSON.stringify(credits(filed(s, 3000))), new RegExp(key));
        else gap(restore(s), new RegExp(key));
      }
    });
  test("Philadelphia periodic retirement " + path, () => {
    const s = household(pa, {
      wages: [50000],
      adultAge: 70,
      entries: noRent,
      overrides: { cityEffectivePercentOfGross: 3.735, countyEffectivePercentOfGross: 0 },
    });
    const a = s.filingUnit.adults[0];
    Object.assign(a, {
      annualQualifyingPension: 30000,
      paPension: "ordinary",
      paTaxablePension: 15000,
      paLocalTaxablePension: 0,
    });
    const r = restore(s);
    if (direct) {
      assert.equal(state(filed(r, 80000)).tax, round2.phila.state);
      Object.assign(a, { paLocalTaxablePension: undefined });
      const x = filed(s, 80000);
      assert.match(
        JSON.stringify(path === "candidate" ? stateBaseCandidates(x) : calculateStateBase(x)),
        /paLocalTaxablePension/,
      );
    } else {
      assert.equal(total(r), round2.phila.total);
      const result = complete(r, data(r));
      assert.equal(result.tax("city-income"), round2.phila.city);
      assert.equal(result.income.estimatedStateLocalIncomeTaxPaid.value, round2.phila.city + round2.phila.state);
      assert.ok(r.homeOverrides);
      const owner = {
        ...r,
        tenure: "owner" as const,
        household: { annualMortgageInterest: 30000, annualMiles: 0, annualTaxableSpending: 0 },
        homeOverrides: { ...r.homeOverrides, annualPropertyBill: 1000 },
      };
      const itemized = complete(owner, data(owner)).income;
      assert.equal(itemized.elections.federal, "itemized-income-tax");
      assert.equal(itemized.estimatedStateLocalIncomeTaxPaid.value, round2.phila.payment);
      assert.equal(itemized.federal.allowedSalt, round2.phila.payment + 1000);
      Object.assign(a, { paLocalTaxablePension: undefined });
      gap(restore(s), /paLocalTaxablePension/);
    }
  });
}

test("NY unconfirmed disability changes EIC even when no NY tax remains", () => {
  const s = household(ny, { wages: [0], adultAge: 55, entries: noRent });
  Object.assign(s.filingUnit.adults[0], { annualQualifyingPension: 9000, nyPension: "ordinary", legallyBlind: true });
  gap(saved(s), /nyDisability/);
  delete s.filingUnit.adults[0].nyPension;
  gap(saved(s), /nyPension/);
});

test("NY line 1h on either spouse counts toward the work-related care limit without payroll", () => {
  const s = household(ny, {
    wages: [0, 5000],
    status: "married-filing-jointly",
    adultAge: 55,
    entries: noRent,
    dependents: [child(6)],
  });
  Object.assign(s.filingUnit.adults[0], {
    annualQualifyingPension: 9000,
    nyPension: "ordinary",
    nyDisabilityPay: 9000,
    nyDisabilityLine5: 5200,
    disabilityLine1h: 2000,
    disabilityPayrollExempt: true,
  });
  s.filingUnit.dependentCare = {
    persons: [{ personId: s.filingUnit.dependents[0].id, ageAtCare: 6, netExpenses: 3000 }],
    excludedDependentCareBenefits: 0,
  };
  for (let i = 0; i < 2; i++) {
    const r = complete(saved(s), data(s));
    assert.equal(r.income.federal.additionalLines.careExpenseBasis, round2.care.basis);
    assert.equal(r.income.federal.additionalLines.earnedIncome, round2.care.earnings);
    assert.equal(r.income.federal.additionalChildTaxCredit, round2.care.actc);
    assert.equal(r.tax("federal-social-security"), round2.care.socialSecurity);
    assert.equal(r.credit("ny-dependent-care-2026"), round2.care.credit);
    s.filingUnit.adults.reverse();
  }
});

test("PA local compensation uncertainty combines with the rebate in both orders", () => {
  const s = household(pa, {
    wages: [0, 0],
    status: "married-filing-jointly",
    adultAge: 70,
    overrides: { ...local, pa1000: { qualifyingRentPaid: 60 } },
  });
  const [a, b] = s.filingUnit.adults;
  Object.assign(a, { annualQualifyingPension: 300, paPension: "taxable" });
  Object.assign(b, { annualQualifyingPension: 5000, paPension: "taxable", paLocalTaxablePension: 0 });
  for (let i = 0; i < 2; i++) {
    a.annualQualifyingPension = 300;
    assert.equal(total(saved(s)), 3);
    a.annualQualifyingPension = 301;
    gap(saved(s), /paLocalTaxablePension/);
    assert.equal(calculateStateBase(filed(s, 5301)).status, "incomplete");
    s.filingUnit.adults.reverse();
  }
});

test("NY resident table first bracket, all printed bands and filing columns", () => {
  const source = readFileSync(
    new URL("../../../docs/verification/2026/sources/p858-ny-table.txt", import.meta.url),
    "utf8",
  );
  const rows = source
    .split("## New York City Tax Table")[0]
    .split("\n")
    .filter(line => /^\d[\d,]* \| [\d,]+ \| [\d,]+ \| [\d,]+ \| [\d,]+$/.test(line))
    .map(line => line.replaceAll(",", "").split(" | ").map(Number));
  for (const [status, limit, column] of [
    ["single", 8500, 2],
    ["married-filing-jointly", 17150, 3],
    ["head-of-household", 12800, 4],
  ] as const) {
    const s = household(ny, {
      status,
      wages: status === "married-filing-jointly" ? [23000, 0] : [23000],
      entries: noRent,
      adultAge: 70,
    });
    Object.assign(s.filingUnit.adults[0], { annualQualifyingPension: 7000, nyPension: "ordinary" });
    const x = filed(s, 30000);
    const [base] = unwrap(calculateStateBase(x));
    let next = 0;
    for (const row of rows) {
      if (row[0] >= limit) break;
      assert.equal(row[0], next);
      next = row[1];
      for (const taxableIncome of [row[0], row[1] - 1]) {
        const tax = unwrap(calculateStateSchedule({ ...x, base: { ...base, taxableIncome } }));
        assert.equal(tax.taxBeforeCredits, row[column], status + " " + taxableIncome);
      }
    }
    assert.equal(next, limit);
  }
});
