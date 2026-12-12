import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario } from "../../../src/us/contracts/household.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { input as stageInput, complete as value } from "../p6c-sc/helpers.ts";
import { child, complete, household, incomplete, year } from "../p414-south-central/production.ts";
import slotB from "./filed-care-golden.json" with { type: "json" };
import golden from "./golden.json" with { type: "json" };
import review from "./review-golden.json" with { type: "json" };

type State = "AR" | "KY" | "LA";

function scenario(code: State, wages: number[], ages: number[], expenses: number[]) {
  const s = household(`US-${code}`, {
    status: wages.length === 1 ? "head-of-household" : "married-filing-jointly",
    wages,
    dependents: ages.map((age, i) => child(age, { id: `child-${i}` })),
    tenure: "owner",
    overrides: { annualPropertyBill: 0 },
  });
  const care = {
    persons: ages.map((age, i) => ({ personId: `child-${i}`, ageAtCare: age, netExpenses: expenses[i] })),
  };
  s.filingUnit.dependentCare = care;
  return s;
}
function care(s: ReturnType<typeof scenario>) {
  const claim = s.filingUnit.dependentCare;
  assert.ok(claim);
  return claim;
}
const data = (s: ReturnType<typeof scenario>) => ({
  ...year,
  jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home),
});
const run = (s: ReturnType<typeof scenario>) => complete(parseScenario(s), data(s));
const gaps = (s: ReturnType<typeof scenario>) => incomplete(parseScenario(s), data(s));

test("AR2441 frozen AGI table, shared expense ceiling and lower spouse wages", () => {
  for (const [income, amount] of [
    [15000, golden.ar.fullRefund],
    [15001, golden.ar.firstStep],
    [43000, golden.ar.lastStep],
    [43001, golden.ar.floor],
    [50000, golden.ar.ordinary],
  ]) {
    const s = scenario("AR", [income], [5], [4000]);
    s.filingUnit.ar2441 = { attendance: { approvedDays: 1, otherDays: 0 } };
    assert.equal(run(s).credit("ar-dependent-care:early-childhood"), amount);
  }
  const two = scenario("AR", [50000], [5, 8], [10000, 0]);
  assert.equal(run(two).credit("ar-dependent-care"), golden.ar.twoPeople);
  const joint = scenario("AR", [2000, 50000], [5, 8], [6000, 0]);
  assert.equal(run(joint).credit("ar-dependent-care"), golden.ar.lowerEarner);
  const fsa = scenario("AR", [50000], [5, 8], [0, 0]);
  care(fsa).excludedDependentCareBenefits = 7500;
  const r = run(fsa);
  assert.equal(r.income.federal.additionalLines.dependentCareCredit, 0);
  assert.equal(r.income.stateReturn.bases[0].adjustedGrossIncome, 52500);
  assert.equal(r.credit("ar-dependent-care"), golden.ar.afterBenefits);
});

test("Arkansas refunds approved attendance days even with zero federal and state liability", () => {
  const s = scenario("AR", [15000], [5], [3000]);
  assert.ok(gaps(s).some(g => g.path === "ar2441.attendance"));
  s.filingUnit.ar2441 = { attendance: { approvedDays: 1, otherDays: 3 } };
  const r = run(s);
  assert.equal(r.income.federal.additionalLines.dependentCareCredit, 0);
  assert.equal(r.credit("ar-dependent-care:early-childhood"), golden.ar.mixedRefund);
  assert.equal(r.credit("ar-dependent-care:ordinary"), 0);
  delete s.filingUnit.ar2441;
  for (const [net, material] of [
    [220, false],
    [225, true],
  ] as const) {
    care(s).persons[0].netExpenses = net;
    if (material) assert.ok(gaps(s).some(g => g.path === "ar2441.attendance"));
    else assert.equal(run(s).credit("ar-dependent-care"), 0);
  }
});

test("Kentucky Form 740 uses line 11 after the family-size credit and combines both spouse columns", () => {
  assert.equal(run(scenario("KY", [50000], [5], [3000])).credit("ky-dependent-care"), golden.ky.ordinary);
  assert.equal(run(scenario("KY", [15000], [5], [3000])).credit("ky-dependent-care"), golden.ky.lowLiability);
  for (const wages of [
    [2000, 50000],
    [50000, 2000],
  ]) {
    const r = run(scenario("KY", wages, [5], [3000]));
    assert.equal(r.income.stateReturn.bases.length, 2);
    assert.equal(r.credit("ky-dependent-care"), golden.ky.combined);
  }
});

