import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { stringify } from "yaml";
import { changeHome, overridesFor, parseScenario } from "../../../src/us/contracts/household.ts";
import { datumSchema, evidenceSchema, jurisdictionSchema } from "../../../src/us/contracts/values.ts";
import { loadYear, regions, validateYear } from "../../../src/us/data/load.ts";
import { parameterSchema, type UsYearData } from "../../../src/us/data/schema.ts";

const root = path.join(import.meta.dirname, "inputs");
const read = (name: string) => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, name), "utf8"));
const fixture = () => loadYear(2026, root);
const evidence = { sources: ["fixture"], vintage: "2026", basis: "published", estimated: false } as const;
const datum = (value: number) => ({
  status: "available" as const,
  value,
  unit: "USD/US-gallon" as const,
  evidence: { ...evidence, sources: [...evidence.sources] },
});

test("hand-written contract golden preserves missing, sourced zero, omitted entry and explicit zero", () => {
  const data = fixture();
  const scenario = parseScenario(read("scenario.json"));
  const moved = changeHome(scenario, "US-CA");
  const returned = changeHome(moved, "US-TX");
  const column = data.jurisdictions[0];
  const schedule = column.incomeTax.schedule;
  const amount = schedule.status === "available" ? schedule.programs[0].params.amount : null;
  assert.ok(amount && typeof amount === "object" && "value" in amount);
  const premiums = data.federal.defaults.health;
  assert.deepEqual(
    {
      year: data.year,
      jurisdictions: data.jurisdictions.map(j => j.jurisdiction),
      premiumDefaults: [premiums.singleAnnualPremium, premiums.familyAnnualPremium].map(p =>
        p.status === "available" ? p.value : null,
      ),
      scheduleAmount: amount.value,
      salesStatus: column.sales.combinedRate.status,
      premiumEntries: scenario.filingUnit.adults.map(w => w.annualHealthPremium ?? "omitted"),
      spendingEntry: scenario.household.annualTaxableSpending,
      homeOverrides: scenario.homeOverrides,
      afterHomeChange: {
        home: moved.home,
        household: moved.household,
        homeOverrides: moved.homeOverrides ?? "omitted",
      },
      afterReturningHome: { home: returned.home, homeOverrides: returned.homeOverrides ?? "omitted" },
    },
    read("contract-2026.json"),
  );
});

test("all four overrides are home-only; moving clears them permanently and preserves household/worker entries", () => {
  const s = parseScenario(read("scenario.json"));
  assert.deepEqual(overridesFor(s, "US-TX"), s.homeOverrides);
  assert.equal(overridesFor(s, "US-CA"), undefined);
  assert.deepEqual(changeHome(s, "US-TX"), s);
  const moved = changeHome(s, "US-CA");
  assert.deepEqual(moved.filingUnit, s.filingUnit);
  assert.deepEqual(moved.household, s.household);
  assert.equal(changeHome(moved, "US-TX").homeOverrides, undefined);
  assert.ok(s.homeOverrides);
});

test("supported filing statuses, qualifying-child facts, renters and a named premium payer survive restore", () => {
  for (const filingStatus of ["single", "head-of-household", "married-filing-jointly"]) {
    const s = read("scenario.json");
    s.filingUnit.filingStatus = filingStatus;
    if (filingStatus !== "married-filing-jointly") s.filingUnit.adults.pop();
    s.filingUnit.defaultPremiumPayerId = "a";
    s.filingUnit.dependents = [
      {
        id: "child",
        age: 8,
        eligibleSsn: true,
        monthsInHome: 12,
        relationship: "child",
        fullTimeStudent: false,
        permanentlyDisabled: false,
        eitcQualifyingChild: true,
        childTaxCreditQualifyingChild: true,
        otherDependentCreditEligible: false,
      },
    ];
    s.tenure = "renter";
    s.household.monthlyQualifyingRent = 0;
    s.household.qualifyingRentMonths = 0;
    delete s.homeOverrides;
    assert.deepEqual(parseScenario(JSON.parse(JSON.stringify(s))), s);
  }
  const s = read("scenario.json");
  s.filingUnit.defaultPremiumPayerId = "nonmember";
  assert.throws(() => parseScenario(s), /premium payer/);
});

