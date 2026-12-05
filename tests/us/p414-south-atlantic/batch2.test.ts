// South Atlantic batch 2 (MD, SC, VA, WV): imported collector columns, hand-calculated households, probes and
// references. Expectations come from docs/verification/2026/us/p414-south-atlantic.md, never from an engine capture.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { pilotAmount, pilotColumn, pilotFields, pilotPrograms } from "../p4-fed/pilot-parameters.ts";
import references from "../p4-sa/reference-values.json" with { type: "json" };
import {
  child,
  complete,
  household,
  incomplete,
  moved,
  near,
  type PacketKind,
  registerHouseholdTests,
  year,
} from "../p414-south-central/production.ts";
import golden from "./golden-batch2.json" with { type: "json" };
import imports from "./imports-batch2.json" with { type: "json" };

const root = path.resolve(import.meta.dirname, "../../..");
const label = "South Atlantic batch 2";
type Status = UsScenario["filingUnit"]["filingStatus"];
type Code = "MD" | "SC" | "VA" | "WV";
type Field = Parameters<typeof pilotFields>[0];

const packetNames: Record<PacketKind, string> = {
  housing: "housing",
  driving: "driving",
  spending: "irs-spending",
  local: "local-income",
};
function packetFile(code: string, kind: PacketKind) {
  const file = fileURLToPath(new URL(`../p4-sa/inputs/derive/${code}-${packetNames[kind]}.json`, import.meta.url));
  return fs.existsSync(file) ? file : undefined;
}

test(`${label} files match collector commit e5c15f6 byte for byte, except reviewed changes`, () => {
  assert.equal(imports.commit, "e5c15f62c23d13b2a32b29edd7386f59c5392011");
  assert.equal(imports.files.length, 88);
  const changed: string[] = [];
  for (const file of imports.files) {
    const bytes = fs.readFileSync(path.join(root, file.path));
    const expected = "productionSha256" in file ? file.productionSha256 : file.sha256;
    assert.equal(createHash("sha256").update(bytes).digest("hex"), expected, file.path);
    if ("change" in file) changed.push(file.path);
  }
  assert.deepEqual(
    changed,
    imports.jurisdictions.map(code => `data/us/2026/south-atlantic/${code}.yaml`),
  );
  for (const code of imports.jurisdictions) assert.ok(year.jurisdictions.some(j => j.jurisdiction === `US-${code}`));
});

for (const code of ["MD", "SC", "VA", "WV"] as const)
  registerHouseholdTests(`US-${code}`, golden[code], label, packetFile);

test(`${label} MD and WV local-income packets reproduce their defaults`, () => {
  for (const code of ["MD", "WV"]) assert.ok(packetFile(code, "local"), code);
  for (const code of ["SC", "VA"]) assert.equal(packetFile(code, "local"), undefined, code);
  for (const code of ["MD", "WV"] as const) {
    const local = pilotColumn(code).localIncome;
    assert.equal(local.status, "available");
    if (local.status !== "available") continue;
    const reference = references[code].localEffectivePercentOfGross;
    assert.equal(pilotAmount(local.countyEffectivePercentOfGross), reference.county, code);
    assert.equal(pilotAmount(local.cityEffectivePercentOfGross), reference.city, code);
  }
});

// Known engine gap, kept visible: Virginia's separate-return candidate (two Forms 760, status 3) cannot allocate a
// dependent, so the whole household is incomplete even though the joint return with the spouse tax adjustment is
// cheaper than either allocation. A fix fails this test and is then pinned to the hand-calculated joint result.
test(`${label} VA renting family: dependent allocation gap blocks the cheaper joint return`, () => {
  const gaps = incomplete(moved("tx-renting-family", "US-VA"), year);
  assert.deepEqual(
    gaps.map(gap => gap.path),
    [golden.gaps["VA tx-renting-family"].engineGap],
  );
  const expected = golden.gaps["VA tx-renting-family"].expected;
  const tax = (taxable: number) => Math.round(scheduleTax(bracketRows("VA"), taxable));
  const exemption = references.VA.personalExemption;
  assert.equal(95000 - references.VA.standardDeductions["married-filing-jointly"] - 3 * exemption, 74710);
  assert.equal(tax(74710), expected.jointTax);
  assert.equal(expected.jointTax - expected.spouseTaxAdjustment, expected.lines["state-income"]);
  const single = references.VA.standardDeductions["married-filing-separately"];
  assert.deepEqual(
    [
      tax(55000 - single - 2 * exemption) + tax(40000 - single - exemption),
      tax(55000 - single - exemption) + tax(40000 - single - 2 * exemption),
    ].sort(),
    expected.separateAlternatives,
  );
  for (const alternative of expected.separateAlternatives) assert.ok(alternative > expected.lines["state-income"]);
  near(
    Object.values(expected.lines).reduce((a, b) => a + b, 0),
    expected.netYearlyTax,
    "expected yearly tax",
  );
});

