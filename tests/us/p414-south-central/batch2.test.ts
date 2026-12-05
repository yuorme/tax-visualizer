// South Central batch 2 (AL): imported collector column, hand-calculated households, probes and references.
// Expectations come from docs/verification/2026/us/p414-south-central.md, never from an engine capture.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { pilotAmount, pilotColumn, pilotFields, pilotPrograms } from "../p4-fed/pilot-parameters.ts";
import references from "../p4-sc/reference-values.json" with { type: "json" };
import golden from "./golden-batch2.json" with { type: "json" };
import imports from "./imports-batch2.json" with { type: "json" };
import { child, complete, household, incomplete, near, registerHouseholdTests, year } from "./production.ts";

const root = path.resolve(import.meta.dirname, "../../..");
const { probes } = golden;
const label = "South Central batch 2";
type Status = UsScenario["filingUnit"]["filingStatus"];

test(`${label} files match collector commit 89bcccf byte for byte, except Alabama's reviewed change`, () => {
  assert.equal(imports.commit, "89bcccffca9837c80d18a55f3b03a8ae8230ddb5");
  assert.equal(imports.files.length, 31);
  const changed: string[] = [];
  for (const file of imports.files) {
    const bytes = fs.readFileSync(path.join(root, file.path));
    const actual = createHash("sha256").update(bytes).digest("hex");
    const expected = "productionSha256" in file ? file.productionSha256 : file.sha256;
    assert.equal(actual, expected, file.path);
    if (actual !== file.sha256) changed.push(file.path);
  }
  assert.deepEqual(changed, ["data/us/2026/south-central/AL.yaml"]);
  for (const code of imports.jurisdictions) assert.ok(year.jurisdictions.some(j => j.jurisdiction === `US-${code}`));
});

test(`${label} AL reports a coverage gap when the charitable floor is missing`, () => {
  const data = structuredClone(year);
  const base = data.jurisdictions.find(j => j.jurisdiction === "US-AL")?.incomeTax.base;
  assert.equal(base?.status, "available");
  const program = base.programs.find(p => p.id === "al-base");
  assert.ok(program);
  assert.ok(Object.hasOwn(program.params, "charitable-agi-floor"));
  delete program.params["charitable-agi-floor"];
  const scenario = household("US-AL", { wages: [100000], entries: { annualCharitableGifts: 500 } });
  assert.ok(incomplete(scenario, data).some(gap => gap.path === "charitable-agi-floor"));
});

registerHouseholdTests("US-AL", golden.AL, label);

function alabama(options: Parameters<typeof household>[1]) {
  const al = complete(household("US-AL", options));
  const [base] = al.income.stateReturn.bases;
  assert.equal(al.income.stateReturn.bases.length, 1);
  return {
    ...al,
    base,
    schedule: al.line(base.filingStatus === "married-filing-jointly" ? "al-joint-schedule" : "al-single-schedule"),
  };
}

for (const expected of probes.alStandard) {
  test(`${label} AL sliding standard deduction, ${expected.status} at $${expected.wages.join(" + ")}`, () => {
    const al = alabama({ status: expected.status as Status, wages: expected.wages });
    assert.deepEqual(al.income.elections, { federal: "standard", state: "standard" });
    assert.equal(al.base.deduction, expected.deduction);
    assert.equal(al.tax("federal-income"), expected.federalTax);
    assert.equal(al.base.federalTaxSubtraction, expected.subtraction);
    assert.equal(al.base.taxableIncome, expected.stateTaxable);
    assert.equal(al.tax("state-income"), expected.state);
    near(al.bar.tax.netYearlyTax, expected.yearly, "yearly tax");
  });
}

for (const expected of probes.alDependentBands) {
  test(`${label} AL dependent exemption band at $${expected.wages.join(" + ")}`, () => {
    // A 20-year-old non-student child: an Alabama dependent and a federal $500 ODC, but no EITC or CTC.
    const al = alabama({
      status: "married-filing-jointly",
      wages: expected.wages,
      dependents: [child(20, { otherDependentCreditEligible: true })],
    });
    assert.deepEqual(al.income.elections, { federal: "standard", state: expected.election });
    assert.equal(al.base.deduction, expected.deduction);
    assert.equal(al.base.exemptions, expected.exemptions);
    assert.equal(al.tax("federal-income"), expected.federalTax);
    assert.equal(al.base.federalTaxSubtraction, expected.federalTax);
    assert.equal(al.base.taxableIncome, expected.stateTaxable);
    assert.equal(al.tax("state-income"), expected.state);
    near(al.bar.tax.netYearlyTax, expected.yearly, "yearly tax");
  });
}

