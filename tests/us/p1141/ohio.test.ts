import assert from "node:assert/strict";
import test from "node:test";
import { priceOhioBounds } from "../../../src/us/engine/household/ohio.ts";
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
    const { tax, incomeTax } = calculateHousehold(s, data(s)).results[0];
    if (example.blank === null) {
      assert.equal(tax.status, "incomplete");
      assert.equal(tax.netYearlyTax, null);
      assert.equal(incomeTax.status, "incomplete");
      assert.ok(incomeTax.gaps.some(g => g.path === "ohMedicalPremiums"));
    } else {
      assert.equal(tax.status, "complete");
      near(tax.netYearlyTax, example.blank, "ordinary costs at the tolerance");
    }
    const blank = filed(s, ref);
    assert.equal(blank.status, "incomplete");
    assert.deepEqual(
      blank.gaps.map(g => g.path),
      ["ohMedicalPremiums"],
    );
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

test("Ohio prices the adjacent worksheet dollars at each income boundary even with no net liability", () => {
  // First MAGI on the high side, including one exemption where the rule uses taxable income.
  // A carry absorbs the schedule tax so no endpoint can end the search early.
  for (const boundary of [20000, 28451, 32400, 40000, 40001, 52151, 80001, 101900, 500000]) {
    const s = household("US-OH", {
      wages: [boundary + 17],
      overrides: local,
      entries: { annualUnreimbursedMedical: 64 },
    });
    s.filingUnit.ohPriorLumpSumRetirementCredit = true;
    s.filingUnit.ohAnnualLumpSumCarryforward = 15000;
    const year = data(s);
    const { quantities, results } = calculateHousehold(s, year);
    const seen = new Set<number>();
    priceOhioBounds(s, year.federal, false, year.jurisdictions[0], quantities, results[0].inputs, variant => {
      assert.ok(variant.filingUnit.ohMedicalPremiums);
      seen.add(variant.filingUnit.ohMedicalPremiums.withoutMedicareOrEmployerPlan);
      return calculateHousehold(variant, year).results[0];
    });
    assert.ok(seen.has(17) && seen.has(18), String(boundary));
  }
});
