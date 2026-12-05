import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { deriveDriving } from "../../../scripts/us/derive/driving.ts";
import { deriveHousing } from "../../../scripts/us/derive/housing.ts";
import { deriveIrsSpending } from "../../../scripts/us/derive/irs-spending.ts";
import { deriveLocalIncome, localInput } from "../../../scripts/us/derive/local-income.ts";
import { readPinned } from "../../../scripts/us/derive/shared.ts";
import { parseScenario } from "../../../src/us/contracts/household.ts";
import type { JurisdictionData, Parameter, ProgramSet } from "../../../src/us/data/schema.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { pilotAmount, pilotFields, pilotPrograms } from "../p4-fed/pilot-parameters.ts";
import certified from "../p4-mw/ia-certified-rates.json" with { type: "json" };
import references from "../p4-mw/reference-values.json" with { type: "json" };
import households from "../p8b/households.json" with { type: "json" };
import golden from "./golden-batch2.json" with { type: "json" };
import imports from "./imports-batch2.json" with { type: "json" };
import { child, complete, household, moved, near, year } from "./production.ts";

const root = path.resolve(import.meta.dirname, "../../..");
const states = ["IA", "IN", "ND"] as const;
type State = (typeof states)[number];
type Home = `US-${State}`;
const filing = {
  single: "single",
  head: "head-of-household",
  joint: "married-filing-jointly",
  separate: "married-filing-separately",
} as const;

function column(home: Home, data = year) {
  const value = data.jurisdictions.find(state => state.jurisdiction === home);
  assert.ok(value, home);
  return value;
}

function program(set: ProgramSet, id: string) {
  const value = pilotPrograms(set).find(entry => entry.id === id);
  assert.ok(value, id);
  return value;
}

function bracketRows(params: Record<string, Parameter>) {
  assert.ok(Array.isArray(params.brackets));
  return params.brackets.map(pilotFields).map(row => [pilotAmount(row.from), pilotAmount(row.rate)]);
}

function amounts(parameter: Parameter) {
  assert.ok(Array.isArray(parameter));
  return parameter.map(pilotAmount);
}

function source(id: string) {
  return fs.readFileSync(path.join(root, `docs/verification/2026/sources/${id}.txt`), "utf8");
}

function packet(state: State, kind: string) {
  return readPinned(path.join(root, `tests/us/p4-mw/inputs/${state}-${kind}`));
}

function stateResult(scenario: ReturnType<typeof household>, data = year) {
  const result = complete(scenario, data);
  assert.equal(result.income.stateReturn.bases.length, 1);
  return { ...result, base: result.income.stateReturn.bases[0] };
}

test("Midwest batch 2 import hashes match the collector files", () => {
  assert.equal(imports.commit, "efff0289f6e0ef995427ae7349f2783f4ba0cbca");
  assert.deepEqual(imports.jurisdictions, states);
  assert.equal(imports.files.length, 74);
  assert.equal(new Set(imports.files.map(file => file.path)).size, imports.files.length);
  const changed: string[] = [];
  for (const file of imports.files) {
    const actual = createHash("sha256")
      .update(fs.readFileSync(path.join(root, file.path)))
      .digest("hex");
    if ("productionSha256" in file) {
      assert.ok("change" in file && file.change, file.path);
      assert.equal(actual, file.productionSha256, file.path);
    } else {
      assert.equal(actual, file.sha256, file.path);
    }
    if (actual !== file.sha256) changed.push(file.path);
  }
  assert.deepEqual(changed, []);
});

for (const state of states) {
  const home: Home = `US-${state}`;
  for (const [id, expected] of Object.entries(golden[state])) {
    test(`Midwest batch 2 ${state} production household ${id}`, () => {
      const { bar, income, base } = stateResult(moved(id, home));
      assert.deepEqual(bar.selectedElections, { status: "complete", value: expected.elections });
      near(income.estimatedStateLocalIncomeTaxPaid.value, expected.payment, "preliminary payment");
      near(income.federal.taxableIncome, expected.federalTaxable, "federal taxable income");
      assert.deepEqual([base.taxableIncome], expected.stateTaxable);
      assert.equal(base.federalTaxSubtraction, 0);
      near(income.score, expected.score, "combined income tax");
      const lines: Record<string, number> = expected.lines;
      assert.deepEqual(bar.tax.lines.map(line => line.id).sort(), Object.keys(lines).sort());
      for (const line of bar.tax.lines) near(line.amount, lines[line.id], line.id);
      near(bar.tax.netYearlyTax, expected.netYearlyTax, "yearly tax");
      near(bar.tax.knownTaxSubtotal, expected.netYearlyTax, "known subtotal");
      assert.equal(bar.healthCost.status, "complete");
      assert.equal(
        bar.healthCost.value.annualEmployeePremium,
        households.find(entry => entry.id === id)?.annualHealthPremium,
      );
    });
  }

  test(`Midwest batch 2 ${state} publisher packets reproduce production defaults`, () => {
    const data = column(home);
    const { gasoline: _gasoline, ...driving } = data.driving;
    assert.deepEqual(deriveHousing(packet(state, "housing.json")).housing, data.housing);
    assert.deepEqual(deriveDriving(packet(state, "driving.json")).driving, driving);
    assert.deepEqual(deriveIrsSpending(packet(state, "irs-spending.json")).sales.spending, data.sales.spending);
  });
}

