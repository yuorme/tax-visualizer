// Scope: rounding and tax-table methods that affect the payment into federal Schedule A.
// State rate and taxable-base coverage belongs to the per-state reference and batch tests,
// including the Arizona production household cases in p414-west/batch1.test.ts.
import assert from "node:assert/strict";
import test from "node:test";
import type { StateBaseInput } from "../../src/us/contracts/stages.ts";
import type { Covered } from "../../src/us/contracts/values.ts";
import type { JurisdictionData } from "../../src/us/data/schema.ts";
import { calculateFederalProvisional } from "../../src/us/engine/federal/index.ts";
import { calculateHousehold, type HouseholdJurisdictionResult } from "../../src/us/engine/household.ts";
import { stateBaseCandidates } from "../../src/us/engine/state/base/index.ts";
import references from "./p4-mw/reference-values.json" with { type: "json" };
import { child, household, year } from "./p414-midwest/production.ts";
import { iowaFiledSurtax, localIncomePayment, newYorkPayment } from "./salt-local-payment.ts";
import { incomeTaxCredits } from "./salt-return-credits.ts";
import { amount, residentScheduleTax, rows } from "./salt-return-method.ts";

interface Owner {
  wages: number[];
  property: number;
  countyPercent?: number;
  filedCountyPayment?: number;
  idFoodMonths?: number;
}

const singleOwner: Owner = { wages: [80013], property: 2000 };
const edge = 55000;
// 2026 single rate schedule on either midpoint ($54,975 and $55,025), rounded to dollars.
const lowerTax = 6807;
const upperTax = 6818;
const precision = 1e-8;

// Engine minus published method, one value on each side of the federal edge.
// The RI table approximation is documented in docs/verification/2026/us/p414-northeast.md.
const paymentGaps: Partial<
  Record<JurisdictionData["jurisdiction"], { payment: [number, number]; federalTax: [number, number] }>
> = {
  "US-RI": { payment: [-0.3875, -0.3875], federalTax: [0, 0] }, // Draft RI-1040 table row $63,550–$63,599.
};

function complete<T>(result: Covered<T>): T {
  if (result.status === "incomplete") assert.fail(JSON.stringify(result.gaps));
  return result.value;
}

function near(actual: number, expected: number, line: string) {
  assert.ok(Math.abs(actual - expected) < precision, `${line}: expected ${expected}, received ${actual}`);
}