test("scenario edit/restore rejects invalid rates, stale scope, unsupported units and DC local overrides", () => {
  for (const value of [-1, 100.01, NaN, Infinity, -Infinity, null, "", "0"]) {
    const s = read("scenario.json");
    s.homeOverrides.combinedSalesPercent = value;
    assert.throws(() => parseScenario(s));
  }
  for (const value of [0, 100]) {
    const s = read("scenario.json");
    s.homeOverrides.combinedSalesPercent = value;
    assert.equal(parseScenario(s).homeOverrides?.combinedSalesPercent, value);
  }
  const mutations = [
    (s: ReturnType<typeof read>) => {
      s.homeOverrides.home = "US-CA";
    },
    (s: ReturnType<typeof read>) => {
      s.homeOverrides.year = 2025;
    },
    (s: ReturnType<typeof read>) => {
      s.home = s.homeOverrides.home = "US-DC";
    },
    (s: ReturnType<typeof read>) => {
      s.filingUnit.adults.pop();
    },
    (s: ReturnType<typeof read>) => {
      s.filingUnit.adults[1].id = "a";
    },
    (s: ReturnType<typeof read>) => {
      s.filingUnit.adults[0].age = -1;
    },
    (s: ReturnType<typeof read>) => {
      s.filingUnit.adults[0].annualHealthPremium = -1;
    },
    (s: ReturnType<typeof read>) => {
      s.filingUnit.eligibleForFilingStatus = false;
    },
    (s: ReturnType<typeof read>) => {
      s.tenure = "renter";
    },
    (s: ReturnType<typeof read>) => {
      s.household.annualTaxableSpending = null;
    },
    (s: ReturnType<typeof read>) => {
      s.household.unrecognized = 1;
    },
  ];
  for (const mutate of mutations) {
    const s = read("scenario.json");
    mutate(s);
    assert.throws(() => parseScenario(s));
  }
  const cleared = read("scenario.json");
  delete cleared.homeOverrides;
  delete cleared.filingUnit.adults[1].annualHealthPremium;
  assert.equal(parseScenario(cleared).filingUnit.adults[1].annualHealthPremium, undefined);
  assert.equal(parseScenario(JSON.parse(JSON.stringify(cleared))).homeOverrides, undefined);
});

test("datum units, finite values, sources and estimate derivations are validated recursively", () => {
  assert.equal(datumSchema("USD/year").parse({ ...datum(0), unit: "USD/year" }).status, "available");
  for (const bad of [
    { ...datum(0), unit: "percent" },
    { ...datum(Infinity), unit: "USD/year" },
    { ...datum(0), unit: "USD/year", evidence: { ...evidence, sources: [] } },
  ])
    assert.equal(datumSchema("USD/year").safeParse(bad).success, false);
  assert.equal(datumSchema("fraction").safeParse({ ...datum(1.01), unit: "fraction" }).success, false);
  assert.equal(parameterSchema.safeParse({ ...datum(1.5), unit: "multiplier" }).success, true);
  for (const basis of ["derived", "survey-proxy", "carry-forward"]) {
    assert.equal(evidenceSchema.safeParse({ ...evidence, basis }).success, false);
    assert.equal(
      evidenceSchema.safeParse({ ...evidence, basis, estimated: true, derivation: "Hand calculation" }).success,
      true,
    );
  }
  assert.equal(
    parameterSchema.safeParse({ fields: { bracket: [{ ...datum(1), evidence: { ...evidence, sources: [] } }] } })
      .success,
    false,
  );
  assert.equal(parameterSchema.safeParse({ fields: { rate: 0.1 } }).success, false);
});

test("loader rejects unknown references, draft claims, duplicate columns and wrong program stages", () => {
  const mutations: ((d: UsYearData) => void)[] = [
    d => {
      d.sources = {};
    },
    d => {
      d.sources.fixture.publicationStatus = "draft";
    },
    d => {
      d.jurisdictions.push(d.jurisdictions[0]);
    },
    d => {
      const p = d.jurisdictions[0].incomeTax.schedule;
      if (p.status === "available") p.programs[0].evidence.sources = ["unknown"];
    },
  ];
  for (const mutate of mutations) {
    const d = fixture();
    mutate(d);
    assert.throws(() => validateYear(d));
  }
  const raw = JSON.parse(JSON.stringify(fixture()));
  raw.jurisdictions[0].incomeTax.schedule.programs[0].stage = "state-base";
  assert.throws(() => validateYear(raw), /state-schedule/);
  raw.jurisdictions[0].incomeTax.schedule = { status: "missing", reason: "Pending" };
  raw.jurisdictions[0].housing.typo = 0;
  assert.throws(() => validateYear(raw), /typo/);
});

