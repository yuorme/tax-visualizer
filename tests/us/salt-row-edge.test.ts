import assert from "node:assert/strict";
import test from "node:test";
import type { StateBaseInput } from "../../src/us/contracts/stages.ts";
import type { Covered } from "../../src/us/contracts/values.ts";
import type { JurisdictionData } from "../../src/us/data/schema.ts";
import { calculateFederalProvisional } from "../../src/us/engine/federal/index.ts";
import { calculateHousehold } from "../../src/us/engine/household.ts";
import { stateBaseCandidates } from "../../src/us/engine/state/base/index.ts";
import { createStateCreditCalculator } from "../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../src/us/engine/state/schedules/index.ts";
import { child, household, year } from "./p414-midwest/production.ts";
import { amount, residentScheduleTax } from "./salt-return-method.ts";

const wages = 80013;
const propertyTax = 2000;
const edge = 55000;
// 2026 single rate schedule on either midpoint ($54,975 and $55,025), rounded to dollars.
const lowerTax = 6807;
const upperTax = 6818;
const precision = 1e-8;

// Engine minus published method, one value on each side of the federal edge.
// https://github.com/yuorme/tax-visualizer/issues/616 tracks the new case measurements for follow-up.
const paymentGaps: Partial<
  Record<JurisdictionData["jurisdiction"], { payment: [number, number]; federalTax: [number, number] }>
> = {
  "US-MT": { payment: [0.241, 0.2975], federalTax: [0, -11] }, // Form 2 whole-dollar entry.
  "US-NJ": { payment: [-0.5219, -0.5219], federalTax: [0, 0] }, // NJ-1040 table row $77,000–$77,049.
  "US-NM": { payment: [0.254, 0.301], federalTax: [0, -11] }, // PIT-1 whole-dollar entry.
  "US-RI": { payment: [-0.3875, -0.3875], federalTax: [0, 0] }, // Draft RI-1040 table row $63,550–$63,599.
  "US-UT": { payment: [-0.4215, -0.4215], federalTax: [0, 0] }, // TC-40 whole-dollar entry.
};

function complete<T>(result: Covered<T>): T {
  if (result.status === "incomplete") assert.fail(JSON.stringify(result.gaps));
  return result.value;
}

function near(actual: number, expected: number, line: string) {
  assert.ok(Math.abs(actual - expected) < precision, `${line}: expected ${expected}, received ${actual}`);
}

function priceOwner(column: JurisdictionData, interest: number) {
  const scenario = household(column.jurisdiction, {
    wages: [wages],
    tenure: "owner",
    entries: {
      homeValue: 400000,
      annualMortgageInterest: interest,
      annualCharitableGifts: 0,
      annualUnreimbursedMedical: 0,
    },
    overrides: { annualPropertyBill: propertyTax, propertyReliefAlreadyIncluded: true },
  });
  assert.equal(column.incomeTax.schedule.status, "available");
  // Line 5a can also contain deductible employee-plan contributions. Zero those for this probe
  // so the assertion isolates income taxes. The employee-plan handoff is covered in p545.
  const data = {
    ...column,
    employeePayroll: {
      status: "inapplicable",
      reason: "This fixture isolates Schedule A's income-tax payment",
      evidence: column.incomeTax.schedule.programs[0].evidence,
    },
  } satisfies JurisdictionData;
  const {
    quantities,
    results: [bar],
  } = calculateHousehold(scenario, { ...year, jurisdictions: [data] });
  const income = complete(bar.incomeTax);
  assert.equal(income.elections.federal, "itemized-income-tax");
  // The population-weighted local data already includes the publisher's benchmark return rounding.
  // A population consisting of per-worker fees contributes no local income tax to Schedule A.
  const local = data.localIncome;
  const levies = local.status === "available" ? local.population?.areas.flatMap(area => area.levies) : undefined;
  const levyIsOccupational = levies?.length && levies.every(levy => levy.statutoryBase.kind === "per-worker");
  const localPayment =
    local.status === "available" && !levyIsOccupational
      ? (wages * amount(local.basicEffectivePercentOfGross)) / 100
      : 0;
  const annualOwnerTax = bar.inputs.annualOwnerTax;
  assert.equal(annualOwnerTax.status, "available");
  const workers = complete(quantities.workers);
  const provisional = complete(
    calculateFederalProvisional({
      scenario,
      data: year.federal,
      filingUnit: scenario.filingUnit,
      workers,
      candidate: {
        elections: income.elections,
        deductibleRealPropertyTax: annualOwnerTax,
        eligibleGeneralSalesTax: bar.inputs.eligibleGeneralSalesTax,
      },
    }),
  );
  const first: StateBaseInput = {
    data,
    elections: income.elections,
    federal: provisional,
    federalTaxSubtraction: 0,
    filingUnit: scenario.filingUnit,
    jurisdictionInputs: bar.inputs,
    pass: "preliminary",
    quantities,
    workers,
  };
  const candidates = complete(
    stateBaseCandidates(first, {
      federalData: year.federal,
      localIncomeTaxPaid: localPayment,
    }),
  );
  const selected = [...candidates].find(
    candidate =>
      candidate.filing === income.stateReturn.filing &&
      candidate.bases[0]?.unitId === income.stateReturn.bases[0]?.unitId,
  );
  assert.ok(selected, "expected the same state election in the preliminary pass");
  const [base, extra] = selected.bases;
  assert.ok(base && !extra, "probe must have one state return");

  // The stage under test is the primary liability; use the existing credit and ancillary-tax stages
  // so their rules do not have to be reimplemented to predict the payment.
  const schedule = complete(calculateStateSchedule({ ...first, base }));
  const beforeCredits = residentScheduleTax(data, base);
  const oracleSchedule = {
    ...schedule,
    scheduleTax: beforeCredits,
    taxBeforeCredits: beforeCredits + schedule.recapture + schedule.surcharges,
  };
  const stateTax = complete(
    createStateCreditCalculator({ federalData: year.federal })({
      ...first,
      base,
      schedule: oracleSchedule,
    }),
  );
  const expectedState = Math.max(0, stateTax.returnLines.incomeTaxAfterCredits);

  return { income, expectedPayment: expectedState + localPayment };
}

