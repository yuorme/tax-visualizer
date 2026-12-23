import assert from "node:assert/strict";
import test from "node:test";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { input as stageInput } from "../p6c-sc/helpers.ts";
import { child, complete, household, year } from "../p414-south-central/production.ts";
import golden from "./golden.json" with { type: "json" };

interface Claim {
  ages?: number[];
  ageAtCare?: number;
  stars?: number;
  fees: number[];
  adultFee?: number;
  nonresident?: number;
  /** The second dependent's R-10614 rating; `stars` is the first child's. */
  secondStars?: number;
  /** The second dependent was born on January 1. */
  newYear?: boolean;
  /** Joint filers where the second spouse has no pay unless `spousePay` says otherwise. */
  joint?: boolean;
  spousePay?: number;
  /** The second spouse is a full-time student; `studentMonths` also records five months. */
  student?: boolean;
  studentMonths?: boolean;
  /** The second spouse is incapable of self-care and listed on the claim with $0. */
  incapableSpouse?: boolean;
  /** The second spouse's taxable disability pay. */
  disability?: number;
}
interface Filed extends Claim {
  id: string;
  count: number;
  total?: number;
  basis?: number;
  earned?: number;
  tentative?: number;
  award?: number;
  excluded?: number;
}

const calculate = createStateCreditCalculator({ federalData: year.federal });

function persons(claim: Claim) {
  const children = claim.fees.map((netExpenses, i) => ({
    personId: `child-${i}`,
    ageAtCare: claim.ageAtCare ?? claim.ages?.[i] ?? 8,
    netExpenses,
    ...(claim.nonresident === i && { residenceTestMet: false }),
  }));
  const care = { incapableOfSelfCare: true, residenceTestMet: true };
  const spouse = claim.incapableSpouse ? [{ personId: "adult-1", ageAtCare: 40, ...care, netExpenses: 0 }] : [];
  if (claim.adultFee === undefined) return [...children, ...spouse];
  return [...children, ...spouse, { personId: "parent", ageAtCare: 70, ...care, netExpenses: claim.adultFee }];
}

/** A filed return at $25,000, the top of the refundable band. */
function filed(claim: Filed) {
  const ages = claim.ages ?? [8];
  const input = stageInput(
    {
      id: claim.id,
      jurisdiction: "US-LA",
      status: claim.joint ? "married-filing-jointly" : "head-of-household",
      childAges: ages,
      income: 25000,
      ...(claim.spousePay !== undefined && { wages: [25000, claim.spousePay] }),
      tax: 999,
      expected: {},
      net: 0,
    },
    year,
  );
  assert.equal(input.federal.pass, "final");
  if (claim.stars) input.filingUnit.dependents[0].laCertifiedCareStars = claim.stars;
  if (claim.secondStars !== undefined) input.filingUnit.dependents[1].laCertifiedCareStars = claim.secondStars;
  if (claim.newYear) input.filingUnit.dependents[1].januaryFirstBirthday = true;
  input.filingUnit.dependentCare = { persons: persons(claim) };
  if (claim.disability !== undefined) input.filingUnit.adults[1].disabilityLine1h = claim.disability;
  if (claim.student || claim.studentMonths) input.filingUnit.adults[1].careFullTimeStudent = true;
  if (claim.studentMonths) {
    input.filingUnit.dependentCare.deemedEarningsMonths = [1, 2, 3, 4, 5].map(month => ({
      workerId: "adult-1",
      month,
      actualEarnedIncome: 0,
      reason: "student" as const,
    }));
  }
  input.federal.lines.taxBeforeCredits = 1500;
  const lines = {
    careQualifyingPersons: claim.count,
    careNetExpenses: claim.total,
    careExpenseBasis: claim.basis,
    careEarnedIncomeLimit: claim.earned,
    careTentativeCredit: claim.tentative,
    careExcludedBenefits: claim.excluded,
    dependentCareCredit: claim.award,
  };
  input.federal.lines.additionalLines = Object.fromEntries(
    Object.entries(lines).filter((line): line is [string, number] => line[1] !== undefined),
  );
  return input;
}

for (const claim of golden.filed)
  test(`Louisiana filed care: ${claim.id}`, () => {
    const result = calculate(filed(claim));
    assert.equal(result.status, "complete", JSON.stringify(result));
    if (result.status !== "complete") return;
    const lines = result.value.returnLines;
    assert.equal(lines["credit:la-dependent-care:refundable:applied"], claim.expected);
    assert.equal(lines["credit:la-workforce-child-care:refundable:applied"], claim.readiness ?? 0);
  });

for (const claim of golden.unresolved)
  test(`Louisiana filed care stays open: ${claim.id}`, () => {
    const result = calculate(filed(claim));
    assert.equal(result.status, "incomplete");
    assert.ok(result.status === "incomplete" && result.gaps.some(g => g.path === "dependentCare"));
  });

test("Louisiana household care gives the child's share with a second recipient", () => {
  const s = household("US-LA", {
    status: "head-of-household",
    wages: [25000],
    dependents: [child(8, { id: "child-0" })],
  });
  const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) };
  for (const row of golden.household) {
    s.filingUnit.dependentCare = { persons: persons(row) };
    const result = complete(s, data);
    assert.equal(result.income.federal.additionalLines.careQualifyingPersons, 2);
    assert.equal(result.credit("la-dependent-care:refundable"), row.expected);
  }
});