test("program dates are real, tax-year bounded, and nonoverlapping for each program ID", () => {
  for (const [from, through] of [
    ["2026-02-30", "2026-12-31"],
    ["2026-07-01", "2026-01-01"],
    ["2025-01-01", "2026-12-31"],
  ]) {
    const d = fixture();
    const set = d.jurisdictions[0].incomeTax.schedule;
    if (set.status !== "available") throw new Error("bad fixture");
    set.programs[0].effective = { from, through };
    assert.throws(() => validateYear(d));
  }
  const d = fixture();
  const set = d.jurisdictions[0].incomeTax.schedule;
  if (set.status !== "available") throw new Error("bad fixture");
  set.programs.push(structuredClone(set.programs[0]));
  assert.throws(() => validateYear(d), /overlapping dates/);
  set.programs[0].effective.through = "2026-06-30";
  set.programs[1].effective.from = "2026-07-01";
  assert.doesNotThrow(() => validateYear(d));
});

test("state return programs can split joint filers without enabling separate federal returns", () => {
  const d = fixture();
  const set = d.jurisdictions[0].incomeTax.schedule;
  if (set.status !== "available") throw new Error("bad fixture");
  set.programs[0].filingStatuses = ["married-filing-separately"];
  assert.doesNotThrow(() => validateYear(d));
  const federal = { ...set.programs[0], stage: "federal-income" };
  assert.throws(() =>
    validateYear({ ...d, federal: { ...d.federal, incomeTax: { status: "available", programs: [federal] } } }),
  );
});

test("numeric parameter names do not get mistaken for effective-date or source metadata", () => {
  const d = fixture();
  const set = d.jurisdictions[0].incomeTax.schedule;
  if (set.status !== "available") throw new Error("bad fixture");
  const amount = { ...datum(1), unit: "USD/year" as const };
  set.programs[0].params.window = { fields: { from: amount, through: amount, sources: ["a-selector"] } };
  assert.doesNotThrow(() => validateYear(d));
});

test("fuel periods must cover the year contiguously", () => {
  const d = fixture();
  d.federal.gasoline = {
    status: "available",
    salesTaxExcluded: true,
    periods: [
      { effective: { from: "2026-01-01", through: "2026-06-30" }, rate: datum(0) },
      { effective: { from: "2026-07-01", through: "2026-12-31" }, rate: datum(0.1) },
    ],
  };
  assert.doesNotThrow(() => validateYear(d));
  d.federal.gasoline.periods[1].effective.from = "2026-07-02";
  assert.throws(() => validateYear(d), /contiguous/);
  d.federal.gasoline.periods.pop();
  assert.throws(() => validateYear(d), /full tax year/);
});

test("IRS cells require positive matching-vintage heading rates and nonoverlapping grid bounds", () => {
  for (const value of [0, 1.01]) {
    const d = fixture();
    const s = d.jurisdictions[0].sales.spending;
    if (s.method !== "irs-state-cell" || s.headingRate.status !== "available") throw new Error("bad fixture");
    s.headingRate.value = value;
    assert.throws(() => validateYear(d));
  }
  const d = fixture();
  const s = d.jurisdictions[0].sales.spending;
  if (s.method !== "irs-state-cell" || s.headingRate.status !== "available") throw new Error("bad fixture");
  s.headingRate.evidence.vintage = "2024";
  assert.throws(() => validateYear(d), /replace IRS cells and heading rates together/);
  s.headingRate.evidence.vintage = "2025";
  s.rows.push(s.rows[0]);
  assert.throws(() => validateYear(d), /overlap/);
});

test("local rate components and mutually exclusive resident populations must reconcile", () => {
  const d = fixture();
  const local = d.jurisdictions[0].localIncome;
  if (local.status !== "available" || local.cityEffectivePercentOfGross.status !== "available")
    throw new Error("bad fixture");
  local.cityEffectivePercentOfGross.value = 1;
  assert.throws(() => validateYear(d), /reproduce Basic/);
  local.cityEffectivePercentOfGross.value = 0;
  const count = (value: number) => ({ ...datum(value), unit: "count" as const });
  const tax = (value: number) => ({ ...datum(value), unit: "USD/year" as const });
  local.population = {
    stateTotal: count(2),
    areas: [
      {
        id: "all-residents",
        residents: count(1),
        countyAnnualTaxAtBenchmark: tax(0),
        cityAnnualTaxAtBenchmark: tax(0),
        levies: [],
      },
    ],
  };
  assert.throws(() => validateYear(d), /reconcile to state total/);
  local.population.stateTotal = count(1);
  assert.doesNotThrow(() => validateYear(d));
});

test("a DC city-only override is rejected independently of the county field", () => {
  const s = read("scenario.json");
  s.home = "US-DC";
  s.homeOverrides = { home: "US-DC", year: 2026, cityEffectivePercentOfGross: 0 };
  assert.throws(() => parseScenario(s), /DC has no county\/city override/);
});

