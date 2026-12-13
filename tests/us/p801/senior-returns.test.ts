import assert from "node:assert/strict";
import test from "node:test";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { jurisdictionSchema } from "../../../src/us/contracts/values.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateCredits } from "../../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { complete, household, year } from "../p414-midwest/production.ts";
import goldens from "./senior-returns.json" with { type: "json" };

function column(home: UsScenario["home"]) {
  return { ...year, jurisdictions: year.jurisdictions.filter(c => c.jurisdiction === home) };
}
function filedUtah(s: UsScenario) {
  const data = column("US-UT");
  const { bar, income } = complete(s, data);
  const { quantities } = calculateHousehold(s, data);
  assert.ok(quantities.workers.status === "complete");
  const filed = {
    data: data.jurisdictions[0],
    quantities,
    workers: quantities.workers.value,
    filingUnit: s.filingUnit,
    jurisdictionInputs: bar.inputs,
    elections: income.elections,
    pass: "final" as const,
    federal: { pass: "final" as const, lines: income.federal },
    base: income.stateReturn.bases[0],
    federalTaxSubtraction: 0,
  };
  const schedule = calculateStateSchedule(filed);
  assert.ok(schedule.status === "complete");
  return { ...filed, schedule: schedule.value };
}
const profiles = loadProfiles(2026).profiles;
for (const [code, cases] of Object.entries(goldens)) {
  const home = jurisdictionSchema.parse(code);
  for (const [id, amounts] of Object.entries(cases.launch)) {
    const profile = profiles.find(p => p.id === id);
    assert.ok(profile);
    for (const tenure of ["owner", "renter"] as const) {
      test(`${code} ${id} ${tenure} matches the filed state and signed annual worksheets`, () => {
        const scenario = profileScenario(profile, tenure, home);
        const result = complete(scenario, column(home));
        assert.equal(result.income.stateTaxes[0].netIncomeTax, amounts[tenure].stateAfterRefunds);
        assert.equal(result.bar.tax.netYearlyTax?.toFixed(2), amounts[tenure].total.toFixed(2));
        const property = result.bar.inputs.annualOwnerTax;
        assert.ok(property.status === "available");
        assert.equal(
          property.value,
          tenure === "renter" ? 0 : { "US-CO": 1502.25, "US-MT": 270, "US-UT": 565 }[code as keyof typeof goldens],
        );
      });
    }
  }

  test(`${code} blind-only renter takes the additional standard deduction`, () => {
    const s = household(home, {
      wages: [50000],
      overrides: { cityEffectivePercentOfGross: 0, countyEffectivePercentOfGross: 0 },
    });
    s.filingUnit.adults[0].legallyBlind = true;
    const result = complete(s, column(home));
    assert.equal(result.income.federal.deduction, 18150);
    assert.equal(result.income.federal.additionalLines.enhancedSeniorDeduction, 0);
    assert.equal(result.bar.tax.netYearlyTax, cases.blindRenter);
  });

  test(`${code} either spouse may be the blind January 1 filer on a joint itemized return`, () => {
    const s = household(home, {
      wages: [90000, 0],
      status: "married-filing-jointly",
      tenure: "owner",
      entries: { annualMortgageInterest: 40000 },
      overrides: {
        annualPropertyBill: 2000,
        propertyReliefAlreadyIncluded: true,
        cityEffectivePercentOfGross: 0,
        countyEffectivePercentOfGross: 0,
      },
    });
    s.seniorResidence = "launch-2026";
    Object.assign(s.filingUnit.adults[1], { age: 64, januaryFirstBirthday: true, legallyBlind: true });
    for (let i = 0; i < 2; i++) {
      const r = complete(s, column(home));
      assert.equal(r.income.federal.netIncomeTax, cases.jointItemized.federal);
      assert.equal(r.income.stateTaxes[0].netIncomeTax, cases.jointItemized.state);
      assert.equal(r.bar.tax.netYearlyTax, cases.jointItemized.total);
      assert.match(r.income.elections.federal, /^itemized/);
      assert.equal(r.income.federal.additionalLines.enhancedSeniorDeduction, 6000);
      assert.equal(r.tax("property"), 2000);
      // Age on December 31 still controls the state subtraction.
      assert.equal(r.income.stateReturn.bases[0].returnLines.seniorSubtraction ?? 0, 0);
      s.filingUnit.adults.reverse();
    }
  });
}

