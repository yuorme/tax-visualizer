import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { parse } from "yaml";
import { parseScenario } from "../../../src/us/contracts/household.ts";
import { jurisdictionSchema } from "../../../src/us/contracts/values.ts";
import { validateYear } from "../../../src/us/data/load.ts";
import { type JurisdictionData, jurisdictionDataSchema, type UsYearData } from "../../../src/us/data/schema.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { complete, data as federal, scenario } from "../p5/helpers.ts";
import cases from "./core-elections.json" with { type: "json" };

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
function joined(code: string, region: string, suffix: string): JurisdictionData {
  const base = column(`p6a${suffix}`, region, code);
  const schedule = column("p6b", region, code);
  const credits = column(`p6c${suffix}`, region, code);
  const payroll = column("p7", region, code);
  const defaults = code === "NY" ? column("p8a", region, code) : base;
  // Regional base/credit projections intentionally omit unrelated stages. These states except AL
  // have no federal-tax subtraction. The core fixture states that fact explicitly.
  assert.equal(base.incomeTax.base.status, "available");
  const federalSubtraction =
    code === "AL"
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
  joined("IA", "midwest", "-mw"),
  joined("MS", "south-central", "-sc"),
  joined("NE", "midwest", "-mw"),
  joined("OK", "south-central", "-sc"),
  joined("AL", "south-central", "-sc"),
];

Object.assign(sources, read("p5", "sources"));
const fixture = validateYear({ year: 2026, federal, sources, jurisdictions: columns });
function year(...jurisdictions: JurisdictionData[]): UsYearData {
  return { ...fixture, jurisdictions };
}
function setup(c: (typeof cases)[number]) {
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
        ...(home === "US-DC"
          ? {}
          : { countyEffectivePercentOfGross: 0, cityEffectivePercentOfGross: c.cityPercent ?? 0 }),
      },
    }),
  };
}
function near(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} differs from ${expected}`);
}
for (const c of cases)
  test(c.id, () => {
    const { data, scenario } = setup(c);
    const [result] = calculateHousehold(scenario, data).results;
    const election = complete(result.incomeTax);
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
    near(election.score, c.score);
    assert.equal(election.stateReturn.bases[0].returnLines.propertyTaxCreditElected, c.propertyCreditElected);
    assert.equal(complete(result.healthCost).annualEmployeePremium, c.premium ?? 0);
    if (c.home === "US-AL") assert.equal(election.stateReturn.bases[0].federalTaxSubtraction, 22404);
    if (c.home === "US-OK") assert.equal(election.stateReturn.bases[0].returnLines.excludedIncomeOrSalesTax, 10000);
    if (c.home === "US-NE") near(election.federal.additionalLines.section68Reduction, (9400 * 2) / 37);
    if (c.stateCharity !== undefined)
      assert.equal(election.stateReturn.bases[0].returnLines.charityDeduction, c.stateCharity);
  });

test("DC and MS prune equivalent spouse allocations before pricing federal returns", () => {
  for (const home of ["US-DC", "US-MS"]) {
    const c = cases.find(c => c.home === home && c.secondWages !== undefined);
    assert.ok(c);
    const { data, scenario } = setup(c);
    const national = structuredClone(data.federal);
    assert.equal(national.incomeTax.status, "available");
    const amt = national.incomeTax.programs.find(program => program.program === "us-federal-amt-v1");
    assert.ok(amt);
    // Every P5 return reads this AMT parameter. Count work independently of host speed.
    const boundary = amt.params["upper-rate-start"];
    let calls = 0;
    Object.defineProperty(amt.params, "upper-rate-start", {
      get() {
        assert.ok(++calls < 2000, `${home} priced at least 2,000 federal returns`);
        return boundary;
      },
    });
    near(complete(calculateHousehold(scenario, { ...data, federal: national }).results[0].incomeTax).score, c.score);
    assert.ok(calls > 0);
  }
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
