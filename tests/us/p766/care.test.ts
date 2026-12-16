import assert from "node:assert/strict";
import test from "node:test";
import { calculateStateCredits } from "../../../src/us/engine/state/credits/index.ts";
import { type Fixture, input as stage } from "../p6c-sc/helpers.ts";
import { child, complete, household, year } from "../p414-south-central/production.ts";
import golden from "./golden.json" with { type: "json" };

type State = keyof typeof golden.ordinary;
const ids = { "US-HI": "hi-dependent-care-credit", "US-RI": "ri-child-dependent-care" };
const hi = golden.hi;
const ri = golden.ri;

function filed(state: State, lines: Record<string, number>, options: Partial<Fixture> = {}) {
  const input = stage(
    {
      id: "care",
      jurisdiction: state,
      income: 50000,
      tax: 2000,
      status: "head-of-household",
      programs: [state === "US-HI" ? "hi-schedule-x-care-v1" : "ri-schedule-i-care-v1"],
      childAges: [5],
      expected: {},
      net: 0,
      ...options,
    },
    year,
  );
  assert.equal(input.federal.pass, "final");
  input.federalCareSource = "filed";
  input.federal.lines.taxBeforeCredits = 1500;
  input.federal.lines.additionalLines = lines;
  return input;
}

/** Run the same filed evidence through the Schedule A payment estimate and the final state return. */
function expectCredit(input: ReturnType<typeof filed>, expected: number | "gap") {
  assert.equal(input.federal.pass, "final");
  const first = { pass: "preliminary" as const, linesBeforeIncomeTaxSalt: input.federal.lines };
  for (const federal of [first, input.federal]) {
    const result = calculateStateCredits({ ...input, federal });
    if (expected === "gap") {
      assert.equal(result.status, "incomplete");
      assert.ok(result.gaps.some(g => g.path === "dependentCare" && g.reason.includes("/issues/669")));
    } else {
      assert.equal(result.status, "complete", JSON.stringify(result));
      const id = ids[input.data.jurisdiction as State];
      assert.equal(result.value.returnLines[`credit:${id}:applied`], expected);
    }
  }
}

for (const state of ["US-HI", "US-RI"] as const) {
  test(`${state} prices the shared claim at the age of service, including a newborn and incapable recipient`, () => {
    const s = household(state, {
      wages: [50000],
      status: "head-of-household",
      dependents: [child(5)],
      tenure: "owner",
      overrides: { annualPropertyBill: 0 },
    });
    if (state === "US-HI") {
      Object.assign(s.filingUnit.adults[0], { hiDisability: false, hiPresenceMonths: 12 });
      s.filingUnit.dependents[0].hiPresenceMonths = 12;
    }
    const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === state) };
    const person = { personId: "child-5", ageAtCare: 5, netExpenses: 3000, incapableOfSelfCare: false };
    s.filingUnit.dependentCare = { persons: [person] };
    const award = () => complete(s, data).credit(ids[state]);
    assert.equal(award(), golden.ordinary[state]);
    const dependent = s.filingUnit.dependents[0];
    dependent.age = 13;
    person.ageAtCare = 12;
    assert.equal(award(), golden.ordinary[state]);
    person.ageAtCare = 13;
    assert.equal(award(), hi.ageThirteen);
    person.incapableOfSelfCare = true;
    assert.equal(award(), golden.ordinary[state]);
    person.ageAtCare = dependent.age = 0;
    dependent.monthsInHome = 1;
    if (state === "US-HI") Object.assign(dependent, { hiPresenceMonths: 1, hiGestationPresence: true });
    person.incapableOfSelfCare = false;
    assert.equal(award(), golden.ordinary[state]);
    person.netExpenses = 0;
    assert.equal(award(), hi.zero);
  });
}

test("RI Schedule I uses the filed allowable amount, whole dollars and both liability limits", () => {
  const saved = filed("US-RI", { dependentCareCredit: 78, careTentativeCredit: 1050 });
  saved.filingUnit.paScheduleDC = { qualifyingExpenses: [4000], receivedFederalCredit: false };
  expectCredit(saved, ri.filedHalf);
  expectCredit(filed("US-RI", { dependentCareCredit: 78 }, { tax: 17 }), ri.stateLimit);
  expectCredit(filed("US-RI", { dependentCareCredit: 0, careTentativeCredit: 1050 }), ri.zero);
  expectCredit(filed("US-RI", { careExpenseBasis: 2000 }), ri.recovered);
  const limited = filed("US-RI", { careTentativeCredit: 1050 });
  assert.equal(limited.federal.pass, "final");
  limited.federal.lines.taxBeforeCredits = 200;
  expectCredit(limited, ri.federalLimit);
});

