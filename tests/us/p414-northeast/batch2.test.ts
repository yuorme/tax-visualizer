// Whole-dollar expectations are derived in docs/verification/2026/us/p414-northeast.md.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { deriveDriving } from "../../../scripts/us/derive/driving.ts";
import { deriveHousing } from "../../../scripts/us/derive/housing.ts";
import { deriveIrsSpending } from "../../../scripts/us/derive/irs-spending.ts";
import { deriveLocalIncome } from "../../../scripts/us/derive/local-income.ts";
import { readPinned } from "../../../scripts/us/derive/shared.ts";
import type { Parameter, ProgramSet } from "../../../src/us/data/schema.ts";
import { calculateStateBase, stateBaseCandidates } from "../../../src/us/engine/state/base/index.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { pilotAmount as amount, pilotPrograms as programs } from "../p4-fed/pilot-parameters.ts";
import references from "../p4-ne/reference-values.json" with { type: "json" };
import { inputFor as baseInput, complete as covered } from "../p6a-ne/helpers.ts";
import { type Fixture as CreditFixture, input as creditInput } from "../p6c-ne/helpers.ts";
import golden from "./golden-batch2.json" with { type: "json" };
import njResidentTable from "./golden-nj-resident-table.json" with { type: "json" };
import imports from "./imports-batch2.json" with { type: "json" };
import {
  child,
  column,
  forState,
  household,
  near,
  schedule,
  stateResult,
  verifyHousehold,
  year,
} from "./production.ts";

const root = new URL("../../../", import.meta.url);
const codes = ["MA", "NJ", "RI"] as const;
type Home = `US-${(typeof codes)[number]}`;
const statuses = ["single", "married-filing-jointly", "married-filing-separately", "head-of-household"] as const;
const packetKinds = ["driving", "housing", "irs-spending", "local-income"] as const;
const calculateCredit = createStateCreditCalculator({ federalData: year.federal });
const { MA: ma, NJ: nj, RI: ri } = references;

interface Pin {
  path: string;
  sha256: string;
  productionSha256?: string;
  change?: string;
}

test("Northeast batch 2 pins every collector import and the exact reviewed-change list", () => {
  assert.equal(imports.commit, "d6f9e0bbd0a8decc6c670a737664cc1d5de655f5");
  assert.deepEqual(imports.jurisdictions, codes);
  assert.equal(imports.files.length, 80);
  const paths = new Set<string>();
  const changed: string[] = [];
  for (const file of imports.files as Pin[]) {
    assert.match(file.sha256, /^[a-f0-9]{64}$/);
    assert.equal(file.productionSha256 === undefined, file.change === undefined, file.path);
    assert.ok(!paths.has(file.path), file.path);
    const actual = createHash("sha256")
      .update(readFileSync(new URL(file.path, root)))
      .digest("hex");
    assert.equal(actual, file.productionSha256 ?? file.sha256, file.path);
    if (actual !== file.sha256) {
      assert.equal(
        file.change,
        file.path.endsWith("/MA.yaml")
          ? "Massachusetts Form 1 line 46, https://github.com/yuorme/tax-visualizer/issues/669 and #838 senior returns"
          : file.path.endsWith("/RI.yaml")
            ? "Rhode Island Schedule I, https://github.com/yuorme/tax-visualizer/issues/766 and #859 senior returns"
            : "#599 review and #601 resident table and https://github.com/yuorme/tax-visualizer/issues/669 (dependent-care worksheets) and #860 senior returns and #1152 NJ college exemption (https://github.com/yuorme/tax-visualizer/pull/1251#issuecomment-8100018562)",
        file.path,
      );
      changed.push(file.path);
    }
    paths.add(file.path);
  }
  assert.deepEqual(changed, [
    "data/us/2026/northeast/MA.yaml",
    "data/us/2026/northeast/NJ.yaml",
    "data/us/2026/northeast/RI.yaml",
  ]);
  for (const code of codes) {
    assert.ok(paths.has(`data/us/2026/northeast/${code}.yaml`));
    for (const kind of packetKinds) assert.ok(paths.has(`tests/us/p4-ne/packets/${code}-${kind}.json`));
  }
});

for (const code of codes) {
  const home = `US-${code}` as const;
  for (const [id, expected] of Object.entries(golden[code])) {
    test(`Northeast batch 2 ${code} moved P8b household ${id}`, () => verifyHousehold(home, id, expected));
  }
  test(`${code} collector packets reproduce production defaults`, () => {
    const state = column(home);
    const packet = (kind: (typeof packetKinds)[number]) =>
      readPinned(fileURLToPath(new URL(`../p4-ne/packets/${code}-${kind}.json`, import.meta.url)));
    const { gasoline: _gasoline, ...driving } = state.driving;
    assert.deepEqual(deriveHousing(packet("housing")).housing, state.housing);
    assert.deepEqual(deriveDriving(packet("driving")).driving, driving);
    assert.deepEqual(deriveIrsSpending(packet("irs-spending")).sales.spending, state.sales.spending);
    assert.deepEqual(deriveLocalIncome(packet("local-income")).localIncome, state.localIncome);
  });
}

