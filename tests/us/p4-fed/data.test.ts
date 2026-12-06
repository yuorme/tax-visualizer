import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import type { Datum } from "../../../src/us/contracts/values.ts";
import { federal, parameter, value, year } from "./parameters.ts";

const root = path.resolve(import.meta.dirname, "../../..");
const read = (name: string) => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, name), "utf8"));
// Publisher schedule examples and independent arithmetic, documented in p4-fed.md; never engine output.
const golden = read("golden.json");
const close = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-8);
const datumValue = (datum: Datum) => {
  assert.equal(datum.status, "available");
  if (datum.status !== "available") throw new Error("missing default");
  return datum.value;
};

test("P4-fed source registry resolves to pinned publisher extracts with matching URLs", () => {
  const pins = read("sources.json") as Record<string, { path: string; sha256: string }>;
  const ids = Object.keys(year.sources).filter(id => id.startsWith("p4-fed-"));
  assert.deepEqual(Object.keys(pins).sort(), ids.sort());
  for (const id of ids) {
    const pin = pins[id];
    const bytes = fs.readFileSync(path.join(root, pin.path));
    assert.equal(createHash("sha256").update(bytes).digest("hex"), pin.sha256, id);
    assert.ok(bytes.toString().includes(`URL: ${year.sources[id].url}\n`), id);
  }
});

test("P4-fed distinguishes enacted parameters, provisional table layout and explicit model defaults", () => {
  assert.equal(federal.incomeTax.status, "available");
  if (federal.incomeTax.status !== "available") throw new Error("missing income data");
  for (const program of federal.incomeTax.programs) {
    assert.equal(program.evidence.estimated, program.id === "federal-table-layout", program.id);
    assert.deepEqual(program.filingStatuses, ["single", "head-of-household", "married-filing-jointly"]);
  }
  const draft = parameter("federal-table-layout", "regular-tax-table-income-ceiling-exclusive");
  assert.ok(draft && typeof draft === "object" && "status" in draft && draft.status === "available");
  assert.equal(draft.evidence.estimated, true);
  assert.equal(year.sources[draft.evidence.sources[0]].publicationStatus, "draft");
  for (const datum of [federal.defaults.health.singleAnnualPremium, federal.defaults.health.familyAnnualPremium]) {
    assert.equal(datum.status, "available");
    if (datum.status === "available") {
      assert.equal(datum.evidence.basis, "survey-proxy");
      assert.equal(datum.evidence.estimated, true);
      assert.ok(datum.evidence.derivation);
    }
  }
  for (const key of [
    "traditional401kAnnual",
    "roth401kAnnual",
    "annualMortgageInterest",
    "annualCharitableGifts",
    "annualUnreimbursedMedical",
  ] as const) {
    const datum = federal.defaults[key];
    assert.equal(datumValue(datum), 0);
    if (datum.status === "available") {
      assert.equal(datum.evidence.estimated, true);
      assert.equal(datum.evidence.basis, "derived");
      assert.ok(datum.evidence.derivation);
    }
  }
  assert.equal(parameter("federal-amt", "standard-deduction-allowed"), false);
  assert.equal(parameter("federal-amt", "salt-deduction-allowed"), false);
  assert.equal(parameter("federal-amt", "section68-limitation-applies"), false);
});

test("P4-fed all published cumulative bracket taxes reconcile; high-bracket worksheet cases stay independent", () => {
  for (const status of ["single", "head-of-household", "married-filing-jointly"]) {
    const at = (i: number, key: string) => value("federal-ordinary-income", "schedules", status, "brackets", i, key);
    for (let i = 1; i < 7; i++) {
      close(
        at(i - 1, "tax-at-lower-bound") + (at(i, "income-from") - at(i - 1, "income-from")) * at(i - 1, "rate"),
        at(i, "tax-at-lower-bound"),
      );
    }
  }
  for (const c of golden.scheduleCases) {
    const at = (key: string) => value("federal-ordinary-income", "schedules", c.status, "brackets", 6, key);
    close(at("tax-at-lower-bound") + (c.taxableIncome - at("income-from")) * at("rate"), c.tax);
  }
});