test("either relief flag value without an actual bill is rejected", () => {
  for (const flag of [false, true]) {
    const s = read("scenario.json");
    s.homeOverrides = { home: "US-TX", year: 2026, propertyReliefAlreadyIncluded: flag };
    assert.throws(() => parseScenario(s), /relief flag requires an actual bill/);
    s.homeOverrides.annualPropertyBill = 0;
    assert.doesNotThrow(() => parseScenario(s));
  }
});

test("estimated derived evidence still requires a derivation", () => {
  assert.throws(
    () => evidenceSchema.parse({ ...evidence, basis: "derived", estimated: true }),
    /explain the derivation/,
  );
});

test("qualified IDs and region lists cover exactly 50 states and DC", () => {
  const all = Object.values(regions).flat();
  assert.equal(all.length, 51);
  assert.deepEqual([...all].sort(), [...jurisdictionSchema.options].sort());
  assert.equal(jurisdictionSchema.safeParse("CA").success, false);
  assert.throws(() => loadYear(2025, root), /2026 only/);
});

test("production loader checks filenames/regions and joins specialist local data without silent replacement", t => {
  const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "us-p3-"));
  t.after(() => fs.rmSync(temporaryRoot, { recursive: true, force: true }));
  fs.cpSync(root, temporaryRoot, { recursive: true });
  const directory = path.join(temporaryRoot, "2026");
  const original = path.join(directory, "south-central/TX.yaml");
  fs.renameSync(original, path.join(directory, "south-central/CA.yaml"));
  assert.throws(() => loadYear(2026, temporaryRoot), /filename/);
  fs.renameSync(path.join(directory, "south-central/CA.yaml"), original);
  fs.mkdirSync(path.join(directory, "west"));
  fs.renameSync(original, path.join(directory, "west/TX.yaml"));
  assert.throws(() => loadYear(2026, temporaryRoot), /wrong region/);
  fs.rmSync(path.join(directory, "west/TX.yaml"));
  const column = fixture().jurisdictions[0];
  const local = column.localIncome;
  column.jurisdiction = "US-OH";
  column.localIncome = { status: "missing", reason: "Specialist owns this" };
  fs.mkdirSync(path.join(directory, "midwest"));
  fs.writeFileSync(path.join(directory, "midwest/OH.yaml"), stringify(column));
  fs.mkdirSync(path.join(directory, "local/oh"), { recursive: true });
  fs.writeFileSync(
    path.join(directory, "local/oh/local-income.yaml"),
    stringify({ year: 2026, jurisdiction: "US-OH", localIncome: local }),
  );
  assert.deepEqual(loadYear(2026, temporaryRoot).jurisdictions[0].localIncome, local);
  column.localIncome = local;
  fs.writeFileSync(path.join(directory, "midwest/OH.yaml"), stringify(column));
  assert.throws(() => loadYear(2026, temporaryRoot), /already owns/);
});

test("credit supplements require an existing jurisdiction, a unique credit and absent parameters", t => {
  const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "us-credit-"));
  t.after(() => fs.rmSync(temporaryRoot, { recursive: true, force: true }));
  fs.cpSync(root, temporaryRoot, { recursive: true });
  const directory = path.join(temporaryRoot, "2026");
  const supplements = path.join(directory, "credit-parameters");
  fs.mkdirSync(supplements);
  const file = path.join(supplements, "TX.yaml");
  fs.writeFileSync(path.join(supplements, "NY.yaml"), "fixture-credit: { refundable: true }");
  assert.throws(() => loadYear(2026, temporaryRoot), /no matching regional jurisdiction/);
  fs.renameSync(path.join(supplements, "NY.yaml"), file);
  assert.throws(() => loadYear(2026, temporaryRoot), /expected one credit program/);

  const column = fixture().jurisdictions[0];
  const { schedule } = column.incomeTax;
  assert.equal(schedule.status, "available");
  const credit = { ...schedule.programs[0], id: "fixture-credit", stage: "state-credit" as const };
  column.incomeTax.credits = { status: "available", programs: [credit] };
  const regional = path.join(directory, "south-central/TX.yaml");
  fs.writeFileSync(regional, stringify(column));
  fs.writeFileSync(file, "fixture-credit: { amount: true }");
  assert.throws(() => loadYear(2026, temporaryRoot), /duplicate parameter fixture-credit.amount/);
  column.housingCredits = { status: "available", programs: [{ ...credit, stage: "housing-credit" }] };
  fs.writeFileSync(regional, stringify(column));
  assert.throws(() => loadYear(2026, temporaryRoot), /expected one credit program/);
});