function priceOwner(column: JurisdictionData, interest: number, owner: Owner) {
  assert.ok(Number.isInteger(interest), "mortgage interest must be in whole dollars");
  const wages = owner.wages.reduce((sum, wage) => sum + wage, 0);
  const scenario = household(column.jurisdiction, {
    status: owner.wages.length === 2 ? "married-filing-jointly" : "single",
    wages: owner.wages,
    tenure: "owner",
    entries: {
      homeValue: 400000,
      annualMortgageInterest: interest,
      annualCharitableGifts: 0,
      annualUnreimbursedMedical: 0,
    },
    overrides: {
      ...(column.jurisdiction === "US-IA" && { iaRentReceipts: [] }),
      ...(column.jurisdiction === "US-NE" && { nePtcQualifiedPaid: 0 }),
      ...(column.jurisdiction === "US-NJ" && { njEmbeddedRelief: 0 }),
      annualPropertyBill: owner.property,
      propertyReliefAlreadyIncluded: true,
      ...(owner.countyPercent === undefined
        ? {}
        : { countyEffectivePercentOfGross: owner.countyPercent, cityEffectivePercentOfGross: 0 }),
    },
  });
  if (owner.idFoodMonths !== undefined) scenario.filingUnit.adults[0].idFoodMonths = owner.idFoodMonths;
  if (column.jurisdiction === "US-VA") for (const a of scenario.filingUnit.adults) a.vaDisabilityIncome = 0;
  if (column.jurisdiction === "US-WV")
    for (const a of scenario.filingUnit.adults) Object.assign(a, { wvDisabled: false, wvSurvivor: "none" });
  if (column.jurisdiction === "US-OR") for (const a of scenario.filingUnit.adults) a.orSevereDisability = false;
  if (column.jurisdiction === "US-HI") for (const a of scenario.filingUnit.adults) a.hiDisability = false;
  if (column.jurisdiction === "US-UT") scenario.seniorResidence = "launch-2026"; // No qualifying prior-year rent.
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
  } = calculateHousehold(
    scenario,
    { ...year, jurisdictions: [data] },
    column.jurisdiction === "US-KS" ? { ksHomestead: { year: scenario.year, claim: { refundAdvance: 0 } } } : undefined,
  );
  const income = complete(bar.incomeTax);
  assert.equal(income.elections.federal, "itemized-income-tax");
  const localPayment =
    owner.filedCountyPayment ??
    (owner.countyPercent === undefined ? localIncomePayment(data, wages) : (wages * owner.countyPercent) / 100);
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

  const beforeCredits = residentScheduleTax(data, base);
  const statePayment = Math.max(0, beforeCredits - incomeTaxCredits(data, base, owner.property, interest));
  const expectedPayment =
    statePayment +
    (data.jurisdiction === "US-IA" && owner.countyPercent === undefined
      ? iowaFiledSurtax(data, statePayment)
      : data.jurisdiction === "US-NY"
        ? newYorkPayment(base.taxableIncome, statePayment)
        : localPayment);
  return {
    income,
    expectedPayment,
    stateTaxable: base.taxableIncome,
    publishedFederalTaxable: wages - (expectedPayment + owner.property + interest),
  };
}

function straddle(column: JurisdictionData, owner: Owner, federalEdge: number) {
  const deductionRoom = owner.wages.reduce((sum, wage) => sum + wage, 0) - federalEdge - owner.property;
  let interest = deductionRoom;
  // Use the published payment to choose whole-dollar inputs even when a mutation moves the actual
  // federal row. The state's own taxable income can change with the interest deduction.
  for (let i = 0; i < 16; i++) {
    const upper = priceOwner(column, interest, owner);
    const target = Math.floor(deductionRoom - upper.expectedPayment + precision);
    if (target !== interest) {
      interest = target;
      continue;
    }
    const lower = priceOwner(column, interest + 1, owner);
    if (lower.publishedFederalTaxable >= federalEdge) {
      interest++;
      continue;
    }
    assert.ok(upper.publishedFederalTaxable >= federalEdge);
    return [lower, upper] as const;
  }
  assert.fail(`${column.jurisdiction}: could not straddle federal taxable income ${federalEdge}`);
}

function assertReturn(
  result: ReturnType<typeof priceOwner>,
  owner: Owner,
  federalTax: number,
  paymentDelta = 0,
  federalTaxDelta = 0,
) {
  const { income, expectedPayment, publishedFederalTaxable } = result;
  near(income.estimatedStateLocalIncomeTaxPaid.value - expectedPayment, paymentDelta, "Schedule A line 5a difference");
  near(income.federal.allowedSalt, expectedPayment + paymentDelta + owner.property, "federal SALT deduction");
  near(income.federal.taxableIncome, publishedFederalTaxable - paymentDelta, "federal taxable income");
  assert.equal(income.federal.regularIncomeTax - federalTax, federalTaxDelta, "federal tax difference");
}

function arcadiaOwner(column: JurisdictionData): Owner {
  const wages = 100000;
  const base = column.incomeTax.base;
  assert.equal(base.status, "available");
  const program = base.programs.find(program => program.id === "oh-base");
  assert.ok(program);
  const exemption = rows(program.params["exemption-tiers"]).find(tier =>
    tier["income-through"] ? wages <= amount(tier["income-through"]) : wages < amount(tier["income-below"]),
  );
  assert.ok(exemption);
  const filedCountyPayment = Math.round(
    (wages - amount(exemption["per-person"])) * references.OH.sditDistricts.arcadia.rate,
  );
  assert.equal(filedCountyPayment, 981, "Arcadia filed SD 100 payment");
  return { ...singleOwner, wages: [wages], countyPercent: (filedCountyPayment * 100) / wages, filedCountyPayment };
}

