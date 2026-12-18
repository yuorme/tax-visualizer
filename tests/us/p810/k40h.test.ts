import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { controlProfiles } from "../../../scripts/us/acceptance/cases.ts";
import { changeHome } from "../../../src/us/contracts/household.ts";
import type { Covered } from "../../../src/us/contracts/values.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import type { KansasClaim } from "../../../src/us/engine/state/ks/homestead.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import golden from "./k40h-golden.json" with { type: "json" };

const year = loadYear(2026);
const data = { ...year, jurisdictions: year.jurisdictions.filter(c => c.jurisdiction === "US-KS") };
// Supply line 4 only through each test's claim, including the missing-receipt controls.
const profiles = controlProfiles().profiles;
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

const { benefits, advances, ...receiptProfiles } = golden;
for (const [id, expected] of Object.entries(receiptProfiles)) {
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
  const disability = { ...filed, disabilityVeteranOrSurvivorQualification: true };
  assert.match(JSON.stringify(price(unit, disability).incomeTax), /svrQualification/);
  assert.equal(award(price(unit, { ...disability, svrQualification: "none" })), 700);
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

function assertGap(result: Covered<unknown>, field: string) {
  assert.equal(result.status, "incomplete");
  assert.ok(
    result.gaps.some(g => g.path === `ksHomestead.${field}` && g.reason.includes("/issues/736")),
    JSON.stringify(result.gaps),
  );
}

const calculateCredits = createStateCreditCalculator({ federalData: year.federal });
function filedClaim(unit: ReturnType<typeof scenario>, claim: KansasClaim) {
  // Obtain ordinary filed K-40 and federal lines with K-40H disabled, then price the separate claim directly.
  const {
    quantities,
    results: [row],
  } = calculateHousehold(unit, data, {
    ksHomestead: {
      year: unit.year,
      claim: {
        federalEitcReceived: 0,
        eligibleGeneralPropertyTax: 0,
        refundAdvance: 0,
      },
    },
  });
  assert.equal(quantities.workers.status, "complete");
  assert.equal(row.incomeTax.status, "complete");
  const { stateReturn, federal, elections } = row.incomeTax.value;
  const input = {
    filingUnit: unit.filingUnit,
    workers: quantities.workers.value,
    quantities,
    data: data.jurisdictions[0],
    elections,
    base: stateReturn.bases[0],
    federal: { pass: "final" as const, lines: federal },
    jurisdictionInputs: { ...row.inputs, ksHomestead: claim },
    federalCareSource: "filed" as const,
  };
  const schedule = calculateStateSchedule(input);
  assert.equal(schedule.status, "complete");
  return calculateCredits({ ...input, schedule: schedule.value });
}

for (const age of [29, 65]) {
  test(`Age ${age} household and standalone Kansas lines use a saved receipt unless filed`, () => {
    const unit = scenario("hoh-eitc-two-children");
    unit.filingUnit.adults[0].age = age;
    unit.filingUnit.ksFederalEitcReceived = 7152;
    const claim = { eligibleGeneralPropertyTax: 700, refundAdvance: 0 };
    for (const c of receiptProfiles["hoh-eitc-two-children"].claims) {
      const facts = c.received === 7152 ? claim : { ...claim, federalEitcReceived: c.received };
      const household = price(unit, facts);
      assert.equal(award(household), c.refund);
      if (age === 29) assert.equal(household.tax.netYearlyTax?.toFixed(2), c.signed.toFixed(2));
      const filed = filedClaim(unit, facts);
      assert.equal(filed.status, "complete");
      assert.equal(filed.value.returnLines["credit:ks-homestead-deferred:applied"], c.refund);
    }
  });
}

for (const kind of ["socialSecurityBenefits", "railroadEquivalentBenefits"] as const) {
  const field = kind === "socialSecurityBenefits" ? "eligibleSocialSecurityAndSsi" : "additionalPensionsAndRailroad";
  test(`K-40H separates excluded and ordinary ${kind} in household and filed returns`, () => {
    const unit = scenario("hoh-eitc-two-children");
    Object.assign(unit.filingUnit.adults[0], {
      age: 62,
      grossAnnualWages: 10000,
      annualHealthPremium: 0,
      [kind]: { gross: 16000, taxable: 0, nontaxable: 16000 },
    });
    const receipts = { federalEitcReceived: 0 };
    assertGap(price(unit, receipts).incomeTax, field);
    assertGap(filedClaim(unit, receipts), field);
    for (const c of benefits.filter(row => row.kind === kind)) {
      const facts = { ...receipts, [field]: c.eligible };
      const household = price(unit, facts);
      assert.equal(award(household), c.refund);
      assert.equal(household.tax.netYearlyTax?.toFixed(2), c.signed.toFixed(2));
      const filed = filedClaim(unit, facts);
      assert.equal(filed.status, "complete");
      assert.equal(filed.value.returnLines["credit:ks-homestead-deferred:applied"], c.refund);
    }
    // A small claim can cross a band without moving signed tax by more than the launch tolerance.
    assert.equal(
      award(price(unit, { ...receipts, eligibleGeneralPropertyTax: 10 })),
      kind === "socialSecurityBenefits" ? 5 : 0,
    );
  });
}

test("ELG uses gross general tax, then settles the advance against line 15", () => {
  const unit = scenario("hoh-eitc-two-children");
  for (const c of advances) {
    unit.homeOverrides = {
      home: unit.home,
      year: unit.year,
      annualPropertyBill: c.netBill,
      propertyReliefAlreadyIncluded: true,
    };
    const claim = { federalEitcReceived: 0, refundAdvance: c.advance };
    assertGap(price(unit, { federalEitcReceived: 0 }).incomeTax, "refundAdvance");
    for (const facts of [claim, { ...claim, eligibleGeneralPropertyTax: c.netBill + c.advance }]) {
      const paid = price(unit, facts);
      assert.equal(award(paid), c.payout);
      assert.equal(paid.tax.netYearlyTax?.toFixed(2), c.signed.toFixed(2));
      const filed = filedClaim(unit, facts);
      assert.equal(filed.status, "complete");
      assert.equal(filed.value.returnLines["credit:ks-homestead-deferred:entitlement"], c.award);
      assert.equal(filed.value.returnLines["credit:ks-homestead-deferred:applied"], c.payout);
      assert.equal(filed.value.returnLines["credit:ks-homestead-deferred:repayment"] ?? 0, c.repayment);
    }
    unit.homeOverrides.annualPropertyBill = c.netBill + c.advance;
    unit.homeOverrides.propertyReliefAlreadyIncluded = false;
    const gross = price(unit, claim);
    assert.equal(award(gross), c.payout);
    assert.equal(gross.tax.lines.find(line => line.id === "property")?.amount, c.netBill);
    assert.equal(gross.tax.netYearlyTax?.toFixed(2), c.signed.toFixed(2));
    const filedGross = filedClaim(unit, claim);
    assert.equal(filedGross.status, "complete");
    assert.equal(filedGross.value.returnLines["credit:ks-homestead-deferred:applied"], c.payout);
  }
});

test("A renter with otherwise qualifying filed amounts receives zero", () => {
  const renter = scenario("hoh-eitc-two-children", "renter");
  assert.equal(award(price(renter, { federalEitcReceived: 0, eligibleGeneralPropertyTax: 3113 })), 0);
});

test("K-40H is paid separately from the deductible state income tax payment", () => {
  const unit = scenario("single");
  Object.assign(unit.filingUnit.adults[0], { age: 56, grossAnnualWages: 42000 });
  unit.household.annualMortgageInterest = 20000;
  const result = price(unit, { federalEitcReceived: 0 });
  assert.equal(award(result), 35);
  assert.equal(result.incomeTax.status, "complete");
  assert.equal(result.incomeTax.value.estimatedStateLocalIncomeTaxPaid.value, 420);
  assert.equal(result.incomeTax.value.stateTaxes[0].netIncomeTax, 385);
});

test("Only the federal EITC receipt follows the Kansas return away from home", () => {
  const home = scenario("hoh-eitc-two-children");
  const options = { ksHomestead: { year: home.year, claim: { federalEitcReceived: 0 } } };
  const twoStates = {
    ...year,
    jurisdictions: year.jurisdictions.filter(j => ["US-KS", "US-MO"].includes(j.jurisdiction)),
  };
  const results = calculateHousehold(home, twoStates, options).results;
  assert.deepEqual(results.find(r => r.jurisdiction === "US-KS")?.inputs.ksHomestead, options.ksHomestead.claim);
  assert.equal(results.find(r => r.jurisdiction === "US-MO")?.inputs.ksHomestead, undefined);
  const away = changeHome(home, "US-MO");
  const parcel = { eligibleGeneralPropertyTax: 0, refundAdvance: 200, priorYearRefundAwarded: true };
  const visiting = calculateHousehold(away, twoStates, {
    ksHomestead: { year: home.year, claim: { ...parcel, ...options.ksHomestead.claim } },
  }).results.find(r => r.jurisdiction === "US-KS");
  assert.ok(visiting);
  assert.equal(award(visiting), 385);
  assert.deepEqual(visiting.inputs.ksHomestead, options.ksHomestead.claim);
  const missing = calculateHousehold(away, twoStates, { ksHomestead: { year: home.year, claim: parcel } }).results.find(
    r => r.jurisdiction === "US-KS",
  );
  assert.ok(missing);
  assertGap(missing.incomeTax, "federalEitcReceived");
  assert.equal(missing.inputs.ksHomestead, undefined);
});

test("A now-ineligible claim repays the entire ELG advance", () => {
  const unit = scenario("hoh-eitc-two-children");
  unit.homeOverrides = {
    home: unit.home,
    year: unit.year,
    annualPropertyBill: 2728,
    propertyReliefAlreadyIncluded: true,
  };
  assertGap(price(unit, { federalEitcReceived: 27903 }).incomeTax, "refundAdvance");
  const result = price(unit, { refundAdvance: 385, federalEitcReceived: 27903 });
  assert.equal(award(result), 0);
  assert.equal(result.incomeTax.status, "complete");
  assert.equal(result.incomeTax.value.stateTaxes[0].returnLines["credit:ks-homestead-deferred:repayment"], 385);
  assert.equal(result.tax.netYearlyTax?.toFixed(2), "-4470.77");
});

test("The combined unclassified benefit lines can be material even when each alone stays in band", () => {
  const unit = scenario("hoh-eitc-two-children");
  const person = unit.filingUnit.adults[0];
  person.socialSecurityBenefits = { gross: 1200, taxable: 0, nontaxable: 1200 };
  person.railroadEquivalentBenefits = { gross: 600, taxable: 0, nontaxable: 600 };
  const facts = { federalEitcReceived: 0, wagesOrKansasAgi: 9001 };
  assertGap(price(unit, facts).incomeTax, "eligibleSocialSecurityAndSsi");
  assert.equal(award(price(unit, { ...facts, eligibleSocialSecurityAndSsi: 0 })), 588);
  assert.equal(award(price(unit, { ...facts, additionalPensionsAndRailroad: 0 })), 588);
  assert.equal(
    award(price(unit, { ...facts, eligibleSocialSecurityAndSsi: 1200, additionalPensionsAndRailroad: 600 })),
    560,
  );
});

for (const exit of ["last child ages out", "home exceeds valuation ceiling"]) {
  test(`ELG advance settlement when the ${exit}`, () => {
    const unit = scenario("hoh-eitc-two-children");
    if (exit === "last child ages out") {
      for (const [i, child] of unit.filingUnit.dependents.entries()) {
        child.age = 18 + i;
        child.childTaxCreditQualifyingChild = false;
        child.otherDependentCreditEligible = true;
      }
    } else {
      unit.household.homeValue = 350001;
    }
    unit.homeOverrides = {
      home: unit.home,
      year: unit.year,
      annualPropertyBill: 2728,
      propertyReliefAlreadyIncluded: true,
    };
    const claim = { federalEitcReceived: 0 };
    assertGap(price(unit, claim).incomeTax, "refundAdvance");
    assertGap(filedClaim(unit, claim), "refundAdvance");
    const supplied = { ...claim, refundAdvance: 385 };
    const result = price(unit, supplied);
    assert.equal(award(result), 0);
    assert.equal(result.tax.netYearlyTax?.toFixed(2), exit === "last child ages out" ? "-2366.42" : "-4470.77");
    assert.equal(result.incomeTax.status, "complete");
    assert.equal(result.incomeTax.value.stateTaxes[0].returnLines["credit:ks-homestead-deferred:repayment"], 385);
    const filed = filedClaim(unit, supplied);
    assert.equal(filed.status, "complete");
    assert.equal(filed.value.returnLines["credit:ks-homestead-deferred:entitlement"], 0);
    assert.equal(filed.value.returnLines["credit:ks-homestead-deferred:repayment"], 385);
  });
}