function params(set: ProgramSet, id: string) {
  const found = programs(set).find(program => program.id === id);
  assert.ok(found, id);
  return found.params;
}

function rows(parameter: Parameter | undefined) {
  assert.ok(Array.isArray(parameter));
  return parameter.map(row => {
    assert.ok(row && typeof row === "object" && "fields" in row);
    return row.fields;
  });
}

function scheduleParams(home: Home, id: string, data = year) {
  return params(column(home, data).incomeTax.schedule, id);
}

function housingParams(home: Home, id: string, data = year) {
  return params(column(home, data).housingCredits, id);
}

type BaseOptions = Omit<Parameters<typeof baseInput>[0], "jurisdiction">;

function base(home: Home, options: BaseOptions, data = year) {
  const input = baseInput({ ...options, jurisdiction: home });
  const [result] = covered(calculateStateBase({ ...input, data: column(home, data) }, { federalData: data.federal }));
  return result;
}

function credit(home: Home, id: string, fixture: Partial<CreditFixture> & Pick<CreditFixture, "income">, data = year) {
  const input = creditInput({ id, jurisdiction: home, tax: 2000, expected: {}, net: 0, ...fixture });
  return covered(calculateCredit({ ...input, data: column(home, data) })).returnLines[`credit:${id}:applied`];
}

function adjacent(boundary: number) {
  return [Math.max(0, boundary - 1), boundary, boundary + 1];
}

function checkSources(...ids: string[]) {
  for (const id of ids) assert.ok(year.sources[id], id);
}

test("MA Form 1 tax table handoff, flat tax and separately rounded 4% surtax", () => {
  checkSources(ma.scheduleSource, ma.form1Source, ...ma.topWageRate.sources);
  const p = scheduleParams("US-MA", "ma-wage-schedule");
  assert.equal(amount(p["top-wage-rate"]), ma.topWageRate.ratePercent);
  for (const status of statuses) {
    for (const [taxable, regular, surtax] of ma.scheduleCases) {
      const tax = schedule("US-MA", status, taxable);
      assert.equal(tax.scheduleTax, regular, `${status} at ${taxable}`);
      assert.equal(tax.surcharges, surtax, `${status} at ${taxable}`);
    }
  }
});

test("MA wage base exemptions, per-worker FICA, rent and itemized medical boundaries", () => {
  for (const [status, wages, dependents, exemption] of [
    ["single", [50000], 0, 4400],
    ["head-of-household", [50000], 1, 7800],
    ["married-filing-jointly", [25000, 25000], 2, 10800],
  ] as const) {
    assert.equal(base("US-MA", { status, wages: [...wages], dependents }).exemptions, exemption);
  }
  assert.equal(amount(params(column("US-MA").incomeTax.base, "ma-wage-base")["rent-separate-cap"]), 2000);
  for (const wages of adjacent(4765)) {
    assert.equal(
      base("US-MA", { wages: [wages] }).taxableIncome,
      Math.max(0, wages - Math.round(wages * 0.0765) - 4400),
    );
  }
  for (const [rent, deduction] of [
    [0, 0],
    [7998, 3999],
    [7999, 4000],
    [8000, 4000],
    [8001, 4000],
  ]) {
    assert.equal(base("US-MA", { wages: [50000], tenure: "renter", rent }).returnLines.rentDeduction, deduction);
  }
  for (const [wage, deduction] of [
    [26137, 1999],
    [26138, 2000],
    [26144, 2000],
    [26145, 2000],
  ]) {
    const { returnLines } = base("US-MA", { wages: [wage, 1000] });
    assert.equal(returnLines.ficaDeductionAdult0, deduction);
    assert.equal(returnLines.ficaDeductionAdult1, 77);
  }
  for (const medical of adjacent(7500)) {
    const options = { wages: [100000], medical, gifts: 50001, mortgage: 40000 };
    assert.equal(base("US-MA", options).returnLines.medicalExemption, 0);
    const { returnLines } = base("US-MA", { ...options, federalElection: "itemized-income-tax" });
    assert.equal(returnLines.medicalExemption, Math.max(0, medical - 7500));
    assert.equal(returnLines.charityDeduction, 50000);
  }
});

