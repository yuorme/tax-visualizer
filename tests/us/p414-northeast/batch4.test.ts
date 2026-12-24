import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { deriveDriving } from "../../../scripts/us/derive/driving.ts";
import { deriveHousing } from "../../../scripts/us/derive/housing.ts";
import { deriveIrsSpending } from "../../../scripts/us/derive/irs-spending.ts";
import { readPinned } from "../../../scripts/us/derive/shared.ts";
import type { Parameter, ProgramSet } from "../../../src/us/data/schema.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { pilotAmount as amount, pilotPrograms as programs } from "../p4-fed/pilot-parameters.ts";
import references from "../p4-ne/reference-values.json" with { type: "json" };
import { complete as covered, input as creditInput, type Fixture } from "../p6c-sc/helpers.ts";
import { moved } from "../p414-south-central/production.ts";
import golden from "./golden-batch4.json" with { type: "json" };
import imports from "./imports-batch4.json" with { type: "json" };
import { child, column, forState, household, near, schedule, stateResult } from "./production.ts";

const home = "US-PA";
const data = forState(home);
const pa = references.PA;
const forgiveness = "pa-tax-forgiveness";
const workingCredit = "pa-working-pennsylvanians";
const ptrr = "pa-property-tax-rent-rebate";
const calculateCredit = createStateCreditCalculator({ federalData: data.federal });
const packetKinds = ["driving", "housing", "irs-spending"] as const;

interface Pin {
  path: string;
  sha256: string;
  productionSha256?: string;
  change?: string;
}

test("Northeast batch 4 pins every PA collector import and the exact reviewed-change list", () => {
  const root = new URL("../../../", import.meta.url);
  assert.equal(imports.commit, "d6f9e0bbd0a8decc6c670a737664cc1d5de655f5");
  assert.deepEqual(imports.jurisdictions, ["PA"]);
  assert.equal(imports.files.length, 24);
  const paths = new Set<string>();
  const changed: [string, string][] = [];
  for (const file of imports.files as Pin[]) {
    assert.match(file.sha256, /^[a-f0-9]{64}$/);
    assert.ok(!paths.has(file.path), file.path);
    paths.add(file.path);
    const digest = createHash("sha256")
      .update(readFileSync(new URL(file.path, root)))
      .digest("hex");
    assert.equal(digest, file.productionSha256 ?? file.sha256, file.path);
    if (file.productionSha256 !== undefined) {
      assert.notEqual(digest, file.sha256, file.path);
      assert.ok(file.change, file.path);
      changed.push([file.path, file.change]);
    } else {
      assert.equal(file.change, undefined, file.path);
    }
  }
  assert.deepEqual(changed, [
    [
      "data/us/2026/northeast/PA.yaml",
      "2026 PTRR schedule and eligibility, Schedule SP qualifying relationships and Schedule DC eligibility and chart cap and https://github.com/yuorme/tax-visualizer/issues/858 (senior returns) and https://github.com/yuorme/tax-visualizer/issues/1173 (PA-1000 widowed proration days-in-claim-year and Schedule B source)",
    ],
  ]);
  for (const kind of packetKinds) assert.ok(paths.has(`tests/us/p4-ne/packets/PA-${kind}.json`));
});

test("PA collector packets reproduce production defaults", () => {
  const state = column(home);
  const packet = (kind: (typeof packetKinds)[number]) =>
    readPinned(fileURLToPath(new URL(`../p4-ne/packets/PA-${kind}.json`, import.meta.url)));
  const { gasoline: _gasoline, ...driving } = state.driving;
  assert.deepEqual(deriveHousing(packet("housing")).housing, state.housing);
  assert.deepEqual(deriveDriving(packet("driving")).driving, driving);
  assert.deepEqual(deriveIrsSpending(packet("irs-spending")).sales.spending, state.sales.spending);
});

function resultFor(scenario: ReturnType<typeof household>, fixture = data) {
  const result = calculateHousehold(scenario, fixture).results.find(bar => bar.jurisdiction === home);
  assert.ok(result);
  return result;
}

