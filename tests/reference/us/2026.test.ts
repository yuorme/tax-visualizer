// Federal and CA/TX/NY pilot references; rates exclude employee payroll and local taxes.
// Expectations are transcribed from the publisher sources, never captured from a US engine.
import assert from "node:assert/strict";
import test from "node:test";
import { federal, parameter, value, year } from "../../us/p4-fed/parameters.ts";
import { pilotAmount, pilotColumn, pilotFields, pilotPrograms } from "../../us/p4-fed/pilot-parameters.ts";
import southCentralReferences from "../../us/p4-sc/reference-values.json" with { type: "json" };
import westReferences from "../../us/p4-w/reference-values.json" with { type: "json" };

const statuses = ["single", "head-of-household", "married-filing-jointly"];

test("US 2026: Rev. Proc. 2025-32 sections 4.01/4.14 schedules, standard deductions and 37% top rate", () => {
  const starts = [
    [0, 12400, 50400, 105700, 201775, 256225, 640600],
    [0, 17700, 67450, 105700, 201750, 256200, 640600],
    [0, 24800, 100800, 211400, 403550, 512450, 768700],
  ];
  const baseTaxes = [
    [0, 1240, 5800, 17966, 41024, 58448, 192979.25],
    [0, 1770, 7740, 16155, 39207, 56631, 191171],
    [0, 2480, 11600, 35932, 82048, 116896, 206583.5],
  ];
  for (const [i, status] of statuses.entries()) {
    const at = (...keys: (string | number)[]) => value("federal-ordinary-income", "schedules", status, ...keys);
    assert.equal(at("standard-deduction"), [16100, 24150, 32200][i]);
    assert.deepEqual(
      starts[i].map((_, j) => at("brackets", j, "income-from")),
      starts[i],
    );
    assert.deepEqual(
      baseTaxes[i].map((_, j) => at("brackets", j, "tax-at-lower-bound")),
      baseTaxes[i],
    );
    assert.deepEqual(
      starts[i].map((_, j) => at("brackets", j, "rate")),
      [0.1, 0.12, 0.22, 0.24, 0.32, 0.35, 0.37],
    );
  }
});

test("US 2026: IRS EITC maxima, phaseout thresholds and enacted credit percentages", () => {
  assert.equal(value("federal-eitc", "investment-income-ceiling"), 12200);
  assert.equal(value("federal-eitc", "childless-minimum-age"), 25);
  assert.equal(value("federal-eitc", "childless-maximum-age-exclusive"), 65);
  const categories = [
    [8680, 664, 0.0765, 0.0765, 10860, 18140, 19540, 26820],
    [13020, 4427, 0.34, 0.1598, 23890, 31160, 51593, 58863],
    [18290, 7316, 0.4, 0.2106, 23890, 31160, 58629, 65899],
    [18290, 8231, 0.45, 0.2106, 23890, 31160, 62974, 70244],
  ];
  for (const [i, expected] of categories.entries()) {
    const at = (...keys: (string | number)[]) => value("federal-eitc", "categories", i, ...keys);
    assert.deepEqual(
      [
        at("earned-income-at-maximum"),
        at("maximum-credit"),
        at("phase-in-rate"),
        at("phase-out-rate"),
        at("phaseout-start", "single"),
        at("phaseout-start", "married-filing-jointly"),
        at("phaseout-complete", "single"),
        at("phaseout-complete", "married-filing-jointly"),
      ],
      expected,
    );
    assert.equal(at("phaseout-start", "head-of-household"), expected[4]);
    assert.equal(at("phaseout-complete", "head-of-household"), expected[6]);
  }
});

test("US 2026: final Schedule 8812 child, other-dependent, phaseout and ACTC parameters", () => {
  for (const [key, expected] of Object.entries({
    "child-credit": 2200,
    "other-dependent-credit": 500,
    "child-age-exclusive": 17,
    "phaseout-income-step": 1000,
    "phaseout-reduction-per-step": 50,
    "refundable-child-ceiling": 1700,
    "refundable-earned-income-floor": 2500,
    "refundable-earned-income-rate": 0.15,
    "payroll-alternative-minimum-children": 3,
  }))
    assert.equal(value("federal-child-credits", key), expected);
  for (const [i, status] of statuses.entries()) {
    assert.equal(value("federal-child-credits", "phaseout-start", status), [200000, 200000, 400000][i]);
  }
});