for (const expected of probes.alFederalDeduction) {
  test(`${label} AL federal income tax deduction net of EITC and ACTC, ${expected.status} at $${expected.wages}`, () => {
    const al = alabama({
      status: expected.status as Status,
      wages: [expected.wages],
      dependents: expected.child ? [child(8)] : [],
    });
    assert.equal(al.income.federal.earnedIncomeCredit, expected.eitc);
    assert.equal(al.income.federal.additionalChildTaxCredit, expected.actc);
    assert.equal(al.tax("federal-income"), expected.federalTax);
    assert.equal(al.base.filingStatus, expected.status);
    assert.equal(al.base.federalTaxSubtraction, expected.subtraction);
    assert.equal(al.base.deduction, expected.deduction);
    assert.equal(al.base.exemptions, expected.exemptions);
    assert.equal(al.base.taxableIncome, expected.stateTaxable);
    assert.equal(al.tax("state-income"), expected.state);
    near(al.bar.tax.netYearlyTax, expected.yearly, "yearly tax");
  });
}

for (const expected of probes.alSmallTable) {
  test(`${label} AL first tax-table bands at $${expected.stateTaxable} taxable`, () => {
    const al = alabama({ wages: [expected.wages] });
    assert.equal(al.income.federal.earnedIncomeCredit, expected.eitc);
    assert.equal(al.base.federalTaxSubtraction, 0);
    assert.equal(al.base.taxableIncome, expected.stateTaxable);
    assert.equal(al.schedule, expected.state);
    assert.equal(al.tax("state-income"), expected.state);
    near(al.bar.tax.netYearlyTax, expected.yearly, "yearly tax");
  });
}

test(`${label} AL high-income worksheet adds 5% to the published $4,958 base`, () => {
  const expected = probes.alWorksheet;
  const al = alabama({ wages: [expected.wages] });
  assert.deepEqual(al.income.elections, { federal: "standard", state: "itemized" });
  assert.equal(al.base.deduction, expected.deduction);
  assert.equal(al.tax("federal-income"), expected.federalTax);
  assert.equal(al.base.federalTaxSubtraction, expected.federalTax);
  assert.equal(al.base.taxableIncome, expected.stateTaxable);
  assert.equal(al.tax("state-income"), expected.state);
  near(al.bar.tax.netYearlyTax, expected.yearly, "yearly tax");
});

test(`${label} AL limits property tax with Alabama AGI under the phased-down IRC 164 cap`, () => {
  const expected = probes.alPropertyCap;
  const al = alabama({
    wages: [expected.wages],
    tenure: "owner",
    entries: { annualTaxableSpending: 0, annualMiles: 0, annualMortgageInterest: 30000, homeValue: 1500000 },
    overrides: { annualPropertyBill: 15000 },
  });
  assert.deepEqual(al.income.elections, { federal: "itemized-income-tax", state: "itemized" });
  assert.equal(al.base.returnLines.ficaDeduction, expected.fica);
  assert.equal(al.base.returnLines.occupationalDeduction, expected.occupational);
  assert.equal(al.base.returnLines.propertyDeduction, expected.property);
  assert.equal(al.base.deduction, expected.deduction);
  assert.equal(al.income.federal.taxableIncome, expected.federalTaxable);
  near(al.tax("federal-income"), expected.federalTax, "federal income tax");
  assert.equal(al.base.federalTaxSubtraction, expected.subtraction);
  assert.equal(al.base.taxableIncome, expected.stateTaxable);
  assert.equal(al.tax("state-income"), expected.state);
  near(al.bar.tax.netYearlyTax, expected.yearly, "yearly tax");
});

test(`${label} AL deducts medical above 4% of Alabama AGI while the federal return takes standard`, () => {
  const expected = probes.alMedical;
  const al = alabama({
    wages: [expected.wages],
    entries: { annualTaxableSpending: 0, annualMiles: 0, annualUnreimbursedMedical: 5000 },
  });
  assert.deepEqual(al.income.elections, { federal: "standard", state: "itemized" });
  assert.equal(al.base.returnLines.medicalDeduction, expected.medical);
  assert.equal(al.base.deduction, expected.deduction);
  assert.equal(al.tax("federal-income"), expected.federalTax);
  assert.equal(al.base.taxableIncome, expected.stateTaxable);
  assert.equal(al.tax("state-income"), expected.state);
  near(al.bar.tax.netYearlyTax, expected.yearly, "yearly tax");
});

