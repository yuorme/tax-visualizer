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
import { indianaUnifiedElderlyCredit } from "../../../src/us/engine/state/credits/regions/mw/indiana.ts";
import { pilotAmount, pilotFields, pilotPrograms } from "../p4-fed/pilot-parameters.ts";
import certified from "../p4-mw/ia-certified-rates.json" with { type: "json" };
import references from "../p4-mw/reference-values.json" with { type: "json" };
import households from "../p8b/households.json" with { type: "json" };
import golden from "./golden-batch2.json" with { type: "json" };
import imports from "./imports-batch2.json" with { type: "json" };
import {
  child,
  complete,
  householdWithoutHousingClaim as household,
  moved,
  near,
  withoutHousingClaim,
  year,
} from "./production.ts";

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
  const changed: { path: string; reviewRound: number }[] = [];
  for (const file of imports.files) {
    const actual = createHash("sha256")
      .update(fs.readFileSync(path.join(root, file.path)))
      .digest("hex");
    if ("productionSha256" in file) {
      assert.ok(typeof file.change === "string", file.path);
      assert.match(file.change, /^#600 review(?: r2)?:/, file.path);
      assert.equal(actual, file.productionSha256, file.path);
      assert.notEqual(actual, file.sha256, file.path);
      changed.push({ path: file.path, reviewRound: file.change.startsWith("#600 review r2:") ? 2 : 1 });
    } else {
      assert.equal(actual, file.sha256, file.path);
    }
  }
  assert.deepEqual(changed, [
    { path: "data/us/2026/midwest/IA.yaml", reviewRound: 1 },
    { path: "data/us/2026/midwest/IN.yaml", reviewRound: 2 },
    { path: "data/us/2026/midwest/ND.yaml", reviewRound: 2 },
    { path: "tests/us/p4-mw/inputs/IN-local-income.json", reviewRound: 1 },
  ]);
});