test("MA no-tax status, limited-income credit, EITC and child/family eligibility", () => {
  for (const [status, childAges, nts, lic] of [
    ["single", [], 8000, 14000],
    ["head-of-household", [8], 15400, 26950],
    ["married-filing-jointly", [8, 9], 18400, 32200],
  ] as const) {
    for (const income of [...adjacent(nts), nts + 5, ...adjacent(lic)]) {
      const expected = income <= lic ? Math.max(0, 2000 - Math.round(Math.max(0, income - nts) / 10)) : 0;
      assert.equal(credit("US-MA", "ma-low-income", { status, income, childAges: [...childAges] }), expected);
    }
  }
  assert.equal(credit("US-MA", "ma-low-income", { stateStatus: "married-filing-separately", income: 8000 }), undefined);
  assert.equal(credit("US-MA", "ma-earned-income", { income: 16000, federalEitc: 1001, childAges: [8] }), 400);
  for (const [age, months, expected] of [
    [0, 1, 440],
    [12, 6, 0],
    [12, 7, 440],
    [13, 12, 0],
  ]) {
    assert.equal(
      credit("US-MA", "ma-child-family", { income: 90000, childAges: [age], childMonths: [months] }),
      expected,
    );
  }
  assert.equal(credit("US-MA", "ma-child-family", { income: 90000, childAges: [1, 2, 3] }), 1320);
});

// The following calculation checks collected Schedule CB coordinates. The working-adult engine skips this program.
function maCircuitBreaker(
  age: number,
  income: number,
  statusIndex: number,
  homeValue: number,
  taxes: number,
  water: number,
  rent: number,
  data = year,
) {
  const p = housingParams("US-MA", "ma-senior-circuit-breaker", data);
  const limit = ["income-single", "income-head", "income-joint"][statusIndex];
  if (age < amount(p["minimum-age"]) || income > amount(p[limit]) || homeValue > amount(p["home-value-cap"])) return 0;
  const paid = rent
    ? (rent * amount(p["rent-tax-equivalent"])) / 100
    : taxes + (water * amount(p["water-sewer-included-percent"])) / 100;
  return Math.min(amount(p["credit-cap"]), Math.max(0, paid - (income * amount(p["income-share"])) / 100));
}

test("MA senior circuit breaker age, income, assessment, tax share and cap match the published schedule", () => {
  checkSources(ma.circuitBreaker.source);
  for (const [statusIndex, limit] of ma.circuitBreaker.incomeLimits.entries()) {
    for (const income of adjacent(limit)) {
      assert.equal(maCircuitBreaker(65, income, statusIndex, 400000, 15000, 0, 0), income > limit ? 0 : 2890);
    }
  }
  for (const age of [64, 65, 66]) {
    assert.equal(maCircuitBreaker(age, 40000, 0, 400000, 4500, 1000, 0), age < 65 ? 0 : 1000);
  }
  for (const assessment of adjacent(ma.circuitBreaker.assessmentLimit)) {
    assert.equal(
      maCircuitBreaker(65, 40000, 0, assessment, 6890, 0, 0),
      assessment > 1371000 ? 0 : ma.circuitBreaker.maximum,
    );
  }
  for (const [rent, award] of [
    [15996, 0],
    [16000, 0],
    [16004, 1],
    [20000, 1000],
  ]) {
    assert.equal(maCircuitBreaker(65, 40000, 0, 0, 0, 0, rent), award);
  }
  assert.equal(credit("US-MA", "ma-senior-circuit-breaker", { income: 40000, adultAge: 64, ownerTax: 4500 }), 0);
});

test("NJ resident midpoint tax matches both published columns in every row", () => {
  const source = readFileSync(new URL("docs/verification/2026/sources/p601-nj-tax-table.txt", root), "utf8");
  const floors = new Set<number>();
  for (const line of source.split("\n")) {
    // Each printed line contains four groups of (at least, less than, single/separate tax, joint/head tax).
    if (!/^[\d,]+(?: [\d,]+){15}$/.test(line)) continue;
    const cells = line.replaceAll(",", "").split(" ").map(Number);
    for (let i = 0; i < cells.length; i += 4) {
      const [from, below, single, joint] = cells.slice(i, i + 4);
      assert.equal(below, from + 50);
      assert.equal(schedule("US-NJ", "single", from).scheduleTax, single, `single at ${from}`);
      assert.equal(schedule("US-NJ", "married-filing-jointly", from).scheduleTax, joint, `joint at ${from}`);
      floors.add(from);
    }
  }
  assert.equal(floors.size, 2000);
});