test("P4-fed SALT cap and floor, including the first dollar above phase-down", () => {
  const at = (key: string) => value("federal-itemized-deductions", "salt", key);
  for (const c of golden.saltCaps) {
    close(
      Math.max(
        at("minimum-cap"),
        at("maximum-deduction") - Math.max(0, c.magi - at("magi-phase-down-start")) * at("phase-down-rate"),
      ),
      c.cap,
    );
  }
});

test("P4-fed CTC step rounding and Form 8880 inclusive AGI boundaries", () => {
  const at = (key: string) => value("federal-child-credits", key);
  const threshold = value("federal-child-credits", "phaseout-start", "single");
  for (const c of golden.childPhaseouts) {
    const steps = Math.ceil(Math.max(0, c.magi - threshold) / at("phaseout-income-step"));
    assert.equal(at("child-credit") - steps * at("phaseout-reduction-per-step"), c.credit);
  }
  for (const c of golden.saverBoundaries) {
    const row = [0, 1, 2].find(i => c.agi <= value("federal-savers-credit", "schedules", c.status, i, "agi-through"));
    const rate = row === undefined ? 0 : value("federal-savers-credit", "schedules", c.status, row, "credit-rate");
    assert.equal(value("federal-savers-credit", "contribution-cap-per-adult") * rate, c.perAdultCredit);
  }
});

test("P4-fed retained care-credit parameters match statutory and Form 2441 stepped AGI boundaries", () => {
  // Independent 26 USC 21(a)(2) calculations, corroborated by draft 2026 Form 2441's line 8 schedule.
  // These are parameter checks, not implementation or engine-coverage claims.
  const at = (...keys: (string | number)[]) => value("federal-child-dependent-care-credit", ...keys);
  assert.equal(
    parameter("federal-child-dependent-care-credit", "phase-down-rounding"),
    "Round each positive excess AGI up to the next full income step, including any fraction.",
  );
  const commonCases = [
    [15000, 0.5],
    [15001, 0.49],
    [17000, 0.49],
    [17001, 0.48],
    [43000, 0.36],
    [43001, 0.35],
    [45000, 0.35],
    [45001, 0.35],
  ];
  for (const status of ["single", "head-of-household", "married-filing-jointly"]) {
    const laterCases =
      status === "married-filing-jointly"
        ? [
            [75001, 0.35],
            [150000, 0.35],
            [150001, 0.34],
            [154000, 0.34],
            [154001, 0.33],
            [206000, 0.21],
            [206001, 0.2],
            [210001, 0.2],
          ]
        : [
            [75000, 0.35],
            [75001, 0.34],
            [77000, 0.34],
            [77001, 0.33],
            [103000, 0.21],
            [103001, 0.2],
            [105001, 0.2],
          ];
    for (const [agi, expectedRate] of [...commonCases, ...laterCases]) {
      const steps = (group: string, ...keys: string[]) =>
        Math.ceil(Math.max(0, agi - at(group, "agi-start", ...keys)) / at(group, "income-step", ...keys));
      const firstRate = Math.max(
        at("intermediate-rate-floor"),
        at("maximum-rate") - steps("first-phase-down") * at("rate-reduction-per-step"),
      );
      const rate = Math.max(
        at("minimum-rate"),
        firstRate - steps("second-phase-down", status) * at("rate-reduction-per-step"),
      );
      close(rate, expectedRate);
    }
  }
  close(at("expense-limit-one-person") * at("maximum-rate"), 1500);
  close(at("expense-limit-two-or-more-persons") * at("maximum-rate"), 3000);
});