function withoutPaLocalIncome(fixture: typeof data): typeof data {
  return {
    ...fixture,
    jurisdictions: [
      {
        ...column(home, fixture),
        localIncome: { status: "missing", reason: "PA fixture with the local supplement absent" },
      },
    ],
  };
}

function checkMoved(id: keyof typeof golden.PA.households, fixture = data) {
  const expected = golden.PA.households[id];
  const incomplete = withoutPaLocalIncome(fixture);
  assert.equal(column(home, incomplete).localIncome.status, "missing");
  const bar = resultFor(moved(id, home), incomplete);
  assert.equal(bar.incomeTax.status, "incomplete");
  assert.deepEqual(bar.incomeTax.gaps.map(gap => gap.path).sort(), ["city-income", "county-income"]);
  assert.equal(bar.tax.status, "incomplete");
  assert.equal(bar.tax.netYearlyTax, null);
  assert.equal(bar.tax.eligibleForRanking, false);
  assert.deepEqual(
    bar.tax.lines.map(line => line.id).sort(),
    [...Object.keys(expected.lines), ...golden.PA.missingLines].sort(),
  );
  for (const id of golden.PA.missingLines) {
    assert.equal(bar.tax.lines.find(line => line.id === id)?.status, "missing", id);
  }
  for (const [id, value] of Object.entries(expected.lines)) {
    near(bar.tax.lines.find(line => line.id === id)?.amount, value, id);
  }
  near(bar.tax.knownTaxSubtotal, expected.knownTaxSubtotal, "known tax subtotal");
}

for (const id of ["ny-owner", "tx-renting-family"] as const) {
  test(`PA moved P8b ${id} pins the known tax lines in the incomplete local fixture (#421)`, () => {
    assert.equal(golden.PA.localIncomeIssue, 421);
    checkMoved(id);
  });
}

function checkSources(...ids: string[]) {
  for (const id of ids) assert.ok(data.sources[id], id);
}

function params(set: ProgramSet, id: string) {
  const program = programs(set).find(program => program.id === id);
  assert.ok(program, id);
  return program.params;
}

function checkFlatTax(fixture = data) {
  for (const status of ["single", "married-filing-jointly", "married-filing-separately"] as const) {
    for (const [taxable, tax] of [
      [0, 0],
      [16, 0],
      [17, 1],
      [6531, 201],
      [100000, 3070],
    ]) {
      assert.equal(schedule(home, status, taxable, taxable, fixture).scheduleTax, tax, `${status} at ${taxable}`);
    }
  }
}

test("PA multiplies the wage base by the flat rate and rounds PA-40 line 12 to whole dollars", () => {
  checkSources(...pa.topWageRate.sources, ...pa.baseSources);
  assert.equal(pa.topWageRate.jurisdiction, home);
  assert.equal(
    amount(params(column(home, data).incomeTax.schedule, "pa-flat-wages")["top-wage-rate"]),
    pa.topWageRate.ratePercent,
  );
  checkFlatTax();
});

const suppliedLocal = { countyEffectivePercentOfGross: 0, cityEffectivePercentOfGross: 0 };

function checkCompensation(fixture = data) {
  const scenario = household(home, {
    status: "head-of-household",
    wages: [75000],
    dependents: [child(8)],
    traditional401k: 4000,
    roth401k: 2000,
    overrides: suppliedLocal,
  });
  scenario.filingUnit.adults[0].annualHealthPremium = 2000;
  const { income, tax } = stateResult(scenario, fixture);
  const [base] = income.stateReturn.bases;
  assert.deepEqual(
    [base.filingStatus, base.taxableIncome, base.deduction, base.exemptions, base.federalTaxSubtraction],
    ["single", 73000, 0, 0, 0],
  );
  assert.equal(tax("state-income"), 2241);
}

test("PA taxes traditional and Roth deferrals, excludes Section 125 health premiums and has no allowances", () => {
  checkCompensation();
});

type CreditProbe = Partial<Fixture> & Pick<Fixture, "income">;

