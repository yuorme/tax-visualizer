// South Central batch 4 (MS): imported collector column, hand-calculated households, probes and references.
// Expectations come from docs/verification/2026/us/p414-south-central.md, never from an engine capture.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { pilotAmount, pilotColumn, pilotFields, pilotPrograms } from "../p4-fed/pilot-parameters.ts";
import references from "../p4-sc/reference-values.json" with { type: "json" };
import golden from "./golden-batch4.json" with { type: "json" };
import imports from "./imports-batch4.json" with { type: "json" };
import { child, complete, household, incomplete, near, registerHouseholdTests, year } from "./production.ts";

const root = path.resolve(import.meta.dirname, "../../..");
const label = "South Central batch 4";
type Status = UsScenario["filingUnit"]["filingStatus"];

interface ProbeSpec {
  name: string;
  status?: string;
  wages: number[];
  children?: number[];
  relationship?: string;
  monthsInHome?: number;
  medical?: number;
  owner?: { annualMortgageInterest: number; homeValue: number; annualPropertyBill: number };
}

interface Probe extends ProbeSpec {
  bases?: {
    filingStatus: string;
    election: string;
    deduction: number;
    exemptions: number;
    taxableIncome: number;
    schedule: number;
  }[];
  combined?: { deduction: number; exemptions: number; taxableIncome: number; jointTax: number };
  federalTaxable?: number;
  state: number;
}

function scenario(spec: ProbeSpec) {
  const dependents = (spec.children ?? []).map(age =>
    child(age, {
      id: `child-${age}`,
      ...(spec.relationship ? { relationship: spec.relationship as "sibling" } : {}),
      ...(spec.monthsInHome === undefined ? {} : { monthsInHome: spec.monthsInHome }),
    }),
  );
  const { owner } = spec;
  return household("US-MS", {
    status: spec.status as Status | undefined,
    wages: spec.wages,
    dependents,
    tenure: owner ? "owner" : "renter",
    entries: {
      annualTaxableSpending: 0,
      annualMiles: 0,
      annualUnreimbursedMedical: spec.medical ?? 0,
      ...(owner ? { annualMortgageInterest: owner.annualMortgageInterest, homeValue: owner.homeValue } : {}),
    },
    overrides: owner ? { annualPropertyBill: owner.annualPropertyBill } : undefined,
  });
}

test(`${label} files match collector commit 89bcccf except the reviewed Mississippi column`, () => {
  assert.equal(imports.commit, "89bcccffca9837c80d18a55f3b03a8ae8230ddb5");
  assert.equal(imports.files.length, 12);
  for (const file of imports.files) {
    const bytes = fs.readFileSync(path.join(root, file.path));
    const reviewed = file.path === "data/us/2026/south-central/MS.yaml";
    if (reviewed) assert.equal(file.change, "#764 code 44, #836");
    const hash = createHash("sha256").update(bytes).digest("hex");
    assert.equal(hash, reviewed ? file.productionSha256 : file.sha256, file.path);
    assert.equal(hash !== file.sha256, reviewed, file.path);
  }
  for (const code of imports.jurisdictions) assert.ok(year.jurisdictions.some(j => j.jurisdiction === `US-${code}`));
});

registerHouseholdTests("US-MS", golden.MS, label);