test("US 2026: Schedule 8812 and IRS EITC rules distinguish each credit's filer/dependent identification", () => {
  // Final Schedule 8812 instructions (2025), p. 1, and unchanged enacted 26 USC 24(h)(7), confirmed by 2026 draft.
  // IRS Who qualifies for EITC, Valid Social Security number: both joint filers must have qualifying SSNs.
  const ctc = (...keys: string[]) => parameter("federal-child-credits", "ctc-actc-identification", ...keys);
  const odc = (...keys: string[]) => parameter("federal-child-credits", "odc-identification", ...keys);
  const eitc = (...keys: string[]) => parameter("federal-eitc", "identification", ...keys);
  assert.equal(ctc("single-filer"), "qualifying-ssn");
  assert.equal(ctc("joint-filers"), "at-least-one-qualifying-ssn-and-each-ssn-or-itin");
  assert.equal(ctc("qualifying-child"), "qualifying-ssn");
  assert.equal(odc("single-filer"), "ssn-or-itin");
  assert.equal(odc("joint-filers"), "each-ssn-or-itin");
  assert.equal(odc("dependent"), "ssn-or-itin-or-atin");
  assert.equal(eitc("single-filer"), "qualifying-ssn");
  assert.equal(eitc("joint-filers"), "each-qualifying-ssn");
  assert.equal(eitc("qualifying-child"), "qualifying-ssn");
});

test("US 2026: Schedule 8812 requires CTC/ACTC qualifying SSNs before the deadline, other joint TINs on or before", () => {
  // Final 2025 Schedule 8812 instructions, p. 1: Valid SSN and the other spouse's SSN/ITIN rule.
  // The 2026 draft, printed p. 1, confirms both definitions. Exact assertions protect the different deadlines.
  const at = (key: string) => parameter("federal-child-credits", "ctc-actc-identification", key);
  assert.equal(
    at("qualifying-ssn-definition"),
    "Valid for employment and issued before the return due date, including extensions.",
  );
  assert.equal(
    at("other-joint-filer-timing"),
    "SSN or ITIN issued on or before the return due date, including extensions.",
  );
});

test("US 2026: Form 2441 uses enacted care-credit parameters and retains the dependent-care FSA plan limits", () => {
  // 26 USC 21(a)(2), (c): new rates apply after 2025; 2026 draft Form 2441 instructions, line 8, corroborate.
  // Final 2026 Publication 15-B, What's New and Table 2-1: $7,500 exclusion, $3,750 for separate returns.
  const care = (...keys: (string | number)[]) => value("federal-child-dependent-care-credit", ...keys);
  assert.equal(parameter("federal-child-dependent-care-credit", "modelled"), true);
  assert.equal(parameter("federal-child-dependent-care-credit", "refundability"), "nonrefundable");
  for (const [key, expected] of Object.entries({
    "expense-limit-one-person": 3000,
    "expense-limit-two-or-more-persons": 6000,
    "maximum-rate": 0.5,
    "intermediate-rate-floor": 0.35,
    "minimum-rate": 0.2,
    "rate-reduction-per-step": 0.01,
  }))
    assert.equal(care(key), expected);
  assert.equal(care("first-phase-down", "agi-start"), 15000);
  assert.equal(care("first-phase-down", "income-step"), 2000);
  for (const [i, status] of statuses.entries()) {
    assert.equal(care("second-phase-down", "agi-start", status), [75000, 75000, 150000][i]);
    assert.equal(care("second-phase-down", "income-step", status), [2000, 2000, 4000][i]);
  }
  assert.equal(parameter("federal-dependent-care-fsa", "modelled"), false);
  assert.equal(parameter("federal-dependent-care-fsa", "limit-unit"), "filing-unit");
  assert.equal(value("federal-dependent-care-fsa", "annual-exclusion-limit"), 7500);
  assert.equal(value("federal-dependent-care-fsa", "annual-exclusion-limit-married-filing-separately"), 3750);
});

