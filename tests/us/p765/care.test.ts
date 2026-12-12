import assert from "node:assert/strict";
import test from "node:test";
import { calculateStateCredits, createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { type Fixture, input as stage, complete as value } from "../p6c-sc/helpers.ts";
import { child, complete, household, year } from "../p414-south-central/production.ts";
import golden from "./golden.json" with { type: "json" };

type State = keyof typeof golden.ordinary;
const calculate = createStateCreditCalculator({ federalData: year.federal });
function filed(state: State, lines: Record<string, number>, options: Partial<Fixture> = {}) {
  const input = stage(
    {
      id: "filed",
      jurisdiction: state,
      status: "head-of-household",
      income: 50000,
      tax: 2000,
      childAges: [8],
      tenure: "renter",
      expected: {},
      net: 0,
      ...options,
    },
    year,
  );
  assert.equal(input.federal.pass, "final");
  input.federal.lines.additionalLines = lines;
  input.federal.lines.taxBeforeCredits = 1500;
  return input;
}
function amount(input: ReturnType<typeof filed>, run = calculateStateCredits) {
  const code = input.data.jurisdiction.slice(3).toLowerCase();
  return value(run(input)).returnLines[`credit:${code}-dependent-care:applied`];
}
function gap(input: ReturnType<typeof filed>, path = "dependentCare") {
  const result = calculateStateCredits(input);
  assert.equal(result.status, "incomplete");
  assert.ok(result.gaps.some(g => g.path === path && g.reason.includes("/issues/669")));
}

for (const state of ["US-GA", "US-DE", "US-SC"] as const) {
  test(`${state} shared claim, age at service, incapable recipient, and full reimbursement`, () => {
    const s = household(state, {
      wages: [50000],
      status: "head-of-household",
      dependents: [child(5)],
      tenure: "owner",
      overrides: { annualPropertyBill: 0 },
    });
    const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === state) };
    const id = `${state.slice(3).toLowerCase()}-dependent-care`;
    s.filingUnit.dependentCare = { persons: [{ personId: "child-5", ageAtCare: 5, netExpenses: 3000 }] };
    const result = complete(s, data);
    assert.equal(result.credit(id), golden.ordinary[state]);
    const person = s.filingUnit.dependentCare.persons[0];
    s.filingUnit.dependents[0].age = 13;
    person.ageAtCare = 13;
    assert.equal(complete(s, data).credit(id), 0);
    person.incapableOfSelfCare = true;
    const olderAward = state === "US-SC" ? golden.southCarolina.onePersonMax : golden.ordinary[state];
    assert.equal(complete(s, data).credit(id), olderAward);
    person.incapableOfSelfCare = false;
    person.ageAtCare = 12;
    assert.equal(complete(s, data).credit(id), olderAward);
    person.netExpenses = 0;
    s.filingUnit.dependentCare.excludedDependentCareBenefits = 7500;
    const reimbursed = complete(s, data);
    assert.equal(reimbursed.credit(id), golden.southCarolina.fullyExcludedBasis);
    assert.equal(
      reimbursed.income.stateReturn.bases[0].additions,
      state === "US-SC" ? golden.southCarolina.wageAddition : 0,
    );
  });
}
for (const state of ["US-DE", "US-GA"] as const) {
  test(`${state} filed and estimated receipt on both federal passes`, () => {
    const input = filed(state, { dependentCareCredit: 79, careTentativeCredit: 1000 });
    input.filingUnit.paScheduleDC = { qualifyingExpenses: [3000], receivedFederalCredit: false };
    assert.equal(input.federal.pass, "final");
    const preliminary = {
      ...input,
      federal: { pass: "preliminary" as const, linesBeforeIncomeTaxSalt: input.federal.lines },
    };
    for (const run of [calculateStateCredits, calculate])
      for (const candidate of [input, preliminary]) {
        assert.equal(amount(candidate, run), golden.match.filed79);
        assert.equal(
          amount({ ...candidate, federalCareSource: "household" }, run),
          state === "US-GA" ? golden.match.knownZero : golden.match.filed79,
        );
      }
  });
  test(`${state} incomplete line 11 uses known zeros, applicable rate and lower earnings`, () => {
    for (const line of [
      "careEarnedIncomeLimit",
      "careExpenseBasis",
      "careNetExpenses",
      "careQualifyingPersons",
      "careTentativeCredit",
      "dependentCareCredit",
    ])
      assert.equal(amount(filed(state, { [line]: 0 })), golden.match.knownZero);
    assert.equal(amount(filed(state, { careExpenseBasis: golden.match.basisBoundary - 1 })), golden.match.immaterial);
    gap(filed(state, { careExpenseBasis: golden.match.basisBoundary }));
    const input = filed(
      state,
      { careNetExpenses: 3000, careQualifyingPersons: 1 },
      { status: "married-filing-jointly", wages: [49950, 50] },
    );
    input.filingUnit.dependentCare = {
      persons: [{ personId: "child-0", ageAtCare: 8, netExpenses: 3000 }],
      deemedEarningsMonths: [],
    };
    assert.equal(amount(input), golden.match.immaterial);
    const named = filed(state, {});
    named.filingUnit.dependentCare = input.filingUnit.dependentCare;
    if (state === "US-GA") gap(named);
    else assert.equal(amount(named), golden.ordinary["US-DE"]);
    const zero = filed(state, { careTentativeCredit: 1050 });
    assert.equal(zero.federal.pass, "final");
    zero.federal.lines.taxBeforeCredits = 0;
    assert.equal(amount(zero), golden.match.knownZero);
  });
}