for (const state of ["IA", "IN"] as const) {
  test(`${state} publishes one flat wage rate for all filing statuses`, () => {
    const ref = references[state];
    const entry = program(column(`US-${state}`).incomeTax.schedule, `${state.toLowerCase()}-schedule`);
    assert.ok(entry.evidence.sources.includes(ref.source));
    assert.deepEqual([...entry.filingStatuses].sort(), Object.values(filing).sort());
    assert.deepEqual(bracketRows(entry.params), ref.brackets);
    near(ref.brackets[0][1] * 100, ref.topWageRatePercent, "published rate");
    near(ref.scheduleCalculation.taxable * ref.brackets[0][1], ref.scheduleCalculation.tax, "rate illustration");
  });
}

test("IA withholding reference reproduces the publisher's $59.26 example", () => {
  const w = references.IA.withholding;
  assert.match(source(w.source), /59\.26/);
  const withholding =
    ((w.grossBiweekly - w.deductionBiweekly) * w.periods * references.IA.brackets[0][1] - w.annualAllowance) /
    w.periods;
  assert.equal(Math.round(withholding * 100) / 100, w.withheld);
});

const iaSingle = (wages: number, data = year) =>
  stateResult(household("US-IA", { wages: [wages], adultAge: 17 }), data);

test("IA flat schedule, federal deduction and credit liability floor", () => {
  for (const [wages, taxable, schedule, personal, net] of [
    [16099, 0, 0, 0, 0],
    [16100, 0, 0, 0, 0],
    [16101, 1, 0.038, 0.038, 0],
    [17152, 1052, 39.976, 39.976, 0],
    [17153, 1053, 40.014, 40, 0.014],
    [75000, 58900, 2238.2, 40, 2198.2],
  ]) {
    const ia = iaSingle(wages);
    assert.equal(ia.base.taxableIncome, taxable);
    near(ia.line("ia-schedule"), schedule, "IA gross tax");
    near(ia.credit("ia-personal-dependent"), personal, "IA personal credit");
    near(ia.tax("state-income"), net, "IA net tax");
  }
  const params = program(column("US-IA").incomeTax.credits, "ia-personal-dependent").params;
  assert.deepEqual(
    Object.fromEntries(
      Object.entries(pilotFields(params["personal-credit"])).map(([status, amount]) => [status, pilotAmount(amount)]),
    ),
    references.IA.exemptionCredit,
  );
  assert.equal(pilotAmount(params["dependent-credit"]), references.IA.dependentCredit);
});

test("IA dependent credit and 15% refundable match remain separate", () => {
  for (const [status, wages, personal] of [
    [filing.head, [60000], 120],
    [filing.joint, [30000, 30000], 120],
  ] as const) {
    const ia = stateResult(household("US-IA", { status, wages: [...wages], dependents: [child(8)] }));
    assert.equal(ia.credit("ia-personal-dependent"), personal);
    near(ia.line("ia-alternate"), ia.line("ia-schedule"), "IA selects the lesser ordinary tax");
  }
  const ia = stateResult(household("US-IA", { wages: [20000], dependents: [child(8)] }));
  assert.equal(ia.income.federal.earnedIncomeCredit, 4427);
  assert.equal(ia.credit("ia-eitc"), 664);
  near(ia.tax("state-income"), -595.8, "IA EITC refund");
  assert.equal(stateResult(household("US-IA", { wages: [75000], dependents: [child(8)] })).credit("ia-eitc"), 0);
});

test("IA low-income worksheets preserve the carried $9,000 and $13,500 boundaries", () => {
  const data = column("US-IA");
  const cap = program(data.incomeTax.credits, "ia-single-reduction").params;
  const alternate = program(data.incomeTax.schedule, "ia-alternate").params;
  assert.equal(cap.refundable, false);
  assert.equal(pilotAmount(cap.exclusion), 9000);
  assert.equal(pilotAmount(cap["excess-rate"]), 1);
  assert.equal(pilotAmount(alternate.exclusion), 13500);
  assert.equal(pilotAmount(alternate.rate), 0.043);
  for (const wages of [8999, 9000, 9001]) {
    const ia = iaSingle(wages);
    assert.equal(ia.tax("state-income"), 0);
    assert.equal(ia.credit("ia-single-reduction"), 0);
  }
  for (const wages of [13499, 13500, 13501]) {
    const ia = stateResult(household("US-IA", { status: filing.head, wages: [wages], adultAge: 17 }));
    assert.equal(ia.line("ia-alternate"), 0);
  }
});

