// Shared by the tests of page step 13 (#1210). Everything here is worked out apart from the code under test.
import assert from "node:assert/strict";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import type { Jurisdiction } from "../../../src/us/contracts/values.ts";
import { calculateHousehold, type HouseholdJurisdictionResult } from "../../../src/us/engine/household.ts";
import { type StateResult, stateResult, type UsLine, usLines } from "../../../src/us/results.ts";
import { productionYear } from "./production-year.ts";

export const data = productionYear(2026);
export const cent = (actual: number, expected: number, label: string) =>
  assert.ok(Math.abs(actual - expected) < 0.005, `${label}: ${actual}, expected ${expected}`);
export const sum = (amounts: readonly number[]) => amounts.reduce((a, b) => a + b, 0);
export type FinishedState = Extract<StateResult, { status: "complete" }>;
export const amounts = (r: FinishedState) =>
  Object.fromEntries(usLines.map(line => [line, r.ledger[line].amount])) as Record<UsLine, number>;

/** The household's result in every requested state, each priced from the same home. */
export function price(scenario: UsScenario, columns: readonly Jurisdiction[] = [scenario.home]) {
  const jurisdictions = data.jurisdictions.filter(
    j => j.jurisdiction === scenario.home || columns.includes(j.jurisdiction),
  );
  return calculateHousehold(scenario, { ...data, jurisdictions }).results.filter(r => columns.includes(r.jurisdiction));
}

/** Checks that a state without a total sends only its status, its questions and the visible subtotal. */
function checkOpen(row: StateResult, { tax }: HouseholdJurisdictionResult, label: string) {
  assert.ok(row.status !== "complete", label);
  assert.deepEqual(
    Object.keys(row).toSorted(),
    ["canOrder", "jurisdiction", "netTax", "questions", "status", "subtotal"],
    `${label} has no breakdown`,
  );
  assert.equal(row.netTax, null, `${label} has no total`);
  assert.equal(row.canOrder, false, `${label} has no order`);
  assert.equal(row.questions.length > 0, tax.status === "incomplete", `${label} questions`);
  for (const { path, reason } of row.questions) {
    assert.ok(path && reason, label);
    assert.doesNotMatch(reason, /Unavailable until|requires IA 1040 line 18/, `${label} asks an unanswerable question`);
  }
}

/**
 * Checks one column against the tax lines and the filed returns. The income types come from tax after nonrefundable
 * credits. The code under test adds refundable credits back to the net line instead.
 */
export function check(scenario: UsScenario, result: HouseholdJurisdictionResult, label: string, withheld = false) {
  const row = stateResult(scenario, result, withheld);
  const { tax, incomeTax } = result;
  assert.equal(row.subtotal, tax.knownTaxSubtotal, `${label} subtotal`);
  if (withheld) assert.equal(row.status, "withheld", label);
  else assert.equal(row.status, tax.status === "complete" ? "complete" : "blank", label);
  if (row.status !== "complete") {
    checkOpen(row, result, label);
    return row;
  }

  assert.ok(incomeTax.status === "complete", label);
  assert.equal(row.netTax, tax.netYearlyTax, label);
  assert.equal(row.canOrder, true, `${label} order`);
  const got = amounts(row);
  cent(sum(Object.values(got)), row.netTax, `${label} parts`);
  cent(row.grossTax + got.benefits, row.netTax, `${label} gross tax less benefits`);
  for (const line of usLines) {
    assert.ok(Number.isFinite(got[line]), `${label} ${line} is known`);
    if (line === "benefits") assert.ok(got[line] < 1e-6, `${label} benefits are negative`);
    else assert.ok(got[line] > -1e-6, `${label} ${line} is a charge`);
  }

  const from = (...ids: string[]) => sum(tax.lines.filter(l => ids.includes(l.category)).map(l => l.amount ?? 0));
  // Refundable local and property relief is already netted in its line, and shows in benefits instead.
  const back = (category: string) =>
    tax.lines.flatMap(l =>
      l.category === category && l.amount !== undefined && "credits" in l
        ? (l.credits ?? []).flatMap(c => (c.refundable ? [c.amount] : []))
        : [],
    );
  const { federal, stateTaxes } = incomeTax.value;
  const worksheets = stateTaxes.flatMap(t =>
    Object.values(t.localCredits ?? {}).flatMap(list => list.flatMap(c => (c.refundable ? [c.amount] : []))),
  );
  cent(got.payroll, from("employee-payroll"), `${label} payroll`);
  cent(got.local, sum([from("local-income"), ...back("local-income"), ...worksheets]), `${label} local`);
  cent(got.sales, from("sales"), `${label} sales`);
  cent(got.fuel, from("gasoline"), `${label} fuel`);
  cent(got.property, sum([from("property"), ...back("property")]), `${label} property`);

  const credits = (line: string) => sum(row.credits.filter(c => c.line === line).map(c => c.amount));
  for (const credit of row.credits) assert.ok(credit.amount > 0, `${label} ${credit.id}`);
  assert.equal(new Set(row.credits.map(c => c.id + c.line)).size, row.credits.length, `${label} repeats a credit`);
  cent(got.fed, federal.taxBeforeCredits - federal.nonrefundableCredits, `${label} federal`);
  cent(credits("fed"), federal.nonrefundableCredits, `${label} federal credits`);
  const nonrefundable = sum(stateTaxes.flatMap(t => t.nonrefundableCredits.map(c => c.amount)));
  // An advance above this year's credit is repaid with the return, so it is a charge.
  const repaid = sum(
    stateTaxes.flatMap(t => Object.entries(t.returnLines).flatMap(([k, v]) => (k.endsWith(":repayment") ? [v] : []))),
  );
  const before = sum(stateTaxes.map(t => t.taxBeforeCredits));
  cent(got.state, before - nonrefundable + repaid, `${label} state`);
  cent(credits("state"), nonrefundable, `${label} state credits`);
  cent(credits("benefits"), -got.benefits, `${label} benefits`);
  const refunds = stateTaxes.flatMap(t =>
    t.refundableCredits.flatMap(c => (c.programId === "nd-income-return-housing-credit" ? [] : [c.amount])),
  );
  const paidBack = [...refunds, ...back("local-income"), ...back("property"), ...worksheets];
  const { earnedIncomeCredit, additionalChildTaxCredit, otherRefundableCredits, additionalLines } = federal;
  paidBack.push(earnedIncomeCredit, additionalChildTaxCredit, otherRefundableCredits);
  paidBack.push(additionalLines.claimOfRightCredit ?? 0, -from("refundable-credit"));
  cent(credits("benefits"), sum(paidBack), `${label} counts each refund once`);
  return row;
}

/** One state's checked result, at home unless a comparison is named. */
export const priced = (scenario: UsScenario, state: Jurisdiction = scenario.home) =>
  check(scenario, price(scenario, [state])[0], state);

/** The same for a state that must have a total, with its breakdown. */
export function finished(scenario: UsScenario, state: Jurisdiction = scenario.home) {
  const row = priced(scenario, state);
  assert.ok(row.status === "complete", `${state} has a total`);
  return row;
}
