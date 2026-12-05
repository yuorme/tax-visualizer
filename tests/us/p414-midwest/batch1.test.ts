import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import type { JurisdictionData, ProgramSet } from "../../../src/us/data/schema.ts";
import references from "../efff0289f6e0ef995427ae7349f2783f4ba0cbca/reference-values.json" with { type: "json" };
import { pilotAmount, pilotFields, pilotPrograms } from "../p4-fed/pilot-parameters.ts";
import golden from "./golden-batch1.json" with { type: "json" };
import imports from "./imports-batch1.json" with { type: "json" };
import { child, complete, household, near, registerHouseholdTests, year } from "./production.ts";

const root = path.resolve(import.meta.dirname, "../../..");
const status = {
  single: "single",
  joint: "married-filing-jointly",
  separate: "married-filing-separately",
  head: "head-of-household",
} as const;
const statuses = Object.values(status);
type State = JurisdictionData["jurisdiction"];
type TestHousehold = Parameters<typeof household>[1];

function column(home: State, data = year) {
  const value = data.jurisdictions.find(state => state.jurisdiction === home);
  assert.ok(value, home);
  return value;
}

function program(set: ProgramSet, id: string) {
  const value = pilotPrograms(set).find(entry => entry.id === id);
  assert.ok(value, id);
  return value;
}

function brackets(schedule: ReturnType<typeof program>) {
  const entries = schedule.params.brackets;
  assert.ok(Array.isArray(entries), schedule.id);
  return entries.map(pilotFields).map(row => [pilotAmount(row.from), pilotAmount(row.rate)]);
}

test("Midwest batch 1 import hashes match the collector files", () => {
  assert.equal(imports.commit, "efff0289f6e0ef995427ae7349f2783f4ba0cbca");
  assert.equal(imports.files.length, 29);
  assert.deepEqual(imports.jurisdictions, ["IL"]);
  const changed: string[] = [];
  for (const file of imports.files) {
    const actual = createHash("sha256")
      .update(fs.readFileSync(path.join(root, file.path)))
      .digest("hex");
    assert.equal(actual, "productionSha256" in file ? file.productionSha256 : file.sha256, file.path);
    if (actual !== file.sha256) changed.push(file.path);
  }
  assert.deepEqual(changed, []);
});

registerHouseholdTests("US-IL", golden.IL);

function stateResult(scenario: UsScenario, data = year) {
  const result = complete(scenario, data);
  assert.equal(result.income.stateReturn.bases.length, 1);
  return { ...result, base: result.income.stateReturn.bases[0] };
}

test("IL publishes one 4.95% wage bracket for all four statuses", () => {
  const ref = references.IL;
  const il = column("US-IL").incomeTax;
  const schedule = program(il.schedule, "il-schedule");
  assert.ok(schedule.evidence.sources.includes(ref.source));
  assert.deepEqual([...schedule.filingStatuses].sort(), [...statuses].sort());
  const rows = brackets(schedule);
  assert.deepEqual(rows, ref.brackets);
  const rate = rows[0][1];
  near(rate * 100, ref.topWageRatePercent, "top rate");
  near(ref.scheduleCalculation.taxable * rate, ref.scheduleCalculation.tax, "bracket example");

  // IDOR publishes a wage-band table example and a distinct exact-wages formula.
  const mary = ref.maryWithholding;
  const exemption = pilotAmount(program(il.base, "il-base").params["personal-exemption"]);
  const separateCeiling = (set: ProgramSet, id: string, key: string) =>
    pilotAmount(pilotFields(program(set, id).params[key])[status.separate]);
  assert.equal(separateCeiling(il.base, "il-base", "exemption-disallow-above"), 250000);
  assert.equal(separateCeiling(column("US-IL").housingCredits, "il-property-credit", "maximum-agi"), 250000);
  const allowance = (exemption * mary.line1Allowances + mary.line2AllowanceAmount * mary.line2Allowances) / mary.weeks;
  assert.equal(Math.round(100 * (mary.weeklyWages - allowance) * rate) / 100, mary.formulaWithholding);
  const extract = fs.readFileSync(path.join(root, `docs/verification/2026/sources/${ref.source}.txt`), "utf8");
  assert.ok(extract.includes(`You withhold $${mary.publishedTableWithholding} from her pay.`));
});

