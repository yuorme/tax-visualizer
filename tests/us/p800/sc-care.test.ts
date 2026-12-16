import assert from "node:assert/strict";
import test from "node:test";
import { filingUnitSchema } from "../../../src/us/contracts/household.ts";
import type { StateBaseInput } from "../../../src/us/contracts/stages.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { calculateStateCredits } from "../../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { type Fixture, input as stage, complete as value } from "../p6c-sc/helpers.ts";
import { child, complete, household, incomplete, year } from "../p414-south-central/production.ts";

const scData = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-SC") };

function filed(lines: Record<string, number>, options: Partial<Fixture> = {}) {
  const input = stage(
    {
      id: "sc-p800",
      jurisdiction: "US-SC",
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

function passes(input: ReturnType<typeof filed>): StateBaseInput[] {
  assert.equal(input.federal.pass, "final");
  filingUnitSchema.parse(input.filingUnit);
  return [
    {
      ...input,
      pass: "preliminary",
      federal: { pass: "preliminary", linesBeforeIncomeTaxSalt: input.federal.lines },
      federalTaxSubtraction: 0,
    },
    { ...input, pass: "final", federal: input.federal, federalTaxSubtraction: 0 },
  ];
}

function runState(pass: StateBaseInput) {
  const [base] = value(calculateStateBase(pass));
  const schedule = value(calculateStateSchedule({ ...pass, base }));
  return { base, schedule, credits: value(calculateStateCredits({ ...pass, base, schedule })) };
}

function expectGap(pass: StateBaseInput, path: string) {
  const [base] = value(calculateStateBase(pass));
  const schedule = value(calculateStateSchedule({ ...pass, base }));
  const result = calculateStateCredits({ ...pass, base, schedule });
  assert.equal(result.status, "incomplete");
  assert.ok(result.gaps.some(g => g.path === path && g.reason.includes("/issues/669")));
}

test("Finding 1 (filed lines & saved inputs): lower-spouse $1,000 cap rules out SC addback on both passes", () => {
  const input = filed(
    { careQualifyingPersons: 2, careExpenseBasis: 100 },
    { status: "married-filing-jointly", income: 101000, wages: [100000, 1000], childAges: [8, 10] },
  );
  input.filingUnit.dependentCare = {
    persons: [
      { personId: "child-0", ageAtCare: 8, netExpenses: 100 },
      { personId: "child-1", ageAtCare: 10, netExpenses: 0 },
    ],
    deemedEarningsMonths: [],
  };
  for (const pass of passes(input)) {
    const { base, credits } = runState(pass);
    assert.equal(base.additions, 0);
    assert.equal(base.returnLines.maxCareWageAddition, undefined);
    assert.equal(credits.returnLines["credit:sc-dependent-care:applied"], 7);
    assert.equal(credits.returnLines["credit:sc-two-wage-earner:applied"], 7);
    assert.equal(credits.netIncomeTax, 2492);
  }
  // Saved legacy claim alongside filed lines also stays determinate at $2,492.
  delete input.filingUnit.dependentCare;
  input.filingUnit.paScheduleDC = {
    qualifyingExpenses: [100, 0],
    earnedIncomeLimit: 1000,
    receivedFederalCredit: true,
  };
  for (const pass of passes(input)) {
    const { base, credits } = runState(pass);
    assert.equal(base.additions, 0);
    assert.equal(credits.netIncomeTax, 2492);
  }
  // Without deemed months ruled out on a pure filed return, a student spouse could reach $6,500 > $5,000.
  delete input.filingUnit.paScheduleDC;
  for (const pass of passes(input)) expectGap(pass, "excludedDependentCareBenefits");
  // A standalone return has no incapacity roster, even if student status is known.
  input.filingUnit.adults[1].careFullTimeStudent = false;
  for (const pass of passes(input)) expectGap(pass, "excludedDependentCareBenefits");
});

test("Finding 1 (household): joint $100,000/$1,000 wages with no deemed months gives $2,492", () => {
  const s = household("US-SC", {
    wages: [100000, 1000],
    status: "married-filing-jointly",
    dependents: [child(8), child(10)],
    tenure: "renter",
  });
  s.filingUnit.dependentCare = {
    persons: [
      { personId: "child-8", ageAtCare: 8, netExpenses: 100 },
      { personId: "child-10", ageAtCare: 10, netExpenses: 0 },
    ],
    deemedEarningsMonths: [],
  };
  const result = complete(s, scData);
  assert.equal(result.income.stateReturn.bases[0].additions, 0);
  assert.equal(result.credit("sc-dependent-care"), 7);
  assert.equal(result.credit("sc-two-wage-earner"), 7);
  assert.equal(result.income.stateTaxes[0].netIncomeTax, 2492);
});

test("Finding 2 (filed lines & saved inputs): compatible addback pairing completes $3,871-$3,886 range", () => {
  const input = filed(
    { careQualifyingPersons: 2, careNetExpenses: 715, careExpenseBasis: 715 },
    { status: "married-filing-jointly", income: 125000, wages: [100000, 25000], childAges: [8, 10] },
  );
  for (const pass of passes(input)) {
    const { base, credits } = runState(pass);
    assert.equal(base.additions, 0);
    assert.equal(base.returnLines.maxCareWageAddition, 285);
    assert.equal(credits.returnLines["credit:sc-dependent-care:applied"], 50);
    assert.equal(credits.returnLines["credit:sc-two-wage-earner:applied"], 175);
    assert.equal(credits.netIncomeTax, 3871);
  }
  // Saved inputs without an explicit exclusion keep the same compatible $3,871-$3,886 range.
  input.filingUnit.dependentCare = {
    persons: [
      { personId: "child-0", ageAtCare: 8, netExpenses: 715 },
      { personId: "child-1", ageAtCare: 10, netExpenses: 0 },
    ],
    deemedEarningsMonths: [],
  };
  for (const pass of passes(input)) {
    const { credits } = runState(pass);
    assert.equal(credits.netIncomeTax, 3871);
  }
  // Intermediate tax-table step: at $97,100 taxable ($124,930 AGI, SCIAD $17,750) with $0-$300 addback,
  // endpoints give $3,872 (a=0) and $3,887 (a=300, span $15), but addition=99 stays in the $97,100-$97,199
  // table row ($4,096) while wage credit rises to $176 ($3,871 net) — a true $16 gap.
  const intermediate = filed(
    { careQualifyingPersons: 2, careNetExpenses: 700, careExpenseBasis: 700 },
    { status: "married-filing-jointly", income: 124930, wages: [99930, 25000], childAges: [8, 10] },
  );
  for (const pass of passes(intermediate)) expectGap(pass, "excludedDependentCareBenefits");
});

test("Finding 2 (household): $0 and $285 addback endpoints bracket $3,871-$3,886", () => {
  const run = (excluded: number, first?: number) => {
    const s = household("US-SC", {
      wages: [100000, 25000],
      status: "married-filing-jointly",
      dependents: [child(8), child(10)],
      tenure: "renter",
    });
    s.filingUnit.dependentCare = {
      persons: [
        { personId: "child-8", ageAtCare: 8, netExpenses: 715 },
        { personId: "child-10", ageAtCare: 10, netExpenses: 0 },
      ],
      excludedDependentCareBenefits: excluded,
      deemedEarningsMonths: [],
    };
    if (first !== undefined) s.filingUnit.scFirstSpouseCareWageAddition = first;
    return complete(s, scData);
  };
  assert.equal(run(5000).income.stateTaxes[0].netIncomeTax, 3871);
  assert.equal(run(5285, 285).income.stateTaxes[0].netIncomeTax, 3886);
  assert.equal(run(5285, 0).income.stateTaxes[0].netIncomeTax, 3884);
});

test("Finding 3 (filed lines, saved inputs & household): half-dollar boundary recovering expenses from line 9a", () => {
  // $1,999 * 35% = $699.65 rounds to $700 on Form 2441 line 9a; SC gives round($1,999 * 7%) = $140.
  const input = filed({ careNetExpenses: 1999, careExcludedBenefits: 0, careTentativeCredit: 700 });
  for (const pass of passes(input)) {
    const { credits } = runState(pass);
    assert.equal(credits.returnLines["credit:sc-dependent-care:applied"], 140);
  }
  // Saved inputs with line 9a (and uncapped line 11) also recover $140 without a reconciliation gap.
  input.filingUnit.dependentCare = {
    persons: [{ personId: "child-0", ageAtCare: 8, netExpenses: 1999 }],
    excludedDependentCareBenefits: 0,
  };
  for (const pass of passes(input)) {
    const { credits } = runState(pass);
    assert.equal(credits.returnLines["credit:sc-dependent-care:applied"], 140);
  }
  delete input.filingUnit.dependentCare;
  input.filingUnit.paScheduleDC = {
    qualifyingExpenses: [1999],
    excludedDependentCareBenefits: 0,
    receivedFederalCredit: true,
  };
  assert.equal(input.federal.pass, "final");
  input.federal.lines.additionalLines = { careNetExpenses: 1999, careExcludedBenefits: 0, dependentCareCredit: 700 };
  for (const pass of passes(input)) {
    const { credits } = runState(pass);
    assert.equal(credits.returnLines["credit:sc-dependent-care:applied"], 140);
  }
  // Full household pipeline: $1,999 net expenses -> $700 federal line 9a -> $140 SC credit.
  const s = household("US-SC", {
    wages: [50000],
    status: "head-of-household",
    dependents: [child(8)],
    tenure: "renter",
  });
  s.filingUnit.dependentCare = {
    persons: [{ personId: "child-8", ageAtCare: 8, netExpenses: 1999 }],
    excludedDependentCareBenefits: 0,
  };
  const result = complete(s, scData);
  assert.equal(result.credit("sc-dependent-care"), 140);
});

function joint(net: number, second = 1000, basis: Record<string, number> = { careExpenseBasis: 100 }) {
  const input = filed(
    { careQualifyingPersons: 2, careNetExpenses: net, ...basis },
    { status: "married-filing-jointly", income: 101000, wages: [101000 - second, second], childAges: [8, 10] },
  );
  input.filingUnit.dependentCare = {
    persons: [
      { personId: "child-0", ageAtCare: 8, netExpenses: net },
      { personId: "child-1", ageAtCare: 10, netExpenses: 0 },
    ],
  };
  return input;
}

function studentMonths(count: number) {
  return Array.from({ length: count }, (_, i) => ({ workerId: "adult-1", month: i + 1, reason: "student" as const }));
}

test("Omitted student status and months leave a $47 spread on both passes", () => {
  const input = joint(100);
  for (const pass of passes(input)) expectGap(pass, "excludedDependentCareBenefits");
  input.filingUnit.adults[1].careFullTimeStudent = false;
  for (const pass of passes(input)) assert.equal(runState(pass).credits.netIncomeTax, 2492);
  input.filingUnit.adults[1].careFullTimeStudent = true;
  for (const pass of passes(input)) expectGap(pass, "excludedDependentCareBenefits");
});

test("Incapacity permits deemed months even for a nonstudent", () => {
  const input = joint(100);
  input.filingUnit.adults[1].careFullTimeStudent = false;
  assert.ok(input.filingUnit.dependentCare);
  input.filingUnit.dependentCare.persons[1] = {
    personId: "adult-1",
    ageAtCare: 40,
    netExpenses: 0,
    incapableOfSelfCare: true,
    residenceTestMet: true,
  };
  for (const pass of passes(input)) expectGap(pass, "excludedDependentCareBenefits");
});

test("Declared months cap the supplement even for a student", () => {
  const input = joint(100);
  input.filingUnit.adults[1].careFullTimeStudent = true;
  assert.ok(input.filingUnit.dependentCare);
  input.filingUnit.dependentCare.deemedEarningsMonths = studentMonths(8);
  for (const pass of passes(input)) assert.equal(runState(pass).credits.netIncomeTax, 2492);
});

test("Twelve student months force $5,900 excluded on both passes", () => {
  const input = joint(200, 50);
  input.filingUnit.adults[1].careFullTimeStudent = true;
  assert.ok(input.filingUnit.dependentCare);
  input.filingUnit.dependentCare.deemedEarningsMonths = studentMonths(12);
  for (const pass of passes(input)) {
    const { base, credits } = runState(pass);
    assert.equal(base.additions, 900);
    assert.equal(base.returnLines.maxCareWageAddition, undefined);
    assert.equal(credits.netIncomeTax, 2546);
  }
});

test("No deemed months fixes missing line 6 at $700 on both passes", () => {
  const input = joint(700, 1000, {});
  assert.ok(input.filingUnit.dependentCare);
  input.filingUnit.dependentCare.deemedEarningsMonths = [];
  for (const pass of passes(input)) {
    const { credits } = runState(pass);
    assert.equal(credits.returnLines["credit:sc-dependent-care:applied"], 49);
    assert.equal(credits.netIncomeTax, 2450);
  }
});

test("Household completions verify both student allocations and the no-month result", () => {
  function tax(second: number, months: number, net: number, excluded: number, first: number) {
    const s = household("US-SC", {
      wages: [101000 - second, second],
      status: "married-filing-jointly",
      dependents: [child(8), child(10)],
      tenure: "renter",
    });
    s.filingUnit.adults[1].careFullTimeStudent = months > 0;
    s.filingUnit.dependentCare = {
      persons: [
        { personId: "child-8", ageAtCare: 8, netExpenses: net },
        { personId: "child-10", ageAtCare: 10, netExpenses: 0 },
      ],
      deemedEarningsMonths: studentMonths(months).map(m => ({ ...m, actualEarnedIncome: m.month === 12 ? second : 0 })),
      excludedDependentCareBenefits: excluded,
    };
    s.filingUnit.scFirstSpouseCareWageAddition = first;
    return complete(s, scData).income.stateTaxes[0].netIncomeTax;
  }
  assert.equal(tax(1000, 11, 100, 5900, 900), 2539);
  assert.equal(tax(50, 12, 200, 5900, 0), 2539);
  assert.equal(tax(50, 12, 200, 5900, 900), 2546);
  assert.equal(tax(1000, 0, 700, 1000, 0), 2450);
  assert.equal(tax(5800, 0, 700, 5800, 800), 2493);
});

test("Saved net expenses can establish the reduced ceiling when only line 6 and count are filed", () => {
  const input = joint(200, 50);
  assert.equal(input.federal.pass, "final");
  input.federal.lines.additionalLines = { careQualifyingPersons: 2, careExpenseBasis: 100 };
  assert.ok(input.filingUnit.dependentCare);
  input.filingUnit.dependentCare.deemedEarningsMonths = studentMonths(12);
  for (const pass of passes(input)) assert.equal(runState(pass).credits.netIncomeTax, 2546);
});

test("Filed earnings alone and compatible legacy earnings give the same $700 basis", () => {
  const input = joint(700, 1000, {});
  delete input.filingUnit.dependentCare;
  input.filingUnit.paScheduleDC = {
    qualifyingExpenses: [700, 0],
    earnedIncomeLimit: 1000,
    receivedFederalCredit: true,
  };
  for (const pass of passes(input)) assert.equal(runState(pass).credits.netIncomeTax, 2450);
  delete input.filingUnit.paScheduleDC;
  assert.equal(input.federal.pass, "final");
  input.federal.lines.additionalLines = { ...input.federal.lines.additionalLines, careEarnedIncomeLimit: 1000 };
  for (const pass of passes(input)) assert.equal(runState(pass).credits.netIncomeTax, 2450);
});

test("With excluded benefits filed, unknown student months can still change line 6", () => {
  const input = joint(2000, 1000, { careExcludedBenefits: 0 });
  for (const pass of passes(input)) expectGap(pass, "dependentCare");
});

test("Conflicting saved expenses invalidate the whole claim on both filed passes", () => {
  const input = joint(100, 1000, { careNetExpenses: 2000, careExcludedBenefits: 0 });
  assert.ok(input.filingUnit.dependentCare);
  input.filingUnit.dependentCare.deemedEarningsMonths = [];
  for (const pass of passes(input)) expectGap(pass, "dependentCare");
  assert.equal(input.federal.pass, "final");
  const lines = input.federal.lines.additionalLines;
  for (const line of ["careTentativeCredit", "dependentCareCredit"]) {
    input.federal.lines.additionalLines = { ...lines, [line]: 700 };
    for (const pass of passes(input)) assert.equal(runState(pass).credits.netIncomeTax, 2359);
  }
});

test("Filed tentative credit fixes $2,359 despite stale no-month evidence", () => {
  const input = joint(100, 1000, { careNetExpenses: 2000, careExcludedBenefits: 0, careTentativeCredit: 700 });
  assert.ok(input.filingUnit.dependentCare);
  input.filingUnit.dependentCare.deemedEarningsMonths = [];
  for (const pass of passes(input)) assert.equal(runState(pass).credits.netIncomeTax, 2359);
  delete input.filingUnit.dependentCare;
  for (const pass of passes(input)) assert.equal(runState(pass).credits.netIncomeTax, 2359);
});

test("Stale months and exclusion cannot cap the wage addition either", () => {
  const input = joint(200, 1000, { careNetExpenses: 100, careExpenseBasis: 100 });
  assert.ok(input.filingUnit.dependentCare);
  input.filingUnit.dependentCare.deemedEarningsMonths = [];
  input.filingUnit.dependentCare.excludedDependentCareBenefits = 0;
  for (const pass of passes(input)) expectGap(pass, "excludedDependentCareBenefits");
});

test("A potentially competing student leaves line 6 open on both passes", () => {
  const input = joint(2000, 1000, { careExcludedBenefits: 0 });
  input.filingUnit.adults[1].careFullTimeStudent = true;
  for (const pass of passes(input)) expectGap(pass, "dependentCare");
  input.filingUnit.adults[0].careFullTimeStudent = false;
  for (const pass of passes(input)) assert.equal(runState(pass).credits.netIncomeTax, 2359);
  delete input.filingUnit.dependentCare;
  delete input.filingUnit.adults[0].careFullTimeStudent;
  for (const pass of passes(input)) expectGap(pass, "dependentCare");
});

test("Household student months can go to either spouse, spanning $2,359 to $2,429", () => {
  const s = household("US-SC", {
    wages: [100000, 1000],
    status: "married-filing-jointly",
    dependents: [child(8), child(10)],
    tenure: "renter",
  });
  s.filingUnit.adults[1].careFullTimeStudent = true;
  s.filingUnit.dependentCare = {
    persons: [
      { personId: "child-8", ageAtCare: 8, netExpenses: 2000 },
      { personId: "child-10", ageAtCare: 10, netExpenses: 0 },
    ],
    excludedDependentCareBenefits: 0,
  };
  assert.ok(incomplete(s, scData).some(g => g.path === "dependentCare"));
  s.filingUnit.adults[0].careFullTimeStudent = true;
  for (const [workerId, tax] of [
    ["adult-0", 2429],
    ["adult-1", 2359],
  ] as const) {
    s.filingUnit.dependentCare.deemedEarningsMonths = studentMonths(5).map(m => ({
      ...m,
      workerId,
      actualEarnedIncome: 0,
    }));
    assert.equal(complete(s, scData).income.stateTaxes[0].netIncomeTax, tax);
  }
});

for (const source of ["saved", "filed", "legacy"] as const) {
  test(`An $800 first W-2 addition and ${source} earnings fix line 6 at $200`, () => {
    const input = joint(700, 5800, source === "filed" ? { careEarnedIncomeLimit: 5800 } : {});
    input.filingUnit.scFirstSpouseCareWageAddition = 800;
    assert.ok(input.filingUnit.dependentCare);
    if (source === "saved") input.filingUnit.dependentCare.deemedEarningsMonths = [];
    else delete input.filingUnit.dependentCare;
    if (source === "legacy")
      input.filingUnit.paScheduleDC = {
        qualifyingExpenses: [700, 0],
        earnedIncomeLimit: 5800,
        receivedFederalCredit: true,
      };
    for (const pass of passes(input)) {
      const { base, credits } = runState(pass);
      assert.equal(base.additions, 800);
      assert.equal(credits.returnLines["credit:sc-dependent-care:applied"], 14);
      assert.equal(credits.netIncomeTax, 2493);
    }
  });
}

test("One-person monthly floor keeps the maximum below the SC exclusion limit", () => {
  const input = joint(0, 2000, { careQualifyingPersons: 1, careExpenseBasis: 0 });
  delete input.filingUnit.dependentCare;
  for (const pass of passes(input)) assert.equal(runState(pass).base.returnLines.maxCareWageAddition, undefined);
});

test("Twelve possible deemed months absorb one month of annual pay", () => {
  const input = joint(0, 1000, { careExpenseBasis: 0 });
  for (const pass of passes(input)) {
    const [base] = value(calculateStateBase(pass));
    assert.equal(base.returnLines.maxCareWageAddition, 1500);
  }
});