for (const state of states) {
  const home: Home = `US-${state}`;
  for (const [id, expected] of Object.entries(golden[state])) {
    test(`Midwest batch 2 ${state} production household ${id}`, () => {
      const { bar, income, base } = stateResult(withoutHousingClaim(moved(id, home)));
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
    [16101, 1, 0, 0, 0],
    [16113, 13, 0, 0, 0],
    [16114, 14, 1, 1, 0],
    [17165, 1065, 40, 40, 0],
    [17166, 1066, 41, 40, 1],
    [75000, 58900, 2238, 40, 2198],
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
  assert.equal(ia.tax("state-income"), -596, "IA EITC refund");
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

const iaSeparateFilingIssue = "https://github.com/yuorme/tax-visualizer/issues/677";
test(`IA married-separate exemption requires both inclusive income ceilings (${iaSeparateFilingIssue})`, () => {
  const note = fs.readFileSync(path.join(root, "docs/verification/2026/us/p608-ia-nd.md"), "utf8");
  assert.ok(note.includes(`[Separate-filing coverage](${iaSeparateFilingIssue})`));
  const params = program(column("US-IA").incomeTax.base, "ia-base").params;
  const individual = pilotAmount(pilotFields(params["low-income-threshold"])[filing.separate]);
  const combined = pilotAmount(params["separate-filers-combined-low-income-threshold"]);
  assert.equal(individual, 9000);
  assert.equal(combined, 13500);
  const single = household("US-IA", { wages: [9000] });
  assert.throws(
    () => parseScenario({ ...single, filingUnit: { ...single.filingUnit, filingStatus: filing.separate } }),
    /filingStatus/,
  );

  for (const [income, spouse, dependent, exempt] of [
    [8999, 4500, false, true],
    [9000, 4500, false, true],
    [9001, 4499, false, false],
    [9000, 4501, false, false],
    [9000, 4500, true, false],
  ] as const) {
    assert.equal(income <= individual && income + spouse <= combined && !dependent, exempt);
  }
});

test("IA resident base carries the final-return verification tracker", () => {
  const { evidence } = program(column("US-IA").incomeTax.base, "ia-base");
  assert.equal(evidence.basis, "carry-forward");
  assert.equal(evidence.estimated, true);
  assert.ok(evidence.derivation?.includes("https://github.com/yuorme/tax-visualizer/issues/681"));
});

function iaRetirement(wages: number, age: number, pension: number, data = year) {
  const scenario = household("US-IA", { wages: [wages], adultAge: age });
  scenario.filingUnit.adults[0].annualQualifyingPension = pension;
  const ia = stateResult(scenario, { ...data, jurisdictions: [column("US-IA", data)] });
  assert.equal(ia.income.federal.adjustedGrossIncome, wages + pension);
  assert.equal(ia.income.federal.additionalLines.earnedIncome, wages);
  return ia.tax("state-income");
}

test("IA Schedule 1 line 7 excludes the recipient’s qualifying pension from age 55", () => {
  near(iaRetirement(50000, 54, 10000), 1628, "IA age 54 retirement worksheet");
  near(iaRetirement(50000, 55, 10000), 1248, "IA retirement worksheet");
  near(iaRetirement(50000, 56, 10000), 1248, "IA age 56 retirement worksheet");
  near(iaRetirement(50000, 55, 0), 1248, "IA ordinary wages at 55");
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
    [75000, 72.361506515435, 0.43017156380630234],
    [9000, 0, 0],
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
    [1001, 1, 0],
    [1016, 16, 0],
    [1017, 17, 1],
  ]) {
    const indiana = inSingle(wages, 0);
    assert.equal(indiana.base.exemptions, 1000);
    assert.equal(indiana.base.taxableIncome, taxable);
    near(indiana.tax("state-income"), expected, "IN state tax");
  }
  for (const [rent, deduction, stateTax] of [
    [2999, 2999, 1947],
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
  for (const [monthsInHome, exemptions] of [
    [11, 3000],
    [12, 4500],
  ]) {
    const foster = child(8, { relationship: "foster-child", monthsInHome });
    const result = stateResult(
      household("US-IN", { status: filing.joint, wages: [35000, 35000], dependents: [foster] }),
    );
    assert.equal(result.base.exemptions, exemptions, "IN foster-child full-year residence");
  }
  const result = stateResult(household("US-IN", { wages: [20000], dependents: [child(8)] }));
  assert.equal(result.income.federal.earnedIncomeCredit, 4427);
  assert.equal(result.credit("in-eitc"), 443);
  assert.equal(
    pilotAmount(program(column("US-IN").incomeTax.credits, "in-eitc").params["federal-agi-through-exclusive"]),
    70244,
  );
});

test("IN all 92 county benchmark liabilities round on the annual CT-40 rates", () => {
  const ref = references.IN;
  const published = [...source(ref.countySource).matchAll(/^(\d{2}) .+? (\.\d+)\*?$/gm)];
  const input = localInput.parse(packet("IN", "local-income.json"));
  assert.equal(published.length, ref.counties);
  assert.equal(input.counties.length, ref.counties);
  assert.equal(input.levies.length, ref.counties);
  const byCounty = new Map(input.levies.map(levy => [levy.key, levy]));
  const rates = pilotFields(program(column("US-IN").incomeTax.base, "in-base").params["county-rates"]);
  let weightedDollars = 0;
  for (const [index, [, code, printedRate]] of published.entries()) {
    assert.equal(Number(code), index + 1);
    const county = input.counties[index];
    assert.equal(county.areas.length, 1);
    const levy = byCounty.get(county.areas[0].levyKeys[0]);
    assert.ok(levy?.calculation.kind === "worksheet");
    assert.equal(levy.source, ref.countySource);
    assert.equal(pilotAmount(rates[county.areas[0].id]), Number(printedRate), county.id);
    assert.equal(levy.component, "county");
    assert.deepEqual(levy.effective, { from: "2026-01-01", through: "2026-12-31" });
    const benchmarkTax = Math.round(Number(printedRate) * 74000);
    assert.equal(levy.calculation.taxForEffectivePeriod, benchmarkTax, county.id);
    assert.ok(levy.calculation.derivation.includes(`rate ${printedRate} on`), county.id);
    weightedDollars += benchmarkTax * county.residents;
  }
  const average = weightedDollars / input.statePopulation;
  near(average, 1297.7512863647842, "population-weighted county liability");
  assert.equal(Number(published[5][2]), ref.boone.residentReturn);
  assert.equal(Math.round(1674 * ref.boone.residentReturn), 28);
  assert.equal(Math.round((1674 * (273 * ref.boone.january + 92 * ref.boone.october)) / 365), 29);
  assert.deepEqual(deriveLocalIncome(input).localIncome, column("US-IN").localIncome);

  const indiana = inSingle(70000, 3000);
  near(indiana.tax("county-income"), 1157.3312304173628, "IN statewide CT-40 estimate on $66,000");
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
      overrides: { inCountyFips: "057" },
    }),
  );
  near(hamilton.tax("county-income"), 726, "Hamilton CT-40 on $66,000");
});

test("IN deferred Schedule CC-40 credit uses the full available tax after other credits", () => {
  const { params } = program(column("US-IN").incomeTax.credits, "in-college-donation-deferred");
  assert.equal(params["not-yet-modelled"], true);
  assert.equal(params.refundable, false);
  for (const [joint, gift, tax, otherCredits, expected] of [
    [false, 200, 80, 0, 80],
    [false, 200, 80, 30, 50],
    [false, 200, 80, 80, 0],
    [false, 200, 160, 0, 100],
    [true, 400, 300, 0, 200],
    [true, 120, 300, 0, 60],
  ] as const) {
    const maximum = pilotAmount(params[joint ? "joint-maximum" : "single-maximum"]);
    const giftMatch = gift * pilotAmount(params.rate);
    const available = Math.max(0, tax - otherCredits) * pilotAmount(params["liability-limit-rate"]);
    assert.equal(Math.min(giftMatch, maximum, available), expected);
  }
});

test("IN Lake County Worksheets A–D limit the credit to paid tax and half the phaseout headroom", () => {
  const params = program(column("US-IN").incomeTax.credits, "in-lake-county").params;
  assert.equal(params["not-yet-modelled"], undefined);
  assert.equal(params.refundable, true);
  assert.equal(pilotAmount(params["phaseout-headroom-fraction"]), 0.5);
  for (const [separate, income, bill, expected] of [
    [false, 17999, 400, 300],
    [false, 18000, 400, 300],
    [false, 18001, 400, 300],
    [false, 18300, 300, 150],
    [false, 18300, 100, 100],
    [false, 18599, 400, 1],
    [false, 18600, 400, 0],
    [true, 8999, 400, 150],
    [true, 9000, 400, 150],
    [true, 9001, 400, 150],
    [true, 9150, 400, 75],
    [true, 9299, 400, 1],
    [true, 9300, 400, 0],
  ] as const) {
    const prefix = separate ? "separate-" : "";
    const phaseout = pilotAmount(params[`${prefix}phaseout-from`]);
    const ceiling = pilotAmount(params[`${prefix}income-ceiling`]);
    const maximum = pilotAmount(params[`${prefix}maximum`]);
    const headroom = Math.round(Math.max(0, ceiling - income) * pilotAmount(params["phaseout-headroom-fraction"]));
    assert.equal(Math.min(bill, income < phaseout ? maximum : headroom), expected);
  }
  const current = stateResult(
    household("US-IN", {
      wages: [19300],
      tenure: "owner",
      overrides: { annualPropertyBill: 300, inLakeResidentialCreditClaimed: false },
    }),
  );
  assert.equal(current.credit("in-lake-county"), 0, "no Lake County claim entered");
});

function indianaElderly(wages: number, ages: number[], data = year) {
  const params = program(column("US-IN", data).incomeTax.credits, "in-elderly").params;
  return indianaUnifiedElderlyCredit(
    {
      adults: ages.map((age, i) => ({ age, id: String(i), inElderlyClaim: { residentMonths: 12, prisonDays: 0 } })),
      filingStatus: ages.length === 2 ? filing.joint : filing.single,
    },
    wages,
    params,
  );
}

test("IN unified elderly credit uses IT-40 income tiers and distinct SC-40 filing cutoffs", () => {
  const params = program(column("US-IN").incomeTax.credits, "in-elderly").params;
  const ref = references.IN.elderly;
  assert.equal(params["not-yet-modelled"], undefined);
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
  assert.match(String(params.eligibility), /otherwise eligible dependent may claim/);
  assert.equal(indianaElderly(900, [65]), 100, "otherwise eligible dependent at age 65");
  const age64 = household("US-IN", {
    wages: [999],
    adultAge: 64,
    entries: { monthlyQualifyingRent: 0, qualifyingRentMonths: 1 },
  });
  assert.equal(complete(age64).credit("in-elderly"), 0);
  age64.filingUnit.adults[0].age = 65;
  age64.filingUnit.adults[0].inElderlyClaim = { residentMonths: 12, prisonDays: 0 };
  assert.equal(complete(age64).credit("in-elderly"), 100);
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
  const december = fuel.periods[2].rate;
  assert.equal(december.status, "available");
  assert.ok(december.evidence.sources.includes("p600-in-gas-resumption"));
  assert.match(source("p600-in-gas-resumption"), /will resume collection of both taxes on December 5, 2026/);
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

test("ND prior-year resident table agrees with midpoint brackets for every published $50 band", () => {
  const sourceText = source("p600-nd-resident-table");
  const starts = new Set<number>();
  for (const line of sourceText.split("\n")) {
    if (!/^\d[\d,]*(?: \d[\d,]*)+$/.test(line)) continue;
    const values = line.replaceAll(",", "").split(" ").map(Number);
    if (values.length % 6 !== 0) continue;
    for (let index = 0; index < values.length; index += 6) {
      const [from, below, ...published] = values.slice(index, index + 6);
      if (below - from !== 50 || from < 40000 || below > 100000) continue;
      const zeroBands = [48475, 80975, 40475, 64950];
      const calculated = zeroBands.map(zero => Math.floor((Math.max(0, from + 25 - zero) * 195 + 5000) / 10000));
      assert.deepEqual(calculated, published, `2025 row $${from} to $${below}`);
      starts.add(from);
    }
  }
  assert.ok(starts.size >= 1195);
  assert.ok(starts.has(99950));
});

test("ND projected resident table and whole-dollar schedules meet at $100,000", () => {
  for (const [status, zero, firstNonzeroRow, top, atTop, aboveTop] of [
    [filing.single, 49575, 49600, 250400, 3916, 3917],
    [filing.head, 66400, 66450, 277600, 4118, 4120],
    [filing.joint, 82800, 82850, 304850, 4330, 4331],
  ] as const) {
    for (const [taxable, tax] of [
      [zero - 1, 0],
      [zero, 0],
      [zero + 1, 0],
      [firstNonzeroRow - 1, 0],
      [firstNonzeroRow, 1],
      [firstNonzeroRow + 1, 1],
      [top - 1, atTop],
      [top, atTop],
      [top + 1, atTop],
      [top + 50, aboveTop],
    ]) {
      const nd = ndTaxable(status, taxable);
      assert.equal(nd.base.taxableIncome, taxable);
      assert.equal(nd.tax("state-income"), tax, `ND ${status} tax at $${taxable}`);
    }
  }
  for (const [taxable, tax] of [
    [74638, 488],
    [99999, 983],
    [100000, 983],
    [100001, 983],
    [100447, 992],
  ]) {
    assert.equal(ndTaxable(filing.single, taxable).tax("state-income"), tax, `ND cutoff tax on $${taxable}`);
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

function ndRenterRefund(age: number, income: number, rent: number, data = year, disabled = false) {
  return stateResult(
    household("US-ND", {
      wages: [35000],
      overrides: {
        ndPropertyRelief: {
          tenure: "renter",
          applicantAge: age,
          permanentlyTotallyDisabled: disabled,
          adjustedHouseholdIncome: income,
          annualEligibleRent: rent,
        },
      },
    }),
    { ...data, jurisdictions: [column("US-ND", data)] },
  ).credit("nd-income-return-housing-credit");
}

test("ND deferred college contribution credit has a $2,500 individual cap", () => {
  const { params } = program(column("US-ND").incomeTax.credits, "nd-higher-education-donation-deferred");
  assert.equal(params["not-yet-modelled"], true);
  assert.equal(params.refundable, false);
  for (const [gift, preCreditTax, expected] of [
    [5000, 5000, 2500],
    [6000, 6000, 2500],
    [4000, 6000, 2000],
    [6000, 4000, 2000],
  ]) {
    const giftMatch = gift * pilotAmount(params.rate);
    const taxLimit = preCreditTax * pilotAmount(params["liability-limit-rate"]);
    assert.equal(Math.min(giftMatch, taxLimit, pilotAmount(params["individual-maximum"])), expected);
  }
});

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
    const owner = stateResult(
      household("US-ND", {
        wages: [75000],
        tenure: "owner",
        overrides: {
          annualPropertyBill: 3000,
          propertyReliefAlreadyIncluded: false,
          ndPropertyRelief: {
            tenure: "owner",
            primaryResidenceApproved: false,
            homestead: {
              applicantAge: 65,
              permanentlyTotallyDisabled: false,
              adjustedHouseholdIncome: income,
              taxableAssessedValue: taxableValue,
              millRate: 200,
            },
          },
        },
      }),
      { ...year, jurisdictions: [column("US-ND")] },
    );
    assert.equal(owner.credit("nd-income-return-housing-credit"), reduction * 0.2, "ND homestead assessment reduction");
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
    const claim = household("US-ND", {
      wages: [75000],
      tenure: "owner",
      overrides: {
        annualPropertyBill: bill,
        propertyReliefAlreadyIncluded: false,
        ndPropertyRelief: { tenure: "owner", primaryResidenceApproved: true },
      },
    });
    assert.equal(
      bill -
        stateResult(claim, { ...year, jurisdictions: [column("US-ND")] }).credit("nd-income-return-housing-credit"),
      afterCredit,
    );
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
  data => near(iaSingle(75000, data).line("ia-schedule"), 2238, "flat rate"),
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
  base,
  "ia-base",
  "retirement age",
  params => changeAmount(params["retirement-exclusion-minimum-age"], 56),
  data => near(iaRetirement(50000, 55, 10000, data), 1248, "retirement age"),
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
  "in-elderly",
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
  const boone = input.levies.find(levy => levy.key === "in-county-011");
  assert.ok(boone?.calculation.kind === "worksheet");
  boone.calculation.taxForEffectivePeriod = 1259;
  assert.throws(verify, /county-only derivation/);
});

for (const [index, key, value, taxable, expected] of [
  [1, "from", 49625, 49600, 1],
  [1, "rate", 0.02, 52000, 48],
  [2, "rate", 0.026, 251400, 3941],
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
      1601 -
        stateResult(
          household("US-ND", {
            wages: [75000],
            tenure: "owner",
            overrides: {
              annualPropertyBill: 1601,
              propertyReliefAlreadyIncluded: false,
              ndPropertyRelief: { tenure: "owner", primaryResidenceApproved: true },
            },
          }),
          { ...data, jurisdictions: [column("US-ND", data)] },
        ).credit("nd-income-return-housing-credit"),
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

for (const [state, wages, interest, bill, countyRate, payment, taxable, federalTax, stateTax] of [
  ["IA", 105000, 20921, 2000, 0, 3079, 79000, 12098, 2962],
  ["IN", 100000, 18674, 1500, 1.95, 4826, 75000, 11218, 2876],
  ["ND", 100000, 23362, 2000, 0, 488, 74150, 11031, 480],
  ["ND", 150000, 45553, 4000, 1.07, 2597, 97850, 16245, 942],
] as const) {
  test(`${state} annual return precision preserves federal tax-table row at $${taxable}`, () => {
    const owner = stateResult(
      household(`US-${state}`, {
        wages: [wages],
        tenure: "owner",
        entries: { annualMortgageInterest: interest },
        overrides: {
          annualPropertyBill: bill,
          countyEffectivePercentOfGross: countyRate,
          cityEffectivePercentOfGross: 0,
        },
      }),
    );
    assert.equal(owner.tax("federal-income"), federalTax, "federal table tax");
    assert.equal(owner.tax("state-income"), stateTax, "final state-return tax");
    near(owner.income.federal.taxableIncome, taxable, "federal taxable income");
    near(owner.income.estimatedStateLocalIncomeTaxPaid.value, payment, "return payment before federal SALT");
  });
}
