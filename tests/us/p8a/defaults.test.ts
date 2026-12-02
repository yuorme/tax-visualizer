import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";
import { gunzipSync } from "node:zlib";
import { ZodError } from "zod";
import { changeHome, parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import type { SharedHouseholdQuantities, TaxLine, WorkerWageBases } from "../../../src/us/contracts/stages.ts";
import type { Jurisdiction, ResolvedInput, Unit } from "../../../src/us/contracts/values.ts";
import { loadYear, validateYear } from "../../../src/us/data/load.ts";
import {
  createHouseholdDefaultsResolver,
  resolveInput,
  resolveJurisdictionInputs,
} from "../../../src/us/engine/defaults/resolve.ts";
import { calculateDefaultTaxes } from "../../../src/us/engine/defaults/taxes.ts";
import golden from "./golden.json" with { type: "json" };
import imports from "./inputs/imports.json" with { type: "json" };

// Preserve the publisher bytes while keeping the large CA local-area packet compressed in git.
const inputRoot = fs.mkdtempSync(path.join(os.tmpdir(), "us-p8a-"));
after(() => fs.rmSync(inputRoot, { recursive: true, force: true }));
for (const file of imports.files) {
  const bytes = fs.readFileSync(path.join(import.meta.dirname, "inputs", file.path));
  const destination = path.join(inputRoot, file.sourcePath.replace("data/us/", ""));
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.writeFileSync(destination, file.path.endsWith(".gz") ? gunzipSync(bytes) : bytes);
}
const data = loadYear(2026, inputRoot);
const column = (id: Jurisdiction) => {
  const result = data.jurisdictions.find(j => j.jurisdiction === id);
  assert.ok(result);
  return result;
};
const entry = <U extends Unit>(value: number, unit: U): ResolvedInput<U> => ({
  status: "available",
  value,
  unit,
  origin: "User-entered",
  estimated: false,
});
function available(input: ResolvedInput): number {
  assert.equal(input.status, "available");
  if (input.status !== "available") throw new Error("missing input");
  return input.value;
}
function near(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`);
}
function numbers(lines: readonly TaxLine[]) {
  return lines.map(l => {
    assert.ok(l.status === "calculated" || l.status === "estimated");
    return l.amount as number;
  });
}
function scenario(home: Jurisdiction = "US-CA", wages = [100000], familySize = wages.length): UsScenario {
  return parseScenario({
    country: "US",
    year: 2026,
    home,
    residenceAndWork: "full-year-same-jurisdiction",
    employment: "ordinary-covered-private-sector",
    tenure: "owner",
    household: {},
    filingUnit: {
      filingStatus: wages.length === 2 ? "married-filing-jointly" : familySize > 1 ? "head-of-household" : "single",
      eligibleForFilingStatus: true,
      adults: wages.map((grossAnnualWages, i) => ({
        id: i === 0 ? "a" : "b",
        age: 40,
        eligibleSsn: true,
        grossAnnualWages,
      })),
      dependents: Array.from({ length: familySize - wages.length }, (_, i) => ({
        id: `child-${i}`,
        age: 8,
        eligibleSsn: true,
        monthsInHome: 12,
        relationship: "child",
        fullTimeStudent: false,
        permanentlyDisabled: false,
        eitcQualifyingChild: true,
        childTaxCreditQualifyingChild: true,
        otherDependentCreditEligible: false,
      })),
    },
  });
}
/** Hand-specified P5 boundary outputs, not a second implementation of Section 125/401(k). */
function workerFixtures(s: UsScenario, incomeWages: number[], premiums: number[]): readonly WorkerWageBases[] {
  return s.filingUnit.adults.map((w, i) => ({
    workerId: w.id,
    grossAnnualWages: w.grossAnnualWages,
    federalIncomeWages: incomeWages[i],
    socialSecurityWages: incomeWages[i],
    medicareWages: incomeWages[i],
    section125Reduction: w.grossAnnualWages - incomeWages[i],
    traditional401kReduction: 0,
    roth401kPayment: 0,
    healthPremium:
      w.annualHealthPremium === undefined
        ? {
            status: "available",
            value: premiums[i],
            unit: "USD/year",
            origin: "Default",
            evidence:
              data.federal.defaults.health.singleAnnualPremium.status === "available"
                ? data.federal.defaults.health.singleAnnualPremium.evidence
                : assert.fail(),
          }
        : entry(premiums[i], "USD/year"),
    healthPremiumTreatment: w.healthPremiumTreatment ?? "section125",
    treatmentOrigin: w.healthPremiumTreatment === undefined ? "Default" : "User-entered",
    traditional401k: resolveInput(data.federal.defaults.traditional401kAnnual, w.traditional401kAnnual),
    roth401k: resolveInput(data.federal.defaults.roth401kAnnual, w.roth401kAnnual),
  }));
}
function resolve(
  s: UsScenario,
  incomeWages = s.filingUnit.adults.map(w => w.grossAnnualWages),
  premiums = incomeWages.map(() => 0),
  year = data,
) {
  const workers = workerFixtures(s, incomeWages, premiums);
  return createHouseholdDefaultsResolver((received, federal) => {
    assert.deepEqual(received, s);
    assert.equal(federal, year.federal);
    return { status: "complete", value: workers };
  })(s, year);
}
function bar(s: UsScenario, q: SharedHouseholdQuantities, id: Jurisdiction, year = data) {
  const j = year.jurisdictions.find(j => j.jurisdiction === id);
  assert.ok(j);
  const inputs = resolveJurisdictionInputs({ scenario: s, quantities: q, data: j });
  const lines = calculateDefaultTaxes({ scenario: s, quantities: q, inputs, data: j, federal: year.federal });
  assert.deepEqual(
    lines.map(l => ({ kind: l.kind, id: l.id, category: l.category, jurisdiction: l.jurisdiction })),
    [
      { kind: "tax", id: "sales", category: "sales", jurisdiction: id },
      { kind: "tax", id: "county-income", category: "local-income", jurisdiction: id },
      { kind: "tax", id: "city-income", category: "local-income", jurisdiction: id },
      { kind: "tax", id: "property", category: "property", jurisdiction: id },
      { kind: "tax", id: "federal-gasoline", category: "gasoline", jurisdiction: "US" },
      { kind: "tax", id: "state-gasoline", category: "gasoline", jurisdiction: id },
    ],
  );
  return { inputs, lines };
}

test("pilot inputs are byte-identical to the pinned manifest; production loader validates all three columns", () => {
  assert.equal(imports.commit, "d91273f3f86cb95a4dd8cd26d05d8e4ae517bc97");
  assert.deepEqual(
    data.jurisdictions.map(j => j.jurisdiction),
    ["US-CA", "US-NY", "US-TX"],
  );
  for (const file of imports.files) {
    const bytes = fs.readFileSync(path.join(inputRoot, file.sourcePath.replace("data/us/", "")));
    assert.equal(createHash("sha256").update(bytes).digest("hex"), file.sha256);
  }
});

for (const [id, expected] of Object.entries(golden.defaults)) {
  test(`independent default household: ${id}`, () => {
    const family = id === "US-NY";
    const s = scenario(id as Jurisdiction, family ? [40000, 60000] : [100000], family ? 4 : 1);
    const q = resolve(s, family ? [40000, 52529] : [98328], expected.premiums);
    const { inputs, lines } = bar(s, q, id as Jurisdiction);
    near(available(q.annualTaxableSpending), expected.spending);
    near(available(q.homeValue), expected.homeValue);
    near(available(q.monthlyQualifyingRent), expected.monthlyRent);
    near(available(inputs.annualQualifyingRent), expected.annualRent);
    near(available(q.annualMiles), expected.miles);
    assert.equal(q.annualGasolineUsGallons.status, "complete");
    if (q.annualGasolineUsGallons.status === "complete") near(q.annualGasolineUsGallons.value, expected.gallons);
    assert.deepEqual(q.premiumPayer, { workerId: expected.premiumPayer, origin: "Default" });
    assert.equal(q.workers.status, "complete");
    if (q.workers.status === "complete")
      assert.deepEqual(
        q.workers.value.map(w => available(w.healthPremium)),
        expected.premiums,
      );
    numbers(lines).forEach((amount, i) => {
      near(amount, expected.taxes[i]);
    });
    assert.equal(q.rentBasis, "acs-gross-rent-proxy");
    assert.equal(q.housingSubsidyStatus, "unknown");
    assert.equal(inputs.propertyReliefAlreadyIncluded, false);
    for (const input of [
      q.annualTaxableSpending,
      q.homeValue,
      q.monthlyQualifyingRent,
      q.qualifyingRentMonths,
      q.annualMiles,
      q.litresPer100Km,
    ]) {
      assert.equal(input.status === "available" && input.origin, "Default");
      assert.ok(input.status === "available" && input.origin === "Default" && input.evidence.estimated);
    }
    const spending = q.annualTaxableSpending;
    assert.ok(spending.status === "available" && spending.origin === "Default" && spending.evidence.vintage === "2025");
    for (const line of lines)
      if ("evidence" in line)
        for (const e of line.evidence) for (const source of e.sources) assert.ok(data.sources[source]);
  });
}

test("one home resolution feeds all bars; bill and component overrides apply only at home", () => {
  const s = scenario();
  s.household = { annualTaxableSpending: 12000, homeValue: 500000, annualMiles: 10000, litresPer100Km: 9 };
  s.homeOverrides = {
    home: s.home,
    year: 2026,
    combinedSalesPercent: 7.5,
    countyEffectivePercentOfGross: 1,
    cityEffectivePercentOfGross: 2,
    annualPropertyBill: 1000,
  };
  const suppliedWorkers = workerFixtures(s, [100000], [0]);
  let calls = 0;
  const q = createHouseholdDefaultsResolver(() => {
    calls++;
    return { status: "complete", value: suppliedWorkers };
  })(s, data);
  for (const [id, expected] of Object.entries(golden.enteredHome)) {
    const { inputs, lines } = bar(s, q, id as Jurisdiction);
    numbers(lines).forEach((value, i) => {
      near(value, expected[i]);
    });
    for (const input of [
      inputs.combinedSalesPercent,
      inputs.countyEffectivePercentOfGross,
      inputs.cityEffectivePercentOfGross,
      inputs.annualOwnerTax,
    ]) {
      assert.equal(input.status === "available" && input.origin, id === s.home ? "User-entered" : "Default");
    }
    assert.equal(inputs.propertyReliefAlreadyIncluded, id === s.home);
  }
  assert.equal(calls, 1);
  assert.ok(q.workers.status === "complete" && q.workers.value === suppliedWorkers);
  assert.equal(q.workers.status === "complete" && q.workers.value[0].healthPremiumTreatment, "section125");
});

for (const expected of golden.caSpendingBoundaries) {
  test(`IRS lower/upper/open boundaries: ${expected.income}, family ${expected.familySize}`, () => {
    const s = scenario("US-CA", [expected.income], expected.familySize);
    near(available(resolve(s).annualTaxableSpending), expected.spending);
  });
}

for (const expected of golden.round3.caSubtractedIncomeBoundaries) {
  test(`IRS cutoff after wage subtraction: ${expected.income}`, () => {
    const s = scenario("US-CA", [expected.grossWages]);
    const worker = s.filingUnit.adults[0];
    worker.annualHealthPremium = expected.premium;
    worker.healthPremiumTreatment = "section125";
    // Reproduce the arithmetic at the P5 seam, preserving its floating-point result for the resolver.
    const incomeWages = worker.grossAnnualWages - worker.annualHealthPremium;
    near(incomeWages, expected.income);
    const q = resolve(s, [incomeWages], [expected.premium]);
    near(available(q.annualTaxableSpending), expected.spending);
    const sales = bar(s, q, s.home).lines[0];
    assert.equal(sales.status, "estimated");
    near(sales.amount ?? assert.fail(), expected.salesTax);
  });
}

/** Accepted P5 components are the input; the noisy subtotal deliberately uses ordinary floating arithmetic. */
function acceptedWorkers(s: UsScenario, components: (typeof golden.round5.componentCases)[number]["workers"]) {
  const incomeWages = components.map(w => w.grossWages - w.section125Reduction - w.traditional401kReduction);
  return workerFixtures(
    s,
    incomeWages,
    components.map(w => w.section125Reduction),
  ).map((w, i) => ({
    ...w,
    section125Reduction: components[i].section125Reduction,
    traditional401kReduction: components[i].traditional401kReduction,
    socialSecurityWages: components[i].grossWages - components[i].section125Reduction,
    medicareWages: components[i].grossWages - components[i].section125Reduction,
  }));
}

for (const expected of [
  ...golden.round5.componentCases,
  {
    name: "exponent-form Section 125 reduction rounds to zero cents",
    home: "US-CA",
    workers: [{ grossWages: 30000, section125Reduction: 1e-7, traditional401kReduction: 0 }],
    incomeCents: 3000000,
    spending: 8786.206896551725,
    salesTax: 789.88,
  },
]) {
  test(`integer-cent IRS components: ${expected.home}, ${expected.name}`, () => {
    const s = scenario(
      expected.home as Jurisdiction,
      expected.workers.map(w => w.grossWages),
    );
    for (const [i, worker] of s.filingUnit.adults.entries()) {
      worker.annualHealthPremium = expected.workers[i].section125Reduction;
      worker.traditional401kAnnual = expected.workers[i].traditional401kReduction;
    }
    const workers = acceptedWorkers(s, expected.workers);
    const q = createHouseholdDefaultsResolver(() => ({ status: "complete", value: workers }))(s, data);
    assert.ok(q.workers.status === "complete" && q.workers.value === workers);
    const spending = q.annualTaxableSpending;
    near(available(spending), expected.spending);
    assert.ok(spending.status === "available" && spending.origin === "Default");
    assert.match(spending.evidence.derivation ?? "", new RegExp(`table income cents ${expected.incomeCents},`));
    near(bar(s, q, s.home).lines[0].amount ?? assert.fail(), expected.salesTax);
  });
}

for (const [home, boundaries] of Object.entries(golden.round5.directWageCutoffs)) {
  for (const expected of boundaries) {
    test(`direct wage one cent below ${home} cutoff ${expected.cutoff} stays in lower row`, () => {
      const s = scenario(home as Jurisdiction, [expected.income]);
      s.filingUnit.adults[0].annualHealthPremium = 0;
      s.filingUnit.adults[0].traditional401kAnnual = 0;
      const q = resolve(s, [expected.income], [0]);
      near(available(q.annualTaxableSpending), expected.spending);
      near(bar(s, q, s.home).lines[0].amount ?? assert.fail(), expected.salesTax);
    });
  }
}

test("IRS band selection uses accepted P5 deductions rather than requested retirement entries", () => {
  const expected = golden.round5.componentCases[0];
  const s = scenario(
    expected.home as Jurisdiction,
    expected.workers.map(w => w.grossWages),
  );
  s.filingUnit.adults[0].traditional401kAnnual = 20000.01;
  const workers = acceptedWorkers(s, expected.workers);
  const q = createHouseholdDefaultsResolver(() => ({ status: "complete", value: workers }))(s, data);
  near(available(q.annualTaxableSpending), expected.spending);
});

test("IRS table uses P5 accepted income reductions, not gross or FICA wages", () => {
  const s = scenario("US-CA", [30000]);
  const workers = workerFixtures(s, [19999], [0]).map(w => ({
    ...w,
    section125Reduction: 0,
    socialSecurityWages: 30000,
    medicareWages: 30000,
    traditional401kReduction: 10001,
  }));
  const q = createHouseholdDefaultsResolver(() => ({ status: "complete", value: workers }))(s, data);
  near(available(q.annualTaxableSpending), golden.caSpendingBoundaries[0].spending);
});

test("renter base is shared actual rent × qualifying months; no direct property tax or double credit", () => {
  const s = scenario("US-NY");
  s.tenure = "renter";
  s.housingSubsidyStatus = "subsidized";
  s.household = { monthlyQualifyingRent: 1000, qualifyingRentMonths: 6 };
  const q = resolve(s);
  assert.equal(q.rentBasis, "actual-qualifying-rent");
  assert.equal(q.housingSubsidyStatus, "subsidized");
  for (const id of ["US-CA", "US-NY", "US-TX"] as const) {
    const b = bar(s, q, id);
    assert.equal(available(b.inputs.annualQualifyingRent), golden.renter.annualRent);
    assert.equal(available(b.inputs.annualOwnerTax), golden.renter.ownerTax);
    assert.equal(b.lines.filter(l => l.category === "refundable-credit").length, 0);
  }
});

test("all explicit zero quantities and home overrides retain User-entered provenance", () => {
  const s = scenario();
  s.household = {
    annualTaxableSpending: 0,
    homeValue: 0,
    monthlyQualifyingRent: 0,
    qualifyingRentMonths: 0,
    annualMiles: 0,
    litresPer100Km: 0,
    annualMortgageInterest: 0,
    annualCharitableGifts: 0,
    annualUnreimbursedMedical: 0,
  };
  s.homeOverrides = {
    home: s.home,
    year: 2026,
    annualPropertyBill: 0,
    combinedSalesPercent: 0,
    countyEffectivePercentOfGross: 0,
    cityEffectivePercentOfGross: 0,
    propertyReliefAlreadyIncluded: false,
  };
  s.filingUnit.adults[0].annualHealthPremium = 0;
  s.filingUnit.adults[0].healthPremiumTreatment = "after-tax";
  const q = resolve(s);
  for (const key of Object.keys(s.household) as (keyof UsScenario["household"])[]) {
    const input = q[key as keyof SharedHouseholdQuantities] as ResolvedInput;
    assert.equal(available(input), 0);
    assert.ok(input.status === "available" && input.origin === "User-entered" && input.estimated === false);
  }
  const b = bar(s, q, s.home);
  assert.deepEqual(
    {
      spending: available(q.annualTaxableSpending),
      homeValue: available(q.homeValue),
      monthlyRent: available(q.monthlyQualifyingRent),
      months: available(q.qualifyingRentMonths),
      miles: available(q.annualMiles),
      efficiency: available(q.litresPer100Km),
      gallons: q.annualGasolineUsGallons.status === "complete" ? q.annualGasolineUsGallons.value : assert.fail(),
      taxes: numbers(b.lines),
    },
    golden.zeroHome,
  );
  assert.equal(b.inputs.propertyReliefAlreadyIncluded, false);
  assert.deepEqual(q.annualGasolineUsGallons, { status: "complete", value: golden.zeroHome.gallons });
  assert.ok(q.workers.status === "complete");
  const premium = q.workers.value[0].healthPremium;
  assert.ok(premium.status === "available" && premium.origin === "User-entered");
  assert.ok(q.workers.status === "complete" && q.workers.value[0].healthPremiumTreatment === "after-tax");
});

test("home transitions clear overrides permanently, refresh defaults, preserve household and worker entries", () => {
  const original = scenario();
  original.household = { annualTaxableSpending: 12000 };
  original.filingUnit.adults[0].annualHealthPremium = 0;
  original.homeOverrides = {
    home: original.home,
    year: 2026,
    annualPropertyBill: 0,
    combinedSalesPercent: 0,
    cityEffectivePercentOfGross: 0,
  };
  const moved = changeHome(original, "US-NY");
  const q = resolve(moved);
  assert.equal(available(q.homeValue), golden.defaults["US-NY"].homeValue);
  assert.equal(available(q.annualTaxableSpending), 12000);
  assert.equal(moved.filingUnit.adults[0].annualHealthPremium, 0);
  const returned = changeHome(moved, original.home);
  assert.equal(returned.homeOverrides, undefined);
  assert.equal(available(bar(returned, resolve(returned), returned.home).inputs.combinedSalesPercent), 8.99);
  delete original.homeOverrides;
  delete original.household.annualTaxableSpending;
  near(available(resolve(original, [98328], [1672]).annualTaxableSpending), golden.defaults["US-CA"].spending);
});

test("premium payer uses gross wages, stable first-adult tie, named payer, or none without wages", () => {
  const s = scenario("US-TX", [10000, 20000]);
  assert.deepEqual(resolve(s).premiumPayer, { workerId: "b", origin: "Default" });
  s.filingUnit.defaultPremiumPayerId = "a";
  assert.deepEqual(resolve(s).premiumPayer, { workerId: "a", origin: "User-entered" });
  const tie = scenario("US-TX", [20000, 20000]);
  assert.equal(resolve(tie).premiumPayer.workerId, "a");
  const none = scenario("US-TX", [0, 0]);
  assert.equal(resolve(none).premiumPayer.workerId, golden.noWagesPayer);
});

test("inclusive 100-percent override boundary and clearing one component restore its own default", () => {
  const s = scenario("US-NY");
  s.household.annualTaxableSpending = 12000;
  s.homeOverrides = {
    home: s.home,
    year: 2026,
    combinedSalesPercent: 100,
    countyEffectivePercentOfGross: 100,
    cityEffectivePercentOfGross: 100,
  };
  const q = resolve(s);
  const b = bar(s, q, s.home);
  assert.deepEqual(numbers(b.lines).slice(0, 3), golden.maximumOverrides);
  delete s.homeOverrides.cityEffectivePercentOfGross;
  const cleared = bar(s, q, s.home);
  near(numbers(cleared.lines)[2], golden.defaults["US-NY"].taxes[2]);
  assert.equal(available(cleared.inputs.countyEffectivePercentOfGross), 100);
});

test("a missing dated fuel rate does not discard the other gasoline component", () => {
  const year = structuredClone(data);
  const fuel = year.jurisdictions[0].driving.gasoline;
  assert.equal(fuel.status, "available");
  if (fuel.status !== "available") return;
  fuel.periods[1].rate = { status: "missing", unit: "USD/US-gallon", reason: "July rate not published" };
  const s = scenario();
  s.household = { annualMiles: 10000, litresPer100Km: 9 };
  const b = bar(s, resolve(s, [100000], [0], validateYear(year)), s.home, year);
  assert.equal(b.lines[4].status, "calculated");
  assert.equal(b.lines[5].status, "missing");
  near(b.lines[4].amount ?? assert.fail(), golden.enteredHome["US-CA"][4]);
});

test("missing sources remain missing; entries and proven zeros recover only their own components", () => {
  const year = structuredClone(data);
  const j = year.jurisdictions.find(j => j.jurisdiction === "US-CA");
  assert.ok(j);
  j.sales.spending = { method: "missing", reason: "No spending evidence" };
  j.sales.combinedRate = { status: "missing", unit: "percent", reason: "No sales rate" };
  j.housing.ownerEffectiveRate = { status: "missing", unit: "fraction", reason: "No owner rate" };
  j.driving.milesPerDriver = { status: "missing", unit: "miles/driver/year", reason: "No distance" };
  j.driving.gasoline = { status: "missing", reason: "No state fuel" };
  j.localIncome = { status: "missing", reason: "No local evidence" };
  const checked = validateYear(year);
  const s = scenario();
  const q = resolve(s, [100000], [0], checked);
  assert.equal(q.annualTaxableSpending.status, "missing");
  assert.equal(q.annualGasolineUsGallons.status, "incomplete");
  const b = bar(s, q, s.home, checked);
  assert.equal(b.lines.filter(l => l.status === "missing").length, 6);
  s.household.annualTaxableSpending = 12000;
  s.household.litresPer100Km = 0;
  s.homeOverrides = {
    home: s.home,
    year: 2026,
    combinedSalesPercent: 0,
    countyEffectivePercentOfGross: 0,
    cityEffectivePercentOfGross: 0,
    annualPropertyBill: 0,
  };
  const recovered = bar(s, resolve(s, [100000], [0], checked), s.home, checked);
  assert.deepEqual(numbers(recovered.lines), golden.zeroHome.taxes);
});

test("missing wage bases block default spending, while explicit spending remains usable", () => {
  const resolver = createHouseholdDefaultsResolver(() => ({
    status: "incomplete",
    gaps: [{ path: "workers", reason: "P5 unavailable" }],
  }));
  const s = scenario();
  assert.equal(resolver(s, data).annualTaxableSpending.status, "missing");
  s.household.annualTaxableSpending = 0;
  assert.equal(available(resolver(s, data).annualTaxableSpending), 0);
  const incomplete = structuredClone(data);
  incomplete.jurisdictions = [];
  const q = resolve(s, [100000], [0], incomplete);
  assert.equal(q.homeValue.status, "missing");
  assert.equal(q.monthlyQualifyingRent.status, "missing");
});

test("a spending grid gap remains missing rather than extrapolated", () => {
  const year = structuredClone(data);
  const grid = year.jurisdictions[0].sales.spending;
  assert.notEqual(grid.method, "missing");
  if (grid.method === "missing") return;
  grid.rows = grid.rows.filter(r => r.incomeFrom > 0);
  assert.equal(resolve(scenario("US-CA", [0]), [0], [0], validateYear(year)).annualTaxableSpending.status, "missing");
});

test("zero-rate sales bar needs no spending estimate; zero miles needs neither efficiency nor conversion", () => {
  const s = scenario();
  const year = structuredClone(data);
  year.federal.defaults.kmPerMile = { status: "missing", unit: "km/mile", reason: "Missing conversion" };
  const q = resolve(s, [100000], [0], year);
  assert.equal(q.annualGasolineUsGallons.status, "incomplete");
  s.household.annualMiles = 0;
  const zero = resolve(s, [100000], [0], year);
  assert.deepEqual(zero.annualGasolineUsGallons, { status: "complete", value: 0 });
  zero.annualTaxableSpending = { status: "missing", unit: "USD/year", reason: "No spending" };
  s.homeOverrides = { home: s.home, year: 2026, combinedSalesPercent: 0 };
  assert.equal(numbers(bar(s, zero, s.home, year).lines)[0], 0);
});

test("invalid edit/restore inputs fail at the resolver boundary", () => {
  const valid = scenario();
  const workers = workerFixtures(valid, [100000], [0]);
  let calls = 0;
  const resolver = createHouseholdDefaultsResolver(() => {
    calls++;
    return { status: "complete", value: workers };
  });
  for (const value of [-1, Infinity, NaN, "0", null]) {
    const raw = { ...valid, household: { annualTaxableSpending: value } };
    assert.throws(
      () => resolver(raw as UsScenario, data),
      error => {
        assert.ok(error instanceof ZodError);
        assert.ok(error.issues.some(issue => issue.path.join(".") === "household.annualTaxableSpending"));
        return true;
      },
    );
    assert.equal(calls, 0, "invalid household entries must fail before P5 runs");
  }
  assert.doesNotThrow(() => resolver(valid, data));
  assert.equal(calls, 1, "the nonthrowing spy must accept a valid scenario");
});

test("distinct positive deduction entries preserve each field, units and User-entered provenance", () => {
  const s = scenario();
  s.household = { ...golden.round2.deductionEntries };
  const q = resolve(s);
  for (const key of ["annualMortgageInterest", "annualCharitableGifts", "annualUnreimbursedMedical"] as const) {
    assert.deepEqual(q[key], {
      status: "available",
      value: golden.round2.deductionEntries[key],
      unit: "USD/year",
      origin: "User-entered",
      estimated: false,
    });
  }
});

function alaskaBoundaryData() {
  const year = structuredClone(data);
  const j = year.jurisdictions[0];
  j.jurisdiction = "US-AK";
  const source = data.federal.defaults.drivingEfficiency;
  assert.ok(source.status === "available");
  j.sales.spending = {
    method: "bls-alaska",
    evidence: {
      ...source.evidence,
      derivation:
        "Synthetic boundary grid, income before taxes: below 20000 gives 6000 spending; at least 20000 gives 12000.",
    },
    incomeUnit: "USD/year",
    familySizeUnit: "count",
    valueUnit: "USD/year",
    rows: [
      { incomeFrom: 0, incomeThrough: 19999, familySizeFrom: 1, familySizeThrough: null, value: 6000 },
      { incomeFrom: 20000, incomeThrough: null, familySizeFrom: 1, familySizeThrough: null, value: 12000 },
    ],
  };
  return validateYear(year);
}

test("Alaska rounds each adult's gross wages to cents independently of missing P5 results", () => {
  const expected = golden.round5.alaskaRoundedGross;
  const s = scenario("US-AK", expected.grossWages);
  const q = createHouseholdDefaultsResolver(() => ({
    status: "incomplete",
    gaps: [{ path: "workers", reason: "P5 unavailable" }],
  }))(s, alaskaBoundaryData());
  assert.equal(available(q.annualTaxableSpending), expected.spending);
});

test("weighted IRS spending uses accepted deduction components at the cutoff", () => {
  const year = alaskaBoundaryData();
  const j = year.jurisdictions[0];
  assert.ok(j.sales.spending.method === "bls-alaska");
  j.jurisdiction = "US-NH";
  j.sales.spending = { ...j.sales.spending, method: "population-weighted-irs" };
  const checked = validateYear(year);
  const s = scenario("US-NH", [35000.02]);
  const workers = acceptedWorkers(s, golden.round5.componentCases[0].workers);
  const q = createHouseholdDefaultsResolver(() => ({ status: "complete", value: workers }))(s, checked);
  assert.equal(available(q.annualTaxableSpending), golden.round5.weightedIrsAcceptedDeductions.spending);
});

for (const expected of golden.round2.alaskaSpendingBoundaries) {
  test(`Alaska BLS boundary uses household gross wages ${expected.grossWages.join(" + ")}`, () => {
    const year = alaskaBoundaryData();
    const s = scenario("US-AK", expected.grossWages);
    for (const worker of s.filingUnit.adults) worker.annualHealthPremium = 500;
    const q = resolve(s, expected.incomeWages, [500, 500], year);
    assert.equal(available(q.annualTaxableSpending), expected.spending);
  });
}

test("Alaska BLS spending remains available when P5 income wages are missing", () => {
  const year = alaskaBoundaryData();
  const expected = golden.round2.alaskaSpendingBoundaries[1];
  const s = scenario("US-AK", expected.grossWages);
  const resolver = createHouseholdDefaultsResolver(() => ({
    status: "incomplete",
    gaps: [{ path: "workers", reason: "P5 unavailable" }],
  }));
  const q = resolver(s, year);
  assert.equal(available(q.annualTaxableSpending), expected.spending);
  assert.equal(q.workers.status, "incomplete");
});

test("population-weighted IRS spending retains IRS income wages and the P5 coverage requirement", () => {
  const year = alaskaBoundaryData();
  const j = year.jurisdictions[0];
  assert.ok(j.sales.spending.method === "bls-alaska");
  j.jurisdiction = "US-NH";
  j.sales.spending = { ...j.sales.spending, method: "population-weighted-irs" };
  const checked = validateYear(year);
  const expected = golden.round2.alaskaSpendingBoundaries[1];
  const s = scenario("US-NH", expected.grossWages);
  const q = resolve(s, expected.incomeWages, [500, 500], checked);
  assert.equal(available(q.annualTaxableSpending), golden.round2.weightedIrsSpending);
  const missingWages = createHouseholdDefaultsResolver(() => ({
    status: "incomplete",
    gaps: [{ path: "workers", reason: "P5 unavailable" }],
  }))(s, checked);
  assert.equal(missingWages.annualTaxableSpending.status, "missing");
});

for (const expected of golden.round2.exemptFuelPeriods) {
  test(`fuel weights applicable days over the full year with exempt period ${expected.exemptIndex}`, () => {
    const year = structuredClone(data);
    const fuel = year.jurisdictions[0].driving.gasoline;
    assert.ok(fuel.status === "available");
    const rate = fuel.periods[expected.exemptIndex].rate;
    assert.ok(rate.status === "available");
    const taxableRate = fuel.periods[1 - expected.exemptIndex].rate;
    assert.ok(taxableRate.status === "available");
    year.sources["synthetic-taxable-period"] = {
      ...year.sources[rate.evidence.sources[0]],
      label: "Synthetic taxable-period evidence; not collected tax data",
    };
    year.sources["synthetic-exempt-period"] = {
      ...year.sources[rate.evidence.sources[0]],
      label: "Synthetic exemption evidence; not collected tax data",
    };
    taxableRate.evidence = { ...taxableRate.evidence, sources: ["synthetic-taxable-period"] };
    fuel.periods[expected.exemptIndex].rate = {
      status: "inapplicable",
      unit: "USD/US-gallon",
      reason: "Synthetic exempt period",
      evidence: { ...rate.evidence, sources: ["synthetic-exempt-period"] },
    };
    const checked = validateYear(year);
    const s = scenario();
    s.household = { annualMiles: 10000, litresPer100Km: 9 };
    const state = bar(s, resolve(s, [100000], [0], checked), s.home, checked).lines[5];
    assert.equal(state.status, "estimated");
    near(state.amount ?? assert.fail(), expected.stateTax);
    assert.ok("evidence" in state);
    const sources = state.evidence.flatMap(e => e.sources);
    assert.ok(sources.includes("synthetic-taxable-period"));
    assert.ok(sources.includes("synthetic-exempt-period"));
  });
}

for (const otherStatus of ["available", "inapplicable"] as const) {
  for (const otherIndex of [0, 1]) {
    test(`missing fuel period is preserved beside ${otherStatus} period ${otherIndex}`, () => {
      const year = structuredClone(data);
      const fuel = year.jurisdictions[0].driving.gasoline;
      assert.ok(fuel.status === "available");
      const rate = fuel.periods[otherIndex].rate;
      assert.ok(rate.status === "available");
      if (otherStatus === "inapplicable")
        fuel.periods[otherIndex].rate = {
          status: "inapplicable",
          unit: "USD/US-gallon",
          reason: "Synthetic exempt period",
          evidence: rate.evidence,
        };
      fuel.periods[1 - otherIndex].rate = { status: "missing", unit: "USD/US-gallon", reason: "Unknown period rate" };
      const checked = validateYear(year);
      const s = scenario();
      s.household = { annualMiles: 10000, litresPer100Km: 9 };
      const state = bar(s, resolve(s, [100000], [0], checked), s.home, checked).lines[5];
      assert.deepEqual(state, {
        kind: "tax",
        id: "state-gasoline",
        category: "gasoline",
        jurisdiction: s.home,
        status: "missing",
        reason: "Unknown period rate",
      });
    });
  }
}

for (const mileage of [10000, undefined, 0]) {
  test(`a wholly exempt fuel year preserves exemption evidence with mileage ${mileage}`, () => {
    const year = structuredClone(data);
    const fuel = year.jurisdictions[0].driving.gasoline;
    assert.ok(fuel.status === "available");
    const exemptionSources = fuel.periods.map((period, index) => {
      assert.ok(period.rate.status === "available");
      const source = `synthetic-exemption-${index}`;
      year.sources[source] = {
        ...year.sources[period.rate.evidence.sources[0]],
        label: `Synthetic full-year exemption period ${index}; not collected tax data`,
      };
      period.rate = {
        status: "inapplicable",
        unit: "USD/US-gallon",
        reason: "Synthetic exempt year",
        evidence: { ...period.rate.evidence, sources: [source] },
      };
      return source;
    });
    if (mileage === undefined) {
      year.jurisdictions[0].driving.milesPerDriver = {
        status: "missing",
        unit: "miles/driver/year",
        reason: "Unknown mileage",
      };
    }
    const checked = validateYear(year);
    const s = scenario();
    s.household = { ...(mileage === undefined ? {} : { annualMiles: mileage }), litresPer100Km: 9 };
    const lines = bar(s, resolve(s, [100000], [0], checked), s.home, checked).lines;
    const state = lines[5];
    if (mileage === 0) {
      assert.equal(lines[4].status, "calculated");
      assert.equal(lines[4].amount, 0);
      assert.equal(state.status, "calculated");
      assert.equal(state.amount, 0);
      return;
    }
    const expected = golden.round3.unknownMileageExemptYear;
    assert.equal(lines[4].status, mileage === undefined ? expected.federalStatus : "calculated");
    assert.equal(state.status, expected.stateStatus);
    assert.equal("amount" in state, false);
    assert.ok("evidence" in state);
    const sources = state.evidence.flatMap(e => e.sources);
    for (const source of exemptionSources) {
      assert.ok(sources.includes(source));
      assert.ok(checked.sources[source]);
    }
  });
}

test("P4 launch-assumption citations resolve in the required source registry", () => {
  const s = scenario();
  s.tenure = "renter";
  const q = resolve(s);
  const ownerTax = bar(s, q, s.home).inputs.annualOwnerTax;
  for (const input of [q.qualifyingRentMonths, ownerTax]) {
    assert.ok(input.status === "available" && input.origin === "Default");
    assert.deepEqual(input.evidence.sources, ["p4-fed-model-defaults"]);
    for (const source of input.evidence.sources) assert.ok(data.sources[source]);
  }
});

for (const status of ["missing", "inapplicable"] as const) {
  test(`full-year rent months do not depend on ${status} mortgage data`, () => {
    const year = structuredClone(data);
    const mortgage = data.federal.defaults.annualMortgageInterest;
    assert.ok(mortgage.status === "available");
    year.federal.defaults.annualMortgageInterest =
      status === "missing"
        ? { status, unit: "USD/year", reason: "Mortgage default missing" }
        : { status, unit: "USD/year", reason: "Mortgage default inapplicable", evidence: mortgage.evidence };
    const s = scenario();
    s.tenure = "renter";
    s.household.monthlyQualifyingRent = 1000;
    const checked = validateYear(year);
    const q = resolve(s, [100000], [0], checked);
    const months = q.qualifyingRentMonths;
    assert.equal(available(months), golden.round2.fullYearRent.months);
    assert.ok(months.status === "available" && months.origin === "Default");
    assert.deepEqual(months.evidence.sources, ["p4-fed-model-defaults"]);
    assert.match(months.evidence.derivation ?? "", /full-year-same-jurisdiction/);
    assert.equal(
      available(bar(s, q, s.home, checked).inputs.annualQualifyingRent),
      golden.round2.fullYearRent.annualRent,
    );
  });
}

for (const status of ["available", "missing", "inapplicable"] as const) {
  test(`renter owner-tax zero and its provenance do not depend on ${status} owner-rate data`, () => {
    const year = structuredClone(data);
    const j = year.jurisdictions[0];
    const rate = j.housing.ownerEffectiveRate;
    assert.ok(rate.status === "available");
    if (status !== "available")
      j.housing.ownerEffectiveRate =
        status === "missing"
          ? { status, unit: "fraction", reason: "Owner rate missing" }
          : { status, unit: "fraction", reason: "Owner rate inapplicable", evidence: rate.evidence };
    const s = scenario();
    s.tenure = "renter";
    const checked = validateYear(year);
    const tax = bar(s, resolve(s, [100000], [0], checked), s.home, checked).inputs.annualOwnerTax;
    assert.equal(available(tax), golden.round2.renterOwnerZero.value);
    assert.ok(tax.status === "available" && tax.origin === "Default");
    assert.equal(tax.origin, golden.round2.renterOwnerZero.origin);
    assert.equal(tax.evidence.estimated, golden.round2.renterOwnerZero.estimated);
    assert.deepEqual(tax.evidence.sources, ["p4-fed-model-defaults"]);
    assert.match(tax.evidence.derivation ?? "", /renter/);
  });
}

test("DC local components remain inapplicable; fallback grids already contain spending", () => {
  for (const method of ["bls-alaska", "population-weighted-irs"] as const) {
    const year = structuredClone(data);
    const j = year.jurisdictions[0];
    const evidence =
      data.federal.defaults.drivingEfficiency.status === "available"
        ? data.federal.defaults.drivingEfficiency.evidence
        : assert.fail();
    j.jurisdiction = method === "bls-alaska" ? "US-AK" : "US-NH";
    j.sales.spending = {
      method,
      evidence: { ...evidence, derivation: "Synthetic contract test: spending already expressed in USD/year." },
      incomeUnit: "USD/year",
      familySizeUnit: "count",
      valueUnit: "USD/year",
      rows: [{ incomeFrom: 0, incomeThrough: null, familySizeFrom: 1, familySizeThrough: null, value: 12000 }],
    };
    const checked = validateYear(year);
    const s = scenario(j.jurisdiction);
    assert.equal(available(resolve(s, [100000], [0], checked).annualTaxableSpending), golden.fallbackSpending);
  }
  const dc = {
    ...column("US-CA"),
    jurisdiction: "US-DC" as const,
    localIncome: {
      status: "inapplicable" as const,
      reason: "DC has no county/city levies",
      evidence: { sources: ["p4-fed-model-defaults"], vintage: "2026", basis: "published" as const, estimated: false },
    },
  };
  const s = scenario("US-DC");
  const q = resolve(s);
  const inputs = resolveJurisdictionInputs({ scenario: s, quantities: q, data: dc });
  const lines = calculateDefaultTaxes({ scenario: s, quantities: q, inputs, data: dc, federal: data.federal });
  assert.equal(lines[1].status, "inapplicable");
  assert.equal(lines[2].status, "inapplicable");
  const zero = scenario("US-DC", [0]);
  const zeroLines = calculateDefaultTaxes({ scenario: zero, quantities: q, inputs, data: dc, federal: data.federal });
  assert.equal(zeroLines[1].status, "inapplicable");
  assert.equal(zeroLines[2].status, "inapplicable");
});