interface Probe {
  home: Code;
  name: string;
  status?: string;
  wages: number[];
  children?: number[];
  owner?: { annualMortgageInterest: number; homeValue: number; annualPropertyBill: number };
  taxable: number[];
  schedule: number[];
  state: number;
  credits?: Record<string, number>;
  federalEitc?: number;
}

function scenario(spec: Probe) {
  const { owner } = spec;
  return household(`US-${spec.home}`, {
    status: spec.status as Status | undefined,
    wages: spec.wages,
    dependents: (spec.children ?? []).map(age => child(age)),
    tenure: owner ? "owner" : "renter",
    entries: owner ? { annualMortgageInterest: owner.annualMortgageInterest, homeValue: owner.homeValue } : undefined,
    overrides: owner ? { annualPropertyBill: owner.annualPropertyBill } : undefined,
  });
}

const scheduleLines: Record<Code, string[]> = {
  MD: ["md-single-schedule", "md-joint-head-schedule"],
  SC: ["sc-two-bracket-wage-tax"],
  VA: ["va-resident-schedule"],
  WV: ["wv-full-schedule", "wv-separate-schedule"],
};
const payrollLine: Record<Code, string> = {
  MD: "md-no-2026-famli-contribution",
  SC: "sc-employee-program-default",
  VA: "va-no-2026-paid-leave-contribution",
  WV: "wv-employee-program-default",
};
const localPercent = (code: Code) =>
  code === "MD" || code === "WV" ? references[code].localEffectivePercentOfGross : { county: 0, city: 0 };

for (const expected of golden.probes as Probe[]) {
  test(`${label} ${expected.home} probe: ${expected.name}`, () => {
    const result = complete(scenario(expected));
    const { bases } = result.income.stateReturn;
    assert.deepEqual(
      bases.map(base => base.taxableIncome),
      expected.taxable,
    );
    for (const base of bases) assert.equal(base.federalTaxSubtraction, 0);
    assert.deepEqual(
      result.income.stateTaxes.map(tax =>
        scheduleLines[expected.home].reduce((sum, id) => sum + (tax.returnLines[id] ?? 0), 0),
      ),
      expected.schedule,
    );
    for (const [id, amount] of Object.entries(expected.credits ?? {})) near(result.credit(id), amount, id);
    if (expected.federalEitc !== undefined)
      near(result.income.federal.earnedIncomeCredit, expected.federalEitc, "federal EITC");
    near(result.tax("state-income"), expected.state, "state income tax");
    near(result.tax(payrollLine[expected.home]), 0, "state payroll");
    const gross = expected.wages.reduce((a, b) => a + b, 0);
    const local = localPercent(expected.home);
    near(result.tax("county-income"), (local.county / 100) * gross, "county income tax");
    near(result.tax("city-income"), (local.city / 100) * gross, "city income tax");
    // None of the four deducts federal income tax, so the yearly total is FICA, federal and state tax, the local
    // lines and any entered property bill.
    const others = result.bar.tax.lines
      .filter(line => !["federal-income", "state-income", "sales", "property"].includes(line.id))
      .reduce((sum, line) => sum + (line.amount ?? Number.NaN), 0);
    near(
      result.bar.tax.netYearlyTax,
      others +
        (result.tax("federal-income") ?? Number.NaN) +
        expected.state +
        (expected.owner?.annualPropertyBill ?? 0),
      "yearly tax",
    );
  });
}

// Published references, transcribed from the extracts and checked against the data, never the engine.
const scheduleRows = (code: Code, index = 0) => {
  const program = pilotPrograms(pilotColumn(code).incomeTax.schedule)[index];
  return (program.params.brackets as Field[])
    .map(pilotFields)
    .map(row => [pilotAmount(row.from), pilotAmount(row.rate)]);
};
const bracketRows = (code: Code) => scheduleRows(code);
const scheduleTax = (rows: number[][], income: number) =>
  rows.reduce(
    (tax, [from, rate], i) => tax + (Math.max(0, Math.min(income, rows[i + 1]?.[0] ?? Infinity) - from) * rate) / 100,
    0,
  );