test("US 2026: section 21/129 deemed income requires five student months or over half-year shared residence", () => {
  // 21(e)(7) defines student; 21(d)(2)(B) incorporates 21(b)(1)(C); 129(b)(2) imports the same rule.
  const student =
    "Student status under 21(e)(7) requires full-time enrollment at an educational organization during at least " +
    "5 calendar months of the tax year.";
  const residence =
    "Under 21(b)(1)(C), an incapable spouse must share the taxpayer's principal residence for more than half the tax year.";
  for (const id of ["federal-child-dependent-care-credit", "federal-dependent-care-fsa"]) {
    assert.equal(parameter(id, "modelled"), id === "federal-child-dependent-care-credit", id);
    const rule = parameter(id, "deemed-earned-income-rule");
    assert.equal(typeof rule, "string");
    assert.ok(String(rule).includes(student), `${id}: full-time enrollment in at least five calendar months`);
    assert.ok(String(rule).includes(residence), `${id}: shared principal residence for more than half the year`);
  }
});

test("US 2026: final Form 8880 saver credit bands and per-person contribution cap", () => {
  assert.equal(value("federal-savers-credit", "contribution-cap-per-adult"), 2000);
  assert.equal(value("federal-savers-credit", "minimum-age"), 18);
  const ceilings = [
    [24250, 26250, 40250],
    [36375, 39375, 60375],
    [48500, 52500, 80500],
  ];
  for (const [i, status] of statuses.entries()) {
    assert.deepEqual(
      ceilings[i].map((_, j) => value("federal-savers-credit", "schedules", status, j, "agi-through")),
      ceilings[i],
    );
    assert.deepEqual(
      ceilings[i].map((_, j) => value("federal-savers-credit", "schedules", status, j, "credit-rate")),
      [0.5, 0.2, 0.1],
    );
  }
});

test("US 2026: FTB publishes a 13.3% California top wage rate including the behavioral-health surcharge", () => {
  // FTB 2026 Tax Rate Schedules: 12.3%; Summary of Federal Income Tax Changes: 13.3% with the 1% surcharge.
  // https://www.ftb.ca.gov/forms/2026/2026-540-tax-rate-schedules.pdf
  const schedules = pilotPrograms(pilotColumn("CA").incomeTax.schedule);
  const surcharge = schedules.find(p => p.id === "ca-behavioral-health-tax");
  assert.ok(surcharge);
  assert.equal(pilotAmount(surcharge.params.rate), 0.01);
  assert.equal(pilotAmount(surcharge.params.threshold), 1000000);
  for (const status of statuses) {
    const schedule = schedules.find(p => p.id === `ca-schedule-${status}`);
    assert.ok(schedule);
    assert.ok(Array.isArray(schedule.params.brackets));
    const rate = pilotAmount(pilotFields(schedule.params.brackets.at(-1)).rate);
    assert.equal(Math.round(rate * 10000), 1230);
    assert.equal(Math.round((rate + pilotAmount(surcharge.params.rate)) * 10000) / 100, 13.3);
  }
});

test("US 2026: Texas government and Comptroller verify a zero personal wage income-tax rate", () => {
  // https://www.texas.gov/business-taxes/taxes and A Field Guide to the Taxes of Texas, December 2025, p. 1.
  const schedules = pilotPrograms(pilotColumn("TX").incomeTax.schedule);
  assert.equal(schedules.length, 1);
  const schedule = schedules[0];
  assert.equal(schedule.program, "verified-zero");
  assert.equal(schedule.evidence.estimated, false);
  assert.ok(schedule.evidence.sources.includes("p4-sc-tx-taxes"));
  assert.ok(schedule.evidence.sources.includes("p4-sc-tx-guide"));
  assert.equal(pilotAmount(schedule.params.amount), 0);
  for (const status of statuses) assert.ok(schedule.filingStatuses.includes(status as "single"));
});

test("US 2026: New York IT-2105-I publishes a 10.9% top wage rate for every supported filing status", () => {
  // https://www.tax.ny.gov/pdf/2026/inc/it2105i_2026.pdf, schedules and high-income recapture worksheets.
  const schedules = pilotPrograms(pilotColumn("NY").incomeTax.schedule);
  for (const status of statuses) {
    const schedule = schedules.find(p => p.filingStatuses.includes(status as "single"));
    assert.ok(schedule);
    assert.ok(Array.isArray(schedule.params.brackets));
    assert.equal(pilotAmount(pilotFields(schedule.params.brackets.at(-1)).rate), 10.9);
    assert.equal(pilotAmount(schedule.params["agi-flat-tax-rate"]), 10.9);
  }
});