function credit(id: string, options: CreditProbe, fixture = data) {
  const input = creditInput(
    {
      id,
      jurisdiction: home,
      programs: [id === forgiveness ? "pa-tax-forgiveness-relationships" : id],
      tax: 1000,
      expected: {},
      net: 0,
      ...options,
    },
    fixture,
  );
  return covered(calculateCredit(input)).returnLines[`credit:${id}:applied`];
}

function checkForgivenessBands(
  status: NonNullable<Fixture["status"]>,
  ceilings: readonly number[],
  childAges: number[],
  fixture = data,
) {
  for (const [index, ceiling] of ceilings.entries()) {
    const at = 1000 - 100 * index;
    for (const [income, expected] of [
      [ceiling - 1, at],
      [ceiling, at],
      [ceiling + 1, at - 100],
    ]) {
      assert.equal(credit(forgiveness, { income, status, childAges }, fixture), expected, `${status} at ${income}`);
    }
  }
}

test("PA Schedule SP uses each inclusive $250 ceiling, the spouse amount and two dependent increments", () => {
  checkSources(pa.forgiveness.source);
  checkForgivenessBands("single", pa.forgiveness.singleNoChildren, []);
  checkForgivenessBands("head-of-household", pa.forgiveness.unmarriedTwoChildren, [6, 8]);
  checkForgivenessBands("married-filing-jointly", pa.forgiveness.marriedTwoChildren, [6, 8]);
  const lastCeiling = pa.forgiveness.singleNoChildren.at(-1);
  assert.ok(lastCeiling);
  const publishedLastExcess = lastCeiling - pa.forgiveness.singleNoChildren[0];
  assert.equal(
    amount(params(column(home, data).incomeTax.credits, forgiveness)["partial-last-excess"]),
    publishedLastExcess,
  );
});

test("PA Schedule SP adds the premium back once, combines spouse columns and excludes sibling or unrelated dependents", () => {
  assert.equal(credit(forgiveness, { income: 6500, wages: [6500], premium: 100, traditional401k: 200, tax: 196 }), 196);
  assert.equal(credit(forgiveness, { income: 6531, wages: [6531], premium: 31, traditional401k: 200, tax: 200 }), 180);
  assert.equal(credit(forgiveness, { income: 6531, tax: 201 }), 181);
  const joint: CreditProbe = {
    income: 13251,
    status: "married-filing-jointly",
    wages: [7000, 6251],
    stateStatus: "married-filing-separately",
  };
  for (const [adult, tax, expected] of [
    ["adult-0", 215, 172],
    ["adult-1", 192, 154],
  ] as const) {
    assert.equal(credit(forgiveness, { ...joint, tax, stateAdultIds: [adult] }), expected);
  }
  for (const relationship of ["child", "stepchild", "foster-child", "sibling", "other"] as const) {
    const expected = ["sibling", "other"].includes(relationship) ? 0 : 1000;
    assert.equal(
      credit(forgiveness, {
        income: 16000,
        childAges: [8],
        dependentRelationships: [relationship],
      }),
      expected,
      relationship,
    );
  }
});

function descendantReturn(descendantRelationship: "grandchild" | "other-descendant") {
  const scenario = household(home, {
    status: "head-of-household",
    wages: [16000],
    dependents: [child(8, { relationship: "descendant" })],
    overrides: { ...suppliedLocal, pa1000: { widowedDuringYear: false, permanentlyDisabledUnableToWork: false } },
  });
  scenario.filingUnit.paDescendantRelationships = { [scenario.filingUnit.dependents[0].id]: descendantRelationship };
  scenario.filingUnit.adults[0].age = 64;
  const { credit, tax } = stateResult(scenario);
  return { forgiveness: credit(forgiveness), workingCredit: credit(workingCredit), stateTax: tax("state-income") };
}

test("PA Schedule SP forgives all $491 for a federally claimed grandchild at $16,000", () => {
  assert.deepEqual(descendantReturn("grandchild"), { forgiveness: 491, workingCredit: 443, stateTax: -443 });
});

test("PA Schedule SP leaves $48 due for a federally claimed great-grandchild at $16,000", () => {
  assert.deepEqual(descendantReturn("other-descendant"), { forgiveness: 0, workingCredit: 443, stateTax: 48 });
});