function iaRetirement(wages: number, age: number, pension: number, data = year) {
  const params = program(column("US-IA", data).incomeTax.schedule, "ia-schedule").params;
  const excluded =
    age >= pilotAmount(params["retirement-exclusion-minimum-age"])
      ? pension * pilotAmount(params["retirement-exclusion-share"])
      : 0;
  return Math.max(0, wages + pension - 16100 - excluded) * 0.038 - 40;
}

test("IA retirement exclusion starts at age 55 and the wage contract cannot report pension income", () => {
  near(iaRetirement(50000, 54, 10000), 1628.2, "IA age 54 retirement worksheet");
  near(iaRetirement(50000, 55, 10000), 1248.2, "IA retirement worksheet");
  near(iaRetirement(50000, 56, 10000), 1248.2, "IA age 56 retirement worksheet");
  const sameWages = household("US-IA", { wages: [50000], adultAge: 55 });
  near(complete(sameWages).tax("state-income"), 1248.2, "IA applies ordinary wage rules at 55");
  assert.throws(
    () => parseScenario({ ...sameWages, household: { ...sameWages.household, annualRetirementIncome: 10000 } }),
    /annualRetirementIncome/,
  );
});

test("IA county and school inputs reconcile certified rates and the Orient–Macksburg successors", () => {
  const input = localInput.parse(packet("IA", "local-income.json.fixture"));
  const levies = new Map(input.levies.map(levy => [levy.key, levy]));
  const published = new Map(
    source("p4-mw-r1-ia-certified-schools")
      .split("\n")
      .filter(line => /^\d{4},/.test(line))
      .map(line => [line.split(",")[0], Number(line.split(",").at(-1))]),
  );
  assert.equal(certified.length, 324);
  assert.equal(certified.filter(row => row.previousPercent !== row.total).length, 105);
  for (const row of certified) {
    const levy = levies.get(`ia-school-${row.district}`);
    assert.ok(levy?.calculation.kind === "schedule", row.district);
    assert.equal(levy.component, "city");
    assert.equal(row.total, row.instructional + row.improvement + row.vppel);
    assert.equal(row.total, published.get(row.district));
    assert.equal(levy.calculation.brackets[0].rateFraction, row.total / 100);
  }
  const blockAreas = new Map(
    input.counties.flatMap(county => county.areas.flatMap(area => area.blockIds.map(id => [id, area] as const))),
  );
  const successors = new Map<string, number>();
  const crosswalk = source("p4-mw-r1-ia-boundary-crosswalk")
    .split("\n")
    .filter(line => /^\d{15},/.test(line));
  assert.equal(crosswalk.length, 185);
  for (const row of crosswalk) {
    const [block, population, , , , , district] = row.split(",");
    assert.ok(blockAreas.get(block)?.levyKeys.includes(`ia-school-${district}`), block);
    successors.set(district, (successors.get(district) ?? 0) + Number(population));
  }
  assert.deepEqual(Object.fromEntries(successors), { 2673: 1171, 7056: 82 });
  assert.equal(levies.has("ia-school-4978"), false);
  assert.equal(input.counties.length, 99);
  assert.equal(input.levies.filter(levy => levy.component === "county").length, 6);
  assert.deepEqual(deriveLocalIncome(input).localIncome, column("US-IA").localIncome);
  for (const [wages, modelCity, modelCounty] of [
    [75000, 72.3023016464678, 0.4298196052540972],
    [9000, 8.676276197576136, 0.05157835263049166],
  ]) {
    const ia = iaSingle(wages);
    near(ia.tax("city-income"), modelCity, "IA school proxy");
    near(ia.tax("county-income"), modelCounty, "IA EMS proxy");
    if (wages === 9000) assert.equal(ia.tax("state-income"), 0);
  }
});

const inSingle = (wages: number, annualRent: number, data = year) =>
  stateResult(
    household("US-IN", {
      wages: [wages],
      adultAge: 17,
      entries: { monthlyQualifyingRent: annualRent, qualifyingRentMonths: 1 },
    }),
    data,
  );