for (const status of statuses) {
  test(`NJ resident table row edges and rate-schedule handoff, ${status}`, () => {
    const useA = status === "single" || status === "married-filing-separately";
    for (const { taxable, singleSeparate, jointHead } of njResidentTable) {
      near(schedule("US-NJ", status, taxable).scheduleTax, useA ? singleSeparate : jointHead, `NJ ${taxable}`);
    }
  });

  test(`NJ 1040-ES and RI published brackets, ${status}`, () => {
    const useA = status === "single" || status === "married-filing-separately";
    const njProgram = useA ? "nj-schedule-a" : "nj-schedule-b";
    const njRows = useA ? nj.scheduleA : nj.scheduleB;
    const njParams = scheduleParams("US-NJ", njProgram);
    // The collector examples exercise the estimated-payment rate schedules even below the resident-table cutoff.
    const rateSchedules = structuredClone(forState("US-NJ"));
    setAmount(scheduleParams("US-NJ", njProgram, rateSchedules)["table-below"], 0);
    const riParams = scheduleParams("US-RI", "ri-uniform-schedule");
    checkSources(nj.scheduleSource, ri.scheduleSource, ...nj.topWageRate.sources, ...ri.topWageRate.sources);
    assert.equal(amount(njParams["top-wage-rate"]), nj.topWageRate.ratePercent);
    assert.equal(amount(riParams["top-wage-rate"]), ri.topWageRate.ratePercent);
    assert.deepEqual(
      rows(njParams.brackets).map(row => [amount(row.from), amount(row.rate)]),
      njRows.map(row => row.slice(0, 2)),
    );
    assert.deepEqual(
      rows(riParams.brackets).map(row => [amount(row.from), amount(row.rate)]),
      ri.brackets.map(row => row.slice(0, 2)),
    );
    for (const [floor] of njRows) {
      for (const taxable of adjacent(floor)) {
        const [, rate, subtraction] = njRows.findLast(([from]) => taxable > from) ?? njRows[0];
        near(
          schedule("US-NJ", status, taxable, taxable, rateSchedules).scheduleTax,
          (taxable * rate) / 100 - subtraction,
          `NJ ${taxable}`,
        );
      }
    }
    for (const [floor] of ri.brackets) {
      for (const taxable of adjacent(floor)) {
        const [from, rate, opening] = ri.brackets.findLast(([from]) => taxable > from) ?? ri.brackets[0];
        near(
          schedule("US-RI", status, taxable).scheduleTax,
          opening + ((taxable - from) * rate) / 100,
          `RI ${taxable}`,
        );
      }
    }
    for (const example of [
      ...nj.operativeCases.filter(example => example.program === njProgram),
      ...ri.operativeCases,
    ]) {
      checkSources(example.source);
      const actual = schedule(
        example.jurisdiction === "US-NJ" ? "US-NJ" : "US-RI",
        status,
        example.taxableIncome,
        example.taxableIncome,
        example.jurisdiction === "US-NJ" ? rateSchedules : year,
      ).scheduleTax;
      assert.equal(Math.round((actual + 1e-9) * 100), example.initialTaxCents, example.program);
    }
  });
}

function njCandidates(options: BaseOptions, data = year) {
  const input = baseInput({ ...options, jurisdiction: "US-NJ" });
  return [...covered(stateBaseCandidates({ ...input, data: column("US-NJ", data) }))].map(
    candidate => candidate.bases[0],
  );
}

test("NJ gross-income gates, Section 125 inclusion, traditional deferral and medical deduction", () => {
  for (const [status, threshold] of [
    ["single", 10000],
    ["head-of-household", 20000],
    ["married-filing-jointly", 20000],
  ] as const) {
    for (const agi of adjacent(threshold)) {
      const wages = status === "married-filing-jointly" ? [agi, 0] : [agi];
      const options = { status, wages, dependents: status === "head-of-household" ? 1 : 0, ownerTax: 10000 };
      assert.equal(base("US-NJ", options).returnLines.belowFilingThreshold, agi <= threshold ? 1 : 0);
      assert.equal(njCandidates(options).length, agi <= threshold ? 1 : 2);
    }
  }
  for (const medical of adjacent(1000)) {
    const state = base("US-NJ", {
      wages: [55000],
      traditional: [5000],
      premiums: [500],
      medical: medical - 500,
      dependents: 1,
    });
    assert.equal(state.adjustedGrossIncome, 50000);
    assert.equal(state.exemptions, 2500);
    assert.equal(state.returnLines.medicalDeduction, Math.max(0, medical - 1000));
  }
});

test("NJ Worksheet H keeps the $15,000 cap, 18% of rent and refundable $50 on distinct candidates", () => {
  for (const ownerTax of adjacent(15000)) {
    const [deduction, creditCandidate] = njCandidates({ wages: [120000], ownerTax });
    assert.equal(deduction.returnLines.propertyTaxDeduction, Math.min(ownerTax, 15000));
    assert.equal(deduction.returnLines.propertyTaxCreditElected, 0);
    assert.equal(creditCandidate.returnLines.propertyTaxCreditElected, 1);
    assert.equal(creditCandidate.taxableIncome, 119000);
    assert.notEqual(deduction.unitId, creditCandidate.unitId);
  }
  for (const [rent, equivalent] of [
    [2, 0],
    [3, 1],
    [4024, 724],
    [4025, 725],
    [4026, 725],
    [83335, 15000],
  ]) {
    const [deduction, creditCandidate] = njCandidates({ wages: [30000], tenure: "renter", rent });
    assert.equal(deduction.returnLines.propertyTaxDeduction, equivalent);
    assert.equal(creditCandidate.returnLines.propertyTaxCreditElected, 1);
  }
  assert.equal(njCandidates({ wages: [30000], ownerTax: 0 }).length, 1);
  const owner = household("US-NJ", {
    wages: [204500],
    tenure: "owner",
    overrides: { annualPropertyBill: 10000, njEmbeddedRelief: 0 },
  });
  const renter = household("US-NJ", {
    wages: [16000],
    entries: { monthlyQualifyingRent: 250, qualifyingRentMonths: 12 },
  });
  assert.equal(stateResult(owner).line("credit:nj-property-tax-election:applied"), 0);
  assert.equal(stateResult(renter).line("credit:nj-property-tax-election:applied"), 50);
  assert.equal(
    credit("US-NJ", "nj-property-tax-election", { income: 10001, ownerTax: 1000, propertyElection: 1, tax: 0 }),
    50,
  );
  const p = housingParams("US-NJ", "nj-property-tax-election");
  assert.deepEqual([amount(p["same-home-separate-deduction-cap"]), amount(p["same-home-separate-credit"])], [7500, 25]);
});

