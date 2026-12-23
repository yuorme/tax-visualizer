import assert from "node:assert/strict";
import test from "node:test";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { input as stageInput, complete as value } from "../p6c-sc/helpers.ts";
import { child, complete, household, year } from "../p414-south-central/production.ts";
import golden from "./golden.json" with { type: "json" };

interface Row {
  ages?: number[];
  named: (string | number)[][];
  count?: number;
  lines: Record<string, number | undefined>;
}

const calculate = createStateCreditCalculator({ federalData: year.federal });
const parent = { personId: "parent", ageAtCare: 70, incapableOfSelfCare: true, residenceTestMet: true };

/** A $25,000 head-of-household return whose Form 2441 lists two people unless the row says otherwise. */
function filed({ ages = [8], named, count = 2, lines }: Row, preliminary = false) {
  const input = stageInput(
    {
      id: "filed care",
      jurisdiction: "US-LA",
      status: "head-of-household",
      childAges: ages,
      income: 25000,
      tax: 999,
      expected: {},
      net: 0,
    },
    year,
  );
  assert.equal(input.federal.pass, "final");
  const additionalLines = { careQualifyingPersons: count, ...lines } as Record<string, number>;
  const federal = { ...input.federal.lines, taxBeforeCredits: 86, additionalLines };
  input.federal = preliminary
    ? { pass: "preliminary", linesBeforeIncomeTaxSalt: federal }
    : { pass: "final", lines: federal };
  input.filingUnit.dependentCare = {
    persons: named.map(([id, netExpenses]) => ({
      ...(id === "parent" ? parent : { personId: String(id), ageAtCare: ages[Number(String(id).slice(-1))] }),
      netExpenses: Number(netExpenses),
    })),
  };
  return input;
}
const ordinary = "credit:la-dependent-care:refundable:applied";
const workforce = "credit:la-workforce-child-care:refundable:applied";

for (const preliminary of [true, false]) {
  const pass = preliminary ? "preliminary" : "final";
  for (const row of golden.settled)
    test(`Louisiana ${pass} child share is known: ${row.id}`, () => {
      assert.equal(value(calculate(filed(row, preliminary))).returnLines[ordinary], row.ordinary);
    });
  for (const row of golden.unresolved)
    test(`Louisiana ${pass} child share stays a gap: ${row.id}`, () => {
      const result = calculate(filed(row, preliminary));
      assert.equal(result.status, "incomplete");
      assert.ok(result.gaps.some(g => g.path === "dependentCare" && g.reason.includes(row.reason)));
      assert.ok(result.gaps.some(g => g.reason.includes("/issues/669")));
    });
}

for (const row of golden.certificates)
  test(`Louisiana counts facility ratings in the range: ${row.id}`, () => {
    const input = filed(row);
    for (const [i, stars] of row.stars.entries())
      input.filingUnit.dependents[i].laCertifiedCareStars = stars as 0 | 3 | 5;
    if (row.excluded && input.filingUnit.dependentCare)
      input.filingUnit.dependentCare.excludedDependentCareBenefits = row.excluded;
    const result = calculate(input);
    if (row.ordinary === null) {
      assert.equal(result.status, "incomplete");
      return;
    }
    const lines = value(result).returnLines;
    assert.equal(lines[ordinary], row.ordinary);
    assert.equal(lines[workforce], row.workforce);
  });

test("Louisiana unnamed zero-expense recipient leaves the named child's five-star award intact", () => {
  const input = filed({ ...golden.settled[0], ages: [5] });
  input.filingUnit.dependents[0].laCertifiedCareStars = 5;
  const lines = value(calculate(input)).returnLines;
  assert.equal(lines[ordinary], golden.workforce.ordinary);
  assert.equal(lines[workforce], golden.workforce.fiveStar);
});

test("Louisiana adds a possible second child's certificate before accepting a small difference", () => {
  const row = golden.settled.find(r => r.id === "second child could add $5");
  assert.ok(row);
  const input = filed({ ...row, ages: [8, 5] });
  input.filingUnit.dependents[1].laCertifiedCareStars = 5;
  assert.equal(calculate(input).status, "incomplete");
});

test("Louisiana keeps a gap when a certified second child could have care above the expense cap", () => {
  const input = filed({
    ages: [8, 9, 4],
    named: [
      ["child-0", 6000],
      ["child-1", 0],
    ],
    count: 3,
    lines: { careNetExpenses: 7000, careExpenseBasis: 6000, careExcludedBenefits: 0 },
  });
  // Both rosters support $6,000 x 45% x 50% = $1,350. Three stars would add another $1,350.
  input.filingUnit.dependents[2].laCertifiedCareStars = 3;
  assert.equal(calculate(input).status, "incomplete");
  input.filingUnit.dependents[2].laCertifiedCareStars = 0;
  assert.equal(value(calculate(input)).returnLines[ordinary], 1350);
});

test("Louisiana does not offer the open slot to a child who fails the federal residence test", () => {
  const input = filed({
    ages: [8, 9],
    named: [["child-0", 1000]],
    lines: { careNetExpenses: 3000, careExpenseBasis: 3000, careExcludedBenefits: 0 },
  });
  input.filingUnit.dependents[1].monthsInHome = 6;
  const result = calculate(input);
  // $1,000 x 45% x 50%.
  assert.equal(value(result).returnLines[ordinary], 225);
});

test("Louisiana household and its own filed Form 2441 agree with and without the zero-expense person", () => {
  const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-LA") };
  for (const row of golden.household) {
    const s = household("US-LA", {
      status: "head-of-household",
      wages: [25000],
      dependents: [child(8, { id: "child-0" })],
    });
    const persons = [
      { personId: "child-0", ageAtCare: 8, netExpenses: row.child },
      { ...parent, netExpenses: row.adult },
    ];
    s.filingUnit.dependentCare = { persons };
    const result = complete(s, data);
    assert.equal(result.credit("la-dependent-care:refundable"), row.ordinary);
    assert.equal(result.bar.tax.netYearlyTax, row.annual);
    const input = filed({ named: [], lines: result.income.federal.additionalLines });
    for (const roster of [persons, persons.slice(0, 1), persons.filter(p => p.netExpenses)]) {
      input.filingUnit.dependentCare = { persons: roster };
      const settled = value(calculate(input)).returnLines[ordinary];
      assert.equal(settled, row.ordinary, JSON.stringify(roster));
    }
  }
});