test("IN annual duties use the personal exemption, deductible rent and owner property caps", () => {
  for (const [wages, taxable, expected] of [
    [999, 0, 0],
    [1000, 0, 0],
    [1001, 1, 0.0295],
  ]) {
    const indiana = inSingle(wages, 0);
    assert.equal(indiana.base.exemptions, 1000);
    assert.equal(indiana.base.taxableIncome, taxable);
    near(indiana.tax("state-income"), expected, "IN state tax");
  }
  for (const [rent, deduction, stateTax] of [
    [2999, 2999, 1947.0295],
    [3000, 3000, 1947],
    [3001, 3000, 1947],
  ]) {
    const indiana = inSingle(70000, rent);
    assert.equal(indiana.base.subtractions, deduction, "IN rent deduction");
    near(indiana.tax("state-income"), stateTax, "IN state tax after rent");
  }
  for (const [bill, deduction] of [
    [2499, 2499],
    [2500, 2500],
    [2501, 2500],
  ]) {
    const indiana = stateResult(
      household("US-IN", { wages: [70000], tenure: "owner", overrides: { annualPropertyBill: bill } }),
    );
    assert.equal(indiana.base.subtractions, deduction, "IN owner deduction");
  }
});

test("IN ordinary and first-year child exemptions honor the student age boundaries", () => {
  for (const [age, student, exemptions] of [
    [0, false, 6000],
    [1, false, 4500],
    [18, false, 4500],
    [19, false, 3000],
    [19, true, 4500],
    [23, true, 4500],
    [24, true, 3000],
  ] as const) {
    const dependent = child(age, { fullTimeStudent: student });
    const result = stateResult(
      household("US-IN", { status: filing.joint, wages: [35000, 35000], dependents: [dependent] }),
    );
    assert.equal(result.base.exemptions, exemptions, "IN family exemptions");
  }
  const result = stateResult(household("US-IN", { wages: [20000], dependents: [child(8)] }));
  assert.equal(result.income.federal.earnedIncomeCredit, 4427);
  assert.equal(result.credit("in-eitc"), 443);
  assert.equal(
    pilotAmount(program(column("US-IN").incomeTax.credits, "in-eitc").params["federal-agi-through-exclusive"]),
    70244,
  );
});

test("IN all 92 county rates reconcile to CT-40, apart from Boone withholding proration", () => {
  const ref = references.IN;
  const published = new Map(
    [...source(ref.countySource).matchAll(/^(\d{2}) .+? (\.\d+)\*?$/gm)].map(([, id, rate]) => [
      Number(id),
      Number(rate),
    ]),
  );
  const input = localInput.parse(packet("IN", "local-income.json"));
  assert.equal(published.size, ref.counties);
  assert.equal(input.counties.length, ref.counties);
  const byCounty = new Map(input.levies.map(levy => [levy.key, levy]));
  assert.equal(input.levies.length, 93);
  for (let county = 1; county <= ref.counties; county++) {
    const countyData = input.counties[county - 1];
    assert.equal(countyData.areas.length, 1);
    const levies = countyData.areas[0].levyKeys.map(key => byCounty.get(key));
    const rates = levies.map(levy => {
      assert.ok(levy?.calculation.kind === "schedule");
      assert.equal(levy.component, "county");
      assert.equal(levy.calculation.baseAtBenchmark, 74000);
      return levy.calculation.brackets[0].rateFraction;
    });
    if (county === 6) {
      assert.deepEqual(rates, [ref.boone.january, ref.boone.october]);
      assert.deepEqual(
        levies.map(levy => levy?.effective),
        [
          { from: "2026-01-01", through: "2026-09-30" },
          { from: "2026-10-01", through: "2026-12-31" },
        ],
      );
      assert.equal(published.get(county), ref.boone.residentReturn);
    } else {
      assert.deepEqual(rates, [published.get(county)], countyData.id);
    }
  }
  assert.deepEqual(deriveLocalIncome(input).localIncome, column("US-IN").localIncome);

  const indiana = inSingle(70000, 3000);
  near(indiana.tax("county-income"), 1211.174693355206, "IN statewide county proxy");
  assert.equal(indiana.tax("city-income"), 0);
  for (const [rate, statutory] of [
    [0.011, 726],
    [0.017025, 1124],
    [0.0285, 1881],
  ]) {
    assert.equal(Math.round(indiana.base.taxableIncome * rate), statutory, "CT-40 tax on $66,000");
  }
  const hamilton = stateResult(
    household("US-IN", {
      wages: [70000],
      entries: { monthlyQualifyingRent: 3000, qualifyingRentMonths: 1 },
      overrides: { countyEffectivePercentOfGross: 1.1 },
    }),
  );
  near(hamilton.tax("county-income"), 770, "Entering Hamilton's 1.1% as a gross rate overstates CT-40 by $44");
});

