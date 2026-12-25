import assert from "node:assert/strict";
import test from "node:test";
import { defaultUsScenario } from "../../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import type { TaxLine } from "../../../src/us/contracts/stages.ts";
import { validateYear } from "../../../src/us/data/load.ts";
import { coCityOccupationalFees, workerCityOccupationalFee } from "../../../src/us/engine/defaults/colorado.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { wageComparison } from "../../../src/us/ui/wages/estimate.ts";
import { near, year } from "../p414-west/production.ts";
import golden from "./golden.json" with { type: "json" };

const co = year.jurisdictions.find(j => j.jurisdiction === "US-CO");
assert.ok(co);
const coData = { ...year, jurisdictions: [co] };

const expectedAssumption =
  "We estimate Colorado city occupational privilege taxes per worker, weighted by residents. " +
  "Assumes full-year work (12 months; worth up to $63.25/worker in Denver, or $7.92/worker statewide, for fewer months), " +
  "working in the city of residence ($0 outside Denver, Glendale, Greenwood Village and Sheridan, or up to $69.00/worker in Denver vs $8.64/worker statewide), " +
  "and even monthly pay (worth up to $63.25/worker in Denver, or $7.92/worker statewide, if pay falls in fewer months).";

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
  const cases: Array<[string, number, number]> = [
    ["greenwood", 3000, 24],
    ["denver", 6000, 69],
    ["sheridan", 6000, 36],
    ["glendale", 9000, 60],
  ];
  for (const [id, annualMin, annualFee] of cases) {
    const city = cities[id];
    assert.ok(city, id);
    assert.equal(workerCityOccupationalFee({ grossAnnualWages: 0 }, city, 12), 0, `${id} zero`);
    assert.equal(workerCityOccupationalFee({ grossAnnualWages: annualMin - 1 }, city, 12), 0, `${id} below`);
    assert.equal(workerCityOccupationalFee({ grossAnnualWages: annualMin }, city, 12), annualFee, `${id} at`);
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

test("CO keeps unpriced default city fee out of incomplete subtotal while retaining entered rate", () => {
  // Blank seniorResidence leaves CO disability assistance unresolved below $20,500 AGI.
  const incomplete = makeScenario([15000]);
  const [bar] = calculateHousehold(incomplete, coData).results;
  assert.equal(bar.tax.status, "incomplete");
  const city = bar.tax.lines.find(l => l.id === "city-income");
  assert.equal(city?.status, "missing");
  assert.equal(city?.householdLocal, true);
  assert.equal(city?.amount, undefined);

  // Entering an explicit percentage prices city-income even when the income return is incomplete.
  const entered = makeScenario([15000], { overrides: { cityEffectivePercentOfGross: 1 } });
  const [overridden] = calculateHousehold(entered, coData).results;
  assert.equal(overridden.tax.status, "incomplete");
  const enteredCity = overridden.tax.lines.find(l => l.id === "city-income");
  assert.equal(enteredCity?.amount, 150);
  assert.equal(enteredCity?.householdLocal, undefined);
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

test("CO schema and engine fail cleanly when fixed-fee data is missing or mismatched", () => {
  const broken = structuredClone(year);
  const brokenCo = broken.jurisdictions.find(j => j.jurisdiction === "US-CO");
  assert.ok(brokenCo && brokenCo.localIncome.status === "available" && brokenCo.localIncome.fixedMonthlyCityFees);
  delete brokenCo.localIncome.fixedMonthlyCityFees.cities.glendale;
  assert.throws(() => validateYear(broken), /fixed monthly city fee schedules must match/);

  const missingFee = structuredClone(co);
  assert.ok(missingFee.localIncome.status === "available" && missingFee.localIncome.fixedMonthlyCityFees);
  missingFee.localIncome.fixedMonthlyCityFees.cities.denver.monthlyFee = {
    status: "missing",
    unit: "USD/month",
    reason: "Missing Denver fee",
  };
  const rate = {
    status: "available" as const,
    origin: "Default" as const,
    unit: "percent" as const,
    value: 0.011521111885600828,
    evidence: missingFee.localIncome.fixedMonthlyCityFees.evidence,
  };
  const result = coCityOccupationalFees(missingFee, [{ grossAnnualWages: 75000 }], rate);
  assert.equal(result?.status, "missing");

  const missingMonths = structuredClone(co);
  assert.ok(missingMonths.localIncome.status === "available" && missingMonths.localIncome.fixedMonthlyCityFees);
  missingMonths.localIncome.fixedMonthlyCityFees.monthsPerYear = {
    status: "missing",
    unit: "months",
    reason: "Missing months",
  };
  assert.equal(coCityOccupationalFees(missingMonths, [{ grossAnnualWages: 75000 }], rate)?.status, "missing");

  const missingResidents = structuredClone(co);
  assert.ok(missingResidents.localIncome.status === "available" && missingResidents.localIncome.population);
  const denverArea = missingResidents.localIncome.population.areas.find(a => a.id === "denver");
  assert.ok(denverArea);
  denverArea.residents = { status: "missing", unit: "count", reason: "Missing residents" };
  assert.equal(coCityOccupationalFees(missingResidents, [{ grossAnnualWages: 75000 }], rate)?.status, "missing");
});