const program = (code: Code, set: "base" | "credits" | "schedule", id: string) => {
  const found = pilotPrograms(pilotColumn(code).incomeTax[set]).find(p => p.id === id);
  assert.ok(found, `${code} ${id}`);
  return found.params;
};
const housingProgram = (code: Code, id: string) => {
  const found = pilotPrograms(pilotColumn(code).housingCredits).find(p => p.id === id);
  assert.ok(found, `${code} ${id}`);
  return found.params;
};
const byStatus = (value: unknown) =>
  Object.fromEntries(
    Object.entries(pilotFields(value as Field)).map(([status, amount]) => [status, pilotAmount(amount)]),
  );
const bands = (value: unknown, from: string, amount: string) =>
  (value as Field[]).map(pilotFields).map(row => [pilotAmount(row[from]), pilotAmount(row[amount])]);
// Each table row taxes its midpoint at the schedule and rounds half up; the first row is $0 (Maryland prints $0 for
// $0-$50 although its midpoint would round to $1).
const tableMismatches = (code: Code) => {
  const [first] = pilotPrograms(pilotColumn(code).incomeTax.schedule);
  const rows = (first.params["tax-table-rows"] as Field[]).map(pilotFields);
  const schedule = bracketRows(code);
  return rows.filter((row, index) => {
    const mid = (pilotAmount(row.from) + pilotAmount(row.below)) / 2;
    const tax = index === 0 ? 0 : Math.floor(scheduleTax(schedule, mid) + 0.5 + 1e-9);
    return tax !== pilotAmount(row.tax);
  }).length;
};

test("US 2026: South Atlantic batch 2 published top rates and transcribed schedules", () => {
  for (const code of ["MD", "SC", "VA", "WV"] as const) {
    const reference = references[code];
    for (const source of reference.sources) assert.ok(year.sources[source], `${code} ${source}`);
    assert.deepEqual(bracketRows(code), reference.schedule, code);
    assert.equal(Math.max(...reference.schedule.map(([, rate]) => rate)), reference.topWageRatePercent, code);
  }
  assert.deepEqual(scheduleRows("MD", 1), references.MD.jointSchedule);
  assert.equal(scheduleTax(references.MD.schedule, 500000), references.MD.scheduleBaseAt500000);
  assert.deepEqual(scheduleRows("WV", 1), references.WV.separateSchedule);
  assert.equal(scheduleTax(references.WV.schedule, 60000), references.WV.baseOver60000);
  assert.equal(scheduleTax(references.WV.separateSchedule, 30000), references.WV.separateBaseOver30000);
  // SC1040TT, MD and WV tables: every row is the schedule tax on the row midpoint, rounded half up.
  for (const code of ["MD", "SC", "WV"] as const) assert.equal(tableMismatches(code), 0, code);
  const sc = pilotPrograms(pilotColumn("SC").incomeTax.schedule)[0].params;
  assert.equal(pilotAmount(sc["upper-bracket-offset"]), references.SC.upperBracketOffset);
  // The offset form of the SC schedule equals the bracket form at every upper-rate income.
  for (const income of [30000, 64050, 100000])
    assert.ok(Math.abs(scheduleTax(references.SC.schedule, income) - (0.0521 * income - 966)) < 1e-9, `${income}`);
  for (const code of ["MD", "SC", "WV"] as const) {
    const params = pilotPrograms(pilotColumn(code).incomeTax.schedule)[0].params;
    assert.equal(pilotAmount(params["table-below"]), 100000, code);
  }
});

