import assert from "node:assert/strict";
import test from "node:test";
import type { StateBaseInput } from "../../../src/us/contracts/stages.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase, stateBaseCandidates } from "../../../src/us/engine/state/base/index.ts";
import { inputFor as virginiaInput } from "../p6a-sa/helpers.ts";
import { complete as requireComplete, inputFor as westInput } from "../p6a-w/helpers.ts";
import { child, complete, household, year } from "../p414-south-central/production.ts";
import golden from "./golden.json" with { type: "json" };

const states = ["US-AZ", "US-ID", "US-VA"] as const;
type State = (typeof states)[number];
function family(home: State, expenses: number, excluded = 0, wages = [50000]) {
  const s = household(home, {
    wages,
    status: wages.length === 1 ? "head-of-household" : "married-filing-jointly",
    dependents: [child(5)],
  });
  s.filingUnit.dependentCare = {
    persons: [{ personId: "child-5", ageAtCare: 5, netExpenses: expenses }],
    excludedDependentCareBenefits: excluded,
  };
  return s;
}
function deduction(s: ReturnType<typeof family>) {
  const income = complete(s, {
    ...year,
    jurisdictions: year.jurisdictions.filter(j => s.home === j.jurisdiction),
  }).income;
  return income.stateReturn.bases.reduce(
    (sum, base) => sum + (base.returnLines.dependentCareSubtraction ?? base.returnLines.dependentCareDeduction ?? 0),
    0,
  );
}
for (const state of states) {
  test(`${state} prices net payments, reduced federal ceiling, and exhaustion`, () => {
    assert.equal(deduction(family(state, 3000)), golden.ordinary[state]);
    assert.equal(deduction(family(state, 13000)), golden.oneAboveFederalCap[state]);
    assert.equal(deduction(family(state, 13000, 2500)), golden.exclusion[state]);
    assert.equal(deduction(family(state, 13000, 3000)), golden.federalZero[state]);
  });
  test(`${state} honors saved federal nonreceipt`, () => {
    const s = family(state, 13000);
    delete s.filingUnit.dependentCare;
    s.filingUnit.paScheduleDC = { qualifyingExpenses: [13000], receivedFederalCredit: false };
    assert.equal(deduction(s), golden.nonreceipt[state]);
  });
}
test("Arizona uses age at service and rounds net payments once", () => {
  const s = family("US-AZ", 3000);
  s.filingUnit.dependents[0].age = 13;
  const person = s.filingUnit.dependentCare?.persons[0];
  assert.ok(person);
  for (const [i, age] of [12, 13].entries()) {
    person.ageAtCare = age;
    assert.equal(deduction(s), golden.ageAtService[i]);
  }
  const rounded = family("US-AZ", 99.5);
  assert.equal(deduction(rounded), golden.roundedPayment);
});
test("Idaho applies its own household ceiling and each spouse's earnings", () => {
  for (const [i, expense] of [11999, 12000, 12001].entries())
    assert.equal(deduction(family("US-ID", expense)), golden.idCap[i]);
  assert.equal(deduction(family("US-ID", 10000, 0, [60000, 4500])), golden.idLesserEarner);
});
test("Virginia counts both qualifying people when only one has net payments", () => {
  const s = family("US-VA", 8000);
  s.filingUnit.dependents.push(child(3));
  assert.ok(s.filingUnit.dependentCare);
  s.filingUnit.dependentCare.persons.push({ personId: "child-3", ageAtCare: 3, netExpenses: 0 });
  assert.equal(deduction(s), golden.vaTwoPeople);
});

