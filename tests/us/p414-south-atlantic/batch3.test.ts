import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { deriveDriving } from "../../../scripts/us/derive/driving.ts";
import { deriveHousing } from "../../../scripts/us/derive/housing.ts";
import { deriveIrsSpending } from "../../../scripts/us/derive/irs-spending.ts";
import { readPinned } from "../../../scripts/us/derive/shared.ts";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import type { JurisdictionData, Parameter, ProgramSet } from "../../../src/us/data/schema.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { districtCredits } from "../../../src/us/engine/state/credits/dc.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { pilotAmount, pilotColumn, pilotFields, pilotPrograms } from "../p4-fed/pilot-parameters.ts";
import references from "../p4-sa/reference-values.json" with { type: "json" };
import { complete as completeCredit, input as filedCreditInput } from "../p6c/helpers.ts";
import households from "../p8b/households.json" with { type: "json" };
import { child, complete, household, incomplete, moved, near, year } from "../p414-south-central/production.ts";
import seniorGoldens from "../p683/senior-returns.json" with { type: "json" };
import golden from "./golden-batch3.json" with { type: "json" };
import imports from "./imports-batch3.json" with { type: "json" };

const root = path.resolve(import.meta.dirname, "../../..");
const home = "US-DC";
const label = "South Atlantic batch 3 DC";
const reference = references.DC;
const column = pilotColumn("DC");
const dcYear = { ...year, jurisdictions: [column] };
const dcAndMichigan = { ...year, jurisdictions: [column, pilotColumn("MI")] };
const scheduleId = "dc-resident-schedule";
const housingId = "dc-schedule-h";
const childEitcId = "dc-eitc-with-children";
const childlessEitcId = "dc-eitc-without-children";
const childCreditId = "dc-child-tax-credit-conservative-default";
const careId = "dc-keeping-child-care-affordable-credit";
const noncustodialId = "dc-noncustodial-parent-eitc";
const temporaryId = "dc-superseded-temporary-child-credit";
const payrollId = "dc-employer-only-paid-leave";

type ImportRecord = { path: string; sha256: string; productionSha256?: string; change?: string };
const hash = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const digest = (file: string) => hash(fs.readFileSync(path.join(root, file)));

function assertImportHashes(files: ImportRecord[], fileDigest = digest) {
  const changed: string[] = [];
  for (const file of files) {
    const actual = fileDigest(file.path);
    if (actual === file.sha256) {
      assert.ok(!("productionSha256" in file) && !("change" in file), `Spurious review fields for ${file.path}`);
      continue;
    }
    assert.equal(file.productionSha256, actual, `Production hash for ${file.path}`);
    assert.ok(file.change?.trim(), `Review description for ${file.path}`);
    changed.push(file.path);
  }
  assert.deepEqual(changed.sort(), ["data/us/2026/south-atlantic/DC.yaml"], "Exact reviewed import paths");
}

test(`${label} imports match the collector blobs with one reviewed column exception`, () => {
  assert.equal(imports.commit, "e5c15f62c23d13b2a32b29edd7386f59c5392011");
  assert.deepEqual(imports.jurisdictions, ["DC"]);
  assert.equal(imports.files.length, 25);
  assert.equal(new Set(imports.files.map(file => file.path)).size, imports.files.length);
  assertImportHashes(imports.files);
});

test(`${label} import audit rejects an extra changed packet even with review fields`, () => {
  const packet = "tests/us/p4-sa/derived/DC-driving.json";
  assert.ok(imports.files.some(file => file.path === packet));
  const productionSha256 = hash(Buffer.concat([fs.readFileSync(path.join(root, packet)), Buffer.from("\n")]));
  const alteredDigest = (file: string) => (file === packet ? productionSha256 : digest(file));
  const files = imports.files.map(file => (file.path === packet ? { ...file, productionSha256 } : file));
  assert.throws(() => assertImportHashes(files, alteredDigest), /Review description/);
  const marked = files.map(file => (file.path === packet ? { ...file, change: "Extra change" } : file));
  assert.throws(() => assertImportHashes(marked, alteredDigest), /Exact reviewed import paths/);
});

function params(set: ProgramSet, id: string) {
  const program = pilotPrograms(set).find(p => p.id === id);
  assert.ok(program, id);
  return program.params;
}

function rows(value: Parameter | undefined) {
  assert.ok(Array.isArray(value));
  return value.map(pilotFields);
}

function amounts(value: Record<string, Parameter>) {
  return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, pilotAmount(entry)]));
}

function assertScheduleReference(data: JurisdictionData) {
  const resident = params(data.incomeTax.base, "dc-resident-base-2026");
  assert.deepEqual(amounts(pilotFields(resident["standard-deduction"])), reference.standardDeductions);
  const schedule = params(data.incomeTax.schedule, scheduleId);
  const brackets = rows(schedule.brackets).map(row => [pilotAmount(row.from), pilotAmount(row.rate)]);
  assert.deepEqual(brackets, reference.schedule, "D-40 statutory brackets");
  assert.equal(brackets.at(-1)?.[1], reference.topWageRatePercent);
  assert.equal(pilotAmount(schedule["table-through"]), reference.tableThrough);
  assert.equal(pilotAmount(schedule["table-bin"]), reference.tableBin);
}

test(`${label} D-40 rates, standard deductions and all published table rows`, () => {
  assertScheduleReference(column);
  const cached = fs.readFileSync(path.join(root, "docs/verification/2026/sources/p4-sa-dc-tax-table.txt"), "utf8");
  // The extract has four side-by-side triples per ordinary row and one singleton income at $100,000.
  const published: number[][] = [];
  for (const line of cached.split("\n")) {
    const cells = line.match(/\d[\d,]*/g)?.map(cell => Number(cell.replaceAll(",", "")));
    if (cells?.length === 12) {
      for (let i = 0; i < cells.length; i += 3) published.push(cells.slice(i, i + 3));
    } else if (cells?.length === 2 && cells[0] === reference.tableThrough) {
      published.push([cells[0], cells[0], cells[1]]);
    }
  }
  assert.equal(published.length, 2001);
  assert.equal(new Set(published.map(row => row[0])).size, published.length);
  const schedule = params(column.incomeTax.schedule, scheduleId);
  assert.deepEqual(
    rows(schedule["tax-table-rows"]).map(r => [pilotAmount(r.from), pilotAmount(r.through), pilotAmount(r.tax)]),
    published.sort(([a], [b]) => a - b),
  );
});

