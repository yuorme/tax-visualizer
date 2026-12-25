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
export const amounts = (r: StateResult) =>
  Object.fromEntries(usLines.map(line => [line, r.ledger[line].amount])) as Record<UsLine, number | null>;

/** The household's result in every requested state, each priced from the same home. */
export function price(scenario: UsScenario, columns: readonly Jurisdiction[] = [scenario.home]) {
  const jurisdictions = data.jurisdictions.filter(
    j => j.jurisdiction === scenario.home || columns.includes(j.jurisdiction),
  );
  return calculateHousehold(scenario, { ...data, jurisdictions }).results.filter(r => columns.includes(r.jurisdiction));
}

/** What the visible subtotal counts on a guess while the return waits for an answer, by the type of tax it moves. */
function guesses(scenario: UsScenario, { jurisdiction, tax, incomeTax }: HouseholdJurisdictionResult) {
  const none = { local: 0, property: 0 };
  if (incomeTax.status !== "incomplete") return none;
  const amount = (lines: typeof tax.lines, id: string) => lines.find(l => l.id === id)?.amount ?? 0;
  if (jurisdiction === "US-WV" && scenario.filingUnit.adults.some(a => a.wvDisabled === undefined)) {
    const entered = scenario.home === jurisdiction && scenario.homeOverrides?.annualPropertyBill !== undefined;
    return { ...none, property: entered ? 0 : amount(tax.lines, "property") };
  }
  if (jurisdiction !== "US-PA") return none;
  // With no pension of an unknown kind, the city taxes only what is known.
  const known = structuredClone(scenario);
  for (const adult of known.filingUnit.adults)
    if (adult.paLocalTaxablePension === undefined) {
      adult.paPension = "ordinary";
      delete adult.paTaxablePension;
    }
  return {
    ...none,
    local: amount(tax.lines, "city-income") - amount(price(known, [jurisdiction])[0].tax.lines, "city-income"),
  };
}

/**
 * Checks one column against the tax lines and the filed returns. The income types come from tax after nonrefundable
 * credits. The code under test adds refundable credits back to the net line instead.
 */