function homeownerAt(column: JurisdictionData, taxable: number) {
  let interest = wages - taxable - propertyTax;
  // An itemizing state's own taxable income can change with mortgage interest. Solve against the
  // published payment, so an engine regression cannot move the fixture to a different row.
  for (let i = 0; i < 12; i++) {
    const result = priceOwner(column, interest);
    const requiredInterest = wages - taxable - (propertyTax + result.expectedPayment);
    if (Math.abs(requiredInterest - interest) < precision) return result;
    interest = requiredInterest;
  }
  assert.fail(`${column.jurisdiction}: could not construct the homeowner at federal taxable income ${taxable}`);
}

assert.ok(year.jurisdictions.length > 0, "No production jurisdictions loaded");
for (const column of year.jurisdictions) {
  test(`${column.jurisdiction} resident payment reaches Schedule A at the federal table edge`, () => {
    const gap = paymentGaps[column.jurisdiction];
    for (const [side, { taxable, federalTax }] of [
      { taxable: edge - 1, federalTax: lowerTax },
      { taxable: edge, federalTax: upperTax },
    ].entries()) {
      const { income, expectedPayment } = homeownerAt(column, taxable);
      const paymentDelta = gap?.payment[side] ?? 0;
      near(
        income.estimatedStateLocalIncomeTaxPaid.value - expectedPayment,
        paymentDelta,
        "Schedule A line 5a difference",
      );
      near(income.federal.allowedSalt, expectedPayment + paymentDelta + propertyTax, "federal SALT deduction");
      near(income.federal.taxableIncome, taxable - paymentDelta, "federal taxable income");
      assert.equal(income.federal.regularIncomeTax - federalTax, gap?.federalTax[side] ?? 0, "federal tax difference");
    }
  });
}

function calculateHome(scenario: ReturnType<typeof household>) {
  const column = year.jurisdictions.find(column => column.jurisdiction === scenario.home);
  assert.ok(column);
  return calculateHousehold(scenario, { ...year, jurisdictions: [column] }).results[0];
}

// https://github.com/yuorme/tax-visualizer/issues/608
test("IA gross-wage proxies add $8.73 to a zero school and EMS surtax base", () => {
  const bar = calculateHome(household("US-IA", { wages: [9000], adultAge: 17 }));
  const income = complete(bar.incomeTax);
  assert.equal(income.stateTaxes[0].returnLines.incomeTaxAfterCredits, 0);
  near(income.estimatedStateLocalIncomeTaxPaid.value, 8.727854550206628, "preliminary state and local payment");
});

// https://github.com/yuorme/tax-visualizer/issues/608
test("IN Clark County proxy overpays by 1.95¢ and lowers federal tax by $11", () => {
  const bar = calculateHome(
    household("US-IN", {
      wages: [100001],
      tenure: "owner",
      entries: { annualMortgageInterest: 18675 },
      overrides: { annualPropertyBill: 1500, cityEffectivePercentOfGross: 0, countyEffectivePercentOfGross: 1.95 },
    }),
  );
  const income = complete(bar.incomeTax);
  const filedCountyTax = Math.round((100001 - 2500) * 0.02);
  assert.equal(filedCountyTax, 1950);
  const filedPayment = 2876 + filedCountyTax;
  assert.equal(income.elections.federal, "itemized-income-tax");
  near(income.estimatedStateLocalIncomeTaxPaid.value - filedPayment, 0.0195, "Schedule A line 5a difference");
  near(income.federal.taxableIncome, 75000 - 0.0195, "federal taxable income");
  assert.equal(income.federal.regularIncomeTax - 11218, -11);
});

// https://github.com/yuorme/tax-visualizer/issues/612
// This separate high-income worksheet case is above the federal table ceiling.
test("VA unrounded Schedule A line 5a understates state tax by $2 after the itemized worksheet", () => {
  const bar = calculateHome(
    household("US-VA", {
      wages: [548001],
      tenure: "owner",
      entries: { annualMortgageInterest: 18000 },
      overrides: { annualPropertyBill: 4444 },
    }),
  );
  const income = complete(bar.incomeTax);
  assert.equal(income.federal.additionalLines.saltCap, 27499.7);
  assert.equal(income.stateReturn.bases[0].returnLines.itemizedReductionRatio, 0.125);
  assert.equal(income.stateTaxes[0].taxBeforeCredits - 30070, -2);
});

// https://github.com/yuorme/tax-visualizer/issues/619
// The detailed Midwest batch 3 probes also pin MO line 29 ($150 deduction, about $7 state tax).
test("MO joint credit leaves the $445 pre-credit return unpriced instead of reducing it to $0", () => {
  const bar = calculateHome(
    household("US-MO", {
      status: "married-filing-jointly",
      wages: [42000, 5000],
      dependents: [child(8), child(10)],
    }),
  );
  assert.equal(bar.incomeTax.status, "incomplete");
  assert.deepEqual(
    bar.incomeTax.gaps.map(gap => gap.path),
    ["mo-working-family"],
  );
});