test(`${label} publisher packets, sales, employee payroll and dated fuel inputs`, () => {
  const packet = (kind: string) => readPinned(path.join(root, `tests/us/p4-sa/inputs/derive/DC-${kind}.json`));
  const { gasoline, ...driving } = column.driving;
  assert.deepEqual(deriveHousing(packet("housing")).housing, column.housing);
  assert.deepEqual(deriveDriving(packet("driving")).driving, driving);
  assert.deepEqual(deriveIrsSpending(packet("irs-spending")).sales.spending, column.sales.spending);
  assert.ok(reference.sources.every(id => year.sources[id]));
  assert.equal(column.localIncome.status, "inapplicable");
  assert.equal(pilotAmount(column.sales.stateRate), reference.salesRatePercent);
  assert.equal(pilotAmount(column.sales.weightedLocalRate), 0);
  assert.equal(pilotAmount(column.sales.combinedRate), reference.salesRatePercent);
  assert.equal(column.sales.combinedRate.status, "available");
  assert.equal(column.sales.weightedLocalRate.status, "available");
  assert.equal(column.sales.combinedRate.evidence.estimated, true);
  assert.equal(column.sales.weightedLocalRate.evidence.estimated, true);
  const payroll = params(column.employeePayroll, payrollId);
  assert.equal(pilotAmount(payroll["annual-amount"]), reference.employeePaidLeave);
  assert.equal(pilotAmount(payroll["employer-rate"]), reference.employerPaidLeavePercent);
  assert.equal(gasoline.status, "available");
  assert.equal(gasoline.salesTaxExcluded, true);
  assert.deepEqual(
    gasoline.periods.map(p => [p.effective.from, p.effective.through, pilotAmount(p.rate)]),
    reference.gasoline,
  );
});

for (const [id, expected] of Object.entries(golden.DC)) {
  test(`${label} production household ${id}`, () => {
    const { bar, income } = complete(moved(id, home));
    assert.deepEqual(bar.selectedElections, { status: "complete", value: expected.elections });
    assert.equal(income.stateReturn.filing, expected.filing);
    assert.equal(income.estimatedStateLocalIncomeTaxPaid.value, expected.payment);
    near(income.federal.taxableIncome, expected.federalTaxable, "federal taxable income");
    assert.deepEqual(
      income.stateReturn.bases.map(base => base.taxableIncome),
      expected.stateTaxable,
    );
    assert.deepEqual(
      income.stateReturn.bases.map(base => base.deduction),
      expected.stateDeductions,
    );
    assert.ok(income.stateReturn.bases.every(base => base.federalTaxSubtraction === 0));
    assert.deepEqual(
      income.stateTaxes.map(tax => tax.returnLines[scheduleId]),
      expected.stateSchedule,
    );
    assert.equal(income.score, expected.score);
    const lines: Record<string, number> = expected.lines;
    // DC's inapplicable local components are present without numeric amounts.
    assert.deepEqual(
      bar.tax.lines.map(line => line.id).sort(),
      [...Object.keys(lines), "city-income", "county-income"].sort(),
    );
    for (const line of bar.tax.lines) {
      if (Object.hasOwn(lines, line.id)) near(line.amount, lines[line.id], line.id);
      else assert.equal(line.amount, undefined, line.id);
    }
    near(bar.tax.netYearlyTax, expected.netYearlyTax, "yearly tax");
    near(bar.tax.knownTaxSubtotal, expected.netYearlyTax, "known subtotal");
    assert.equal(bar.healthCost.status, "complete");
    assert.equal(bar.healthCost.value.annualEmployeePremium, households.find(h => h.id === id)?.annualHealthPremium);
  });
}

function owner(wages: number, bill = 0, options: Partial<Parameters<typeof household>[1]> = {}) {
  const input = household(home, {
    wages: [wages],
    tenure: "owner",
    overrides: { annualPropertyBill: bill },
    ...options,
  });
  // These saved Schedule ELC examples claim only District payments.
  if (input.filingUnit.dependents.some(child => child.dcChildCare)) input.filingUnit.dependentCare = { persons: [] };
  return input;
}

function renter(
  wages: number,
  rent: number,
  months = 12,
  subsidy: UsScenario["housingSubsidyStatus"] = "unsubsidized",
) {
  const input = household(home, {
    wages: [wages],
    entries: { monthlyQualifyingRent: rent, qualifyingRentMonths: months },
  });
  return parseScenario({ ...input, housingSubsidyStatus: subsidy });
}

const dc = (input: UsScenario, data = dcYear) => complete(input, data);

function assertSchedule(taxable: number, expected: number, data = dcYear, input = owner(taxable + 15000)) {
  const result = dc(input, data);
  assert.equal(result.income.stateReturn.bases[0].taxableIncome, taxable, "D-40 line 19");
  assert.equal(result.line(scheduleId), expected, "D-40 line 20");
}

for (const [taxable, tax] of [
  [49, 0],
  [50, 3],
  [9999, 399],
  [10000, 402],
  [10001, 402],
  [39999, 2199],
  [40000, 2202],
  [40001, 2202],
  [59999, 3498],
  [60000, 3501],
  [60001, 3501],
  [99999, 6897],
  [100000, 6901],
  [100001, 6900],
  [100005, 6900],
  [100006, 6901],
  [999999, 91525],
  [1000000, 91525],
  [1000001, 91525],
  [1000004, 91525],
  [1000005, 91526],
]) {
  test(`${label} D-40 taxable income $${taxable} gives $${tax}`, () => assertSchedule(taxable, tax));
}

// The $2,000 mortgage interest makes federal itemizing cheaper overall at these incomes. Calculation F
// removes SALT and phases out the interest, leaving DC taxable income equal to wages.
for (const [taxable, tax] of [
  [249999, 19650],
  [250000, 19650],
  [250001, 19650],
  [250005, 19650],
  [250006, 19651],
  [499999, 42775],
  [500000, 42775],
  [500001, 42775],
  [500005, 42775],
  [500006, 42776],
]) {
  test(`${label} D-40 taxable income $${taxable} gives $${tax}`, () => {
    const input = owner(taxable, 0, { entries: { annualMortgageInterest: 2000 } });
    assertSchedule(taxable, tax, dcYear, input);
  });
}

function assertSalt(data = dcYear) {
  for (const row of golden.salt.rows) {
    const result = dc(
      owner(golden.salt.wages, row.property, {
        entries: { annualMortgageInterest: golden.salt.mortgageInterest },
      }),
      data,
    );
    assert.deepEqual(result.bar.selectedElections, {
      status: "complete",
      value: { federal: "itemized-income-tax", state: "itemized" },
    });
    assert.equal(result.income.stateReturn.bases[0].taxableIncome, row.stateTaxable);
    assert.equal(result.income.estimatedStateLocalIncomeTaxPaid.value, golden.salt.payment, "DC table tax to SALT");
    assert.equal(result.line(scheduleId), golden.salt.payment);
    assert.equal(result.income.federal.allowedSalt, row.property + golden.salt.payment);
    assert.equal(result.income.federal.taxableIncome, row.federalTaxable);
    assert.equal(result.income.federal.regularIncomeTax, row.federalTax);
  }
}