test("Georgia bounds Schedule 3 against code 215 and earlier credits", () => {
  assert.equal(amount(filed("US-GA", { careTentativeCredit: 1050 }, { childAges: [5], tax: 265 })), 0);
  gap(filed("US-GA", { careTentativeCredit: 1050 }, { childAges: [5], tax: 266 }));
});

test("Delaware line 31 uses the lower line 23 and line 34 elects after care", () => {
  const ceiling = filed("US-DE", { dependentCareCredit: 7000 }, { tax: 10000 });
  assert.equal(ceiling.federal.pass, "final");
  ceiling.federal.lines.taxBeforeCredits = 10000;
  assert.equal(amount(ceiling), golden.delaware.worksheetCeiling);
  for (const [income, expected] of [
    [20000, golden.delaware.lower],
    [30000, golden.delaware.higher],
  ]) {
    const input = filed(
      "US-DE",
      { dependentCareCredit: 79 },
      {
        status: "married-filing-jointly",
        wages: [30000, 20000],
        stateAdultIds: [income === 30000 ? "adult-0" : "adult-1"],
        stateStatus: "married-filing-separately",
        stateAgi: income,
        taxable: income,
      },
    );
    input.base.returnLines = { separateOnOneReturn: 1, combinedAdjustedGrossIncome: 50000, combinedDeduction: 0 };
    assert.equal(amount(input), expected);
  }
  // $420 tax less two $110 personal credits leaves $200. Care uses all of it.
  const joint = filed("US-DE", { dependentCareCredit: 400 }, { tax: 420, federalEitc: 1000 });
  const result = value(calculateStateCredits(joint));
  assert.equal(result.returnLines["credit:de-dependent-care:applied"], golden.delaware.line31);
  assert.equal(result.returnLines["credit:de-eitc-election:refundable:applied"], golden.delaware.refundableEitc);
  assert.equal(result.netIncomeTax, golden.delaware.net);
  const nearElection = filed("US-DE", { dependentCareCredit: 400 }, { tax: 440, federalEitc: 1000 });
  assert.equal(value(calculateStateCredits(nearElection)).netIncomeTax, golden.delaware.netWith20Remaining);
  // With $31 left and $1,000 federal EITC the $45 refundable election already wins.
  gap(filed("US-DE", { careTentativeCredit: 1000 }, { tax: 251, federalEitc: 1000 }));
  // With $200 left and an EITC of $1,000, a $30 care award displaces $30 of nonrefundable EITC.
  assert.equal(amount(filed("US-DE", { careTentativeCredit: 60 }, { tax: 420, federalEitc: 1000 })), 0);
});

test("Delaware allocates care once and elects the better EITC on tied line 23 incomes", () => {
  const results = [0, 1].map(column => {
    const input = filed(
      "US-DE",
      { dependentCareCredit: 600 },
      {
        status: "married-filing-jointly",
        wages: [25000, 25000],
        stateStatus: "married-filing-separately",
        stateAdultIds: [`adult-${column}`],
        stateAgi: 25000,
        taxable: 25000,
        tax: 500,
        federalEitc: 1000,
      },
    );
    input.base.returnLines = {
      separateOnOneReturn: 1,
      combinedAdjustedGrossIncome: 50000,
      combinedDeduction: 0,
      dependentCount: 1 - column,
    };
    return value(calculateStateCredits(input)).returnLines;
  });
  assert.deepEqual(
    results.map(r => r["credit:de-dependent-care:applied"]),
    golden.delaware.equalIncomeCare,
  );
  assert.deepEqual(
    results.map(r => r["credit:de-eitc-election:nonrefundable:applied"]),
    golden.delaware.equalIncomeEitc,
  );
});