test("NJ Child Tax Credit uses each enacted taxable-income band and the age-five limit", () => {
  for (const example of nj.publishedCases) {
    checkSources(...example.sources);
    assert.equal(
      credit("US-NJ", "nj-child-credit", { income: 90000, taxableIncome: example.taxableIncome, childAges: [5] }),
      example.creditPerChild,
    );
  }
  for (const [index, [ceiling, award]] of nj.childCreditBands.entries()) {
    for (const taxableIncome of adjacent(ceiling)) {
      const expected = taxableIncome <= ceiling ? award : (nj.childCreditBands[index + 1]?.[1] ?? 0);
      assert.equal(
        credit("US-NJ", "nj-child-credit", { income: 90000, taxableIncome, childAges: [4, 5, 6] }),
        2 * expected,
      );
    }
  }
});

test("NJ's lawful property deduction beats the Worksheet H credit when it crosses a child-credit band", () => {
  checkSources("p4-ne-nj-resident-2025");
  assert.equal(amount(scheduleParams("US-NJ", "nj-schedule-b")["table-below"]), 100000);
  const parent = household("US-NJ", {
    wages: [33000],
    status: "head-of-household",
    dependents: [child(0)],
    entries: { monthlyQualifyingRent: 2780, qualifyingRentMonths: 1 },
  });
  const result = stateResult(parent);
  assert.equal(result.income.stateReturn.bases[0].taxableIncome, 30000);
  assert.equal(result.credit("nj-child-credit"), 1250);
  assert.equal(result.credit("nj-property-tax-election"), 0);
  // The resident table gives $464 on $30,500 and $455 on $30,000. The pre-credit worksheet points to the credit.
  const worksheetNet = 464 - 50 - 1000;
  const currentNet = result.line("nj-schedule-b") - result.credit("nj-child-credit");
  assert.equal(464 - 455, 9);
  assert.equal(worksheetNet, -586);
  assert.equal(currentNet, -795);
  assert.equal(currentNet - worksheetNet, -209);
});

test("NJ EITC verifies 40% of federal EITC and the age-only childless exception", () => {
  assert.equal(credit("US-NJ", "nj-earned-income", { income: 16000, federalEitc: 1001, childAges: [8] }), 400);
  for (const [adultAge, expected] of [
    [17, 0],
    [18, 266],
    [19, 266],
    [24, 266],
    [25, 0],
  ]) {
    assert.equal(credit("US-NJ", "nj-earned-income", { income: 1000, adultAge }), expected);
  }
  for (const income of adjacent(19540)) {
    assert.equal(credit("US-NJ", "nj-earned-income", { income, adultAge: 18 }), income < 19540 ? 266 : 0);
  }
});

function anchor(income: number, options: Partial<CreditFixture>, data = year) {
  return credit(
    "US-NJ",
    "nj-anchor-prior-year-proxy",
    { income, ownerTax: 3000, propertyElection: 0, reliefIncluded: false, ...options },
    data,
  );
}

function stayNjCap(income: number, data = year) {
  const p = housingParams("US-NJ", "nj-senior-property-programs", data);
  const band = rows(p["staynj-2027-payment-bands"]).find(row => income <= amount(row["income-through"]));
  return band ? amount(band.cap) : 0;
}