function assertSingleItemizedPhaseout(data = dcYear) {
  const result = dc(owner(220000, 0, { entries: { annualMortgageInterest: 5000 } }), data);
  const [base] = result.income.stateReturn.bases;
  assert.equal(base.election, "itemized");
  assert.equal(base.returnLines.itemizedBeforeLimitation, 5000);
  assert.equal(base.returnLines.itemizedReduction, 1000, "Single Calculation F reduction");
  assert.equal(base.deduction, 4000);
  assert.equal(base.taxableIncome, 216000);
  assert.equal(result.tax("state-income"), 16760);
}

test(`${label} Calculation F partially phases out the single itemized deduction`, () => assertSingleItemizedPhaseout());

function assertSeparateItemizedPhaseout(data = dcYear) {
  const result = dc(
    household(home, {
      status: "married-filing-jointly",
      wages: [135000, 70000],
      tenure: "owner",
      entries: { annualMortgageInterest: 35000 },
      overrides: { annualPropertyBill: 0 },
    }),
    data,
  );
  const { filing, bases } = result.income.stateReturn;
  assert.equal(filing, "separate-on-one-return");
  assert.deepEqual(
    bases.map(base => base.filingStatus),
    ["married-filing-separately", "married-filing-separately"],
  );
  for (const base of bases) {
    assert.equal(base.election, "itemized");
    assert.equal(base.returnLines.itemizedBeforeLimitation, 35000);
    assert.equal(base.returnLines.itemizedReduction, 5250, "Separate Calculation F reduction");
  }
  assert.equal(
    bases.reduce((total, base) => total + base.deduction, 0),
    29750,
  );
  assert.equal(
    bases.reduce((total, base) => total + base.taxableIncome, 0),
    175250,
  );
  assert.ok(bases[0].taxableIncome > 100000);
}

test(`${label} Calculation J applies the separate itemized threshold to combined AGI`, () =>
  assertSeparateItemizedPhaseout());

test(`${label} rounded DC table payment precedes the federal tax-table row edge`, () => assertSalt());

test(`${label} legacy cents round on D-40 before looking up the table`, () => {
  for (const [wages, taxable, tax] of [
    [82749.49, 61749, 3646],
    [82749.5, 61750, 3650],
  ]) {
    const result = dc(owner(wages, 3000, { entries: { annualMortgageInterest: 18000 } }));
    assert.equal(result.income.stateReturn.bases[0].taxableIncome, taxable);
    assert.equal(result.income.estimatedStateLocalIncomeTaxPaid.value, tax, "Rounded D-40 table payment");
  }
});

function assertChildEitc(wages: number, federal: number, district: number, data = dcYear) {
  const result = dc(owner(wages, 0, { status: "head-of-household", dependents: [child(8)] }), data);
  assert.equal(result.income.federal.earnedIncomeCredit, federal);
  assert.equal(result.credit(childEitcId), district, "DC refundable child EITC");
  assert.equal(result.tax("state-income"), (result.line(scheduleId) ?? 0) - district);
}

test(`${label} with-child EITC uses 85%, including federal phase-out rows`, () => {
  assert.equal(
    pilotAmount(params(column.incomeTax.credits, childEitcId)["federal-credit-percent"]),
    reference.eitc.federalCreditPercentWithChildren,
  );
  for (const [wages, federal, district] of [
    [23899, 4427, 3763],
    [23900, 4421, 3758],
    [51592, 3, 3],
    [51593, 0, 0],
  ]) {
    assertChildEitc(wages, federal, district);
  }
});

function assertChildlessEitc(wages: number, expected: number, data = dcYear, adultAge = 40) {
  const result = dc(parseScenario(age(owner(wages), adultAge)), data);
  assert.equal(result.credit(childlessEitcId), expected, "DC refundable childless EITC");
  assert.equal(result.tax("state-income"), (result.line(scheduleId) ?? 0) - expected);
}

test(`${label} a childless filer aged 64 still receives $664 at $15,000`, () =>
  assertChildlessEitc(15000, 664, dcYear, 64));

test(`${label} estimated childless EITC phase-in, plateau, phase-out and last refundable dollar`, () => {
  const rule = params(column.incomeTax.credits, childlessEitcId);
  assert.deepEqual(
    [
      pilotAmount(rule["phasein-rate"]),
      pilotAmount(rule["phaseout-start"]),
      pilotAmount(rule["phaseout-rate"]),
      pilotAmount(rule["minimum-age"]),
    ],
    Object.values(reference.eitc.childless),
  );
  for (const [wages, expected] of [
    [8673, 663],
    [8674, 664],
    [8679, 664],
    [8680, 664],
    [23838, 664],
    [23839, 664],
    [23840, 664],
    [23844, 664],
    [23845, 663],
    [31663, 1],
    [31664, 0],
  ])
    assertChildlessEitc(wages, expected);
});

function assertScheduleH(input: UsScenario, expected: number, data = dcYear) {
  const result = dc(input, data);
  assert.equal(result.credit(housingId), expected, "Schedule H refundable credit");
  assert.equal(result.tax("state-income"), (result.line(scheduleId) ?? 0) - result.credit(childlessEitcId) - expected);
}

test(`${label} Schedule H homeowner bands, $1,475 cap and inclusive $67,600 income limit`, () => {
  const rule = params(column.housingCredits, housingId);
  assert.deepEqual(
    rows(rule["income-contribution-bands"]).map(r => [pilotAmount(r.from), pilotAmount(r.rate)]),
    reference.scheduleH.incomeContributionBands,
  );
  assert.equal(pilotAmount(rule["senior-minimum-age"]), reference.scheduleH.seniorMinimumAge);
  assert.equal(pilotAmount(rule["senior-income-cap"]), reference.scheduleH.seniorIncomeCap);
  assert.equal(pilotAmount(rule["senior-income-contribution-rate"]), reference.scheduleH.seniorContributionPercent);
  for (const [wages, bill, credit] of [
    [24999, 1700, 950],
    [25000, 1700, 700],
    [51999, 3000, 920],
    [52000, 3000, 400],
    [50000, 3474, 1474],
    [50000, 3475, 1475],
    [50000, 3476, 1475],
    [67599, 4500, 1120],
    [67600, 4500, 1120],
    [67601, 4500, 0],
  ])
    assertScheduleH(owner(wages, bill), credit);
  assertScheduleH(
    owner(50000, 0, { overrides: { annualPropertyBill: 3000, propertyReliefAlreadyIncluded: true } }),
    1000,
  );
});

test(`${label} Schedule H uses 20% of qualifying rent and the same cap and limits`, () => {
  assert.equal(
    pilotAmount(params(column.housingCredits, housingId)["rent-property-tax-percent"]),
    reference.scheduleH.rentPropertyTaxPercent,
  );
  for (const [wages, rent, credit] of [
    [20000, 1500, 1475],
    [50000, 1200, 880],
    [67600, 1800, 940],
    [67601, 1800, 0],
  ]) {
    assertScheduleH(renter(wages, rent), credit);
  }
});