assert.ok(year.jurisdictions.length > 0, "No production jurisdictions loaded");
for (const column of year.jurisdictions) {
  test(`${column.jurisdiction} resident payment reaches Schedule A at the federal table edge`, () => {
    let owner = singleOwner;
    if (column.jurisdiction === "US-MD") {
      // Both sides give the same 24 whole-dollar bills at $56,156 and $56,157 (p1181.md).
      owner = { ...singleOwner, filedCountyPayment: 10_901_728_601 / 6_265_347 };
    }
    if (column.jurisdiction === "US-IN") {
      // $80,013 less $1,000 personal and $2,000 paid property tax. Weight the 92 filed CT-40 amounts on $77,013.
      owner = { ...singleOwner, filedCountyPayment: 9_418_095_790 / 6_973_333 };
    }
    if (column.jurisdiction === "US-PA") {
      // Filed resident-dollars on $80,013 plus full Philadelphia withholding. See p961-pa.md.
      const wageTax = (80013 * (3.74 * 181 + 3.735 * 184)) / 36500;
      owner = { ...singleOwner, filedCountyPayment: (11_356_467_670 + 1_574_281 * wageTax) / 13_059_432 };
    }
    if (column.jurisdiction === "US-OR") {
      // Portland's $50 above $20,000 of taxable income and Eugene's 0.44% of wages, over all residents (p1203-or.md).
      owner = { ...singleOwner, filedCountyPayment: (635_109 * 50 + 178_618 * 0.0044 * 80013) / 4_273_586 };
    }
    if (column.jurisdiction === "US-OH" && column.localIncome.status === "missing") {
      // #420 owns the district default. Enter Arcadia's filed SDIT as an effective gross rate.
      owner = arcadiaOwner(column);
    }
    const gap = paymentGaps[column.jurisdiction];
    for (const [side, result] of straddle(column, owner, edge).entries()) {
      if (column.jurisdiction === "US-MD") {
        assert.equal(result.stateTaxable, 56156 + side);
        near(result.expectedPayment, 2616 + 10_901_728_601 / 6_265_347, "MD income tax payment");
      }
      if (column.jurisdiction !== "US-ID") {
        assert.ok(result.income.stateTaxes.every(unit => unit.refundableCredits.every(c => c.amount === 0)));
      }
      // PA-40 rounds to $2,456. Add the weighted EIT and Wage Tax and exclude the $39.28 of weekly LST.
      if (column.jurisdiction === "US-PA") near(result.expectedPayment, 3686.0923103687683, "PA income tax payment");
      assertReturn(result, owner, side === 0 ? lowerTax : upperTax, gap?.payment[side], gap?.federalTax[side]);
    }
  });
}

function jurisdiction(home: JurisdictionData["jurisdiction"]) {
  const column = year.jurisdictions.find(column => column.jurisdiction === home);
  assert.ok(column, home);
  return column;
}

// The other 50 jurisdictions already have no refundable award in the row-edge pair above.
test("ID full-year and zero food credit months have the same payment at both original interest amounts", () => {
  for (const interest of [20364, 20365]) {
    for (const months of [0, 12]) {
      const owner = { ...singleOwner, idFoodMonths: months };
      const result = priceOwner(jurisdiction("US-ID"), interest, owner);
      assert.equal(result.income.stateTaxes[0].netIncomeTax, months ? 2649 : 2804);
      assert.equal(result.expectedPayment, 2804);
      assertReturn(result, owner, 6774);
    }
  }
});