function checkWorkingCredit(fixture = data) {
  for (const [federalEitc, expected] of [
    [0, 0],
    [4, 0],
    [5, 1],
    [8231, 823],
  ]) {
    assert.equal(credit(workingCredit, { income: 25000, federalEitc, tax: 0 }, fixture), expected);
  }
}

test("PA Working Pennsylvanians credit is a refundable share of the same-year federal EITC", () => {
  checkSources(pa.workingCredit.source);
  assert.equal(
    amount(params(column(home, data).incomeTax.credits, workingCredit)["federal-credit-percent"]),
    pa.workingCredit.federalPercent,
  );
  checkWorkingCredit();
});

function rebateParams(fixture = data) {
  return params(column(home, fixture).housingCredits, ptrr);
}

function rebateBands(parameters: ReturnType<typeof rebateParams>) {
  const bands = parameters["income-bands-through"];
  assert.ok(Array.isArray(bands));
  return bands.map(row => {
    assert.ok(row && typeof row === "object" && "fields" in row);
    return row.fields;
  });
}

function checkRebateBands(fixture = data) {
  const parameters = rebateParams(fixture);
  const bands = rebateBands(parameters);
  const expectedBands = pa.rebate.bandsThrough;
  assert.equal(bands.length, expectedBands.length);
  // PA-1000 maximum for an otherwise eligible claimant with sufficient payments.
  const standardMaximum = (income: number) => {
    const band = bands.find(row => income <= amount(row["income-through"]));
    return band ? amount(band.rebate) : 0;
  };
  for (const [index, [ceiling, award]] of expectedBands.entries()) {
    assert.equal(standardMaximum(ceiling - 1), award);
    assert.equal(standardMaximum(ceiling), award);
    assert.equal(standardMaximum(ceiling + 1), expectedBands[index + 1]?.[1] ?? 0);
  }
  const supplement = (income: number) =>
    income <= amount(parameters["supplement-income-cap"])
      ? (standardMaximum(income) * amount(parameters["supplement-base-credit-percent"])) / 100
      : 0;
  const cap = pa.rebate.supplementThrough;
  assert.deepEqual([supplement(cap - 1), supplement(cap), supplement(cap + 1)], [190, 190, 0]);
}

test("PA-1000 publishes four income bands and the supplement cap", () => {
  checkSources(...pa.rebate.sources);
  const parameters = rebateParams();
  assert.equal(amount(parameters["claim-year"]), pa.rebate.claimYear);
  assert.equal(amount(parameters["supplement-base-credit-percent"]), pa.rebate.supplementPercent);
  assert.equal(amount(parameters["supplement-tax-burden-percent"]), pa.rebate.taxBurdenPercent);
  assert.equal(amount(parameters["rent-as-property-tax-percent"]), pa.rebate.rentPercent);
  assert.equal(amount(parameters["social-security-excluded-percent"]), pa.rebate.excludedSocialSecurityPercent);
  assert.deepEqual(
    ["ordinary-minimum-age", "widow-widower-minimum-age", "disabled-minimum-age"].map(key => amount(parameters[key])),
    pa.rebate.minimumAges,
  );
  checkRebateBands();
});

test("PA Schedule DC retains the frozen 2022 percentages and carries forward the 2025 credit chart", () => {
  checkSources("p4-ne-fix-pa-care", "p4-ne-r2-pa-care-conformity", "p4-ne-r2-irs-care-percentages-2022");
  const parameters = params(column(home, data).incomeTax.credits, "pa-child-dependent-care");
  assert.equal(parameters["use-current-year-federal-credit"], false);
  assert.equal(amount(parameters["federal-percentage-reference-year"]), 2022);
  assert.equal(amount(parameters["federal-maximum-applicable-percent"]), 35);
  assert.equal(amount(parameters["federal-minimum-applicable-percent"]), 20);
  assert.equal(amount(parameters["chart-income-through"]), 43000);
  assert.deepEqual(
    ["one", "two-plus"].map(n => amount(parameters[`chart-cap-through-${n}`])),
    [1050, 2100],
  );
  assert.deepEqual(
    ["one", "two-plus"].map(n => amount(parameters[`chart-cap-over-${n}`])),
    [600, 1200],
  );
});