function assertInactiveChildCredit(wages: number, data = dcYear) {
  const result = dc(owner(wages, 0, { dependents: [child(3)] }), data);
  assert.equal(
    result.credit(childCreditId),
    reference.childCredit.fullYearDefault,
    "DC full-year child credit default",
  );
  assert.ok(
    result.income.stateTaxes.every(tax => !Object.hasOwn(tax.returnLines, `credit:${temporaryId}:entitlement`)),
  );
}

test(`${label} repealed and disapproved child credits stay inactive at the temporary phase-out edges`, () => {
  const rule = params(column.incomeTax.credits, temporaryId);
  const evidence = reference.childCredit;
  const initial = pilotAmount(rule["per-child"]);
  const reduction = pilotAmount(rule["phaseout-reduction"]);
  const increment = pilotAmount(rule["phaseout-increment"]);
  const threshold = pilotAmount(rule["single-head-threshold"]);
  assert.deepEqual(
    [initial, reduction, increment, threshold],
    [
      evidence.temporaryPerChild,
      evidence.temporaryPhaseoutReduction,
      evidence.temporaryPhaseoutIncrement,
      evidence.temporaryThresholds.single,
    ],
  );
  assert.equal(pilotAmount(rule["age-under"]), evidence.temporaryAgeUnder);
  assert.equal(pilotAmount(rule["joint-combined-threshold"]), evidence.temporaryThresholds["married-filing-jointly"]);
  assert.equal(pilotAmount(rule["separate-threshold"]), evidence.temporaryThresholds["married-filing-separately"]);
  assert.equal(rule["phaseout-round-increments-up"], true);
  assert.equal(rule["modelled-at-launch"], false);
  for (const [agi, temporary] of [
    [54999, 1000],
    [55000, 1000],
    [55001, 950],
    [56000, 950],
    [56001, 900],
    [74000, 50],
    [74001, 0],
  ]) {
    // Law 26-89 §2(j) uses every $1,000 or fraction over the threshold.
    assert.equal(Math.max(0, initial - reduction * Math.ceil(Math.max(0, agi - threshold) / increment)), temporary);
    assertInactiveChildCredit(agi);
  }
});

type Care = NonNullable<UsScenario["filingUnit"]["dependents"][number]["dcChildCare"]>;

function careChild(yearEndAge = 3, facts: Partial<Care> = {}) {
  return child(yearEndAge, {
    dcChildCare: {
      birthMonth: 9,
      receivedDistrictSubsidy: false,
      claimedByAnotherTaxpayer: false,
      payments: [{ qualifiedDcFacility: true, serviceMonth: 8, amountPaid: 2000 }],
      ...facts,
    },
  });
}

test(`${label} Schedule ELC uses inclusive D-40 line 19 and caps the refundable award per child`, () => {
  const rule = params(column.incomeTax.credits, careId);
  const expected = reference.keepingChildCareAffordable;
  assert.equal(pilotAmount(rule["keeping-care-maximum"]), expected.perChild);
  assert.equal(pilotAmount(rule["keeping-care-age-under"]), expected.ageUnder);
  assert.equal(rule["age-test-date"], expected.ageTestDate);
  assert.equal(rule["pre-k-eligible-expenses-through"], expected.preKExpensesThrough);
  assert.deepEqual(amounts(pilotFields(rule["keeping-care-income-limit"])), expected.incomeLimits);
  for (const [taxable, award] of [
    [184299, 1225],
    [184300, golden.childCare.atLimit],
    [184301, golden.childCare.aboveLimit],
  ]) {
    const result = dc(owner(taxable + 15000, 0, { dependents: [careChild()] }));
    assert.equal(result.income.stateReturn.bases[0].taxableIncome, taxable);
    assert.equal(result.credit(careId), award);
    assert.equal(result.tax("state-income"), result.line(scheduleId) - award);
  }
  // Calculation J is separate on one return. Both columns share the same D-40 line 19 and claim only once.
  for (const [secondWage, expectedCredit] of [
    [100300, 1225],
    [100301, 0],
  ]) {
    const result = dc(
      owner(0, 0, { wages: [114000, secondWage], status: "married-filing-jointly", dependents: [careChild()] }),
    );
    assert.equal(result.income.stateReturn.filing, "separate-on-one-return");
    assert.equal(result.credit(careId), expectedCredit);
  }
});

test(`${label} Schedule ELC tests the September birthday, August services, provider, subsidy and claimant`, () => {
  const payments = [
    { qualifiedDcFacility: true, serviceMonth: 8, amountPaid: 450 },
    { qualifiedDcFacility: true, serviceMonth: 8, amountPaid: 600 },
    { qualifiedDcFacility: true, serviceMonth: 9, amountPaid: 300 },
    { qualifiedDcFacility: false, serviceMonth: 7, amountPaid: 900 },
  ];
  const credit = (...dependents: ReturnType<typeof child>[]) => dc(owner(15000, 0, { dependents })).credit(careId);
  assert.equal(credit(careChild(4, { birthMonth: 10, payments })), golden.childCare.twoProvidersOneChild);
  assert.equal(credit(careChild(4, { birthMonth: 9, payments })), 0);
  assert.equal(credit(careChild(3, { birthMonth: 9, payments })), 1050);
  assert.equal(credit(careChild(3, { birthMonth: 10, payments })), 1225);
  assert.equal(credit(careChild(2, { receivedDistrictSubsidy: true })), 0);
  assert.equal(credit(careChild(2, { claimedByAnotherTaxpayer: true })), 0);
  assert.equal(
    credit(
      careChild(2, {
        payments: [
          { qualifiedDcFacility: true, serviceMonth: 1, amountPaid: 24.25 },
          { qualifiedDcFacility: true, serviceMonth: 2, amountPaid: 24.25 },
        ],
      }),
    ),
    49,
  );
  assert.equal(credit({ ...careChild(), childTaxCreditQualifyingChild: false }), 0);
  assert.equal(credit(child(2)), 0);
  const baby = careChild(0, { birthMonth: 9, payments });
  assert.equal(credit(careChild(), baby), golden.childCare.twoChildren);
  assert.equal(credit(baby, careChild(2, { receivedDistrictSubsidy: true })), 300);
  assert.equal(
    credit({ ...baby, eligibleSsn: false, childTaxCreditQualifyingChild: false, otherDependentCreditEligible: true }),
    300,
  );
});

test(`${label} Schedule ELC applies the cap to eligible August expenses after reimbursement`, () => {
  for (const [reimbursed, expected] of [
    [300, golden.childCare.afterReimbursement],
    [1200, 0],
  ]) {
    const payments = [{ qualifiedDcFacility: true, serviceMonth: 8, amountPaid: 1200 - reimbursed }];
    assert.equal(dc(owner(15000, 0, { dependents: [careChild(3, { payments })] })).credit(careId), expected);
  }
});

