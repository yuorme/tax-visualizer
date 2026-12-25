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
import type { StateFilingStatus } from "../../../src/us/contracts/values.ts";
import type { JurisdictionData, Parameter, ProgramSet } from "../../../src/us/data/schema.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { calculateFederalSubtraction } from "../../../src/us/engine/state/federal-deduction/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { pilotAmount, pilotFields, pilotPrograms } from "../p4-fed/pilot-parameters.ts";
import references from "../p4-mw/reference-values.json" with { type: "json" };
import { complete as covered, input as creditInput } from "../p6c-mw/helpers.ts";
import households from "../p8b/households.json" with { type: "json" };
import cityGolden from "../p812/mi-city-golden.json" with { type: "json" };
import golden from "./golden-batch3.json" with { type: "json" };
import imports from "./imports-batch3.json" with { type: "json" };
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
const states = ["MI", "MO", "NE"] as const;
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

function bracketRows(params: Record<string, Parameter>, includeBase: boolean) {
  assert.ok(Array.isArray(params.brackets));
  return params.brackets
    .map(pilotFields)
    .map(row => [pilotAmount(row.from), pilotAmount(row.rate), ...(includeBase ? [pilotAmount(row["base-tax"])] : [])]);
}

function source(id: string) {
  return fs.readFileSync(path.join(root, `docs/verification/2026/sources/${id}.txt`), "utf8");
}

function packet(state: State, kind: string) {
  return readPinned(path.join(root, `tests/us/p4-mw/inputs/${state}-${kind}.json`));
}

function stateResult(scenario: ReturnType<typeof household>, data = year) {
  return complete(scenario, { ...data, jurisdictions: [column(scenario.home as Home, data)] });
}

function scheduleTax(home: Home, taxableIncome: number, filingStatus: StateFilingStatus = filing.single, data = year) {
  const facts = creditInput({
    id: "batch-3-schedule",
    jurisdiction: home,
    status: filingStatus === filing.separate ? filing.joint : filingStatus,
    income: taxableIncome,
    taxableIncome,
    tax: 0,
    expected: {},
    net: 0,
  });
  return covered(
    calculateStateSchedule({
      ...facts,
      data: column(home, data),
      base: { ...facts.base, filingStatus },
    }),
  ).scheduleTax;
}

/** The charts use the prior marginal row through its upper bound. */
function chartTax(brackets: number[][], taxable: number) {
  const [from, rate, base] = brackets.findLast(([floor]) => taxable > floor) ?? brackets[0];
  return Math.round(base + (taxable - from) * rate);
}

test("Midwest batch 3 import hashes match the collector files", () => {
  assert.equal(imports.commit, "efff0289f6e0ef995427ae7349f2783f4ba0cbca");
  assert.deepEqual(imports.jurisdictions, states);
  assert.equal(imports.files.length, 85);
  assert.equal(new Set(imports.files.map(file => file.path)).size, imports.files.length);
  const changed: string[] = [];
  for (const file of imports.files) {
    const actual = createHash("sha256")
      .update(fs.readFileSync(path.join(root, file.path)))
      .digest("hex");
    if ("productionSha256" in file) {
      assert.ok(typeof file.change === "string", file.path);
      assert.match(file.change, /^Production review:/, file.path);
      assert.equal(actual, file.productionSha256, file.path);
    } else {
      assert.equal(actual, file.sha256, file.path);
    }
    if (actual !== file.sha256) changed.push(file.path);
  }
  assert.deepEqual(changed, [
    "data/us/2026/midwest/MI.yaml",
    "data/us/2026/midwest/MO.yaml",
    "data/us/2026/midwest/NE.yaml",
    "tests/us/p4-mw/inputs/MI-local-income.json",
  ]);
});

