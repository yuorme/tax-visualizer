import { readFileSync } from "node:fs";
import test from "node:test";
import { acceptsRun, captures, parseTable, scoreCase, selected } from "../../../../../scripts/us/acceptance/compare.ts";
import { type StateAssertions, stateAssertions } from "../../../../../scripts/us/acceptance/guard.ts";
import { readEvidence } from "../../../../../scripts/us/acceptance/scope.ts";
import { loadYear } from "../../../../../src/us/data/load.ts";
import { calculateHousehold } from "../../../../../src/us/engine/household.ts";
import { editedScenario, offered, profileScenario } from "../../../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../../../src/us/publication/load.ts";

const assert: StateAssertions = stateAssertions("VA");

const home = "US-VA";
const tolerance = 15;
const states = new Set(["VA"]);
const data = loadYear(2026);
const launch = loadProfiles(2026);
const index = data.jurisdictions.findIndex(column => column.jurisdiction === home);
const virginia = data.jurisdictions[index];
const neighbour = data.jurisdictions[index - 1];
const columns = { ...data, jurisdictions: [virginia, neighbour] };
const sheets = parseTable(readFileSync(new URL("hand.csv", import.meta.url), "utf8"));

// The wave-one manifest identifies the start of each row. Pin the actual
// worksheet columns as well, without changing the approved capture digest.
test("Virginia fuel uses the 2024 DL-201 count and the 2023 NRCan fleet columns", () => {
  const column = (name: string, year: string, header: number, rows: number[]) => {
    const source = new URL(`../../../../../docs/verification/2026/sources/${name}.txt`, import.meta.url);
    const lines = readFileSync(source, "utf8").split("\n");
    const cells = (line: number) => lines[line - 1].split("|").map(value => value.trim());
    const index = cells(header).indexOf(year);
    assert.ok(index > 0);
    return rows.map(row => cells(row)[index]);
  };
  assert.deepEqual(column("p4-mw-fhwa-drivers-2024", "2024", 145, [192]), ["5,994,059"]);
  assert.deepEqual(column("nrcan-passenger-transportation-variables", "2023", 17, [24, 25, 28, 29, 33, 36]), [
    "9,871",
    "11,506",
    "13,261",
    "15,180",
    "7.7",
    "10.0",
  ]);
});

function cell(id: string, field: string) {
  const raw = sheets.get(id)?.[field];
  assert.ok(raw?.trim(), `${id} missing ${field}`);
  const value = Number(raw);
  assert.ok(Number.isFinite(value), `${id} invalid ${field}`);
  return value;
}

test("Virginia home and comparison totals agree with Form 760 and the pinned federal return", () => {
  const tables = { ...selected(captures(), states), hand: sheets };
  const evidence = readEvidence("VA");
  const cases = assert.cases(states, launch, data);
  assert.equal(cases.length, 30);
  for (const sample of cases) {
    const { profile, tenure } = sample.input;
    const id = `VA/${profile}/${tenure}`;
    assert.check(id);
    const run = scoreCase(sample, tables, evidence);
    assert.ok(acceptsRun(run), id);
    const { tax, incomeTax } = sample.result;
    assert.equal(tax.status, "complete", id);
    assert.equal(incomeTax.status, "complete", id);
    const stateAmount = tax.lines.find(line => line.id === "state-income")?.amount;
    assert.notEqual(stateAmount, undefined, id);
    const expectedState = cell(id, "state-income");
    const stateDelta = (stateAmount ?? NaN) - expectedState;
    // A rounded joint worksheet and the best separate election can differ by $2.
    assert.ok(assert.atMost(stateDelta, 0, 2), `${id} state difference ${stateDelta}`);
    const combined = run.federal + run.payroll + (run.handDelta ?? NaN) + stateDelta;
    assert.ok(assert.atMost(combined, 0, tolerance), `${id} signed difference ${combined}`);
    const returns = incomeTax.value.stateTaxes;
    const credit = (kind: "refundableCredits" | "nonrefundableCredits", program: string) =>
      returns
        .flatMap(state => state[kind])
        .filter(c => c.programId === program)
        .reduce((n, c) => n + c.amount, 0);
    assert.equal(
      credit("refundableCredits", "va-low-income-credit-election:refundable"),
      cell(id, "va-refundable-eitc"),
      id,
    );
    assert.equal(
      credit("nonrefundableCredits", "va-low-income-credit-election:nonrefundable"),
      cell(id, "va-low-income-credit"),
      id,
    );
    assert.equal(
      credit("nonrefundableCredits", "va-ordinary-housing-relief-default"),
      cell(id, "va-local-housing-refund"),
      id,
    );

    const fixture = launch.profiles.find(p => p.id === profile);
    assert.ok(fixture, id);
    const scenario = profileScenario(fixture, tenure, neighbour.jurisdiction, home);
    // Spending, miles and ordinary home value default to the home state. Use
    // the same household quantities on the Virginia column for this comparison.
    const { spending, miles, homeValue, seniorResidence } = sample.input;
    assert.ok(spending !== null && miles !== null && homeValue !== null, id);
    Object.assign(scenario.household, {
      annualTaxableSpending: spending,
      annualMiles: miles,
      ...(tenure === "owner" && !seniorResidence && { homeValue }),
    });
    const comparison = calculateHousehold(scenario, columns).results.find(r => r.jurisdiction === home);
    assert.equal(comparison?.tax.status, "complete", id);
    assert.ok(assert.within(comparison.tax.netYearlyTax, tax.netYearlyTax, 0.01), id);
  }

  const sample = cases.find(c => c.input.profile === "single-eitc" && c.input.tenure === "owner");
  const id = "VA/single-eitc/owner";
  const sheet = sheets.get(id);
  assert.ok(sample && sheet);
  const droppedZero = new Map(sheets).set(id, { ...sheet, "va-no-2026-paid-leave-contribution": "" });
  assert.equal(acceptsRun(scoreCase(sample, { ...tables, hand: droppedZero }, evidence)), false);
  const offset = new Map(sheets).set(id, {
    ...sheet,
    sales: (cell(id, "sales") + 14).toFixed(4),
    property: (cell(id, "property") - 14).toFixed(4),
  });
  assert.equal(acceptsRun(scoreCase(sample, { ...tables, hand: offset }, evidence)), false);
});

test("every offered Virginia editor total agrees with the independent signed worksheet", () => {
  let checked = 0;
  for (const profile of launch.profiles.filter(p => launch.editableInputs.profiles.includes(p.id))) {
    for (const tenure of profile.tenures) {
      for (const edit of launch.editableInputs.edits.filter(e => offered(e, profile.id, tenure, home))) {
        const id = `VA/${profile.id}/${tenure}`;
        const scenario = editedScenario(profileScenario(profile, tenure, home), edit);
        assert.ok(!("invalid" in scenario), `${id}/${edit.id}`);
        const result = calculateHousehold(scenario, columns).results.find(r => r.jurisdiction === home);
        assert.equal(result?.tax.status, "complete", `${id}/${edit.id}`);
        const delta = result.tax.netYearlyTax - cell(id, `edit-${edit.id}`);
        assert.ok(assert.atMost(delta, 0, tolerance), `${id}/${edit.id} signed difference ${delta}`);
        checked++;
      }
    }
  }
  assert.equal(checked, 58);
});