export function check(scenario: UsScenario, result: HouseholdJurisdictionResult, label: string, withheld = false) {
  const row = stateResult(scenario, result, withheld);
  const { tax, incomeTax } = result;
  const got = amounts(row);
  const guess = guesses(scenario, result);
  const settled = tax.knownTaxSubtotal - guess.local - guess.property;
  cent(sum(Object.values(got).map(a => a ?? 0)), settled, `${label} parts`);
  cent(row.subtotal, tax.knownTaxSubtotal, `${label} subtotal`);
  cent(row.grossTax + (got.benefits ?? 0), settled, `${label} gross tax less benefits`);
  for (const line of usLines)
    if (line === "benefits") assert.ok((got[line] ?? 0) < 1e-6, `${label} benefits are negative`);
    else assert.ok((got[line] ?? 0) > -1e-6, `${label} ${line} is a charge`);

  const from = (...ids: string[]) => sum(tax.lines.filter(l => ids.includes(l.category)).map(l => l.amount ?? 0));
  const bill = from("property");
  // Refundable local and property relief is already netted in its line, and shows in benefits instead.
  const back = (category: string) =>
    tax.lines.flatMap(l =>
      l.category === category && l.amount !== undefined && "credits" in l
        ? (l.credits ?? []).flatMap(c => (c.refundable ? [c.amount] : []))
        : [],
    );
  const worksheets =
    incomeTax.status === "complete"
      ? incomeTax.value.stateTaxes.flatMap(t =>
          Object.values(t.localCredits ?? {}).flatMap(list => list.flatMap(c => (c.refundable ? [c.amount] : []))),
        )
      : [];
  cent(got.payroll ?? 0, from("employee-payroll"), `${label} payroll`);
  cent(
    got.local ?? 0,
    sum([from("local-income"), ...back("local-income"), ...worksheets, -guess.local]),
    `${label} local`,
  );
  cent(got.sales ?? 0, from("sales"), `${label} sales`);
  cent(got.fuel ?? 0, from("gasoline"), `${label} fuel`);
  cent(got.property ?? 0, sum([bill, ...back("property"), -guess.property]), `${label} property`);

  const credits = (line: string) => sum(row.credits.filter(c => c.line === line).map(c => c.amount));
  for (const credit of row.credits) assert.ok(credit.amount > 0, `${label} ${credit.id}`);
  assert.equal(new Set(row.credits.map(c => c.id + c.line)).size, row.credits.length, `${label} repeats a credit`);
  if (incomeTax.status === "complete") {
    const { federal, stateTaxes } = incomeTax.value;
    cent(got.fed ?? NaN, federal.taxBeforeCredits - federal.nonrefundableCredits, `${label} federal`);
    cent(credits("fed"), federal.nonrefundableCredits, `${label} federal credits`);
    const nonrefundable = sum(stateTaxes.flatMap(t => t.nonrefundableCredits.map(c => c.amount)));
    // An advance above this year's credit is repaid with the return, so it is a charge.
    const repaid = sum(
      stateTaxes.flatMap(t => Object.entries(t.returnLines).flatMap(([k, v]) => (k.endsWith(":repayment") ? [v] : []))),
    );
    const before = sum(stateTaxes.map(t => t.taxBeforeCredits));
    cent(got.state ?? NaN, before - nonrefundable + repaid, `${label} state`);
    cent(credits("state"), nonrefundable, `${label} state credits`);
    cent(credits("benefits"), -(got.benefits ?? NaN), `${label} benefits`);
    const refunds = stateTaxes.flatMap(t =>
      t.refundableCredits.flatMap(c => (c.programId === "nd-income-return-housing-credit" ? [] : [c.amount])),
    );
    const paidBack = [...refunds, ...back("local-income"), ...back("property"), ...worksheets];
    const { earnedIncomeCredit, additionalChildTaxCredit, otherRefundableCredits, additionalLines } = federal;
    paidBack.push(earnedIncomeCredit, additionalChildTaxCredit, otherRefundableCredits);
    paidBack.push(additionalLines.claimOfRightCredit ?? 0, -from("refundable-credit"));
    cent(credits("benefits"), sum(paidBack), `${label} counts each refund once`);
  } else {
    for (const line of ["fed", "state", "benefits"] as const)
      assert.equal(row.ledger[line].coverage, "missing", `${label} ${line}`);
    assert.equal(got.fed, null, `${label} federal tax is unknown, not zero`);
  }
  for (const line of usLines) {
    const { amount, coverage, incomplete } = row.ledger[line];
    // An unknown part is blank, or the known part of a larger amount. It is never $0.
    assert.equal(incomplete === true, coverage === "missing" && amount !== null, `${label} ${line} marks a known part`);
    if (coverage === "missing") assert.notEqual(amount, 0, `${label} ${line} is unknown, not zero`);
  }
  for (const line of tax.lines) {
    if (line.status !== "missing" || line.id === "income-election") continue;
    const type = { "local-income": "local", property: "property", sales: "sales", gasoline: "fuel" }[
      line.category as "sales"
    ] as UsLine;
    if (type) assert.equal(row.ledger[type].coverage, "missing", `${label} ${line.id}`);
  }

  if (withheld) assert.equal(row.status, "withheld", label);
  else assert.equal(row.status, tax.status === "complete" ? "complete" : "blank", label);
  assert.equal(row.canOrder, row.status === "complete", `${label} order`);
  if (row.status === "complete") assert.equal(row.netTax, tax.netYearlyTax, label);
  else {
    assert.equal(row.netTax, null, `${label} has no total`);
    assert.equal(row.questions.length > 0, tax.status === "incomplete", `${label} questions`);
    for (const { path, reason } of row.questions) {
      assert.ok(path && reason, label);
      assert.doesNotMatch(
        reason,
        /Unavailable until|requires IA 1040 line 18/,
        `${label} asks an unanswerable question`,
      );
    }
  }
  return row;
}

/** One state's checked result, at home unless a comparison is named. */
export const priced = (scenario: UsScenario, state: Jurisdiction = scenario.home) =>
  check(scenario, price(scenario, [state])[0], state);