test("MD original interest amounts now put both homeowners in the $55,500 federal row", () => {
  const owner = { ...singleOwner, filedCountyPayment: 11_010_479_426 / 6_265_347 };
  for (const interest of [18107, 18108]) {
    const result = priceOwner(jurisdiction("US-MD"), interest, owner);
    assert.equal(result.stateTaxable, 80013 - 2000 - interest - 3200);
    near(result.expectedPayment, 2642 + owner.filedCountyPayment, "MD income tax payment");
    assert.ok(result.income.stateTaxes.every(unit => unit.refundableCredits.every(c => c.amount === 0)));
    assertReturn(result, owner, 6928);
  }
});

test("PA rounds each EIT return before weighting and preserves the homeowner's federal row", () => {
  const scenario = household("US-PA", {
    wages: [80060],
    tenure: "owner",
    entries: { homeValue: 400000, annualMortgageInterest: 19315 },
    overrides: { annualPropertyBill: 2000, propertyReliefAlreadyIncluded: true },
  });
  const {
    results: [bar],
  } = calculateHousehold(scenario, { ...year, jurisdictions: [jurisdiction("US-PA")] });
  const income = complete(bar.incomeTax);
  assert.equal(income.federal.regularIncomeTax, lowerTax);
  assert.equal(income.elections.federal, "itemized-income-tax");
  near(income.estimatedStateLocalIncomeTaxPaid.value, 3745.221059176676, "PA-40, employee UC and weighted EIT");
  near(income.federal.taxableIncome, 54999.77894082332, "federal taxable income");
});

test("OH Athens SD 100 rounding gap moves the federal tax table by one row (#633)", () => {
  const wages = 100003;
  const rate = references.OH.sditDistricts.athens.rate;
  const owner = {
    wages: [wages],
    property: 2000,
    countyPercent: rate * 100,
    filedCountyPayment: Math.round(wages * rate),
  };
  assert.equal(owner.filedCountyPayment, 1000, "Athens filed SD 100 payment");
  const result = priceOwner(jurisdiction("US-OH"), 19690, owner);
  assert.equal(result.stateTaxable, 98103);
  assert.equal(result.expectedPayment, 3313);
  assert.equal(result.publishedFederalTaxable, 75000);
  // The gross-rate override has no rounding parameter. It sends $1,000.03 instead of the filed $1,000.
  assertReturn(result, owner, 11218, 0.03, -11);
});

test("MI city worksheets round before weighting and preserve the $75,000 federal row edge", () => {
  const owner = { wages: [99012], property: 2000 };
  const [lower, upper] = straddle(jurisdiction("US-MI"), owner, 75000);
  near(lower.expectedPayment, 4201.461179022193, "rounded Michigan state and city payment");
  assertReturn(lower, owner, 11207);
  assertReturn(upper, owner, 11218);
});

test("NY rounds the Yonkers resident surcharge before weighting and preserves the federal row edge", () => {
  const owner = { wages: [80159], property: 2000 };
  const [lower, upper] = straddle(jurisdiction("US-NY"), owner, edge);
  assertReturn(upper, owner, upperTax);
  assertReturn(lower, owner, lowerTax);
});

test("VT joint itemizer uses the worksheet above $75,000 of Vermont taxable income", () => {
  // IN-111: $125,005 − $15,700 − 2 × $5,400 = $98,505.
  // IN-114: $2,837 + ($98,505 − $84,700) × 6.6% = $3,748.13, filed as $3,748.
  const owner = { wages: [65000, 60005], property: 5000 };
  const [lower, upper] = straddle(jurisdiction("US-VT"), owner, 89500);
  assert.equal(upper.stateTaxable, 98505);
  assert.equal(upper.expectedPayment, 3748);
  assertReturn(upper, owner, 10247);
  assertReturn(lower, owner, 10241);
});