test("Louisiana uses unreduced child care at low income and sums the highest facility rating per child", () => {
  const s = scenario("LA", [25000], [5, 4], [3000, 3000]);
  assert.ok(gaps(s).some(g => g.path === "laCertifiedCareStars"));
  s.filingUnit.dependents[0].laCertifiedCareStars = 4;
  s.filingUnit.dependents[1].laCertifiedCareStars = 3;
  const r = run(s);
  assert.equal(r.credit("la-dependent-care:refundable"), golden.la.twoChildren);
  assert.equal(r.credit("la-workforce-child-care:refundable"), golden.la.twoCertificates);
  const single = scenario("LA", [25000], [8], [3000]);
  assert.equal(run(single).credit("la-dependent-care:refundable"), golden.la.low);
  const nonreceipt = single.filingUnit;
  delete nonreceipt.dependentCare;
  nonreceipt.paScheduleDC = { qualifyingExpenses: [3000], receivedFederalCredit: false };
  assert.ok(gaps(single).some(g => g.path === review.la.missingChildExpenses));
});

test("Louisiana excludes an incapable adult from the refundable child worksheet", () => {
  const s = scenario("LA", [15000], [20], [3000]);
  care(s).persons[0].incapableOfSelfCare = true;
  assert.equal(run(s).credit("la-dependent-care"), 0);
});

test("Louisiana workforce worksheet uses the unrounded sum of rating multiples and whole-dollar award", () => {
  const s = scenario("LA", [50000], [5], [3000]);
  s.filingUnit.dependents[0].laCertifiedCareStars = 2;
  const r = run(s);
  assert.equal(r.credit("la-dependent-care:nonrefundable"), golden.la.lowToHigh);
  assert.equal(r.credit("la-workforce-child-care:nonrefundable"), golden.la.facilityHalf);
});

test("AR2441 rounds each worksheet line and ignores immaterial W-2 splits", () => {
  const half = scenario("AR", [16000], [5], [125]);
  half.filingUnit.ar2441 = { attendance: { approvedDays: 1, otherDays: 0 } };
  assert.equal(run(half).credit("ar-dependent-care:early-childhood"), golden.ar.halfDollar);

  const joint = scenario("AR", [20000, 55000], [8, 9], [1000, 0]);
  care(joint).excludedDependentCareBenefits = 5001;
  const common = run(joint);
  for (const firstSpouseWageAddition of [0, 1]) {
    joint.filingUnit.ar2441 = { firstSpouseWageAddition };
    const explicit = run(joint).bar.tax.netYearlyTax;
    assert.ok(common.bar.tax.netYearlyTax !== null && explicit !== null);
    assert.ok(Math.abs(common.bar.tax.netYearlyTax - explicit) <= 15);
  }
  assert.equal(common.credit("ar-dependent-care"), golden.ar.afterBenefits);
});

test("Louisiana certificates use age during the tax year and apply one combined materiality bound", () => {
  const birthday = scenario("LA", [25000], [6], [3000]);
  care(birthday).persons[0].orAgeOnJanuary1 = 5;
  birthday.filingUnit.dependents[0].laCertifiedCareStars = 5;
  assert.equal(run(birthday).credit("la-workforce-child-care"), golden.la.birthdayFacility);
  care(birthday).persons[0].orAgeOnJanuary1 = 6;
  assert.equal(run(birthday).credit("la-workforce-child-care"), 0);

  const small = scenario("LA", [15000], [5], [28]);
  assert.equal(run(small).credit("la-workforce-child-care"), 0); // At most twice $7.
  care(small).persons[0].netExpenses = 29;
  assert.ok(gaps(small).some(g => g.path === "laCertifiedCareStars")); // Twice $8.
  small.filingUnit.dependents[0].laCertifiedCareStars = 1;
  assert.equal(run(small).credit("la-workforce-child-care"), 0);
  const combined = scenario("LA", [15000], [4, 5], [8, 8]);
  assert.ok(gaps(combined).some(g => g.path === "laCertifiedCareStars")); // Twice $4 per child, $16 combined.
});

