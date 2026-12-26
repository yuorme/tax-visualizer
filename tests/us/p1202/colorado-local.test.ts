import assert from "node:assert/strict";
import test from "node:test";
import { defaultUsScenario } from "../../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import type { TaxLine } from "../../../src/us/contracts/stages.ts";
import { validateYear } from "../../../src/us/data/load.ts";
import type { JurisdictionData } from "../../../src/us/data/schema.ts";
import { coCityOccupationalFees, workerCityOccupationalFee } from "../../../src/us/engine/defaults/colorado.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { wageComparison } from "../../../src/us/ui/wages/estimate.ts";
import { near, year } from "../p414-west/production.ts";
import golden from "./golden.json" with { type: "json" };

type Available = Extract<JurisdictionData["localIncome"], { status: "available" }>;
type Local = Available & Required<Pick<Available, "fixedMonthlyCityFees" | "population">>;

const co = year.jurisdictions.find(j => j.jurisdiction === "US-CO");
assert.ok(co);
const coData = { ...year, jurisdictions: [co] };

const expectedAssumption =
  "Fixed monthly fees that Denver, Glendale, Greenwood Village and Sheridan charge each worker, weighted by where residents live. " +
  "Assumes 12 months of even pay, worked in the city of residence. " +
  "Fewer or uneven months could change the total by up to $8.64 for one worker or $17.28 for two.";

function makeScenario(
  wages: readonly number[],
  options: {
    home?: UsScenario["home"];
    launch?: boolean;
    overrides?: Omit<NonNullable<UsScenario["homeOverrides"]>, "home" | "year">;
    age?: number;
    pension?: number;
    socialSecurity?: { gross: number; taxable: number; nontaxable: number };
  } = {},
): UsScenario {
  const base = defaultUsScenario();
  const home = options.home ?? "US-CO";
  return {
    ...base,
    home,
    tenure: "renter",
    ...(options.launch && { seniorResidence: "launch-2026" as const }),
    ...(options.overrides && { homeOverrides: { home, year: 2026, ...options.overrides } }),
    filingUnit: {
      ...base.filingUnit,
      filingStatus: wages.length === 2 ? "married-filing-jointly" : "single",
      adults: wages.map((grossAnnualWages, i) => ({
        id: `adult-${i + 1}`,
        age: options.age ?? 35,
        eligibleSsn: true,
        grossAnnualWages,
        ...(i === 0 && options.pension !== undefined && { annualQualifyingPension: options.pension }),
        ...(i === 0 && options.socialSecurity && { socialSecurityBenefits: options.socialSecurity }),
      })),
    },
  };
}

// Independent calculations in docs/verification/2026/us/p1202-co.md.
for (const entry of golden) {
  test(`CO golden: ${entry.label}`, () => {
    const scenario = makeScenario(entry.wages, {
      home: entry.comparison ? "US-CA" : "US-CO",
      launch: entry.launch,
      overrides: entry.comparison ? { cityEffectivePercentOfGross: 1 } : undefined,
    });
    const result = wageComparison({ scenario, destination: entry.comparison ? "US-CO" : undefined }, year);
    const column = entry.comparison ? result.destination : result.home;
    assert.equal(column.status, "available");
    assert.equal(column.tax.status, "complete");
    const line: TaxLine | undefined = column.tax.lines.find(l => l.id === "city-income");
    assert.ok(line && line.amount !== undefined);
    near(line.amount, entry.city, entry.label);
    assert.equal(line.householdLocal, true);
    assert.equal(line.assumption, expectedAssumption);
    assert.equal(column.tax.lines.find(l => l.id === "county-income")?.amount, 0);
  });
}