test("US 2026: Maryland deductions, exemptions, credits and renters' credit", () => {
  const reference = references.MD;
  const base = program("MD", "base", "md-resident-base");
  assert.equal(byStatus(base["standard-deduction"]).single, reference.standardDeductionSingle);
  const exemptions = pilotFields(base["exemption-bands"] as Field);
  for (const [group, table] of Object.entries(reference.exemptionBands))
    assert.deepEqual(bands(exemptions[group], "agi-above", "per-person"), table, group);
  assert.equal(pilotAmount(base["two-income-subtraction-cap"]), reference.twoIncomeSubtractionCap);
  assert.equal(pilotAmount(base["itemized-phaseout-rate"]), reference.itemizedPhaseout.ratePercent);
  assert.equal(byStatus(base["itemized-phaseout-threshold"]).single, reference.itemizedPhaseout.singleThreshold);
  const child = program("MD", "credits", "md-child-credit");
  assert.equal(pilotAmount(child["per-child"]), reference.childCredit.perChild);
  assert.equal(pilotAmount(child["income-phaseout-start"]), reference.childCredit.threshold);
  assert.equal(pilotAmount(child["phaseout-step"]), reference.childCredit.step);
  assert.equal(pilotAmount(child["reduction-per-step-per-child"]), reference.childCredit.reductionPerStep);
  assert.equal(pilotAmount(child["ordinary-age-under"]), reference.childCredit.ageUnder);
  const eitc = program("MD", "credits", "md-eitc-reconciliation");
  assert.equal(pilotAmount(eitc["nonrefundable-federal-percent"]), reference.eitc.nonrefundablePercent);
  assert.equal(pilotAmount(eitc["refundable-federal-percent"]), reference.eitc.refundablePercent);
  assert.equal(pilotAmount(eitc["unmarried-childless-percent"]), reference.eitc.childlessPercent);
  const renters = housingProgram("MD", "md-renters-credit");
  assert.equal(pilotAmount(renters["rent-property-tax-percent"]), reference.renters.rentPercent);
  assert.equal(pilotAmount(renters.maximum), reference.renters.maximum);
  assert.deepEqual(bands(renters["income-contribution-bands"], "from", "rate"), reference.renters.contributionBands);
  assert.equal(pilotAmount(renters["minimum-age"]), reference.renters.minimumAge);
  assert.equal(pilotAmount(renters["dependent-age-under"]), reference.renters.dependentAgeUnder);
  assert.equal(pilotAmount(renters["minimum-rental-months"]), reference.renters.minimumRentalMonths);
  assert.equal(pilotAmount(renters["eligibility-age-lookback"]), reference.renters.ageLookbackYears);
  assert.equal(pilotAmount(renters["minimum-credit"]), reference.renters.minimumCredit);
  const owners = housingProgram("MD", "md-homeowners-credit");
  assert.equal(pilotAmount(owners["minimum-credit"]), reference.ownersMinimumCredit);
  // Chart 2's published limits follow the supplement's intercept and increment.
  const first = pilotAmount(renters["income-first-person"]);
  const next = pilotAmount(renters["income-additional-person"]);
  for (const [persons, limit] of reference.renters.chart2) assert.equal(first + next * (persons - 1), limit);
  const [famli] = pilotPrograms(pilotColumn("MD").employeePayroll);
  assert.equal(pilotAmount(famli.params["annual-amount"]), reference.famliEmployeeAnnual);
});

test("US 2026: South Carolina SCIAD, dependent deductions and credits", () => {
  const reference = references.SC;
  const base = program("SC", "base", "sc-agi-sciad-base");
  assert.deepEqual(byStatus(base["sciad-maximum"]), reference.sciad.maximum);
  assert.deepEqual(byStatus(base["sciad-phaseout-start"]), reference.sciad.start);
  assert.deepEqual(byStatus(base["sciad-phaseout-end"]), reference.sciad.end);
  assert.equal(pilotAmount(base["sciad-rounding-increment"]), reference.sciad.roundingIncrement);
  assert.equal(pilotAmount(base["dependent-exemption"]), reference.dependentExemption);
  assert.equal(pilotAmount(base["additional-under-six-deduction"]), reference.underSixDeduction);
  assert.equal(pilotAmount(base["additional-dependent-age-exclusive"]), reference.underSixAgeExclusive);
  const earner = program("SC", "credits", "sc-two-wage-earner");
  assert.equal(pilotAmount(earner["lower-spouse-income-percent"]), reference.twoWageEarner.percent);
  assert.equal(pilotAmount(earner["lower-spouse-income-cap"]), reference.twoWageEarner.incomeCap);
  assert.equal(pilotAmount(earner["credit-cap"]), reference.twoWageEarner.creditCap);
  const eitc = program("SC", "credits", "sc-capped-eitc");
  assert.equal(pilotAmount(eitc["federal-credit-multiplier"]), reference.eitc.multiplier);
  assert.equal(pilotAmount(eitc["annual-cap"]), reference.eitc.cap);
});

