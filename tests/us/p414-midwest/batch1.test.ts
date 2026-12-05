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
  assert.equal(imports.files.length, 43);
  assert.deepEqual(imports.jurisdictions, ["IL", "KS"]);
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
registerHouseholdTests("US-KS", golden.KS);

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

const ksSchedule = (filing: (typeof statuses)[number], data = year) =>
  program(column("US-KS", data).incomeTax.schedule, `ks-schedule-${filing}`);

test("KS publishes 5.2% and 5.58% wage brackets for all four statuses", () => {
  const reference = references.KS;
  for (const filing of statuses) {
    const schedule = ksSchedule(filing);
    assert.deepEqual(schedule.filingStatuses, [filing]);
    assert.ok(schedule.evidence.sources.includes(reference.source));
    const rows = brackets(schedule);
    assert.deepEqual(rows, filing === status.joint ? reference.jointBrackets : reference.nonjointBrackets);
    near(rows[1][1] * 100, reference.topWageRatePercent, `Kansas ${filing} top rate`);
  }
  const [[, lowRate], [threshold, topRate]] = brackets(ksSchedule(status.single));
  const example = reference.scheduleCalculation;
  near(threshold * lowRate + (example.taxable - threshold) * topRate, example.tax, "Kansas schedule example");
});

test("KS resident tables cover every whole dollar and preserve the K-40 publisher's printed rows", () => {
  const reference = references.KS;
  const extract = fs.readFileSync(
    path.join(root, `docs/verification/2026/sources/${reference.residentTableSource}.txt`),
    "utf8",
  );
  const table = extract.slice(extract.indexOf("--- PDF page 27 of 36 ---"), extract.indexOf("100,001 and over"));
  const expected = [[0, 25, 0, 0]];
  for (const line of table.split("\n")) {
    if (!/^[\d,]+(?: [\d,]+){3,15}$/.test(line)) continue;
    const cells = line.split(" ").map(cell => Number(cell.replaceAll(",", "")));
    assert.equal(cells.length % 4, 0, line);
    for (let i = 0; i < cells.length; i += 4) expected.push(cells.slice(i, i + 4));
  }
  expected.sort(([a], [b]) => a - b);
  assert.equal(expected.length, 2001);
  for (const row of reference.residentTableRows)
    assert.deepEqual(
      expected.find(([from]) => from === row[0]),
      row,
    );
  for (const filing of statuses) {
    const schedule = ksSchedule(filing);
    assert.equal(pilotAmount(schedule.params["table-below"]), reference.residentTableThrough + 1);
    const rows = schedule.params["tax-table-rows"];
    assert.ok(Array.isArray(rows), schedule.id);
    let next = 0;
    const actual = rows.map(value => {
      const row = pilotFields(value);
      const from = pilotAmount(row.from);
      const through = pilotAmount(row.through);
      assert.equal(from, next, `Kansas ${filing} table coverage`);
      next = through + 1;
      return [from, through, pilotAmount(row[filing])];
    });
    assert.equal(next, reference.residentTableThrough + 1);
    assert.deepEqual(
      actual,
      expected.map(([from, through, nonjoint, joint]) => [from, through, filing === status.joint ? joint : nonjoint]),
    );
  }
});

function assertKansasIncome(
  options: TestHousehold,
  expected: { deduction: number; exemptions: number; taxable: number; grossTax: number; eitc?: number },
  data = year,
) {
  const ks = stateResult(household("US-KS", options), data);
  const eitc = expected.eitc ?? 0;
  assert.equal(ks.base.deduction, expected.deduction, "Kansas deduction");
  assert.equal(ks.base.exemptions, expected.exemptions, "Kansas exemptions");
  assert.equal(ks.base.taxableIncome, expected.taxable, "Kansas taxable income");
  near(ks.line(`ks-schedule-${ks.base.filingStatus}`), expected.grossTax, "Kansas gross tax");
  assert.equal(ks.credit("ks-eitc"), eitc, "Kansas EITC");
  near(ks.tax("state-income"), expected.grossTax - eitc, "Kansas net tax");
  return ks;
}