// Published references, transcribed from ALDOR publications and checked against the data, never the engine.
const reference = references.AL;
const schedules = pilotPrograms(pilotColumn("AL").incomeTax.schedule);
const schedule = (id: string) => {
  const program = schedules.find(p => p.id === id);
  assert.ok(program && Array.isArray(program.params.brackets), id);
  return { program, rows: program.params.brackets.map(pilotFields) };
};
const bracketTax = (rows: ReturnType<typeof schedule>["rows"], income: number) =>
  rows.reduce((tax, row, i) => {
    const upper = i + 1 < rows.length ? pilotAmount(rows[i + 1].from) : Number.POSITIVE_INFINITY;
    return tax + (Math.max(0, Math.min(income, upper) - pilotAmount(row.from)) * pilotAmount(row.rate)) / 100;
  }, 0);

test("US 2026: Alabama published schedules and 5% top wage rate for each filing status", () => {
  const covered = new Set<string>();
  for (const transcribed of reference.scheduleReference.schedules) {
    const { program, rows } = schedule(transcribed.id);
    for (const status of program.filingStatuses) covered.add(status);
    assert.ok(reference.sources.some(source => program.evidence.sources.includes(source)));
    assert.equal(pilotAmount(rows.at(-1)?.rate), reference.topWageRatePercent);
    assert.deepEqual(
      rows.map(row => [pilotAmount(row.from), pilotAmount(row.rate)]),
      transcribed.rows,
    );
  }
  for (const status of ["single", "head-of-household", "married-filing-jointly", "married-filing-separately"]) {
    assert.ok(covered.has(status), status);
  }
});

test("US 2026: Alabama withholding booklet M-2 example", () => {
  const example = reference.collectorWorkedCase;
  assert.ok(year.sources[example.source], example.source);
  const [base] = pilotPrograms(pilotColumn("AL").incomeTax.base);
  const joint = pilotFields(pilotFields(base.params["standard-deduction"])["married-filing-jointly"]);
  const exemption = pilotAmount(pilotFields(base.params["personal-exemption"])["married-filing-jointly"]);
  const tier = (base.params["dependent-exemption-tiers"] as Parameters<typeof pilotFields>[0][]).map(pilotFields)[0];
  // $44,200 is at least $35,500, so the joint deduction is its $5,000 minimum.
  assert.ok(example.annualWages <= pilotAmount(tier["agi-through"]));
  const taxable =
    example.annualWages -
    pilotAmount(joint.minimum) -
    example.federalWithholdingUsedOnlyByThisWithholdingExample -
    exemption -
    example.dependents * pilotAmount(tier["per-dependent"]);
  assert.equal(taxable, example.taxableWages);
  const annual = bracketTax(schedule("al-joint-schedule").rows, taxable);
  assert.equal(annual, example.annualTax);
  assert.equal(Math.round((annual / 52) * 100) / 100, example.weeklyWithholding);
});

test("US 2026: Alabama Form 40 tax-table rows and high-income worksheet bases", () => {
  const table = reference.annualTableReference;
  const single = schedule("al-single-schedule");
  const joint = schedule("al-joint-schedule");
  for (const [{ program }, base] of [
    [single, table.worksheetBases.single],
    [joint, table.worksheetBases.joint],
  ] as const) {
    assert.equal(pilotAmount(program.params["high-income-base-tax"]), base);
    assert.equal(pilotAmount(program.params["high-income-threshold"]), 100000);
  }
  // Rows of $100 or more are taxed at the band midpoint and rounded; the first two $50 rows are $0 and $1.
  const tableTax = ({ program, rows }: typeof single, from: number, through: number) => {
    const width = pilotAmount(program.params["annual-table-band-width"]);
    if (from < pilotAmount(program.params["small-band-ceiling"])) {
      const first = program.params["first-two-band-taxes"] as Parameters<typeof pilotAmount>[0][];
      return pilotAmount(first[from / pilotAmount(program.params["first-band-width"])]);
    }
    assert.equal(through - from, width);
    return Math.round(bracketTax(rows, from + width / 2));
  };
  for (const [from, through, singleTax, jointTax] of table.rows) {
    assert.equal(tableTax(single, from, through), singleTax, `single ${from}`);
    assert.equal(tableTax(joint, from, through), jointTax, `joint ${from}`);
  }
});