function age(input: UsScenario, adultAge: number) {
  return {
    ...input,
    filingUnit: { ...input.filingUnit, adults: input.filingUnit.adults.map(a => ({ ...a, age: adultAge })) },
  };
}

test(`${label} ELC reports unresolved employer benefits for a potentially eligible child`, () => {
  const input = owner(60000, 0, { dependents: [careChild(3, { payments: undefined })] });
  const dependent = input.filingUnit.dependents[0];
  const care = dependent.dcChildCare;
  assert.ok(care);
  input.filingUnit.dependentCare = {
    persons: [
      {
        personId: dependent.id,
        ageAtCare: 3,
        netExpenses: [{ qualifiedDcFacility: true, serviceMonth: 8, amountPaid: 0 }],
      },
    ],
    excludedDependentCareBenefits: 5000,
  };
  const assertEmployerGap = () => {
    const [gap] = incomplete(input, dcYear);
    assert.equal(gap.path, golden.childCare.unresolvedEmployerBenefit);
    assert.match(gap.reason, /issues\/679/);
  };
  assertEmployerGap();
  input.filingUnit.dependentCare.persons = [];
  delete dependent.dcChildCare;
  assertEmployerGap();
  dependent.dcChildCare = { ...care, receivedDistrictSubsidy: true };
  assert.equal(dc(input).credit(careId), 0);
  dependent.dcChildCare = { ...care, payments: [{ qualifiedDcFacility: true, serviceMonth: 8, amountPaid: 1225 }] };
  assert.equal(dc(input).credit(careId), golden.childCare.atLimit);
});

test(`${label} a legacy Schedule DC employer benefit leaves the District ELC claim unranked`, () => {
  const s = owner(60000, 0, { dependents: [child(3)] });
  s.filingUnit.paScheduleDC = {
    qualifyingExpenses: [0],
    receivedFederalCredit: false,
    excludedDependentCareBenefits: 5000,
  };
  const [gap] = incomplete(s, dcYear);
  assert.equal(gap.path, golden.childCare.legacyEmployerBenefitGap);
  assert.match(gap.reason, /issues\/679/);
});

test(`${label} the three estimated EITC inputs identify the final-form verification issue`, () => {
  const n = params(column.incomeTax.credits, noncustodialId);
  const childless = params(column.incomeTax.credits, childlessEitcId);
  for (const field of [
    n["projected-minimum-order-days"],
    n["projected-federal-credit-percent"],
    childless["phaseout-start"],
  ]) {
    assert.ok(field && typeof field === "object" && "evidence" in field);
    assert.equal(field.evidence.estimated, true);
    assert.match(field.evidence.derivation ?? "", /\/issues\/686\b/);
  }
});

test(`${label} childless EITC includes a filer turning 25 the following January 1`, () => {
  const expected = golden.childlessEitcJanuaryBirthday;
  const input = age(owner(15000), 24);
  assert.equal(dc(input).credit(childlessEitcId), expected.laterBirthdayAt24);
  assert.equal(dc(age(owner(15000), 25)).credit(childlessEitcId), expected.already25);
  input.filingUnit.adults[0].januaryFirstBirthday = true;
  assert.equal(dc(input).credit(childlessEitcId), golden.childlessEitcJanuaryBirthday.turning25);
});

type Support = NonNullable<UsScenario["filingUnit"]["dcScheduleN"]>;

function supportClaim(adultAge = 24, facts: Partial<Support> = {}, wages = 15000) {
  const input = age(owner(wages), adultAge);
  return parseScenario({
    ...input,
    filingUnit: {
      ...input.filingUnit,
      dcScheduleN: {
        claimantId: input.filingUnit.adults[0].id,
        minorChildrenLivingApartUnderOrder: 1,
        courtOrderDays: 183,
        governmentCollection: true,
        currentSupportDue: 2000,
        supportPaidByYearEnd: 2000,
        ...facts,
      },
    },
  });
}

test(`${label} Schedule N uses line 4 and the child table only for an eligible noncustodial claimant`, () => {
  const p = params(column.incomeTax.credits, noncustodialId);
  const ref = reference.eitc.noncustodial;
  assert.deepEqual(
    [
      pilotAmount(p["minimum-age"]),
      pilotAmount(p["maximum-age"]),
      pilotAmount(p["projected-minimum-order-days"]),
      pilotAmount(p["minimum-current-support-percent-paid"]),
    ],
    [ref.minimumAge, ref.maximumAge, Math.ceil(365 * ref.minimumOrderYearShare), ref.currentSupportPaidPercent],
  );
  assert.equal(pilotAmount(p["court-order-minimum-year-share"]), ref.minimumOrderYearShare);
  assert.equal(p["government-collection-required"], true);
  const result = dc(supportClaim());
  assert.equal(result.income.federal.earnedIncomeCredit, 0);
  assert.equal(result.credit(childlessEitcId), 0);
  assert.equal(result.credit(noncustodialId), golden.scheduleN.oneChild);
  assert.equal(result.tax("state-income"), -golden.scheduleN.oneChild);
  for (const facts of [
    { minorChildrenLivingApartUnderOrder: 0 },
    { courtOrderDays: 182 },
    { governmentCollection: false },
    { supportPaidByYearEnd: 1999 },
    { currentSupportDue: 0 },
  ])
    assert.equal(dc(supportClaim(24, facts)).credit(noncustodialId), golden.scheduleN.ineligible);
  assert.equal(dc(supportClaim(17)).credit(noncustodialId), 0);
  assert.equal(dc(supportClaim(18)).credit(noncustodialId), 3763);
  assert.equal(dc(supportClaim(30, {}, 34000)).credit(noncustodialId), golden.scheduleN.phaseoutAtAge30);
  assert.equal(dc(supportClaim(31, {}, 34000)).credit(noncustodialId), 0);
  assert.equal(
    dc(supportClaim(24, { minorChildrenLivingApartUnderOrder: 2 })).credit(noncustodialId),
    golden.scheduleN.twoChildren,
  );
  assert.equal(dc(supportClaim(24, {}, 51593)).credit(noncustodialId), 0);
  const ordinary = dc(supportClaim(25, {}, 22000));
  assert.equal(ordinary.income.federal.earnedIncomeCredit, 0);
  assert.equal(ordinary.credit(childlessEitcId), 664);
  assert.equal(ordinary.credit(noncustodialId), 0);
  const withChild = supportClaim();
  withChild.filingUnit.dependents = [child(6)];
  assert.equal(dc(withChild).credit(noncustodialId), 0);
  assert.throws(() => supportClaim(24, { claimantId: "absent" }), /filing adult/);
});