test("P4-fed retained care eligibility uses under-13 children and monthly deemed-income minima for both programs", () => {
  // 26 USC 21(b)(1)(A), (d)(2); 129(b)(2), (e)(1) imports the same rules for the exclusion.
  for (const program of ["federal-child-dependent-care-credit", "federal-dependent-care-fsa"]) {
    assert.equal(parameter(program, "modelled"), program === "federal-child-dependent-care-credit");
    assert.equal(value(program, "qualifying-child-age-exclusive"), 13);
    assert.equal(value(program, "deemed-earned-income-monthly-minimum", "one-person"), 250);
    assert.equal(value(program, "deemed-earned-income-monthly-minimum", "two-or-more-persons"), 500);
    const rule = parameter(program, "deemed-earned-income-rule");
    assert.equal(typeof rule, "string");
    assert.match(String(rule), /each month a spouse is a full-time student or incapable of self-care/);
    assert.match(String(rule), /at least the monthly minimum/);
    assert.match(String(rule), /only one spouse in any month/);
  }
});

test("P4-fed identification cases distinguish ODC ITINs, one joint CTC/ACTC SSN and two joint EITC SSNs", () => {
  const validTin = (id: string) => ["qualifying-ssn", "non-employment-ssn", "itin"].includes(id);
  const qualifyingSsn = (id: string) => id === "qualifying-ssn";
  for (const c of golden.identificationCases) {
    const program = c.credit === "eitc" ? "federal-eitc" : "federal-child-credits";
    const group =
      c.credit === "eitc" ? "identification" : c.credit === "odc" ? "odc-identification" : "ctc-actc-identification";
    const adultRule = parameter(program, group, c.adults.length === 1 ? "single-filer" : "joint-filers");
    let adultsEligible: boolean;
    switch (adultRule) {
      case "qualifying-ssn":
      case "each-qualifying-ssn":
        adultsEligible = c.adults.every(qualifyingSsn);
        break;
      case "ssn-or-itin":
      case "each-ssn-or-itin":
        adultsEligible = c.adults.every(validTin);
        break;
      case "at-least-one-qualifying-ssn-and-each-ssn-or-itin":
        adultsEligible = c.adults.some(qualifyingSsn) && c.adults.every(validTin);
        break;
      default:
        throw new Error(`unrecognized identification rule ${adultRule}`);
    }
    const childRule = parameter(program, group, c.credit === "odc" ? "dependent" : "qualifying-child");
    assert.ok(childRule === "qualifying-ssn" || childRule === "ssn-or-itin-or-atin");
    const childEligible =
      childRule === "qualifying-ssn" ? qualifyingSsn(c.dependent) : validTin(c.dependent) || c.dependent === "atin";
    assert.equal(adultsEligible && childEligible, c.eligible, JSON.stringify(c));
  }
});

test("P4-fed draft tax-table low rows and every band boundary retain the published $25/$50 layout", () => {
  const at = (...keys: (string | number)[]) => value("federal-table-layout", ...keys);
  assert.deepEqual(
    [0, 1, 2].map(i => [
      at("regular-tax-table-low-rows", i, "income-from"),
      at("regular-tax-table-low-rows", i, "income-through-exclusive"),
      at("regular-tax-table-low-rows", i, "tax"),
    ]),
    [
      [0, 5, 0],
      [5, 15, 1],
      [15, 25, 2],
    ],
  );
  assert.deepEqual(
    [0, 1].map(i => [
      at("regular-tax-table-bands", i, "income-from"),
      at("regular-tax-table-bands", i, "income-through-exclusive"),
      at("regular-tax-table-bands", i, "band-width"),
    ]),
    [
      [25, 3000, 25],
      [3000, 100000, 50],
    ],
  );
  assert.equal(at("regular-tax-table-income-ceiling-exclusive"), 100000);
  assert.equal(at("eitc-table-band-width"), 50);
});

