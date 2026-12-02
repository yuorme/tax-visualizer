import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { parse } from "yaml";

const directory = path.resolve(import.meta.dirname, "../../../data/us/2026/south-central");
const cases = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "worked-cases.json"), "utf8"));
const column = (code: string) => parse(fs.readFileSync(path.join(directory, `${code}.yaml`), "utf8"));
type Bracket = { fields: { from: { value: number }; rate: { value: number } } };
// Independent bracket integration for collector references; no production US engine is present in P3.
const marginal = (income: number, brackets: Bracket[]) =>
  brackets.reduce(
    (tax, row, i) =>
      tax +
      (Math.max(0, Math.min(income, brackets[i + 1]?.fields.from.value ?? Infinity) - row.fields.from.value) *
        row.fields.rate.value) /
        100,
    0,
  );
const cents = (n: number) => Math.round(n * 100) / 100;

test("AL: official 2026 M-2 withholding example reproduces $29.59 weekly", () => {
  const al = column("AL");
  const e = cases.AL;
  const base = al.incomeTax.base.programs[0].params;
  const deduction = base["standard-deduction"].fields["married-filing-jointly"].fields.minimum.value;
  const personal = base["personal-exemption"].fields["married-filing-jointly"].value;
  const dependent = base["dependent-exemption-tiers"][0].fields["per-dependent"].value;
  const taxable =
    e.annualWages -
    deduction -
    e.federalWithholdingUsedOnlyByThisWithholdingExample -
    personal -
    e.dependents * dependent;
  assert.equal(taxable, e.taxableWages);
  const annual = marginal(taxable, al.incomeTax.schedule.programs[1].params.brackets);
  assert.equal(annual, e.annualTax);
  assert.equal(cents(annual / 52), e.weeklyWithholding);
});

test("AR: official Gary example reproduces $438 annual and $36.50 monthly withholding", () => {
  const ar = column("AR");
  const e = cases.AR;
  const standard = ar.incomeTax.base.programs[0].params["standard-deduction"].fields.single.value;
  assert.equal(e.monthlyWages * 12, e.annualWages);
  assert.equal(e.annualWages - standard, e.taxableWages);
  assert.equal(Math.floor(e.taxableWages / 100) * 100 + 50, e.tableMidpoint);
  const tax = Math.round(marginal(e.tableMidpoint, ar.incomeTax.schedule.programs[0].params["regular-brackets"]));
  assert.equal(tax, e.grossAnnualTax);
  const credit = ar.incomeTax.credits.programs[0].params["adult-credit"].value;
  assert.equal(tax - e.exemptions * credit, e.netAnnualTax);
  assert.equal(e.netAnnualTax / 12, e.monthlyWithholding);
});

test("KY: official monthly 2026 example reproduces $104.65 withholding", () => {
  const ky = column("KY");
  const e = cases.KY;
  const standard = ky.incomeTax.base.programs[0].params["standard-deduction-per-return"].value;
  assert.equal(e.monthlyWages * 12, e.annualWages);
  assert.equal(e.annualWages - standard, e.taxableWages);
  const annual = cents(marginal(e.taxableWages, ky.incomeTax.schedule.programs[0].params.brackets));
  assert.equal(annual, e.grossAnnualTax);
  assert.equal(cents(annual / 12), e.monthlyWithholding);
});

test("MS: prior-year published examples adapt to $520/$1,720 under enacted 2026 rates", () => {
  const brackets = column("MS").incomeTax.schedule.programs[0].params.brackets;
  const e = cases.MS;
  assert.equal(marginal(e.taxableIncomeJohn, brackets), e.independent2026JohnTax);
  assert.equal(
    marginal(e.taxableIncomeJohn, brackets) + marginal(e.taxableIncomeMary, brackets),
    e.independent2026CombinedTax,
  );
});

test("LA: independent $75,000 single case uses final published deduction and enacted 3%", () => {
  const la = column("LA");
  const e = cases.LA;
  const deduction = la.incomeTax.base.programs[0].params["standard-deduction"].fields.single;
  assert.equal(deduction.evidence.estimated, false);
  assert.equal(deduction.value, e.standardDeduction);
  assert.equal(e.singleAgi - deduction.value, e.taxableIncome);
  assert.equal(
    Math.round(marginal(e.taxableIncome, la.incomeTax.schedule.programs[0].params.brackets)),
    e.roundedStateTaxBeforeCredits,
  );
});

const schedules = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "schedule-references.json"), "utf8"));
for (const [code, reference] of Object.entries(schedules) as [
  string,
  { sources: string[]; schedules: { id: string; parameter: string; rows: number[][] }[] },
][]) {
  test(`${code}: operative brackets match independently transcribed official schedules`, () => {
    const programs = column(code).incomeTax.schedule.programs;
    for (const expected of reference.schedules) {
      const program = programs.find((p: { id: string }) => p.id === expected.id);
      assert.ok(program, expected.id);
      const brackets = program.params[expected.parameter];
      assert.ok(brackets, expected.parameter);
      assert.deepEqual(
        brackets.map((r: Bracket) => [r.fields.from.value, r.fields.rate.value]),
        expected.rows,
      );
      assert.ok(
        brackets.every((r: { fields: { rate: { evidence: { sources: string[] } } } }) =>
          r.fields.rate.evidence.sources.some(source => reference.sources.includes(source)),
        ),
      );
    }
  });
}

test("AR: operative upper schedule gives $3,620.10 on $100k and 3.7% on next $1k", () => {
  const p = column("AR").incomeTax.schedule.programs[0].params;
  const rows = p["high-income-brackets"];
  assert.equal(cents(marginal(100_000, rows)), 3_620.1);
  assert.equal(cents(marginal(101_000, rows) - marginal(100_000, rows)), 37);
});

test("OK: statutory high-income calculations retain the draft joint worksheet discrepancy", () => {
  const ok = column("OK");
  const e = cases.OK;
  const [single, joint] = ok.incomeTax.schedule.programs;
  assert.equal(cents(marginal(e.taxableIncome, single.params.brackets)), e.statutorySingleBeforeRounding);
  const jointTax = cents(marginal(e.taxableIncome, joint.params.brackets));
  assert.equal(jointTax, e.statutoryJointBeforeRounding);
  assert.equal(Math.round(jointTax), e.conservativeJointRoundedTax);
  assert.equal(e.conservativeJointRoundedTax - e.publishedJointBaseTax, 1);
});

test("KY: every family-credit boundary retains the statutory step and final 133% cutoff", () => {
  const params = column("KY").incomeTax.credits.programs[0].params;
  const rows = params.bands.map((row: { fields: Record<string, { value: number }> }) => row.fields);
  assert.deepEqual(
    rows.map((r: Record<string, { value: number }>) => r["credit-percent-of-state-tax"].value),
    [100, 90, 80, 70, 60, 50, 40, 30, 20, 10],
  );
  assert.deepEqual(
    rows.map((r: Record<string, { value: number }>) => r["income-through-multiple-of-threshold"].value),
    [1, 1.04, 1.08, 1.12, 1.16, 1.2, 1.24, 1.27, 1.3, 1.33],
  );
});