test("VT homestead credit on the following bill preserves both current-year Schedule A payments", () => {
  const scenario = household("US-VT", {
    tenure: "owner",
    wages: [100000],
    entries: { annualMortgageInterest: 20000 },
    overrides: {
      annualPropertyBill: 7500,
      propertyReliefAlreadyIncluded: false,
      vtHomestead: {
        listedHousesiteValue: 250000,
        commonLevelOfAppraisal: 1,
        educationRatePercent: 2,
        municipalRatePercent: 1,
        incomeSpendingAdjustment: 1.25,
      },
    },
  });
  const overrides = scenario.homeOverrides;
  assert.ok(overrides);
  for (const [paid, allowedSalt, taxable, vtHomestead] of [
    [7500, 11576, 68424, overrides.vtHomestead],
    [5309, 9385, 70615, overrides.vtHomestead],
    [5309, 9385, 70615, undefined],
    [5309, 9385, 70615, { listedHousesiteValue: 250000 }],
  ] as const) {
    const homeOverrides: typeof scenario.homeOverrides = {
      ...overrides,
      vtHomestead,
      annualPropertyBill: paid,
      propertyReliefAlreadyIncluded: paid === 5309,
    };
    const bar: HouseholdJurisdictionResult = calculateHousehold(
      { ...scenario, homeOverrides },
      { ...year, jurisdictions: [jurisdiction("US-VT")] },
    ).results[0];
    const income = complete(bar.incomeTax);
    const claim = income.stateTaxes[0].returnLines;
    assert.equal(income.estimatedStateLocalIncomeTaxPaid.value, 4076);
    assert.equal(income.federal.allowedSalt, allowedSalt);
    assert.equal(income.federal.taxableIncome, taxable);
    assert.equal(bar.tax.lines.find(line => line.id === "state-income")?.amount, 4076);
    assert.equal(bar.tax.lines.find(line => line.id === "property")?.amount, paid);
    const credit = income.stateTaxes[0].refundableCredits.find(c => c.programId === "vt-owner-property-credit");
    const bill = credit?.deferredPropertyBill;
    assert.equal(bill?.fiscalYear, 2028);
    if (vtHomestead && "educationRatePercent" in vtHomestead) {
      assert.deepEqual(bill.entitlement, { status: "complete", value: 2191.25 });
      assert.equal(claim["credit:vt-owner-property-credit:entitlement"], 2191.25);
    } else {
      assert.equal(bill.entitlement.status, "incomplete");
      assert.deepEqual(
        bill.entitlement.gaps.map(g => g.path),
        ["vt-owner-property-credit"],
      );
      assert.equal(claim["credit:vt-owner-property-credit:entitlement"], undefined);
    }
    assert.equal(claim["credit:vt-owner-property-credit:propertyBillFiscalYear"], 2028);
    assert.equal(claim["credit:vt-owner-property-credit:applied"], 0);
  }
});

test("WI rounds the Form 1 worksheet before the payment reaches the $75,000 federal row", () => {
  const column = jurisdiction("US-WI");
  const owner = { wages: [104515], property: 2000 };
  const interest = 24073;
  const upper = priceOwner(column, interest, owner);
  assert.equal(upper.stateTaxable, 100011);
  assert.equal(upper.expectedPayment, 3442);
  assert.equal(upper.publishedFederalTaxable, 75000);
  assertReturn(upper, owner, 11218);

  const lower = priceOwner(column, interest + 2, owner);
  assert.equal(lower.publishedFederalTaxable, 74999);
  assertReturn(lower, owner, 11207);

  const unrounded = structuredClone(column);
  assert.equal(unrounded.incomeTax.schedule.status, "available");
  const schedule = unrounded.incomeTax.schedule.programs.find(p => p.id === "wi-schedule-single");
  assert.ok(schedule);
  schedule.program = "marginal-brackets";
  const mutated = priceOwner(unrounded, interest, owner);
  assert.equal(mutated.expectedPayment, upper.expectedPayment);
  assert.equal(mutated.income.federal.regularIncomeTax, 11207);
  assert.throws(() => assertReturn(mutated, owner, 11218), {
    name: "AssertionError",
    message: /Schedule A line 5a difference/,
  });
});

