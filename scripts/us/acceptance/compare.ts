import assert from "node:assert/strict";
import fs from "node:fs";
import { launchCases } from "./cases.ts";
import { handStates, localIncome, separateComponents, statePayroll } from "./scope.ts";

const sources = new URL("../../../docs/verification/2026/sources/", import.meta.url);
const keyFields = ["state", "profile", "tenure"];
export const tolerance = 15;
export const differenceFields = [
  "delta",
  "federal",
  "stateTax",
  "local",
  "payroll",
  "federalRefund",
  "stateRefund",
  "matchedPayment",
] as const;
type Row = Record<string, string>;
function key(row: Row) {
  return keyFields.map(field => row[field]).join("/");
}

// These generated fixtures have identifier and numeric columns only. Reject malformed or duplicate records.
export function readTable(name: string) {
  const [header, ...lines] = fs
    .readFileSync(new URL(`p736-${name}.csv`, sources), "utf8")
    .trimEnd()
    .split("\n");
  const fields = header.split(",");
  assert.equal(new Set(fields).size, fields.length);
  assert.deepEqual(fields.slice(0, 3), keyFields);
  const rows = new Map<string, Row>();
  for (const line of lines) {
    const cells = line.split(",");
    assert.equal(cells.length, fields.length);
    const row = Object.fromEntries(fields.map((field, i) => [field, cells[i]]));
    const id = key(row);
    assert.ok(!rows.has(id), `duplicate ${id}`);
    rows.set(id, row);
  }
  return rows;
}

function value(row: Row, field: string) {
  const cell = row[field];
  assert.ok(cell && Number.isFinite(Number(cell)), `${key(row)} missing ${field}`);
  return Number(cell);
}

