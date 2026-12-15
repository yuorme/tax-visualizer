// #751 round-3 regressions: Mississippi Head of Family paths that the removed marital gap used to hide.
// Hand calculations are in docs/verification/2026/us/p731-ms-hoh.md ("Round-3 coverage").
import assert from "node:assert/strict";
import test from "node:test";
import type { StateBaseInput } from "../../../src/us/contracts/stages.ts";
import { calculateStateBase, stateBaseCandidates } from "../../../src/us/engine/state/base/index.ts";
import { complete as completeBase, inputFor } from "../p6a-sc/helpers.ts";
import { child, complete, household, incomplete, year } from "../p414-south-central/production.ts";

const options = { federalData: year.federal };
const found = year.jurisdictions.find(j => j.jurisdiction === "US-MS");
assert.ok(found);
const ms = found;
const msOnly = { ...year, jurisdictions: [ms] };

function msInput(params: Omit<Parameters<typeof inputFor>[0], "jurisdiction">): StateBaseInput {
  return { ...inputFor({ jurisdiction: "US-MS", ...params }), data: ms };
}

function gapPaths(input: StateBaseInput): string[][] {
  const paths: string[][] = [];
  for (const result of [calculateStateBase(input, options), stateBaseCandidates(input, options)]) {
    assert.equal(result.status, "incomplete");
    paths.push(result.status === "incomplete" ? result.gaps.map(g => g.path) : []);
  }
  return paths;
}

function itemizedNewborn(mortgage: number) {
  return household("US-MS", {
    status: "head-of-household",
    wages: [45000],
    dependents: [child(0, { monthsInHome: 5 })],
    tenure: "owner",
    overrides: { annualPropertyBill: 0 },
    entries: { annualMortgageInterest: mortgage, annualTaxableSpending: 0, annualMiles: 0 },
  });
}

test("#755 the newborn threshold applies to household income taxes, including the federal Schedule A offset", () => {
  // $27,100 mortgage: Single owes $16 of Mississippi tax and HoH $0, but Single's $16 Schedule A deduction drops
  // federal taxable income from $17,900 to $17,884, one HoH tax-table row lower ($1,797 to $1,791). Net: $10.
  const within = complete(itemizedNewborn(27100), msOnly);
  const [base] = within.income.stateReturn.bases;
  assert.equal(base.filingStatus, "single");
  assert.equal(base.deduction, 27100);
  assert.equal(base.exemptions, 7500);
  assert.equal(base.taxableIncome, 10400);
  assert.equal(within.tax("state-income"), 16);
  assert.equal(within.income.federal.taxableIncome, 17884);
  assert.equal(within.income.federal.taxBeforeCredits, 1791);

  // $26,985 mortgage: Mississippi $21 vs. $0; federal taxable $17,994 ($1,803) vs. $18,015 ($1,809). Exactly $15.
  const boundary = complete(itemizedNewborn(26985), msOnly);
  assert.equal(boundary.income.stateReturn.bases[0].filingStatus, "single");
  assert.equal(boundary.income.stateReturn.bases[0].taxableIncome, 10515);
  assert.equal(boundary.tax("state-income"), 21);
  assert.equal(boundary.income.federal.taxableIncome, 17994);
  assert.equal(boundary.income.federal.taxBeforeCredits, 1803);
  // $26,978 mortgage: federal taxable $18,001 vs. $18,022 share a table row, so the full $21 remains.
  assert.deepEqual(
    incomplete(itemizedNewborn(26978), msOnly).map(g => g.path),
    ["filingUnit.mississippiHeadOfFamilyResidence"],
  );

  // $27,105 mortgage: federal taxable is $17,879 vs. $17,895, the same table row, so the full $16 remains.
  assert.deepEqual(
    incomplete(itemizedNewborn(27105), msOnly).map(g => g.path),
    ["filingUnit.mississippiHeadOfFamilyResidence"],
  );

  // A standalone state return keeps its supplied federal lines, so the $16 state difference still gaps there.
  const direct = msInput({
    wages: [45000],
    status: "head-of-household",
    mortgage: 27100,
    stateElection: "itemized",
    federalElection: "itemized-income-tax",
    dependentFacts: [child(0, { monthsInHome: 5 })],
  });
  for (const paths of gapPaths(direct)) assert.deepEqual(paths, ["filingUnit.mississippiHeadOfFamilyResidence"]);
});

test("#696 Mississippi age 65 and blind exemptions (Form 80-100 line 8) on the standalone return", () => {
  for (const [label, adult] of [
    ["age 65", { age: 65 }],
    ["age 66", { age: 66 }],
    ["blind age 40", { legallyBlind: true }],
  ] as const) {
    for (const status of ["head-of-household", "single"] as const) {
      const input = msInput({ wages: [50000], status, dependentFacts: [child(9)] });
      const senior = {
        ...input,
        filingUnit: { ...input.filingUnit, adults: [{ ...input.filingUnit.adults[0], ...adult }] },
      };
      if (status === "single") {
        for (const paths of gapPaths(senior)) assert.deepEqual(paths, ["filingUnit.headOfFamilyMaintenance"], label);
      } else {
        const direct = completeBase(calculateStateBase(senior, options));
        assert.equal(direct[0].taxableIncome, 35600, label);
        assert.deepEqual(
          [...completeBase(stateBaseCandidates(senior, options))].map(r => r.bases),
          [direct],
          label,
        );
      }
    }
  }
  // Age 64 is ordinary: Head of Family, $50,000 - $3,400 - $9,500 = $37,100 taxable.
  const input = msInput({ wages: [50000], status: "head-of-household", dependentFacts: [child(9)] });
  const younger = {
    ...input,
    filingUnit: { ...input.filingUnit, adults: [{ ...input.filingUnit.adults[0], age: 64 }] },
  };
  const [base] = completeBase(calculateStateBase(younger, options));
  assert.equal(base.filingStatus, "head-of-household");
  assert.equal(base.taxableIncome, 37100);
});

test("#764 filed Form 2441 lines leave both Mississippi base paths available without a household claim", () => {
  const input = msInput({ wages: [45000], status: "head-of-household", dependentFacts: [child(5)] });
  // Control: no care lines gives Head of Family, $45,000 - $3,400 - $9,500 = $32,100 taxable.
  const [control] = completeBase(calculateStateBase(input, options));
  assert.equal(control.filingStatus, "head-of-household");
  assert.equal(control.taxableIncome, 32100);
  const federal = input.federal;
  if (federal.pass !== "final") throw new Error("expected a final federal return");
  const lines = federal.lines;
  for (const line of ["dependentCareCredit", "careTentativeCredit", "careNetExpenses", "careExpenseBasis"]) {
    const filed: StateBaseInput = {
      ...input,
      pass: "final",
      federal: { pass: "final", lines: { ...lines, additionalLines: { ...lines.additionalLines, [line]: 1050 } } },
    };
    const [base] = completeBase(calculateStateBase(filed, options));
    assert.deepEqual(base, control, line);
    const candidates = completeBase(stateBaseCandidates(filed, options));
    assert.deepEqual(
      [...candidates].map(c => c.bases),
      [[control]],
      line,
    );
  }
});