for (const expected of golden.probes as Probe[]) {
  test(`${label} MS probe: ${expected.name}`, () => {
    const ms = complete(scenario(expected));
    const { bases } = ms.income.stateReturn;
    const schedules = bases.map(
      base => ms.income.stateTaxes.find(tax => tax.unitId === base.unitId)?.returnLines["ms-schedule"],
    );
    for (const base of bases) {
      assert.equal(base.federalTaxSubtraction, 0);
      assert.ok(base.taxableIncome >= 0);
    }
    if (expected.combined) {
      // Spouses may divide the deduction and exemptions in any way, so only the totals are fixed. Each column
      // keeps its own $10,000 zero band, which makes the combined return cheaper than the joint one.
      const want = expected.combined;
      assert.equal(bases.length, 2);
      for (const base of bases) assert.equal(base.filingStatus, "married-filing-separately");
      const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
      assert.equal(sum(bases.map(base => base.deduction)), want.deduction);
      assert.equal(sum(bases.map(base => base.exemptions)), want.exemptions);
      assert.equal(sum(bases.map(base => base.taxableIncome)), want.taxableIncome);
      assert.equal(sum(schedules.map(amount => amount ?? Number.NaN)), expected.state);
      assert.ok(expected.state < want.jointTax);
    } else {
      assert.ok(expected.bases);
      assert.equal(bases.length, expected.bases.length);
      expected.bases.forEach((want, i) => {
        assert.equal(bases[i].filingStatus, want.filingStatus);
        assert.equal(bases[i].election, want.election);
        assert.equal(bases[i].deduction, want.deduction);
        assert.equal(bases[i].exemptions, want.exemptions);
        assert.equal(bases[i].taxableIncome, want.taxableIncome);
        assert.equal(schedules[i], want.schedule, "ms-schedule");
      });
    }
    if (expected.federalTaxable !== undefined)
      near(ms.income.federal.taxableIncome, expected.federalTaxable, "federal taxable");
    assert.equal(ms.line("credit:ms-common-case-credits:applied"), 0);
    near(ms.tax("state-income"), expected.state, "state income tax");
    // Mississippi allows no federal income tax deduction, so the yearly total is FICA, federal and state tax,
    // plus the entered property bill for owners.
    const fica = ms.bar.tax.lines
      .filter(line => line.id.startsWith("federal-") && line.id !== "federal-income")
      .reduce((sum, line) => sum + (line.amount ?? Number.NaN), 0);
    const property = expected.owner?.annualPropertyBill ?? 0;
    near(
      ms.bar.tax.netYearlyTax,
      fica + (ms.tax("federal-income") ?? Number.NaN) + expected.state + property,
      "yearly tax",
    );
  });
}

// Head of Family facts the scenario cannot state stay visible as coverage gaps (#578 tracks the support fact).
for (const expected of golden.gaps) {
  test(`${label} MS coverage gap: ${expected.name}`, () => {
    const gaps = incomplete(scenario(expected), year);
    assert.deepEqual(
      gaps.map(gap => gap.path),
      [expected.path],
    );
  });
}

// Published references, transcribed from the DOR extracts and checked against the data, never the engine.
const reference = references.MS;
const [scheduleProgram] = pilotPrograms(pilotColumn("MS").incomeTax.schedule);
const [baseProgram] = pilotPrograms(pilotColumn("MS").incomeTax.base);
const brackets = () =>
  (scheduleProgram.params.brackets as Parameters<typeof pilotFields>[0][]).map(pilotFields).map(row => ({
    from: pilotAmount(row.from),
    rate: pilotAmount(row.rate),
  }));
const bracketTax = (rows: { from: number; rate: number }[], income: number) =>
  rows.reduce((tax, row, i) => {
    const upper = i + 1 < rows.length ? rows[i + 1].from : Number.POSITIVE_INFINITY;
    return tax + (Math.max(0, Math.min(income, upper) - row.from) * row.rate) / 100;
  }, 0);

test("US 2026: Mississippi taxes income above $10,000 at 4% for every filing status", () => {
  assert.deepEqual([...scheduleProgram.filingStatuses].sort(), [
    "head-of-household",
    "married-filing-jointly",
    "married-filing-separately",
    "single",
  ]);
  const published = reference.publishedRates;
  for (const source of [...reference.sources, ...published.sources, ...reference.scheduleReference.sources])
    assert.ok(year.sources[source], source);
  assert.equal(pilotAmount(scheduleProgram.params["top-rate-percent"]), reference.topWageRatePercent);
  assert.equal(published.excessRatePercentByYear[2026], reference.topWageRatePercent);
  const [transcribed] = reference.scheduleReference.schedules;
  assert.equal(transcribed.id, scheduleProgram.id);
  assert.deepEqual(
    brackets().map(row => [row.from, row.rate]),
    transcribed.rows,
  );
  assert.deepEqual(transcribed.rows, [
    [0, 0],
    [published.zeroBandThrough, published.excessRatePercentByYear[2026]],
  ]);
  assert.equal(scheduleProgram.params["apply-per-state-return-unit"], true);
});