function indianaElderly(wages: number, ages: number[], data = year) {
  const params = program(column("US-IN", data).incomeTax.credits, "in-elderly-deferred").params;
  const eligible = ages.filter(age => age >= pilotAmount(params["minimum-age"])).length;
  if (eligible === 0) return 0;
  const index = amounts(params["income-through-exclusive"]).findIndex(limit => wages < limit);
  return index < 0 ? 0 : amounts(params[eligible === 2 ? "joint-both-elderly" : "one-elderly"])[index];
}

test("IN unified elderly credit uses IT-40 income tiers and distinct SC-40 filing cutoffs", () => {
  const params = program(column("US-IN").incomeTax.credits, "in-elderly-deferred").params;
  const ref = references.IN.elderly;
  assert.equal(params["not-yet-modelled"], true);
  assert.equal(params.refundable, true);
  assert.equal(pilotAmount(params["minimum-age"]), ref.age);
  assert.equal(pilotAmount(params["minimum-residency-months"]), ref.residenceMonths);
  assert.equal(pilotAmount(params["incarceration-days-disqualify-at"]), ref.incarcerationDays);
  assert.deepEqual(amounts(params["income-through-exclusive"]), ref.incomeThroughExclusive);
  const sc40 = pilotFields(params["sc40-income-through-exclusive"]);
  assert.deepEqual(
    ["single-or-widowed", "joint-one-elderly", "joint-both-elderly"].map(key => pilotAmount(sc40[key])),
    ref.sc40ThroughExclusive,
  );
  assert.match(source(ref.source), /must be less than \$10,000/);
  for (const [wages, one, both] of [
    [999, 100, 140],
    [1000, 50, 90],
    [1001, 50, 90],
    [2999, 50, 90],
    [3000, 40, 80],
    [3001, 40, 80],
    [9999, 40, 80],
    [10000, 0, 0],
    [10001, 0, 0],
  ]) {
    assert.equal(indianaElderly(wages, [65]), one);
    assert.equal(indianaElderly(wages, [64, 65]), one);
    assert.equal(indianaElderly(wages, [65, 66]), both);
  }
  assert.equal(indianaElderly(999, [64]), 0);
  const age64 = household("US-IN", {
    wages: [999],
    adultAge: 64,
    entries: { monthlyQualifyingRent: 0, qualifyingRentMonths: 1 },
  });
  assert.equal(complete(age64).credit("in-elderly-deferred"), 0);
  assert.throws(() => household("US-IN", { wages: [999], adultAge: 65 }), /<=64/);
});

test("IN fuel holidays use three inclusive periods and retain the inspection fee", () => {
  const fuel = column("US-IN").driving.gasoline;
  assert.equal(fuel.status, "available");
  if (fuel.status !== "available") assert.fail("Missing Indiana fuel");
  assert.deepEqual(
    fuel.periods.map(period => [period.effective.from, period.effective.through, pilotAmount(period.rate)]),
    [
      ["2026-01-01", "2026-05-05", 0.37],
      ["2026-05-06", "2026-12-04", 0.01],
      ["2026-12-05", "2026-12-31", 0.38],
    ],
  );
  const owner = complete(moved("ny-owner", "US-IN"));
  const federalFuel = owner.tax("federal-gasoline");
  assert.ok(typeof federalFuel === "number");
  near(
    owner.tax("state-gasoline"),
    ((federalFuel / 0.184) * (125 * 0.37 + 213 * 0.01 + 27 * 0.38)) / 365,
    "IN annual fuel",
  );
});

test("ND published estimated schedule pins every status and the top-bracket calculation", () => {
  const ref = references.ND;
  for (const status of Object.values(filing)) {
    const entry = program(column("US-ND").incomeTax.schedule, `nd-schedule-${status}`);
    assert.ok(entry.evidence.sources.includes(ref.source));
    assert.deepEqual(bracketRows(entry.params), ref.brackets[status]);
  }
  near(ref.brackets.single[2][1] * 100, ref.topWageRatePercent, "ND top rate");
  const example = ref.scheduleCalculation;
  const exact = (250400 - 49575) * 0.0195 + (example.taxable - 250400) * 0.025;
  near(exact, example.tax, "ND estimated schedule computation");
  assert.equal(Math.round(exact * 100) / 100, example.printedBaseTax + 1240);
});

function ndTaxable(
  status: Exclude<(typeof filing)[keyof typeof filing], "married-filing-separately">,
  taxable: number,
  data = year,
) {
  const standard = { single: 16100, "head-of-household": 24150, "married-filing-jointly": 32200 }[status];
  return stateResult(
    household("US-ND", { status, wages: status === filing.joint ? [taxable + standard, 0] : [taxable + standard] }),
    data,
  );
}