test("RI only withholds a partial worksheet if its applied range exceeds $15", () => {
  expectCredit(filed("US-RI", { careNetExpenses: ri.lastImmaterialNet }), ri.lowUncertain);
  expectCredit(filed("US-RI", { careNetExpenses: ri.firstMaterialNet }), "gap");
  expectCredit(filed("US-RI", { careNetExpenses: ri.firstMaterialNet }, { tax: 15 }), ri.lowUncertain);
});

function expenses(net: number, count = 1, excluded = 0) {
  return { careNetExpenses: net, careQualifyingPersons: count, careExcludedBenefits: excluded };
}

test("Schedule X uses state AGI at both ends of each rate band and refunds beyond liability", () => {
  for (const [stateAgi, award] of hi.bands) expectCredit(filed("US-HI", expenses(1000), { stateAgi, tax: 0 }), award);
  expectCredit(filed("US-HI", expenses(50), { stateAgi: 41000 }), hi.half);
});

test("Hawaii applies its own one- and two-person ceilings, net of section 129 benefits", () => {
  for (const [net, count, excluded, award] of [
    [9990, 1, 0, hi.justBelowOne],
    [10001, 1, 0, hi.oneCap],
    [19990, 2, 0, hi.justBelowTwo],
    [20001, 2, 0, hi.twoCap],
    [11000, 1, 7500, hi.excluded],
  ])
    expectCredit(filed("US-HI", expenses(net, count, excluded)), award);
});

test("Hawaii recovers a filed benefits limit or net payment before consulting an older claim", () => {
  const input = filed("US-HI", { careNetExpenses: 12000, careExpenseBasis: 2500, careQualifyingPersons: 1 });
  input.filingUnit.paScheduleDC = {
    qualifyingExpenses: [3000],
    receivedFederalCredit: false,
    excludedDependentCareBenefits: 2500,
  };
  expectCredit(input, hi.inferredExcluded);
  assert.equal(input.federal.pass, "final");
  input.federal.lines.additionalLines = { careExcludedBenefits: 0, careQualifyingPersons: 1, careExpenseBasis: 2000 };
  expectCredit(input, hi.recoveredNet);
  input.federal.lines.additionalLines = { careExcludedBenefits: 0, careQualifyingPersons: 1, careExpenseBasis: 0 };
  expectCredit(input, hi.zero);
  input.federal.lines.additionalLines = { ...input.federal.lines.additionalLines, careExpenseBasis: 3000 };
  expectCredit(input, "gap");
});

test("Hawaii compares the combined award range at the last $15 and first $16 spread", () => {
  const partial = (net: number) => filed("US-HI", { careNetExpenses: net, careQualifyingPersons: 1 });
  expectCredit(partial(hi.immaterialNet), hi.unknownExclusionLow);
  expectCredit(partial(hi.materialNet), "gap");
  expectCredit(filed("US-HI", { ...expenses(5000), careQualifyingPersons: 0 }), hi.zero);
});

test("Schedule X limits joint spending to the lower earner and uses the state deemed monthly amounts", () => {
  const options = { status: "married-filing-jointly" as const, wages: [49000, 1000] };
  const input = filed("US-HI", {}, options);
  input.filingUnit.dependentCare = { persons: [{ personId: "child-0", ageAtCare: 5, netExpenses: 15000 }] };
  expectCredit(input, hi.lowerEarner);
  for (const [count, award] of [
    [1, hi.oneStudent],
    [2, hi.twoStudent],
  ]) {
    const student = filed("US-HI", {}, { ...options, wages: [50000, 0] });
    student.filingUnit.adults[1].careFullTimeStudent = true;
    student.filingUnit.dependentCare = {
      persons: Array.from({ length: count }, (_, i) => ({ personId: `person-${i}`, ageAtCare: 4, netExpenses: 8000 })),
      deemedEarningsMonths: Array.from({ length: 5 }, (_, i) => ({
        workerId: "adult-1",
        month: i + 1,
        actualEarnedIncome: 0,
      })),
    };
    expectCredit(student, award);
    delete student.filingUnit.dependentCare.deemedEarningsMonths;
    expectCredit(student, "gap");
  }
  input.filingUnit.adults[0].claimableAsDependent = true;
  expectCredit(input, hi.ineligibleFiler);
});