test("CO city schedules price each city's threshold (one dollar below, at, above) independently", () => {
  const local = co.localIncome;
  assert.equal(local.status, "available");
  assert.ok(local.fixedMonthlyCityFees);
  const { cities, monthsPerYear } = local.fixedMonthlyCityFees;
  assert.equal(monthsPerYear.status, "available");
  assert.equal(monthsPerYear.value, 12);
  // Sheridan charges pay of more than $500. The other cities include pay of exactly their minimum.
  const cases: Array<[string, number, number, number]> = [
    ["greenwood", 3000, 24, 24],
    ["denver", 6000, 69, 69],
    ["sheridan", 6000, 0, 36],
    ["glendale", 9000, 60, 60],
  ];
  assert.deepEqual(Object.keys(cities).sort(), cases.map(([id]) => id).sort());
  for (const [id, annualMin, atMinimum, annualFee] of cases) {
    const city = cities[id];
    assert.ok(city, id);
    assert.equal(workerCityOccupationalFee({ grossAnnualWages: 0 }, city, 12), 0, `${id} zero`);
    assert.equal(workerCityOccupationalFee({ grossAnnualWages: annualMin - 1 }, city, 12), 0, `${id} below`);
    assert.equal(workerCityOccupationalFee({ grossAnnualWages: annualMin }, city, 12), atMinimum, `${id} at`);
    assert.equal(workerCityOccupationalFee({ grossAnnualWages: annualMin + 1 }, city, 12), annualFee, `${id} above`);
  }
  const zeroFloor = {
    ...cities.greenwood,
    monthlyEarningsMinimum: { ...cities.greenwood.monthlyEarningsMinimum, value: 0 },
  };
  assert.equal(workerCityOccupationalFee({ grossAnnualWages: 0 }, zeroFloor, 12), 0, "zero wages even with $0 floor");
  assert.equal(workerCityOccupationalFee({ grossAnnualWages: 1 }, zeroFloor, 12), 24, "positive wages with $0 floor");
});

test("CO retired household with pension and Social Security pays $0 city occupational tax", () => {
  const scenario = makeScenario([0], {
    age: 68,
    launch: true,
    pension: 40000,
    socialSecurity: { gross: 30000, taxable: 22350, nontaxable: 7650 },
  });
  const [bar] = calculateHousehold(scenario, coData).results;
  assert.equal(bar.tax.status, "complete");
  const city = bar.tax.lines.find(l => l.id === "city-income");
  assert.ok(city);
  assert.equal(city.amount, 0);
  assert.equal(city.householdLocal, true);
  assert.equal(city.assumption, expectedAssumption);
});

test("CO entered local percentage replaces the fixed-fee default, including explicit 0%", () => {
  for (const percent of [0, 1]) {
    const scenario = makeScenario([75000], { overrides: { cityEffectivePercentOfGross: percent } });
    const [bar] = calculateHousehold(scenario, coData).results;
    assert.equal(bar.tax.status, "complete");
    const city = bar.tax.lines.find(l => l.id === "city-income");
    assert.ok(city && city.amount !== undefined);
    near(city.amount, 750 * percent, `entered ${percent}%`);
    assert.equal(city.householdLocal, undefined);
    assert.equal(city.assumption, undefined);
  }
});

test("CO keeps the fee in an incomplete return's subtotal because no unanswered question can change it", () => {
  // Two renters aged 23 who leave the disability question blank. FICA $19,000 × 7.65%, FAMLI $19,000 × 0.44%.
  const payroll = 1453.5 + 83.6;
  const fees = (2 * 51_953_541) / 6_012_561;
  for (const home of ["US-CO", "US-TX"] as const) {
    const s = makeScenario([9500, 9500], { home, age: 23 });
    s.household = { annualTaxableSpending: 0, annualMiles: 0 };
    for (const adult of s.filingUnit.adults) adult.annualHealthPremium = 0;
    const view = wageComparison({ scenario: s, destination: home === "US-CO" ? undefined : "US-CO" }, year);
    const column = home === "US-CO" ? view.home : view.destination;
    assert.equal(column.status, "available");
    const { tax } = column;
    assert.equal(tax.status, "incomplete");
    assert.equal(tax.netYearlyTax, null);
    assert.match(JSON.stringify(tax.gaps), /coDisabilityAssistance/);
    assert.ok(!JSON.stringify(tax.gaps).includes("city-income"));
    const city = tax.lines.find(l => l.id === "city-income");
    near(city?.amount ?? Number.NaN, fees, home);
    near(tax.knownTaxSubtotal, payroll + fees, `${home} subtotal`);
    assert.equal(tax.knownTaxSubtotal.toFixed(2), "1554.38");
  }

  // An entered percentage still replaces the fee.
  const entered = makeScenario([15000], { overrides: { cityEffectivePercentOfGross: 1 } });
  const [overridden] = calculateHousehold(entered, coData).results;
  assert.equal(overridden.tax.status, "incomplete");
  const enteredCity = overridden.tax.lines.find(l => l.id === "city-income");
  assert.equal(enteredCity?.amount, 150);
  assert.equal(enteredCity?.householdLocal, undefined);
  assert.equal(enteredCity?.independentOfReturn, undefined);
});