test("P4-fed draft IRS lookup examples preserve joint $2,543 tax and the final three-child EITC $5/$0 boundary", () => {
  const at = (...keys: (string | number)[]) => value("federal-table-layout", ...keys);
  assert.equal(golden.draftLookupCases.estimated, true);
  assert.equal(year.sources[golden.draftLookupCases.source].publicationStatus, "draft");
  const example = "regular-tax-table-example";
  assert.equal(parameter("federal-table-layout", example, "filing-status"), "married-filing-jointly");
  assert.deepEqual(
    [at(example, "income-from"), at(example, "income-through-exclusive"), at(example, "tax")],
    [25300, 25350, 2543],
  );
  for (const c of golden.draftLookupCases.jointTax) {
    const lowRow = [0, 1, 2].find(
      i =>
        c.income >= at("regular-tax-table-low-rows", i, "income-from") &&
        c.income < at("regular-tax-table-low-rows", i, "income-through-exclusive"),
    );
    if (lowRow !== undefined) {
      assert.equal(at("regular-tax-table-low-rows", lowRow, "tax"), c.tax);
      continue;
    }
    const band = [0, 1].find(
      i =>
        c.income >= at("regular-tax-table-bands", i, "income-from") &&
        c.income < at("regular-tax-table-bands", i, "income-through-exclusive"),
    );
    assert.notEqual(band, undefined);
    const from = at("regular-tax-table-bands", band as number, "income-from");
    const width = at("regular-tax-table-bands", band as number, "band-width");
    const midpoint = from + Math.floor((c.income - from) / width) * width + width / 2;
    const bracketValue = (i: number, key: string) =>
      value("federal-ordinary-income", "schedules", "married-filing-jointly", "brackets", i, key);
    const bracket = [6, 5, 4, 3, 2, 1, 0].find(i => midpoint >= bracketValue(i, "income-from"));
    assert.notEqual(bracket, undefined);
    const tax =
      bracketValue(bracket as number, "tax-at-lower-bound") +
      (midpoint - bracketValue(bracket as number, "income-from")) * bracketValue(bracket as number, "rate");
    assert.equal(Math.round(tax), c.tax, `draft joint tax lookup ${c.income}`);
  }
  const row = "eitc-final-partial-row";
  assert.equal(parameter("federal-table-layout", row, "filing-status"), "married-filing-jointly");
  assert.equal(at(row, "qualifying-children"), 3);
  assert.equal(at(row, "income-from"), 70200);
  assert.equal(at(row, "income-through-exclusive"), 70244);
  assert.equal(at(row, "credit"), 5);
  assert.equal(parameter("federal-table-layout", row, "at-or-above-through"), "zero-credit");
  assert.equal(
    at(row, "income-through-exclusive"),
    value("federal-eitc", "categories", 3, "phaseout-complete", "married-filing-jointly"),
  );
  for (const c of golden.draftLookupCases.jointThreeChildEitc) {
    assert.ok(c.income >= at(row, "income-from"));
    const credit = c.income < at(row, "income-through-exclusive") ? at(row, "credit") : 0;
    assert.equal(credit, c.credit, `draft joint three-child EITC lookup ${c.income}`);
  }
});

test("P4-fed published Roth catch-up rule retains the statutory prior-year employer wage test only", () => {
  assert.equal(
    parameter("federal-retirement-deferrals", "roth-catch-up-test"),
    "Prior-calendar-year FICA wages from the plan sponsor strictly exceed the threshold.",
  );
  assert.doesNotMatch(JSON.stringify(parameter("federal-retirement-deferrals")), /proxy|current-year/);
});

