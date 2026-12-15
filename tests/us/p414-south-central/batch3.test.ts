// South Central batch 3 (AR): imported collector column, hand-calculated households, probes and references.
// Expectations come from docs/verification/2026/us/p414-south-central.md, never from an engine capture.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { pilotAmount, pilotColumn, pilotFields, pilotPrograms } from "../p4-fed/pilot-parameters.ts";
import references from "../p4-sc/reference-values.json" with { type: "json" };
import round2 from "../p836/round2.json" with { type: "json" };
import golden from "./golden-batch3.json" with { type: "json" };
import imports from "./imports-batch3.json" with { type: "json" };
import { child, complete, household, near, registerHouseholdTests, year } from "./production.ts";

const root = path.resolve(import.meta.dirname, "../../..");
const label = "South Central batch 3";
type Status = UsScenario["filingUnit"]["filingStatus"];

test(`${label} files match collector commit 89bcccf except for the reviewed Arkansas column`, () => {
  assert.equal(imports.commit, "89bcccffca9837c80d18a55f3b03a8ae8230ddb5");
  assert.equal(imports.files.length, 18);
  const changed: string[] = [];
  for (const file of imports.files) {
    const bytes = fs.readFileSync(path.join(root, file.path));
    const actual = createHash("sha256").update(bytes).digest("hex");
    assert.equal(actual, file.productionSha256 ?? file.sha256, file.path);
    if (actual !== file.sha256) {
      assert.equal(file.change, "#584, #763, #836");
      changed.push(file.path);
    }
  }
  assert.deepEqual(changed, ["data/us/2026/south-central/AR.yaml"]);
  for (const code of imports.jurisdictions) assert.ok(year.jurisdictions.some(j => j.jurisdiction === `US-${code}`));
});

registerHouseholdTests("US-AR", golden.AR, label);

// #836 keeps the low-income table probes on the archived automatic election and checks
// the same households on the cheaper regular table with the current election rule.
function checkProbe(expected: (typeof golden.probes)[number], data = year) {
  test(`${label} AR probe: ${expected.name}`, () => {
    const ar = complete(
      household("US-AR", {
        status: expected.status as Status,
        wages: expected.wages,
        dependents: (expected.children ?? []).map(age => child(age, { id: `child-${age}` })),
        entries: { annualTaxableSpending: 0, annualMiles: 0, annualUnreimbursedMedical: expected.medical ?? 0 },
      }),
      data,
    );
    const { bases } = ar.income.stateReturn;
    assert.equal(bases.length, expected.bases.length);
    expected.bases.forEach((want, i) => {
      const base = bases[i];
      const lines = ar.income.stateTaxes.find(tax => tax.unitId === base.unitId)?.returnLines ?? {};
      assert.equal(base.filingStatus, want.filingStatus);
      assert.equal(base.election, want.election);
      assert.equal(base.deduction, want.deduction);
      assert.equal(base.exemptions, 0);
      assert.equal(base.federalTaxSubtraction, 0);
      assert.equal(base.taxableIncome, want.taxableIncome);
      assert.equal(lines.arLine28, want.line28, "AR1000F line 28");
      near(lines["ar-schedule"], want.schedule, "schedule tax");
      const [personal, personalApplied, additional, additionalApplied] = expected.credits[i];
      assert.equal(lines["credit:ar-personal-credit:entitlement"], personal);
      assert.equal(lines["credit:ar-personal-credit:applied"], personalApplied);
      assert.equal(lines["credit:ar-additional-credit:entitlement"], additional);
      assert.equal(lines["credit:ar-additional-credit:applied"], additionalApplied);
    });
    near(ar.tax("state-income"), expected.state, "state income tax");
    // Arkansas allows no federal income tax deduction, so the yearly total is FICA, federal and Arkansas tax only.
    const fica = ar.bar.tax.lines
      .filter(line => line.id.startsWith("federal-") && line.id !== "federal-income")
      .reduce((sum, line) => sum + (line.amount ?? Number.NaN), 0);
    near(ar.bar.tax.netYearlyTax, fica + (ar.tax("federal-income") ?? Number.NaN) + expected.state, "yearly tax");
  });
}

const archived = structuredClone(year.jurisdictions.find(j => j.jurisdiction === "US-AR"));
assert.ok(archived && archived.incomeTax.base.status === "available");
archived.incomeTax.base.programs[0].program = "ar-deduction-election-care-v1";
const regularRows = new Map(Object.entries(round2.ar.regular));
for (const expected of golden.probes) {
  const regular = regularRows.get(expected.name);
  if (!regular) {
    checkProbe(expected);
    continue;
  }
  checkProbe(expected, { ...year, jurisdictions: [archived] });
  const { line28, schedule, credits, state } = regular;
  checkProbe({
    ...expected,
    name: `${expected.name} regular election`,
    bases: [{ ...expected.bases[0], line28, schedule }],
    credits,
    state,
  });
}