test("PA applies the estimated 6.34% combined sales rate and the full $0.587 gasoline charge", () => {
  checkSources(...pa.sales.sources, pa.gasoline.source);
  const state = column(home);
  assert.equal(amount(state.sales.stateRate), pa.sales.statePercent);
  assert.equal(amount(state.sales.weightedLocalRate), pa.sales.weightedLocalPercent);
  assert.equal(amount(state.sales.combinedRate), pa.sales.combinedPercent);
  assert.ok(state.sales.combinedRate.status === "available" && state.sales.combinedRate.evidence.estimated);
  assert.ok(state.sales.weightedLocalRate.status === "available" && state.sales.weightedLocalRate.evidence.estimated);
  assert.equal(state.driving.gasoline.status, "available");
  assert.equal(state.driving.gasoline.periods.length, 1);
  assert.equal(amount(state.driving.gasoline.periods[0].rate), pa.gasoline.taxPerGallon + pa.gasoline.feePerGallon);
  checkMoved("ny-owner");
});

function checkPayroll(fixture = data) {
  for (const [gross, expected] of [
    [10001, 7.0007],
    [75000, 52.5],
    [200000, 140],
  ]) {
    const scenario = household(home, { wages: [gross], traditional401k: 4000 });
    scenario.filingUnit.adults[0].annualHealthPremium = 1000;
    const line = resultFor(scenario, fixture).tax.lines.find(line => line.id === "pa-employee-unemployment");
    near(line?.amount, expected, `employee UC at ${gross}`);
  }
}

test("PA employee UC uses the uncapped wage base including employee-financed benefits and deferrals", () => {
  checkSources(...pa.unemployment.sources);
  assert.equal(
    amount(params(column(home, data).employeePayroll, "pa-employee-unemployment").rate),
    pa.unemployment.ratePercent,
  );
  checkPayroll();
});

function checkFederalEdge(fixture = data) {
  assert.equal(column(home, fixture).localIncome.status, "available");
  const gross = 100000;
  const premium = 90;
  const localPayment = Math.round(((gross - premium) * pa.localEdge.ratePercent) / 100);
  const localPercentOfGross = (100 * localPayment) / gross;
  for (const expected of golden.PA.rowEdge) {
    const scenario = household(home, {
      wages: [gross],
      tenure: "owner",
      overrides: {
        countyEffectivePercentOfGross: 0,
        cityEffectivePercentOfGross: localPercentOfGross,
        annualPropertyBill: 5000,
      },
      entries: { annualMortgageInterest: expected.mortgageInterest },
    });
    scenario.filingUnit.adults[0].annualHealthPremium = premium;
    const { bar, income, tax } = stateResult(scenario, fixture);
    assert.deepEqual(bar.selectedElections, {
      status: "complete",
      value: { federal: "itemized-income-tax", state: "no-deduction" },
    });
    assert.equal(tax("state-income"), 3067);
    assert.equal(tax("city-income"), 999);
    near(tax("pa-employee-unemployment"), 70, "employee UC");
    assert.equal(income.estimatedStateLocalIncomeTaxPaid.value, 4136);
    assert.equal(income.federal.allowedSalt, 9136);
    assert.equal(income.federal.taxableIncome, expected.federalTaxable);
    assert.equal(tax("federal-income"), expected.federalTax);
    near(bar.tax.netYearlyTax, expected.netYearlyTax, "yearly tax");
  }
}

test("PA homeowner Schedule A passes the rounded state and supplied local payment across adjacent federal rows", () => {
  checkSources(...pa.localEdge.sources);
  checkFederalEdge();
});

