import assert from "node:assert/strict";
import test from "node:test";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { input as stageInput } from "../p6c-sc/helpers.ts";
import { child, complete, household, year } from "../p414-south-central/production.ts";
import golden from "./golden.json" with { type: "json" };

interface Filed {
  id: string;
  /** The second child is five and attended a five-star facility unless a case says otherwise. */
  ages?: number[];
  januaryFirstBirthday?: boolean;
  stars?: number | null;
  firstStars?: number;
  months?: number;
  fees: number[];
  adultFee?: number;
  claimExcluded?: number;
  income?: number;
  wages?: number;
  stateTax?: number;
  lines: Record<string, number | undefined>;
}

const calculate = createStateCreditCalculator({ federalData: year.federal });
const lineNames: Record<string, string> = {
  count: "careQualifyingPersons",
  total: "careNetExpenses",
  basis: "careExpenseBasis",
  earned: "careEarnedIncomeLimit",
  excluded: "careExcludedBenefits",
  tentative: "careTentativeCredit",
  award: "dependentCareCredit",
};

function filed(row: Filed) {
  const ages = row.ages ?? [8, 5];
  const income = row.income ?? 25000;
  const input = stageInput(
    {
      id: row.id,
      jurisdiction: "US-LA",
      status: "head-of-household",
      childAges: ages,
      childMonths: [12, row.months ?? 12],
      income,
      wages: [row.wages ?? income],
      tax: row.stateTax ?? 999,
      expected: {},
      net: 0,
    },
    year,
  );
  assert.equal(input.federal.pass, "final");
  const [first, second] = input.filingUnit.dependents;
  if (row.januaryFirstBirthday !== undefined) second.januaryFirstBirthday = row.januaryFirstBirthday;
  if (row.firstStars !== undefined) first.laCertifiedCareStars = row.firstStars;
  if (row.stars !== null) second.laCertifiedCareStars = row.stars ?? 5;
  const persons = row.fees.map((netExpenses, i) => ({ personId: `child-${i}`, ageAtCare: ages[i], netExpenses }));
  const adult = { personId: "parent", ageAtCare: 70, incapableOfSelfCare: true, residenceTestMet: true };
  input.filingUnit.dependentCare = {
    persons: row.adultFee === undefined ? persons : [...persons, { ...adult, netExpenses: row.adultFee }],
    ...(row.claimExcluded !== undefined && { excludedDependentCareBenefits: row.claimExcluded }),
  };
  input.federal.lines.taxBeforeCredits = 1500;
  input.federal.lines.additionalLines = Object.fromEntries(
    Object.entries(row.lines).flatMap(([key, value]) => (value === undefined ? [] : [[lineNames[key], value]])),
  );
  return input;
}

for (const row of golden.open)
  test(`Louisiana readiness stays open: ${row.id}`, () => {
    const result = calculate(filed(row));
    assert.equal(result.status, "incomplete", JSON.stringify(result));
    assert.ok(result.status === "incomplete" && result.gaps.some(g => g.path === "dependentCare"));
  });

test("Louisiana asks whether the plan paid for the young child's care", () => {
  const result = calculate(filed(golden.open[0]));
  assert.ok(result.status === "incomplete");
  assert.match(JSON.stringify(result.gaps), /Did the plan pay for care of a child under six with no recorded fees\?/);
});

for (const row of golden.complete)
  test(`Louisiana readiness completes: ${row.id}`, () => {
    const result = calculate(filed(row));
    assert.equal(result.status, "complete", JSON.stringify(result));
    if (result.status !== "complete") return;
    const lines = result.value.returnLines;
    const kind = (row.income ?? 25000) > 25000 ? "nonrefundable" : "refundable";
    assert.equal(lines[`credit:la-dependent-care:${kind}:applied`], row.care);
    assert.equal(lines[`credit:la-workforce-child-care:${kind}:applied`] ?? 0, row.readiness);
  });

test("Louisiana household care keeps its own exclusion answer", () => {
  const s = household("US-LA", {
    status: "head-of-household",
    wages: [25000],
    dependents: [child(8, { id: "child-0" }), child(5, { id: "child-1", laCertifiedCareStars: 5 })],
  });
  const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) };
  const persons = [8, 5].map((ageAtCare, i) => ({ personId: `child-${i}`, ageAtCare, netExpenses: i ? 0 : 1000 }));
  for (const [excluded, readiness] of [
    [undefined, 0],
    [1000, 450],
  ]) {
    s.filingUnit.dependentCare = {
      persons,
      ...(excluded !== undefined && { excludedDependentCareBenefits: excluded }),
    };
    const result = complete(s, data);
    assert.equal(result.credit("la-dependent-care:refundable"), 225);
    assert.equal(result.credit("la-workforce-child-care:refundable"), readiness);
  }
});