test("Kentucky preserves nonreceipt on saved PA claims and the state liability cap", () => {
  const s = scenario("KY", [50000], [5], [3000]);
  delete s.filingUnit.dependentCare;
  s.filingUnit.paScheduleDC = { qualifyingExpenses: [3000], receivedFederalCredit: false };
  assert.equal(run(s).credit("ky-dependent-care"), 0);
  assert.equal(stage("KY", 50000, 795, 20)["credit:ky-dependent-care:applied"], 20);
});

function stage(code: "LA" | "KY", income: number, allowed: number, tax: number) {
  const input = stageInput(
    {
      id: "filed",
      jurisdiction: `US-${code}`,
      income,
      tax,
      status: "head-of-household",
      expected: {},
      net: 0,
    },
    year,
  );
  assert.equal(input.federal.pass, "final");
  input.federal.lines.taxBeforeCredits = allowed;
  input.federal.lines.additionalLines = { careTentativeCredit: 1500, dependentCareCredit: allowed };
  return value(createStateCreditCalculator({ federalData: year.federal })(input)).returnLines;
}

test("filed federal lines determine every Louisiana AGI band, top cap and current-year liability", () => {
  for (const [income, expected] of golden.la.tiers)
    assert.equal(stage("LA", income, 795, 999)["credit:la-dependent-care:applied"], expected);
  assert.equal(stage("LA", 61000, 125, 999)["credit:la-dependent-care:applied"], golden.la.smallHigh);
  assert.equal(stage("LA", 35000, 795, 17)["credit:la-dependent-care:applied"], 17);
  assert.equal(stage("KY", 50000, 125, 999)["credit:ky-dependent-care:applied"], golden.ky.allowedOnly);
});

function filed(code: State, income: number, ages: number[], lines: Record<string, number>, tax = 999) {
  const input = stageInput(
    {
      id: "filed worksheet",
      jurisdiction: `US-${code}`,
      income,
      tax,
      status: "head-of-household",
      childAges: ages,
      expected: {},
      net: 0,
    },
    year,
  );
  assert.equal(input.federal.pass, "final");
  input.federal.lines.taxBeforeCredits = 1500;
  input.federal.lines.additionalLines = lines;
  input.schedule = { ...input.schedule, returnLines: { ...input.schedule.returnLines, arLine28: income } };
  return input;
}
const calculate = createStateCreditCalculator({ federalData: year.federal });

test("IT-540 refundable worksheet assigns only under-13 expenses on named, filed and legacy claims", () => {
  const lines = { careQualifyingPersons: 1, careTentativeCredit: 1350, dependentCareCredit: 95 };
  for (const legacy of [false, true]) {
    for (const [age, expected] of [
      [20, review.la.adultOnly],
      [8, review.la.childOnly],
    ]) {
      const input = filed("LA", 25000, [age], lines);
      if (legacy) input.filingUnit.paScheduleDC = { qualifyingExpenses: [3000], receivedFederalCredit: false };
      if (age === 8) {
        const anonymous = calculate(input);
        assert.equal(anonymous.status, "incomplete");
        assert.ok(anonymous.gaps.some(g => g.path === review.la.missingChildExpenses));
        delete input.filingUnit.paScheduleDC;
        input.filingUnit.dependentCare = { persons: [{ personId: "child-0", ageAtCare: age, netExpenses: 3000 }] };
      }
      assert.equal(value(calculate(input)).returnLines["credit:la-dependent-care:refundable:applied"], expected);
    }
    const mixed = filed("LA", 25000, [8, 20], lines);
    if (legacy) mixed.filingUnit.paScheduleDC = { qualifyingExpenses: [3000], receivedFederalCredit: false };
    const unresolved = calculate(mixed);
    assert.equal(unresolved.status, "incomplete");
    assert.ok(unresolved.gaps.some(g => g.path === review.la.missingChildExpenses));
  }
  const saved = scenario("LA", [25000], [20], [3000]);
  delete saved.filingUnit.dependentCare;
  saved.filingUnit.paScheduleDC = { qualifyingExpenses: [3000], receivedFederalCredit: false };
  assert.equal(run(saved).credit("la-dependent-care"), review.la.adultOnly);
  const birthday = filed("LA", 25000, [13], lines);
  assert.equal(calculate(birthday).status, "incomplete");
  birthday.filingUnit.dependentCare = { persons: [{ personId: "child-0", ageAtCare: 12, netExpenses: 3000 }] };
  assert.equal(value(calculate(birthday)).returnLines["credit:la-dependent-care:applied"], review.la.childOnly);
  const mixed = scenario("LA", [25000], [8, 20], [1000, 2000]);
  care(mixed).persons[1].incapableOfSelfCare = true;
  assert.equal(run(mixed).credit("la-dependent-care"), review.la.namedMixed);
  care(mixed).persons[0].netExpenses = 0;
  assert.equal(run(mixed).credit("la-dependent-care"), review.la.adultOnly);
});