test("US 2026: enacted AMT exemptions, 50% phaseout, taxable-excess threshold and rates", () => {
  for (const [i, status] of statuses.entries()) {
    assert.equal(value("federal-amt", "exemption", status), [90100, 90100, 140200][i]);
    assert.equal(value("federal-amt", "exemption-phaseout-start", status), [500000, 500000, 1000000][i]);
    assert.equal(value("federal-amt", "exemption-phaseout-complete", status), [680200, 680200, 1280400][i]);
  }
  assert.equal(value("federal-amt", "exemption-phaseout-rate"), 0.5);
  assert.equal(value("federal-amt", "upper-rate-start"), 244500);
  assert.equal(value("federal-amt", "lower-rate"), 0.26);
  assert.equal(value("federal-amt", "upper-rate"), 0.28);
});

test("US 2026: corrected SALT cap; medical and charitable floors; exact statutory section 68 ratio", () => {
  const at = (...keys: (string | number)[]) => value("federal-itemized-deductions", ...keys);
  assert.equal(at("salt", "maximum-deduction"), 40400);
  assert.equal(at("salt", "minimum-cap"), 10000);
  assert.equal(at("salt", "magi-phase-down-start"), 505000);
  assert.equal(at("salt", "phase-down-rate"), 0.3);
  assert.equal(at("medical", "agi-floor-rate"), 0.075);
  assert.equal(at("charity", "cash-agi-ceiling-rate"), 0.6);
  assert.equal(at("charity", "itemized-agi-floor-rate"), 0.005);
  for (const [i, status] of statuses.entries()) {
    assert.equal(at("charity", "nonitemizer-cash-limit", status), [1000, 1000, 2000][i]);
    assert.equal(at("high-income-limitation", "taxable-income-threshold", status), [640600, 640600, 768700][i]);
  }
  assert.equal(at("high-income-limitation", "numerator"), 2);
  assert.equal(at("high-income-limitation", "denominator"), 37);
  assert.equal(at("mortgage", "acquisition-debt-limit"), 750000);
  assert.equal(at("mortgage", "grandfathered-acquisition-debt-limit"), 1000000);
});

test("US 2026: IRS Notice 2025-67 deferral and Roth catch-up thresholds; FSA is separate from premiums", () => {
  for (const [key, expected] of Object.entries({
    "elective-deferral-limit": 24500,
    "catch-up-minimum-age": 50,
    "catch-up-limit": 8000,
    "higher-catch-up-minimum-age": 60,
    "higher-catch-up-maximum-age": 63,
    "higher-catch-up-limit": 11250,
    "roth-catch-up-wage-threshold": 150000,
  }))
    assert.equal(value("federal-retirement-deferrals", key), expected);
  assert.equal(value("federal-section125", "health-fsa-salary-reduction-limit"), 3400);
  assert.equal(value("federal-section125", "health-fsa-maximum-carryover"), 680);
});

test("US 2026: IRS/SSA covered wage base and employee FICA; annual Additional Medicare filing-unit thresholds", () => {
  assert.equal(value("federal-social-security", "wage-base-per-worker"), 184500);
  assert.equal(value("federal-social-security", "employee-rate"), 0.062);
  assert.equal(value("federal-medicare", "employee-rate"), 0.0145);
  assert.equal(value("federal-medicare", "additional-rate"), 0.009);
  assert.equal(value("federal-medicare", "employer-additional-withholding-threshold"), 200000);
  for (const [i, status] of statuses.entries()) {
    assert.equal(value("federal-medicare", "additional-threshold", status), [200000, 200000, 250000][i]);
  }
});

