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