test("ND brackets and resident-table approximation at whole-dollar edges", () => {
  for (const [status, zero, top, atTop] of [
    [filing.single, 49575, 250400, 3916.0875],
    [filing.head, 66400, 277600, 4118.4],
    [filing.joint, 82800, 304850, 4329.975],
  ] as const) {
    for (const [taxable, tax] of [
      [zero - 1, 0],
      [zero, 0],
      [zero + 1, 0.0195],
      [top - 1, atTop - 0.0195],
      [top, atTop],
      [top + 1, atTop + 0.025],
    ]) {
      const nd = ndTaxable(status, taxable);
      assert.equal(nd.base.taxableIncome, taxable);
      near(nd.tax("state-income"), tax, "ND schedule from published brackets");
    }
  }
  for (const [taxable, engine, projectedReturn] of [
    [49599, 0.468, 0],
    [49600, 0.4875, 1],
    [99999, 983.268, 983],
    [100000, 983.2875, 983],
    [100001, 983.307, 983],
  ]) {
    const nd = ndTaxable(filing.single, taxable);
    near(nd.tax("state-income"), engine, "ND below-table schedule estimate");
    const basis = taxable < 100000 ? Math.floor(taxable / 50) * 50 + 25 : taxable;
    assert.equal(Math.round(Math.max(0, (basis - 49575) * 0.0195)), projectedReturn);
  }
});

const ndJoint = (first: number, second: number, data = year) =>
  stateResult(household("US-ND", { status: filing.joint, wages: [first, second] }), data);

test("ND marriage credit observes projected income thresholds, separate rounding and cap", () => {
  for (const [first, second, credit] of [
    [57537, 57537, 0],
    [57537, 57538, 0],
    [57538, 57538, 1],
    [70000, 70000, 319],
    [90000, 90000, 319],
  ]) {
    assert.equal(ndJoint(first, second).credit("nd-marriage-credit"), credit);
  }
  for (const lesser of [48628, 48629, 48630]) {
    assert.equal(ndJoint(140000 - lesser, lesser).credit("nd-marriage-credit"), 0);
  }
  const params = program(column("US-ND").incomeTax.credits, "nd-marriage-credit").params;
  assert.equal(pilotAmount(params["lower-spouse-standard-deduction"]), 16100);
  assert.equal(pilotAmount(params["lower-spouse-qualified-income-above"]), Math.round((47550 * 49575) / 48475));
  assert.equal(pilotAmount(params["joint-taxable-income-above"]), Math.round((81036 * 49575) / 48475));
  assert.equal(pilotAmount(params.maximum), Math.round((312 * 49575) / 48475));
});

function ndProperty(data = year) {
  return program(column("US-ND", data).housingCredits, "nd-income-return-housing-credit").params;
}

function ndRenterRefund(age: number, income: number, rent: number, data = year) {
  const p = ndProperty(data);
  if (
    age < pilotAmount(p["homestead-and-renter-minimum-age"]) ||
    income > pilotAmount(p["homestead-and-renter-income-through"])
  )
    return 0;
  const excess = rent * pilotAmount(p["renter-rent-fraction"]) - income * pilotAmount(p["renter-income-fraction"]);
  return excess <= 0
    ? 0
    : Math.max(
        pilotAmount(p["renter-minimum-positive-refund"]),
        Math.min(pilotAmount(p["renter-refund-maximum"]), excess),
      );
}