// Published references, transcribed from DFA, Act 2 and AEDC extracts and checked against the data, never the engine.
const reference = references.AR;
const [scheduleProgram] = pilotPrograms(pilotColumn("AR").incomeTax.schedule);
const [baseProgram] = pilotPrograms(pilotColumn("AR").incomeTax.base);
const credits = pilotPrograms(pilotColumn("AR").incomeTax.credits);
const creditParams = (id: string) => {
  const program = credits.find(p => p.id === id);
  assert.ok(program, id);
  return program.params;
};
const brackets = (parameter: string) =>
  (scheduleProgram.params[parameter] as Parameters<typeof pilotFields>[0][]).map(pilotFields);
const bracketTax = (rows: ReturnType<typeof brackets>, income: number) =>
  rows.reduce((tax, row, i) => {
    const upper = i + 1 < rows.length ? pilotAmount(rows[i + 1].from) : Number.POSITIVE_INFINITY;
    return tax + (Math.max(0, Math.min(income, upper) - pilotAmount(row.from)) * pilotAmount(row.rate)) / 100;
  }, 0);
const rowsOf = (parameter: string) =>
  (scheduleProgram.params[parameter] as Parameters<typeof pilotFields>[0][]).map(row =>
    Object.fromEntries(Object.entries(pilotFields(row)).map(([key, value]) => [key, pilotAmount(value)])),
  );

test("US 2026: Arkansas Act 2 schedules and 3.7% top wage rate for every filing status", () => {
  assert.deepEqual([...scheduleProgram.filingStatuses].sort(), [
    "head-of-household",
    "married-filing-jointly",
    "married-filing-separately",
    "single",
  ]);
  assert.equal(pilotAmount(scheduleProgram.params["top-rate-percent"]), reference.topWageRatePercent);
  assert.equal(reference.publishedTopRate.topRatePercent, reference.topWageRatePercent);
  assert.equal(
    pilotAmount(scheduleProgram.params["regular-income-ceiling"]),
    reference.publishedTopRate.regularScheduleNetIncomeThrough,
  );
  for (const source of [...reference.sources, ...reference.publishedTopRate.sources]) assert.ok(year.sources[source]);
  for (const transcribed of reference.scheduleReference.schedules) {
    const rows = brackets(transcribed.parameter);
    assert.equal(pilotAmount(rows.at(-1)?.rate), reference.topWageRatePercent);
    assert.deepEqual(
      rows.map(row => [pilotAmount(row.from), pilotAmount(row.rate)]),
      transcribed.rows,
    );
  }
});

test("US 2026: Arkansas withholding formula example (Gary)", () => {
  const example = reference.collectorWorkedCase;
  assert.ok(year.sources[example.source], example.source);
  const standard = pilotAmount(pilotFields(baseProgram.params["standard-deduction"]).single);
  const credit = pilotAmount(creditParams("ar-personal-credit")["adult-credit"]);
  assert.equal(example.monthlyWages * 12, example.annualWages);
  assert.equal(example.annualWages - standard, example.taxableWages);
  const width = pilotAmount(scheduleProgram.params["annual-table-band-width"]);
  assert.equal((Math.floor(example.taxableWages / width) + 0.5) * width, example.tableMidpoint);
  const gross = Math.round(bracketTax(brackets("regular-brackets"), example.tableMidpoint));
  assert.equal(gross, example.grossAnnualTax);
  assert.equal(gross - example.exemptions * credit, example.netAnnualTax);
  assert.equal(Math.round((example.netAnnualTax / 12) * 100) / 100, example.monthlyWithholding);
});

test("US 2026: Arkansas AR1000ES standard deduction and personal credits", () => {
  const es = reference.estimatedTaxWorksheet;
  const standard = pilotFields(baseProgram.params["standard-deduction"]);
  for (const status of ["single", "head-of-household", "married-filing-separately"])
    assert.equal(pilotAmount(standard[status]), es.standardDeductionPerTaxpayer, status);
  assert.equal(pilotAmount(standard["married-filing-jointly"]), 2 * es.standardDeductionPerTaxpayer);
  const personal = creditParams("ar-personal-credit");
  assert.equal(pilotAmount(personal["adult-credit"]), es.credits.single);
  assert.equal(pilotAmount(personal["additional-box-credit"]), 29);
  assert.equal(pilotAmount(personal["head-of-household-adult-credit"]), es.credits.jointOrHead);
  assert.equal(pilotAmount(personal["joint-adult-credit"]), es.credits.jointOrHead);
  assert.equal(pilotAmount(personal["dependent-credit"]), es.credits.dependent);
});