test("Hawaii caps unknown excluded benefits by earnings and reads filed facts ahead of saved receipts", () => {
  const input = filed("US-HI", { careQualifyingPersons: 1, careNetExpenses: 3000 }, { wages: [3000] });
  input.filingUnit.paScheduleDC = {
    qualifyingExpenses: [0],
    receivedFederalCredit: false,
    excludedDependentCareBenefits: 7500,
  };
  expectCredit(input, hi.earningsBoundExclusion);
  const saved = filed("US-HI", { dependentCareCredit: 0 });
  saved.filingUnit.paScheduleDC = { qualifyingExpenses: [3000], receivedFederalCredit: false };
  expectCredit(saved, hi.savedNonreceipt);
  const student = filed(
    "US-HI",
    { ...expenses(8000), careEarnedIncomeLimit: 1250, careExpenseBasis: 1250 },
    {
      status: "married-filing-jointly",
      wages: [50000, 0],
    },
  );
  student.filingUnit.dependentCare = { persons: [], deemedEarningsMonths: [] };
  expectCredit(student, hi.filedStudent);
});

test("Schedule X bounds a partially filed monthly supplement at the $15 state-credit boundary", () => {
  const options = { status: "married-filing-jointly" as const, wages: [24000, 5000], stateAgi: 24000 };
  const credit = (earnings: number) =>
    filed(
      "US-HI",
      {
        ...expenses(7000),
        careEarnedIncomeLimit: earnings,
      },
      options,
    );
  // $110 federal supplement: concentrate it for $60 in Hawaii or spread it across three months for zero.
  expectCredit(credit(5110), hi.monthlyMinimum);
  expectCredit(credit(5112), "gap");
});

test("Hawaii discards saved payments when the filed exclusion changes", () => {
  const lines = { careQualifyingPersons: 1, careEarnedIncomeLimit: 50000, careExcludedBenefits: 700 };
  const input = filed("US-HI", lines);
  input.filingUnit.paScheduleDC = {
    qualifyingExpenses: [0],
    excludedDependentCareBenefits: 0,
    receivedFederalCredit: false,
  };
  expectCredit(input, "gap");
  input.filingUnit.paScheduleDC.excludedDependentCareBenefits = 700;
  expectCredit(input, hi.zero);
  Object.assign(lines, { careNetExpenses: 12000 });
  expectCredit(input, hi.confirmedPayment);
});

test("Hawaii uses filed earnings when saved months contradict them", () => {
  const input = filed(
    "US-HI",
    { ...expenses(8000), careEarnedIncomeLimit: 1250 },
    {
      status: "married-filing-jointly",
      wages: [50000, 0],
    },
  );
  input.filingUnit.dependentCare = {
    persons: [{ personId: "child-0", ageAtCare: 5, netExpenses: 8000 }],
    deemedEarningsMonths: [],
  };
  expectCredit(input, hi.filedMonthsOverSaved);
});

test("RI discards a saved exclusion when the filed net payments change", () => {
  const lines = { careQualifyingPersons: 1, careNetExpenses: 3000, careEarnedIncomeLimit: 50000 };
  const input = filed("US-RI", lines);
  input.filingUnit.paScheduleDC = {
    qualifyingExpenses: [1000],
    excludedDependentCareBenefits: 7500,
    receivedFederalCredit: false,
  };
  expectCredit(input, "gap");
  input.filingUnit.paScheduleDC.qualifyingExpenses = [3000];
  expectCredit(input, ri.zero);
  Object.assign(lines, { careExcludedBenefits: 0 });
  expectCredit(input, ri.confirmedZeroExclusion);
});

test("Hawaii's filed exclusion proves enough earned income to cover the net payment", () => {
  const input = filed(
    "US-HI",
    { ...expenses(900, 1, 1250), careExpenseBasis: 900 },
    {
      status: "married-filing-jointly",
      wages: [50000, 0],
    },
  );
  expectCredit(input, hi.exclusionProvesEarnings);
});

test("RI's filed earnings cap the unknown exclusion below the binding expense limit", () => {
  const input = filed(
    "US-RI",
    { careQualifyingPersons: 2, careNetExpenses: 1000, careEarnedIncomeLimit: 1000 },
    {
      status: "married-filing-jointly",
      wages: [69000, 1000],
      income: 70000,
      childAges: [4, 5],
    },
  );
  expectCredit(input, ri.earningsBoundExclusion);
});

test("Hawaii gives each spouse six separate deemed months when both need the full supplement", () => {
  const input = filed(
    "US-HI",
    { ...expenses(2000), careEarnedIncomeLimit: 2000 },
    {
      status: "married-filing-jointly",
      wages: [500, 500],
      income: 1000,
    },
  );
  expectCredit(input, hi.separateSpouseMonths);
});
