import assert from "node:assert/strict";
import test from "node:test";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { household, near } from "../p414-midwest/production.ts";
import { actual, data, filed, local } from "../p841/support.ts";
import golden from "./golden.json" with { type: "json" };

// R.C. 5747.055(D)–(E), calculated in docs/verification/2026/us/p1141-oh.md.
const split = (amount: number) => ({
  withoutMedicareOrEmployerPlan: amount,
  longTermCare: 0,
  includedInOtherMedical: amount,
  federalEligibleLine1: amount,
});

function renter({ wages, medical, carry }: (typeof golden.cases)[number]) {
  const s = household("US-OH", {
    wages: [wages],
    adultAge: golden.age,
    overrides: local,
    entries: { annualUnreimbursedMedical: medical },
  });
  Object.assign(s.filingUnit.adults[0], {
    annualQualifyingPension: golden.pension,
    ohRetirementIncome: golden.pension,
    ohLumpSum: "retirement",
  });
  Object.assign(s.filingUnit, {
    ohPriorLumpSumRetirementCredit: true,
    ohPriorLumpSumDistributionCredit: true,
    ohAnnualLumpSumCarryforward: carry,
  });
  return s;
}

for (const example of golden.cases) {
  test(`Ohio second election across medical splits: ${example.name}`, () => {
    const s = renter(example);
    const ref = structuredClone(s);
    ref.filingUnit.ohMedicalPremiums = split(0);
    const { tax } = calculateHousehold(s, data(s)).results[0];
    if (example.blank === null) {
      assert.equal(tax.status, "incomplete");
      assert.equal(tax.netYearlyTax, null);
      assert.ok(tax.gaps.some(g => g.path === "ohMedicalPremiums"));
    } else {
      assert.equal(tax.status, "complete");
      near(tax.netYearlyTax, example.blank, "ordinary costs at the tolerance");
    }
    const blank = filed(s, ref);
    assert.equal(blank.status, "incomplete");
    assert.deepEqual(blank.gaps.map(g => g.path), ["ohMedicalPremiums"]);
    for (const [amount, state] of Object.entries(example.state)) {
      s.filingUnit.ohMedicalPremiums = split(Number(amount));
      const result = actual(s);
      assert.equal(result.tax("state-income"), state);
      near(result.bar.tax.netYearlyTax, example.fixed + state, amount);
      const replay = filed(s, ref);
      assert.equal(replay.status, "complete");
      assert.equal(replay.value.netIncomeTax, state);
    }
  });
}