export function* comparisons() {
  const oracle = readTable("policyengine");
  const hand = readTable("hand");
  for (const { input, digest, result } of launchCases()) {
    const { state, profile, tenure } = input;
    const id = [state, profile, tenure].join("/");
    const row = oracle.get(id);
    assert.equal(row?.digest, digest, `${id}: recapture changed launch inputs`);
    assert.ok(row);
    oracle.delete(id);
    const pe = (field: string) => value(row, field);
    const lines = result.tax.lines;
    const sum = (group: typeof lines) =>
      group.reduce((n, l) => n + (l.status === "inapplicable" ? 0 : (l.amount ?? NaN)), 0);
    const line = (id: string) => {
      const found = lines.filter(l => l.id === id);
      assert.equal(found.length, 1, id);
      return sum(found);
    };
    const credit = (program: string) =>
      result.incomeTax.status === "complete"
        ? result.incomeTax.value.stateTaxes
            .flatMap(t => [...t.refundableCredits, ...t.nonrefundableCredits])
            .filter(c => c.programId === program)
            .reduce((n, c) => n + c.amount, 0)
        : NaN;
    const payrollLines = lines.filter(l => l.category === "employee-payroll" && l.jurisdiction !== "US");
    const separatePayroll = payrollLines.filter(
      l => !statePayroll.has(state) || Object.hasOwn(separateComponents, l.id),
    );
    const payroll =
      line("federal-social-security") -
      pe("employee_social_security_tax") +
      line("federal-medicare") -
      pe("employee_medicare_tax") +
      line("federal-additional-medicare") -
      pe("additional_medicare_tax") +
      sum(payrollLines.filter(l => !separatePayroll.includes(l))) -
      pe("employee_state_payroll_tax");
    const locals = sum(lines.filter(l => l.category === "local-income" || l.category === "refundable-credit"));
    const local = localIncome.has(state)
      ? locals -
        pe("local_income_tax_before_refundable_credits") -
        pe("local_occupational_tax") +
        pe("household_refundable_local_tax_credits")
      : 0;
    const priced = result.incomeTax.status === "complete";
    const federal = priced ? line("federal-income") - pe("income_tax") : NaN;
    // Both income lines already net refundable credits. Separate claim forms paid in cash may be in the
    // engine's state net, and PE reports them in a benefit aggregate. A positive PE refund reduces expected tax.
    const unmodeledCredit = Object.keys(separateComponents).reduce((n, program) => n + credit(program), 0);
    const propertyRelief = state === "ND" && input.property !== null ? line("property") - input.property : 0;
    const stateTax = priced
      ? line("state-income") +
        unmodeledCredit +
        propertyRelief -
        pe("state_income_tax") +
        pe("state_property_tax_refunds") +
        pe("nj_property_tax_relief") +
        pe("tn_elderly_property_tax_relief") +
        pe("wa_senior_disabled_property_tax_exemption")
      : NaN;
    const delta = federal + stateTax + local + payroll;
    const federalRefund =
      result.incomeTax.status === "complete"
        ? result.incomeTax.value.federal.earnedIncomeCredit +
          result.incomeTax.value.federal.additionalChildTaxCredit +
          result.incomeTax.value.federal.otherRefundableCredits -
          pe("income_tax_refundable_credits")
        : NaN;
    const stateRefund =
      result.incomeTax.status === "complete"
        ? result.incomeTax.value.stateTaxes.flatMap(t => t.refundableCredits).reduce((n, c) => n + c.amount, 0) -
          unmodeledCredit -
          pe("state_refundable_credits") -
          pe("state_property_tax_refunds") -
          pe("nj_property_tax_relief") -
          pe("tn_elderly_property_tax_relief") -
          pe("wa_senior_disabled_property_tax_exemption")
        : NaN;
    const matchedPayment =
      delta +
      pe("income_tax") -
      pe("matched_payment_income_tax") +
      pe("state_income_tax") -
      pe("matched_payment_state_income_tax");
    let handDelta: number | undefined;
    if (handStates.has(state)) {
      const sheet = hand.get(id);
      assert.ok(sheet, `missing hand worksheet for ${id}`);
      hand.delete(id);
      const pairs = [
        [line("sales"), "sales"],
        [line("property"), "property"],
        [line("federal-gasoline"), "federal_gasoline"],
        [line("state-gasoline"), "state_gasoline"],
        [locals, "local_income"],
        [sum(separatePayroll), "other_payroll"],
      ] as const;
      // Validate the gross bill and each consumption line even if a separate income return is missing.
      const differences = pairs.map(([actual, field]) => actual - value(sheet, field));
      for (const [i, diff] of differences.entries()) {
        assert.ok(Math.abs(diff) < 0.01, `${id} hand ${pairs[i][1]} differs by ${diff}`);
      }
      if (sheet.nh_dp8 !== "") {
        handDelta =
          differences.reduce((n, diff) => n + diff, 0) +
          value(sheet, "wy_property_refund") +
          value(sheet, "nh_dp8") -
          unmodeledCredit;
      }
      if (result.tax.status === "complete" && handDelta !== undefined) {
        // Reconcile the published signed total directly to external amounts; a new ledger line needs coverage.
        const expected =
          pe("income_tax") +
          pe("state_income_tax") -
          pe("state_property_tax_refunds") -
          pe("nj_property_tax_relief") -
          pe("tn_elderly_property_tax_relief") -
          pe("wa_senior_disabled_property_tax_exemption") +
          pe("employee_social_security_tax") +
          pe("employee_medicare_tax") +
          pe("additional_medicare_tax") +
          pe("employee_state_payroll_tax") +
          pairs.reduce((n, [, field]) => n + value(sheet, field), 0) -
          value(sheet, "wy_property_refund") -
          value(sheet, "nh_dp8");
        assert.ok(Math.abs(result.tax.netYearlyTax - expected - delta - handDelta) < 0.01, id);
      }
    }
    yield {
      id,
      state,
      profile,
      tenure,
      federal,
      stateTax,
      local,
      payroll,
      delta,
      matchedPayment,
      handDelta,
      complete: result.tax.status === "complete",
      federalRefund,
      stateRefund,
      gaps: result.tax.status === "incomplete" ? result.tax.gaps.map(g => g.path).join("+") : "",
      digest,
    };
  }
  assert.equal(oracle.size, 0, "unexpected oracle rows");
  assert.equal(hand.size, 0, "unexpected hand rows");
}

export function acceptsRun(run: { complete: boolean; delta: number; handDelta?: number }) {
  return (
    run.complete &&
    Math.abs(run.delta) <= tolerance &&
    run.handDelta !== undefined &&
    Math.abs(run.delta + run.handDelta) <= tolerance
  );
}
