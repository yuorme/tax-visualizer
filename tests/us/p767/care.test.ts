import assert from "node:assert/strict";
import test from "node:test";
import type { StateBaseInput } from "../../../src/us/contracts/stages.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase, stateBaseCandidates } from "../../../src/us/engine/state/base/index.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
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

function filed(
  home: State,
  lines: Record<string, number>,
  preliminary: boolean,
  wages = [50000],
  dependents = 0,
): StateBaseInput {
  const status = dependents && wages.length === 1 ? ("head-of-household" as const) : undefined;
  const args = { jurisdiction: home, wages, preliminary, status, dependents };
  const input = home === "US-VA" ? virginiaInput(args) : westInput(args);
  const column = year.jurisdictions.find(j => j.jurisdiction === home);
  assert.ok(column);
  input.data = column;
  if (home === "US-VA") for (const a of input.filingUnit.adults) a.vaDisabilityIncome = 0;
  const federal = input.federal.pass === "final" ? input.federal.lines : input.federal.linesBeforeIncomeTaxSalt;
  federal.additionalLines = { ...federal.additionalLines, ...lines };
  return input;
}

function filedResult(input: StateBaseInput) {
  const options = { federalData: year.federal };
  const [base] = requireComplete(calculateStateBase(input, options));
  const schedule = requireComplete(calculateStateSchedule({ ...input, base }));
  const { netIncomeTax } = requireComplete(createStateCreditCalculator(options)({ ...input, base, schedule }));
  return { deduction: base.subtractions, netIncomeTax };
}
for (const preliminary of [false, true]) {
  test(`Arizona needs filed receipt when a stale claim denies it (preliminary=${preliminary})`, () => {
    const input = filed(
      "US-AZ",
      {
        careQualifyingPersons: 1,
        careExpenseBasis: 2000,
        careTentativeCredit: 700,
        careExcludedBenefits: 0,
        careEarnedIncomeLimit: 50000,
      },
      preliminary,
      [50000],
      1,
    );
    input.filingUnit.paScheduleDC = { qualifyingExpenses: [12000], receivedFederalCredit: false };
    const result = calculateStateBase(input, { federalData: year.federal });
    assert.equal(result.status, "incomplete");
    assert.match(result.gaps[0].reason, /issues\/669/);
    const federal = input.federal.pass === "final" ? input.federal.lines : input.federal.linesBeforeIncomeTaxSalt;
    federal.additionalLines = { ...federal.additionalLines, dependentCareCredit: 700 };
    assert.deepEqual(filedResult(input), golden.azFiledBelowLimits);
  });

  test(`Idaho needs the person count at the one-person ceiling (preliminary=${preliminary})`, () => {
    const input = filed(
      "US-ID",
      { careExpenseBasis: 3000, careNetExpenses: 12000, dependentCareCredit: 1050 },
      preliminary,
      [50000],
      2,
    );
    const result = calculateStateBase(input, { federalData: year.federal });
    assert.equal(result.status, "incomplete");
    assert.match(result.gaps[0].reason, /issues\/669/);
  });

  test(`Virginia reduces the expense ceiling when line 6 is missing (preliminary=${preliminary})`, () => {
    const input = filed(
      "US-VA",
      { careQualifyingPersons: 1, careNetExpenses: 8000, careExcludedBenefits: 1000 },
      preliminary,
    );
    const [base] = requireComplete(calculateStateBase(input, { federalData: year.federal }));
    assert.equal(base.returnLines.dependentCareDeduction, golden.vaFiledReducedCeiling);
  });

  test(`Idaho recovers excluded benefits from filed line 6 (preliminary=${preliminary})`, () => {
    const control = filedResult(filed("US-ID", {}, preliminary, [50000], 1));
    for (const [basis, expected] of [
      [3000, golden.idFiledFullCap],
      [2500, golden.idFiledReducedCap],
    ] as const) {
      const input = filed(
        "US-ID",
        {
          careQualifyingPersons: 1,
          careEarnedIncomeLimit: 50000,
          careNetExpenses: 12000,
          careExpenseBasis: basis,
          dependentCareCredit: basis * 0.35,
        },
        preliminary,
        [50000],
        1,
      );
      const result = filedResult(input);
      assert.deepEqual(
        { deduction: result.deduction, taxReduction: control.netIncomeTax - result.netIncomeTax },
        expected,
      );
      input.filingUnit.paScheduleDC = {
        qualifyingExpenses: [12000],
        excludedDependentCareBenefits: 2500,
        receivedFederalCredit: true,
      };
      assert.deepEqual(filedResult(input), result);
    }
  });

  for (const [basis, expected] of [
    [0, golden.azFiledZero],
    [2000, golden.azFiledBelowLimits],
  ] as const) {
    test(`Arizona uses filed expenses at line 6 of $${basis} below every limit (preliminary=${preliminary})`, () => {
      const input = filed(
        "US-AZ",
        {
          careQualifyingPersons: 1,
          careEarnedIncomeLimit: 50000,
          careExcludedBenefits: 0,
          careExpenseBasis: basis,
          dependentCareCredit: basis * 0.35,
        },
        preliminary,
        [50000],
        1,
      );
      if (basis === 0) input.filingUnit.paScheduleDC = { qualifyingExpenses: [12000], receivedFederalCredit: true };
      assert.deepEqual(filedResult(input), expected);
    });
  }

  test(`A filed joint return can be limited by the lower earner (preliminary=${preliminary})`, () => {
    const input = filed(
      "US-ID",
      {
        careQualifyingPersons: 1,
        careNetExpenses: 12000,
        careExcludedBenefits: 0,
        careExpenseBasis: 3000,
        dependentCareCredit: 1050,
      },
      preliminary,
      [60000, 4500],
      1,
    );
    input.filingUnit.adults[1].careFullTimeStudent = true;
    const result = calculateStateBase(input, { federalData: year.federal });
    assert.equal(result.status, "incomplete");
    assert.match(result.gaps[0].reason, /issues\/669/);
  });

  test(`Arizona leaves payments open when a filed limit equals line 6 (preliminary=${preliminary})`, () => {
    for (const [earnings, exclusion] of [
      [2000, 0],
      [50000, 1000],
    ]) {
      const input = filed(
        "US-AZ",
        {
          careQualifyingPersons: 1,
          careEarnedIncomeLimit: earnings,
          careExcludedBenefits: exclusion,
          careExpenseBasis: 2000,
          dependentCareCredit: 700,
        },
        preliminary,
        earnings === 2000 ? [48000, 2000] : [50000],
        1,
      );
      const result = calculateStateBase(input, { federalData: year.federal });
      assert.equal(result.status, "incomplete");
      assert.match(result.gaps[0].reason, /issues\/669/);
    }
  });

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
