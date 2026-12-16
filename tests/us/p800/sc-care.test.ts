import assert from "node:assert/strict";
import test from "node:test";
import type { StateBaseInput } from "../../../src/us/contracts/stages.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { calculateStateCredits } from "../../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { type Fixture, input as stage, complete as value } from "../p6c-sc/helpers.ts";
import { child, complete, household, year } from "../p414-south-central/production.ts";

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
  input.filingUnit.paScheduleDC = { qualifyingExpenses: [100], earnedIncomeLimit: 1000, receivedFederalCredit: true };
  for (const pass of passes(input)) {
    const { base, credits } = runState(pass);
    assert.equal(base.additions, 0);
    assert.equal(credits.netIncomeTax, 2492);
  }
  // Without deemed months ruled out on a pure filed return, a student spouse could reach $6,500 > $5,000.
  delete input.filingUnit.dependentCare;
  delete input.filingUnit.paScheduleDC;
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
