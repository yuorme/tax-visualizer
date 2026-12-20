import { readFileSync } from "node:fs";
import test from "node:test";
import { acceptsRun, captures, parseTable, scoreCase, selected } from "../../../../../scripts/us/acceptance/compare.ts";
import {
  guardedCases,
  guardInput,
  requiredColumn,
  type StateAssertions,
  stateAssertions,
} from "../../../../../scripts/us/acceptance/guard.ts";
import { readEvidence } from "../../../../../scripts/us/acceptance/scope.ts";

const assert: StateAssertions = stateAssertions("RI");

test("RI launch worksheets reconcile combined TDI/TCI, resident credits and property relief", () => {
  const states = new Set(["RI"]);
  const tables = selected(captures(), states);
  tables.hand = parseTable(readFileSync(new URL("hand.csv", import.meta.url), "utf8"));
  const evidence = readEvidence("RI");
  const cases = guardedCases(states);
  const column = requiredColumn("RI", "ri-municipal-credit");
  assert.equal(cases.length, 30);

  for (const sample of cases) {
    const { input, result } = sample;
    const id = `RI/${input.profile}/${input.tenure}`;
    const sheet = tables.hand.get(id);
    const pe = tables.oracle.get(id);
    assert.ok(sheet && pe, id);
    guardInput(sample, pe);
    assert.equal(input.county, null, id);
    const cell = (field: string) => {
      assert.match(sheet[field] ?? "", /^-?\d+\.\d{4}$/, `${id} ${field}`);
      return Number(sheet[field]);
    };
    const { tax, incomeTax } = result;
    assert.equal(tax.status, "complete", id);
    assert.equal(incomeTax.status, "complete", id);
    const state = incomeTax.value.stateTaxes[0];
    const lines = [
      ["sales", "sales"],
      ["property", "property"],
      ["federal_gasoline", "federal-gasoline"],
      ["state_gasoline", "state-gasoline"],
      ["county-income", "county-income"],
      ["city-income", "city-income"],
      ["ri-tdi-tci", "ri-tdi-tci"],
      ["ri-ui-worker-zero", "ri-ui-worker-zero"],
      ["state-income", "state-income"],
    ];
    let expected = 0;
    for (const [field, lineId] of lines) {
      const charge: (typeof tax.lines)[number] | undefined = tax.lines.find(entry => entry.id === lineId);
      assert.ok(charge, `${id} ${lineId}`);
      // The draft printed table and whole-dollar RI return may differ from the continuous estimate.
      const limit = field === "state-income" ? 2 : 0.01;
      assert.ok(assert.within(charge.amount ?? 0, cell(field), limit), `${id} ${field}`);
      expected += cell(field);
    }
    const workerPrograms = tax.lines.filter(l => l.category === "employee-payroll" && l.jurisdiction === "US-RI");
    assert.deepEqual(workerPrograms.map(l => l.id).sort(), ["ri-tdi-tci", "ri-ui-worker-zero"], id);
    const awards = [...state.refundableCredits, ...state.nonrefundableCredits];
    for (const field of ["ri-child-dependent-care", "ri-earned-income"]) {
      assert.ok(assert.within(awards.find(a => a.programId === field)?.amount ?? 0, cell(field), 1), `${id} ${field}`);
    }
    for (const field of ["ri-elderly-disabled-property", "ri-residential-lead-credit"]) {
      assert.equal(awards.find(a => a.programId === field)?.amount ?? 0, cell(field), `${id} ${field}`);
    }
    assert.ok(
      assert.within(
        state.refundableCredits.reduce((sum, credit) => sum + credit.amount, 0),
        cell("state-refund"),
        1,
      ),
    );
    // The elderly municipal award belongs on the parcel only.
    if (input.seniorResidence && input.tenure === "owner") {
      column.check(id, cell("ri-municipal-credit"), 229.2);
      assert.ok(assert.within(4000 - cell("ri-municipal-credit"), cell("property"), 0.01), id);
    } else {
      column.check(id, cell("ri-municipal-credit"), 0);
    }
    for (const field of [
      "income_tax",
      "employee_social_security_tax",
      "employee_medicare_tax",
      "additional_medicare_tax",
    ])
      expected += Number(pe[field]);
    assert.ok(assert.atMost(tax.netYearlyTax, expected, 15), id);

    if (id === "RI/single-senior-working-pension/owner") {
      assert.equal(cell("ri-elderly-disabled-property"), 0);
      assert.ok(acceptsRun(scoreCase(sample, tables, evidence)));
      // A gross bill would omit the municipal credit.
      const grossBill = new Map(tables.hand).set(id, { ...sheet, property: "4000.0000" });
      assert.ok(!acceptsRun(scoreCase(sample, { ...tables, hand: grossBill }, evidence)));
    }
  }
  column.verify();
});