test("Colorado DR 0104AD gives each filer a limit and uses actual age and inclusive AGI thresholds", () => {
  for (const [age, wages, januaryFirstBirthday, expected] of [
    [54, 49500, false, 0],
    [55, 49500, false, 25500],
    [64, 49501, true, 20000],
    [65, 49501, false, 25500],
  ] as const) {
    const s = household("US-CO", { wages: [wages], adultAge: age });
    s.seniorResidence = "launch-2026";
    Object.assign(s.filingUnit.adults[0], {
      januaryFirstBirthday,
      socialSecurityBenefits: { gross: 30000, taxable: 25500, nontaxable: 4500 },
    });
    assert.equal(
      complete(s, column(s.home)).income.stateReturn.bases[0].returnLines.retirementSubtraction ?? 0,
      expected,
    );
  }
  // Statements can assign taxable benefits differently; DR 0104AD still splits the joint amount by gross.
  for (const extra of [0, 1]) {
    const s = household("US-CO", { wages: [58500 + extra, 0], status: "married-filing-jointly", adultAge: 62 });
    s.seniorResidence = "launch-2026";
    Object.assign(s.filingUnit.adults[0], {
      annualQualifyingPension: 6500,
      socialSecurityBenefits: { gross: 30000, taxable: 23000, nontaxable: 7000 },
    });
    Object.assign(s.filingUnit.adults[1], {
      age: 65,
      socialSecurityBenefits: { gross: 10000, taxable: 7000, nontaxable: 3000 },
    });
    assert.equal(
      complete(s, column(s.home)).income.stateReturn.bases[0].returnLines.retirementSubtraction,
      extra ? 27500 : 30000,
    );
  }
});

test("Montana gives two age subtractions, preserves taxable Social Security and excludes equivalent railroad benefits", () => {
  const s = household("US-MT", { wages: [90000, 0], status: "married-filing-jointly", adultAge: 65 });
  for (const kind of ["socialSecurityBenefits", "railroadEquivalentBenefits"] as const) {
    s.filingUnit.adults[1][kind] = { gross: 10000, taxable: 8500, nontaxable: 1500 };
    const b = complete(s, column(s.home)).income.stateReturn.bases[0];
    assert.equal(b.returnLines.seniorSubtraction, 11620);
    assert.equal(b.returnLines.railroad ?? 0, kind === "railroadEquivalentBenefits" ? 8500 : 0);
    delete s.filingUnit.adults[1][kind];
  }
});

test("Utah TC-150 takes the better nonrefundable credit and rounds the phaseout half-dollar", () => {
  const s = household("US-UT", { wages: [45020, 0], status: "married-filing-jointly", adultAge: 74 });
  s.seniorResidence = "launch-2026";
  // Above the qualified-exempt line, leave liability to use the credit.
  const b = complete(s, column(s.home));
  assert.equal(b.line("credit:ut-retirement-or-social-security-v1:entitlement"), 900 - 326);
  s.filingUnit.adults[1].age = 73;
  s.filingUnit.adults[1].januaryFirstBirthday = true;
  assert.equal(complete(s, column(s.home)).line("credit:ut-retirement-or-social-security-v1:entitlement"), 450 - 326);
  // Both credits are positive at $53,520 AGI: retirement $362 and Social Security $378.
  s.filingUnit.adults[1].age = 74;
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 10000, taxable: 8500, nontaxable: 1500 };
  assert.equal(complete(s, column(s.home)).line("credit:ut-retirement-or-social-security-v1:entitlement"), 378);
});

test("Personal prior-year receipts and unclassified pensions retain their named gaps", () => {
  for (const [code, profileId, tenure, reason] of [
    ["US-UT", "mfj-senior-working", "renter", /utRenterRefund/],
    ["US-CO", "mfj-senior-working", "renter", /coPropertyRentHeat/],
    ["US-MT", "single-senior-working-pension", "renter", /annualQualifyingPension/],
    ["US-UT", "mfj-senior-working", "owner", /annualPropertyBill/],
  ] as const) {
    const p = profiles.find(p => p.id === profileId);
    assert.ok(p);
    const s = profileScenario(p, tenure, code);
    delete s.seniorResidence;
    const row = calculateHousehold(s, column(code)).results[0];
    assert.equal(row.tax.netYearlyTax, null);
    assert.match(JSON.stringify(row.incomeTax), reason);
  }
});

