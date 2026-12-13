import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { loadYear } from "../../../src/us/data/load.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import type { KansasClaim } from "../../../src/us/engine/state/ks/homestead.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import golden from "./k40h-golden.json" with { type: "json" };

const year = loadYear(2026);
const data = { ...year, jurisdictions: year.jurisdictions.filter(c => c.jurisdiction === "US-KS") };
const profiles = loadProfiles(2026).profiles;
function scenario(id: string, tenure: "owner" | "renter" = "owner") {
  const profile = profiles.find(p => p.id === id);
  assert.ok(profile);
  return profileScenario(profile, tenure, "US-KS");
}
function price(unit: ReturnType<typeof scenario>, claim?: KansasClaim) {
  return calculateHousehold(unit, data, claim && { ksHomestead: { year: 2026, claim } }).results[0];
}
function award(result: ReturnType<typeof price>) {
  const { incomeTax } = result;
  assert.equal(incomeTax.status, "complete", JSON.stringify(incomeTax.status === "incomplete" && incomeTax.gaps));
  const credits = incomeTax.value.stateTaxes.flatMap(t => t.refundableCredits);
  const amounts = credits.filter(c => c.programId === "ks-homestead-deferred").map(c => c.amount);
  assert.equal(amounts.length, 1);
  return amounts[0];
}

for (const [id, expected] of Object.entries(golden)) {
  test(`${id} owner and renter signed tax with supplied and missing line 4 receipts`, () => {
    const owner = scenario(id);
    const missing = price(owner);
    assert.equal(missing.tax.netYearlyTax, null);
    assert.equal(missing.incomeTax.status, "incomplete");
    assert.ok(
      missing.incomeTax.gaps.some(
        g => g.path === "ksHomestead.federalEitcReceived" && g.reason.includes("/issues/736"),
      ),
    );
    for (const c of expected.claims) {
      const filed = price(owner, { federalEitcReceived: c.received });
      assert.equal(award(filed), c.refund);
      assert.ok(Math.abs((filed.tax.netYearlyTax ?? Infinity) - c.signed) < 0.01);
      assert.ok(Math.abs(expected.unrefundedOwner - c.refund - c.signed) < 0.01);
    }
    const renter = price(scenario(id, "renter"));
    assert.equal(award(renter), 0);
    assert.ok(Math.abs((renter.tax.netYearlyTax ?? Infinity) - expected.renter) < 0.01);
  });
}

test("Line 3 uses full-year residence and dependency, including a child with an ITIN", () => {
  const unit = scenario("hoh-child-care");
  delete unit.filingUnit.dependentCare;
  const child = unit.filingUnit.dependents[0];
  child.eligibleSsn = false;
  child.childTaxCreditQualifyingChild = false;
  child.otherDependentCreditEligible = true;
  const filed = { federalEitcReceived: 0 };
  for (const [age, months, expected] of [
    [17, 12, 35],
    [18, 12, 0],
    [0, 12, 0],
    [1, 11, 0],
  ]) {
    child.age = age;
    child.monthsInHome = months;
    assert.equal(award(price(unit, filed)), expected);
  }
  child.age = 6;
  child.monthsInHome = 12;
  child.otherDependentCreditEligible = false;
  assert.equal(award(price(unit, filed)), 0);
});

test("Adult qualification applies for the whole year and only one household claim can be filed", () => {
  const unit = scenario("single-eitc");
  const filed = { federalEitcReceived: 0, wagesOrKansasAgi: 6000 };
  unit.filingUnit.adults[0].age = 55;
  assert.equal(award(price(unit, filed)), 0);
  assert.equal(award(price(unit, { ...filed, disabilityVeteranOrSurvivorQualification: true })), 700);
  unit.filingUnit.adults[0].age = 56;
  assert.equal(award(price(unit, filed)), 700);
  for (const otherClaimFiled of ["K-40PT", "K-40SVR"] as const) {
    const other = price(unit, { ...filed, otherClaimFiled });
    assert.equal(other.incomeTax.status, "incomplete");
    assert.ok(other.incomeTax.gaps.some(g => g.path === "ksPropertyClaim" && g.reason.includes(otherClaimFiled)));
  }
});

test("Filed lines round individually, exclude other uses and keep the inclusive valuation limit", () => {
  const unit = scenario("hoh-child-care");
  unit.household.homeValue = 350000;
  const claim = {
    wagesOrKansasAgi: 5000,
    federalEitcReceived: 0,
    otherTaxableIncome: 100.5,
    eligibleSocialSecurityAndSsi: 1001,
    additionalPensionsAndRailroad: 100,
    assistance: 100,
    otherHouseholdIncome: 198,
    eligibleGeneralPropertyTax: 199.5,
  };
  // 5,000 + 101 + 501 + 100 + 100 + 198 = 6,000. Next dollar changes 100% to 96%.
  assert.equal(award(price(unit, claim)), 200);
  assert.equal(award(price(unit, { ...claim, federalEitcReceived: 1 })), 192);
  unit.household.homeValue++;
  assert.equal(award(price(unit, claim)), 0);
});

test("The minimum award and materiality apply to the rounded line 15 amount", () => {
  const unit = scenario("hoh-eitc-two-children");
  const claim = { federalEitcReceived: 0, wagesOrKansasAgi: 17000 };
  // $10 × 55% = $5.50; $8 × 55% = $4.40, below the minimum.
  assert.equal(award(price(unit, { ...claim, eligibleGeneralPropertyTax: 10 })), 6);
  assert.equal(award(price(unit, { ...claim, eligibleGeneralPropertyTax: 9 })), 5);
  assert.equal(award(price(unit, { ...claim, eligibleGeneralPropertyTax: 8 })), 0);
  assert.equal(award(price(unit, { wagesOrKansasAgi: 6000, eligibleGeneralPropertyTax: 15 })), 15);
  assert.equal(price(unit, { wagesOrKansasAgi: 6000, eligibleGeneralPropertyTax: 16 }).tax.netYearlyTax, null);
});

test("Every printed line 14 band applies on its first and last dollar", () => {
  const book = readFileSync(
    new URL("../../../docs/verification/2026/sources/p810-ks-book.txt", import.meta.url),
    "utf8",
  );
  const rows = [...book.matchAll(/^\$ ([\d,]+) to \$ ([\d,]+)\s*\.+\s*(\d+)%/gm)];
  assert.equal(rows.length, 22);
  const unit = scenario("hoh-eitc-two-children");
  for (const [, from, through, percent] of rows) {
    for (const income of [from, through]) {
      const filed = { wagesOrKansasAgi: Number(income.replaceAll(",", "")), federalEitcReceived: 0 };
      assert.equal(award(price(unit, filed)), 7 * Number(percent), income);
    }
  }
});
