import { readFileSync } from "node:fs";
import test from "node:test";
import { acceptsRun, captures, parseTable, scoreCase, selected } from "../../../../../scripts/us/acceptance/compare.ts";
import { guardInput, type StateAssertions, stateAssertions } from "../../../../../scripts/us/acceptance/guard.ts";
import { readEvidence } from "../../../../../scripts/us/acceptance/scope.ts";
import { loadYear } from "../../../../../src/us/data/load.ts";
import { calculateHousehold } from "../../../../../src/us/engine/household.ts";
import { editedScenario, offered, profileScenario } from "../../../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../../../src/us/publication/load.ts";

const assert: StateAssertions = stateAssertions("WV");

const home = "US-WV";
const states = new Set(["WV"]);
const data = loadYear(2026);
const launch = loadProfiles(2026);
const index = data.jurisdictions.findIndex(column => column.jurisdiction === home);
const westVirginia = data.jurisdictions[index];
const neighbour = data.jurisdictions[index - 1];
const columns = { ...data, jurisdictions: [westVirginia, neighbour] };
const sheets = parseTable(readFileSync(new URL("hand.csv", import.meta.url), "utf8"));

function cell(id: string, field: string) {
  const raw = sheets.get(id)?.[field];
  assert.ok(raw?.trim(), `${id} missing ${field}`);
  const value = Number(raw);
  assert.ok(Number.isFinite(value), `${id} invalid ${field}`);
  return value;
}

test("West Virginia home and comparison totals agree with IT-140 and the pinned federal return", () => {
  const tables = { ...selected(captures(), states), hand: sheets };
  const fresh = parseTable(readFileSync(new URL("supplement.csv", import.meta.url), "utf8"));
  assert.equal(fresh.size, 26);
  for (const [id, updated] of fresh) {
    const original = tables.oracle.get(id);
    assert.ok(original);
    assert.notEqual(updated.digest, original.digest);
    for (const [field, value] of Object.entries(original)) {
      if (!["digest", "state_withheld_income_tax", "local_income_tax", "local_occupational_tax"].includes(field)) {
        assert.equal(updated[field], value, `${id} changed ${field}`);
      }
    }
    tables.oracle.set(id, updated);
  }
  const evidence = readEvidence("WV");
  const cases = assert.cases(states, launch, data, true);
  assert.equal(cases.length, 30);
  for (const sample of cases) {
    const { profile, tenure } = sample.input;
    const id = `WV/${profile}/${tenure}`;
    assert.check(id);
    const run = scoreCase(sample, tables, evidence);
    assert.ok(acceptsRun(run), id);
    const { tax, incomeTax } = sample.result;
    assert.equal(tax.status, "complete", id);
    assert.equal(incomeTax.status, "complete", id);
    const pe = tables.oracle.get(id);
    assert.ok(pe);
    guardInput(sample, pe, true);
    assert.equal(pe.local_income_tax, "0.0000");
    assert.equal(pe.local_occupational_tax, cell(id, "city-income").toFixed(4));
    assert.equal(
      Number(pe.state_withheld_income_tax),
      Math.max(0, cell(id, "state-income") + cell(id, "state-refund")),
    );
    const raw = Number(pe.wv_sctc);
    assert.equal(raw, Number(pe.state_refundable_credits));
    assert.equal(pe.wv_homestead_excess_property_tax_credit, "0.0000");
    assert.equal(raw, run.attribution ? 20_000 : 0, id);
    assert.ok(assert.atMost(run.filedWorksheets?.aligned?.delta ?? NaN, 0, 15), id);

    const fixture = launch.profiles.find(p => p.id === profile);
    assert.ok(fixture, id);
    const scenario = profileScenario(fixture, tenure, neighbour.jurisdiction, home);
    // Spending, miles and ordinary home value default to the home state. Use
    // the same household quantities on the West Virginia column for this comparison.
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

  const sample = cases.find(c => c.input.profile === "single-senior-retired" && c.input.tenure === "owner");
  const id = "WV/single-senior-retired/owner";
  const sheet = sheets.get(id);
  assert.ok(sample && sheet);
  const rejects = (changes: Record<string, string>) => {
    const hand = new Map(sheets).set(id, { ...sheet, ...changes });
    assert.equal(acceptsRun(scoreCase(sample, { ...tables, hand }, evidence)), false, JSON.stringify(changes));
  };
  for (const sign of [-1, 1]) {
    const shift = (field: string, n: number) => (cell(id, field) + sign * n).toFixed(4);
    rejects({ sales: shift("sales", 14), property: shift("property", -14) });
    rejects({ federal_gasoline: shift("federal_gasoline", -14), state_gasoline: shift("state_gasoline", 14) });
    rejects({ "review-sctc": shift("review-sctc", 14), "review-heptc": shift("review-heptc", -14) });
    const sctc = "wv-senior-citizens-property-tax-credit";
    const heptc = "wv-homestead-excess-property-tax-credit";
    rejects({ [sctc]: shift(sctc, 14), [heptc]: shift(heptc, -14) });
  }
  for (const field of [
    "county-income",
    "city-income",
    "wv-employee-program-default",
    "wv-family-tax-credit",
    "wv-dependent-care",
    "wv-nonfamily-adoption-credit",
    "wv-motor-vehicle-property-tax-credit",
    "wv-disabled-veteran-property-tax-credit",
  ]) {
    assert.equal(cell(id, field), 0);
    rejects({ [field]: "" });
  }
});

test("every offered West Virginia editor total agrees with the independent signed worksheet", () => {
  let checked = 0;
  for (const profile of launch.profiles.filter(p => launch.editableInputs.profiles.includes(p.id))) {
    for (const tenure of profile.tenures) {
      for (const edit of launch.editableInputs.edits.filter(e => offered(e, profile.id, tenure, home))) {
        const id = `WV/${profile.id}/${tenure}`;
        const scenario = editedScenario(profileScenario(profile, tenure, home), edit);
        assert.ok(!("invalid" in scenario), `${id}/${edit.id}`);
        const result = calculateHousehold(scenario, columns).results.find(r => r.jurisdiction === home);
        assert.equal(result?.tax.status, "complete", `${id}/${edit.id}`);
        const delta = result.tax.netYearlyTax - cell(id, `edit-${edit.id}`);
        assert.ok(assert.within(delta, 0, 0.01), `${id}/${edit.id} signed difference ${delta}`);
        checked++;
      }
    }
  }
  assert.equal(checked, 58);
});