test("US 2026: Virginia deductions, spouse tax adjustment example and itemized limitation", () => {
  const reference = references.VA;
  const base = program("VA", "base", "va-resident-base");
  assert.deepEqual(byStatus(base["standard-deduction"]), reference.standardDeductions);
  assert.equal(pilotAmount(base["per-person-exemption"]), reference.personalExemption);
  assert.deepEqual(byStatus(base["filing-threshold"]), reference.filingThresholds);
  assert.equal(pilotAmount(base["itemized-phaseout-rate"]), reference.itemizedLimitation.ratePercent);
  assert.equal(pilotAmount(base["itemized-phaseout-maximum-percent"]), reference.itemizedLimitation.maximumPercent);
  const thresholds = byStatus(base["itemized-phaseout-threshold"]);
  assert.equal(thresholds.single, reference.itemizedLimitation.singleThreshold);
  assert.equal(thresholds["married-filing-jointly"], reference.itemizedLimitation.jointThreshold);
  const salt = byStatus(base["sales-income-salt-cap"]);
  assert.equal(salt.single, reference.saltCap.single);
  assert.equal(salt["married-filing-separately"], reference.saltCap["married-filing-separately"]);
  const sta = program("VA", "credits", "va-spouse-tax-adjustment");
  assert.equal(pilotAmount(sta.maximum), reference.spouseTaxAdjustment.maximum);
  assert.equal(pilotAmount(sta["split-threshold"]), reference.spouseTaxAdjustment.splitThreshold);
  assert.equal(pilotAmount(sta["joint-threshold"]), reference.spouseTaxAdjustment.jointThreshold);
  // Form 760 line 17 example: $47,000 joint, $12,000 smaller share; worksheet lines 6-12.
  const { example } = reference.spouseTaxAdjustment;
  const tax = (income: number) => Math.round(scheduleTax(bracketRows("VA"), income));
  assert.equal(tax(example.jointTaxable), example.tax);
  const larger = example.jointTaxable - example.smaller;
  const half = example.jointTaxable / 2;
  assert.equal(example.tax - tax(Math.min(example.smaller, half)) - tax(Math.max(larger, half)), example.adjustment);
  const low = program("VA", "credits", "va-low-income-credit-election");
  assert.equal(pilotAmount(low["low-income-per-person"]), reference.lowIncomeCredit.perPerson);
  assert.equal(pilotAmount(low["federal-eitc-percent"]), reference.lowIncomeCredit.eitcPercent);
});

test("US 2026: West Virginia exemption, low-income exclusion, family tax credit and HEPTC", () => {
  const reference = references.WV;
  assert.equal(
    pilotAmount(program("WV", "base", "wv-resident-base")["per-person-exemption"]),
    reference.personalExemption,
  );
  const exclusion = program("WV", "base", "wv-low-income-earned-income-exclusion");
  const limits = byStatus(exclusion["agi-eligibility-maximum"]);
  const maxima = byStatus(exclusion["exclusion-maximum"]);
  for (const [status, amount] of Object.entries(reference.lowIncomeExclusion)) {
    assert.equal(limits[status], amount, status);
    assert.equal(maxima[status], amount, status);
  }
  const ftc = program("WV", "credits", "wv-family-tax-credit");
  assert.equal(pilotAmount(ftc["phaseout-step"]), reference.familyTaxCredit.step);
  assert.equal(pilotAmount(ftc["separate-phaseout-step"]), reference.familyTaxCredit.separateStep);
  assert.equal(pilotAmount(ftc["credit-step"]), reference.familyTaxCredit.creditStepPercent);
  assert.equal(pilotAmount(ftc["phaseout-end-above-poverty"]), reference.familyTaxCredit.endAbovePoverty);
  assert.equal(pilotAmount(ftc["separate-threshold-percent"]), reference.familyTaxCredit.separateThresholdPercent);
  const heptc = housingProgram("WV", "wv-homestead-excess-property-tax-credit");
  assert.equal(pilotAmount(heptc["income-contribution-percent"]), reference.heptc.incomePercent);
  assert.equal(pilotAmount(heptc.maximum), reference.heptc.maximum);
  assert.equal(pilotAmount(heptc["poverty-eligibility-multiplier"]), reference.heptc.povertyMultiplier);
  assert.equal(pilotAmount(heptc["minimum-refund"]), reference.heptc.minimumRefund);
});

test("US 2026: South Atlantic batch 2 default-input references match the columns", () => {
  for (const code of ["MD", "SC", "VA", "WV"] as const) {
    const reference = references[code].defaults;
    const column = pilotColumn(code);
    assert.equal(pilotAmount(column.sales.combinedRate), reference.combinedSalesPercent, code);
    assert.equal(pilotAmount(column.housing.medianOwnerValue), reference.medianOwnerValue, code);
    assert.equal(pilotAmount(column.housing.aggregateOwnerTaxes), reference.aggregateOwnerTaxes, code);
    assert.equal(pilotAmount(column.housing.aggregateOwnerValue), reference.aggregateOwnerValue, code);
    assert.equal(pilotAmount(column.housing.monthlyGrossRent), reference.monthlyGrossRent, code);
    assert.ok(column.driving.gasoline.status === "available");
    assert.deepEqual(
      column.driving.gasoline.periods.map(period => pilotAmount(period.rate)),
      reference.gasolinePerGallon,
      code,
    );
  }
});