test("NJ ANCHOR proxy cutoffs, payments and Stay NJ payment-year boundaries", () => {
  checkSources("p4-ne-fix-nj-anchor", nj.stayNj.source);
  for (const income of [...adjacent(150000), ...adjacent(250000)]) {
    assert.equal(anchor(income, {}), income <= 150000 ? 1500 : income <= 250000 ? 1000 : 0);
    assert.equal(anchor(income, { tenure: "renter", annualRent: 12000 }), income <= 150000 ? 450 : 0);
  }
  for (const bill of [0, ...adjacent(1500)]) assert.equal(anchor(150000, { ownerTax: bill }), Math.min(1500, bill));
  assert.equal(anchor(150000, { reliefIncluded: true }), 0);
  assert.equal(anchor(150000, { tenure: "renter", annualRent: 0 }), 0);
  assert.equal(anchor(150000, { tenure: "renter", annualRent: 12000, subsidy: "subsidized" }), 450);
  const p = housingParams("US-NJ", "nj-senior-property-programs");
  assert.equal(amount(p["anchor-age65-supplement"]), 250);
  assert.equal(amount(p["anchor-age65-tenant"]), 700);
  assert.equal(amount(p["staynj-age-minimum"]), 65);
  assert.equal(amount(p["staynj-2025-owner-occupancy-months"]), 12);
  assert.equal(amount(p["staynj-2025-application-income-cap"]), 500000);
  assert.equal(amount(p["staynj-2027-payment-income-cap"]), 200000);
  assert.equal(amount(p["staynj-original-property-share"]), 50);
  assert.equal((amount(p["staynj-original-cap"]) * amount(p["staynj-2026-payment-fraction"])) / 100, 4875);
  for (const [index, [ceiling, award]] of nj.stayNj.payment2027.entries()) {
    for (const income of adjacent(ceiling)) {
      assert.equal(stayNjCap(income), income <= ceiling ? award : (nj.stayNj.payment2027[index + 1]?.[1] ?? 0));
    }
  }
  assert.equal(
    credit("US-NJ", "nj-senior-property-programs", {
      income: 100000,
      adultAge: 64,
      ownerTax: 15000,
      propertyElection: 0,
    }),
    0, // The active program now proves no payment for this younger worker.
  );
});

test("RI standard deduction and personal/dependent exemptions step down together", () => {
  for (const [status, deduction, exemptions, dependents] of [
    ["single", 11200, 5250, 0],
    ["head-of-household", 16800, 10500, 1],
    ["married-filing-jointly", 22400, 15750, 1],
  ] as const) {
    const boundaries = [261000, 268450, 275900, 283350, 290800];
    for (const [step, boundary] of boundaries.entries()) {
      for (const agi of adjacent(boundary)) {
        const fifths = 5 - step - Number(agi > boundary);
        const result = base("US-RI", {
          status,
          wages: status === "married-filing-jointly" ? [agi, 0] : [agi],
          dependents,
        });
        assert.equal(result.deduction, (deduction * fifths) / 5, `${status} ${agi}`);
        assert.equal(result.exemptions, (exemptions * fifths) / 5, `${status} ${agi}`);
        assert.equal(result.taxableIncome, agi - ((deduction + exemptions) * fifths) / 5);
      }
    }
  }
});

test("RI draft table comparisons retain the continuous schedule approximation", () => {
  checkSources(ri.tableSource);
  assert.equal(year.sources[ri.tableSource].publicationStatus, "draft");
  assert.equal(amount(scheduleParams("US-RI", "ri-uniform-schedule")["table-below"]), 100000);
  for (const [taxable, published, current] of ri.draftTableCases) {
    const result = schedule("US-RI", "single", taxable);
    near(result.scheduleTax, current, `RI schedule at ${taxable}`);
    assert.ok(Math.abs(result.scheduleTax - published) < 2, `RI draft return at ${taxable}`);
  }
  for (const taxable of adjacent(1000000)) assert.equal(schedule("US-RI", "single", taxable).surcharges, 0);
  assert.equal(credit("US-RI", "ri-earned-income", { income: 16000, federalEitc: 1001, childAges: [8] }), 160.16);
});

function riPropertyShare(income: number, householdSize: number, data = year) {
  const p = housingParams("US-RI", "ri-elderly-disabled-property", data);
  if (income > amount(p["income-limit"])) return 0;
  const band = rows(p["income-share-through"]).find(row => income <= amount(row["income-through"]));
  assert.ok(band, `RI housing income ${income}`);
  return amount(band[householdSize === 1 ? "one-person" : "two-plus-persons"]);
}

function riPropertyCredit(
  age: number,
  disabled: boolean,
  income: number,
  householdSize: number,
  tax: number,
  rent: number,
  data = year,
) {
  const p = housingParams("US-RI", "ri-elderly-disabled-property", data);
  if (
    (age < amount(p["minimum-age"]) && !(disabled && p["disability-alternative"])) ||
    income > amount(p["income-limit"])
  )
    return 0;
  const paid = tax || (rent * amount(p["rent-tax-equivalent"])) / 100;
  return Math.min(
    amount(p["credit-cap"]),
    Math.max(0, paid - (income * riPropertyShare(income, householdSize, data)) / 100),
  );
}