test(`${label} Schedule N uses AGI after the traditional 401(k) contribution`, () => {
  const input = supportClaim(24, {}, 40000);
  input.filingUnit.adults[0].traditional401kAnnual = 6000;
  const result = dc(input);
  assert.equal(result.income.federal.adjustedGrossIncome, 34000);
  assert.equal(result.credit(noncustodialId), golden.scheduleN.pretax401k);
});

type Housing = NonNullable<NonNullable<UsScenario["homeOverrides"]>["dcScheduleH"]>;
function scheduleH(input: UsScenario, facts: Housing) {
  return parseScenario({
    ...input,
    homeOverrides: { ...input.homeOverrides, home, year: input.year, dcScheduleH: facts },
  });
}

// Isolate the Schedule H worksheet using filed federal AGI. Household totals are checked in p683.
function filedCredits(income: number, bill: number, ages: number[], facts?: Housing, januaryFirstBirthday = false) {
  const input = filedCreditInput({
    jurisdiction: home,
    id: "dc-filed",
    status: ages.length === 2 ? "married-filing-jointly" : "single",
    income,
    ownerTax: bill,
    tax: 0,
    net: 0,
    expected: {},
  });
  input.data = column;
  input.filingUnit.adults = input.filingUnit.adults.map((a, i) => ({ ...a, age: ages[i], januaryFirstBirthday }));
  input.jurisdictionInputs.dcScheduleH = facts;
  return createStateCreditCalculator({ federalData: year.federal })(input);
}

test(`${label} childless EITC includes a filer turning 65 the following January 1`, () => {
  const line = `credit:${childlessEitcId}:applied`;
  assert.equal(
    completeCredit(filedCredits(15000, 0, [64], undefined, true)).returnLines[line],
    golden.childlessEitcJanuaryBirthday.turning65,
  );
  assert.equal(completeCredit(filedCredits(15000, 0, [65])).returnLines[line], 0);
  const s = age(owner(21000), 64);
  s.filingUnit.adults[0].januaryFirstBirthday = true;
  assert.equal(
    completeCredit(filedCredits(21000, 0, [64], undefined, true)).returnLines[line],
    golden.childlessEitcJanuaryBirthday.turning65,
  );
  const result = dc(s);
  assert.equal(result.credit(childlessEitcId), golden.childlessEitcJanuaryBirthday.turning65);
  assert.equal(result.bar.tax.netYearlyTax, golden.childlessEitcJanuaryBirthday.yearlyTax);
});

test(`${label} Schedule H senior claimant contribution and inclusive income cap`, () => {
  const g = golden.scheduleH;
  assertScheduleH(parseScenario(age(owner(80000, 4000), 64)), g.age64);
  for (const [claimantAge, income, bill, credit] of [
    [69, 80000, 4000, 0],
    [70, 80000, 4000, g.age70],
    [71, 92100, 4000, g.seniorIncomeCeiling],
    [70, 92101, 4000, 0],
    [70, 80049, 2550, 149],
    [70, 80050, 2550, g.contributionHalfDollar],
    [70, 80051, 2550, 148],
  ])
    assert.equal(
      completeCredit(filedCredits(income, bill, [claimantAge])).returnLines[`credit:${housingId}:applied`],
      credit,
    );
  assertScheduleH(owner(52010, 2750), 150);
});