test("South Carolina uses the expense before federal tax, earns 7%, and resolves determinate partial forms", () => {
  const g = golden.southCarolina;
  for (const [lines, expected] of [
    [{ careExpenseBasis: 2000, dependentCareCredit: 0 }, g.published2000],
    [{ careExpenseBasis: 150 }, g.round150],
    [
      { careNetExpenses: 8000, careQualifyingPersons: 1, careEarnedIncomeLimit: 15000, careExcludedBenefits: 0 },
      g.onePersonMax,
    ],
    [
      { careNetExpenses: 8000, careQualifyingPersons: 2, careEarnedIncomeLimit: 15000, careExcludedBenefits: 0 },
      g.twoPeopleMax,
    ],
    [{ careTentativeCredit: 700 }, g.tentative700],
    [{ careNetExpenses: 8000, careEarnedIncomeLimit: 100, careExcludedBenefits: 0 }, g.lowerWage],
    [{ careNetExpenses: 0 }, 0],
    [{ careQualifyingPersons: 0 }, 0],
    [{ careEarnedIncomeLimit: 0 }, 0],
  ] as [Record<string, number>, number][]) {
    const input = filed("US-SC", lines);
    assert.equal(input.federal.pass, "final");
    input.federal.lines.taxBeforeCredits = 0;
    assert.equal(amount(input), expected);
    assert.equal(
      amount({ ...input, federal: { pass: "preliminary", linesBeforeIncomeTaxSalt: input.federal.lines } }),
      expected,
    );
  }
  gap(filed("US-SC", { dependentCareCredit: 0 }));
  gap(filed("US-SC", { careNetExpenses: 8000, careQualifyingPersons: 1, careEarnedIncomeLimit: 15000 }));
  assert.equal(amount(filed("US-SC", { dependentCareCredit: 0 }, { tax: 15 })), 0);
  gap(filed("US-SC", { dependentCareCredit: 0 }, { tax: 16 }));
});

test("South Carolina line 12 uses allocated state taxable wages and compares the combined missing amounts", () => {
  const g = golden.southCarolina;
  const input = filed(
    "US-SC",
    { careExpenseBasis: 0 },
    { status: "married-filing-jointly", wages: [60000, 20000], income: 80000 },
  );
  input.base.returnLines = { careWageAddition: 2500 };
  gap(input, "scFirstSpouseCareWageAddition");
  for (const [first, expected] of [
    [0, g.twoEarnersHigh],
    [2500, g.twoEarnersLow],
  ]) {
    input.filingUnit.scFirstSpouseCareWageAddition = first;
    assert.equal(value(calculateStateCredits(input)).returnLines["credit:sc-two-wage-earner:applied"], expected);
  }
  const tied = filed("US-SC", { careExpenseBasis: 0 }, { status: "married-filing-jointly", wages: [20000, 20000] });
  tied.base.returnLines = { careWageAddition: 2500 };
  tied.filingUnit.scFirstSpouseCareWageAddition = 1250;
  assert.equal(value(calculateStateCredits(tied)).returnLines["credit:sc-two-wage-earner:applied"], g.midpoint);
  delete tied.filingUnit.scFirstSpouseCareWageAddition;
  // Both endpoints give $140. At the middle both earn $21,250, giving $149.
  assert.equal(value(calculateStateCredits(tied)).returnLines["credit:sc-two-wage-earner:applied"], g.twoEarnersLow);
  assert.equal(tied.federal.pass, "final");
  tied.federal.lines.additionalLines = { careEarnedIncomeLimit: 100 };
  gap(tied);
});

test("South Carolina adds excluded benefits to income while SCIAD uses federal AGI", () => {
  const s = household("US-SC", {
    wages: [60000],
    status: "head-of-household",
    dependents: [child(8)],
    tenure: "owner",
    overrides: { annualPropertyBill: 0 },
  });
  s.filingUnit.dependentCare = { persons: [], excludedDependentCareBenefits: 7500 };
  const result = complete(s, { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) });
  const [base] = result.income.stateReturn.bases;
  assert.equal(base.additions, golden.southCarolina.wageAddition);
  assert.equal(base.deduction, golden.southCarolina.sciadAt60000);
  assert.equal(base.taxableIncome, golden.southCarolina.taxableWithAddback);
});