test("ND property relief parameters reproduce the owner cap and the separate renter refund", () => {
  const p = ndProperty();
  const ref = references.ND.property;
  assert.equal(pilotAmount(p["homestead-and-renter-minimum-age"]), ref.minimumAge);
  assert.equal(pilotAmount(p["homestead-and-renter-income-through"]), ref.incomeThrough);
  assert.equal(pilotAmount(p["homestead-full-reduction-income-through"]), ref.fullReductionIncomeThrough);
  assert.equal(pilotAmount(p["homestead-full-reduction-maximum"]), ref.fullReductionCap);
  assert.equal(pilotAmount(p["homestead-partial-reduction-fraction"]), ref.partialReductionFraction);
  assert.equal(pilotAmount(p["homestead-partial-reduction-maximum"]), ref.partialReductionCap);
  assert.equal(pilotAmount(p["renter-minimum-positive-refund"]), ref.renterMinimum);
  for (const [income, taxableValue, reduction] of [
    [39999, 10000, 9000],
    [40000, 10000, 9000],
    [40001, 10000, 4500],
    [40001, 8000, 4000],
    [69999, 10000, 4500],
    [70000, 10000, 4500],
    [70001, 10000, 0],
  ]) {
    const tier = income <= pilotAmount(p["homestead-full-reduction-income-through"]) ? "full" : "partial";
    const actual =
      income > pilotAmount(p["homestead-and-renter-income-through"])
        ? 0
        : Math.min(
            taxableValue * pilotAmount(p[`homestead-${tier}-reduction-fraction`]),
            pilotAmount(p[`homestead-${tier}-reduction-maximum`]),
          );
    assert.equal(actual, reduction, "ND homestead assessment reduction");
  }
  const example = ref.publishedExample;
  assert.equal(ndRenterRefund(65, example.income, example.annualRent), example.refund);
  for (const [age, income, rent, expected] of [
    [64, 35000, 9600, 0],
    [66, 35000, 9600, 520],
    [65, 69999, 20000, 600],
    [65, 70000, 20000, 600],
    [65, 70001, 20000, 0],
    [65, 35000, 6999, 0],
    [65, 35000, 7000, 0],
    [65, 35000, 7001, 5],
    [65, 35000, 9999, 599.8],
    [65, 35000, 10000, 600],
    [65, 35000, 10001, 600],
  ]) {
    near(ndRenterRefund(age, income, rent), expected, "ND separate renter refund");
  }
  for (const [bill, afterCredit] of [
    [0, 0],
    [1599, 0],
    [1600, 0],
    [1601, 1],
  ]) {
    const nd = stateResult(
      household("US-ND", {
        wages: [75000],
        tenure: "owner",
        overrides: { annualPropertyBill: bill, propertyReliefAlreadyIncluded: false },
      }),
    );
    assert.equal(nd.tax("property"), bill, "ND pre-relief bill kept in ledger");
    assert.equal(nd.credit("nd-income-return-housing-credit"), 0);
    assert.equal(bill - Math.min(bill, pilotAmount(p["primary-residence-maximum"])), afterCredit);
  }
  const relieved = stateResult(
    household("US-ND", {
      wages: [75000],
      tenure: "owner",
      overrides: { annualPropertyBill: 1, propertyReliefAlreadyIncluded: true },
    }),
  );
  assert.equal(relieved.tax("property"), 1, "ND paid bill avoids a second reduction");
  assert.equal(ndTaxable(filing.single, 150000).tax("property"), 0, "ND renter direct property tax");
});

type Programs = (state: JurisdictionData) => ProgramSet;
const schedule: Programs = state => state.incomeTax.schedule;
const credits: Programs = state => state.incomeTax.credits;
const base: Programs = state => state.incomeTax.base;
const housing: Programs = state => state.housingCredits;

function withProgram(home: Home, set: Programs, id: string, change: (params: Record<string, Parameter>) => void) {
  const original = column(home);
  // Clone the mutable program sets. IA's unchanged local geography is large and stays shared.
  const state = {
    ...original,
    incomeTax: structuredClone(original.incomeTax),
    housingCredits: structuredClone(original.housingCredits),
  };
  change(program(set(state), id).params);
  return { ...year, jurisdictions: year.jurisdictions.map(item => (item === original ? state : item)) };
}

function changeAmount(parameter: Parameter, value: number) {
  assert.ok(typeof parameter === "object" && "status" in parameter && parameter.status === "available");
  parameter.value = value;
}

function mutation(
  home: Home,
  set: Programs,
  id: string,
  label: string,
  change: (params: Record<string, Parameter>) => void,
  check: (data: typeof year) => void,
) {
  test(`${home} mutation: ${label}`, () => {
    check(year);
    assert.throws(() => check(withProgram(home, set, id, change)), {
      name: "AssertionError",
      message: new RegExp(label),
    });
  });
}

mutation(
  "US-IA",
  schedule,
  "ia-schedule",
  "flat rate",
  params => {
    assert.ok(Array.isArray(params.brackets));
    changeAmount(pilotFields(params.brackets[0]).rate, 0.04);
  },
  data => near(iaSingle(75000, data).line("ia-schedule"), 2238.2, "flat rate"),
);
mutation(
  "US-IA",
  credits,
  "ia-personal-dependent",
  "personal credit",
  params => {
    changeAmount(pilotFields(params["personal-credit"]).single, 41);
  },
  data => assert.equal(iaSingle(75000, data).credit("ia-personal-dependent"), 40, "personal credit"),
);
mutation(
  "US-IA",
  credits,
  "ia-personal-dependent",
  "dependent credit",
  params => {
    changeAmount(params["dependent-credit"], 41);
  },
  data =>
    assert.equal(
      complete(household("US-IA", { wages: [75000], dependents: [child(8)] }), data).credit("ia-personal-dependent"),
      80,
      "dependent credit",
    ),
);
mutation(
  "US-IA",
  credits,
  "ia-eitc",
  "EITC share",
  params => changeAmount(params.rate, 0.14),
  data =>
    assert.equal(
      complete(household("US-IA", { wages: [20000], dependents: [child(8)] }), data).credit("ia-eitc"),
      664,
      "EITC share",
    ),
);
mutation(
  "US-IA",
  schedule,
  "ia-schedule",
  "retirement age",
  params => changeAmount(params["retirement-exclusion-minimum-age"], 56),
  data => near(iaRetirement(50000, 55, 10000, data), 1248.2, "retirement age"),
);

