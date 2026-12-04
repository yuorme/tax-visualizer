import assert from "node:assert/strict";
import test from "node:test";
import { complete, household, near } from "../p414-south-central/production.ts";
import golden from "./golden.json" with { type: "json" };

for (const expected of golden.fica) {
  test(`Alabama Schedule A withholding: ${expected.id}`, () => {
    const scenario = household("US-AL", { status: "married-filing-jointly", wages: expected.wages });
    scenario.filingUnit.adults[1].annualHealthPremium = expected.secondWorkerPremium ?? 0;
    const { income, tax } = complete(scenario);
    const [base] = income.stateReturn.bases;
    assert.deepEqual(income.elections, { federal: "standard", state: "itemized" });
    assert.equal(base.returnLines.ficaDeduction, expected.fica);
    near(tax("federal-additional-medicare"), expected.federalAdditional, "federal liability");
    assert.equal(base.taxableIncome, expected.stateTaxable);
    assert.equal(tax("state-income"), expected.stateTax);
  });
}

for (const expected of golden.charity) {
  test(`Alabama charitable floor on $${expected.wages} wages and a $${expected.gifts} gift`, () => {
    const { income, tax } = complete(
      household("US-AL", {
        wages: [expected.wages],
        traditional401k: expected.traditional401k,
        entries: { annualCharitableGifts: expected.gifts },
      }),
    );
    const [base] = income.stateReturn.bases;
    assert.deepEqual(income.elections, { federal: "standard", state: "itemized" });
    assert.equal(base.returnLines.charityDeduction, expected.charity);
    assert.equal(base.deduction, expected.deduction);
    assert.equal(base.taxableIncome, expected.stateTaxable);
    assert.equal(tax("state-income"), expected.stateTax);
  });
}

test("Alabama employer-funded unemployment tax has current state and federal evidence", () => {
  const { bar } = complete(household("US-AL", { wages: [golden.unemployment.wages] }));
  const line = bar.tax.lines.find(line => line.id === "al-employee-payroll-zero");
  assert.ok(line && line.status === "estimated");
  assert.equal(line.amount, golden.unemployment.employeeContribution);
  const sources = line.evidence.flatMap(evidence => evidence.sources);
  assert.ok(sources.includes("p581-al-claimant-handbook"));
  assert.ok(sources.includes("p581-dol-ui-inventory"));
});
