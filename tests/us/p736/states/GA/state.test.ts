import test from "node:test";
import { context } from "../../../../../scripts/us/acceptance/batch.ts";
import { acceptsRun, scoreCase } from "../../../../../scripts/us/acceptance/compare.ts";
import { type StateAssertions, stateAssertions } from "../../../../../scripts/us/acceptance/guard.ts";
import { readEvidence } from "../../../../../scripts/us/acceptance/scope.ts";

const assert: StateAssertions = stateAssertions("GA");

const charges = {
  sales: "sales",
  property: "property",
  federal_gasoline: "federal-gasoline",
  state_gasoline: "state-gasoline",
  "county-income": "county-income",
  "city-income": "city-income",
  "ga-employee-program-default": "ga-employee-program-default",
};
const credits = ["ga-eligible-itemizer", "ga-low-income-credit", "ga-dependent-care", "ga-qualifying-child-under-six"];

test("GA Form 500, Schedule A remittance and signed annual totals match the launch worksheet", () => {
  const {
    result: { tables },
    cases,
  } = assert.preview(context());
  const evidence = readEvidence("GA");
  assert.equal(cases.length, 30);
  assert.equal(tables.hand.size, cases.length);
  for (const sample of cases) {
    const { profile, tenure } = sample.input;
    const id = `GA/${profile}/${tenure}`;
    const sheet = tables.hand.get(id);
    const pinned = tables.oracle.get(id);
    assert.ok(sheet && pinned, id);
    const amount = (field: string) => {
      assert.ok(sheet[field]?.trim(), `${id}/${field}`);
      return Number(sheet[field]);
    };
    const { tax, incomeTax } = sample.result;
    assert.equal(tax.status, "complete", id);
    assert.equal(incomeTax.status, "complete", id);
    const line = (lineId: string) => tax.lines.find(line => line.id === lineId)?.amount ?? NaN;
    const { federal, estimatedStateLocalIncomeTaxPaid, stateTaxes } = incomeTax.value;
    for (const id of credits)
      assert.equal(stateTaxes[0].nonrefundableCredits.find(credit => credit.programId === id)?.amount ?? 0, amount(id));
    assert.equal(
      stateTaxes[0].refundableCredits.reduce((sum, credit) => sum + credit.amount, 0),
      amount("state-refund"),
      id,
    );
    assert.check(id);
    let total = amount("state-income"); // The state credits already reduce the net Form 500 amount.
    for (const [field, lineId] of Object.entries(charges)) {
      const charge = amount(field);
      assert.ok(assert.within(line(lineId), charge, 0.01), `${id}/${field}`);
      total += charge;
    }
    if (profile.endsWith("-high-itemizing")) {
      assert.equal(estimatedStateLocalIncomeTaxPaid.value, amount("ga-schedule-a-payment"), id);
      assert.ok(assert.within(federal.allowedSalt, amount("ga-federal-salt"), 0.01), id);
      assert.equal(amount("ga-federal-salt") - amount("ga-salt-addback"), 10_000, id);
      assert.ok(assert.within(federal.netIncomeTax, amount("federal-itemized-net"), 0.01), id);
      total += amount("federal-itemized-net");
    } else total += Number(pinned.income_tax);
    for (const field of ["employee_social_security_tax", "employee_medicare_tax", "additional_medicare_tax"])
      total += Number(pinned[field]);
    assert.ok(assert.atMost(tax.netYearlyTax, total, 15), `${id}: ${tax.netYearlyTax} compared with ${total}`);
    assert.ok(acceptsRun(scoreCase(sample, tables, evidence)), id);

    if (id === "GA/single-high-itemizing/owner") {
      const wrong = {
        ...tables,
        hand: new Map(tables.hand).set(id, { ...sheet, "review-ga-addback": pinned.state_income_tax }),
      };
      assert.throws(() => scoreCase(sample, wrong, evidence), /empty PE replacement/);
    }
  }
});
