import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { changeHome, type UsScenario } from "../../../src/us/contracts/household.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { child, complete, scenario } from "../p5/helpers.ts";

const data = loadYear(2026);
function maine(s: UsScenario) {
  const jurisdictions = data.jurisdictions.filter(j => j.jurisdiction === s.home || j.jurisdiction === "US-ME");
  const row = calculateHousehold(s, { ...data, jurisdictions }).results.find(r => r.jurisdiction === "US-ME");
  assert.ok(row);
  return row;
}
function owner(wages: number[], bill: number, eligible?: number) {
  const s = changeHome(scenario(wages), "US-ME");
  s.household = { annualTaxableSpending: 0, annualMiles: 0 };
  s.homeOverrides = { home: s.home, year: s.year, annualPropertyBill: bill };
  s.filingUnit.meDisabledVeteran = false;
  s.filingUnit.meEligiblePropertyTax = eligible;
  for (const a of s.filingUnit.adults) Object.assign(a, { age: 70, traditional401kAnnual: 0 });
  return s;
}

// Schedule 1S P3 is per recipient. PTFC uses the sum. See p1113.md for the two federal rows.
const allocations = JSON.parse(readFileSync(new URL("allocations.json", import.meta.url), "utf8"));
for (const home of ["US-ME", "US-NV"] as const) {
  for (const full of [false, true]) {
    test(`Maine joint allocations from ${home}, ${full ? "full" : "partial"} payment`, () => {
      const bill = full ? 4014 : 35501;
      const s = changeHome(owner([46000, 0], bill), home);
      if (home !== "US-ME") s.meComparisonPropertyBill = bill;
      if (full) s.household.annualMortgageInterest = 31487;
      else s.filingUnit.meEligiblePropertyTax = 4014;
      const [a, b] = s.filingUnit.adults;
      a.annualQualifyingPension = 51000;
      a.mePension = "ordinary";
      a.socialSecurityBenefits = { gross: 1193, taxable: 850 };
      b.socialSecurityBenefits = { gross: 1000, taxable: 850 };
      for (let order = 0; order < 2; order++) {
        const blank = maine(s);
        assert.equal(blank.tax.netYearlyTax, null);
        assert.equal(blank.incomeTax.status, "incomplete");
        assert.deepEqual(
          blank.incomeTax.gaps.map(g => g.path),
          ["nontaxable"],
        );
        s.filingUnit.adults.reverse();
      }
      for (const c of allocations) {
        a.socialSecurityBenefits.nontaxable = c.first;
        b.socialSecurityBenefits.nontaxable = c.second;
        const row = maine(s);
        const {
          federal,
          stateTaxes: [tax],
        } = complete(row.incomeTax);
        assert.equal(tax.taxBeforeCredits, c.state);
        assert.equal(tax.returnLines["credit:me-property-fairness:applied"], c.credit);
        assert.equal(federal.taxableIncome, c.federalTaxable);
        assert.equal(federal.taxBeforeCredits, c.federalTax);
        assert.equal(row.tax.netYearlyTax, c.total - (full ? 31487 : 0));
      }
    });
  }
}

// A rounded $1,700 line 6b allows $1,999.42 combined Box 5. Whole dollars alone span $15.
for (const [wages, bill, eligible, first, second, low, high] of [
  [44558, 35642, 3917, 151, 150, 44700.477, 44716.477],
  [45434, 35551, 3951, 156, 152, 44846.871, 44862.871],
] as const) {
  test(`Maine keeps filed cents at the joint repayment floor with $${wages} wages`, () => {
    const s = owner([wages, 0], bill, eligible);
    const u = s.filingUnit;
    delete u.meDisabledVeteran;
    const [a, b] = u.adults;
    a.annualQualifyingPension = 51000;
    a.mePension = "ordinary";
    a.socialSecurityBenefits = { gross: 850 + first, taxable: 850 };
    b.railroadEquivalentBenefits = { gross: 850 + second, taxable: 850 };
    assert.equal(maine(s).tax.netYearlyTax, null);
    b.railroadEquivalentBenefits.nontaxable = second;
    u.meDisabledVeteran = true;
    a.socialSecurityBenefits.nontaxable = (29942 - second * 100) / 100;
    assert.equal(maine(s).tax.netYearlyTax, low);
    a.socialSecurityBenefits.nontaxable = 300 - second;
    assert.equal(maine(s).tax.netYearlyTax, low + 1);
    u.meDisabledVeteran = false;
    a.socialSecurityBenefits.nontaxable = first;
    assert.equal(maine(s).tax.netYearlyTax, high);
  });
}