for (const state of states) {
  const home: Home = `US-${state}`;
  for (const [id, baseline] of Object.entries(golden[state])) {
    const expected = structuredClone(baseline);
    if (state === "MI") {
      const city = cityGolden.movedCity[id as keyof typeof cityGolden.movedCity];
      const delta = city - expected.lines["city-income"];
      expected.lines["city-income"] = city;
      expected.payment += delta;
      expected.score += delta;
      expected.netYearlyTax += delta;
      if (expected.elections.federal === "itemized-income-tax") expected.federalTaxable -= delta;
    }
    test(`Midwest batch 3 ${state} production household ${id}`, () => {
      const { bar, income } = complete(withoutHousingClaim(moved(id, home)));
      assert.deepEqual(bar.selectedElections, { status: "complete", value: expected.elections });
      near(income.estimatedStateLocalIncomeTaxPaid.value, expected.payment, "preliminary payment");
      near(income.federal.taxableIncome, expected.federalTaxable, "federal taxable income");
      assert.deepEqual(
        income.stateReturn.bases.map(base => base.taxableIncome),
        expected.stateTaxable,
      );
      assert.deepEqual(
        income.stateReturn.bases.map(base => base.federalTaxSubtraction),
        expected.federalSubtraction,
      );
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

  test(`Midwest batch 3 ${state} publisher packets reproduce production defaults`, () => {
    const data = column(home);
    const { gasoline: _gasoline, ...driving } = data.driving;
    assert.deepEqual(deriveHousing(packet(state, "housing")).housing, data.housing);
    assert.deepEqual(deriveDriving(packet(state, "driving")).driving, driving);
    assert.deepEqual(deriveIrsSpending(packet(state, "irs-spending")).sales.spending, data.sales.spending);
    if (state !== "NE") {
      assert.equal(data.localIncome.status, "available");
      const { residentCityReturns, ...benchmark } = data.localIncome;
      assert.deepEqual(deriveLocalIncome(packet(state, "local-income")).localIncome, benchmark);
      if (state === "MI") {
        assert.ok(residentCityReturns);
        assert.deepEqual(
          Object.fromEntries(
            Object.entries(residentCityReturns.cities).map(([id, city]) => [
              id.slice(3),
              [city.rateFraction, city.exemptionDollars],
            ]),
          ),
          references.MI.cityRatesAndExemptions,
        );
      }
    }
  });
}

const miSingle = (wages: number, data = year) =>
  stateResult(household("US-MI", { wages: [wages], entries: { monthlyQualifyingRent: 0 } }), data);

function miOwner(wages: number, bill: number, homeValue = 300000, data = year) {
  return stateResult(
    household("US-MI", {
      wages: [wages],
      tenure: "owner",
      entries: { homeValue },
      overrides: { annualPropertyBill: bill },
    }),
    data,
  );
}

test("MI personal and dependent exemptions and whole-dollar MI-1040 line 17", () => {
  const { brackets, source: id, topWageRatePercent, scheduleCalculation, personalExemption } = references.MI;
  const state = column("US-MI");
  const base = program(state.incomeTax.base, "mi-base");
  const schedule = program(state.incomeTax.schedule, "mi-schedule");
  assert.ok(schedule.evidence.sources.includes(id));
  assert.match(source("p414-mi-return-rounding"), /Report all amounts in whole dollars/);
  assert.deepEqual(bracketRows(schedule.params, false), brackets);
  near(brackets[0][1] * 100, topWageRatePercent, "published rate");
  assert.equal(pilotAmount(base.params["personal-exemption"]), personalExemption);
  assert.equal(pilotAmount(base.params["dependent-exemption"]), personalExemption);
  assert.equal(miSingle(scheduleCalculation.taxable + personalExemption).line("mi-schedule"), scheduleCalculation.tax);
  for (const [wages, taxable, tax] of [
    [5899, 0, 0],
    [5900, 0, 0],
    [5901, 1, 0],
    [5911, 11, 0],
    [5912, 12, 1],
  ]) {
    const result = miSingle(wages);
    assert.equal(result.income.stateReturn.bases[0].taxableIncome, taxable);
    assert.equal(result.line("mi-schedule"), tax);
  }
  for (const wages of [17699, 17700, 17701]) {
    const result = stateResult(
      household("US-MI", {
        status: filing.joint,
        wages: [10000, wages - 10000],
        dependents: [child(8)],
      }),
    );
    assert.equal(result.income.stateReturn.bases[0].exemptions, 17700);
    assert.equal(result.income.stateReturn.bases[0].taxableIncome, Math.max(0, wages - 17700));
  }
});

test("MI refundable EITC is 30% of the federal credit", () => {
  const result = stateResult(
    household("US-MI", { wages: [20000], dependents: [child(8)], entries: { monthlyQualifyingRent: 0 } }),
  );
  assert.equal(result.income.federal.earnedIncomeCredit, 4427);
  assert.equal(result.credit("mi-eitc"), 1328);
  assert.equal(result.tax("state-income"), -979);
  assert.equal(miSingle(75000).credit("mi-eitc"), 0);
  assert.equal(pilotAmount(program(column("US-MI").incomeTax.credits, "mi-eitc").params.rate), references.MI.eitcShare);
});

test("MI homestead credit has an inclusive taxable-value ceiling, contribution floor and cap", () => {
  for (const [value, expected] of [
    [339599, 1900],
    [339600, 1900],
    [339601, 0],
  ]) {
    assert.equal(miOwner(30000, 6000, value).credit("mi-homestead-credit"), expected);
  }
  for (const [bill, expected] of [
    [959, 0],
    [960, 0],
    [961, 1],
    [4125, 1899],
    [4126, 1900],
    [4127, 1900],
  ]) {
    assert.equal(miOwner(30000, bill).credit("mi-homestead-credit"), expected);
  }
  const refund = miOwner(30000, 6000);
  assert.equal(refund.tax("state-income"), -876);
  for (const [rent, expected] of [
    [347, 0],
    [348, 0],
    [349, 2],
    [1000, 1080],
  ]) {
    const result = stateResult(household("US-MI", { wages: [30000], entries: { monthlyQualifyingRent: rent } }));
    assert.equal(result.credit("mi-homestead-credit"), expected);
  }
});

test("MI homestead refund preserves income-tax SALT for an owner who files the claim the next year", () => {
  const owner = stateResult(
    household("US-MI", {
      wages: [65000],
      tenure: "owner",
      entries: { homeValue: 300000, annualMortgageInterest: 15000 },
      overrides: { annualPropertyBill: 6000, cityEffectivePercentOfGross: 0 },
    }),
  );
  assert.equal(owner.line("mi-schedule"), 2512);
  assert.equal(owner.credit("mi-homestead-credit"), 1710);
  assert.equal(owner.income.elections.federal, "itemized-income-tax");
  assert.equal(owner.income.estimatedStateLocalIncomeTaxPaid.value, 2512);
  assert.equal(owner.income.federal.taxableIncome, 41488);
  assert.equal(owner.tax("federal-income"), 4729);
  assert.equal(owner.tax("state-income"), 802);
  // The next-year recovery of property taxes leaves both paid taxes in current-year Schedule A.
  const filingYearBase = 65000 - 15000 - 6000 - 2512;
  const midpoint = Math.floor(filingYearBase / 50) * 50 + 25;
  assert.equal(filingYearBase, 41488);
  assert.equal(1240 + (midpoint - 12400) * 0.12, 4729);
});

test("MI homestead phase-out removes 10 percentage points for every commenced $1,000", () => {
  assert.equal(miOwner(64099, 6000).credit("mi-homestead-credit"), 1900);
  for (let step = 0; step <= 9; step++) {
    const boundary = 64100 + 1000 * step;
    assert.equal(miOwner(boundary, 6000).credit("mi-homestead-credit"), 1900 - step * 190);
    assert.equal(miOwner(boundary + 1, 6000).credit("mi-homestead-credit"), 1710 - step * 190);
  }
  assert.equal(miOwner(74100, 6000).credit("mi-homestead-credit"), 0);
});

const miCityRates = references.MI.cityRatesAndExemptions;
const miCityRate = 0.24644940799084983;

test("MI city benchmarks cover all 24 levies, including five whole-dollar worksheets", () => {
  const roundingSources = {
    "battle-creek": "p607-mi-battle-creek-whole-dollars",
    "benton-harbor": "p607-mi-benton-harbor-return",
    detroit: "p607-mi-detroit-return",
    saginaw: "p4-mw-mi-city-saginaw",
    springfield: "p607-mi-springfield-return",
  };
  const cities = miCityRates;
  const input = localInput.parse(packet("MI", "local-income"));
  assert.equal(input.levies.length, Object.keys(cities).length);
  assert.equal(new Set(input.levies.map(levy => levy.id)).size, Object.keys(cities).length);
  for (const levy of input.levies) {
    const key = levy.id.slice(3) as keyof typeof cities;
    const [rate, exemption] = cities[key];
    const statutoryBase = 75000 - exemption;
    const rawTax = statutoryBase * rate;
    if (key in roundingSources) {
      assert.equal(levy.calculation.kind, "worksheet", levy.id);
      assert.equal(levy.source, roundingSources[key as keyof typeof roundingSources]);
      assert.equal(levy.calculation.taxForEffectivePeriod, Math.round(rawTax), levy.id);
      assert.match(
        source(levy.source),
        /round(?:ed)?(?: all figures)? to (?:the\s+)?nearest\s+dollar|whole\s+dollars/i,
      );
    } else {
      assert.equal(levy.calculation.kind, "schedule", levy.id);
      assert.deepEqual(levy.calculation.brackets, [{ from: 0, rateFraction: rate }], levy.id);
      assert.equal(levy.calculation.baseAtBenchmark, statutoryBase, levy.id);
      near(rawTax, Math.round(rawTax), levy.id);
    }
    for (const wages of [exemption - 1, exemption, exemption + 1]) {
      // The packet gives a one-worker benchmark. The statutory annual base has an exemption floor.
      near(Math.max(0, wages - exemption) * rate, wages > exemption ? rate : 0, levy.id);
    }
  }
  assert.match(source("p414-mi-detroit"), /residents is 2\.4%/);
  assert.match(source("p414-mi-detroit"), /Each exemption is valued at \$600\.00/);
  const basic = miSingle(75000);
  near(basic.tax("city-income"), 184.83705599313737, "MI weighted city proxy");
  assert.equal(basic.tax("county-income"), 0);
  const override = stateResult(household("US-MI", { wages: [75000], overrides: { cityEffectivePercentOfGross: 2.4 } }));
  assert.equal(override.tax("city-income"), 1800);
  assert.equal(Math.round((75000 - 600) * 0.024), 1786, "Detroit statutory comparison");
});

test("MI city rounding moves the owner's federal Schedule A payment across $75,000 taxable", () => {
  const owner = household("US-MI", {
    wages: [98022],
    tenure: "owner",
    entries: { homeValue: 400000, annualMortgageInterest: 16865 },
    overrides: { annualPropertyBill: 2000 },
  });
  const actual = stateResult(owner);
  assert.equal(actual.income.elections.federal, "itemized-income-tax");
  near(actual.tax("city-income"), 241.9768648949771, "filed city returns");
  near(actual.income.estimatedStateLocalIncomeTaxPaid.value, 4156.976864894977, "Schedule A payment");
  near(actual.income.federal.taxableIncome, 75000.02313510502, "federal taxable");
  assert.equal(actual.tax("federal-income"), 11218);

  // At the same wages an unrounded resident schedule would pay $242.001514.
  assert.ok(owner.homeOverrides);
  owner.homeOverrides.cityEffectivePercentOfGross = (242.00151354518 * 100) / 98022;
  const raw = stateResult(owner);
  near(raw.tax("city-income"), 242.00151354518, "unrounded city payment");
  near(raw.income.federal.taxableIncome, 74999.99848645482, "unrounded federal taxable");
  assert.equal(raw.tax("federal-income"), 11207);
});

test("MI farmland worksheet limits the combined credits to the qualifying property tax", () => {
  const id = "mi-farmland-preservation";
  const params = program(column("US-MI").incomeTax.credits, id).params;
  assert.match(String(params["combined-credit-cap"]), /lines 7 and 15–20/);
  assert.match(source("p4-mw-mi-guide"), /Total Property Tax Credits\. Add lines 15 and 16/);
  assert.equal(miOwner(10000, 3000, 100000).credit(id), 0);
  for (const { agreement, other, credit } of golden.ruleProbes.farmland) {
    const owner = stateResult(
      household("US-MI", {
        wages: [10000],
        tenure: "owner",
        entries: { homeValue: 100000 },
        overrides: { annualPropertyBill: 3000, miFarmland: { agreementTax: agreement, otherEligibleTax: other } },
      }),
    );
    assert.equal(owner.credit("mi-homestead-credit"), 1608);
    assert.equal(owner.credit(id), credit);
  }
});

test("MI farmland worksheet excludes eligible unoccupied land from the homestead value screen", () => {
  // Total taxable value $200,000, of which $100,000 is eligible unoccupied agricultural land.
  const claim = (netAssessment: number) =>
    stateResult(
      household("US-MI", {
        tenure: "owner",
        wages: [10000],
        entries: { homeValue: 400000 },
        overrides: {
          annualPropertyBill: 3000,
          miFarmland: { agreementTax: 3000, otherEligibleTax: 0 },
          miHomesteadTaxableValueExcludingFarmland: netAssessment,
        },
      }),
    );
  for (const value of [0, 100000, 169800]) {
    const result = claim(value);
    const { homestead, farmland, combined } = golden.ruleProbes.farmAssessment;
    assert.equal(result.credit("mi-homestead-credit"), homestead);
    assert.equal(result.credit("mi-farmland-preservation"), farmland);
    assert.equal(result.credit("mi-homestead-credit") + result.credit("mi-farmland-preservation"), combined);
  }
  const above = claim(169801);
  assert.equal(above.credit("mi-homestead-credit"), 0);
  assert.equal(above.credit("mi-farmland-preservation"), 2650);
});

test("MI farmland worksheet rounds the half-dollar contribution on line 14", () => {
  const result = stateResult(
    household("US-MI", {
      tenure: "owner",
      wages: [10100],
      entries: { homeValue: 100000 },
      overrides: { annualPropertyBill: 3000, miFarmland: { agreementTax: 1600, otherEligibleTax: 1400 } },
    }),
  );
  assert.equal(result.credit("mi-homestead-credit"), 1606);
  assert.equal(result.credit("mi-farmland-preservation"), golden.ruleProbes.farmlandHalfDollar);
});

test("MI estimates home heating limits under the three statutory index rules", () => {
  const params = program(column("US-MI").incomeTax.credits, "mi-home-heating").params;
  const estimates = references.MI.homeHeating;
  assert.equal(params.refundable, true);
  for (const [name, expected] of [
    ["standard-allowances", estimates.allowances],
    ["standard-income-ceilings", estimates.standardCeilings],
    ["alternative-income-ceilings", estimates.alternativeCeilings],
  ] as const) {
    const rows = params[name];
    assert.ok(Array.isArray(rows));
    assert.deepEqual(rows.map(pilotAmount), expected);
  }
  assert.equal(pilotAmount(params["alternative-heating-cost-cap"]), estimates.heatingCap);
  assert.equal(pilotAmount(params["additional-exemption-allowance"]), 219);
  assert.equal(pilotAmount(params["additional-exemption-income"]), 6248);
  assert.match(source("p607-mi-heating-law"), /110% of the federal\s+poverty income standards/);
  assert.match(source("p607-mi-heating-law"), /Consumer Price Index for household energy/);

  const { standard, alternative, includedInRent } = golden.ruleProbes.heating;
  const heating = (income: number, cost: number, exemptions = 1) =>
    stateResult(
      household("US-MI", {
        wages: [income],
        entries: { monthlyQualifyingRent: 0 },
        dependents: Array.from({ length: Math.max(0, exemptions - 1) }, (_, i) => child(i + 1)),
        overrides: { miHomeHeating: { billing: "separate", billedCosts: cost, exemptions } },
      }),
    );
  assert.equal(miSingle(10000).credit("mi-home-heating"), 0);
  const standardClaim = heating(10000, 0);
  assert.equal(standardClaim.credit("mi-home-heating"), standard);
  assert.equal(standardClaim.line("incomeTaxAfterCredits"), miSingle(10000).line("incomeTaxAfterCredits"));
  assert.equal(heating(10000, 5000).credit("mi-home-heating"), alternative);
  const included = stateResult(
    household("US-MI", {
      wages: [10000],
      overrides: { miHomeHeating: { billing: "included-in-rent", exemptions: 1 } },
    }),
  );
  assert.equal(included.credit("mi-home-heating"), includedInRent);
  for (const [n, ceiling] of estimates.alternativeCeilings.entries()) {
    const count = n + 1;
    const expected = Math.round(Math.round((4005 - Math.round(ceiling * 0.11)) * 0.7) * 0.6);
    assert.equal(heating(ceiling, 4005, count).credit("mi-home-heating"), expected);
    assert.equal(
      heating(ceiling + 1, 4005, count).credit("mi-home-heating"),
      Math.max(0, Math.round((estimates.allowances[n] - Math.round((ceiling + 1) * 0.035)) * 0.6)),
    );
  }
  assert.equal(heating(10000, 0, 7).credit("mi-home-heating"), 947);
  assert.equal(heating(55062, 0, 7).credit("mi-home-heating"), 1);
  assert.equal(heating(55063, 0, 7).credit("mi-home-heating"), 0);
  assert.equal(heating(17557, 0).credit("mi-home-heating"), 1);
  assert.equal(heating(17558, 0).credit("mi-home-heating"), 0);
  assert.equal(heating(0, 0, 0).credit("mi-home-heating"), 369);
  // Line 43 is $10.50, entered as $11 before the final 60% gives $7.
  assert.equal(heating(18000, 1995).credit("mi-home-heating"), 7);
});

test("MI pins the state tax difference for a qualifying permanently disabled dependent", () => {
  const params = program(column("US-MI").incomeTax.base, "mi-base").params;
  const special = pilotAmount(params["special-personal-exemption"]);
  assert.equal(special, references.MI.specialDependentExemption);
  assert.match(source("p607-mi-special-exemption"), /totally and permanently disabled/);
  const actual = stateResult(
    household("US-MI", {
      status: filing.head,
      wages: [75000],
      dependents: [child(8, { permanentlyDisabled: true, miDisabilityExemptionClaimed: true })],
    }),
  );
  assert.equal(actual.income.stateReturn.bases[0].taxableIncome, golden.ruleProbes.disabledDependent.taxable);
  assert.equal(actual.tax("state-income"), golden.ruleProbes.disabledDependent.tax);
  const statutoryTax = Math.round((63200 - special) * 0.0425);
  assert.equal(statutoryTax, 2537);
  assert.equal(2686 - statutoryTax, 149);
  const older = household("US-MI", {
    status: filing.head,
    wages: [75000],
    dependents: [child(66, { permanentlyDisabled: true })],
  });
  assert.equal(stateResult(older).line("mi-schedule"), 2686);
  const dependent = older.filingUnit.dependents[0];
  dependent.miDisabilityExemptionClaimed = true;
  assert.equal(stateResult(older).line("mi-schedule"), 2537);
  dependent.miDisabilityExemptionClaimed = false;
  assert.equal(stateResult(older).line("mi-schedule"), 2686);
  dependent.age++;
  dependent.miDisabilityExemptionClaimed = true;
  assert.equal(stateResult(older).line("mi-schedule"), 2686);
  dependent.age = 8;
  dependent.otherDependentCreditEligible = false;
  assert.equal(stateResult(older).income.stateReturn.bases[0].exemptions, 5900);
});

test("MI dependent claiming line 9b on their own return leaves the parent's exemption unclaimed", () => {
  const scenario = household("US-MI", {
    status: filing.head,
    wages: [75000],
    dependents: [child(25, { permanentlyDisabled: true })],
  });
  const expected = golden.ruleProbes.disabledDependent;
  for (const claimed of [undefined, false, true]) {
    if (claimed !== undefined) scenario.filingUnit.dependents[0].miDisabilityExemptionClaimed = claimed;
    const result = stateResult(scenario);
    assert.equal(
      result.income.stateReturn.bases[0].taxableIncome,
      claimed ? expected.taxable : expected.unclaimedTaxable,
    );
    assert.equal(result.tax("state-income"), claimed ? expected.tax : expected.unclaimedTax);
  }
});

test("MO publishes a spouse-specific chart with an inclusive upper bound on each band", () => {
  const { brackets, source: id, scheduleCalculations, topWageRatePercent } = references.MO;
  const schedule = program(column("US-MO").incomeTax.schedule, "mo-schedule");
  assert.ok(schedule.evidence.sources.includes(id));
  assert.deepEqual(bracketRows(schedule.params, true), brackets);
  near((brackets.at(-1)?.[1] ?? 0) * 100, topWageRatePercent, "published rate");
  for (const [boundary] of brackets.slice(1)) {
    for (const taxable of [boundary - 1, boundary, boundary + 1]) {
      assert.equal(scheduleTax("US-MO", taxable), chartTax(brackets, taxable), `MO taxable ${taxable}`);
    }
  }
  for (const { taxable, tax } of scheduleCalculations) assert.equal(scheduleTax("US-MO", taxable), tax);
  assert.match(source(id), /whole dollar to enter on\s+Line 10 would be \$60/);
  assert.match(source(id), /enter on Line 10 would be \$398/);
});

function deductionRows(home: Home, id: string, data = year) {
  const params = program(column(home, data).incomeTax.base, id).params;
  return Object.fromEntries(
    Object.entries(pilotFields(params["standard-deduction"])).map(([status, amount]) => [status, pilotAmount(amount)]),
  );
}

test("MO standard deductions, head-of-household exemption and combined filing", () => {
  assert.deepEqual(deductionRows("US-MO", "mo-base"), references.MO.standardDeductions);
  for (const status of [filing.single, filing.head, filing.joint]) {
    const standard = references.MO.standardDeductions[status];
    for (const wages of [standard - 1, standard, standard + 1]) {
      const result = stateResult(
        household("US-MO", {
          status,
          wages: status === filing.joint ? [16000, wages - 16000] : [wages],
          dependents: status === filing.head ? [child(8)] : [],
        }),
      );
      const bases = result.income.stateReturn.bases;
      assert.equal(bases.length, status === filing.joint ? 2 : 1);
      assert.equal(
        bases.reduce((sum, base) => sum + base.deduction, 0),
        standard,
      );
      assert.equal(bases[0].exemptions, status === filing.head ? references.MO.headOfHouseholdExemption : 0);
      const expected = status === filing.head || wages <= standard ? 0 : 1;
      assert.deepEqual(
        bases.map(base => base.taxableIncome),
        status === filing.joint ? [expected, expected] : [expected],
      );
    }
  }
});

test("MO federal tax deduction tests the inclusive AGI bands and Working Family credit liability cap", () => {
  for (const [boundary, rate, nextRate] of [
    [25000, 0.35, 0.25],
    [50000, 0.25, 0.15],
    [100000, 0.15, 0.05],
    [125000, 0.05, 0],
  ]) {
    for (const wages of [boundary - 1, boundary, boundary + 1]) {
      const result = stateResult(household("US-MO", { wages: [wages] }));
      const expected = Math.round(result.income.federal.netIncomeTax * (wages <= boundary ? rate : nextRate));
      assert.equal(result.income.stateReturn.bases[0].federalTaxSubtraction, expected);
    }
  }
  const family = stateResult(household("US-MO", { wages: [20000], dependents: [child(8)] }));
  assert.equal(family.income.federal.earnedIncomeCredit, 4427);
  assert.equal(family.line("credit:mo-working-family:entitlement"), 885);
  assert.equal(family.credit("mo-working-family"), 57);
  assert.equal(family.tax("state-income"), 0);
});

test("MO joint Working Family Tax Credit needs both spouse columns before the household can rank", () => {
  const scenario = household("US-MO", {
    status: filing.joint,
    wages: [42000, 5000],
    dependents: [child(8), child(10)],
  });
  const actual = stateResult(scenario);
  const expected = golden.ruleProbes.workingFamily;
  assert.equal(actual.bar.tax.eligibleForRanking, true);
  assert.equal(actual.income.federal.earnedIncomeCredit, 3975);
  assert.deepEqual(
    actual.income.stateTaxes.map(unit => unit.taxBeforeCredits),
    expected.taxBefore,
  );
  assert.equal(
    actual.income.stateTaxes.reduce((sum, unit) => sum + unit.returnLines["credit:mo-working-family:entitlement"], 0),
    expected.entitlement,
  );
  assert.equal(actual.credit("mo-working-family"), expected.credit);
  assert.equal(actual.tax("state-income"), expected.net);
  scenario.filingUnit.adults.reverse();
  assert.equal(stateResult(scenario).credit("mo-working-family"), expected.credit);
  for (const adult of scenario.filingUnit.adults) adult.grossAnnualWages = 30000;
  const partial = stateResult(scenario);
  assert.equal(partial.income.federal.earnedIncomeCredit, 1237);
  assert.equal(partial.credit("mo-working-family"), 247);
  assert.equal(partial.tax("state-income"), 699);
});

test("MO deducts the refundable American Opportunity Credit on line 29 and excludes line 28", () => {
  const state = column("US-MO");
  const params = program(state.incomeTax.federalSubtraction, "mo-federal-deduction").params;
  assert.match(String(params["federal-liability"]), /line 29\s*\(refundable American Opportunity Credit\)/);
  assert.match(source("p4-mw-mo-book"), /Line 27a and\s+29/);
  const fixture = creditInput({
    id: "batch-3-mo-line-29",
    jurisdiction: "US-MO",
    income: 75000,
    tax: 0,
    federalTax: 8000,
    expected: {},
    net: 0,
  });
  assert.equal(fixture.federal.pass, "final");
  const federal = fixture.federal.lines;
  const deduction = (lines: typeof federal) =>
    calculateFederalSubtraction({ ...fixture, data: state, pass: "final", federal: lines });
  const expected = golden.ruleProbes.federalDeduction;
  assert.equal(covered(deduction(federal)), expected.withoutLine29);
  const line29 = {
    ...federal,
    otherRefundableCredits: 1000,
    additionalLines: { refundableAmericanOpportunityCredit: 1000 },
  };
  assert.equal(covered(deduction(line29)), expected.withLine29);
  assert.equal(covered(deduction({ ...line29, additionalChildTaxCredit: 1000 })), expected.withLine29);
  assert.equal(deduction({ ...line29, otherRefundableCredits: 1500 }).status, "incomplete");
  const scenario = household("US-MO", { wages: [75000] });
  const original = stateResult(scenario);
  scenario.filingUnit.refundableAmericanOpportunityCredit = 1000;
  const withCredit = stateResult(scenario);
  assert.equal(withCredit.income.federal.netIncomeTax, original.income.federal.netIncomeTax - 1000);
  assert.equal(
    withCredit.income.stateReturn.bases[0].federalTaxSubtraction,
    original.income.stateReturn.bases[0].federalTaxSubtraction - 150,
  );
  assert.equal(withCredit.tax("state-income"), Number(original.tax("state-income")) + 7);
});

test("MO Form 8863 nonrefundable and refundable amounts reach the correct federal lines", () => {
  const scenario = household("US-MO", { wages: [75000] });
  scenario.filingUnit.refundableAmericanOpportunityCredit = 1000;
  scenario.filingUnit.nonrefundableEducationCredit = 1500;
  const result = stateResult(scenario);
  const federal = result.income.federal;
  const expected = golden.ruleProbes.educationReturn;
  assert.equal(federal.taxBeforeCredits - federal.nonrefundableCredits, expected.line22);
  assert.equal(federal.otherRefundableCredits, 1000);
  assert.equal(federal.netIncomeTax, expected.netFederal);
  assert.equal(result.income.stateReturn.bases[0].federalTaxSubtraction, expected.deduction);
  assert.equal(result.tax("state-income"), expected.stateTax);
});

test("MO Form 8863 consumes federal liability before the saver and child credits", () => {
  const scenario = household("US-MO", { wages: [20000], dependents: [child(8)] });
  scenario.filingUnit.adults[0].roth401kAnnual = 1000;
  scenario.filingUnit.nonrefundableEducationCredit = 300;
  const federal = stateResult(scenario).income.federal;
  assert.equal(federal.taxBeforeCredits, 393);
  assert.equal(federal.additionalLines.saversCredit, 93);
  assert.equal(federal.childTaxCredit, 0);
  assert.equal(federal.nonrefundableCredits, 393);
  scenario.filingUnit.nonrefundableEducationCredit = 500;
  const capped = stateResult(scenario).income.federal;
  assert.equal(capped.additionalLines.saversCredit, 0);
  assert.equal(capped.nonrefundableCredits, 393);
});

test("MO accessibility renovation credits expire for new expenses and adoption uses the preceding July", () => {
  const state = column("US-MO");
  const accessibility = program(state.incomeTax.credits, "mo-disabled-access-deferred");
  assert.match(source("p607-mo-accessibility-law"), /expire December 31, 2025/);
  assert.match(String(accessibility.params.eligibility), /preserves redemption/);
  assert.equal(Math.min(2500, pilotAmount(accessibility.params["maximum-new-credit"])), 0);
  assert.equal(stateResult(household("US-MO", { wages: [20000] })).credit(accessibility.id), 0);

  const adoption = program(state.incomeTax.credits, "mo-adoption-deferred").params;
  assert.match(source("p607-mo-adoption-rule"), /preceding July/);
  const cpi = source("p607-bls-all-items");
  assert.match(cpi, /2024-07 \| 314\.540/);
  assert.match(cpi, /2025-07 \| 323\.048/);
  assert.equal(pilotAmount(adoption["maximum-per-child"]), 10903);
  assert.equal(Math.round((10616 * 323.048) / 314.54), 10903);
});

test("MO Kansas City and St. Louis tax covered earnings at 1% with no general exemption", () => {
  const input = localInput.parse(packet("MO", "local-income"));
  const cities = references.MO.cityRates;
  assert.equal(input.levies.length, Object.keys(cities).length);
  const seen = new Set<string>();
  for (const levy of input.levies) {
    const city = levy.id.slice(3) as keyof typeof cities;
    seen.add(city);
    assert.equal(levy.statutoryBase.kind, "local-taxable-income");
    assert.equal(levy.calculation.kind, "schedule");
    assert.deepEqual(levy.calculation.brackets, [{ from: 0, rateFraction: cities[city] }]);
    assert.equal(levy.calculation.baseAtBenchmark, 75000);
    for (const wages of [0, 100, 75000]) {
      const result = stateResult(household("US-MO", { wages: [wages], overrides: { cityEffectivePercentOfGross: 1 } }));
      assert.equal(result.tax("city-income"), wages * cities[city]);
    }
  }
  assert.deepEqual([...seen].sort(), Object.keys(cities).sort());
  near(
    stateResult(household("US-MO", { wages: [75000] })).tax("city-income"),
    95.6094537935403,
    "MO weighted city proxy",
  );
});

function moCircuitBreaker(data = year) {
  return program(column("US-MO", data).housingCredits, "mo-property-relief-deferred").params;
}

test("MO statutory circuit-breaker boundaries are collected and an eligible owner receives the 2026 award", () => {
  const params = moCircuitBreaker();
  const ref = references.MO.propertyCredit;
  assert.equal(
    program(column("US-MO").housingCredits, "mo-property-relief-deferred").program,
    "mo-property-tax-credit-v1",
  );
  assert.equal(pilotAmount(params["senior-age"]), 65);
  assert.equal(pilotAmount(params["surviving-spouse-minimum-age"]), 60);
  assert.equal(pilotAmount(params["rent-equivalent-fraction"]), 0.2);
  assert.equal(pilotAmount(params["joint-full-year-owner-income-exemption"]), 5800);
  assert.equal(pilotAmount(params["joint-other-income-exemption"]), 2800);
  for (const [key, limit] of [
    ["single-owner-income-ceiling", ref.ownerSingleThrough],
    ["single-other-income-ceiling", ref.renterSingleThrough],
    ["joint-owner-income-ceiling", ref.ownerJointThrough],
    ["joint-other-income-ceiling", ref.renterJointThrough],
  ] as const) {
    assert.deepEqual(
      [limit - 1, limit, limit + 1].map(income => income <= pilotAmount(params[key])),
      [true, true, false],
      key,
    );
  }
  for (const [key, cap] of [
    ["owner-maximum", ref.ownerMaximum],
    ["renter-maximum", ref.renterMaximum],
  ] as const) {
    assert.deepEqual(
      [cap - 1, cap, cap + 1].map(paid => Math.min(paid, pilotAmount(params[key]))),
      [cap - 1, cap, cap],
      key,
    );
  }
  const base = pilotAmount(params["minimum-base-income"]);
  const step = pilotAmount(params["income-step"]);
  const rate = pilotAmount(params["income-rate-step"]);
  const maximum = pilotAmount(params["maximum-income-rate"]);
  assert.deepEqual([base, step, rate, maximum], [ref.minimumBase, ref.incomeStep, ref.stepRate, ref.maximumRate]);
  assert.equal(pilotAmount(params["property-tax-step"]), ref.taxStep);
  const reductionRate = (income: number) => Math.min(maximum, Math.ceil(Math.max(0, income - base) / step) * rate);
  assert.deepEqual(
    [14299, 14300, 14301, 14795, 14796, 29645, 29646, 30140, 30141].map(reductionRate),
    [0, 0, 0.000625, 0.000625, 0.00125, 0.019375, 0.02, 0.02, 0.02],
  );
  const owner = (adultAge: number) =>
    household("US-MO", {
      wages: [14000],
      adultAge,
      tenure: "owner",
      overrides: { annualPropertyBill: 1550 },
    });
  assert.equal(stateResult(owner(64)).credit("mo-property-relief-deferred"), 0);
  const senior = stateResult(owner(65));
  assert.equal(senior.credit("mo-property-relief-deferred"), 1550);
  // $1,071 employee FICA plus the population-weighted local earnings tax on $14,000.
  near(senior.bar.tax.netYearlyTax, 1071 + 14000 * (95.6094537935403 / 75000), "signed owner total");
  assert.match(String(params.qualification), /100% service-connected disability/);
  assert.doesNotMatch(String(params.qualification), /137\.106/);
  assert.match(source("p4-mw-r1-mo-property-law"), /midpoints of each increment/);
});

test("NE publishes all four electronic schedule columns and the optional paper worksheet", () => {
  const state = column("US-NE");
  const ref = references.NE;
  assert.match(source("p4-mw-ne-return"), /Paper filers may use the Nebraska Tax Table/);
  for (const status of Object.values(filing)) {
    const entry = program(state.incomeTax.schedule, `ne-schedule-${status}`);
    assert.ok(entry.evidence.sources.includes(ref.source));
    const brackets = ref.brackets[status];
    assert.deepEqual(bracketRows(entry.params, true), brackets);
    near(brackets[3][1] * 100, ref.topWageRatePercent, "published rate");
    for (const [boundary] of brackets.slice(1)) {
      for (const taxable of [boundary - 1, boundary, boundary + 1]) {
        assert.equal(
          scheduleTax("US-NE", taxable, status),
          chartTax(brackets, taxable),
          `NE ${status} taxable ${taxable}`,
        );
      }
    }
  }
  const { top, width, topRowSingleTax, singleOverflowBaseTax } = ref.paperTable;
  const params = program(state.incomeTax.schedule, "ne-schedule-single").params;
  assert.equal(pilotAmount(params["paper-table-through"]), top);
  assert.equal(pilotAmount(params["paper-table-band-width"]), width);
  assert.equal(pilotAmount(params["paper-table-overflow-base-tax"]), singleOverflowBaseTax);
  assert.match(source("p414-ne-paper-table"), /79760 79860 \$3,330/);
  assert.equal(topRowSingleTax, 3330);
  assert.deepEqual(
    [top - 1, top, top + 1].map(income => scheduleTax("US-NE", income)),
    [3333, 3333, 3333],
  );
});

test("NE standard deductions, personal exemption credit, and refundable federal match", () => {
  assert.deepEqual(deductionRows("US-NE", "ne-base"), references.NE.standardDeductions);
  for (const status of [filing.single, filing.head, filing.joint]) {
    const standard = references.NE.standardDeductions[status];
    for (const wages of [standard - 1, standard, standard + 1]) {
      const result = stateResult(
        household("US-NE", {
          status,
          wages: status === filing.joint ? [8000, wages - 8000] : [wages],
          dependents: status === filing.head ? [child(8)] : [],
        }),
      );
      assert.equal(result.income.stateReturn.bases[0].taxableIncome, Math.max(0, wages - standard));
    }
  }
  assert.equal(
    pilotAmount(program(column("US-NE").incomeTax.credits, "ne-personal-credit").params["per-person"]),
    references.NE.personalCredit,
  );
  for (const [status, wages, dependents, expected] of [
    [filing.single, [50000], [], 176],
    [filing.single, [50000], [child(20)], 352],
    [filing.joint, [40000, 40000], [child(8)], 528],
  ] as const) {
    const result = stateResult(household("US-NE", { status, wages: [...wages], dependents: [...dependents] }));
    assert.equal(result.credit("ne-personal-credit"), expected);
  }
  const family = stateResult(household("US-NE", { wages: [20000], dependents: [child(8)] }));
  assert.equal(family.line("credit:ne-personal-credit:entitlement"), 352);
  assert.equal(family.credit("ne-personal-credit"), 348);
  assert.equal(family.income.federal.earnedIncomeCredit, 4427);
  assert.equal(family.credit("ne-eitc"), 443);
  assert.equal(family.tax("state-income"), -443);
  assert.equal(pilotAmount(program(column("US-NE").incomeTax.credits, "ne-eitc").params.rate), references.NE.eitcShare);
});

function neLiabilityCap(additions: number, data = year) {
  const facts = creditInput({
    id: "batch-3-ne-cap",
    jurisdiction: "US-NE",
    income: 40000,
    additions,
    tax: 1000,
    federalTax: 300,
    federalEitc: 1000,
    expected: {},
    net: 0,
  });
  facts.jurisdictionInputs.nePtcQualifiedPaid = {
    status: "available",
    unit: "USD/year",
    origin: "User-entered",
    estimated: false,
    value: 0,
  };
  const result = createStateCreditCalculator({ federalData: year.federal })({ ...facts, data: column("US-NE", data) });
  return covered(result);
}

test("NE liability cap applies below $5,000 net additions before refundable EITC", () => {
  for (const additions of [4999, 5000, 5001]) {
    const result = neLiabilityCap(additions);
    assert.equal(result.returnLines["credit:ne-federal-liability-cap:applied"], additions < 5000 ? 524 : 0);
    assert.equal(result.netIncomeTax, additions < 5000 ? 200 : 724);
  }
  function verify(data: typeof year) {
    const result = neLiabilityCap(4999, data);
    const cap = result.nonrefundableCredits.find(credit => credit.programId === "ne-federal-liability-cap");
    assert.deepEqual([cap?.amount, cap?.refundable], [524, false], "NE liability cap classification");
    const eitc = result.refundableCredits.find(credit => credit.programId === "ne-eitc");
    assert.deepEqual([eitc?.amount, eitc?.refundable], [100, true]);
  }
  verify(year);
  const refundableCap = withProgram("US-NE", credits, "ne-federal-liability-cap", entry => {
    entry.params.refundable = true;
  });
  assert.throws(() => verify(refundableCap), { name: "AssertionError", message: /NE liability cap classification/ });
});

test("NE publishes all five 2026 School Readiness staff amounts", () => {
  const staff = program(column("US-NE").incomeTax.credits, "ne-school-readiness-staff");
  assert.equal(staff.evidence.estimated, false);
  assert.equal(staff.params.refundable, true);
  const levels = staff.params["per-classification"];
  assert.ok(Array.isArray(levels));
  assert.deepEqual(levels.map(pilotAmount), references.NE.schoolReadinessStaff);
  const table = source("p607-ne-readiness");
  for (const amount of references.NE.schoolReadinessStaff) assert.ok(table.includes(amount.toLocaleString("en-US")));
  const scenario = household("US-NE", { status: filing.joint, wages: [10000, 10000] });
  const expected = golden.ruleProbes.approvedStaff;
  assert.equal(stateResult(scenario).credit(staff.id), 0);
  for (const [i, amount] of expected.byLevel.entries()) {
    scenario.filingUnit.adults[1].neApprovedStaffLevel = i + 1;
    scenario.filingUnit.adults[1].neCertifiedStaffCredit = amount;
    assert.equal(stateResult(scenario).credit(staff.id), amount);
  }
  scenario.filingUnit.adults[0].neApprovedStaffLevel = 1;
  scenario.filingUnit.adults[0].neCertifiedStaffCredit = expected.byLevel[0];
  const result = stateResult(scenario);
  assert.equal(result.credit(staff.id), expected.twoStaff);
  assert.ok(
    result.income.stateTaxes[0].refundableCredits.some(c => c.programId === staff.id && c.amount === expected.twoStaff),
  );
});

test("NE School Readiness uses each staff member’s certified amount after proration", () => {
  const scenario = household("US-NE", { status: filing.joint, wages: [10000, 10000] });
  const [first, second] = scenario.filingUnit.adults;
  first.neApprovedStaffLevel = 5;
  first.neCertifiedStaffCredit = 2600;
  const id = "ne-school-readiness-staff";
  assert.equal(stateResult(scenario).credit(id), golden.ruleProbes.approvedStaff.prorated);
  second.neCertifiedStaffCredit = 2436;
  assert.equal(stateResult(scenario).credit(id), 5036);
  first.neCertifiedStaffCredit = 0;
  assert.equal(stateResult(scenario).credit(id), 2436);
  delete first.neCertifiedStaffCredit;
  const incomplete = calculateHousehold(scenario, { ...year, jurisdictions: [column("US-NE")] }).results[0].incomeTax;
  assert.equal(incomplete.status, "incomplete");
  assert.ok(incomplete.gaps.some(gap => gap.path.includes("neCertifiedStaffCredit")));
});

function neOwner(bill: number, data = year, paid = 0) {
  return stateResult(
    household("US-NE", {
      wages: [75000],
      tenure: "owner",
      overrides: { annualPropertyBill: bill, nePtcQualifiedPaid: paid },
    }),
    data,
  );
}

test("NE Form PTC refunds the filed eligible payment and preserves confirmed zero", () => {
  const ref = references.NE.propertyCredit;
  const params = program(column("US-NE").housingCredits, "ne-community-college-credit").params;
  assert.equal(pilotAmount(params.rate), ref.rate);
  assert.equal(pilotAmount(params["launch-college-levy"]), 0.0002);
  assert.match(source("p4-mw-ne-ptc"), /2025 55 17-12-345-678-000 259/);
  assert.equal(ref.exampleEligibleTax[0], 259);
  assert.match(source("p4-mw-ne-ptc"), /Total eligible community college property taxes you paid in 2026.*900/);
  assert.equal(ref.exampleEligibleTax.reduce((sum, tax) => sum + tax, 0) * ref.rate, ref.exampleRefund);
  for (const bill of [0, 1, 4499, 4500, 4501]) {
    const result = neOwner(bill);
    assert.equal(result.tax("property"), bill);
    assert.equal(result.credit("ne-community-college-credit"), 0);
    assert.equal(result.tax("city-income"), 0);
    assert.equal(result.tax("county-income"), 0);
  }
  const renter = stateResult(household("US-NE", { wages: [75000] }));
  assert.equal(renter.credit("ne-community-college-credit"), 0);
  assert.equal(renter.tax("property"), 0);
  assert.equal(neOwner(4500, year, ref.exampleRefund).credit("ne-community-college-credit"), ref.exampleRefund);
});

type Programs = (state: JurisdictionData) => ProgramSet;
const base = (state: JurisdictionData) => state.incomeTax.base;
const schedule = (state: JurisdictionData) => state.incomeTax.schedule;
const credits = (state: JurisdictionData) => state.incomeTax.credits;
const housing = (state: JurisdictionData) => state.housingCredits;

function withProgram(home: Home, set: Programs, id: string, change: (entry: ReturnType<typeof program>) => void) {
  const original = column(home);
  const state = structuredClone(original);
  change(program(set(state), id));
  return { ...year, jurisdictions: year.jurisdictions.map(item => (item === original ? state : item)) };
}

function setAmount(parameter: Parameter, value: number) {
  assert.ok(typeof parameter === "object" && "status" in parameter && parameter.status === "available");
  parameter.value = value;
}

function mutation(
  home: Home,
  set: Programs,
  id: string,
  label: string,
  change: (params: Record<string, Parameter>) => void,
  check: (data: typeof year) => number,
  expected: number,
) {
  test(`${home} mutation: ${label}`, () => {
    const verify = (data: typeof year) => assert.equal(check(data), expected, label);
    verify(year);
    assert.throws(() => verify(withProgram(home, set, id, entry => change(entry.params))), {
      name: "AssertionError",
      message: new RegExp(label),
    });
  });
}

mutation(
  "US-MI",
  schedule,
  "mi-schedule",
  "flat wage rate",
  params => {
    assert.ok(Array.isArray(params.brackets));
    setAmount(pilotFields(params.brackets[0]).rate, 0.05);
  },
  data => miSingle(75000, data).line("mi-schedule"),
  2937,
);
mutation(
  "US-MI",
  base,
  "mi-base",
  "personal exemption",
  params => setAmount(params["personal-exemption"], 5800),
  data => miSingle(5900, data).income.stateReturn.bases[0].taxableIncome,
  0,
);
mutation(
  "US-MI",
  credits,
  "mi-eitc",
  "EITC match rate",
  params => setAmount(params.rate, 0.2),
  data => stateResult(household("US-MI", { wages: [20000], dependents: [child(8)] }), data).credit("mi-eitc"),
  1328,
);
for (const [parameter, replacement, wages, bill, value, expected] of [
  ["owner-taxable-value-maximum", 169799, 30000, 6000, 339600, 1900],
  ["taxable-value-market-value-fraction", 0.6, 30000, 6000, 339600, 1900],
  ["phaseout-start", 64099, 64100, 6000, 300000, 1900],
  ["phaseout-step", 999, 65100, 6000, 300000, 1710],
  ["phaseout-fraction-per-step", 0.2, 64101, 6000, 300000, 1710],
  ["household-income-threshold-fraction", 0.033, 30000, 961, 300000, 1],
  ["credit-fraction", 0.5, 30000, 1960, 300000, 600],
  ["maximum", 1899, 30000, 6000, 300000, 1900],
] as const) {
  mutation(
    "US-MI",
    housing,
    "mi-homestead-credit",
    parameter,
    params => setAmount(params[parameter], replacement),
    data => miOwner(wages, bill, value, data).credit("mi-homestead-credit"),
    expected,
  );
}
mutation(
  "US-MI",
  housing,
  "mi-homestead-credit",
  "rent-tax-fraction",
  params => setAmount(params["rent-tax-fraction"], 0.2),
  data =>
    stateResult(household("US-MI", { wages: [30000], entries: { monthlyQualifyingRent: 1000 } }), data).credit(
      "mi-homestead-credit",
    ),
  1080,
);

mutation(
  "US-MO",
  base,
  "mo-base",
  "MO standard deduction",
  params => setAmount(pilotFields(params["standard-deduction"]).single, 16099),
  data => deductionRows("US-MO", "mo-base", data).single,
  16100,
);
mutation(
  "US-MO",
  schedule,
  "mo-schedule",
  "MO chart base amount",
  params => {
    assert.ok(Array.isArray(params.brackets));
    setAmount(pilotFields(params.brackets[2])["base-tax"], 26);
  },
  data => scheduleTax("US-MO", 4000, filing.single, data),
  60,
);
mutation(
  "US-MO",
  housing,
  "mo-property-relief-deferred",
  "MO circuit breaker owner ceiling",
  params => setAmount(params["single-owner-income-ceiling"], 42199),
  data => Number(42200 <= pilotAmount(moCircuitBreaker(data)["single-owner-income-ceiling"])),
  1,
);
mutation(
  "US-MO",
  housing,
  "mo-property-relief-deferred",
  "MO circuit breaker rent equivalent",
  params => setAmount(params["rent-equivalent-fraction"], 0.23),
  data => Math.min(1055, 5000 * pilotAmount(moCircuitBreaker(data)["rent-equivalent-fraction"])),
  1000,
);

mutation(
  "US-NE",
  base,
  "ne-base",
  "NE standard deduction",
  params => setAmount(pilotFields(params["standard-deduction"]).single, 8849),
  data => stateResult(household("US-NE", { wages: [8850] }), data).income.stateReturn.bases[0].taxableIncome,
  0,
);
mutation(
  "US-NE",
  schedule,
  "ne-schedule-single",
  "NE top bracket rate",
  params => {
    assert.ok(Array.isArray(params.brackets));
    setAmount(pilotFields(params.brackets[3]).rate, 0.0456);
  },
  data => scheduleTax("US-NE", 100000, filing.single, data),
  4249,
);
mutation(
  "US-NE",
  credits,
  "ne-personal-credit",
  "NE personal credit",
  params => setAmount(params["per-person"], 175),
  data => neOwner(0, data).credit("ne-personal-credit"),
  176,
);
mutation(
  "US-NE",
  credits,
  "ne-federal-liability-cap",
  "NE liability cap boundary",
  params => setAmount(params["maximum-additions-exclusive"], 4999),
  data => neLiabilityCap(4999, data).netIncomeTax,
  200,
);
mutation(
  "US-NE",
  housing,
  "ne-community-college-credit",
  "NE refundable percentage",
  params => setAmount(params.rate, 0.2),
  data => neOwner(4500, data, 900).credit("ne-community-college-credit"),
  900,
);

for (const [state, city, expected] of [
  ["MI", "mi-detroit", miCityRate],
  ["MO", "mo-kansas-city", 0.1274792717247204],
] as const) {
  test(`${state} mutation: ${city} rate changes the weighted city payment`, () => {
    const input = localInput.parse(packet(state, "local-income"));
    const levy = input.levies.find(item => item.id === city);
    assert.ok(levy);
    function verify() {
      const { localIncome } = deriveLocalIncome(input);
      assert.equal(localIncome.status, "available");
      assert.equal(pilotAmount(localIncome.cityEffectivePercentOfGross), expected, "weighted city rate");
    }
    verify();
    if (levy.calculation.kind === "worksheet") levy.calculation.taxForEffectivePeriod -= 1;
    else levy.calculation.brackets[0].rateFraction += 0.001;
    assert.throws(verify, { name: "AssertionError", message: /weighted city rate/ });
  });
}

for (const [home, id, interest, payment, edge, lower, upper, total, raw, rawTotal] of [
  ["US-MI", "mi-schedule", 19001, 3999, 75000, 11207, 11218, 24867, 3999.25, 24856.25],
  ["US-MO", "mo-schedule", 19868, 3132, 75000, 11207, 11218, 23921, 3132.162, 23910.155],
  ["US-NE", "ne-schedule-single", 19977, 3073, 74950, 11196, 11207, 23930, 3073.1765, 23919.1765],
] as const) {
  test(`${home} whole-dollar state tax feeds federal SALT at the ${edge} row edge`, () => {
    const owner = (mortgage: number) =>
      household(home, {
        wages: [100000],
        tenure: "owner",
        entries: { homeValue: 400000, annualMortgageInterest: mortgage },
        overrides: { annualPropertyBill: 2000, cityEffectivePercentOfGross: 0, countyEffectivePercentOfGross: 0 },
      });
    const previousRow = stateResult(owner(interest + 1));
    assert.equal(previousRow.income.federal.taxableIncome, edge - 1);
    assert.equal(previousRow.tax("federal-income"), lower);

    const input = owner(interest);
    function verify(data: typeof year) {
      const actual = stateResult(input, data);
      assert.equal(actual.income.elections.federal, "itemized-income-tax");
      assert.equal(actual.income.estimatedStateLocalIncomeTaxPaid.value, payment, "rounded SALT payment");
      assert.equal(actual.income.federal.taxableIncome, edge);
      assert.equal(actual.tax("federal-income"), upper);
      assert.equal(actual.bar.tax.netYearlyTax, total);
    }
    verify(year);
    const withoutRounding = withProgram(home, schedule, id, entry => {
      if (home === "US-MI") entry.program = "marginal-brackets";
      else delete entry.params.calculation;
    });
    assert.throws(() => verify(withoutRounding), { name: "AssertionError", message: /rounded SALT payment/ });
    const unrounded = stateResult(input, withoutRounding);
    near(unrounded.income.estimatedStateLocalIncomeTaxPaid.value, raw, "unrounded SALT payment");
    near(unrounded.income.federal.taxableIncome, edge - (raw - payment), "unrounded federal taxable income");
    assert.equal(unrounded.tax("federal-income"), lower);
    near(unrounded.bar.tax.netYearlyTax, rawTotal, "unrounded yearly tax");
  });
}