test("P4-fed AMT taxable-excess worksheet uses the post-2025 50% exemption phaseout", () => {
  const c = golden.amt;
  const at = (key: string) => value("federal-amt", key);
  const exemption = Math.max(
    0,
    value("federal-amt", "exemption", c.status) -
      Math.max(0, c.amti - value("federal-amt", "exemption-phaseout-start", c.status)) * at("exemption-phaseout-rate"),
  );
  assert.equal(exemption, c.exemption);
  const excess = c.amti - exemption;
  assert.equal(excess, c.taxableExcess);
  assert.equal(
    Math.min(excess, at("upper-rate-start")) * at("lower-rate") +
      Math.max(0, excess - at("upper-rate-start")) * at("upper-rate"),
    c.tentativeMinimumTax,
  );
});

test("P4-fed employee payroll worksheets cap Social Security per worker and Additional Medicare per joint return", () => {
  const c = golden.payroll;
  const cap = value("federal-social-security", "wage-base-per-worker");
  const rate = value("federal-social-security", "employee-rate");
  assert.equal(cap * rate, c.singleWorkerAtCap);
  assert.equal(
    c.coveredWages.reduce((sum: number, pay: number) => sum + Math.min(pay, cap) * rate, 0),
    c.socialSecurity,
  );
  const wages = c.coveredWages.reduce((sum: number, pay: number) => sum + pay, 0);
  assert.equal(wages * value("federal-medicare", "employee-rate"), c.medicare);
  close(
    (wages - value("federal-medicare", "additional-threshold", "married-filing-jointly")) *
      value("federal-medicare", "additional-rate"),
    c.additionalMedicareJoint,
  );
  const base = value("federal-retirement-deferrals", "elective-deferral-limit");
  assert.equal(base + value("federal-retirement-deferrals", "catch-up-limit"), golden.retirement.ordinaryCatchupTotal);
  assert.equal(
    base + value("federal-retirement-deferrals", "higher-catch-up-limit"),
    golden.retirement.higherCatchupTotal,
  );
});

test("P4-fed deduction worksheets retain distinct floors, standard-route charity and the exact 2/37 ratio", () => {
  const c = golden.deductions;
  const at = (...keys: string[]) => value("federal-itemized-deductions", ...keys);
  assert.equal(c.medicalExpenses - c.agi * at("medical", "agi-floor-rate"), c.medicalDeduction);
  assert.equal(c.cashGifts - c.agi * at("charity", "itemized-agi-floor-rate"), c.itemizedCharity);
  assert.equal(Math.min(c.cashGifts, at("charity", "nonitemizer-cash-limit", "single")), c.nonitemizedCharitySingle);
  const limitedBase = Math.min(
    c.section68OtherwiseAllowed,
    c.section68PreDeductionIncome - at("high-income-limitation", "taxable-income-threshold", "single"),
  );
  close(
    (limitedBase * at("high-income-limitation", "numerator")) / at("high-income-limitation", "denominator"),
    c.section68Reduction,
  );
});

test("P4-fed NRCan proxy matches Canadian 2026 efficiency and exact NIST units reproduce gasoline worksheet", () => {
  const c = golden.driving;
  const weighted = (7.7 * 9.871 * 13261 + 10 * 11.506 * 15180) / (9.871 * 13261 + 11.506 * 15180);
  close(weighted, c.nrcanWeightedLitresPer100Km);
  assert.equal(Math.round(weighted * 10) / 10, datumValue(federal.defaults.drivingEfficiency));
  if (federal.defaults.drivingEfficiency.status === "available") {
    assert.equal(federal.defaults.drivingEfficiency.evidence.vintage, "2023");
    assert.equal(federal.defaults.drivingEfficiency.evidence.estimated, true);
  }
  const gallons =
    (c.miles * datumValue(federal.defaults.kmPerMile) * c.litresPer100Km) /
    100 /
    datumValue(federal.defaults.litresPerUsGallon);
  close(gallons, c.gallons);
  assert.equal(federal.gasoline.status, "available");
  if (federal.gasoline.status === "available") {
    assert.equal(Math.round(gallons * datumValue(federal.gasoline.periods[0].rate) * 100) / 100, c.gasolineTaxRounded);
  }
});
