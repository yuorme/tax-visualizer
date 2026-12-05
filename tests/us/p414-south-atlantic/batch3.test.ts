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
import { pilotAmount, pilotColumn, pilotFields, pilotPrograms } from "../p4-fed/pilot-parameters.ts";
import references from "../p4-sa/reference-values.json" with { type: "json" };
import households from "../p8b/households.json" with { type: "json" };
import { child, complete, household, incomplete, moved, near, year } from "../p414-south-central/production.ts";
import golden from "./golden-batch3.json" with { type: "json" };
import imports from "./imports-batch3.json" with { type: "json" };

const root = path.resolve(import.meta.dirname, "../../..");
const home = "US-DC";
const label = "South Atlantic batch 3 DC";
const reference = references.DC;
const column = pilotColumn("DC");
const dcYear = { ...year, jurisdictions: [column] };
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
  return household(home, { wages: [wages], tenure: "owner", overrides: { annualPropertyBill: bill }, ...options });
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

test(`${label} Keep Child Care Affordable has an inclusive taxable-income limit and lacks paid-care inputs`, () => {
  // https://github.com/yuorme/tax-visualizer/issues/622 — §47-1806.15 requires paid care and provider
  // and subsidy facts that the household cannot enter. See dc-care-dates in the batch-3 note.
  const rule = params(column.incomeTax.credits, careId);
  const expected = reference.keepingChildCareAffordable;
  assert.equal(pilotAmount(rule["keeping-care-maximum"]), expected.perChild);
  assert.equal(pilotAmount(rule["keeping-care-age-under"]), expected.ageUnder);
  assert.equal(rule["age-test-date"], expected.ageTestDate);
  assert.equal(rule["pre-k-eligible-expenses-through"], expected.preKExpensesThrough);
  assert.deepEqual(amounts(pilotFields(rule["keeping-care-income-limit"])), expected.incomeLimits);
  assert.equal(rule["modelled-at-launch"], false);
  for (const [taxable, eligible] of [
    [184299, 1225],
    [184300, 1225],
    [184301, 0],
  ]) {
    const result = dc(owner(taxable + 15000, 0, { dependents: [child(3)] }));
    assert.equal(result.income.stateReturn.bases[0].taxableIncome, taxable);
    assert.equal(result.credit(careId), golden.gaps.keepingChildCareAffordable.engineCredit);
    assert.equal(taxable <= expected.incomeLimits.single ? Math.min(2000, expected.perChild) : 0, eligible);
  }
  assert.equal(golden.gaps.keepingChildCareAffordable.eligibleReturnCredit, expected.perChild);
});

function age(input: UsScenario, adultAge: number) {
  return {
    ...input,
    filingUnit: { ...input.filingUnit, adults: input.filingUnit.adults.map(a => ({ ...a, age: adultAge })) },
  };
}

test(`${label} childless EITC age boundary needs the January 1 birthday`, () => {
  // https://github.com/yuorme/tax-visualizer/issues/622 — the carried D-40 worksheet (dc-d40 in the note)
  // includes the following January 1. The household stores an age without a birth date.
  const expected = golden.gaps.childlessEitcJanuaryBirthday;
  const input = owner(15000);
  assert.equal(dc(parseScenario(age(input, 24))).credit(childlessEitcId), expected.engineCreditAtCalendarAge24);
  // The carried worksheet includes a January 1 birthday in the preceding tax year.
  assert.equal(dc(parseScenario(age(input, 25))).credit(childlessEitcId), expected.returnCreditAtTaxAge25);
});

test(`${label} Schedule N age, court-order duration and payment tests remain outside the household inputs`, () => {
  // https://github.com/yuorme/tax-visualizer/issues/622 — §47-1806.04(g) requires custody, order and payment
  // facts outside the household contract. The 183 days and 85% multiplier are projections from that statute.
  const rule = params(column.incomeTax.credits, noncustodialId);
  const expected = reference.eitc.noncustodial;
  const min = pilotAmount(rule["minimum-age"]);
  const max = pilotAmount(rule["maximum-age"]);
  const days = pilotAmount(rule["projected-minimum-order-days"]);
  const paid = pilotAmount(rule["minimum-current-support-percent-paid"]);
  assert.deepEqual(
    [min, max, days, paid],
    [expected.minimumAge, expected.maximumAge, 183, expected.currentSupportPaidPercent],
  );
  assert.equal(pilotAmount(rule["court-order-minimum-year-share"]), expected.minimumOrderYearShare);
  assert.equal(days, Math.ceil(365 * expected.minimumOrderYearShare));
  assert.equal(rule["government-collection-required"], true);
  assert.equal(rule["modelled-at-launch"], false);
  for (const [adultAge, orderDays, percentPaid, eligible] of [
    [17, 183, 100, false],
    [18, 183, 100, true],
    [30, 183, 100, true],
    [31, 183, 100, false],
    [24, 182, 100, false],
    [24, 183, 99, false],
    [24, 183, 100, true],
  ] as const)
    assert.equal(adultAge >= min && adultAge <= max && orderDays >= days && percentPaid >= paid, eligible);
  const result = dc(parseScenario(age(owner(15000), 24)));
  assert.equal(result.income.federal.earnedIncomeCredit, 0);
  assert.equal(result.credit(childlessEitcId), 0);
  assert.equal(result.credit(noncustodialId), golden.gaps.noncustodialParent.engineCredit);
  assert.equal(
    Math.round(4427 * (pilotAmount(rule["projected-federal-credit-percent"]) / 100)),
    golden.gaps.noncustodialParent.projectedReturnCredit,
  );
});

test(`${label} Schedule H gaps preserve partial tenancy, subsidy and senior eligibility limits`, () => {
  for (const [input, gap] of [
    // https://github.com/yuorme/tax-visualizer/issues/622 — Schedule H allows annualizing the last DC lease.
    // The household cannot supply prior leases to establish full-year eligibility.
    [renter(50000, 1500, 11), golden.gaps.partialRentYear],
    // https://github.com/yuorme/tax-visualizer/issues/622 — §47-1806.06 deducts the known rental supplement.
    // The household stores subsidy status without the amount.
    [renter(50000, 1500, 12, "subsidized"), golden.gaps.subsidizedRent],
  ] as const)
    assert.deepEqual(
      incomplete(input, dcYear).map(item => item.path),
      [gap.path],
    );
  assert.equal(Math.min(1475, 12 * 1500 * 0.2 - 50000 * 0.04), golden.gaps.partialRentYear.creditIfAnnualized);
  assert.equal(
    golden.gaps.partialRentYear.creditIfAnnualized - 800,
    golden.gaps.subsidizedRent.creditWithKnownSupplement,
  );
  // https://github.com/yuorme/tax-visualizer/issues/622 — §47-1806.06 and OTR provide an age-70 route.
  // The household rejects adult ages over 64.
  const senior = owner(80000, 4000);
  assert.throws(() => parseScenario(age(senior, 70)), /<=64/);
  assertScheduleH(parseScenario(age(senior, 64)), golden.gaps.seniorScheduleH.engineCreditAtAge64);
  assert.equal(Math.min(1475, 4000 - 80000 * 0.03), golden.gaps.seniorScheduleH.returnCreditAtAge70);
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