test("US 2026: KFF worker contributions, federal gasoline including LUST and exact NIST conversions", () => {
  assert.equal(federal.defaults.health.singleAnnualPremium.status, "available");
  assert.equal(federal.defaults.health.familyAnnualPremium.status, "available");
  if (federal.defaults.health.singleAnnualPremium.status === "available")
    assert.equal(federal.defaults.health.singleAnnualPremium.value, 1672);
  if (federal.defaults.health.familyAnnualPremium.status === "available")
    assert.equal(federal.defaults.health.familyAnnualPremium.value, 7471);
  assert.equal(federal.gasoline.status, "available");
  if (federal.gasoline.status === "available") {
    const period = federal.gasoline.periods[0];
    assert.deepEqual(period.effective, { from: "2026-01-01", through: "2026-12-31" });
    assert.equal(period.rate.status, "available");
    if (period.rate.status === "available") assert.equal(period.rate.value, 0.184);
  }
  for (const [key, expected] of Object.entries({ kmPerMile: 1.609344, litresPerUsGallon: 3.785411784 })) {
    const datum = federal.defaults[key as "kmPerMile" | "litresPerUsGallon"];
    assert.equal(datum.status, "available");
    if (datum.status === "available") assert.equal(datum.value, expected);
  }
});

for (const [code, programId] of [
  ["AZ", "az-flat-income-tax"],
  ["ID", "id-flat-income-tax"],
  ["NV", "nv-wage-tax-zero"],
  ["UT", "ut-flat-income-tax"],
] as const) {
  test(`US 2026: ${code} published top wage rate for each filing status`, () => {
    const column = pilotColumn(code);
    const schedules = pilotPrograms(column.incomeTax.schedule);
    const reference = westReferences[code];
    const schedule = schedules.find(p => p.id === programId);
    assert.ok(schedule);
    for (const status of statuses) assert.ok(schedule.filingStatuses.includes(status as "single"));
    assert.ok(reference.topRateSources.some(source => schedule.evidence.sources.includes(source)));
    if (code === "NV") {
      assert.equal(schedule.program, "verified-zero");
      assert.equal(schedule.evidence.estimated, false);
      assert.equal(pilotAmount(schedule.params.amount), reference.topWageRatePercent);
    } else {
      assert.equal(pilotAmount(schedule.params.rate) * 100, reference.topWageRatePercent);
    }
  });
}

test("US 2026: ADOR withholding and Utah legislative taxpayer-credit examples", () => {
  const az = pilotPrograms(pilotColumn("AZ").incomeTax.schedule).find(p => p.id === "az-flat-income-tax");
  assert.ok(az);
  const azCase = westReferences.AZ.workedCases[0];
  assert.equal(azCase.taxablePaycheck * pilotAmount(az.params.rate), azCase.withholdingBeforeExtra);

  const ut = pilotColumn("UT");
  const schedule = pilotPrograms(ut.incomeTax.schedule).find(p => p.id === "ut-flat-income-tax");
  const program = pilotPrograms(ut.incomeTax.credits).find(p => p.id === "ut-taxpayer-credit");
  assert.ok(schedule && program);
  const utCase = westReferences.UT.workedCases[0];
  const params = program.params;
  const start = pilotAmount(pilotFields(params["phaseout-start"])["married-filing-jointly"]);
  const credit =
    Math.round(utCase.deduction * pilotAmount(params["credit-rate"])) -
    Math.round((utCase.income - start) * pilotAmount(params["phaseout-rate"]));
  assert.equal(credit, utCase.credit);
  assert.equal(utCase.income * pilotAmount(schedule.params.rate) - credit, utCase.tax);
});

test("US 2026: Montana DOR published wage brackets for all supported filing statuses", () => {
  const schedules = pilotPrograms(pilotColumn("MT").incomeTax.schedule);
  for (const [index, status] of statuses.entries()) {
    const schedule = schedules.find(p => p.id === `mt-schedule-${status}`);
    assert.ok(schedule && Array.isArray(schedule.params.brackets));
    assert.ok(westReferences.MT.topRateSources.some(source => schedule.evidence.sources.includes(source)));
    const [lower, upper] = schedule.params.brackets.map(pilotFields);
    assert.equal(pilotAmount(lower.rate), 0.047);
    assert.equal(pilotAmount(upper.from), [47500, 71250, 95000][index]);
    assert.equal(pilotAmount(upper.rate) * 100, westReferences.MT.topWageRatePercent);
  }
});