for (const [filing, deduction, exemptions, taxable, grossTax] of [
  [status.single, 3605, 9160, 0, 0],
  [status.single, 3605, 9160, 1, 0],
  [status.single, 3605, 9160, 25, 0],
  [status.single, 3605, 9160, 26, 2],
  [status.single, 3605, 9160, 50, 2],
  [status.single, 3605, 9160, 51, 4],
  [status.single, 3605, 9160, 22999, 1195],
  [status.single, 3605, 9160, 23000, 1195],
  [status.single, 3605, 9160, 23001, 1197],
  [status.joint, 8240, 18320, 45999, 2391],
  [status.joint, 8240, 18320, 46000, 2391],
  [status.joint, 8240, 18320, 46001, 2393],
  [status.single, 3605, 9160, 99999, 5491],
  [status.single, 3605, 9160, 100000, 5491],
  [status.single, 3605, 9160, 100001, 5492.6558],
  [status.joint, 8240, 18320, 100000, 5404],
  [status.joint, 8240, 18320, 100001, 5405.2558],
] as const) {
  test(`KS ${filing} K-40 line 8 at $${taxable} taxable`, () => {
    const agi = taxable + exemptions + deduction;
    const wages = filing === status.joint ? [agi - 10000, 10000] : [agi];
    assertKansasIncome({ status: filing, wages, adultAge: 23 }, { deduction, exemptions, taxable, grossTax });
  });
}

for (const [interest, deduction, taxable, grossTax] of [
  [3604, 3605, 67201, 3664],
  [3605, 3605, 67201, 3664],
  [3606, 3606, 67200, 3661],
]) {
  test(`KS chooses the larger state deduction at $${interest} of mortgage interest`, () => {
    const ks = assertKansasIncome(
      {
        wages: [79966],
        tenure: "owner",
        entries: { annualMortgageInterest: interest },
        overrides: { annualPropertyBill: 0 },
      },
      { deduction, exemptions: 9160, taxable, grossTax },
    );
    assert.equal(ks.income.elections.federal, "standard");
    if (interest !== 3605) assert.equal(ks.income.elections.state, interest < 3605 ? "standard" : "itemized");
  });
}

test("KS head-of-household and newborn exemptions each add $2,320", () => {
  for (const [age, exemptions, taxable, grossTax] of [
    [1, 13800, 60020, 3262],
    [0, 16120, 57700, 3131],
  ]) {
    assertKansasIncome(
      { status: status.head, wages: [80000], dependents: [child(age)] },
      { deduction: 6180, exemptions, taxable, grossTax },
    );
  }
});

test("KS itemizes medical only above 7.5% of AGI", () => {
  for (const [medical, deduction, taxable] of [
    [5999, 4000, 66840],
    [6000, 4000, 66840],
    [6001, 4001, 66839],
  ]) {
    const ks = assertKansasIncome(
      {
        wages: [80000],
        tenure: "owner",
        entries: { annualMortgageInterest: 4000, annualUnreimbursedMedical: medical },
        overrides: { annualPropertyBill: 0 },
      },
      { deduction, exemptions: 9160, taxable, grossTax: 3641 },
    );
    assert.deepEqual(ks.income.elections, { federal: "standard", state: "itemized" });
  }
});

test("KS allows a 17% EITC match only when every listed person has a valid SSN", () => {
  for (const [eligibleSsn, eitc] of [
    [true, 753],
    [false, 0],
  ] as const) {
    const ks = assertKansasIncome(
      { status: status.head, wages: [20000], dependents: [child(8), child(20, { eligibleSsn })] },
      { deduction: 6180, exemptions: 16120, taxable: 0, grossTax: 0, eitc },
    );
    assert.equal(ks.income.federal.earnedIncomeCredit, 4427);
  }
});

test("KS food sales tax credit stays zero on both sides of the repealed $30,615 income limit", () => {
  const credit = references.KS.foodSalesTaxCredit;
  assert.ok(year.sources[credit.source]);
  assert.equal(credit.lastEligibleYear, 2024);
  for (const offset of [-1, 0, 1]) {
    const agi = credit.formerAgiThrough + offset;
    const ks = assertKansasIncome(
      { status: status.head, wages: [agi], dependents: [child(8)] },
      { deduction: 6180, exemptions: 13800, taxable: 10635 + offset, grossTax: 553, eitc: 570 },
    );
    assert.equal(ks.tax("state-income"), 553 - 570 - credit.applicableCredit);
  }
});
