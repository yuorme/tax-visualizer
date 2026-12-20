import { execFileSync } from "node:child_process";
import test from "node:test";
import { context, preview, summary } from "../../../../../scripts/us/acceptance/batch.ts";
import { acceptsRun, scoreCase } from "../../../../../scripts/us/acceptance/compare.ts";
import { guardInput, type StateAssertions, stateAssertions } from "../../../../../scripts/us/acceptance/guard.ts";
import { readEvidence } from "../../../../../scripts/us/acceptance/scope.ts";
import type { UsScenario } from "../../../../../src/us/contracts/household.ts";
import { calculateHousehold, type HouseholdJurisdictionResult } from "../../../../../src/us/engine/household.ts";
import { editedScenario, offered, profileScenario } from "../../../../../src/us/publication/check.ts";

const assert: StateAssertions = stateAssertions("DE");

const ctx = context();
const { data, launch } = ctx;

// Run both payment worksheets offline. Only household facts reach the independent calculations.
const replay = `
import json, sys
from runpy import run_path
from worksheet import STATES, common, generate
state, rows, scenarios = json.load(sys.stdin)
for row in rows:
    _, q = common(row)
    assert row["rent"] == q["rent"] and row["homeValue"] == q["valuation"]
    assert abs(row["miles"] * 1.609344 * row["litresPer100Km"] / 100 / 3.785411784 - q["gallons"]) < .0001
    assert len(q["workers"]) == len(row["workers"])
    for (_, premium, excluded, deferred), w in zip(q["workers"], row["workers"]):
        assert premium == w["premium"] and excluded == (premium if w["treatment"] == "section125" else 0)
        assert deferred == w["traditional"] == w["roth"] == 0
compute = run_path(str(STATES / state / "worksheet.py"))["compute"]
print(json.dumps([list(generate(state, rows)), [compute(dict(s, state=state), v) for s,v in scenarios]]))
`;

interface Return {
  lines: Record<string, number>;
  credits: Record<string, number>;
  federal: Record<string, number>;
  method: string;
  enhanced: number;
  payment: number;
  total: number;
  spend: number;
}

function check(id: string, { tax, incomeTax }: HouseholdJurisdictionResult, expected: Return) {
  assert.equal(tax.status, "complete", id);
  assert.equal(incomeTax.status, "complete", id);
  const { federal, elections, stateTaxes, estimatedStateLocalIncomeTaxPaid } = incomeTax.value;
  const close = (field: string, x: unknown, y: number) =>
    assert.ok(typeof x === "number" && assert.within(x, y, 0.0001), `${id} ${field}: ${x} vs ${y}`);
  const lines = Object.fromEntries(tax.lines.map(line => [line.id, line.amount ?? 0]));
  assert.deepEqual(Object.keys(lines).sort(), Object.keys(expected.lines).sort(), id);
  for (const [field, value] of Object.entries(expected.lines)) close(field, lines[field], value);
  const credits: Record<string, number> = {};
  for (const state of stateTaxes)
    for (const award of [...state.refundableCredits, ...state.nonrefundableCredits])
      credits[award.programId] = (credits[award.programId] ?? 0) + award.amount;
  // Kentucky omits an inapplicable care award.
  if (expected.credits["ky-dependent-care"] === 0) credits["ky-dependent-care"] ??= 0;
  assert.deepEqual(credits, expected.credits, id);
  for (const [field, value] of Object.entries(expected.federal)) close(field, Reflect.get(federal, field), value);
  close("Schedule 1-A", federal.additionalLines.enhancedSeniorDeduction ?? 0, expected.enhanced);
  close(
    "combined deduction",
    federal.deduction + (federal.additionalLines.enhancedSeniorDeduction ?? 0),
    expected.federal.deduction + expected.enhanced,
  );
  close("remittance", estimatedStateLocalIncomeTaxPaid.value, expected.payment);
  assert.equal(elections.federal, expected.method, id);
  close("signed annual USD", tax.netYearlyTax, expected.total);
}