function filed(home: State, lines: Record<string, number>, preliminary: boolean, wages = [50000]): StateBaseInput {
  const args = { jurisdiction: home, wages, preliminary };
  const input = home === "US-VA" ? virginiaInput(args) : westInput(args);
  const column = year.jurisdictions.find(j => j.jurisdiction === home);
  assert.ok(column);
  input.data = column;
  const federal = input.federal.pass === "final" ? input.federal.lines : input.federal.linesBeforeIncomeTaxSalt;
  federal.additionalLines = { ...federal.additionalLines, ...lines };
  return input;
}
for (const preliminary of [false, true]) {
  test(`Both filed lines take priority over a stale receipt declaration (preliminary=${preliminary})`, () => {
    for (const state of ["US-AZ", "US-ID"] as const) {
      const input = filed(
        state,
        { dependentCareCredit: 50, careNetExpenses: 3000, careEarnedIncomeLimit: 50000, careExcludedBenefits: 0 },
        preliminary,
      );
      input.filingUnit.paScheduleDC = { receivedFederalCredit: false, qualifyingExpenses: [0] };
      assert.equal(requireComplete(calculateStateBase(input))[0].subtractions, golden.filedReceipt[state]);
      // Matching expense totals do not make the filed credit a household estimate.
      input.filingUnit.paScheduleDC.qualifyingExpenses = [3000];
      assert.equal(requireComplete(calculateStateBase(input))[0].subtractions, golden.filedReceipt[state]);
    }
    const input = filed("US-VA", { careExpenseBasis: golden.filedBasis, dependentCareCredit: 0 }, preliminary);
    assert.equal(requireComplete(calculateStateBase(input))[0].returnLines.dependentCareDeduction, golden.filedBasis);
  });
}
test("Arizona subtracts the credit actually received when federal liability binds", () => {
  const input = filed("US-AZ", { careNetExpenses: 10000, careTentativeCredit: 1050, dependentCareCredit: 300 }, false);
  assert.equal(requireComplete(calculateStateBase(input))[0].subtractions, golden.cappedFederalLiability);
});
test("Arizona compares the two rounded state liabilities for a missing federal receipt", () => {
  for (const [i, ceiling] of [600, 640].entries()) {
    const input = filed("US-AZ", { careNetExpenses: 3000, careTentativeCredit: ceiling }, false);
    const result = calculateStateBase(input);
    assert.equal(golden.partialAz[i], ceiling * 0.025);
    if (i === 0) assert.equal(requireComplete(result)[0].subtractions, 3000 - ceiling);
    else {
      assert.equal(result.status, "incomplete");
      assert.match(result.gaps[0].reason, /issues\/669/);
    }
  }
});
test("Virginia separate returns can allocate code 101 once and equalize taxable incomes", () => {
  const input = filed("US-VA", { careExpenseBasis: 3000 }, false, [30000, 30000]);
  const candidates = [...requireComplete(stateBaseCandidates(input))];
  const separate = candidates.filter(c => c.filing === "independent-returns");
  assert.ok(separate.length);
  const shares = separate.map(c => c.bases.map(b => b.returnLines.dependentCareDeduction));
  assert.ok(shares.some(s => s.every((v, i) => v === golden.vaBalancedShares[i])));
  assert.ok(shares.some(s => s[0] === 3000) && shares.some(s => s[1] === 3000));
  for (const s of shares) assert.equal(s[0] + s[1], 3000);
});

test("Virginia recovers the filed basis from the rounded tentative credit on a partial worksheet", () => {
  const input = filed("US-VA", { careTentativeCredit: 700 }, false);
  const [base] = requireComplete(calculateStateBase(input, { federalData: year.federal }));
  // At 35%, 1,999, 2,000 and 2,001 all produce a rounded $700.
  assert.equal(base.returnLines.dependentCareDeduction, golden.vaPartialBasis);
});

test("Idaho's bigger ceiling can require omitted deemed-earnings months after the federal basis is settled", () => {
  const s = family("US-ID", 8000, 0, [65000, 3000]);
  s.filingUnit.adults[1].careFullTimeStudent = true;
  const data = { ...year, jurisdictions: year.jurisdictions.filter(j => s.home === j.jurisdiction) };
  const result = calculateHousehold(s, data).results[0];
  assert.equal(result.incomeTax.status, "incomplete");
  assert.ok(result.incomeTax.gaps.some(g => g.path === "dependentCare" && g.reason.includes("/issues/669")));
  const care = s.filingUnit.dependentCare;
  assert.ok(care);
  care.deemedEarningsMonths = Array.from({ length: 5 }, (_, i) => ({
    month: i + 1,
    workerId: "adult-1",
    actualEarnedIncome: 0,
    reason: "student" as const,
  }));
  assert.equal(deduction(s), golden.idStudent);
});
test("Net expenses alone cannot establish Idaho receipt, and zero state liability settles an incomplete Arizona form", () => {
  const id = filed("US-ID", { careNetExpenses: 3000, careExcludedBenefits: 0, careEarnedIncomeLimit: 50000 }, false);
  const unresolved = calculateStateBase(id, { federalData: year.federal });
  assert.equal(unresolved.status, "incomplete");
  assert.match(unresolved.gaps[0].reason, /issues\/669/);
  const az = filed("US-AZ", { careExpenseBasis: 100 }, false, [8000]);
  assert.equal(
    requireComplete(calculateStateBase(az, { federalData: year.federal }))[0].taxableIncome,
    golden.exhausted,
  );
});
