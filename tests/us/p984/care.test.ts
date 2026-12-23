import assert from "node:assert/strict";
import test from "node:test";

import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateStateBase, stateBaseCandidates } from "../../../src/us/engine/state/base/index.ts";
import { federalLines } from "../../../src/us/engine/state/base/shared.ts";
import { inputFor } from "../p6a-sa/helpers.ts";
import { child, complete, household, incomplete, year } from "../p414-south-central/production.ts";
import golden from "./golden.json" with { type: "json" };

// Hand calculations are in docs/verification/2026/us/p984.md.
const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-MD") };

interface Family {
  wages: number[];
  care: number;
  senior?: boolean;
  student?: boolean;
  mortgage?: number;
}

function family(row: Family) {
  const s = household("US-MD", {
    wages: row.wages,
    status: "married-filing-jointly",
    tenure: "owner",
    dependents: [child(5)],
    entries: row.mortgage ? { annualMortgageInterest: row.mortgage } : {},
    overrides: { annualPropertyBill: 0, marylandLocality: "montgomery" },
  });
  if (row.senior) {
    s.filingUnit.adults[0].age = 70;
    s.filingUnit.adults[0].socialSecurityBenefits = { gross: 24000, taxable: 7572.5, nontaxable: 16427.5 };
  }
  if (row.student) s.filingUnit.adults[1].careFullTimeStudent = true;
  s.filingUnit.dependentCare = { persons: [{ personId: "child-5", ageAtCare: 5, netExpenses: row.care }] };
  return s;
}

function check(s: UsScenario, row: { line14?: number; annual?: number; gap?: string }) {
  if (row.gap) {
    assert.deepEqual(
      incomplete(s, data).map(g => g.path),
      [row.gap],
    );
    return;
  }
  const result = complete(s, data);
  const net = result.bar.tax.netYearlyTax ?? Number.NaN;
  // Several totals end in half a cent: round away from zero.
  assert.equal((Math.sign(net) * Math.round(Math.abs(net) * 100)) / 100, row.annual);
  assert.equal(result.income.stateReturn.bases[0].returnLines.twoIncomeSubtraction, row.line14);
}

for (const row of golden.household) test(`MD household: ${row.id}`, () => check(family(row), row));

function pensioner(row: { second: number; kind: string }) {
  const s = family({ wages: [90000, row.second], care: 3000 });
  Object.assign(s.filingUnit.adults[0], { age: 60, annualQualifyingPension: 100, mdPension: row.kind });
  return s;
}

for (const row of golden.pension) test(`MD household: ${row.id}`, () => check(pensioner(row), row));

/** A filed federal return with the same facts: no payroll, credits and county tax come from the state stages. */
function filed(s: UsScenario, preliminary: boolean, agi: number, lines: Record<string, number>) {
  const input = inputFor({
    jurisdiction: "US-MD",
    preliminary,
    wages: s.filingUnit.adults.map(a => a.grossAnnualWages),
  });
  input.data = data.jurisdictions[0];
  input.filingUnit = s.filingUnit;
  input.jurisdictionInputs.marylandLocality = "montgomery";
  Object.assign(federalLines(input), {
    adjustedGrossIncome: agi,
    earnedIncomeCredit: 0,
    taxBeforeCredits: lines.dependentCareCredit,
    netIncomeTax: 0,
    additionalLines: lines,
  });
  return input;
}

function stage(input: ReturnType<typeof filed>) {
  const results = [
    calculateStateBase(input, { federalData: year.federal }),
    stateBaseCandidates(input, { federalData: year.federal }),
  ];
  return results.map(result => {
    if (result.status === "incomplete") return result.gaps.map(g => g.path);
    const value = [...result.value][0];
    return ("bases" in value ? value.bases[0] : value).returnLines.twoIncomeSubtraction;
  });
}

for (const preliminary of [true, false]) {
  const pass = preliminary ? "preliminary" : "final";
  test(`MD filed ${pass} lines complete when the payer range is immaterial`, () => {
    const lines = (care: number) => ({ careExpenseBasis: care, dependentCareCredit: 1050 });
    assert.deepEqual(
      stage(filed(family({ wages: [90000, 4050], care: 3000 }), preliminary, 94050, lines(3000))),
      [1050, 1050],
    );
    const wide = filed(family({ wages: [90000, 3950], care: 3000 }), preliminary, 93950, lines(3000));
    assert.deepEqual(stage(wide), [["mdDependentCarePayer"], ["mdDependentCarePayer"]]);
  });

  test(`MD filed ${pass} lines price the pension class and the payer together`, () => {
    const lines = { careExpenseBasis: 3000, dependentCareCredit: 1050 };
    for (const row of golden.pension) {
      const s = pensioner(row);
      const agi = 90100 + row.second;
      assert.deepEqual(
        stage(filed(s, preliminary, agi, lines)),
        row.gap ? [[row.gap], [row.gap]] : [row.line14, row.line14],
        row.id,
      );
    }
  });
}