test("RI-1040H draft property relief retains both household columns, age/disability, cap and rent share", () => {
  checkSources(ri.property.source);
  assert.equal(year.sources[ri.property.source].publicationStatus, "draft");
  for (const [index, [ceiling, one, multiple]] of ri.property.incomeShares.entries()) {
    for (const income of adjacent(ceiling)) {
      assert.equal(
        riPropertyShare(income, 1),
        income <= ceiling ? one : (ri.property.incomeShares[index + 1]?.[1] ?? 0),
      );
      assert.equal(
        riPropertyShare(income, 2),
        income <= ceiling ? multiple : (ri.property.incomeShares[index + 1]?.[2] ?? 0),
      );
    }
  }
  for (const [age, disabled, award] of [
    [64, false, 0],
    [65, false, 600],
    [66, false, 600],
    [64, true, 600],
  ] as const) {
    assert.equal(riPropertyCredit(age, disabled, 10000, 1, 1000, 0), award);
  }
  for (const bill of [...adjacent(400), ...adjacent(1115)]) {
    assert.equal(riPropertyCredit(65, false, 10000, 1, bill, 0), Math.min(715, Math.max(0, bill - 400)));
  }
  assert.equal(riPropertyCredit(65, false, 10000, 1, 0, 6000), 715);
  assert.equal(
    credit("US-RI", "ri-elderly-disabled-property", { income: 10000, adultAge: 64, ownerTax: 1000 }),
    undefined,
  );
});

test("MA, NJ and RI employee premiums use each program's whole-dollar wage cap and wage treatment", () => {
  for (const wages of adjacent(184500)) {
    const result = stateResult(household("US-MA", { wages: [wages], traditional401k: 1000 }));
    near(result.tax("ma-pfml-family"), Math.min(wages, 184500) * 0.0018, "MA PFML family");
    near(result.tax("ma-pfml-medical"), Math.min(wages, 184500) * 0.0028, "MA PFML medical");
  }
  for (const wages of [...adjacent(44800), ...adjacent(171100)]) {
    const scenario = household("US-NJ", { wages: [wages], traditional401k: 1000 });
    scenario.filingUnit.njTaxableRental = true;
    const result = stateResult(scenario);
    near(result.tax("nj-temporary-disability"), Math.min(wages, 171100) * 0.0019, "NJ TDI");
    near(result.tax("nj-family-leave"), Math.min(wages, 171100) * 0.0023, "NJ FLI");
    near(result.tax("nj-unemployment"), Math.min(wages, 44800) * 0.003825, "NJ UI");
    near(result.tax("nj-workforce"), Math.min(wages, 44800) * 0.000425, "NJ workforce");
  }
  for (const wages of adjacent(100000)) {
    const result = stateResult(household("US-RI", { wages: [wages + 1000], traditional401k: 1000 }));
    near(result.tax("ri-tdi-tci"), Math.min(wages, 100000) * 0.011, "RI TDI/TCI");
    assert.equal(result.tax("ri-ui-worker-zero"), 0);
  }
});

function setAmount(parameter: Parameter | undefined, value: number) {
  assert.ok(parameter && typeof parameter === "object" && "status" in parameter && parameter.status === "available");
  parameter.value = value;
}

function mutation(
  home: Home,
  label: string,
  expected: number,
  read: (data: typeof year) => number | undefined,
  change: (data: typeof year) => void,
) {
  test(`${home} isolated mutation changes ${label}`, () => {
    const data = structuredClone(forState(home));
    const check = () => near(read(data), expected, label);
    check();
    change(data);
    assert.throws(check, { name: "AssertionError", message: new RegExp(`^${label}:`) });
  });
}

mutation(
  "US-MA",
  "flat rate",
  2500,
  data => schedule("US-MA", "single", 50000, 50000, data).scheduleTax,
  data => setAmount(scheduleParams("US-MA", "ma-wage-schedule", data)["wage-rate"], 4),
);
mutation(
  "US-MA",
  "millionaire surtax",
  1,
  data => schedule("US-MA", "single", 1107763, 1107763, data).surcharges,
  data => setAmount(scheduleParams("US-MA", "ma-wage-schedule", data)["surtax-over-taxable"], 1107763),
);
mutation(
  "US-MA",
  "rent limit",
  4000,
  data => base("US-MA", { wages: [50000], tenure: "renter", rent: 9000 }, data).returnLines.rentDeduction,
  data => setAmount(params(column("US-MA", data).incomeTax.base, "ma-wage-base")["rent-deduction-cap"], 3000),
);
mutation(
  "US-MA",
  "dependent exemption",
  5400,
  data => base("US-MA", { wages: [50000], dependents: 1 }, data).exemptions,
  data => setAmount(params(column("US-MA", data).incomeTax.base, "ma-wage-base")["dependent-exemption"], 900),
);
mutation(
  "US-MA",
  "limited income ceiling",
  1400,
  data => credit("US-MA", "ma-low-income", { income: 14000 }, data),
  data => setAmount(params(column("US-MA", data).incomeTax.credits, "ma-low-income")["lic-single"], 13999),
);
mutation(
  "US-MA",
  "child residence",
  440,
  data => credit("US-MA", "ma-child-family", { income: 90000, childAges: [12], childMonths: [7] }, data),
  data =>
    setAmount(params(column("US-MA", data).incomeTax.credits, "ma-child-family")["child-residence-minimum-months"], 8),
);
mutation(
  "US-MA",
  "circuit breaker cap",
  2890,
  data => maCircuitBreaker(65, 40000, 0, 400000, 7000, 0, 0, data),
  data => setAmount(housingParams("US-MA", "ma-senior-circuit-breaker", data)["credit-cap"], 2889),
);

