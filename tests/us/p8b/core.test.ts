import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { parse } from "yaml";
import { parseScenario } from "../../../src/us/contracts/household.ts";
import { jurisdictionSchema } from "../../../src/us/contracts/values.ts";
import { validateYear } from "../../../src/us/data/load.ts";
import { type JurisdictionData, jurisdictionDataSchema, type UsYearData } from "../../../src/us/data/schema.ts";
import { type Fields, number, rows } from "../../../src/us/engine/federal/parameters.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { child, complete, data as federal, scenario } from "../p5/helpers.ts";
import cases from "./core-elections.json" with { type: "json" };
import virginiaCases from "./virginia-independent.json" with { type: "json" };

const sources: UsYearData["sources"] = {};
const stages = new Set<string>();
function read(stage: string, file: string) {
  const zipped = stage === "p8a";
  const url = new URL(`../${stage}/inputs/2026/${file}.yaml${zipped ? ".gz" : ""}`, import.meta.url);
  const bytes = readFileSync(url);
  return parse((zipped ? gunzipSync(bytes) : bytes).toString());
}
function column(stage: string, region: string, code: string) {
  if (!stages.has(stage)) {
    stages.add(stage);
    Object.assign(sources, read(stage, "sources"));
  }
  return jurisdictionDataSchema.parse(read(stage, `${region}/${code}`));
}
const texas = column("p8a", "south-central", "TX");
const oregonLocal = parse(gunzipSync(readFileSync(new URL("./core-oregon-local.yaml.gz", import.meta.url))).toString());
Object.assign(sources, oregonLocal.sources);
function joined(code: string, region: string, suffix: string): JurisdictionData {
  const base = column(`p6a${suffix}`, region, code);
  const schedule = column("p6b", region, code);
  const credits = column(`p6c${suffix}`, region, code);
  const payroll = column("p7", region, code);
  const defaults = code === "NY" ? column("p8a", region, code) : base;
  // Regional base/credit projections intentionally omit unrelated stages.
  assert.equal(base.incomeTax.base.status, "available");
  const federalSubtraction =
    code === "AL" || code === "OR"
      ? column("p6d", region, code).incomeTax.federalSubtraction
      : {
          status: "inapplicable" as const,
          reason: "No deduction for federal income tax",
          evidence: base.incomeTax.base.programs[0].evidence,
        };
  const localIncome =
    code === "DC"
      ? {
          status: "inapplicable" as const,
          reason: "The District has no county/city income levy",
          evidence: {
            sources: ["p4-sa-dc-income-law"],
            vintage: "2026",
            basis: "published" as const,
            estimated: false,
          },
        }
      : defaults.localIncome;
  return {
    ...defaults,
    localIncome,
    incomeTax: {
      base: base.incomeTax.base,
      schedule: schedule.incomeTax.schedule,
      credits: credits.incomeTax.credits,
      federalSubtraction,
    },
    housingCredits: credits.housingCredits,
    employeePayroll: payroll.employeePayroll,
  };
}
const columns = [
  texas,
  joined("NJ", "northeast", "-ne"),
  joined("MA", "northeast", "-ne"),
  joined("NY", "northeast", ""),
  joined("DC", "south-atlantic", ""),
  joined("VA", "south-atlantic", "-sa"),
  joined("IA", "midwest", "-mw"),
  joined("MS", "south-central", "-sc"),
  joined("NE", "midwest", "-mw"),
  joined("OK", "south-central", "-sc"),
  joined("AL", "south-central", "-sc"),
  { ...joined("OR", "west", "-w"), localIncome: oregonLocal.localIncome },
  joined("CO", "west", "-w"),
];