test(`${label} Schedule H uses the selected filing adult's age`, () => {
  const credit = (ages: number[], facts: Housing) =>
    completeCredit(filedCredits(80000, 4000, ages, facts)).returnLines[`credit:${housingId}:applied`];
  for (const ages of [
    [69, 70],
    [70, 69],
  ]) {
    for (const [index, age] of ages.entries())
      assert.equal(
        credit(ages, { claimantId: `adult-${index}`, eligibleClaimantIds: ["adult-0", "adult-1"] }),
        age === 70 ? golden.scheduleH.age70 : 0,
      );
    const missing = filedCredits(80000, 4000, ages);
    assert.equal(missing.status, "incomplete");
    assert.equal(missing.gaps[0].path, "dcScheduleH.claimantId");
  }
  assertScheduleH(scheduleH(owner(50000, 3000), { claimantId: "adult-0", claimantAge: 40 }), 1000);
  for (const claimantId of [undefined, "adult-0"]) {
    const [gap] = incomplete(scheduleH(owner(15000), { claimantId, claimantAge: 70 }), dcYear);
    assert.equal(gap.path, golden.scheduleH.conflictingClaimantAge);
    assert.match(gap.reason, /#702/);
  }
});

test(`${label} missing claimant facts matter only when the two Schedule H awards differ`, () => {
  const line = `credit:${housingId}:applied`;
  // At $15,000 both contribution rates are 3%. At $50,000 both capped awards can also agree.
  for (const [income, bill, expected] of [
    [15000, 1000, seniorGoldens.lowWages.credit],
    [50000, 4000, seniorGoldens.bothSpousesCapped.credit],
    [80050, 150, seniorGoldens.bothSpousesZero.credit],
  ])
    assert.equal(completeCredit(filedCredits(income, bill, [69, 70])).returnLines[line], expected);
  const disputed = filedCredits(80000, 4000, [69], undefined, true);
  assert.equal(disputed.status, "incomplete");
  assert.equal(disputed.gaps[0].path, seniorGoldens.januaryBirthday.gap);
  assert.match(disputed.gaps[0].reason, /#702/);
  assert.equal(
    completeCredit(filedCredits(15000, 1000, [69], undefined, true)).returnLines[line],
    seniorGoldens.lowWages.credit,
  );
});

test(`${label} removing the selected spouse leaves only the DC claim incomplete`, () => {
  const s = scheduleH(owner(0, 3000, { wages: [50000, 0], status: "married-filing-jointly" }), {
    claimantId: "adult-1",
  });
  s.filingUnit.filingStatus = "single";
  s.filingUnit.adults.pop();
  const [district, michigan] = calculateHousehold(s, dcAndMichigan).results;
  assert.equal(district.incomeTax.status, "incomplete");
  assert.equal(district.incomeTax.gaps[0].path, golden.scheduleH.removedSpouseGap);
  assert.equal(district.tax.netYearlyTax, null);
  assert.equal(district.tax.eligibleForRanking, false);
  const baseline = calculateHousehold(owner(50000, 3000), dcAndMichigan).results[1];
  assert.equal(michigan.tax.eligibleForRanking, true);
  assert.deepEqual(michigan.tax, baseline.tax);
});

test(`${label} a stale Schedule H claimant matters only through the inclusive upper income limit`, () => {
  const stale = (income: number) => scheduleH(owner(income, 3000), { claimantId: "removed-spouse" });
  assert.equal(incomplete(stale(92100), dcYear)[0].path, golden.scheduleH.removedSpouseGap);
  const expected = golden.scheduleH.aboveBothIncomeCaps;
  assertScheduleH(stale(92101), expected.credit);
  const result = dc(stale(100000));
  assert.equal(result.credit(housingId), expected.credit);
  assert.equal(result.bar.tax.netYearlyTax, expected.netYearlyTax);
  assert.deepEqual(result.bar.tax, dc(owner(100000, 3000)).bar.tax);
});

test(`${label} a tax-exempt rental is ineligible even with a stale claimant`, () => {
  assertScheduleH(
    scheduleH(renter(50000, 1500), { claimantId: "removed-spouse", taxablePrivateRental: false }),
    golden.scheduleH.ineligible,
  );
});

test(`${label} Schedule H keeps the lease gap until the final term is entered`, () => {
  const input = renter(50000, 1500);
  delete input.household.qualifyingRentMonths;
  assertScheduleH(input, golden.scheduleH.lastLeaseAnnualized);
  for (const priorDcRentalMonths of [0, 1])
    assert.deepEqual(
      incomplete(scheduleH(input, { priorDcRentalMonths }), dcYear).map(g => g.path),
      [golden.scheduleH.missingFinalTerm],
    );
  assert.equal(
    incomplete(scheduleH(renter(50000, 1500, 11), { priorDcRentalMonths: 1 }), dcYear)[0].path,
    golden.scheduleH.missingFinalTerm,
  );
  assertScheduleH(scheduleH(input, { priorDcRentalMonths: 1, finalDcRentalMonths: 10, priorDcOwnerMonths: 0 }), 0);
  assertScheduleH(
    scheduleH(input, { priorDcRentalMonths: 1, finalDcRentalMonths: 11 }),
    golden.scheduleH.lastLeaseAnnualized,
  );
});

test(`${label} the DC final lease preserves Michigan's full-year paid rent`, () => {
  const input = renter(50000, 1500);
  const [district, michigan] = calculateHousehold(
    scheduleH(input, { priorDcRentalMonths: 1, finalDcRentalMonths: 11 }),
    dcAndMichigan,
  ).results;
  assert.equal(district.incomeTax.status, "complete");
  assert.equal(
    district.incomeTax.value.stateTaxes[0].returnLines[`credit:${housingId}:applied`],
    golden.scheduleH.lastLeaseAnnualized,
  );
  assert.equal(michigan.inputs.annualQualifyingRent.status, "available");
  assert.equal(michigan.inputs.annualQualifyingRent.value, 18000);
  assert.equal(michigan.incomeTax.status, "complete");
  assert.equal(
    michigan.incomeTax.value.stateTaxes[0].returnLines["credit:mi-homestead-credit:applied"],
    golden.scheduleH.michiganCreditWithFullYearRent,
  );
  assert.deepEqual(michigan.tax, calculateHousehold(input, dcAndMichigan).results[1].tax);
});

test(`${label} an explicit twelve-month DC lease prices both sides of the Michigan crossover`, () => {
  const expected = golden.scheduleH.twelveMonthDcLease;
  for (const [sharedMonths, michiganCredit] of [
    [10, expected.michiganTenMonthCredit],
    [12, expected.michiganFullYearCredit],
  ]) {
    const [district, michigan] = calculateHousehold(
      scheduleH(renter(50000, 1500, sharedMonths), { finalDcRentalMonths: 12 }),
      dcAndMichigan,
    ).results;
    assert.equal(district.incomeTax.status, "complete");
    assert.equal(michigan.incomeTax.status, "complete");
    assert.ok(district.tax.eligibleForRanking && district.tax.netYearlyTax !== null);
    assert.ok(michigan.tax.eligibleForRanking && michigan.tax.netYearlyTax !== null);
    assert.equal(
      michigan.incomeTax.value.stateTaxes[0].returnLines["credit:mi-homestead-credit:applied"],
      michiganCredit,
    );
    const dcCredit = district.incomeTax.value.stateTaxes[0].returnLines[`credit:${housingId}:applied`];
    if (sharedMonths === 10)
      assert.deepEqual(
        { dcCredit, districtTaxIsLower: district.tax.netYearlyTax < michigan.tax.netYearlyTax },
        { dcCredit: expected.dcCredit, districtTaxIsLower: true },
      );
    else assert.equal(dcCredit, expected.dcCredit);
  }
});

// Check the worksheet's own evidence as well as the credit shown by the comparison.
// The credit calculator also tracks numeric reads when it wraps the worksheet.
function assertHousingEvidence(scenario: UsScenario, expectedAmount: number, sourceGroups: string[][]) {
  const { quantities, results } = calculateHousehold(scenario, dcYear);
  const [district] = results;
  const tax = completeCredit(district.incomeTax);
  const applied = tax.stateTaxes[0].refundableCredits.find(c => c.programId === housingId);
  assert.ok(applied);
  assert.equal(applied.amount, expectedAmount);
  assert.equal(applied.evidence.estimated, sourceGroups.length > 0);
  for (const source of sourceGroups.flat()) assert.ok(applied.evidence.sources.includes(source), source);

  const program = pilotPrograms(column.housingCredits).find(p => p.id === housingId);
  assert.ok(program);
  const worksheet = districtCredits[program.program];
  assert.ok("calculate" in worksheet);
  const input = filedCreditInput({
    jurisdiction: home,
    id: housingId,
    income: tax.federal.adjustedGrossIncome,
    tax: 0,
    net: 0,
    expected: {},
  });
  const result = worksheet.calculate(
    {
      input: { ...input, filingUnit: scenario.filingUnit, quantities, jurisdictionInputs: district.inputs },
      applied: new Map(),
      entitlements: new Map(),
    },
    program,
  );
  assert.equal(result.amount, expectedAmount);
  assert.deepEqual(
    (result.evidence ?? []).map(e => ({ sources: e.sources, estimated: e.estimated })),
    sourceGroups.map(sources => ({ sources, estimated: true })),
  );
}

test(`${label} Schedule H carries the default owner bill's housing evidence`, () => {
  const input = owner(50000, 0, { entries: { homeValue: 500000 }, overrides: {} });
  assertHousingEvidence(input, golden.scheduleH.defaultOwnerBill, [["p4-sa-acs-housing"]]);
});

test(`${label} Schedule H carries the shared month and annual rent evidence when both are defaulted`, () => {
  const input = renter(50000, 1500);
  delete input.household.monthlyQualifyingRent;
  delete input.household.qualifyingRentMonths;
  assertHousingEvidence(input, golden.scheduleH.defaultSharedRent, [
    ["p4-fed-model-defaults"],
    ["p4-sa-acs-housing", "p4-fed-model-defaults"],
  ]);
});

test(`${label} explicit DC lease evidence follows the monthly rent used by Schedule H`, () => {
  const input = scheduleH(renter(50000, 1500), { finalDcRentalMonths: 12 });
  const credit = () => {
    const result = dc(input).income.stateTaxes[0].refundableCredits.find(c => c.programId === housingId);
    assert.ok(result);
    return result;
  };
  const entered = credit();
  assert.equal(entered.amount, golden.scheduleH.twelveMonthDcLease.dcCredit);
  assert.equal(entered.evidence.estimated, golden.scheduleH.twelveMonthDcLease.estimatedWithEnteredRent);
  delete input.household.qualifyingRentMonths;
  assert.deepEqual(credit(), entered);
  assertHousingEvidence(input, entered.amount, []);
  delete input.household.monthlyQualifyingRent;
  const proxy = credit();
  assert.equal(proxy.evidence.estimated, true);
  assert.ok(proxy.evidence.sources.includes("p4-sa-acs-housing"));
  assertHousingEvidence(input, proxy.amount, [["p4-sa-acs-housing"]]);
});

test(`${label} Schedule H annualizes the last DC lease and subtracts supplements after the cap`, () => {
  const g = golden.scheduleH;
  const partial = renter(50000, 1500, 11);
  const subsidized = renter(50000, 1500, 12, "subsidized");
  assertScheduleH(
    scheduleH(renter(50000, 1500), { priorDcRentalMonths: 1, finalDcRentalMonths: 11 }),
    g.lastLeaseAnnualized,
  );
  assertScheduleH(
    scheduleH(partial, { priorDcRentalMonths: 0, finalDcRentalMonths: 11, priorDcOwnerMonths: 0 }),
    g.ineligible,
  );
  assertScheduleH(scheduleH(renter(50000, 1200), { priorDcRentalMonths: 5, finalDcRentalMonths: 7 }), 880);
  assertScheduleH(
    scheduleH(subsidized, { taxablePrivateRental: true, annualRentalSupplement: 800 }),
    g.knownSupplement,
  );
  assertScheduleH(scheduleH(subsidized, { taxablePrivateRental: true, annualRentalSupplement: 1476 }), 0);
  assertScheduleH(scheduleH(subsidized, { taxablePrivateRental: true, annualRentalSupplement: 0 }), 1475);
  assertScheduleH(scheduleH(subsidized, { taxablePrivateRental: false }), 0);
  const missingRent = scheduleH(subsidized, { taxablePrivateRental: true, annualRentalSupplement: 800 });
  delete missingRent.household.monthlyQualifyingRent;
  assert.deepEqual(
    incomplete(missingRent, dcYear).map(gap => gap.path),
    ["quantities.monthlyQualifyingRent"],
  );
  assertScheduleH(
    scheduleH(renter(50000, 1500, 12, "subsidized"), {
      priorDcRentalMonths: 1,
      finalDcRentalMonths: 11,
      taxablePrivateRental: true,
      annualRentalSupplement: 800,
    }),
    675,
  );
  for (const [input, path] of [
    [partial, "quantities.qualifyingRentMonths"],
    [subsidized, "quantities.housingSubsidyStatus"],
    [scheduleH(subsidized, { annualRentalSupplement: 800 }), "quantities.housingSubsidyStatus"],
    [scheduleH(subsidized, { taxablePrivateRental: true }), "quantities.housingSubsidyStatus"],
  ] as const)
    assert.deepEqual(
      incomplete(input, dcYear).map(gap => gap.path),
      [path],
    );
  assert.throws(() => scheduleH(partial, { priorDcRentalMonths: 2, finalDcRentalMonths: 11 }), /exceed the year/);
});

function mutated(edit: (data: JurisdictionData) => void) {
  const copy = structuredClone(column);
  edit(copy);
  return { ...dcYear, jurisdictions: [copy] };
}

function setAmount(parameter: Parameter | undefined, value: number) {
  assert.ok(parameter && typeof parameter === "object" && "status" in parameter && parameter.status === "available");
  parameter.value = value;
}

test(`${label} isolated parameter mutations fail their targeted production assertions`, () => {
  const deduction = mutated(j =>
    setAmount(pilotFields(params(j.incomeTax.base, "dc-resident-base-2026")["standard-deduction"]).single, 15001),
  );
  assert.throws(() => assertSchedule(40000, 2202, deduction), /D-40 line 19/);
  const itemizedRate = mutated(j =>
    setAmount(params(j.incomeTax.base, "dc-resident-base-2026")["itemized-phaseout-rate"], 4),
  );
  assert.throws(() => assertSingleItemizedPhaseout(itemizedRate), /Single Calculation F reduction/);
  const singleItemizedThreshold = mutated(j =>
    setAmount(
      pilotFields(params(j.incomeTax.base, "dc-resident-base-2026")["itemized-phaseout-threshold"]).single,
      210000,
    ),
  );
  assert.throws(() => assertSingleItemizedPhaseout(singleItemizedThreshold), /Single Calculation F reduction/);
  const separateItemizedThreshold = mutated(j =>
    setAmount(
      pilotFields(params(j.incomeTax.base, "dc-resident-base-2026")["itemized-phaseout-threshold"])[
        "married-filing-separately"
      ],
      150000,
    ),
  );
  assert.throws(() => assertSeparateItemizedPhaseout(separateItemizedThreshold), /Separate Calculation F reduction/);
  const bracket = mutated(j => setAmount(rows(params(j.incomeTax.schedule, scheduleId).brackets)[3].rate, 8.6));
  assert.throws(() => assertSchedule(100001, 6900, bracket), /D-40 line 20/);
  const table = mutated(j =>
    setAmount(rows(params(j.incomeTax.schedule, scheduleId)["tax-table-rows"])[1234].tax, 3647),
  );
  assert.throws(() => assertSalt(table), /DC table tax to SALT/);
  const creditShare = mutated(j => setAmount(params(j.incomeTax.credits, childEitcId)["federal-credit-percent"], 100));
  assert.throws(() => assertChildEitc(23899, 4427, 3763, creditShare), /DC refundable child EITC/);
  const childlessStart = mutated(j => setAmount(params(j.incomeTax.credits, childlessEitcId)["phaseout-start"], 23840));
  assert.throws(() => assertChildlessEitc(23845, 663, childlessStart), /DC refundable childless EITC/);
  const childlessAge = mutated(j => setAmount(params(j.incomeTax.credits, childlessEitcId)["age-under"], 64));
  assert.throws(() => assertChildlessEitc(15000, 664, childlessAge, 64), /DC refundable childless EITC/);
  const childCredit = mutated(j => setAmount(params(j.incomeTax.credits, childCreditId)["annual-default"], 1000));
  assert.throws(() => assertInactiveChildCredit(55001, childCredit), /DC full-year child credit default/);
  const housingLimit = mutated(j => setAmount(params(j.housingCredits, housingId)["non-senior-income-cap"], 67599));
  assert.throws(() => assertScheduleH(owner(67600, 4500), 1120, housingLimit), /Schedule H refundable credit/);
  const rentShare = mutated(j => setAmount(params(j.housingCredits, housingId)["rent-property-tax-percent"], 19));
  assert.throws(() => assertScheduleH(renter(50000, 1200), 880, rentShare), /Schedule H refundable credit/);
});