mutation(
  "US-NJ",
  "resident table band width",
  2682,
  data => schedule("US-NJ", "single", 75450, 75450, data).scheduleTax,
  data => setAmount(scheduleParams("US-NJ", "nj-schedule-a", data)["table-band-width"], 100),
);
mutation(
  "US-NJ",
  "resident table cutoff",
  2749,
  data => schedule("US-NJ", "head-of-household", 99999, 99999, data).scheduleTax,
  data => setAmount(scheduleParams("US-NJ", "nj-schedule-b", data)["table-below"], 99999),
);
mutation(
  "US-NJ",
  "schedule A middle rate",
  578,
  data => schedule("US-NJ", "single", 36000, 36000, data).scheduleTax,
  data => setAmount(rows(scheduleParams("US-NJ", "nj-schedule-a", data).brackets)[2].rate, 3),
);
mutation(
  "US-NJ",
  "schedule B middle rate",
  1051,
  data => schedule("US-NJ", "married-filing-jointly", 60000, 60000, data).scheduleTax,
  data => setAmount(rows(scheduleParams("US-NJ", "nj-schedule-b", data).brackets)[2].rate, 2),
);
mutation(
  "US-NJ",
  "owner deduction cap",
  15000,
  data => njCandidates({ wages: [120000], ownerTax: 16000 }, data)[0].returnLines.propertyTaxDeduction,
  data => setAmount(housingParams("US-NJ", "nj-property-tax-election", data)["deduction-cap"], 14000),
);
mutation(
  "US-NJ",
  "property credit gate",
  50,
  data => credit("US-NJ", "nj-property-tax-election", { income: 10001, ownerTax: 1000, propertyElection: 1 }, data),
  data =>
    setAmount(housingParams("US-NJ", "nj-property-tax-election", data)["filing-threshold-single-separate"], 10001),
);
mutation(
  "US-NJ",
  "ANCHOR owner band",
  1000,
  data => anchor(150001, {}, data),
  data => setAmount(housingParams("US-NJ", "nj-anchor-prior-year-proxy", data)["owner-full-income-through"], 150001),
);
mutation(
  "US-NJ",
  "Stay NJ payment band",
  5000,
  data => stayNjCap(100001, data),
  data =>
    setAmount(
      rows(housingParams("US-NJ", "nj-senior-property-programs", data)["staynj-2027-payment-bands"])[0][
        "income-through"
      ],
      100001,
    ),
);
mutation(
  "US-NJ",
  "child credit first step",
  1000,
  data => credit("US-NJ", "nj-child-credit", { income: 50000, taxableIncome: 30001, childAges: [5] }, data),
  data =>
    setAmount(
      rows(params(column("US-NJ", data).incomeTax.credits, "nj-child-credit")["credit-bands-through"])[0].through,
      30001,
    ),
);
mutation(
  "US-NJ",
  "EITC share",
  400,
  data => credit("US-NJ", "nj-earned-income", { income: 16000, federalEitc: 1000, childAges: [8] }, data),
  data => setAmount(params(column("US-NJ", data).incomeTax.credits, "nj-earned-income")["federal-credit-percent"], 35),
);

mutation(
  "US-RI",
  "upper bracket",
  8248.525,
  data => schedule("US-RI", "single", 190000, 190000, data).scheduleTax,
  data => setAmount(rows(scheduleParams("US-RI", "ri-uniform-schedule", data).brackets)[2].rate, 5),
);
mutation(
  "US-RI",
  "deduction phaseout start",
  8960,
  data => base("US-RI", { wages: [261001] }, data).deduction,
  data => setAmount(params(column("US-RI", data).incomeTax.base, "ri-federal-agi-base")["phaseout-agi-start"], 261001),
);
mutation(
  "US-RI",
  "exemption phaseout step",
  4200,
  data => base("US-RI", { wages: [268450] }, data).exemptions,
  data => setAmount(params(column("US-RI", data).incomeTax.base, "ri-federal-agi-base")["phaseout-step"], 7449),
);
mutation(
  "US-RI",
  "1040H income ceiling",
  514.5,
  data => riPropertyCredit(65, false, 41425, 1, 3000, 0, data),
  data => setAmount(housingParams("US-RI", "ri-elderly-disabled-property", data)["income-limit"], 41424),
);
mutation(
  "US-RI",
  "1040H household column",
  5,
  data => riPropertyShare(14206, 2, data),
  data =>
    setAmount(
      rows(housingParams("US-RI", "ri-elderly-disabled-property", data)["income-share-through"])[3]["two-plus-persons"],
      6,
    ),
);
mutation(
  "US-RI",
  "TDI wage cap",
  1100,
  data => stateResult(household("US-RI", { wages: [120000] }), data).tax("ri-tdi-tci"),
  data => setAmount(params(column("US-RI", data).employeePayroll, "ri-tdi-tci")["annual-wage-cap"], 99000),
);