Object.assign(sources, read("p5", "sources"));
const fixture = validateYear({ year: 2026, federal, sources, jurisdictions: columns });
function year(...jurisdictions: JurisdictionData[]): UsYearData {
  return { ...fixture, jurisdictions };
}
function setup(c: Pick<(typeof cases)[number], "home" | "wages"> & Partial<(typeof cases)[number]>) {
  const home = jurisdictionSchema.parse(c.home);
  const column = columns.find(j => j.jurisdiction === home);
  assert.ok(column);
  const s = scenario(c.secondWages === undefined ? [c.wages] : [c.wages, c.secondWages]);
  s.filingUnit.adults[0].annualHealthPremium = c.premium ?? 0;
  return {
    data: year(column),
    scenario: parseScenario({
      ...s,
      home,
      household: {
        annualMortgageInterest: c.mortgage ?? 0,
        annualCharitableGifts: c.gifts ?? 0,
        annualUnreimbursedMedical: c.medical ?? 0,
        annualTaxableSpending: c.spending ?? 0,
        annualMiles: 0,
        homeValue: 500000,
      },
      homeOverrides: {
        home,
        year: s.year,
        annualPropertyBill: c.property ?? 0,
        combinedSalesPercent: c.salesPercent ?? 0,
        ...(home === "US-DC" || (home === "US-OR" && c.cityPercent === undefined)
          ? {}
          : { countyEffectivePercentOfGross: 0, cityEffectivePercentOfGross: c.cityPercent ?? 0 }),
      },
    }),
  };
}
function near(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} differs from ${expected}`);
}
for (const c of virginiaCases) {
  test(`Virginia household: ${c.id}`, () => {
    const { scenario, data } = setup({ ...c, home: "US-VA" });
    const [bar] = calculateHousehold(scenario, data).results;
    const winner = complete(bar.incomeTax);
    assert.deepEqual(winner.elections, { federal: "standard", state: "standard" });
    assert.equal(winner.stateReturn.filing, c.filing);
    assert.deepEqual(
      winner.stateTaxes.map(t => t.netIncomeTax),
      c.stateTaxes,
    );
    assert.equal(winner.estimatedStateLocalIncomeTaxPaid.value, c.payment);
    assert.equal(winner.federal.netIncomeTax, c.federalTax);
    assert.equal(winner.score, c.score);
  });
}
test("Virginia household preserves a material dependent allocation gap", () => {
  const { scenario, data } = setup({ home: "US-VA", wages: 70000, secondWages: 30000 });
  scenario.filingUnit.dependents.push(child("child"));
  const [bar] = calculateHousehold(scenario, data).results;
  assert.equal(bar.incomeTax.status, "incomplete");
  assert.ok(bar.incomeTax.gaps.some(g => g.path === "virginia.dependentAllocation"));
  assert.equal(bar.tax.eligibleForRanking, false);
});
for (const c of cases)
  test(c.id, () => {
    const { data, scenario } = setup(c);
    const [result] = calculateHousehold(scenario, data).results;
    const election = complete(result.incomeTax);
    if (c.stateDeduction !== undefined) assert.equal(election.stateReturn.bases[0].deduction, c.stateDeduction);
    if (c.stateIncomeTaxAddback !== undefined)
      assert.equal(election.stateReturn.bases[0].returnLines.stateIncomeTaxAddback, c.stateIncomeTaxAddback);
    if (c.stateTaxable !== undefined) assert.equal(election.stateReturn.bases[0].taxableIncome, c.stateTaxable);
    if (c.cityTax !== undefined)
      assert.equal(result.tax.lines.find(line => line.id === "city-income")?.amount, c.cityTax);
    assert.deepEqual(complete(result.selectedElections), { federal: c.federal, state: c.state });
    near(election.estimatedStateLocalIncomeTaxPaid.value, c.payment);
    near(election.federal.taxableIncome, c.taxable);
    near(election.federal.netIncomeTax, c.federalTax);
    near(
      election.stateTaxes.reduce((sum, tax) => sum + tax.netIncomeTax, 0),
      c.stateTax,
    );
    if (c.secondWages !== undefined) {
      assert.equal(election.stateReturn.filing, "separate-on-one-return");
      assert.equal(election.stateTaxes.length, 2);
      assert.ok(election.stateReturn.bases[0].deduction > election.stateReturn.bases[1].deduction);
    }
    if (c.deductionShares)
      assert.deepEqual(
        election.stateReturn.bases.map(base => base.deduction),
        c.deductionShares,
      );
    if (c.section68Reduction !== undefined)
      near(election.federal.additionalLines.section68Reduction, c.section68Reduction);
    near(election.score, c.score);
    assert.equal(election.stateReturn.bases[0].returnLines.propertyTaxCreditElected, c.propertyCreditElected);
    assert.equal(complete(result.healthCost).annualEmployeePremium, c.premium ?? 0);
    if (c.home === "US-AL") assert.equal(election.stateReturn.bases[0].federalTaxSubtraction, 22404);
    if (c.home === "US-OK") assert.equal(election.stateReturn.bases[0].returnLines.excludedIncomeOrSalesTax, 10000);
    if (c.home === "US-NE") near(election.federal.additionalLines.section68Reduction, (9400 * 2) / 37);
    if (c.stateCharity !== undefined)
      assert.equal(election.stateReturn.bases[0].returnLines.charityDeduction, c.stateCharity);
  });

test("OR-A rounds the sum of county and city payments once, including fractional cents", () => {
  const homeowner = cases.find(c => c.home === "US-OR" && c.cityPercent === 0.071);
  assert.ok(homeowner);
  const { data, scenario } = setup(homeowner);
  assert.ok(scenario.homeOverrides);
  scenario.homeOverrides.countyEffectivePercentOfGross = 0.035501;
  for (const [cityPercent, cityTax, deduction] of [
    [0.035498, 53.247, 20106],
    [0.035499, 53.2485, 20107],
  ]) {
    scenario.homeOverrides.cityEffectivePercentOfGross = cityPercent;
    const [result] = calculateHousehold(scenario, data).results;
    assert.equal(result.tax.lines.find(line => line.id === "county-income")?.amount, 53.2515);
    assert.equal(result.tax.lines.find(line => line.id === "city-income")?.amount, cityTax);
    assert.equal(complete(result.incomeTax).stateReturn.bases[0].deduction, deduction);
  }
});

function countReads(params: Fields, key: string, budget: number) {
  const value = params[key];
  let calls = 0;
  Object.defineProperty(params, key, {
    get() {
      assert.ok(++calls < budget, `Read ${key} at least ${budget} times`);
      return value;
    },
  });
  return () => calls;
}

test("DC and MS prune equivalent spouse allocations before pricing federal returns", () => {
  for (const [home, wages, budget] of [
    ["US-DC", 300000, 2000],
    ["US-MS", 80000, 2000],
    ["US-DC", 120000, 50],
    ["US-DC", 60000, 100],
  ] as const) {
    const c = cases.find(c => c.home === home && c.wages === wages && c.secondWages !== undefined);
    assert.ok(c);
    const { data, scenario } = setup(c);
    const national = structuredClone(data.federal);
    assert.equal(national.incomeTax.status, "available");
    const amt = national.incomeTax.programs.find(program => program.program === "us-federal-amt-v1");
    assert.ok(amt);
    // Every P5 return reads this AMT parameter. Count work independently of host speed.
    const calls = countReads(amt.params, "upper-rate-start", budget);
    near(complete(calculateHousehold(scenario, { ...data, federal: national }).results[0].incomeTax).score, c.score);
    assert.ok(calls() > 0);
  }
});

test("DC reuses a spouse's schedule while the taxable dollars stay in one published row", () => {
  const c = cases.find(c => c.home === "US-DC" && c.wages === 60000 && c.mortgage === 25000);
  assert.ok(c);
  const { data, scenario } = setup(c);
  const dc = structuredClone(data.jurisdictions[0]);
  const schedule = dc.incomeTax.schedule;
  assert.equal(schedule.status, "available");
  const calls = countReads(schedule.programs[0].params, "tax-table-rows", 5000);
  near(complete(calculateHousehold(scenario, year(dc)).results[0].incomeTax).score, c.score);
  assert.ok(calls() > 0);
});

test("DC keeps a coverage gap inside a spouse's D-40 table row", () => {
  const c = cases.find(c => c.home === "US-DC" && c.wages === 60000);
  assert.ok(c);
  const { data, scenario } = setup(c);
  const dc = structuredClone(data.jurisdictions[0]);
  const schedule = dc.incomeTax.schedule;
  assert.equal(schedule.status, "available");
  const table = schedule.programs[0].params["tax-table-rows"];
  // The first spouse passes through $59,999 down to $59,950. Remove just the last dollar visited.
  const row = rows(table, "tax-table-rows").find(row => number(row, "from", "USD/year") === 59950);
  assert.ok(row);
  const from = row.from;
  assert.ok(typeof from === "object" && "status" in from && from.status === "available");
  row.from = { ...from, value: 59951 };
  const result = calculateHousehold(scenario, year(dc)).results[0];
  assert.equal(result.incomeTax.status, "incomplete");
  assert.ok(result.incomeTax.gaps.some(gap => gap.reason.includes("No tax-table row")));
  assert.equal(result.tax.eligibleForRanking, false);
});

test("DC split pricing preserves a gap between two covered federal payments", () => {
  const c = cases.find(c => c.home === "US-DC" && c.wages === 60000 && c.mortgage === 25000);
  assert.ok(c);
  const { data, scenario } = setup(c);
  const federal = structuredClone(data.federal);
  assert.equal(federal.incomeTax.status, "available");
  const layout = federal.incomeTax.programs.find(p => p.program === "us-federal-table-layout-v1");
  assert.ok(layout);
  const bands = rows(layout.params["regular-tax-table-bands"], "regular-tax-table-bands");
  const last = bands.pop();
  assert.ok(last);
  const from = last["income-from"];
  const end = last["income-through-exclusive"];
  assert.ok(typeof from === "object" && "status" in from && from.status === "available");
  assert.ok(typeof end === "object" && "status" in end && end.status === "available");
  // The $100/$24,900 spouse split gives $61,300 federally taxable. Omit its $50 row.
  layout.params["regular-tax-table-bands"] = [
    ...bands.map(fields => ({ fields })),
    { fields: { ...last, "income-through-exclusive": { ...end, value: 61300 } } },
    { fields: { ...last, "income-from": { ...from, value: 61350 } } },
  ];
  const result = calculateHousehold(scenario, { ...data, federal }).results[0];
  assert.equal(result.incomeTax.status, "incomplete");
  assert.ok(result.incomeTax.gaps.some(gap => gap.path === "regular-tax-table-bands"));
  assert.equal(result.tax.eligibleForRanking, false);
});

test("DC keeps a missing upper endpoint as a spouse's taxable income rises to $5,999", () => {
  const c = cases.find(c => c.home === "US-DC" && c.wages === 60000 && !c.mortgage);
  assert.ok(c);
  const { data, scenario } = setup(c);
  const dc = structuredClone(data.jurisdictions[0]);
  const schedule = dc.incomeTax.schedule;
  assert.equal(schedule.status, "available");
  const table = rows(schedule.programs[0].params["tax-table-rows"], "tax-table-rows");
  const row = table.find(row => number(row, "through", "USD/year") === 5999);
  assert.ok(row);
  const through = row.through;
  assert.ok(typeof through === "object" && "status" in through && through.status === "available");
  row.through = { ...through, value: 5998 };
  const [bar] = calculateHousehold(scenario, year(dc)).results;
  assert.equal(bar.incomeTax.status, "incomplete");
  assert.ok(bar.incomeTax.gaps.some(gap => gap.reason.includes("No tax-table row")));
  assert.equal(bar.tax.eligibleForRanking, false);
});

test("DC's largest income-tax payment requires Social Security coverage for the six-child ACTC", () => {
  const dc = cases.find(c => c.home === "US-DC" && c.wages === 130000);
  assert.ok(dc);
  const { data, scenario } = setup(dc);
  scenario.filingUnit.adults[0].grossAnnualWages = 70400;
  scenario.filingUnit.adults[1].grossAnnualWages = 99;
  scenario.household.annualMortgageInterest = 39659;
  scenario.filingUnit.dependents = Array.from({ length: 6 }, (_, i) =>
    child(`child-${i}`, { eitcQualifyingChild: false }),
  );
  const payroll = { status: "missing" as const, reason: "Federal payroll coverage unavailable" };
  const [bar] = calculateHousehold(scenario, { ...data, federal: { ...data.federal, payroll } }).results;
  assert.equal(bar.incomeTax.status, "incomplete");
  assert.ok(bar.incomeTax.gaps.some(gap => gap.path === "federal-social-security"));
  assert.equal(bar.selectedElections.status, "incomplete");
  assert.equal(bar.tax.eligibleForRanking, false);
});

test("TX actual-expense default, explicit zero, clearing and home-only application", () => {
  const { scenario } = setup(cases[0]);
  const ny = columns.find(j => j.jurisdiction === "US-NY");
  assert.ok(ny);
  const data = year(texas, ny);
  const [tx, destination] = calculateHousehold(scenario, data).results;
  const deduction = tx.inputs.eligibleGeneralSalesTax;
  assert.ok(deduction.status === "available" && deduction.origin === "Default");
  assert.equal(deduction.value, 4000);
  assert.equal(deduction.evidence.estimated, true);
  assert.match(deduction.evidence.derivation ?? "", /sales tax/);
  assert.match(deduction.evidence.derivation ?? "", /understate.*optional table/);
  assert.deepEqual(
    tx.tax.lines.filter(line => line.category === "income").map(line => [line.id, line.status]),
    [
      ["federal-income", "estimated"],
      ["state-income", "estimated"],
    ],
  );
  near(complete(tx.incomeTax).score, 24038);
  assert.equal(tx.tax.netYearlyTax, 39513);
  const override = { home: scenario.home, year: scenario.year, eligibleGeneralSalesTax: 0 };
  const [entered, away] = calculateHousehold(scenario, data, { salesTaxOverride: override }).results;
  assert.deepEqual(entered.inputs.eligibleGeneralSalesTax, {
    status: "available",
    value: 0,
    unit: "USD/year",
    origin: "User-entered",
    estimated: false,
  });
  assert.equal(complete(entered.selectedElections).federal, "standard");
  assert.equal(entered.tax.lines.find(l => l.category === "sales")?.amount, 4000);
  assert.deepEqual(away.inputs.eligibleGeneralSalesTax, destination.inputs.eligibleGeneralSalesTax);
  assert.deepEqual(calculateHousehold(scenario, data).results[0], tx);
});

test("a missing legal route prevents election selection and preserves known payroll", () => {
  const { scenario } = setup(cases[0]);
  delete scenario.homeOverrides?.combinedSalesPercent;
  const column = {
    ...texas,
    sales: {
      ...texas.sales,
      combinedRate: { status: "missing" as const, unit: "percent" as const, reason: "County rate pending" },
    },
  };
  const [bar] = calculateHousehold(scenario, year(column)).results;
  assert.equal(bar.inputs.eligibleGeneralSalesTax.status, "missing");
  assert.equal(bar.incomeTax.status, "incomplete");
  assert.ok(bar.incomeTax.gaps.some(g => g.path === "eligibleGeneralSalesTax"));
  assert.equal(bar.selectedElections.status, "incomplete");
  assert.equal(bar.tax.netYearlyTax, null);
  assert.equal(bar.tax.eligibleForRanking, false);
  assert.equal(bar.tax.knownTaxSubtotal, 11475);
});

test("unresolved local income prevents income election scoring", () => {
  const { scenario } = setup(cases[0]);
  delete scenario.homeOverrides?.cityEffectivePercentOfGross;
  const [bar] = calculateHousehold(
    scenario,
    year({ ...texas, localIncome: { status: "missing", reason: "Local rate unavailable" } }),
  ).results;
  assert.equal(bar.incomeTax.status, "incomplete");
  assert.ok(bar.incomeTax.gaps.some(gap => gap.path === "city-income"));
  assert.equal(bar.tax.eligibleForRanking, false);
});
