import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { scheduleInput } from "../../../scripts/us/test-fixtures/schedule-input.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import type { JurisdictionData, Parameter, ProgramSet } from "../../../src/us/data/schema.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import references from "../efff0289f6e0ef995427ae7349f2783f4ba0cbca/reference-values.json" with { type: "json" };
import { pilotAmount, pilotFields, pilotPrograms } from "../p4-fed/pilot-parameters.ts";
import golden from "./golden-batch1.json" with { type: "json" };
import ksWorksheet from "./golden-ks-worksheet.json" with { type: "json" };
import imports from "./imports-batch1.json" with { type: "json" };
import { child, complete, household, moved, near, registerHouseholdTests, year } from "./production.ts";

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

test("Midwest batch 1 import hashes match the #596 review and #603 Kansas worksheet", () => {
  assert.equal(imports.commit, "efff0289f6e0ef995427ae7349f2783f4ba0cbca");
  assert.equal(imports.files.length, 54);
  assert.deepEqual(imports.jurisdictions, ["IL", "KS", "SD"]);
  const changed: string[] = [];
  for (const file of imports.files) {
    const actual = createHash("sha256")
      .update(fs.readFileSync(path.join(root, file.path)))
      .digest("hex");
    assert.equal(actual, "productionSha256" in file ? file.productionSha256 : file.sha256, file.path);
    if (actual !== file.sha256) {
      const reason =
        file.path === "data/us/2026/midwest/KS.yaml"
          ? "#596 review, #603 K-40 worksheet, #669 care credits, #810 homestead refund and #823 K-40H advance default, #852 senior returns"
          : file.path.endsWith("/IL.yaml")
            ? "#596 review; #813 senior returns, #790 Schedule M line 15"
            : "#596 review";
      assert.equal("change" in file ? file.change : undefined, reason, file.path);
      changed.push(file.path);
    }
  }
  assert.deepEqual(
    changed,
    ["IL", "KS", "SD"].map(code => `data/us/2026/midwest/${code}.yaml`),
  );
});