test("US 2026: Wyoming State Auditor verifies zero wage income tax", () => {
  const [schedule] = pilotPrograms(pilotColumn("WY").incomeTax.schedule);
  assert.equal(schedule.id, "wy-wage-tax-zero");
  assert.equal(schedule.program, "verified-zero");
  assert.ok(westReferences.WY.topRateSources.some(source => schedule.evidence.sources.includes(source)));
  for (const status of statuses) assert.ok(schedule.filingStatuses.includes(status as "single"));
  assert.equal(pilotAmount(schedule.params.amount), westReferences.WY.topWageRatePercent);
});

test("US 2026: Colorado Blue Book current-law rate and worked calculation", () => {
  const [schedule] = pilotPrograms(pilotColumn("CO").incomeTax.schedule);
  assert.equal(schedule.id, "co-flat-income-tax");
  for (const status of statuses) assert.ok(schedule.filingStatuses.includes(status as "single"));
  const reference = westReferences.CO;
  const rate = pilotAmount(schedule.params.rate);
  assert.ok(Math.abs(rate * 100 - reference.topWageRatePercent) < 1e-12);
  const { source, taxableIncome, tax } = reference.workedCases[0];
  assert.ok(schedule.evidence.sources.includes(source));
  assert.ok(typeof taxableIncome === "number");
  assert.equal(Math.round(taxableIncome * rate), tax);
});

for (const [code, starts] of [
  ["HI", [325000, 487500, 650000]],
  ["NM", [210000, 315000, 315000]],
] as const) {
  test(`US 2026: ${code} published highest wage bracket for each filing status`, () => {
    const schedules = pilotPrograms(pilotColumn(code).incomeTax.schedule);
    const reference = westReferences[code];
    for (const [index, status] of statuses.entries()) {
      const schedule = schedules.find(p => p.id === `${code.toLowerCase()}-schedule-${status}`);
      assert.ok(schedule && Array.isArray(schedule.params.brackets));
      assert.ok(reference.topRateSources.some(source => schedule.evidence.sources.includes(source)));
      const top = pilotFields(schedule.params.brackets.at(-1));
      assert.equal(pilotAmount(top.from), starts[index]);
      assert.ok(Math.abs(pilotAmount(top.rate) * 100 - reference.topWageRatePercent) < 1e-12, status);
    }
  });
}

test("US 2026: Hawaii N-11 mandatory joint table reproduces the published Brown example", () => {
  const table = pilotPrograms(pilotColumn("HI").incomeTax.schedule).find(p => p.id === "hi-published-tax-table");
  assert.ok(table && Array.isArray(table.params.rows));
  const { taxableIncome, tax } = westReferences.HI.workedCases[0];
  assert.ok(typeof taxableIncome === "number");
  const row = table.params.rows
    .map(pilotFields)
    .find(
      fields => pilotAmount(fields.from) <= taxableIncome && taxableIncome < pilotAmount(fields["through-exclusive"]),
    );
  assert.ok(row);
  assert.equal(pilotAmount(row["married-filing-jointly"]), tax);
});

test("US 2026: Washington DOR verifies zero wage income tax", () => {
  const [schedule] = pilotPrograms(pilotColumn("WA").incomeTax.schedule);
  assert.equal(schedule.id, "wa-wage-tax-zero");
  assert.equal(schedule.program, "verified-zero");
  assert.equal(schedule.evidence.estimated, false);
  for (const status of statuses) assert.ok(schedule.filingStatuses.includes(status as "single"));
  assert.ok(westReferences.WA.topRateSources.some(source => schedule.evidence.sources.includes(source)));
  assert.equal(pilotAmount(schedule.params.amount), westReferences.WA.topWageRatePercent);
});

