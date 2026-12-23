import assert from "node:assert/strict";
import test from "node:test";
import { priceOhioBounds } from "../../../src/us/engine/household/ohio.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { household, near } from "../p414-midwest/production.ts";
import { actual, data, filed, local, saved } from "../p841/support.ts";
import golden from "./golden.json" with { type: "json" };
import municipal from "./municipal-golden.json" with { type: "json" };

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

function medicalTrials(s: ReturnType<typeof household>) {
  const year = data(s);
  const { quantities, results } = calculateHousehold(s, year);
  const seen = new Set<number>();
  priceOhioBounds(s, year.federal, false, year.jurisdictions[0], quantities, results[0].inputs, variant => {
    assert.ok(variant.filingUnit.ohMedicalPremiums);
    seen.add(variant.filingUnit.ohMedicalPremiums.withoutMedicareOrEmployerPlan);
    return calculateHousehold(variant, year).results[0];
  });
  return seen;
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
    const seen = medicalTrials(s);
    assert.ok(seen.has(17) && seen.has(18), String(boundary));
  }
});

for (const example of municipal.owners) {
  test(`Ohio searches birthday wages at both medical splits with $${example.interest} interest`, () => {
    const s = household("US-OH", {
      status: "married-filing-jointly",
      wages: [98200, 600],
      adultAge: 90,
      tenure: "owner",
      entries: { annualUnreimbursedMedical: 1, annualMortgageInterest: example.interest },
      overrides: {
        annualPropertyBill: 2000,
        propertyReliefAlreadyIncluded: true,
        countyEffectivePercentOfGross: 0,
        ohMunicipalRatePercent: 2,
        ohMunicipalBase: { kind: "qualifying-wages" },
      },
    });
    const [recipient, worker] = s.filingUnit.adults;
    Object.assign(recipient, {
      annualQualifyingPension: 5000,
      ohRetirementIncome: 5000,
      ohLumpSum: "retirement",
      ohPriorRetirementRecipient: true,
    });
    worker.age = 18;
    Object.assign(s.filingUnit, {
      ohPriorLumpSumRetirementCredit: true,
      ohPriorLumpSumDistributionCredit: true,
      ohAnnualLumpSumCarryforward: 132,
    });
    const { tax } = calculateHousehold(s, data(s)).results[0];
    if (example.blank === null) {
      assert.equal(tax.status, "incomplete");
      assert.equal(tax.netYearlyTax, null);
    } else near(tax.netYearlyTax, example.blank, "ordinary costs and half pay");
    s.filingUnit.ohMedicalPremiums = split(0);
    worker.ohAdultMunicipalWages = 0;
    near(actual(s).bar.tax.netYearlyTax, example.low, "ordinary costs");
    s.filingUnit.ohMedicalPremiums = split(1);
    worker.ohAdultMunicipalWages = example.lastHighWages;
    near(actual(s).bar.tax.netYearlyTax, example.high, "last dollar before federal drop");
    worker.ohAdultMunicipalWages++;
    near(actual(s).bar.tax.netYearlyTax, example.afterDrop, "first dollar after federal drop");
  });
}

test("Ohio ignores a saved municipality at zero rate when bounding medical costs", () => {
  const s = household("US-OH", {
    wages: [60000],
    entries: { annualUnreimbursedMedical: 1 },
    overrides: {
      countyEffectivePercentOfGross: 0,
      ohMunicipalRatePercent: 0,
      ohMunicipalBase: { kind: "ohio-agi", municipality: "columbus", deductionAddbacks: 0, exemptIncome: 0 },
    },
  });
  assert.equal(actual(saved(s)).bar.tax.netYearlyTax, municipal.renter.blank);
  s.filingUnit.ohMedicalPremiums = split(0);
  assert.equal(actual(s).bar.tax.netYearlyTax, municipal.renter.ordinary);
  s.filingUnit.ohMedicalPremiums = split(1);
  assert.equal(actual(s).bar.tax.netYearlyTax, municipal.renter.deductible);
});

test("Ohio visits both sides of the default and adjusted Indian Hill cutoff", () => {
  for (const addbacks of [0, 117]) {
    const s = household("US-OH", {
      wages: [5018 - addbacks],
      entries: { annualUnreimbursedMedical: 64 },
      overrides: {
        countyEffectivePercentOfGross: 0,
        ...(addbacks && {
          ohMunicipalRatePercent: 0.2,
          ohMunicipalBase: {
            kind: "ohio-agi",
            municipality: "indian-hill",
            deductionAddbacks: addbacks,
            exemptIncome: 0,
          },
        }),
      },
    });
    const seen = medicalTrials(s);
    assert.ok(seen.has(17) && seen.has(18), `addbacks ${addbacks}`);
  }
});