function assertIllinoisIncome(
  options: TestHousehold,
  expected: { exemption: number; taxable: number; grossTax: number; property: number; netTax: number },
  data = year,
) {
  const il = stateResult(household("US-IL", options), data);
  assert.equal(il.base.deduction, 0, "Illinois has no standard or itemized deduction");
  assert.equal(il.base.exemptions, expected.exemption, "Illinois exemptions");
  assert.equal(il.base.taxableIncome, expected.taxable, "Illinois taxable income");
  near(il.line("il-schedule"), expected.grossTax, "Illinois gross tax");
  near(il.credit("il-property-credit"), expected.property, "Illinois property tax credit");
  near(il.tax("state-income"), expected.netTax, "Illinois net tax");
}

for (const [filing, wages, exemption, taxable, grossTax, property] of [
  [status.single, [250000], 2925, 247075, 12230.2125, 100],
  [status.single, [250001], 0, 250001, 12375.0495, 0],
  [status.head, [250000], 5850, 244150, 12085.425, 100],
  [status.head, [250001], 0, 250001, 12375.0495, 0],
  [status.joint, [250000, 250000], 8775, 491225, 24315.6375, 100],
  [status.joint, [250001, 250000], 0, 500001, 24750.0495, 0],
] as const) {
  test(`IL ${filing} exemption and property-credit AGI ceilings at $${wages.join(" + ")}`, () => {
    assertIllinoisIncome(
      {
        status: filing,
        wages: [...wages],
        dependents: [status.head, status.joint].some(value => value === filing) ? [child(8)] : [],
        tenure: "owner",
        entries: { homeValue: 400000 },
        overrides: { annualPropertyBill: 2000 },
      },
      { exemption, taxable, grossTax, property, netTax: grossTax - property },
    );
  });
}

for (const [wages, taxable, grossTax] of [
  [2924, 0, 0],
  [2925, 0, 0],
  [2926, 1, 0.0495],
]) {
  test(`IL flat tax starts above the $2,925 exemption at $${wages}`, () => {
    assertIllinoisIncome(
      { wages: [wages], adultAge: 17 },
      { exemption: 2925, taxable, grossTax, property: 0, netTax: grossTax },
    );
  });
}

test("IL owner property credit is limited to tax while a renter gets zero", () => {
  const owner = stateResult(
    household("US-IL", {
      wages: [5000],
      adultAge: 17,
      tenure: "owner",
      entries: { homeValue: 400000 },
      overrides: { annualPropertyBill: 3000 },
    }),
  );
  near(owner.line("credit:il-property-credit:entitlement"), 150, "5% of property tax");
  near(owner.credit("il-property-credit"), 102.7125, "tax liability cap");
  assert.equal(owner.tax("state-income"), 0);
  assert.equal(stateResult(household("US-IL", { wages: [75000] })).credit("il-property-credit"), 0);
});

function assertIllinoisCredits(
  options: TestHousehold,
  [federal, eitc, ctc]: readonly [number, number, number],
  data = year,
) {
  const il = stateResult(household("US-IL", options), data);
  assert.equal(il.income.federal.earnedIncomeCredit, federal, "federal EITC");
  assert.equal(il.credit("il-eitc"), eitc, "Illinois EITC");
  assert.equal(il.credit("il-child-credit"), ctc, "Illinois child credit");
  near(il.tax("state-income"), il.line("il-schedule") - eitc - ctc, "both Illinois credits are refundable");
}

for (const [adultAge, federal, eitc] of [
  [17, 0, 0],
  [18, 0, 133],
  [24, 0, 133],
  [25, 664, 133],
]) {
  test(`IL childless EITC for a ${adultAge}-year-old`, () => {
    assertIllinoisCredits({ wages: [10000], adultAge }, [federal, eitc, 0]);
  });
}

for (const [name, dependent, federal, eitc, ctc] of [
  ["age 11", child(11), 4427, 885, 354],
  ["age 12", child(12), 4427, 885, 0],
  ["ITIN", child(11, { eligibleSsn: false }), 0, 885, 354],
] as const) {
  test(`IL qualifying-child EITC and child credit, ${name}`, () => {
    assertIllinoisCredits({ wages: [20000], dependents: [dependent] }, [federal, eitc, ctc]);
  });
}