test("KS itemizer uses the K-40 worksheet above $100,000 of Kansas taxable income", () => {
  // K-40 line 8: $100,564 × 5.58% − $87 = $5,524.4712, filed as $5,524.
  const owner = { wages: [150000], property: 4000, countyPercent: 4 };
  const [lower, upper] = straddle(jurisdiction("US-KS"), owner, 98200);
  assert.equal(upper.stateTaxable, 100564);
  assert.equal(upper.expectedPayment, 11524);
  assertReturn(upper, owner, 16322);
  assertReturn(lower, owner, 16311);
});

test("UT rounds the TC-40 line 17 credit phase-out before passing the payment to Schedule A", () => {
  // Line 14 rounds $1,318.80 to $1,319. Line 17 rounds $797.199 to $797. The credit is $522.
  const owner = { wages: [80019], property: 2000 };
  const result = priceOwner(jurisdiction("US-UT"), 19980, owner);
  assert.equal(result.expectedPayment, 3039);
  assert.equal(result.publishedFederalTaxable, edge);
  assertReturn(result, owner, upperTax);
});

test("NJ's $2,780 resident table payment keeps federal taxable income on the $55,000 row", () => {
  const owner = { wages: [80034], property: 2000 };
  const result = priceOwner(jurisdiction("US-NJ"), 20254, owner);
  assert.equal(result.stateTaxable, 77034);
  assert.equal(result.expectedPayment, 2780);
  assert.equal(result.publishedFederalTaxable, edge);
  assertReturn(result, owner, upperTax);
});

test("MA Form 1 puts $24,000 in the upper-inclusive tax table row", () => {
  const data = jurisdiction("US-MA");
  for (const [taxableIncome, tax] of [
    [23999, 1199],
    [24000, 1199],
    [24001, 1200],
  ]) {
    assert.equal(
      residentScheduleTax(data, {
        taxableIncome,
        adjustedGrossIncome: taxableIncome,
        filingStatus: "single",
        returnLines: {},
      }),
      tax,
    );
  }
});

function calculateHome(scenario: ReturnType<typeof household>) {
  return calculateHousehold(scenario, { ...year, jurisdictions: [jurisdiction(scenario.home)] }).results[0];
}

// https://github.com/yuorme/tax-visualizer/issues/608
test("IA zero line 18 gives zero school and EMS tax on Schedule A", () => {
  const bar = calculateHome(household("US-IA", { wages: [9000], adultAge: 17 }));
  const income = complete(bar.incomeTax);
  assert.equal(income.stateTaxes[0].returnLines.incomeTaxAfterCredits, 0);
  near(income.estimatedStateLocalIncomeTaxPaid.value, 0, "preliminary state and local payment");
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
test("VA Schedule A rounds line 5a before the itemized worksheet", () => {
  const scenario = household("US-VA", {
    wages: [548001],
    tenure: "owner",
    entries: { annualMortgageInterest: 18000 },
    overrides: { annualPropertyBill: 4444 },
  });
  scenario.filingUnit.adults[0].vaDisabilityIncome = 0;
  const bar = calculateHome(scenario);
  const income = complete(bar.incomeTax);
  assert.equal(income.federal.additionalLines.saltCap, 27499.7);
  assert.equal(income.stateReturn.bases[0].returnLines.itemizedReductionRatio, 0.124);
  assert.equal(income.stateTaxes[0].taxBeforeCredits, 30070);
});

// https://github.com/yuorme/tax-visualizer/issues/619
test("MO joint credit offsets both spouse liabilities and the household ranks", () => {
  const bar = calculateHome(
    household("US-MO", {
      status: "married-filing-jointly",
      wages: [42000, 5000],
      dependents: [child(8), child(10)],
    }),
  );
  const income = complete(bar.incomeTax);
  assert.deepEqual(
    income.stateTaxes.map(unit => unit.taxBeforeCredits),
    [439, 6],
  );
  assert.deepEqual(
    income.stateTaxes.map(unit => unit.netIncomeTax),
    [0, 0],
  );
  assert.equal(bar.tax.eligibleForRanking, true);
});
