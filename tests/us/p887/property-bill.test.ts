import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { checkJurisdiction, editedScenario, profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { complete, year } from "../p414-midwest/production.ts";
import golden from "./property-bill.json" with { type: "json" };

const launch = loadProfiles(2026);
const grossEdit = launch.editableInputs.edits.find(e => e.id === "property-bill-before-relief");
assert.ok(grossEdit, "property-bill-before-relief edit must exist in profiles.yaml");

const saved = (s: UsScenario) => parseScenario(JSON.parse(JSON.stringify(s)));
const cents = (n: number | null) => Number(n?.toFixed(2));
const slice = (...codes: UsScenario["home"][]) => ({
  ...year,
  jurisdictions: year.jurisdictions.filter(j => codes.includes(j.jurisdiction)),
});
const profile = (id: string) => {
  const found = launch.profiles.find(p => p.id === id);
  assert.ok(found, id);
  return found;
};
const grossLaunchScenario = (code: "US-CT" | "US-WI", profileId: string) => {
  const base = profileScenario(profile(profileId), "owner", code);
  const edited = editedScenario(base, grossEdit);
  assert.ok(!("invalid" in edited), "gross edit must be valid");
  return edited;
};
const calculateCredits = createStateCreditCalculator({ federalData: year.federal });

function assertGap(s: UsScenario, path: RegExp, propertyMissing = false) {
  for (const variant of [s, saved(s)]) {
    const bar = calculateHousehold(variant, slice(variant.home)).results[0];
    assert.equal(bar.tax.eligibleForRanking, false);
    assert.equal(bar.tax.netYearlyTax, null);
    assert.equal(bar.incomeTax.status, "incomplete");
    assert.match(JSON.stringify(bar.incomeTax.gaps), path);
    if (propertyMissing) assert.equal(bar.tax.lines.find(l => l.id === "property")?.status, "missing");
  }
}

for (const code of ["US-CT", "US-WI"] as const) {
  test(`${code} publication check has zero non-acceptance findings`, () => {
    const result = checkJurisdiction(year, launch, code);
    assert.deepEqual(result.findings, []);
  });

  const neighbour = code === "US-CT" ? "US-CO" : "US-WV";
  for (const [profileId, expected] of Object.entries(golden.launchGrossBill[code])) {
    test(`${code} ${profileId}/owner gross launch bill matches independent total and tooltip disclosure`, () => {
      const base = profileScenario(profile(profileId), "owner", code);
      const edited = grossLaunchScenario(code, profileId);
      const twoColumns = slice(code, neighbour);
      const beforeNeighbour = calculateHousehold(base, twoColumns).results.find(r => r.jurisdiction === neighbour);
      assert.ok(beforeNeighbour);

      for (const variant of [edited, saved(edited)]) {
        const calc = calculateHousehold(variant, twoColumns);
        const bar = calc.results.find(r => r.jurisdiction === code);
        const other = calc.results.find(r => r.jurisdiction === neighbour);
        assert.ok(bar && other);
        assert.equal(bar.tax.status, "complete");
        assert.equal(cents(bar.tax.netYearlyTax), expected.netYearlyTax);
        assert.equal(bar.inputs.annualOwnerTax.status, "available");
        assert.equal(bar.inputs.annualOwnerTax.origin, "User-entered");
        assert.equal(bar.inputs.annualOwnerTax.value, expected.propertyTax);
        assert.equal(bar.inputs.propertyReliefAlreadyIncluded, false);
        assert.equal(bar.tax.lines.find(l => l.id === "federal-income")?.amount, expected.federalIncomeTax);
        const stateLine = bar.tax.lines.find(l => l.id === "state-income");
        assert.ok(stateLine);
        assert.equal(stateLine.amount, expected.stateIncomeTax);
        assert.equal(stateLine.status, "estimated");
        assert.ok("assumption" in stateLine && stateLine.assumption, "state-income must carry tooltip assumption");
        assert.match(stateLine.assumption, /#794/);
        assert.equal(bar.tax.lines.find(l => l.id === "property")?.amount, expected.propertyTax);
        assert.equal(bar.incomeTax.status, "complete");
        const credit = bar.incomeTax.value.stateTaxes[0].nonrefundableCredits.find(
          c => c.programId === expected.creditId,
        );
        assert.ok(credit);
        assert.equal(credit.amount, expected.creditAmount);
        assert.equal(credit.evidence.estimated, true);
        assert.ok(credit.evidence.sources.length > 0);
        // Home override must not change the neighbour column.
        assert.equal(other.tax.netYearlyTax, beforeNeighbour.tax.netYearlyTax);
      }
    });
  }
}

test("US-CT working-age launch gross bill respects surviving-spouse age 50 cutoff and personal guard", () => {
  const s = grossLaunchScenario("US-CT", "single");
  // Age 50 on Dec 31, 2026 was 49 on Dec 31, 2025 (< 50 surviving-spouse-age).
  s.filingUnit.adults[0].age = 50;
  for (const jan1 of [false, true]) {
    s.filingUnit.adults[0].januaryFirstBirthday = jan1;
    assert.equal(complete(saved(s), slice("US-CT")).bar.tax.status, "complete");
  }
  // Age 51 on Dec 31, 2026 was 50 on Dec 31, 2025 (>= 50): surviving spouse could qualify.
  s.filingUnit.adults[0].age = 51;
  s.filingUnit.adults[0].januaryFirstBirthday = false;
  s.filingUnit.ctRenterGrant = 0;
  assertGap(s, /annualPropertyBill/);

  // Personal (non-launch) scenario at age 35 still requires the net bill.
  const personal = grossLaunchScenario("US-CT", "single");
  delete personal.seniorResidence;
  assertGap(personal, /annualPropertyBill/);

  // Joint return checks both spouses regardless of adult order.
  const joint = grossLaunchScenario("US-CT", "mfj-two-children");
  joint.filingUnit.ctRenterGrant = 0;
  joint.filingUnit.adults[1].age = 51;
  assertGap(joint, /annualPropertyBill/);
  joint.filingUnit.adults.reverse();
  assertGap(joint, /annualPropertyBill/);
});

test("US-CT working-age launch gross bill is superseded by retirement, disability, prior grant or zero wages", () => {
  const cases: ((s: UsScenario) => void)[] = [
    s => {
      s.filingUnit.adults[0].annualQualifyingPension = 100;
      s.filingUnit.adults[0].ctPension = "ordinary";
    },
    s => {
      s.filingUnit.ctRenterGrant = 0;
      s.filingUnit.adults[0].socialSecurityBenefits = { gross: 1000, taxable: 0, nontaxable: 1000 };
    },
    s => {
      s.filingUnit.ctRenterGrant = 0;
      s.filingUnit.adults[0].annualQualifyingPension = 100;
      s.filingUnit.adults[0].ctPension = "ordinary";
      s.filingUnit.adults[0].disabilityLine1h = 100;
      s.filingUnit.adults[0].disabilityPayrollExempt = true;
    },
    s => {
      s.filingUnit.ctRenterGrant = 0;
      s.filingUnit.adults[0].legallyBlind = true;
    },
    s => {
      s.filingUnit.ctRenterGrant = 100;
    },
    s => {
      s.filingUnit.adults[0].grossAnnualWages = 0;
    },
  ];
  for (const mutate of cases) {
    const s = grossLaunchScenario("US-CT", "single");
    mutate(s);
    assertGap(s, /annualPropertyBill/);
  }

  // Zero wages on second spouse in either order also supersedes the wage preset.
  const joint = grossLaunchScenario("US-CT", "mfj-two-children");
  joint.filingUnit.adults[1].grossAnnualWages = 0;
  assertGap(joint, /annualPropertyBill/);
  joint.filingUnit.adults.reverse();
  assertGap(joint, /annualPropertyBill/);
});

test("US-CT high-income working-age launch owner keeps tooltip assumption even when Schedule 3 phases out", () => {
  const s = grossLaunchScenario("US-CT", "single-high-itemizing");
  const { bar, credit } = complete(saved(s), slice("US-CT"));
  assert.equal(credit("ct-property-tax-credit"), 0);
  const stateLine = bar.tax.lines.find(l => l.id === "state-income");
  assert.ok(stateLine && "assumption" in stateLine && stateLine.assumption);
  assert.match(stateLine.assumption, /Connecticut disability, surviving-spouse or local property tax relief/);
});

test("US-CT data-driven relief parameter controls Schedule 3 base and standalone filed rejects gross bill", () => {
  const s = grossLaunchScenario("US-CT", "single");
  const custom = structuredClone(slice("US-CT"));
  const housing = custom.jurisdictions[0].housingCredits;
  assert.equal(housing.status, "available");
  const rule = housing.programs.find(p => p.id === "ct-property-tax-credit");
  assert.ok(rule);
  const datum = rule.params["working-age-launch-gross-bill-relief"];
  assert.ok(datum && typeof datum === "object" && "status" in datum && datum.status === "available");
  // $6,000 - $5,900 = $100 eligible; 15% phaseout -> 100 - round(15) = $85.
  datum.value = 5900;
  assert.equal(complete(s, custom).credit("ct-property-tax-credit"), 85);

  // Standalone filed credit path with propertyReliefAlreadyIncluded: false still requires net bill.
  const normal = complete(s, slice("US-CT"));
  const { quantities } = calculateHousehold(s, slice("US-CT"));
  assert.equal(quantities.workers.status, "complete");
  const filedInput = {
    data: slice("US-CT").jurisdictions[0],
    quantities,
    workers: quantities.workers.value,
    filingUnit: s.filingUnit,
    jurisdictionInputs: { ...normal.bar.inputs, propertyReliefAlreadyIncluded: false },
    elections: normal.income.elections,
    pass: "final" as const,
    federal: { pass: "final" as const, lines: normal.income.federal },
    base: normal.income.stateReturn.bases[0],
    federalTaxSubtraction: 0,
  };
  const schedule = calculateStateSchedule(filedInput);
  assert.equal(schedule.status, "complete");
  const filed = calculateCredits({ ...filedInput, schedule: schedule.value });
  assert.equal(filed.status, "incomplete");
  assert.ok(filed.gaps.some(g => g.path === "annualPropertyBill"));
});

test("US-WI working-age launch gross bill respects attained age 62 cutoff and personal guard", () => {
  const s = grossLaunchScenario("US-WI", "single");
  // Age 61 without Jan 1 birthday has attained age 61 (< 62 unearned-eligibility-age).
  s.filingUnit.adults[0].age = 61;
  s.filingUnit.adults[0].januaryFirstBirthday = false;
  assert.equal(complete(saved(s), slice("US-WI")).bar.tax.status, "complete");

  // Age 61 with Jan 1 birthday has attained age 62 (>= 62): requires net assessment.
  s.filingUnit.adults[0].januaryFirstBirthday = true;
  assertGap(s, /annualPropertyBill/, true);

  // Age 62 without Jan 1 birthday also requires net assessment.
  s.filingUnit.adults[0].age = 62;
  s.filingUnit.adults[0].januaryFirstBirthday = false;
  assertGap(s, /annualPropertyBill/, true);

  // Personal (non-launch) scenario at age 40 still requires net assessment.
  const personal = grossLaunchScenario("US-WI", "single");
  delete personal.seniorResidence;
  personal.filingUnit.adults[0].age = 40;
  assertGap(personal, /annualPropertyBill/, true);

  // Joint return checks both spouses regardless of adult order.
  const joint = grossLaunchScenario("US-WI", "mfj-two-children");
  joint.filingUnit.adults[1].age = 62;
  assertGap(joint, /annualPropertyBill/, true);
  joint.filingUnit.adults.reverse();
  assertGap(joint, /annualPropertyBill/, true);
});

test("US-WI working-age launch gross bill is superseded by retirement, disability, zero wages or Schedule H eligibility", () => {
  const cases: ((s: UsScenario) => void)[] = [
    s => {
      s.filingUnit.adults[0].annualQualifyingPension = 100;
      s.filingUnit.adults[0].wiPension = "ordinary";
    },
    s => {
      s.filingUnit.adults[0].socialSecurityBenefits = { gross: 1000, taxable: 0, nontaxable: 1000 };
    },
    s => {
      s.filingUnit.adults[0].annualQualifyingPension = 100;
      s.filingUnit.adults[0].wiPension = "ordinary";
      s.filingUnit.adults[0].disabilityLine1h = 100;
      s.filingUnit.adults[0].disabilityPayrollExempt = true;
    },
    s => {
      s.filingUnit.adults[0].legallyBlind = true;
    },
    s => {
      s.filingUnit.wiHomesteadDisabled = true;
    },
    s => {
      s.filingUnit.adults[0].grossAnnualWages = 0;
    },
  ];
  for (const mutate of cases) {
    const s = grossLaunchScenario("US-WI", "single");
    mutate(s);
    assertGap(s, /annualPropertyBill/, true);
  }

  // Zero wages on second spouse in either order also supersedes the wage preset.
  const joint = grossLaunchScenario("US-WI", "mfj-two-children");
  joint.filingUnit.adults[1].grossAnnualWages = 0;
  assertGap(joint, /annualPropertyBill/, true);
  joint.filingUnit.adults.reverse();
  assertGap(joint, /annualPropertyBill/, true);

  // Low-income working-age launch owner below WI Schedule H $24,680 ceiling cannot claim H on a gross bill.
  const lowIncome = grossLaunchScenario("US-WI", "single-eitc");
  lowIncome.filingUnit.wiAdditionalHomesteadIncome = 0;
  assertGap(lowIncome, /annualPropertyBill/);

  // A small gross bill (<= $15 materiality) on the same low-income owner still completes without an unneeded gap.
  assert.ok(lowIncome.homeOverrides);
  lowIncome.homeOverrides.annualPropertyBill = 10;
  assert.equal(complete(saved(lowIncome), slice("US-WI")).bar.tax.status, "complete");
});

test("US-WI data-driven relief parameter controls school credit and standalone filed rejects gross Schedule H bill", () => {
  const s = grossLaunchScenario("US-WI", "single");
  const custom = structuredClone(slice("US-WI"));
  const housing = custom.jurisdictions[0].housingCredits;
  assert.equal(housing.status, "available");
  const rule = housing.programs.find(p => p.id === "wi-school-property-credit");
  assert.ok(rule);
  const datum = rule.params["working-age-launch-gross-bill-relief"];
  assert.ok(datum && typeof datum === "object" && "status" in datum && datum.status === "available");
  // $6,000 - $5,000 = $1,000 -> owner table $1,000-$1,025 band pays $122.
  datum.value = 5000;
  assert.equal(complete(s, custom).credit("wi-school-property-credit"), 122);
  // Explicit wiPropertyTaxPaid overrides the assessment for Form 1 line 17b.
  assert.ok(s.homeOverrides);
  s.homeOverrides.wiPropertyTaxPaid = 2500;
  assert.equal(complete(s, custom).credit("wi-school-property-credit"), 300);

  // Standalone filed credit path with Schedule H eligibility and gross bill still requires net assessment.
  const low = grossLaunchScenario("US-WI", "single-eitc");
  low.filingUnit.wiAdditionalHomesteadIncome = 0;
  assert.ok(low.homeOverrides);
  low.homeOverrides.propertyReliefAlreadyIncluded = true;
  const baseline = complete(low, slice("US-WI"));
  const { quantities } = calculateHousehold(low, slice("US-WI"));
  assert.equal(quantities.workers.status, "complete");
  const filedInput = {
    data: slice("US-WI").jurisdictions[0],
    quantities,
    workers: quantities.workers.value,
    filingUnit: low.filingUnit,
    jurisdictionInputs: { ...baseline.bar.inputs, propertyReliefAlreadyIncluded: false },
    elections: baseline.income.elections,
    pass: "final" as const,
    federal: { pass: "final" as const, lines: baseline.income.federal },
    base: baseline.income.stateReturn.bases[0],
    federalTaxSubtraction: 0,
  };
  const schedule = calculateStateSchedule(filedInput);
  assert.equal(schedule.status, "complete");
  const filed = calculateCredits({ ...filedInput, schedule: schedule.value });
  assert.equal(filed.status, "incomplete");
  assert.ok(filed.gaps.some(g => g.path === "annualPropertyBill"));
});