for (const code of ["DE", "KY"] as const)
  test(`${code} aligned, statewide, comparison and edited returns`, () => {
    const submission = preview(code, ctx);
    const { tables } = submission;
    const report = summary(submission);
    assert.equal(report.pass, 30);
    assert.equal(report.otherBlockers, 0);
    assert.equal(report.rawMismatch, 0);
    const home = `US-${code}` as const;
    const index = data.jurisdictions.findIndex(j => j.jurisdiction === home);
    const column = data.jurisdictions[index],
      near = data.jurisdictions[index - 1];
    assert.equal(near.jurisdiction, code === "DE" ? "US-DC" : "US-KS");
    const cases = assert.cases(new Set([code]), launch, data);
    const records: { id: string; view: string; scenario: UsScenario; result: HouseholdJurisdictionResult }[] = [];
    const evidence = readEvidence(code);
    for (const sample of cases) {
      const { input, result, defaultResult } = sample;
      const { profile, tenure } = input;
      const id = [code, profile, tenure].join("/");
      assert.check(id);
      const p = launch.profiles.find(p => p.id === profile);
      assert.ok(p && defaultResult);
      assert.equal(input.county, code === "DE" ? "KENT_COUNTY_DE" : "ANDERSON_COUNTY_KY");
      assert.equal(input.localPayment, 0);
      const scenario = profileScenario(p, tenure, home);
      records.push({ id, scenario, view: "aligned", result }, { id, scenario, view: "home", result: defaultResult });
      const add = (view: string, scenario: UsScenario) => {
        const result = calculateHousehold(scenario, { ...data, jurisdictions: [near, column] }).results.find(
          r => r.jurisdiction === home,
        );
        assert.ok(result);
        records.push({ id, scenario, view, result });
      };
      add("column", profileScenario(p, tenure, near.jurisdiction, home));
      if (launch.editableInputs.profiles.includes(profile))
        for (const edit of launch.editableInputs.edits) {
          if (!offered(edit, profile, tenure, home)) continue;
          const edited = editedScenario(scenario, edit);
          assert.ok(!("invalid" in edited));
          add(edit.id, edited);
        }
      if (profile === "single" && tenure === "owner") {
        const sheet = tables.hand.get(id);
        assert.ok(sheet);
        const mutate = (patch: Record<string, string>) =>
          scoreCase(sample, { ...tables, hand: new Map(tables.hand).set(id, { ...sheet, ...patch }) }, evidence);
        assert.ok(!acceptsRun(mutate({ "county-income": "" })));
        assert.throws(() => mutate({ "default-city-income": "0.0000" }), /stale statewide inputs/);
        assert.ok(
          !acceptsRun(
            mutate({ "state-income": String(+sheet["state-income"] + 9), property: String(+sheet.property + 9) }),
          ),
        );
      }
    }
    assert.equal(records.length, 30 * 3 + 58);
    const raw = execFileSync("python3", ["-B", "-c", replay], {
      env: { ...process.env, PYTHONPATH: "scripts/us/acceptance" },
      encoding: "utf8",
      input: JSON.stringify([
        code,
        cases.map(({ input }) => input),
        records.map(({ scenario, view }) => [scenario, view]),
      ]),
    });
    const [hand, expected]: [Record<string, string>[], Return[]] = JSON.parse(raw);
    assert.equal(hand.length, 30);
    for (const row of hand) assert.deepEqual(tables.hand.get([code, row.profile, row.tenure].join("/")), row);
    assert.equal(expected.length, records.length);
    for (const [i, { id, view, result }] of records.entries()) {
      const ref = expected[i];
      check(`${id}/${view}`, result, ref);
      if (view !== "home" && view !== "aligned") continue;
      const pe = (view === "home" ? tables.supplement : tables.oracle).get(id);
      assert.ok(pe);
      const sample = cases.find(c => c.digest === pe.digest);
      assert.ok(sample);
      guardInput(sample, pe, true);
      assert.ok(assert.within(+pe.adjusted_gross_income, ref.federal.adjustedGrossIncome, 0.01), id);
      assert.ok(assert.within(+pe.taxable_income, ref.federal.taxableIncome, 0.04), id);
      if (ref.method !== "standard") assert.ok(assert.within(+pe.income_tax, ref.lines["federal-income"], 0.02), id);
      if (view === "home") {
        assert.ok(assert.within(+pe.taxable_income_deductions - ref.federal.deduction, ref.enhanced, 0.01), id);
        assert.equal(+pe.additional_senior_deduction, ref.enhanced, id);
      } else {
        assert.ok(assert.within(+pe.state_withheld_income_tax, ref.payment, 0.01), id);
        const { spending, incomeTaxPayment, salesTax, property } = sample.input;
        assert.ok(spending !== null && assert.within(spending, ref.spend, 0.0001), id);
        assert.ok(incomeTaxPayment !== null && assert.within(incomeTaxPayment, ref.payment, 0.0001), id);
        assert.ok(salesTax !== null && assert.within(salesTax, ref.lines.sales, 0.0001), id);
        assert.ok(property !== null && assert.within(property, ref.lines.property, 0.0001), id);
      }
      if (code === "KY" && id.includes("-high-itemizing/")) {
        const { mortgageInterest, charity } = sample.input;
        assert.ok(mortgageInterest !== null && charity);
        const agi = ref.federal.adjustedGrossIncome;
        assert.ok(
          assert.within(+pe.state_income_tax, 0.035 * (agi - mortgageInterest - charity + 0.005 * agi), 0.01),
          id,
        );
      }
    }
  });