test("Abbott Township's $1,000 EIT override keeps the PA homeowner in the $6,807 federal row", () => {
  assert.equal(column(home, data).localIncome.status, "available");
  const scenario = household(home, {
    wages: [100000],
    tenure: "owner",
    overrides: { annualPropertyBill: 5000, cityEffectivePercentOfGross: 1 },
    entries: { annualMortgageInterest: 35861 },
  });
  const { income, tax } = stateResult(scenario, data);
  assert.equal(tax("federal-income"), 6807);
  assert.equal(tax("city-income"), 1000);
  assert.equal(income.elections.federal, "itemized-income-tax");
  assert.equal(income.estimatedStateLocalIncomeTaxPaid.value, 4140);
  assert.equal(income.federal.allowedSalt, 9140);
  assert.equal(income.federal.taxableIncome, 54999);
});

function setAmount(parameter: Parameter | undefined, value: number) {
  assert.ok(parameter && typeof parameter === "object" && "status" in parameter && parameter.status === "available");
  parameter.value = value;
}

function mutation(name: string, probe: (fixture: typeof data) => void, edit: (fixture: typeof data) => void) {
  test(`PA production mutation fails the ${name} assertion`, () => {
    probe(data);
    const mutated = structuredClone(data);
    edit(mutated);
    assert.throws(() => probe(mutated), assert.AssertionError);
  });
}

function mutateCredit(id: string, key: string, value: number) {
  return (fixture: typeof data) => setAmount(params(column(home, fixture).incomeTax.credits, id)[key], value);
}

mutation("PA-40 flat rate", checkFederalEdge, f =>
  setAmount(params(column(home, f).incomeTax.schedule, "pa-flat-wages").rate, 3.08),
);
mutation("zero standard deduction", checkCompensation, f =>
  setAmount(params(column(home, f).incomeTax.base, "pa-gross-compensation")["standard-deduction"], 1),
);
mutation("zero personal or dependent exemption", checkCompensation, f =>
  setAmount(params(column(home, f).incomeTax.base, "pa-gross-compensation")["personal-dependent-exemption"], 1),
);
mutation(
  "unmarried Schedule SP ceiling",
  f => checkForgivenessBands("single", pa.forgiveness.singleNoChildren, [], f),
  mutateCredit(forgiveness, "unmarried-full-income-cap", 6499),
);
mutation(
  "married Schedule SP ceiling",
  f => checkForgivenessBands("married-filing-jointly", pa.forgiveness.marriedTwoChildren, [6, 8], f),
  mutateCredit(forgiveness, "married-full-income-cap", 13001),
);
mutation(
  "Schedule SP dependent increment",
  f => checkForgivenessBands("head-of-household", pa.forgiveness.unmarriedTwoChildren, [6, 8], f),
  mutateCredit(forgiveness, "per-dependent-child", 9499),
);
mutation(
  "Schedule SP band width",
  f => checkForgivenessBands("single", pa.forgiveness.singleNoChildren, [], f),
  mutateCredit(forgiveness, "phaseout-step", 249),
);
mutation(
  "Schedule SP forgiveness percentage step",
  f => checkForgivenessBands("single", pa.forgiveness.singleNoChildren, [], f),
  mutateCredit(forgiveness, "reduction-per-step", 9),
);
mutation("Working Pennsylvanians share", checkWorkingCredit, mutateCredit(workingCredit, "federal-credit-percent", 9));
mutation("2026 PA-1000 band ceiling", checkRebateBands, f =>
  setAmount(rebateBands(rebateParams(f))[0]["income-through"], 8550),
);
mutation("2026 PA-1000 supplement ceiling", checkRebateBands, f =>
  setAmount(rebateParams(f)["supplement-income-cap"], 32070),
);
mutation(
  "sales rate",
  f => checkMoved("tx-renting-family", f),
  f => setAmount(column(home, f).sales.combinedRate, 6),
);
mutation(
  "gasoline fee",
  f => checkMoved("ny-owner", f),
  f => {
    const gasoline = column(home, f).driving.gasoline;
    assert.equal(gasoline.status, "available");
    setAmount(gasoline.periods[0].rate, pa.gasoline.taxPerGallon);
  },
);
mutation("employee UC rate", checkPayroll, f =>
  setAmount(params(column(home, f).employeePayroll, "pa-employee-unemployment").rate, 0.06),
);
