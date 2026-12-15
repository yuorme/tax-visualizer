import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { deriveDriving } from "../../../scripts/us/derive/driving.ts";
import { deriveHousing } from "../../../scripts/us/derive/housing.ts";
import { deriveIrsSpending } from "../../../scripts/us/derive/irs-spending.ts";
import { deriveLocalIncome } from "../../../scripts/us/derive/local-income.ts";
import { readPinned } from "../../../scripts/us/derive/shared.ts";
import { changeHome, parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import type { StateIncomeTax } from "../../../src/us/contracts/stages.ts";
import type { Parameter, ProgramSet } from "../../../src/us/data/schema.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { pilotAmount as amount, pilotPrograms as programs } from "../p4-fed/pilot-parameters.ts";
import references from "../p4-ne/reference-values.json" with { type: "json" };
import { inputFor as baseInput, complete as covered } from "../p6a-ne/helpers.ts";
import { type Fixture as CreditProbe, input as creditInput, entry } from "../p6c-sc/helpers.ts";
import { moved } from "../p414-south-central/production.ts";
import golden from "./golden-batch3.json" with { type: "json" };
import imports from "./imports-batch3.json" with { type: "json" };
import {
  child,
  column,
  forState,
  incomplete,
  household as makeHousehold,
  near,
  schedule,
  stateResult,
  verifyHousehold,
  year,
} from "./production.ts";

// These isolated nonmilitary fixtures claim no veteran credit.
function household(...args: Parameters<typeof makeHousehold>) {
  const s = makeHousehold(...args);
  for (const adult of s.filingUnit.adults) adult.vtVeteran = false;
  return s;
}

const home = "US-VT";
const vt = references.VT;
const packetKinds = ["driving", "housing", "irs-spending", "local-income"] as const;
const calculateCredit = createStateCreditCalculator({ federalData: year.federal });
const ownerCredit = "vt-owner-property-credit";
const renterCredit = "vt-renter-credit";
const childCredit = "vt-child-credit";
const eitc = "vt-earned-income";
const charity = "vt-general-charitable-credit";
const data = forState(home);

interface Pin {
  path: string;
  sha256: string;
  productionSha256?: string;
  change?: string;
}

test("Northeast batch 3 pins every Vermont collector import and the exact reviewed-change list", () => {
  const root = new URL("../../../", import.meta.url);
  assert.equal(imports.commit, "d6f9e0bbd0a8decc6c670a737664cc1d5de655f5");
  assert.deepEqual(imports.jurisdictions, ["VT"]);
  assert.equal(imports.files.length, 44);
  const paths = new Set<string>();
  const changed: string[] = [];
  for (const file of imports.files as Pin[]) {
    assert.match(file.sha256, /^[a-f0-9]{64}$/);
    assert.equal(file.productionSha256 === undefined, file.change === undefined, file.path);
    assert.ok(!paths.has(file.path), file.path);
    const actual = createHash("sha256")
      .update(readFileSync(new URL(file.path, root)))
      .digest("hex");
    assert.equal(actual, file.productionSha256 ?? file.sha256, file.path);
    if (actual !== file.sha256) {
      assert.equal(
        file.change,
        "#602 review and #609 Vermont housing inputs and instructions and https://github.com/yuorme/tax-visualizer/issues/669 (dependent-care worksheets) and #838 senior returns",
        file.path,
      );
      changed.push(file.path);
    }
    paths.add(file.path);
  }
  assert.deepEqual(changed, ["data/us/2026/northeast/VT.yaml"]);
  assert.ok(paths.has("tests/us/p4-ne/VT-renter.test.ts"));
  for (const kind of packetKinds) assert.ok(paths.has(`tests/us/p4-ne/packets/VT-${kind}.json`));
});

test("VT collector packets reproduce production defaults", () => {
  const state = column(home);
  const packet = (kind: (typeof packetKinds)[number]) =>
    readPinned(fileURLToPath(new URL(`../p4-ne/packets/VT-${kind}.json`, import.meta.url)));
  const { gasoline: _gasoline, ...driving } = state.driving;
  assert.deepEqual(deriveHousing(packet("housing")).housing, state.housing);
  assert.deepEqual(deriveDriving(packet("driving")).driving, driving);
  assert.deepEqual(deriveIrsSpending(packet("irs-spending")).sales.spending, state.sales.spending);
  assert.deepEqual(deriveLocalIncome(packet("local-income")).localIncome, state.localIncome);
});

test("VT moved P8b renting family pins every tax line", () => {
  verifyHousehold(home, "tx-renting-family", golden.VT["tx-renting-family"]);
});

function assertDeferredGap(state: StateIncomeTax, path: string) {
  const claim = state.refundableCredits.find(credit => credit.programId === ownerCredit)?.deferredPropertyBill;
  assert.equal(claim?.fiscalYear, 2028);
  assert.equal(claim.entitlement.status, "incomplete");
  assert.deepEqual(
    claim.entitlement.gaps.map(gap => gap.path),
    [path],
  );
  assert.equal(state.returnLines[`credit:${ownerCredit}:entitlement`], undefined);
  assert.equal(state.returnLines[`credit:${ownerCredit}:applied`], 0);
}

test("VT moved P8b owner prices the current year with a gap on the following bill", () => {
  const expected = golden.VT["ny-owner"];
  const { bar, income } = stateResult(moved("ny-owner", home), data);
  assertDeferredGap(income.stateTaxes[0], expected.gap);
  assert.deepEqual(bar.tax.lines.map(line => line.id).sort(), Object.keys(expected.lines).sort());
  for (const [id, value] of Object.entries(expected.lines)) {
    near(bar.tax.lines.find(line => line.id === id)?.amount, value, id);
  }
  near(bar.tax.netYearlyTax, expected.netYearlyTax, "VT owner current-year total");
  near(bar.tax.knownTaxSubtotal, expected.netYearlyTax, "VT owner known subtotal");
});

function ownerClaim(c: (typeof golden.homesteadClaims)[number]) {
  return household(home, {
    tenure: "owner",
    wages: [c.wages],
    overrides: {
      annualPropertyBill: (c.listed * (c.education + c.municipal)) / 100,
      propertyReliefAlreadyIncluded: false,
      vtHomestead: {
        listedHousesiteValue: c.listed,
        commonLevelOfAppraisal: c.cla,
        educationRatePercent: c.education,
        municipalRatePercent: c.municipal,
        incomeSpendingAdjustment: c.adjustment,
      },
    },
  });
}

test("VT moved P8b homeowner with the review's town facts completes the income election", () => {
  const owner = moved("ny-owner", home);
  const result = stateResult({
    ...owner,
    homeOverrides: {
      home,
      year: owner.year,
      vtHomestead: {
        listedHousesiteValue: 225000,
        commonLevelOfAppraisal: 1,
        educationRatePercent: 2,
        municipalRatePercent: 0.4,
        incomeSpendingAdjustment: 1.25,
      },
    },
  });
  const expected = golden.nyOwnerWithTownInputs;
  assert.equal(result.line(`credit:${ownerCredit}:entitlement`), expected.award);
  assert.equal(result.tax("state-income"), expected.stateTax);
  assert.equal(result.tax("federal-income"), expected.federalTax);
  near(result.bar.tax.netYearlyTax, expected.netYearlyTax, "ranked total");
});

for (const c of golden.homesteadClaims) {
  test(`VT homestead claim: ${c.case}`, () => {
    assert.equal(stateResult(ownerClaim(c)).line(`credit:${ownerCredit}:entitlement`), c.award);
  });
}

for (const c of golden.subsidizedClaims) {
  test(`VT tenant-paid annual rent: ${c.case}`, () => {
    const renter = household(home, {
      wages: [c.wages],
      dependents: c.shared
        ? [
            child(25, {
              eitcQualifyingChild: false,
              childTaxCreditQualifyingChild: false,
              otherDependentCreditEligible: false,
            }),
          ]
        : [],
      entries: { qualifyingRentMonths: c.months },
      overrides: { vtAnnualUnitNetRent: c.rent },
    });
    near(stateResult({ ...renter, housingSubsidyStatus: "subsidized" }).credit(renterCredit), c.award, c.case);
  });
}

test("VT shared subsidized tenant's monthly payment requires the LRC-140 unit total", () => {
  const c = golden.sharedMonthlyRent;
  const roommate = child(25, {
    eitcQualifyingChild: false,
    childTaxCreditQualifyingChild: false,
    otherDependentCreditEligible: false,
  });
  const scenario = household(home, {
    wages: [10000],
    dependents: [roommate],
    entries: { monthlyQualifyingRent: c.monthlyQualifyingRent, qualifyingRentMonths: 12 },
  });
  const renter = { ...scenario, housingSubsidyStatus: "subsidized" as const };
  assert.deepEqual(
    incomplete(renter, data).map(gap => gap.path),
    [c.unitRentGap],
  );
  const homeOverrides = { home, year: renter.year, vtAnnualUnitNetRent: c.annualUnitNetRent } as const;
  assert.equal(stateResult({ ...renter, homeOverrides }).credit(renterCredit), c.award);
});

test("VT municipal relief is positive through $50,000 of household income", () => {
  const owner = ownerClaim({ ...golden.homesteadClaims[0], listed: 100000, education: 1, municipal: 3 });
  const overrides = owner.homeOverrides;
  assert.ok(overrides?.vtHomestead);
  for (const { householdIncomeLineZ, award } of golden.municipalCutoff) {
    const homeOverrides: UsScenario["homeOverrides"] = {
      ...overrides,
      vtHomestead: { ...overrides.vtHomestead, householdIncomeLineZ },
    };
    assert.equal(stateResult({ ...owner, homeOverrides }).line(`credit:${ownerCredit}:entitlement`), award);
  }
});

test("VT HI-144 line z includes the co-resident's income and accepts a confirmed zero contribution", () => {
  const scenario = ownerClaim(golden.homesteadClaims[0]);
  const overrides = scenario.homeOverrides;
  assert.ok(overrides?.vtHomestead);
  const member = child(25, {
    eitcQualifyingChild: false,
    childTaxCreditQualifyingChild: false,
    otherDependentCreditEligible: false,
  });
  const owner = { ...scenario, filingUnit: { ...scenario.filingUnit, dependents: [member] } };
  assertDeferredGap(stateResult(owner, data).income.stateTaxes[0], "vtHomestead.householdIncomeLineZ");
  for (const { householdIncomeLineZ, award } of golden.ownerWithCoResident) {
    const homeOverrides: UsScenario["homeOverrides"] = {
      ...overrides,
      vtHomestead: { ...overrides.vtHomestead, householdIncomeLineZ },
    };
    assert.equal(stateResult({ ...owner, homeOverrides }).line(`credit:${ownerCredit}:entitlement`), award);
  }
  const absent = { ...member, monthsInHome: 0 };
  assert.equal(
    stateResult({ ...owner, filingUnit: { ...owner.filingUnit, dependents: [absent] } }).line(
      `credit:${ownerCredit}:entitlement`,
    ),
    2191.25,
  );
});

test("VT HI-144 line p excludes FICA on traditional 401(k) deferrals", () => {
  const { wages, traditional401k, award } = golden.ownerWithDeferral;
  const owner = household(home, {
    tenure: "owner",
    wages: [wages],
    traditional401k,
    overrides: ownerClaim(golden.homesteadClaims[0]).homeOverrides,
  });
  assert.equal(stateResult(owner).line(`credit:${ownerCredit}:entitlement`), award);
});

test("VT rejects a spending adjustment below the section 5401 floor", () => {
  const owner = ownerClaim(golden.homesteadClaims[0]);
  const overrides = owner.homeOverrides;
  assert.ok(overrides?.vtHomestead);
  for (const incomeSpendingAdjustment of [0.5, 0.9999]) {
    assert.throws(() =>
      parseScenario({
        ...owner,
        homeOverrides: { ...overrides, vtHomestead: { ...overrides.vtHomestead, incomeSpendingAdjustment } },
      }),
    );
  }
});

test("VT home and year overrides preserve the gaps for absent and partial facts", () => {
  const owner = ownerClaim(golden.homesteadClaims[0]);
  const overrides = owner.homeOverrides;
  assert.ok(overrides?.vtHomestead);
  for (const key of Object.keys(overrides.vtHomestead)) {
    const partial: NonNullable<UsScenario["homeOverrides"]>["vtHomestead"] = {
      ...overrides.vtHomestead,
      [key]: undefined,
    };
    const result = stateResult({ ...owner, homeOverrides: { ...overrides, vtHomestead: partial } }, data);
    assertDeferredGap(result.income.stateTaxes[0], ownerCredit);
  }
  assert.equal(
    stateResult({ ...owner, homeOverrides: { ...overrides, propertyReliefAlreadyIncluded: true } }).line(
      `credit:${ownerCredit}:entitlement`,
    ),
    golden.homesteadClaims[0].award,
  );
  assert.equal(changeHome(changeHome(owner, "US-NH"), home).homeOverrides, undefined);
  for (const invalid of [
    { ...overrides, year: 2025 },
    { ...overrides, vtHomestead: { commonLevelOfAppraisal: 0 } },
    { ...overrides, vtHomestead: { municipalRatePercent: -1 } },
    { ...overrides, vtAnnualUnitNetRent: -1 },
  ])
    assert.throws(() => parseScenario({ ...owner, homeOverrides: invalid }));
  assert.throws(() => parseScenario({ ...owner, home: "US-NH", homeOverrides: { ...overrides, home: "US-NH" } }));
  const renter = { ...household(home, { wages: [10000] }), housingSubsidyStatus: "subsidized" as const };
  assert.ok(incomplete(renter, data).some(gap => gap.path === "jurisdictionInputs.annualQualifyingRent"));
  const legacy = { ...renter, household: { ...renter.household, monthlyQualifyingRent: 500 } };
  assert.equal(stateResult(legacy).credit(renterCredit), 750);
  assert.equal(
    stateResult({ ...legacy, homeOverrides: { home, year: 2026, vtAnnualUnitNetRent: 0 } }).credit(renterCredit),
    0,
  );
});

test("VT household income boundaries select education alternatives and municipal bands", () => {
  // $100,000 housesite at 1% for each levy, with a 1.25 spending adjustment.
  const parcel = { ...golden.homesteadClaims[0], listed: 100000, education: 1, municipal: 1 };
  const joint = household(home, {
    tenure: "owner",
    wages: [10, 16990],
    status: "married-filing-jointly",
    overrides: ownerClaim(parcel).homeOverrides,
  });
  // HI-144 p: $1,054 + $246.50 -> $1,301, even when binary payroll arithmetic sums just below the tie.
  assert.equal(stateResult(joint).line(`credit:${ownerCredit}:entitlement`), 1293.55);
  for (const [wages, expected] of [
    [10827, 1800.02],
    [10828, 1550],
    [10829, 1549.96],
    [27070, 875.05],
    [27071, 750],
    [27072, 749.95],
    [50892, 150],
    [50893, 150],
    [50894, 150],
    [54141, 150],
    [54142, 150],
    [54143, 0],
  ])
    assert.equal(
      stateResult(ownerClaim({ ...parcel, wages })).line(`credit:${ownerCredit}:entitlement`),
      expected,
      String(wages),
    );
  const large = { ...parcel, listed: 450000, education: 2 };
  for (const [wages, expected] of [
    [97454, 5750.03],
    [97455, 2250],
    [97456, 2249.98],
    [118138, 1772.5],
    [118139, 0],
  ]) {
    assert.equal(
      stateResult(ownerClaim({ ...large, wages })).line(`credit:${ownerCredit}:entitlement`),
      expected,
      String(wages),
    );
  }
});

for (const [status, wages, dependents, annualMortgageInterest] of [
  ["single", [120002], [], 20106],
  ["married-filing-jointly", [55000, 40000], [child(8)], 28385],
] as const) {
  test(`VT ${status} owner uses the whole-dollar state return in federal Schedule A`, () => {
    const scenario = household(home, {
      status,
      wages: [...wages],
      dependents: [...dependents],
      tenure: "owner",
      entries: { annualMortgageInterest },
      overrides: { annualPropertyBill: 5000, propertyReliefAlreadyIncluded: true },
    });
    const { bar, income, tax } = stateResult(scenario);
    assert.deepEqual(bar.selectedElections, {
      status: "complete",
      value: { federal: "itemized-income-tax", state: "standard" },
    });
    const expected = golden.reviewOwners[status];
    assert.deepEqual(
      {
        stateTaxable: income.stateReturn.bases.map(base => base.taxableIncome),
        payment: income.estimatedStateLocalIncomeTaxPaid.value,
        federalTaxable: income.federal.taxableIncome,
        federalTax: tax("federal-income"),
        stateTax: tax("state-income"),
      },
      expected.income,
    );
    near(bar.tax.netYearlyTax, expected.netYearlyTax, "yearly tax");
  });
}

function params(set: ProgramSet, id: string) {
  const program = programs(set).find(program => program.id === id);
  assert.ok(program, id);
  return program.params;
}

function rows(parameter: Parameter | undefined) {
  assert.ok(Array.isArray(parameter));
  return parameter.map(row => {
    assert.ok(row && typeof row === "object" && "fields" in row);
    return row.fields;
  });
}

function housingParams(id: string, fixture = data) {
  return params(column(home, fixture).housingCredits, id);
}

function taxParams(id: string, fixture = data) {
  return params(column(home, fixture).incomeTax.credits, id);
}

function baseParams(id: string, fixture = data) {
  return params(column(home, fixture).incomeTax.base, id);
}

function scheduleParams(status: keyof typeof vt.schedules, fixture = data) {
  return params(column(home, fixture).incomeTax.schedule, `vt-schedule-${status}`);
}

function adjacent(boundary: number) {
  return [boundary - 1, boundary, boundary + 1];
}

function checkSources(...ids: string[]) {
  for (const id of ids) assert.ok(data.sources[id], id);
}

type Status = keyof typeof vt.schedules;
const statuses = Object.keys(vt.schedules) as Status[];

function checkBrackets(status: Status, fixture = data) {
  const bands = [[0, 0], ...vt.schedules[status]];
  for (const [index, [floor, opening]] of bands.entries()) {
    const rate = vt.marginalRatePercent[index] / 100;
    const upper = bands[index + 1]?.[0] ?? 400000;
    for (const taxable of [floor + 1, upper - 1, upper]) {
      assert.equal(
        schedule(home, status, taxable, Math.max(taxable, 160000), fixture).scheduleTax,
        Math.round(opening + (taxable - floor) * rate),
        `${status} at ${taxable}`,
      );
    }
  }
}

test("VT rounds all four IN-114 schedules and hands off at the next whole dollar", () => {
  checkSources(vt.scheduleSource, ...vt.topWageRate.sources);
  for (const status of statuses) {
    assert.equal(amount(scheduleParams(status)["top-wage-rate"]), vt.topWageRate.ratePercent);
    assert.equal(schedule(home, status, 0).scheduleTax, 0);
    checkBrackets(status);
  }
});

function checkMinimumTax(fixture = data) {
  for (const [agi, tax] of [
    [149999, 337],
    [150000, 337],
    [150001, 4500],
    [150050, 4502],
  ]) {
    assert.equal(schedule(home, "single", 10000, agi, fixture).taxBeforeCredits, tax, `minimum tax at ${agi}`);
  }
  assert.equal(schedule(home, "single", 74999, 150001, fixture).scheduleTax, 3300, "minimum compares to the schedule");
  assert.equal(schedule(home, "single", 160000, 160000, fixture).taxBeforeCredits, 9282, "regular tax exceeds minimum");
}

test("VT minimum tax uses federal AGI above $150,000 and compares with the regular schedule", () => {
  checkSources(vt.formSource);
  checkMinimumTax();
});

function checkResidentTable(fixture = data) {
  for (const [taxable, expected] of [
    [99, 0],
    [100, 5],
    [101, 5],
    [199, 5],
    [200, 8],
    [20000, 672],
    [50800, 1707],
    [74999, 3297],
    [75000, 3301],
    [75001, 3301],
  ]) {
    assert.equal(schedule(home, "single", taxable, taxable, fixture).scheduleTax, expected, `single at ${taxable}`);
  }
  for (const [taxable, expected] of [
    [63099, 2112],
    [63100, 2116],
    [63101, 2116],
  ]) {
    assert.equal(
      schedule(home, "married-filing-jointly", taxable, taxable, fixture).scheduleTax,
      expected,
      `joint at ${taxable}`,
    );
  }
}

test("VT resident table uses exclusive $100 rows below $75,000 and switches to the rounded schedule", () => {
  checkSources(vt.formSource, vt.scheduleSource);
  checkResidentTable();
});

function base(options: Omit<Parameters<typeof baseInput>[0], "jurisdiction">, fixture = data) {
  const input = baseInput({ ...options, jurisdiction: home });
  const [result] = covered(
    calculateStateBase({ ...input, data: column(home, fixture) }, { federalData: data.federal }),
  );
  return result;
}

function checkAllowances(fixture = data) {
  for (const status of ["single", "head-of-household", "married-filing-jointly"] as const) {
    const joint = status === "married-filing-jointly";
    const dependents = Number(status === "head-of-household" || joint);
    const exemptions = (1 + Number(joint) + dependents) * vt.base.personalAndDependent;
    const deduction = vt.base.standard[status];
    for (const agi of adjacent(deduction + exemptions)) {
      const result = base({ status, dependents, wages: joint ? [agi, 0] : [agi] }, fixture);
      assert.equal(result.deduction, deduction);
      assert.equal(result.exemptions, exemptions);
      assert.equal(result.taxableIncome, Math.max(0, agi - deduction - exemptions));
    }
  }
  assert.equal(vt.base.standard.single, vt.base.standard["married-filing-separately"]);
  assert.equal(base({ wages: [50000], dependents: 2 }, fixture).exemptions, 16200);
}

test("VT standard deduction and personal and dependent exemptions floor taxable income by status", () => {
  checkSources(vt.baseSource);
  checkAllowances();
});

function checkMedical(fixture = data) {
  for (const rawMedical of adjacent(20750)) {
    const result = base({ wages: [100000], medical: rawMedical, federalElection: "itemized-income-tax" }, fixture);
    assert.equal(result.returnLines.medicalDeduction, Math.max(0, rawMedical - 7500 - 7850 - 5400));
  }
  assert.equal(
    base({ wages: [100000], medical: 37500, federalElection: "itemized-income-tax" }, fixture).returnLines
      .medicalDeduction,
    16750,
  );
  assert.equal(
    base({ wages: [100000], medical: 37500, federalElection: "standard" }, fixture).returnLines.medicalDeduction,
    0,
  );
}

test("VT medical deduction requires federal itemization and subtracts the VT allowances", () => {
  checkSources("p4-ne-fix-vt-medical");
  checkMedical();
});

type Quantities = ReturnType<typeof creditInput>["quantities"];
type CreditFixture = CreditProbe & {
  annualUnitNetRent?: number;
  rentBasis?: Quantities["rentBasis"];
  subsidy?: Quantities["housingSubsidyStatus"];
  reliefIncluded?: boolean;
};
type CreditOptions = Partial<CreditFixture> & Pick<CreditFixture, "income">;

function creditResult(id: string, options: CreditOptions, fixture = data, gifts = 0) {
  const input = creditInput({ id, jurisdiction: home, tax: 2000, expected: {}, net: 0, ...options }, fixture);
  for (const adult of input.filingUnit.adults) adult.vtVeteran = false;
  input.quantities.annualCharitableGifts = entry(gifts, "USD/year");
  input.quantities.housingSubsidyStatus = options.subsidy ?? "unsubsidized";
  input.quantities.rentBasis = options.rentBasis ?? "actual-qualifying-rent";
  input.jurisdictionInputs.propertyReliefAlreadyIncluded = options.reliefIncluded ?? true;
  input.jurisdictionInputs.vtAnnualUnitNetRent = options.annualUnitNetRent;
  return calculateCredit(input);
}

function credit(id: string, options: CreditOptions, fixture = data, gifts = 0) {
  return covered(creditResult(id, options, fixture, gifts)).returnLines[`credit:${id}:applied`];
}

function checkChildCredit(fixture = data) {
  for (const [income, expected] of [
    [124999, 1000],
    [125000, 1000],
    [125001, 980],
    [125999, 980],
    [vt.childExample.adjustedGrossIncome, vt.childExample.creditPerChild],
    [126001, 960],
    [173999, 20],
    [174000, 20],
    [174001, 0],
  ]) {
    assert.equal(credit(childCredit, { income, tax: 0, childAges: [6] }, fixture), expected);
  }
  assert.equal(
    credit(childCredit, { income: 125001, status: "married-filing-jointly", childAges: [1, 6] }, fixture),
    1960,
  );
  for (const age of adjacent(6)) {
    assert.equal(credit(childCredit, { income: 100000, childAges: [age] }, fixture), age <= 6 ? 1000 : 0);
  }
  for (const months of adjacent(6)) {
    assert.equal(
      credit(childCredit, { income: 100000, childAges: [6], childMonths: [months] }, fixture),
      months > 6 ? 1000 : 0,
    );
  }
  assert.equal(credit(childCredit, { income: 100000, childAges: [0], childMonths: [2] }, fixture), 1000);
}

test("VT child credit uses qualifying age, residence and each $1,000 of AGI or fraction", () => {
  checkSources(...vt.childExample.sources);
  checkChildCredit();
});

function checkEitc(fixture = data) {
  const options = { income: 20000, tax: 0 };
  for (const [federalEitc, expected] of [
    [0, 0],
    [74, 28],
    [75, 29],
    [76, 29],
    [1000, 380],
  ]) {
    assert.equal(credit(eitc, { ...options, federalEitc, childAges: [8] }, fixture), expected);
  }
  assert.equal(credit(eitc, { income: 10000, federalEitc: 664, tax: 0 }, fixture), 664);
  assert.equal(
    credit(eitc, { ...options, childAges: [8], eligibleSsn: false, childEligibleSsns: [false] }, fixture),
    1682,
  );
}

test("VT EITC pays the two statutory shares, including the ITIN recomputation", () => {
  checkSources(vt.eitc.source);
  const p = taxParams(eitc);
  assert.equal(amount(p["federal-credit-percent-with-children"]), vt.eitc.withChildren);
  assert.equal(amount(p["federal-credit-percent-without-children"]), vt.eitc.withoutChildren);
  checkEitc();
});

function checkCharity(fixture = data) {
  for (const [gift, expected] of [
    [99, 0],
    [100, 0],
    [101, 0],
    [109, 0],
    [110, 1],
    [111, 1],
    [11999, 595],
    [12000, 595],
    [12001, 595],
    [20000, 595],
  ]) {
    assert.equal(credit(charity, { income: 20000 }, fixture, gift), expected);
  }
  for (const gift of adjacent(20250)) {
    // At $50,000 AGI the federal floor is $250. The state cap limits the final award to $1,000.
    assert.equal(credit(charity, { income: 50000 }, fixture, gift), 1000);
  }
  assert.equal(credit(charity, { income: 20000, tax: 10 }, fixture, 20000), 10);
}

test("VT charitable credit applies the cash-gift floor, ceiling, state cap and liability limit", () => {
  checkCharity();
});

function setAmount(parameter: Parameter | undefined, value: number) {
  assert.ok(parameter && typeof parameter === "object" && "status" in parameter && parameter.status === "available");
  parameter.value = value;
}

function county(name: string, fixture = data) {
  const row = rows(housingParams(renterCredit, fixture)["county-schedule"]).find(row => row.county === name);
  assert.ok(row, name);
  return row;
}

function onlyCounty(name: string, fixture = data) {
  const isolated = structuredClone(fixture);
  const p = housingParams(renterCredit, isolated);
  const row = county(name, isolated);
  p["county-schedule"] = [{ fields: row }];
  setAmount(p["population-total"], amount(row.residents));
  return isolated;
}

function rent(income: number, options: Partial<CreditFixture> = {}, fixture = data) {
  return credit(renterCredit, { income, annualRent: 12000, tenure: "renter", tax: 0, ...options }, fixture);
}

function checkRenterLimits(fixture = data) {
  const addison = onlyCounty("Addison", fixture);
  const [monthly, lower, upper] = vt.renter.addisonOne;
  const full = monthly * 12 * 0.125;
  near(full, 1686, "Addison full award");
  for (const income of [...adjacent(lower), ...adjacent(upper)]) {
    near(
      rent(income, {}, addison),
      full * Math.max(0, Math.min(1, (upper - income) / (upper - lower))),
      `Addison one-person limit at ${income}`,
    );
  }

  // Test both sides of the point where the uncapped phaseout first falls below the statutory cap.
  const chittenden = onlyCounty("Chittenden", fixture);
  const [marketRent, fullThrough, partialThrough] = vt.renter.chittendenThree;
  const options = { childAges: [8, 10] };
  for (const income of [...adjacent(fullThrough), 41978, 41979, 53348, ...adjacent(partialThrough)]) {
    const fraction = Math.max(0, Math.min(1, (partialThrough - income) / (partialThrough - fullThrough)));
    near(
      rent(income, options, chittenden),
      Math.min(3250, marketRent * 12 * 0.125 * fraction),
      `Chittenden three-person calculation at ${income}`,
    );
  }
}

test("VT applies county-specific renter limits and phaseout to full FMR before the cap", () => {
  checkSources(...vt.renter.sources);
  const p = housingParams(renterCredit);
  assert.equal(amount(p["claim-year"]), 2027);
  assert.equal(amount(p["credit-fmr-percent"]), vt.renter.ratePercent);
  assert.equal(amount(p["credit-cap"]), vt.renter.cap);
  const counties = rows(p["county-schedule"]);
  assert.equal(counties.length, 14);
  assert.equal(
    counties.reduce((total, row) => total + amount(row.residents), 0),
    vt.renter.population,
  );
  checkRenterLimits();
});

function checkRenterWeighting(fixture = data) {
  near(
    rent(10000, {}, fixture),
    vt.renter.onePersonFullWeightedNumerator / vt.renter.population,
    "full weighted award",
  );
  assert.equal(Math.round(rent(40000, {}, fixture) * 100), 77748);
  for (const income of adjacent(vt.renter.chittendenOnePersonCeiling)) {
    const options = { subsidy: "subsidized", annualRent: 6000 } as const;
    near(
      rent(income, options, fixture),
      income <= 56745 ? (750 * vt.renter.chittendenPopulation) / vt.renter.population : 0,
      "highest income ceiling",
    );
  }
  assert.equal(rent(59090, {}, fixture), 0);
}

test("VT weights county awards using the June HUD limits, including the highest one-person cutoff", () => {
  checkRenterWeighting();
  const result = creditResult(renterCredit, {
    income: 10000,
    tenure: "renter",
    annualRent: 6000,
    subsidy: "subsidized",
    rentBasis: "acs-gross-rent-proxy",
  });
  assert.equal(result.status, "incomplete");
  assert.ok(result.gaps.some(gap => gap.path === "jurisdictionInputs.annualQualifyingRent"));
});

function checkRenterMonths(fixture = data) {
  const chittenden = onlyCounty("Chittenden", fixture);
  for (const months of adjacent(6)) {
    near(rent(10000, { childAges: [8, 10], months }, chittenden), months < 6 ? 0 : (3250 * months) / 12, "proration");
  }
  assert.equal(rent(10000, { annualRent: 0 }, fixture), 0);
  assert.equal(rent(10000, { subsidy: "subsidized", annualRent: 6000, months: 6 }, fixture), 750);
  assert.equal(rent(10000, { subsidy: "subsidized", annualRent: 30000 }, fixture), 3250);
  assert.equal(
    rent(
      10000,
      { subsidy: "subsidized", annualUnitNetRent: 6000, months: 6, childAges: [21], childrenQualify: false },
      fixture,
    ),
    375,
  );
}

test("VT renter credit respects the rental-month gate, proration, subsidies and co-resident share", () => {
  checkRenterMonths();
});

function checkOwnerGate(fixture = data) {
  for (const income of adjacent(118138)) {
    const result = creditResult(ownerCredit, { income, ownerTax: 4000, reliefIncluded: false }, fixture);
    if (income <= 118138) {
      assertDeferredGap(covered(result), ownerCredit);
    } else {
      const state = covered(result);
      assert.equal(state.returnLines[`credit:${ownerCredit}:entitlement`], 0);
      assert.equal(state.returnLines[`credit:${ownerCredit}:applied`], 0);
    }
  }
  assert.equal(credit(ownerCredit, { income: 105000, ownerTax: 4000 }, fixture), 0);
  assert.equal(credit(ownerCredit, { income: 105000, ownerTax: 0, reliefIncluded: false }, fixture), 0);
  assert.equal(credit(ownerCredit, { income: 105000, tenure: "renter", reliefIncluded: false }, fixture), 0);
}

test("VT HI-144 deducts FICA before the $109,100 limit and exposes the town-facts gap", () => {
  checkOwnerGate();
});

function checkOwnerParameters(fixture = data) {
  const p = housingParams(ownerCredit, fixture);
  for (const [key, expected] of [
    ["claim-year", 2027],
    ["income-limit", vt.owner.incomeLimit],
    ["low-income-ceiling", vt.owner.lowIncomeThrough],
    ["higher-income-start", vt.owner.higherIncomeFrom],
    ["higher-income-value-limit", vt.owner.higherIncomeValueCap],
    ["other-value-limit", vt.owner.otherValueCap],
    ["low-income-value-reduction", vt.owner.lowIncomeValueReduction],
    ["income-percentage-base", vt.owner.incomePercentBase],
    ["education-credit-cap", vt.owner.educationCap],
    ["municipal-credit-cap", vt.owner.municipalCap],
  ] as const)
    assert.equal(amount(p[key]), expected, key);
  for (const [key, expected] of [
    ["education-circuit-bands", vt.owner.educationBands],
    ["municipal-income-bands", vt.owner.municipalBands],
  ] as const) {
    assert.deepEqual(
      rows(p[key]).map(row => [amount(row.from), amount(row.rate)]),
      expected,
    );
  }
}

test("VT retains the statutory homestead and municipal and education circuit-breaker bands", () => {
  checkSources(...vt.owner.sources);
  checkOwnerParameters();
});

test("VT homestead parameters reproduce statutory examples on both sides of the value and income cutoffs", () => {
  // Isolate the statutory components before combining them in the household credit.
  const p = housingParams(ownerCredit);
  const modeledEducationRelief = (income: number, housesite: number, taxRate: number) => {
    const valueLimit = amount(
      p[income < amount(p["higher-income-start"]) ? "other-value-limit" : "higher-income-value-limit"],
    );
    const incomeTax = income * (amount(p["income-percentage-base"]) / 100) * 1.25;
    const incomeRoute = taxRate * Math.min(housesite, valueLimit) - incomeTax;
    const lowIncomeRoute =
      income <= amount(p["low-income-ceiling"])
        ? taxRate * Math.min(housesite, amount(p["low-income-value-reduction"]))
        : 0;
    return Math.min(amount(p["education-credit-cap"]), Math.max(incomeRoute, lowIncomeRoute));
  };
  for (const [income, value, taxRate, expected] of [
    [89999, 500000, 0.02, 5750.025],
    [90000, 500000, 0.02, 2250],
    [90001, 500000, 0.02, 2249.975],
    [90000, 224999, 0.02, 2249.98],
    [90000, 225000, 0.02, 2250],
    [90000, 225001, 0.02, 2250],
    [80000, 399999, 0.015, 3999.985],
    [80000, 400000, 0.015, 4000],
    [80000, 400001, 0.015, 4000],
    [46999, 50000, 0.02, 300],
    [47000, 50000, 0.02, 300],
    [47001, 50000, 0.02, 300],
    [49999, 50000, 0.02, 300],
    [50000, 50000, 0.02, 300],
    [50001, 50000, 0.02, 0],
  ]) {
    near(modeledEducationRelief(income, value, taxRate), expected, `education adjustment at ${income}/${value}`);
  }
  const education = rows(p["education-circuit-bands"]);
  const municipal = rows(p["municipal-income-bands"]);
  for (const [income, educationRelief, municipalRelief] of [
    [9999, 950.005, 850.015],
    [10000, 850, 700],
    [10001, 849.985, 699.97],
    [24999, 625.015, 250.03],
    [25000, 500, 250],
    [25001, 499.98, 249.97],
  ]) {
    const share = (bands: typeof education) => amount(bands.findLast(band => amount(band.from) <= income)?.rate) / 100;
    near(1000 - income * share(education), educationRelief, `education circuit breaker at ${income}`);
    near(1000 - income * share(municipal), municipalRelief, `municipal circuit breaker at ${income}`);
  }
});

function checkPayroll(fixture = data) {
  for (const wages of [0, ...adjacent(1000), ...adjacent(184500), 1000000]) {
    const scenario = household(home, { wages: [wages], entries: { monthlyQualifyingRent: 0 } });
    near(stateResult(scenario, fixture).tax("vt-child-care-contribution"), wages * 0.0011, "uncapped VT CCC");
  }
  const deferred = household(home, { wages: [100000], traditional401k: 5000 });
  near(stateResult(deferred, fixture).tax("vt-child-care-contribution"), 104.5, "CCC excludes traditional deferral");
}

test("VT Child Care Contribution uses uncapped withholding wages and 0.11% worker incidence", () => {
  checkSources("p4-ne-vt-ccc-pdf");
  checkPayroll();
});

function mutation(name: string, probe: (fixture: typeof data) => void, edit: (fixture: typeof data) => void) {
  test(`VT production mutation fails the ${name} probe`, () => {
    probe(data);
    const mutated = structuredClone(data);
    edit(mutated);
    assert.throws(() => probe(mutated), assert.AssertionError);
  });
}

for (const status of statuses) {
  mutation(
    `${status} bracket`,
    fixture => checkBrackets(status, fixture),
    fixture => setAmount(rows(scheduleParams(status, fixture).brackets)[1].rate, 6),
  );
}
mutation("minimum tax gate", checkMinimumTax, fixture =>
  setAmount(scheduleParams("single", fixture)["minimum-tax-agi-over"], 150001),
);
mutation("resident table width", checkResidentTable, fixture =>
  setAmount(scheduleParams("single", fixture)["table-bin"], 50),
);
mutation("resident table cutoff", checkResidentTable, fixture =>
  setAmount(scheduleParams("single", fixture)["table-below"], 75001),
);
mutation("standard deduction", checkAllowances, fixture =>
  setAmount(baseParams("vt-federal-agi-base", fixture)["standard-joint"], 15699),
);
mutation("personal exemption", checkAllowances, fixture =>
  setAmount(baseParams("vt-federal-agi-base", fixture)["personal-dependent-exemption"], 5399),
);
mutation("medical exemption offset", checkMedical, fixture => {
  baseParams("vt-medical-deduction", fixture)["subtract-personal-exemptions"] = false;
});
mutation("child age", checkChildCredit, fixture => setAmount(taxParams(childCredit, fixture)["age-at-most"], 5));
mutation("child phaseout start", checkChildCredit, fixture =>
  setAmount(taxParams(childCredit, fixture)["phaseout-start"], 125001),
);
mutation("child phaseout step", checkChildCredit, fixture =>
  setAmount(taxParams(childCredit, fixture)["phaseout-step"], 1001),
);
mutation("EITC with children", checkEitc, fixture =>
  setAmount(taxParams(eitc, fixture)["federal-credit-percent-with-children"], 37),
);
mutation("EITC without children", checkEitc, fixture =>
  setAmount(taxParams(eitc, fixture)["federal-credit-percent-without-children"], 99),
);
mutation("charitable cap", checkCharity, fixture => setAmount(taxParams(charity, fixture)["credit-cap"], 999));
mutation("uncapped Chittenden FMR", checkRenterLimits, fixture => {
  const rents = county("Chittenden", fixture)["monthly-fair-market-rents"];
  assert.ok(Array.isArray(rents));
  setAmount(rents[2], 3250 / (12 * 0.125));
});
mutation("Addison renter phaseout start", checkRenterLimits, fixture => {
  const limits = county("Addison", fixture)["full-credit-income-limits"];
  assert.ok(Array.isArray(limits));
  setAmount(limits[0], 24201);
});
mutation("Chittenden renter income ceiling", checkRenterWeighting, fixture => {
  const limits = county("Chittenden", fixture)["partial-credit-income-limits"];
  assert.ok(Array.isArray(limits));
  setAmount(limits[0], 59090);
});
mutation("renter population denominator", checkRenterWeighting, fixture =>
  setAmount(housingParams(renterCredit, fixture)["population-total"], 644662),
);
mutation("renter cap", checkRenterMonths, fixture =>
  setAmount(housingParams(renterCredit, fixture)["credit-cap"], 3249),
);
mutation("co-resident share", checkRenterMonths, fixture =>
  setAmount(housingParams(renterCredit, fixture)["co-resident-credit-percent"], 49),
);
mutation("HI-144 household limit", checkOwnerGate, fixture =>
  setAmount(housingParams(ownerCredit, fixture)["income-limit"], 109099),
);
mutation("homestead education value cap", checkOwnerParameters, fixture =>
  setAmount(housingParams(ownerCredit, fixture)["higher-income-value-limit"], 225001),
);
mutation("municipal circuit-breaker boundary", checkOwnerParameters, fixture =>
  setAmount(rows(housingParams(ownerCredit, fixture)["municipal-income-bands"])[1].from, 10001),
);
mutation("CCC worker rate", checkPayroll, fixture =>
  setAmount(params(column(home, fixture).employeePayroll, "vt-child-care-contribution").rate, 0.1),
);