test("Maine needs both ineligible pensions and keeps a confirmed class", () => {
  const s = owner([96000, 0], 3300, 1000);
  const [a, b] = s.filingUnit.adults;
  a.annualQualifyingPension = b.annualQualifyingPension = 150;
  assert.equal(maine(s).tax.netYearlyTax, null);
  a.mePension = "ordinary";
  assert.equal(maine(s).tax.netYearlyTax, 19428);
  a.mePension = "ineligible";
  assert.equal(maine(s).tax.netYearlyTax, 19436);
  s.filingUnit.adults.reverse();
  assert.equal(maine(s).tax.netYearlyTax, 19436);
  b.mePension = "ineligible";
  assert.equal(maine(s).tax.netYearlyTax, 19445);
  // Replacing the confirmed $300 class with an ordinary deduction in just
  // the other spouse's military trial would manufacture a $17 spread.
  delete b.mePension;
  a.annualQualifyingPension = 300;
  assert.equal(maine(s).tax.netYearlyTax, 19463);
});

test("only the full military deduction makes a Maine pension class material", () => {
  const s = owner([60000], 3300);
  const [a] = s.filingUnit.adults;
  a.annualQualifyingPension = 300;
  a.socialSecurityBenefits = { gross: 52000, taxable: 40000, nontaxable: 12000 };
  assert.equal(maine(s).tax.netYearlyTax, null);
  for (const kind of ["ordinary", "ineligible", "military"] as const) {
    a.mePension = kind;
    assert.equal(maine(s).tax.netYearlyTax, kind === "military" ? 22225 : 22245);
  }
});

test("Maine asks only for benefits when no payment can qualify for a veteran credit", () => {
  const s = owner([30000], 17620, 0);
  delete s.filingUnit.meDisabledVeteran;
  const [a] = s.filingUnit.adults;
  a.annualQualifyingPension = 55000;
  a.mePension = "ordinary";
  a.socialSecurityBenefits = { gross: 1390, taxable: 850 };
  const tax = maine(s).incomeTax;
  assert.equal(tax.status, "incomplete");
  assert.deepEqual(
    tax.gaps.map(g => g.path),
    ["nontaxable"],
  );
});

test("an intermediate Star 5 split raises the upper Maine total across a federal row", () => {
  const s = owner([75000], 25532, 3053);
  const u = s.filingUnit;
  delete u.meDisabledVeteran;
  u.filingStatus = "head-of-household";
  u.adults[0].age = 35;
  u.adults[0].socialSecurityBenefits = { gross: 1200, taxable: 850, nontaxable: 350 };
  u.dependents = [child("child", { age: 5 })];
  u.dependentCare = { persons: [{ personId: "child", ageAtCare: 5, netExpenses: 140 }] };
  assert.equal(maine(s).tax.netYearlyTax, null);
  u.meDisabledVeteran = false;
  assert.equal(maine(s).tax.netYearlyTax, 36743.5);
  u.meCareProviderExpenses = { regular: 138, star5: 2 };
  assert.equal(maine(s).tax.netYearlyTax, 36748.5);
  u.meDisabledVeteran = true;
  u.meCareProviderExpenses = { regular: 0, star5: 140 };
  assert.equal(maine(s).tax.netYearlyTax, 36732.5);
});

