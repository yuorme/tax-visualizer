// Targeted tests for #731: Mississippi Head of Family ordinary-unmarried federal HoH assumption.
// Expectations come from cached Miss. Code Ann. § 27-7-21 (p731-ms-27-7-21.txt) and Form 80-100 (p4-sc-ms-return.txt);
// worked calculations are in docs/verification/2026/us/p731-ms-hoh.md.
import assert from "node:assert/strict";
import test from "node:test";
import { calculateHousehold, type HouseholdJurisdictionResult } from "../../../src/us/engine/household.ts";
import { calculateStateBase, stateBaseCandidates } from "../../../src/us/engine/state/base/index.ts";
import { checkJurisdiction, profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { complete as completeBase, inputFor, data as scData } from "../p6a-sc/helpers.ts";
import { child, complete, type Dependent, household, incomplete, year } from "../p414-south-central/production.ts";
import golden from "./golden.json" with { type: "json" };

const baseOptions = { federalData: year.federal };
const launch = loadProfiles(2026);
const msColumn = year.jurisdictions.find(j => j.jurisdiction === "US-MS");
assert.ok(msColumn);
const msData = msColumn;

function msStateInput(params: Omit<Parameters<typeof inputFor>[0], "jurisdiction">) {
  return { ...inputFor({ jurisdiction: "US-MS", ...params }), data: msData };
}

interface DirectCase {
  id: string;
  wages: number;
  status: "single" | "head-of-household";
  gifts?: number;
  dependents: (Partial<Dependent> & { age: number })[];
  expected: {
    filingStatus: "single" | "head-of-household";
    deduction: number;
    exemptions: number;
    taxableIncome: number;
    stateTax: number;
  };
}

for (const c of golden.direct as DirectCase[]) {
  test(`#731 Mississippi direct household and state base: ${c.id}`, () => {
    const dependents = c.dependents.map((dep, i) => child(dep.age, { id: `dep-${i}`, ...dep }));
    const scenario = household("US-MS", {
      status: c.status,
      wages: [c.wages],
      dependents,
      entries: {
        annualTaxableSpending: 0,
        annualMiles: 0,
        annualCharitableGifts: c.gifts ?? 0,
      },
    });
    const full = complete(scenario);
    const [base] = full.income.stateReturn.bases;
    assert.equal(base.filingStatus, c.expected.filingStatus);
    assert.equal(base.deduction, c.expected.deduction);
    assert.equal(base.exemptions, c.expected.exemptions);
    assert.equal(base.taxableIncome, c.expected.taxableIncome);
    assert.equal(full.tax("state-income"), c.expected.stateTax);

    // Also verify the standalone state-base stage and candidate generator directly.
    const stateInput = msStateInput({
      wages: [c.wages],
      status: c.status,
      gifts: c.gifts,
      stateElection: c.gifts ? "itemized" : "standard",
      dependentFacts: dependents,
    });
    const directBases = completeBase(calculateStateBase(stateInput, baseOptions));
    assert.deepEqual(
      [...completeBase(stateBaseCandidates(stateInput, baseOptions))],
      [{ filing: "federal-unit", bases: directBases }],
    );
    assert.equal(directBases.length, 1);
    assert.equal(directBases[0].filingStatus, c.expected.filingStatus);
    assert.equal(directBases[0].deduction, c.expected.deduction);
    assert.equal(directBases[0].exemptions, c.expected.exemptions);
    assert.equal(directBases[0].taxableIncome, c.expected.taxableIncome);
  });
}

test("#731 Mississippi falls back to Single for HoH whose only dependent lived in home under 12 months (0, 6, 7, 11)", () => {
  for (const monthsInHome of [0, 6, 7, 11]) {
    const scenario = household("US-MS", {
      status: "head-of-household",
      wages: [50000],
      dependents: [child(8, { monthsInHome })],
      entries: { annualTaxableSpending: 0, annualMiles: 0 },
    });
    const full = complete(scenario);
    const [base] = full.income.stateReturn.bases;
    assert.equal(base.filingStatus, "single", `monthsInHome=${monthsInHome}`);
    assert.equal(base.deduction, 2300, `monthsInHome=${monthsInHome}`);
    assert.equal(base.exemptions, 7500, `monthsInHome=${monthsInHome}`);
    assert.equal(base.taxableIncome, 40200, `monthsInHome=${monthsInHome}`);
    assert.equal(full.tax("state-income"), 1208, `monthsInHome=${monthsInHome}`);
  }
});

// Tracked at https://github.com/yuorme/tax-visualizer/issues/755 (#755).
test("#731 Mississippi reports a narrow residence gap for HoH when no dependent lived there all year and a newborn is present (#755)", () => {
  // Conditional outcomes above the $15 materiality threshold:
  // - $20,188 wages + 1 newborn: Single = $10,388 taxable ($16 tax) vs. HoH = $7,288 ($0 tax), a $16 difference.
  // - $50,000 wages + 1 newborn: Single = $40,200 taxable ($1,208 tax) vs. HoH = $37,100 ($1,084 tax), a $124 difference.
  // - $50,000 wages + newborn + 6-month age-8 child: Single = $38,700 ($1,148) vs. HoH = $35,600 ($1,024), a $124 difference.
  for (const [label, wages, dependents] of [
    ["age-0 5-month CTC child at $20,188 ($16 diff)", 20188, [child(0, { monthsInHome: 5 })]],
    ["age-0 5-month CTC child at $50,000", 50000, [child(0, { monthsInHome: 5 })]],
    ["age-0 0-month December newborn at $50,000", 50000, [child(0, { monthsInHome: 0 })]],
    ["age-0 11-month newborn at $50,000", 50000, [child(0, { monthsInHome: 11 })]],
    [
      "age-0 5-month ODC-only child at $50,000",
      50000,
      [child(0, { monthsInHome: 5, childTaxCreditQualifyingChild: false, otherDependentCreditEligible: true })],
    ],
    [
      "age-0 5-month newborn plus 6-month age-8 child at $50,000",
      50000,
      [child(0, { id: "newborn", monthsInHome: 5 }), child(8, { id: "older", monthsInHome: 6 })],
    ],
  ] as const) {
    const scenario = household("US-MS", {
      status: "head-of-household",
      wages: [wages],
      dependents: [...dependents],
      entries: { annualTaxableSpending: 0, annualMiles: 0 },
    });
    assert.deepEqual(
      incomplete(scenario, year).map(g => g.path),
      ["filingUnit.mississippiHeadOfFamilyResidence"],
      `${label} (full household)`,
    );

    const stateInput = msStateInput({
      wages: [wages],
      status: "head-of-household",
      dependentFacts: [...dependents],
    });
    for (const result of [calculateStateBase(stateInput, baseOptions), stateBaseCandidates(stateInput, baseOptions)]) {
      assert.equal(result.status, "incomplete", `${label} (state base)`);
      assert.deepEqual(
        result.gaps.map(g => g.path),
        ["filingUnit.mississippiHeadOfFamilyResidence"],
        `${label} (state base)`,
      );
    }
  }

  // Without schedule/credit data (stripped P6a fixture), materiality cannot be proved so the guard fails closed.
  const strippedInput = inputFor({
    jurisdiction: "US-MS",
    wages: [15000],
    status: "head-of-household",
    dependentFacts: [child(0, { monthsInHome: 5 })],
  });
  const strippedResult = calculateStateBase(strippedInput, { federalData: scData.federal });
  assert.equal(strippedResult.status, "incomplete");
  assert.deepEqual(
    strippedResult.gaps.map(g => g.path),
    ["filingUnit.mississippiHeadOfFamilyResidence"],
  );
});

test("#731 Mississippi retains both headOfFamilyMaintenance coverage gaps", () => {
  const singleWithFullYearChild = household("US-MS", {
    status: "single",
    wages: [50000],
    dependents: [child(8, { monthsInHome: 12 })],
  });
  assert.deepEqual(
    incomplete(singleWithFullYearChild, year).map(g => g.path),
    ["filingUnit.headOfFamilyMaintenance"],
  );

  // Separately housed older dependent parent + full-year resident dependent remains gated (#648).
  const hohSeparateParentAndResidentChild = household("US-MS", {
    status: "head-of-household",
    wages: [50000],
    dependents: [child(70, { relationship: "other", monthsInHome: 0 }), child(8, { monthsInHome: 12 })],
  });
  assert.deepEqual(
    incomplete(hohSeparateParentAndResidentChild, year).map(g => g.path),
    ["filingUnit.headOfFamilyMaintenance"],
  );
});

for (const expected of golden.launchProfiles) {
  test(`#731 Mississippi launch profile ${expected.id} completes as home and non-home column in both tenures`, () => {
    const profile = launch.profiles.find(p => p.id === expected.id);
    assert.ok(profile, expected.id);
    for (const tenure of ["owner", "renter"] as const) {
      // As home jurisdiction
      const homeScenario = profileScenario(profile, tenure, "US-MS");
      const homeOut: HouseholdJurisdictionResult = calculateHousehold(homeScenario, {
        ...year,
        jurisdictions: [msColumn],
      }).results[0];
      assert.equal(homeOut.tax.status, "complete", `${expected.id}/${tenure} home`);
      if (homeOut.incomeTax.status !== "complete") assert.fail(JSON.stringify(homeOut.incomeTax.gaps));
      const [base] = homeOut.incomeTax.value.stateReturn.bases;
      assert.equal(base.adjustedGrossIncome, expected.adjustedGrossIncome);
      assert.equal(base.filingStatus, expected.filingStatus);
      assert.equal(base.deduction, expected.deduction);
      assert.equal(base.exemptions, expected.exemptions);
      assert.equal(base.taxableIncome, expected.taxableIncome);
      assert.equal(homeOut.tax.lines.find(l => l.id === "state-income")?.amount, expected.stateTax);

      // As non-home comparison column beside US-MN
      const columnScenario = profileScenario(profile, tenure, "US-MN");
      const mnColumn = year.jurisdictions.find(j => j.jurisdiction === "US-MN");
      assert.ok(mnColumn);
      const colOut: HouseholdJurisdictionResult = calculateHousehold(columnScenario, {
        ...year,
        jurisdictions: [mnColumn, msColumn],
      }).results[1];
      assert.equal(colOut.tax.status, "complete", `${expected.id}/${tenure} column`);
      if (colOut.incomeTax.status !== "complete") assert.fail(JSON.stringify(colOut.incomeTax.gaps));
      assert.equal(colOut.incomeTax.value.stateReturn.bases[0].filingStatus, expected.filingStatus);
      assert.equal(colOut.tax.lines.find(l => l.id === "state-income")?.amount, expected.stateTax);
    }
  });
}

test("#731 US-MS publication check emits no filingUnit.mississippiMaritalStatus finding", () => {
  const check = checkJurisdiction(year, launch, "US-MS");
  const maritalFindings = check.findings.filter(f => f.path === "filingUnit.mississippiMaritalStatus");
  assert.deepEqual(maritalFindings, []);
  const hohFindings = check.findings.filter(
    f => f.profile === "hoh-one-child" || f.profile === "hoh-eitc-two-children",
  );
  assert.deepEqual(hohFindings, []);
});