test("Utah line 19 uses plain standard plus enhanced, and preserves line 8 tax", () => {
  for (const [wages, award] of [
    [22100, 727],
    [22101, 0],
  ] as const) {
    const s = household("US-UT", { wages: [wages], adultAge: 65 });
    const filed = filedUtah(s);
    assert.equal(filed.schedule.taxBeforeCredits, 983);
    assert.equal(filed.base.returnLines.qualifiedExemptThreshold, 22100);
    // Exercise the exempt worksheet on a permitted federal itemized return with $5,000 mortgage interest.
    const credits = calculateStateCredits({
      ...filed,
      elections: { federal: "itemized-sales-tax", state: "itemized" },
      federal: { ...filed.federal, lines: { ...filed.federal.lines, deduction: 5000 } },
    });
    assert.ok(credits.status === "complete");
    assert.equal(credits.value.returnLines["credit:ut-qualified-exempt-v1:applied"], award);
  }
});

test("Utah TC-90CB applies prior-year age, inclusive bands, utility-adjusted rent and each maximum", () => {
  const profile = profiles.find(p => p.id === "mfj-senior-working");
  assert.ok(profile);
  const s = profileScenario(profile, "renter", "US-UT");
  const filed = filedUtah(s);
  for (const [age, priorIncome, priorQualifyingRent, award] of [
    [66, 1000, 24000, 0],
    [67, 15033, 24000, 1412],
    [67, 15034, 24000, 1245],
    [67, 30069, 12000, 660],
    [67, 30070, 12000, 480],
    [67, 44221, 24000, 262],
    [67, 44222, 24000, 0],
  ]) {
    const filingUnit = structuredClone(s.filingUnit);
    Object.assign(filingUnit.adults[0], { age, januaryFirstBirthday: true });
    const credits = calculateStateCredits({
      ...filed,
      filingUnit,
      jurisdictionInputs: { ...filed.jurisdictionInputs, utRenterClaim: { priorIncome, priorQualifyingRent } },
    });
    assert.ok(credits.status === "complete");
    assert.equal(credits.value.returnLines["credit:ut-renter-refund:applied"], award);
  }
});

test("Montana names unknown refundable receipts on a material personal 2EC renter claim", () => {
  const s = household("US-MT", {
    wages: [17000],
    adultAge: 70,
    entries: { monthlyQualifyingRent: 1200, qualifyingRentMonths: 12 },
  });
  const bar = calculateHousehold(s, column(s.home)).results[0];
  assert.equal(bar.tax.netYearlyTax, null);
  assert.match(JSON.stringify(bar.incomeTax), /mtRefundsReceived/);
});

test("Utah separates equivalent railroad income from the Social Security credit at its phaseout", () => {
  for (const extraWages of [0, 20]) {
    for (const kind of ["socialSecurityBenefits", "railroadEquivalentBenefits"] as const) {
      const s = household("US-UT", { wages: [45500 + extraWages], adultAge: 67 });
      s.seniorResidence = "launch-2026";
      s.filingUnit.adults[0][kind] = { gross: 10000, taxable: 8500, nontaxable: 1500 };
      const r = complete(s, column(s.home));
      const socialSecurity = kind === "socialSecurityBenefits";
      assert.equal(r.income.stateReturn.bases[0].taxableIncome, (socialSecurity ? 54000 : 45500) + extraWages);
      assert.equal(
        r.line("credit:ut-retirement-or-social-security-v1:entitlement"),
        socialSecurity ? 378 - (extraWages ? 1 : 0) : 0,
      );
    }
  }
});

test("Colorado tests homestead age on the assessment date and names a material disability credit", () => {
  const s = household("US-CO", { wages: [50000], adultAge: 66, tenure: "owner" });
  s.seniorResidence = "launch-2026";
  for (const januaryFirstBirthday of [false, true]) {
    s.filingUnit.adults[0].januaryFirstBirthday = januaryFirstBirthday;
    const r = calculateHousehold(s, column(s.home)).results[0];
    if (januaryFirstBirthday) {
      assert.ok(r.inputs.annualOwnerTax.status === "available");
      assert.equal(r.inputs.annualOwnerTax.value, 1502.25);
    } else {
      assert.equal(r.inputs.annualOwnerTax.status, "missing");
      assert.match(JSON.stringify(r.incomeTax), /annualPropertyBill/);
    }
  }
  const blind = household("US-CO", { wages: [15000], adultAge: 42 });
  blind.filingUnit.adults[0].legallyBlind = true;
  const result = calculateHousehold(blind, column(blind.home)).results[0];
  assert.match(JSON.stringify(result.incomeTax), /coDisabilityAssistance/);
  assert.equal(result.tax.netYearlyTax, null);
});