test("IT-540 uses the claimed Schedule 3 award and bounds missing claims together with workforce care", () => {
  const lines: Record<string, number> = { careTentativeCredit: 1050 };
  const input = filed("LA", 50000, [8], lines);
  const unresolved = calculate(input);
  assert.equal(unresolved.status, "incomplete");
  assert.ok(unresolved.gaps.some(g => g.path === review.la.missingSchedule3));
  lines.dependentCareCredit = 0;
  assert.equal(value(calculate(input)).returnLines["credit:la-dependent-care:applied"], review.la.noClaim);
  delete lines.dependentCareCredit;
  lines.careTentativeCredit = 150;
  assert.equal(value(calculate(input)).returnLines["credit:la-dependent-care:applied"], review.la.noClaim);
  input.filingUnit.dependents[0].age = 5;
  input.filingUnit.dependents[0].laCertifiedCareStars = 2;
  assert.equal(calculate(input).status, "incomplete");
});

test("Louisiana workforce entitlement survives ordinary care exhausting state liability", () => {
  const input = filed("LA", 50000, [5], { dependentCareCredit: 1050 }, 17);
  input.filingUnit.dependents[0].laCertifiedCareStars = 2;
  const lines = value(calculate(input)).returnLines;
  assert.equal(lines["credit:la-dependent-care:entitlement"], review.la.ordinaryEntitlement);
  assert.equal(lines["credit:la-dependent-care:applied"], review.la.ordinaryApplied);
  assert.equal(lines["credit:la-workforce-child-care:entitlement"], review.la.workforceEntitlement);
  assert.equal(lines["credit:la-workforce-child-care:applied"], review.la.workforceApplied);
});

test("AR1000EC requires line 7B eligibility for the child attending certified care", () => {
  const s = scenario("AR", [7500, 7500], [5], [3000]);
  const dependent = s.filingUnit.dependents[0];
  dependent.relationship = "foster-child";
  dependent.monthsInHome = 7;
  assert.equal(run(s).credit("ar-dependent-care:early-childhood"), review.ar.partYearFosterRefund);
  s.filingUnit.ar2441 = { attendance: { approvedDays: 1, otherDays: 0 } };
  assert.equal(run(s).credit("ar-dependent-care:early-childhood"), review.ar.partYearFosterRefund);
  dependent.monthsInHome = 12;
  assert.equal(run(s).credit("ar-dependent-care:early-childhood"), review.ar.fullYearFosterRefund);
  const mixed = scenario("AR", [7500, 7500], [5, 8], [3000, 3000]);
  mixed.filingUnit.dependents[0].monthsInHome = 3;
  assert.equal(run(mixed).credit("ar-dependent-care:early-childhood"), review.ar.partYearFosterRefund);
});