test("US 2026: Alaska DCRA verifies zero wage tax and DOL publishes the employee UI maximum", () => {
  const column = pilotColumn("AK");
  const reference = westReferences.AK;
  const [schedule] = pilotPrograms(column.incomeTax.schedule);
  assert.equal(schedule.id, "ak-wage-tax-zero");
  assert.equal(schedule.program, "verified-zero");
  assert.equal(schedule.evidence.estimated, false);
  for (const status of statuses) assert.ok(schedule.filingStatuses.includes(status as "single"));
  assert.ok(reference.topRateSources.some(source => schedule.evidence.sources.includes(source)));
  assert.equal(pilotAmount(schedule.params.amount), reference.topWageRatePercent);

  const unemployment = pilotPrograms(column.employeePayroll).find(program => program.id === "ak-unemployment-employee");
  assert.ok(unemployment);
  const { source, employeeRate, wageBase, annualMaximum } = reference.workedCases[0];
  assert.ok(unemployment.evidence.sources.includes(source));
  assert.equal(pilotAmount(unemployment.params.rate), employeeRate);
  assert.equal(pilotAmount(unemployment.params["wage-base-cap"]), wageBase);
  assert.equal(pilotAmount(unemployment.params["annual-maximum"]), annualMaximum);
  assert.equal(employeeRate * wageBase, annualMaximum);
});

test("US 2026: Oregon LRO top wage brackets and OR-ESTIMATE Allan and Louise example", () => {
  const schedules = pilotPrograms(pilotColumn("OR").incomeTax.schedule);
  const reference = westReferences.OR;
  for (const [index, status] of statuses.entries()) {
    const schedule = schedules.find(p => p.id === `or-schedule-${status}`);
    assert.ok(schedule && Array.isArray(schedule.params.brackets));
    assert.ok(reference.topRateSources.some(source => schedule.evidence.sources.includes(source)));
    const top = pilotFields(schedule.params.brackets.at(-1));
    assert.equal(pilotAmount(top.from), [125000, 250000, 250000][index]);
    assert.equal(pilotAmount(top.rate) * 100, reference.topWageRatePercent);
  }

  const joint = schedules.find(p => p.id === "or-schedule-married-filing-jointly");
  assert.ok(joint && Array.isArray(joint.params.brackets));
  const third = pilotFields(joint.params.brackets[2]);
  const { taxableIncome, taxBeforeCredits, taxAfterCredits } = reference.workedCases[0];
  const tax = pilotAmount(third["base-tax"]) + (taxableIncome - pilotAmount(third.from)) * pilotAmount(third.rate);
  assert.equal(Math.round(tax), taxBeforeCredits);
  // OR-ESTIMATE illustrates its earlier $260 amount and an out-of-scope political contribution credit.
  assert.equal(taxBeforeCredits - 5 * 260 - 100, taxAfterCredits);
});

const southCentralBrackets = (code: "KY" | "LA" | "OK", id: string) => {
  const schedule = pilotPrograms(pilotColumn(code).incomeTax.schedule).find(p => p.id === id);
  assert.ok(schedule && Array.isArray(schedule.params.brackets), id);
  const fields = schedule.params.brackets.map(pilotFields);
  // Oklahoma adds its final Form 511 worksheet as a published-base row; the statutory rows exclude it.
  return { schedule, rows: fields.filter(row => !row["base-tax"]), worksheet: fields.find(row => row["base-tax"]) };
};
// South Central rates are stored in percent units.
const southCentralTax = (rows: ReturnType<typeof southCentralBrackets>["rows"], income: number) =>
  rows.reduce((tax, row, i) => {
    const upper = i + 1 < rows.length ? pilotAmount(rows[i + 1].from) : Number.POSITIVE_INFINITY;
    return tax + (Math.max(0, Math.min(income, upper) - pilotAmount(row.from)) * pilotAmount(row.rate)) / 100;
  }, 0);

test("US 2026: KY, LA and OK published schedules and top wage rates for each filing status", () => {
  for (const [code, ids] of [
    ["KY", ["ky-schedule"]],
    ["LA", ["la-schedule"]],
    ["OK", ["ok-schedule-single", "ok-schedule-joint"]],
  ] as const) {
    const reference = southCentralReferences[code];
    const covered = new Set<string>();
    for (const id of ids) {
      const { schedule, rows } = southCentralBrackets(code, id);
      for (const status of schedule.filingStatuses) covered.add(status);
      assert.ok(
        reference.sources.some(source => schedule.evidence.sources.includes(source)),
        id,
      );
      assert.equal(pilotAmount(rows.at(-1)?.rate), reference.topWageRatePercent);
      const transcribed = reference.scheduleReference.schedules.find(s => s.id === id);
      assert.ok(transcribed, id);
      assert.deepEqual(
        rows.map(row => [pilotAmount(row.from), pilotAmount(row.rate)]),
        transcribed.rows,
      );
    }
    for (const status of statuses) assert.ok(covered.has(status), `${code} ${status}`);
  }
});