test("CO fee line and tooltip cite every city's sources and the resident counts", () => {
  const estimate = wageComparison({ scenario: makeScenario([75000]) }, coData);
  assert.equal(estimate.home.status, "available");
  const line = estimate.home.tax.lines.find(l => l.id === "city-income");
  assert.ok(line?.amount !== undefined);
  const cited = new Set(line.evidence.flatMap(e => e.sources));
  for (const id of [
    "p1202-co-denver-topic61",
    "p1202-co-glendale-code",
    "p1202-co-glendale-return",
    "p1202-co-greenwood-opt",
    "p1202-co-sheridan-code",
    "p1202-co-sheridan-opt",
    "p4-w-co-aurora-repeal",
    "p4-w-co-places",
    "p4-w-population-west",
  ]) {
    assert.ok(cited.has(id), id);
    assert.ok(estimate.sources[id], `${id} has no tooltip text`);
  }
});

test("CO topic field shows estimated household dollar tax rather than misleading benchmark percent", () => {
  const scenario = makeScenario([300000]);
  const estimate = wageComparison({ scenario }, coData);
  const fields = fieldsFor("Household", scenario, viewSchema.parse({}), estimate);
  const cityField = fields.find(f => f.id === "cityEffectivePercentOfGross");
  assert.ok(cityField?.hint);
  assert.equal(cityField.effective, "Estimated tax $8.64");
  assert.ok(!cityField.effective.includes("%"));
  assert.ok(cityField.hint.startsWith(expectedAssumption));
  assert.match(cityField.hint, /Enter a percentage of household gross wages to replace this estimate\./);
});

test("CO reports each missing fact instead of pricing the fee without it", () => {
  const broken = structuredClone(year);
  const brokenCo = broken.jurisdictions.find(j => j.jurisdiction === "US-CO");
  assert.ok(brokenCo && brokenCo.localIncome.status === "available" && brokenCo.localIncome.fixedMonthlyCityFees);
  delete brokenCo.localIncome.fixedMonthlyCityFees.cities.glendale;
  assert.throws(() => validateYear(broken), /fixed monthly city fee schedules must match/);

  const price = (change: (local: Local) => void) => {
    const data = structuredClone(co);
    assert.ok(data.localIncome.status === "available" && data.localIncome.cityEffectivePercentOfGross);
    const { cityEffectivePercentOfGross: percent } = data.localIncome;
    assert.equal(percent.status, "available");
    change(data.localIncome as Local);
    return coCityOccupationalFees(data, [{ grossAnnualWages: 75000 }], { ...percent, origin: "Default" });
  };
  const gone = <U extends string>(unit: U) => ({ status: "missing", unit, reason: "Removed" }) as const;
  const denver = (local: Local) => local.fixedMonthlyCityFees.cities.denver;
  assert.equal(price(() => {})?.status, "available");
  const cases: Array<[string, (local: Local) => void]> = [
    ["Missing Colorado occupational fee schedule for denver", l => delete l.fixedMonthlyCityFees.cities.denver],
    [
      "Missing Colorado occupational fee or minimum for denver",
      l => {
        denver(l).monthlyFee = gone("USD/month");
      },
    ],
    [
      "Missing Colorado occupational fee or minimum for denver",
      l => {
        denver(l).monthlyEarningsMinimum = gone("USD/month");
      },
    ],
    [
      "Missing Colorado occupational fee calendar months",
      l => {
        l.fixedMonthlyCityFees.monthsPerYear = gone("months");
      },
    ],
    [
      "Missing Colorado population",
      l => {
        l.population.stateTotal = gone("count");
      },
    ],
    [
      "Missing Colorado resident count for denver",
      l => {
        const area = l.population.areas.find(a => a.id === "denver");
        assert.ok(area);
        area.residents = gone("count");
      },
    ],
  ];
  for (const [reason, change] of cases) {
    const result = price(change);
    assert.ok(result?.status === "missing", reason);
    assert.equal(result.reason, reason);
  }
});