registerHouseholdTests("US-IL", golden.IL);
registerHouseholdTests("US-KS", golden.KS);
registerHouseholdTests("US-SD", golden.SD);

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
  [status.single, [250000], 2925, 247075, 12230, 100],
  [status.single, [250001], 0, 250001, 12375, 0],
  [status.head, [250000], 5850, 244150, 12085, 100],
  [status.head, [250001], 0, 250001, 12375, 0],
  [status.joint, [250000, 250000], 8775, 491225, 24316, 100],
  [status.joint, [250001, 250000], 0, 500001, 24750, 0],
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
  [2926, 1, 0],
  [2935, 10, 0],
  [2936, 11, 1],
]) {
  test(`IL flat tax applies the $2,925 exemption and whole-dollar rounding at $${wages}`, () => {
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
  assert.equal(owner.credit("il-property-credit"), 103, "tax liability cap");
  assert.equal(owner.tax("state-income"), 0);
  assert.equal(stateResult(household("US-IL", { wages: [75000] })).credit("il-property-credit"), 0);
});

test("IL whole-dollar line 14 keeps the owner's federal tax in the $75,000 row", () => {
  const scenario = household("US-IL", {
    wages: [100000],
    tenure: "owner",
    entries: { annualMortgageInterest: 18295 },
    overrides: { annualPropertyBill: 2000 },
  });
  const il = stateResult(scenario);
  assert.equal(il.base.taxableIncome, 97075);
  assert.equal(il.line("il-schedule"), 4805);
  assert.equal(il.credit("il-property-credit"), 100);
  assert.equal(il.income.estimatedStateLocalIncomeTaxPaid.value, 4705);
  assert.equal(il.income.federal.taxableIncome, 75000);
  assert.equal(il.tax("federal-income"), 11218);
  assert.equal(il.bar.tax.netYearlyTax, 25573);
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
  test(`IL childless EITC at age ${adultAge}`, () => {
    assertIllinoisCredits({ wages: [10000], adultAge }, [federal, eitc, 0]);
  });
}

test("IL child credit is awarded once for two children under 12", () => {
  assertIllinoisCredits({ wages: [20000], dependents: [child(10), child(11)] }, [7316, 1463, 585]);
});

test("IL nondependent qualifying child needs more than six months of residence", () => {
  for (const [monthsInHome, eitc, ctc] of [
    [6, 0, 0],
    [7, 885, 354],
  ] as const) {
    const dependent = child(11, { monthsInHome, childTaxCreditQualifyingChild: false });
    assertIllinoisCredits({ wages: [20000], dependents: [dependent] }, [4427, eitc, ctc]);
  }
});

test("IL EITC age tests include children under 19 and full-time students under 24", () => {
  for (const [age, fullTimeStudent, eitc] of [
    [18, false, 885],
    [19, false, 0],
    [23, true, 885],
    [24, true, 0],
  ] as const) {
    const dependent = child(age, { fullTimeStudent, eitcQualifyingChild: true });
    // The federal eligibility flag is held fixed to isolate Illinois's own age checks.
    assertIllinoisCredits({ wages: [20000], dependents: [dependent] }, [4427, eitc, 0]);
  }
});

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
  [status.single, 3605, 9160, 100001, 5493],
  [status.joint, 8240, 18320, 100000, 5404],
  [status.joint, 8240, 18320, 100001, 5405],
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

for (const filing of statuses) {
  test(`KS K-40 table and worksheet goldens for ${filing}`, () => {
    for (const row of ksWorksheet.line8) {
      const input = scheduleInput(
        {
          id: "ks-line-8",
          jurisdiction: "US-KS",
          filingStatus: filing,
          taxableIncome: row.taxable,
          calculation: "K-40 page 34, line 8",
        },
        column("US-KS"),
      );
      const result = calculateStateSchedule(input);
      assert.equal(result.status, "complete");
      assert.equal(
        result.value.taxBeforeCredits,
        filing === status.joint ? row.joint : row.nonjoint,
        String(row.taxable),
      );
    }
  });
}

test("KS whole-dollar K-40 tax puts the review owner in the $98,200 federal table row", () => {
  const ks = stateResult(
    household("US-KS", {
      wages: [150000],
      tenure: "owner",
      entries: { annualMortgageInterest: 36276 },
      // The worksheet uses the full $4,000 property tax, with no advance credited.
      overrides: { annualPropertyBill: 4000, propertyReliefAlreadyIncluded: false, countyEffectivePercentOfGross: 4 },
    }),
  );
  // K-40 line 7 = 150,000 - 36,276 - 4,000 - 9,160. Line 8 = 100,564 × 5.58% - 87 = 5,524.4712.
  const expected = ksWorksheet.reviewOwner;
  assert.equal(ks.base.taxableIncome, 100564);
  assert.equal(ks.tax("state-income"), expected.stateTax);
  assert.equal(ks.tax("county-income"), expected.countyTax);
  assert.equal(ks.income.estimatedStateLocalIncomeTaxPaid.value, expected.payment);
  // Schedule A leaves 150,000 - 36,276 - 4,000 - 11,524 = 98,200. Its $98,225 row midpoint
  // gives 5,800 + (98,225 - 50,400) × 22% = 16,321.50, which rounds to 16,322.
  assert.equal(ks.income.federal.taxableIncome, expected.federalTaxable);
  assert.equal(ks.tax("federal-income"), expected.federalTax);
  assert.equal(ks.bar.tax.netYearlyTax, expected.netYearlyTax);
});

test("KS uses the printed $87 subtraction at $100,010 on K-40 line 7", () => {
  const worksheet = references.KS.residentWorksheet;
  const publishedTax = Math.round(100010 * worksheet.rate - worksheet.nonjointSubtraction);
  assert.equal(publishedTax, 5494);
  assertKansasIncome(
    { wages: [112775] },
    { deduction: 3605, exemptions: 9160, taxable: 100010, grossTax: publishedTax },
  );
});

test("KS applies the published 2026 K-40SVR limits", () => {
  const reference = references.KS.propertyTaxRelief;
  const relief = program(column("US-KS").housingCredits, "ks-svr-deferred");
  assert.equal(relief.program, "ks-svr-v1");
  assert.equal(relief.params["paid-separately"], true);
  assert.ok(relief.evidence.sources.includes(reference.source));
  assert.equal(pilotAmount(relief.params["income-ceiling"]), reference.incomeCeiling);
  assert.equal(pilotAmount(relief.params["base-year-property-value-ceiling"]), reference.baseYearPropertyValueCeiling);
  assert.equal(pilotAmount(relief.params["minimum-age"]), reference.minimumAge);
});

function assertSouthDakotaRates(data = year) {
  const reference = references.SD;
  const sd = column("US-SD", data);
  const schedule = program(sd.incomeTax.schedule, "sd-wage-tax");
  assert.ok(schedule.evidence.sources.includes(reference.source));
  assert.deepEqual([...schedule.filingStatuses].sort(), [...statuses].sort());
  assert.equal(schedule.program, "verified-zero");
  assert.equal(pilotAmount(schedule.params.amount), reference.topWageRatePercent);
  assert.equal(pilotAmount(sd.sales.stateRate), reference.stateSalesRatePercent, "South Dakota state sales rate");
  assert.equal(
    pilotAmount(sd.sales.weightedLocalRate),
    reference.weightedLocalSalesRatePercent,
    "South Dakota local sales rate",
  );
  assert.equal(
    pilotAmount(sd.sales.combinedRate),
    reference.combinedSalesRatePercent,
    "South Dakota combined sales rate",
  );
}

test("SD DOR reports no income tax and 4.2% state sales tax", () => {
  assertSouthDakotaRates();
  const example = references.SD.scheduleCalculation;
  assertSouthDakota({ wages: [example.taxable] }, { stateTax: example.tax, sales: 0, property: 0 });
});

function assertSouthDakota(
  options: TestHousehold,
  expected: { stateTax: number; sales: number; property: number },
  data = year,
) {
  const sd = stateResult(household("US-SD", options), data);
  assert.equal(sd.base.taxableIncome, 0);
  assert.equal(sd.income.estimatedStateLocalIncomeTaxPaid.value, 0);
  assert.equal(sd.tax("state-income"), expected.stateTax, "South Dakota state tax");
  assert.equal(sd.tax("county-income"), 0);
  assert.equal(sd.tax("city-income"), 0);
  near(sd.tax("sales"), expected.sales, "South Dakota sales tax");
  near(sd.tax("property"), expected.property, "South Dakota property tax");
}

const sdProperty = references.SD.ownerProperty;
const sdOwnerBill = (homeValue: number) => (homeValue * sdProperty.taxAggregate) / sdProperty.valueAggregate;

for (const [spending, sales, homeValue] of [
  [0, 0, 399999],
  [1, 0.0611, 400000],
  [10000, 611, 400001],
]) {
  test(`SD owner pays sales on $${spending} and ACS proxy on $${homeValue} with zero income tax`, () => {
    assertSouthDakota(
      { wages: [500001], tenure: "owner", entries: { annualTaxableSpending: spending, homeValue } },
      { stateTax: 0, sales, property: sdOwnerBill(homeValue) },
    );
  });
}

test("SD homeowner bill override takes precedence and a renter owes no direct property tax", () => {
  for (const annualPropertyBill of [0, 1, 2000]) {
    assertSouthDakota(
      { wages: [75000], tenure: "owner", entries: { homeValue: 400000 }, overrides: { annualPropertyBill } },
      { stateTax: 0, sales: 0, property: annualPropertyBill },
    );
  }
  assertSouthDakota(
    { status: status.joint, wages: [125000, 75000], entries: { homeValue: 400000, annualTaxableSpending: 10000 } },
    { stateTax: 0, sales: 611, property: 0 },
  );
});

test("SD records enacted sales and service tax refund limits in the deferred inventory", () => {
  const reference = references.SD.deferredRelief;
  const relief = program(column("US-SD").housingCredits, "sd-elder-disabled-refund-deferred");
  assert.equal(relief.program, "deferred-credit-parameters");
  assert.equal(relief.params["not-yet-modelled"], true);
  assert.equal(relief.evidence.estimated, false);
  assert.ok(relief.evidence.sources.includes(reference.source));
  assert.equal(pilotAmount(relief.params["minimum-age"]), reference.minimumAge);
  assert.equal(pilotAmount(relief.params["single-income-ceiling"]), reference.singleIncomeLimit);
  assert.equal(pilotAmount(relief.params["multi-person-income-ceiling"]), reference.multipleIncomeLimit);
  assert.equal(pilotAmount(relief.params["single-refund-cap"]), reference.singleRefundCap);
  assert.equal(pilotAmount(relief.params["multi-person-refund-cap"]), reference.multipleRefundCap);
  assert.equal(relief.params["eligible-tax"], "retail-sales-and-service-tax");
});

function isolated(home: State) {
  const state = structuredClone(column(home));
  return { ...year, jurisdictions: [state] };
}

function assertGap(scenario: UsScenario, data: typeof year, pattern: RegExp) {
  const found = calculateHousehold(scenario, data).results.find(result => result.jurisdiction === scenario.home);
  assert.ok(found);
  assert.equal(found.tax.eligibleForRanking, false);
  assert.equal(found.tax.netYearlyTax, null);
  assert.equal(found.incomeTax.status, "incomplete");
  assert.match(JSON.stringify(found.incomeTax.gaps), pattern);
}

// Each Illinois supplement key is reached independently, including the EITC-only nondependent child branch.
const nondependentChild = child(11, { childTaxCreditQualifyingChild: false });
const newborn = child(0, { monthsInHome: 1, childTaxCreditQualifyingChild: false });
for (const [id, key, dependent] of [
  ["il-eitc", "child-age-before-student", child(11)],
  ["il-eitc", "student-age-under", child(23, { fullTimeStudent: true, eitcQualifyingChild: true })],
  ["il-eitc", "child-residence-months-over", child(11)],
  ["il-eitc", "newborn-age", newborn],
  ["il-child-credit", "child-residence-months-over", nondependentChild],
  ["il-child-credit", "newborn-age", newborn],
] as const) {
  test(`IL missing ${id}.${key} makes its consuming household unrankable`, () => {
    const scenario = household("US-IL", { wages: [20000], dependents: [dependent] });
    assert.equal(complete(scenario).credit("il-eitc"), 885);
    const data = isolated("US-IL");
    const params = program(column("US-IL", data).incomeTax.credits, id).params;
    assert.ok(Object.hasOwn(params, key));
    delete params[key];
    assertGap(scenario, data, new RegExp(key));
  });
}

function setValue(amount: Parameter | undefined, value: number) {
  assert.ok(amount && typeof amount === "object" && "status" in amount && amount.status === "available");
  assert.notEqual(amount.value, value);
  amount.value = value;
}

function mutation(
  name: string,
  home: State,
  change: (col: JurisdictionData) => void,
  verify: (data: typeof year) => void,
  failure: RegExp,
) {
  test(`${home} isolated ${name} mutation fails its tax assertion`, () => {
    const data = isolated(home);
    verify(data);
    change(data.jurisdictions[0]);
    assert.throws(() => verify(data), failure);
  });
}

function mutateBracket(set: ProgramSet, id: string, index: number, key: "from" | "rate", value: number) {
  const rows = program(set, id).params.brackets;
  assert.ok(Array.isArray(rows));
  setValue(pilotFields(rows[index])[key], value);
}

const ilCap = (data: typeof year) =>
  assertIllinoisIncome(
    { wages: [250000], tenure: "owner", entries: { homeValue: 400000 }, overrides: { annualPropertyBill: 2000 } },
    { exemption: 2925, taxable: 247075, grossTax: 12230, property: 100, netTax: 12130 },
    data,
  );
const ilYoung = (data: typeof year) =>
  assertIllinoisCredits({ wages: [20000], dependents: [child(11)] }, [4427, 885, 354], data);

mutation(
  "flat rate",
  "US-IL",
  c => mutateBracket(c.incomeTax.schedule, "il-schedule", 0, "rate", 0.05),
  ilCap,
  /Illinois gross tax/,
);
mutation(
  "personal allowance",
  "US-IL",
  c => setValue(program(c.incomeTax.base, "il-base").params["personal-exemption"], 2926),
  ilCap,
  /Illinois exemptions/,
);
mutation(
  "allowance AGI cap",
  "US-IL",
  c => {
    const params = program(c.incomeTax.base, "il-base").params;
    setValue(pilotFields(params["exemption-disallow-above"]).single, 249999);
  },
  ilCap,
  /Illinois exemptions/,
);
mutation(
  "property credit rate",
  "US-IL",
  c => setValue(program(c.housingCredits, "il-property-credit").params.rate, 0.06),
  ilCap,
  /Illinois property tax credit/,
);
mutation(
  "property credit AGI cap",
  "US-IL",
  c => {
    const params = program(c.housingCredits, "il-property-credit").params;
    setValue(pilotFields(params["maximum-agi"]).single, 249999);
  },
  ilCap,
  /Illinois property tax credit/,
);
mutation(
  "dependent allowance",
  "US-IL",
  c => setValue(program(c.incomeTax.base, "il-base").params["dependent-exemption"], 2926),
  data => {
    assertIllinoisIncome(
      { wages: [250000], status: status.head, dependents: [child(8)] },
      { exemption: 5850, taxable: 244150, grossTax: 12085, property: 0, netTax: 12085 },
      data,
    );
  },
  /Illinois exemptions/,
);
mutation(
  "EITC match",
  "US-IL",
  c => setValue(program(c.incomeTax.credits, "il-eitc").params["federal-match"], 0.19),
  ilYoung,
  /Illinois EITC/,
);
mutation(
  "child credit match",
  "US-IL",
  c => setValue(program(c.incomeTax.credits, "il-child-credit").params["state-eitc-match"], 0.39),
  ilYoung,
  /Illinois child credit/,
);
mutation(
  "child credit age cap",
  "US-IL",
  c => setValue(program(c.incomeTax.credits, "il-child-credit").params["child-age-exclusive"], 11),
  ilYoung,
  /Illinois child credit/,
);
mutation(
  "childless EITC age",
  "US-IL",
  c => setValue(program(c.incomeTax.credits, "il-eitc").params["childless-minimum-age"], 19),
  data => {
    assertIllinoisCredits({ wages: [10000], adultAge: 18 }, [0, 133, 0], data);
  },
  /Illinois EITC/,
);

const ksSingle = "ks-schedule-single";
const ksAtTableLimit = (data: typeof year) =>
  assertKansasIncome({ wages: [112765] }, { deduction: 3605, exemptions: 9160, taxable: 100000, grossTax: 5491 }, data);
const ksAboveTableLimit = (data: typeof year) =>
  assertKansasIncome({ wages: [112766] }, { deduction: 3605, exemptions: 9160, taxable: 100001, grossTax: 5493 }, data);
const ksNewborn = (data: typeof year) =>
  assertKansasIncome(
    { status: status.head, wages: [80000], dependents: [child(0)] },
    { deduction: 6180, exemptions: 16120, taxable: 57700, grossTax: 3131 },
    data,
  );
const ksEitc = (eligibleSsn: boolean, data: typeof year) =>
  assertKansasIncome(
    { status: status.head, wages: [20000], dependents: [child(8), child(20, { eligibleSsn })] },
    { deduction: 6180, exemptions: 16120, taxable: 0, grossTax: 0, eitc: eligibleSsn ? 753 : 0 },
    data,
  );

mutation(
  "single standard deduction",
  "US-KS",
  c => {
    setValue(pilotFields(program(c.incomeTax.base, "ks-base").params["standard-deduction"]).single, 3606);
  },
  ksAtTableLimit,
  /Kansas deduction/,
);
mutation(
  "single personal exemption",
  "US-KS",
  c => {
    setValue(pilotFields(program(c.incomeTax.base, "ks-base").params["personal-exemption"]).single, 9159);
  },
  ksAtTableLimit,
  /Kansas exemptions/,
);
mutation(
  "dependent exemption",
  "US-KS",
  c => setValue(program(c.incomeTax.base, "ks-base").params["dependent-exemption"], 2319),
  ksNewborn,
  /Kansas exemptions/,
);
mutation(
  "newborn exemption",
  "US-KS",
  c => setValue(program(c.incomeTax.base, "ks-base").params["newborn-additional-exemption"], 2319),
  ksNewborn,
  /Kansas exemptions/,
);
mutation(
  "medical floor",
  "US-KS",
  c => setValue(program(c.incomeTax.base, "ks-base").params["medical-floor"], 0.074),
  data => {
    assertKansasIncome(
      {
        wages: [80000],
        tenure: "owner",
        entries: { annualMortgageInterest: 4000, annualUnreimbursedMedical: 6001 },
        overrides: { annualPropertyBill: 0 },
      },
      { deduction: 4001, exemptions: 9160, taxable: 66839, grossTax: 3641 },
      data,
    );
  },
  /Kansas deduction/,
);
mutation(
  "worksheet rounding to cents",
  "US-KS",
  c => setValue(program(c.incomeTax.schedule, ksSingle).params["tax-decimal-places"], 2),
  ksAboveTableLimit,
  /Kansas gross tax: 5493\.06 != 5493/,
);
mutation(
  "worksheet cutoff one dollar late",
  "US-KS",
  c => setValue(program(c.incomeTax.schedule, ksSingle).params["table-below"], 100002),
  ksAboveTableLimit,
  /ks-schedule-single: No tax-table row for taxable income/,
);
mutation(
  "final table row one dollar too narrow",
  "US-KS",
  c => {
    const rows = program(c.incomeTax.schedule, ksSingle).params["tax-table-rows"];
    assert.ok(Array.isArray(rows));
    setValue(pilotFields(rows.at(-1)).through, 99999);
  },
  ksAtTableLimit,
  /ks-schedule-single: No tax-table row for taxable income/,
);
mutation(
  "table cutoff",
  "US-KS",
  c => setValue(program(c.incomeTax.schedule, ksSingle).params["table-below"], 100000),
  ksAtTableLimit,
  /Kansas gross tax/,
);
mutation(
  "last table amount",
  "US-KS",
  c => {
    const rows = program(c.incomeTax.schedule, ksSingle).params["tax-table-rows"];
    assert.ok(Array.isArray(rows));
    setValue(pilotFields(rows.at(-1)).single, 5490);
  },
  ksAtTableLimit,
  /Kansas gross tax/,
);
mutation(
  "EITC rate",
  "US-KS",
  c => setValue(program(c.incomeTax.credits, "ks-eitc").params.rate, 0.16),
  data => ksEitc(true, data),
  /Kansas EITC/,
);
mutation(
  "EITC SSN requirement",
  "US-KS",
  c => {
    program(c.incomeTax.credits, "ks-eitc").params["all-listed-persons-require-eligible-ssn"] = false;
  },
  data => ksEitc(false, data),
  /Kansas EITC/,
);

const sdOwner = (data: typeof year) => {
  const result = complete(moved("ny-owner", "US-SD"), data);
  for (const id of ["sales", "property", "state-gasoline"])
    near(result.tax(id), golden.SD["ny-owner"].lines[id as "sales" | "property" | "state-gasoline"], id);
};
mutation(
  "state sales rate",
  "US-SD",
  c => setValue(c.sales.stateRate, 4.5),
  assertSouthDakotaRates,
  /South Dakota state sales rate/,
);
mutation(
  "local sales rate",
  "US-SD",
  c => setValue(c.sales.weightedLocalRate, 2),
  assertSouthDakotaRates,
  /South Dakota local sales rate/,
);
mutation("combined sales rate", "US-SD", c => setValue(c.sales.combinedRate, 6.2), sdOwner, /sales:/);
mutation("owner property rate", "US-SD", c => setValue(c.housing.ownerEffectiveRate, 0.01), sdOwner, /property:/);
mutation(
  "per-gallon gasoline excise",
  "US-SD",
  c => {
    assert.equal(c.driving.gasoline.status, "available");
    setValue(c.driving.gasoline.periods[0].rate, 0.29);
  },
  sdOwner,
  /state-gasoline:/,
);

test("SD replacing verified zero with missing wage-tax coverage makes the household unrankable", () => {
  const data = isolated("US-SD");
  column("US-SD", data).incomeTax.schedule = { status: "missing", reason: "Missing South Dakota schedule" };
  assertGap(moved("ny-owner", "US-SD"), data, /US-SD.incomeTax.schedule/);
});