test("US 2026: Tennessee constitution and DOR verify zero wage income tax", () => {
  const [schedule] = pilotPrograms(pilotColumn("TN").incomeTax.schedule);
  const reference = southCentralReferences.TN;
  assert.equal(schedule.id, "tn-income-zero");
  assert.equal(schedule.program, "verified-zero");
  assert.equal(schedule.evidence.estimated, false);
  for (const status of statuses) assert.ok(schedule.filingStatuses.includes(status as "single"));
  assert.ok(reference.sources.some(source => schedule.evidence.sources.includes(source)));
  assert.equal(pilotAmount(schedule.params.amount), reference.topWageRatePercent);
});

test("US 2026: Kentucky DOR withholding formula monthly example", () => {
  const [base] = pilotPrograms(pilotColumn("KY").incomeTax.base);
  const { rows } = southCentralBrackets("KY", "ky-schedule");
  const example = southCentralReferences.KY.collectorWorkedCase;
  assert.ok(year.sources[example.source], example.source);
  assert.equal(example.monthlyWages * 12, example.annualWages);
  assert.equal(example.annualWages - pilotAmount(base.params["standard-deduction-per-return"]), example.taxableWages);
  const annual = Math.round(southCentralTax(rows, example.taxableWages) * 100) / 100;
  assert.equal(annual, example.grossAnnualTax);
  assert.equal(Math.round((annual / 12) * 100) / 100, example.monthlyWithholding);
});

test("US 2026: Louisiana RIB 26-019 deduction applied to a $75,000 single wage earner", () => {
  const [base] = pilotPrograms(pilotColumn("LA").incomeTax.base);
  const { rows } = southCentralBrackets("LA", "la-schedule");
  const example = southCentralReferences.LA.collectorWorkedCase;
  const deduction = pilotFields(base.params["standard-deduction"]).single;
  assert.ok(deduction && typeof deduction === "object" && "status" in deduction && deduction.status === "available");
  assert.equal(deduction.evidence.estimated, false);
  assert.equal(pilotAmount(deduction), example.standardDeduction);
  assert.equal(example.singleAgi - example.standardDeduction, example.taxableIncome);
  assert.equal(Math.round(southCentralTax(rows, example.taxableIncome)), example.roundedStateTaxBeforeCredits);
});

test("US 2026: Oklahoma statutory $95,000 tax and the final Form 511 worksheet bases", () => {
  const example = southCentralReferences.OK.collectorWorkedCase;
  const singleSchedule = southCentralBrackets("OK", "ok-schedule-single");
  const jointSchedule = southCentralBrackets("OK", "ok-schedule-joint");
  const single = southCentralTax(singleSchedule.rows, example.taxableIncome);
  const joint = southCentralTax(jointSchedule.rows, example.taxableIncome);
  assert.ok(Math.abs(single - example.statutorySingleBeforeRounding) < 1e-9);
  assert.equal(Math.round(single), example.publishedSingleBaseTax);
  assert.ok(Math.abs(joint - example.statutoryJointBeforeRounding) < 1e-9);
  assert.equal(Math.round(joint), example.conservativeJointRoundedTax);
  assert.equal(example.conservativeJointRoundedTax - example.publishedJointBaseTax, 1);
  // The final 2026 Form 511 packet (p. 35) keeps the $4,060 and $3,845 bases the draft printed.
  for (const [{ schedule, worksheet }, base] of [
    [singleSchedule, example.publishedSingleBaseTax],
    [jointSchedule, example.publishedJointBaseTax],
  ] as const) {
    assert.ok(worksheet && schedule.evidence.sources.includes("p414-ok-511-tax-worksheet"));
    const at = (income: number) =>
      pilotAmount(worksheet["base-tax"]) + ((income - pilotAmount(worksheet.from)) * pilotAmount(worksheet.rate)) / 100;
    assert.ok(Math.abs(at(example.taxableIncome) - base) < 1e-9);
    assert.ok(Math.abs(at(example.taxableIncome + 1000) - (base + 45)) < 1e-9);
  }
});