test("US 2026: Mississippi DOR John and Mary examples at the 2025 and 2026 rates", () => {
  const example = reference.collectorWorkedCase;
  assert.ok(year.sources[example.source], example.source);
  const zero = reference.publishedRates.zeroBandThrough;
  const at = (rate: number) => [
    { from: 0, rate: 0 },
    { from: zero, rate },
  ];
  const rates = reference.publishedRates.excessRatePercentByYear;
  // A combined return applies the schedule to each spouse's column and adds the results.
  const combined = (rows: { from: number; rate: number }[]) =>
    bracketTax(rows, example.taxableIncomeJohn) + bracketTax(rows, example.taxableIncomeMary);
  assert.equal(Math.round(bracketTax(at(rates[2025]), example.taxableIncomeJohn)), example.published2025JohnTax);
  assert.equal(Math.round(combined(at(rates[2025]))), example.published2025CombinedTax);
  assert.equal(Math.round(bracketTax(brackets(), example.taxableIncomeJohn)), example.independent2026JohnTax);
  assert.equal(Math.round(combined(brackets())), example.independent2026CombinedTax);
});

test("US 2026: Mississippi exemptions, standard deductions, medical floor and filing thresholds", () => {
  const published = reference.exemptionsAndDeductions;
  const standard = pilotFields(baseProgram.params["standard-deduction"]);
  const personal = pilotFields(baseProgram.params["personal-exemption"]);
  for (const [status, amount] of Object.entries(published.standardDeductions))
    assert.equal(pilotAmount(standard[status]), amount, status);
  for (const [status, amount] of Object.entries(published.exemptions))
    assert.equal(pilotAmount(personal[status]), amount, status);
  const dependent = pilotAmount(baseProgram.params["dependent-exemption"]);
  assert.equal(dependent, published.dependentExemption);
  // The withholding guide prints the head-of-family exemption with its required dependent.
  assert.equal(pilotAmount(personal["head-of-household"]) + dependent, published.headOfFamilyWithRequiredDependent);
  assert.equal(pilotAmount(baseProgram.params["medical-floor"]), published.medicalFloorPercent);
  // Each filing threshold is the standard deduction plus exemptions, so income below it has no taxable
  // income and needs no separate gate.
  const thresholds = reference.filingThresholds;
  assert.ok(year.sources[thresholds.source]);
  assert.equal(pilotAmount(standard.single) + pilotAmount(personal.single), thresholds.single);
  assert.equal(
    pilotAmount(standard["married-filing-jointly"]) + pilotAmount(personal["married-filing-jointly"]),
    thresholds.married,
  );
  assert.equal(dependent, thresholds.perDependent);
});

test("US 2026: Mississippi code 44 matches the DOR reference and other unused programs stay explicit", () => {
  const [common, stored, ...unused] = pilotPrograms(pilotColumn("MS").incomeTax.credits);
  assert.equal(common.program, "verified-zero");
  assert.equal(pilotAmount(common.params.amount), 0);
  assert.ok(unused.length > 0);
  for (const program of unused) {
    assert.match(program.program, /^unmodelled-/);
    assert.equal(program.params["not-yet-modelled"], true, program.id);
  }
  const care = reference.dependentCareCredit;
  assert.ok(year.sources[care.source]);
  assert.equal(stored.program, "ms-dependent-care-v1");
  assert.equal(pilotAmount(stored.params["federal-credit-percent"]), care.federalCreditPercent);
  assert.equal(pilotAmount(stored.params["federal-agi-maximum"]), care.federalAgiMaximum);
  assert.equal(stored.params["form-code"], care.formCode);
});

test("US 2026: Mississippi default-input references match the column", () => {
  const column = pilotColumn("MS");
  assert.equal(pilotAmount(column.sales.combinedRate), reference.combinedSalesPercent);
  assert.equal(pilotAmount(column.housing.medianOwnerValue), reference.medianOwnerValue);
  assert.equal(pilotAmount(column.housing.aggregateOwnerTaxes), reference.aggregateOwnerTaxes);
  assert.equal(pilotAmount(column.housing.aggregateOwnerValue), reference.aggregateOwnerValue);
  assert.equal(pilotAmount(column.housing.monthlyGrossRent), reference.monthlyGrossRent);
  assert.equal(pilotAmount(column.driving.licensedDrivers), reference.licensedDrivers);
  assert.deepEqual(
    column.driving.gasoline.status === "available" &&
      column.driving.gasoline.periods.map(period => pilotAmount(period.rate)),
    [reference.gasolinePerGallon, reference.gasolinePerGallonFromJuly],
  );
});