test("US 2026: Arkansas AR1000ES adjustment-band taxes equal the Act 2 high schedule less its bracket adjustments", () => {
  const es = reference.estimatedTaxWorksheet;
  const act = reference.actBracketAdjustments;
  const table = rowsOf("high-income-tax-table");
  const adjustments = rowsOf("high-income-bracket-adjustments");
  assert.equal(table.length, act.count);
  assert.equal(adjustments.length, act.count);
  assert.deepEqual([adjustments[0].from, adjustments[0].through, adjustments[0].amount], act.first);
  assert.deepEqual([adjustments.at(-1)?.from, adjustments.at(-1)?.through, adjustments.at(-1)?.amount], act.last);
  assert.deepEqual(
    table.map(row => row.tax),
    es.adjustmentBandTaxes,
  );
  assert.equal(pilotAmount(scheduleProgram.params["high-income-table-from"]), es.adjustmentBandFrom);
  assert.equal(pilotAmount(scheduleProgram.params["high-income-table-through"]), table.at(-1)?.through);
  const high = brackets("high-income-brackets");
  table.forEach((row, i) => {
    assert.equal(row.from, es.adjustmentBandFrom + 100 * i);
    assert.equal(row.through, row.from + 99.99);
    assert.equal(adjustments[i].from, row.from);
    assert.equal(adjustments[i].amount, 290 - 10 * i);
    // DFA uses the nominal midpoint, e.g. $94,750 for whole dollars $94,701–$94,800.
    assert.equal(Math.round(bracketTax(high, 94750 + 100 * i)) - adjustments[i].amount, row.tax, `${row.from}`);
  });
});

test("US 2026: Arkansas low-income table rows and additional credit table", () => {
  const tables = scheduleProgram.params["low-income-tables"] as Parameters<typeof pilotFields>[0][];
  const groups = Object.fromEntries(
    tables.map(table => {
      const fields = pilotFields(table);
      const rows = (fields.rows as unknown as Parameters<typeof pilotFields>[0][]).map(row => {
        const r = pilotFields(row);
        return [pilotAmount(r.from), pilotAmount(r.through), pilotAmount(r.tax)];
      });
      return [fields.group as unknown as string, rows];
    }),
  );
  const transcribed = reference.lowIncomeTableRows.groups as Record<string, number[][]>;
  assert.deepEqual(Object.keys(groups).sort(), Object.keys(transcribed).sort());
  for (const [group, rows] of Object.entries(transcribed)) {
    assert.deepEqual(groups[group][0], rows[0], `${group} zero row`);
    assert.deepEqual(groups[group].at(-1), rows.at(-1), `${group} last row`);
    for (const row of rows)
      assert.ok(
        groups[group].some(stored => stored.join() === row.join()),
        `${group} ${row}`,
      );
  }
  const params = creditParams("ar-additional-credit");
  const credit = (income: number) =>
    income > pilotAmount(params["zero-above"])
      ? 0
      : Math.max(
          0,
          pilotAmount(params.maximum) -
            Math.ceil(
              Math.max(0, income - pilotAmount(params["full-credit-through"])) / pilotAmount(params["phaseout-step"]),
            ) *
              pilotAmount(params["reduction-per-step"]),
        );
  for (const [from, through, amount] of reference.additionalCreditTable.rows) {
    assert.equal(credit(from as number), amount, `${from}`);
    if (through !== null) assert.equal(credit(through), amount, `${through}`);
  }
  assert.equal(pilotAmount(params["joint-multiplier"]), 2);
});

test("US 2026: Arkansas default-input references match the column", () => {
  const column = pilotColumn("AR");
  assert.equal(pilotAmount(column.sales.combinedRate), reference.combinedSalesPercent);
  assert.equal(pilotAmount(column.housing.medianOwnerValue), reference.medianOwnerValue);
  assert.equal(pilotAmount(column.housing.aggregateOwnerTaxes), reference.aggregateOwnerTaxes);
  assert.equal(pilotAmount(column.housing.aggregateOwnerValue), reference.aggregateOwnerValue);
  assert.equal(pilotAmount(column.housing.monthlyGrossRent), reference.monthlyGrossRent);
  assert.equal(pilotAmount(column.driving.licensedDrivers), reference.licensedDrivers);
  assert.deepEqual(
    column.driving.gasoline.status === "available" &&
      column.driving.gasoline.periods.map(period => pilotAmount(period.rate)),
    [reference.gasolinePerGallon],
  );
});