// Single-recipient repayment search (northeast.ts:172): stopping at 100 cents instead of 1 cent
// misses the 58-cent minimum window [$190.50, $191.07] (15,593–15,650 cents repaid) and publishes
// $44,908.30 ($44,908.2961375 exact) instead of withholding the $16 range ($44,892.30–$44,908.30).
//
// Hand arithmetic (2026 federal + Maine rules; Hawaii home default):
// - Hawaii Prepaid Health Care (HRS §393-13): KFF family $7,471 − $1,672 employee-only + 1.5% × $52,305
//   ($784.575) = $6,583.575 Section 125 premium. Taxable/FICA/PFML wages = $52,305 − $6,583.575 = $45,721.425.
// - Payroll: 6.2% SS ($2,834.72835) + 1.45% Medicare ($662.9606625) + 0.5% ME PFML ($228.607125) = $3,726.2961375.
// - Federal AGI = $45,721.425 + $51,000 pension + $1,700 taxable SS = $98,421.425 (< $150,000 senior & $255,900 ME phaseouts).
// - Maine Schedule 1S (36 MRS §5122(2)(M-3)): $49,824 − round($850 + nontaxable_1) pension deduction + $1,700 SS.
//   After $35,553 itemized bill and $10,600 exemptions, ME taxable = $1,594 + round(nontaxable_1), taxed at 5.8%:
//   - $190 nontaxable: 5.8% × $1,784 = $103; PTFC (36 MRS §5219-KK) = $4,014 − round(4% × $98,761.425) = $64; net ME = $39.
//   - $191 nontaxable: 5.8% × $1,785 = $104; PTFC = $4,014 − round(4% × $98,762.425) = $64; net ME = $40.
//   - $347 nontaxable (no repayment): 5.8% × $1,941 = $113; PTFC = $4,014 − round(4% × $98,918.425) = $57; net ME = $56.
// - Federal taxable ($98,421.425 − $35,553 bill − $228.607125 PFML − $12,000 senior deduction − net ME = $50,639.817875 − net ME):
//   - $190: $50,600.817875 -> $50,600–$50,650 table row ($5,579); total = $5,579 + $39 + $3,726.2961375 + $35,553 = $44,897.2961375.
//   - $191: $50,599.817875 -> $50,550–$50,600 table row ($5,573, −$6); total = $5,573 + $40 + $3,726.2961375 + $35,553 = $44,892.2961375.
//   - $347: $50,583.817875 -> $50,550–$50,600 table row ($5,573); total = $5,573 + $56 + $3,726.2961375 + $35,553 = $44,908.2961375.
// - Bisection of [0, 19758] cents reaches [15589, 15666] (77 cents wide: $191.11 has PTFC $63 -> $44,893.2961375,
//   only $15 below $44,908.2961375; $190.34 has federal tax $5,579 -> $44,897.2961375), so cent-level stopping is required.
test("Maine single-recipient repayment search bisects below 100 cents across a federal row", () => {
  const s = changeHome(owner([52305, 0], 35553), "US-HI");
  s.meComparisonPropertyBill = 35553;
  s.filingUnit.meEligiblePropertyTax = 4014;
  const [a, b] = s.filingUnit.adults;
  delete a.annualHealthPremium;
  a.annualQualifyingPension = 51000;
  a.mePension = "ordinary";
  a.socialSecurityBenefits = { gross: 1197, taxable: 850 };
  b.socialSecurityBenefits = { gross: 1000, taxable: 850, nontaxable: 150 };

  const blank = maine(s);
  assert.equal(blank.tax.netYearlyTax, null);
  assert.equal(blank.incomeTax.status, "incomplete");
  assert.deepEqual(
    blank.incomeTax.gaps.map(g => g.path),
    ["nontaxable"],
  );

  for (const [nontaxable, state, credit, federalTaxable, federalTax, total] of [
    [190, 103, 64, 50600.817875, 5579, 44897.2961375],
    [191, 104, 64, 50599.817875, 5573, 44892.2961375],
    [347, 113, 57, 50583.817875, 5573, 44908.2961375],
  ] as const) {
    a.socialSecurityBenefits.nontaxable = nontaxable;
    const row = maine(s);
    const {
      federal,
      stateTaxes: [tax],
    } = complete(row.incomeTax);
    assert.equal(tax.taxBeforeCredits, state);
    assert.equal(tax.returnLines["credit:me-property-fairness:applied"], credit);
    assert.equal(federal.taxableIncome, federalTaxable);
    assert.equal(federal.taxBeforeCredits, federalTax);
    assert.equal(row.tax.netYearlyTax, total);
  }
});