test("AR2441 reconstructs filed basis after the W-2 addition and uses federal AGI for line 8", () => {
  const plain = filed("AR", 50000, [8], { careQualifyingPersons: 1, careExpenseBasis: 3000 });
  assert.equal(value(calculate(plain)).returnLines["credit:ar-dependent-care:applied"], review.ar.filedOrdinary);
  const parts = filed("AR", 50000, [8], {
    careQualifyingPersons: 1,
    careNetExpenses: 3000,
    careEarnedIncomeLimit: 50000,
  });
  assert.equal(value(calculate(parts)).returnLines["credit:ar-dependent-care:applied"], review.ar.filedOrdinary);
  for (const [income, expected] of [
    [50000, review.ar.filedAfterBenefits],
    [41000, review.ar.federalAgiRate],
  ]) {
    const input = filed("AR", income, [5, 8], {
      careQualifyingPersons: 2,
      careExcludedBenefits: 7500,
      careExpenseBasis: 0,
      careEarnedIncomeLimit: income,
      careNetExpenses: 0,
    });
    input.base = { ...input.base, adjustedGrossIncome: income + 2500, returnLines: { careWageAddition: 2500 } };
    assert.equal(value(calculate(input)).returnLines["credit:ar-dependent-care:applied"], expected);
  }
});

test("Arkansas assigns taxable benefits to their W-2 spouse and detects material interior allocations", () => {
  const s = scenario("AR", [10000, 45000], [5, 8], [0, 0]);
  care(s).excludedDependentCareBenefits = 7500;
  for (const { first, annualTax, stateTax } of review.ar.allocation) {
    s.filingUnit.ar2441 = { firstSpouseWageAddition: first };
    const result = run(s);
    assert.deepEqual(
      result.income.stateReturn.bases.map(b => b.additions),
      [first, 2500 - first],
    );
    assert.equal(
      result.income.stateTaxes.reduce((sum, t) => sum + t.netIncomeTax, 0),
      stateTax,
    );
    assert.equal(result.bar.tax.netYearlyTax, annualTax);
  }
  delete s.filingUnit.ar2441;
  assert.ok(gaps(s).some(g => g.path === review.ar.missingAllocation));
  s.filingUnit.adults[0].grossAnnualWages = 20000;
  s.filingUnit.adults[1].grossAnnualWages = 30000;
  assert.ok(gaps(s).some(g => g.path === review.ar.missingAllocation));
});

test("Louisiana needs the actual Schedule 3 claim even with named care and a five-star certificate", () => {
  const lines: Record<string, number> = {};
  const input = filed("LA", 50000, [5], lines, 730);
  input.filingUnit.dependentCare = { persons: [{ personId: "child-0", ageAtCare: 5, netExpenses: 3000 }] };
  input.filingUnit.dependents[0].laCertifiedCareStars = 5;
  for (const partial of [false, true]) {
    if (partial) lines.careTentativeCredit = 1050;
    const unknown = calculate(input);
    assert.equal(unknown.status, "incomplete");
    assert.ok(unknown.gaps.some(g => g.path === "dependentCare" && g.reason.includes("Schedule 3")));
  }
  lines.dependentCareCredit = 0;
  assert.equal(value(calculate(input)).netIncomeTax, slotB.la.noClaimTax);
  delete input.filingUnit.dependentCare;
  input.filingUnit.paScheduleDC = { qualifyingExpenses: [3000], receivedFederalCredit: false };
  lines.dependentCareCredit = 1050;
  const result = value(calculate(input));
  const estimate = scenario("LA", [50000], [5], [3000]);
  delete estimate.filingUnit.dependentCare;
  estimate.filingUnit.paScheduleDC = input.filingUnit.paScheduleDC;
  assert.equal(run(estimate).credit("la-dependent-care"), 0);
  assert.equal(result.returnLines["credit:la-dependent-care:applied"], slotB.la.ordinary);
  assert.equal(result.returnLines["credit:la-workforce-child-care:applied"], slotB.la.fiveStar);
  assert.equal(result.netIncomeTax, slotB.la.claimedTax);
});

test("Louisiana completes a zero current-year expense basis with Schedule 3 omitted", () => {
  const input = filed("LA", 50000, [5], { careExpenseBasis: 0 }, 730);
  const result = value(calculate(input));
  assert.equal(result.returnLines["credit:la-dependent-care:applied"], 0);
  assert.equal(result.returnLines["credit:la-workforce-child-care:applied"], 0);
  assert.equal(result.netIncomeTax, slotB.la.noClaimTax);
});

test("Louisiana missing facility rating costs nothing after ordinary care exhausts liability", () => {
  const input = filed("LA", 50000, [5], { dependentCareCredit: 1050 }, 17);
  const result = value(calculate(input));
  assert.equal(result.returnLines["credit:la-dependent-care:applied"], review.la.ordinaryApplied);
  assert.equal(result.returnLines["credit:la-workforce-child-care:applied"], review.la.workforceApplied);
  assert.equal(result.netIncomeTax, 0);
});