test("IA requires the P6c refundability supplement for its single low-income cap", () => {
  assert.equal(iaSingle(9000).tax("state-income"), 0);
  const missing = withProgram("US-IA", credits, "ia-single-reduction", params => {
    delete params.refundable;
  });
  const bar = calculateHousehold(household("US-IA", { wages: [9000] }), missing).results.find(
    result => result.jurisdiction === "US-IA",
  );
  assert.ok(bar);
  assert.equal(bar.incomeTax.status, "incomplete");
  assert.ok(bar.incomeTax.gaps.some(gap => gap.path === "ia-single-reduction" && /refundability/.test(gap.reason)));
  assert.equal(bar.tax.eligibleForRanking, false);
});

mutation(
  "US-IN",
  schedule,
  "in-schedule",
  "flat rate",
  params => {
    assert.ok(Array.isArray(params.brackets));
    changeAmount(pilotFields(params.brackets[0]).rate, 0.03);
  },
  data => near(inSingle(70000, 3000, data).tax("state-income"), 1947, "flat rate"),
);
mutation(
  "US-IN",
  base,
  "in-base",
  "personal exemption",
  params => changeAmount(params["personal-exemption"], 999),
  data => assert.equal(inSingle(70000, 0, data).base.exemptions, 1000, "personal exemption"),
);
mutation(
  "US-IN",
  base,
  "in-base",
  "rent cap",
  params => changeAmount(params["renter-deduction-cap"], 2999),
  data => assert.equal(inSingle(70000, 3001, data).base.subtractions, 3000, "rent cap"),
);
mutation(
  "US-IN",
  base,
  "in-base",
  "newborn exemption",
  params => changeAmount(params["first-year-child-total-exemption"], 1500),
  data =>
    assert.equal(
      stateResult(household("US-IN", { wages: [70000], dependents: [child(0)] }), data).base.exemptions,
      5000,
      "newborn exemption",
    ),
);
mutation(
  "US-IN",
  credits,
  "in-elderly-deferred",
  "elderly ceiling",
  params => {
    assert.ok(Array.isArray(params["income-through-exclusive"]));
    changeAmount(params["income-through-exclusive"][2], 9999);
  },
  data => assert.equal(indianaElderly(9999, [65], data), 40, "elderly ceiling"),
);

test("IN Boone county-rate mutation changes the county-only Basic derivation", () => {
  const input = localInput.parse(packet("IN", "local-income.json"));
  const verify = () =>
    assert.deepEqual(deriveLocalIncome(input).localIncome, column("US-IN").localIncome, "county-only derivation");
  verify();
  const boone = input.levies.find(levy => levy.effective.from === "2026-10-01");
  assert.ok(boone?.calculation.kind === "schedule");
  boone.calculation.brackets[0].rateFraction = 0.017;
  assert.throws(verify, /county-only derivation/);
});

for (const [index, key, value, taxable, expected] of [
  [1, "from", 49576, 49576, 0.0195],
  [1, "rate", 0.02, 50575, 19.5],
  [2, "rate", 0.026, 251400, 3941.0875],
] as const) {
  mutation(
    "US-ND",
    schedule,
    "nd-schedule-single",
    `bracket ${index} ${key}`,
    params => {
      assert.ok(Array.isArray(params.brackets));
      changeAmount(pilotFields(params.brackets[index])[key], value);
    },
    data => near(ndTaxable(filing.single, taxable, data).tax("state-income"), expected, `bracket ${index} ${key}`),
  );
}
mutation(
  "US-ND",
  credits,
  "nd-marriage-credit",
  "marriage maximum",
  params => changeAmount(params.maximum, 318),
  data => assert.equal(ndJoint(70000, 70000, data).credit("nd-marriage-credit"), 319, "marriage maximum"),
);
mutation(
  "US-ND",
  housing,
  "nd-income-return-housing-credit",
  "primary-residence cap",
  params => changeAmount(params["primary-residence-maximum"], 1599),
  data =>
    assert.equal(
      Math.max(0, 1601 - pilotAmount(ndProperty(data)["primary-residence-maximum"])),
      1,
      "primary-residence cap",
    ),
);
mutation(
  "US-ND",
  housing,
  "nd-income-return-housing-credit",
  "renter refund cap",
  params => changeAmount(params["renter-refund-maximum"], 599),
  data => assert.equal(ndRenterRefund(65, 35000, 10000, data), 600, "renter refund cap"),
);