test("Kentucky gives the filed line 11 priority over a saved nonreceipt declaration", () => {
  const lines: Record<string, number> = { dependentCareCredit: 1050 };
  const input = filed("KY", 50000, [5], lines);
  input.filingUnit.paScheduleDC = { qualifyingExpenses: [3000], receivedFederalCredit: false };
  assert.equal(value(calculate(input)).returnLines["credit:ky-dependent-care:applied"], slotB.ky.filed);
  delete lines.dependentCareCredit;
  assert.equal(value(calculate(input)).returnLines["credit:ky-dependent-care:applied"], 0);
});

test("Kentucky limits an unresolved Form 2441 amount to remaining combined liability", () => {
  for (const tax of [10, 15, 16]) {
    const lines: Record<string, number> = { careQualifyingPersons: 1 };
    const input = filed("KY", 50000, [5], lines, tax);
    if (tax <= 15) assert.equal(value(calculate(input)).netIncomeTax, tax);
    else {
      const result = calculate(input);
      assert.equal(result.status, "incomplete");
      assert.ok(result.gaps.some(g => g.path === "dependentCare"));
    }
    for (const amount of [0, 1050]) {
      lines.dependentCareCredit = amount;
      assert.equal(value(calculate(input)).netIncomeTax, amount ? 0 : tax);
    }
  }
  // $140 of filed basis at 35% gives at most $49 federally and $10 on Form 740.
  const small = filed("KY", 50000, [5], { careExpenseBasis: 140 });
  assert.equal(value(calculate(small)).returnLines["credit:ky-dependent-care:applied"], 0);
});

test("Kentucky combines both spouse columns before testing a missing Form 2441 amount", () => {
  for (const tax of [5, 8]) {
    const columns = ["adult-0", "adult-1"].map(id => {
      const input = stageInput(
        {
          id: "joint care",
          jurisdiction: "US-KY",
          status: "married-filing-jointly",
          wages: [25000, 25000],
          income: 50000,
          stateAgi: 25000,
          stateAdultIds: [id],
          stateStatus: "married-filing-separately",
          childAges: [5],
          tax,
          net: 0,
          expected: {},
        },
        year,
      );
      input.base.unitId = input.schedule.unitId = id;
      assert.equal(input.federal.pass, "final");
      input.federal.lines.taxBeforeCredits = 1500;
      input.federal.lines.additionalLines = { careQualifyingPersons: 1 };
      return input;
    });
    const joint = createStateCreditCalculator({ federalData: year.federal, selectedUnits: columns });
    for (const input of columns) {
      const result = joint(input);
      if (tax === 5) assert.equal(value(result).netIncomeTax, tax);
      else {
        assert.equal(result.status, "incomplete");
        assert.ok(result.gaps.some(g => g.path === "dependentCare"));
      }
    }
  }
});

test("Arkansas counts people who received care for the student earnings floor", () => {
  const s = scenario("AR", [50000, 0], [8, 9], [3000, 0]);
  const spouse = s.filingUnit.adults[1];
  spouse.careFullTimeStudent = true;
  care(s).deemedEarningsMonths = [1, 2, 3, 4, 5].map(month => ({ workerId: spouse.id, month, reason: "student" }));
  for (const [secondExpense, expected] of [
    [0, slotB.ar.oneRecipient],
    [1, slotB.ar.twoRecipients],
  ]) {
    care(s).persons[1].netExpenses = secondExpense;
    const result = run(s);
    assert.equal(result.income.federal.additionalLines.careEarnedIncomeLimit, 2500);
    assert.equal(result.credit("ar-dependent-care"), expected);
    if (!secondExpense) assert.equal(result.bar.tax.netYearlyTax, slotB.ar.annualTax);
  }
  care(s).persons[1].netExpenses = 0;
  care(s).excludedDependentCareBenefits = 500;
  assert.ok(gaps(s).some(g => g.path === "dependentCare"));
  care(s).persons[0].netExpenses = 1400;
  assert.equal(run(s).credit("ar-dependent-care"), slotB.ar.oneRecipient);
});
