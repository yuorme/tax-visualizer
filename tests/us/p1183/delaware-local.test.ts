import assert from "node:assert/strict";
import test from "node:test";
import { defaultUsScenario } from "../../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import type { TaxLine } from "../../../src/us/contracts/stages.ts";
import { validateYear } from "../../../src/us/data/load.ts";
import type { JurisdictionData } from "../../../src/us/data/schema.ts";
import { deCityWageTax, workerCityWageTax } from "../../../src/us/engine/defaults/delaware.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { wageComparison } from "../../../src/us/ui/wages/estimate.ts";
import { showEstimate } from "../../../src/us/ui/wages/result.ts";
import { near, year } from "../p414-south-central/production.ts";
import golden from "./golden.json" with { type: "json" };

type Available = Extract<JurisdictionData["localIncome"], { status: "available" }>;
type Local = Available & Required<Pick<Available, "cityWageTaxes" | "population">>;

const de = year.jurisdictions.find(j => j.jurisdiction === "US-DE");
assert.ok(de);
const deData = { ...year, jurisdictions: [de] };

const expectedAssumption =
  "Wilmington’s wage tax on each worker’s pay after Section 125 pretax health premiums, weighted by where Delaware residents live. " +
  "Traditional and Roth 401(k) contributions and after-tax premiums remain taxable; pensions and Social Security are exempt. " +
  "Assumes work in the city of residence.";

function makeScenario(
  wages: readonly number[],
  options: {
    home?: UsScenario["home"];
    launch?: boolean;
    overrides?: Omit<NonNullable<UsScenario["homeOverrides"]>, "home" | "year">;
    age?: number;
    premiums?: readonly number[];
    treatments?: readonly ("section125" | "after-tax")[];
    traditional401k?: readonly number[];
    roth401k?: readonly number[];
    pension?: number;
    dePension?: UsScenario["filingUnit"]["adults"][number]["dePension"];
    socialSecurity?: { gross: number; taxable: number; nontaxable: number };
  } = {},
): UsScenario {
  const base = defaultUsScenario();
  const home = options.home ?? "US-DE";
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
        ...(options.premiums?.[i] !== undefined && { annualHealthPremium: options.premiums[i] }),
        ...(options.treatments?.[i] !== undefined && { healthPremiumTreatment: options.treatments[i] }),
        ...(options.traditional401k?.[i] !== undefined && { traditional401kAnnual: options.traditional401k[i] }),
        ...(options.roth401k?.[i] !== undefined && { roth401kAnnual: options.roth401k[i] }),
        ...(i === 0 && options.pension !== undefined && { annualQualifyingPension: options.pension }),
        ...(i === 0 && options.dePension !== undefined && { dePension: options.dePension }),
        ...(i === 0 && options.socialSecurity && { socialSecurityBenefits: options.socialSecurity }),
      })),
    },
  };
}

// Independent calculations in docs/verification/2026/us/p1183-de.md.
for (const entry of golden) {
  test(`DE golden: ${entry.label}`, () => {
    const scenario = makeScenario(entry.wages, {
      home: entry.comparison ? "US-CA" : "US-DE",
      premiums: entry.premiums,
      treatments: entry.treatments as ("section125" | "after-tax")[] | undefined,
      traditional401k: entry.traditional401k,
      roth401k: entry.roth401k,
      overrides: entry.comparison ? { cityEffectivePercentOfGross: 1 } : undefined,
    });
    const result = wageComparison({ scenario, destination: entry.comparison ? "US-DE" : undefined }, year);
    const column = entry.comparison ? result.destination : result.home;
    assert.equal(column.status, "available");
    assert.equal(column.tax.status, "complete");
    const line: TaxLine | undefined = column.tax.lines.find(l => l.id === "city-income");
    assert.ok(line && line.amount !== undefined);
    near(line.amount, entry.city, entry.label);
    assert.equal(line.householdLocal, true);
    assert.equal(line.independentOfReturn, true);
    assert.equal(line.assumption, expectedAssumption);
    assert.equal(column.tax.lines.find(l => l.id === "county-income")?.amount, 0);
    if (entry.netYearlyTax !== undefined) {
      assert.equal(column.tax.netYearlyTax.toFixed(2), entry.netYearlyTax.toFixed(2), `${entry.label} total`);
    }
  });
}

test("DE Wilmington per-worker wage tax excludes §125, floors at zero, and keeps 401(k)", () => {
  const local = de.localIncome;
  assert.equal(local.status, "available");
  assert.ok(local.cityWageTaxes);
  const wilmington = local.cityWageTaxes.cities.wilmington;
  assert.ok(wilmington);
  assert.equal(wilmington.rate.status, "available");
  assert.equal(wilmington.rate.value, 0.0125);
  assert.equal(workerCityWageTax({ grossAnnualWages: 0, section125Reduction: 0 }, wilmington), 0);
  assert.equal(workerCityWageTax({ grossAnnualWages: 100000, section125Reduction: 0 }, wilmington), 1250);
  assert.equal(workerCityWageTax({ grossAnnualWages: 100000, section125Reduction: 24000 }, wilmington), 950);
  assert.equal(workerCityWageTax({ grossAnnualWages: 10000, section125Reduction: 10000 }, wilmington), 0);
  assert.equal(workerCityWageTax({ grossAnnualWages: 10000, section125Reduction: 15000 }, wilmington), 0);
});

test("DE retired household with pension and Social Security pays $0 Wilmington wage tax", () => {
  const scenario = makeScenario([0], {
    age: 70,
    launch: true,
    pension: 20000,
    socialSecurity: { gross: 24000, taxable: 3500, nontaxable: 20500 },
  });
  const [bar] = calculateHousehold(scenario, deData).results;
  assert.equal(bar.tax.status, "complete");
  const city = bar.tax.lines.find(l => l.id === "city-income");
  assert.ok(city);
  assert.equal(city.amount, 0);
  assert.equal(city.householdLocal, true);
  assert.equal(city.independentOfReturn, true);
  assert.equal(city.assumption, expectedAssumption);
});

test("DE entered local percentage replaces Wilmington default on gross wages, including explicit 0%", () => {
  for (const percent of [0, 1]) {
    const scenario = makeScenario([100000], {
      premiums: [24000],
      overrides: { cityEffectivePercentOfGross: percent },
    });
    const [bar] = calculateHousehold(scenario, deData).results;
    assert.equal(bar.tax.status, "complete");
    const city = bar.tax.lines.find(l => l.id === "city-income");
    assert.ok(city && city.amount !== undefined);
    near(city.amount, 1000 * percent, `entered ${percent}%`);
    assert.equal(city.householdLocal, undefined);
    assert.equal(city.independentOfReturn, undefined);
    assert.equal(city.assumption, undefined);
  }
});

test("DE keeps Wilmington wage tax in an incomplete return's subtotal because no unanswered election can change it", () => {
  // Single age-65 renter: $60k wages, $10k §125 premium -> $50k taxable wages; unclassified $20k pension.
  // FICA $50,000 × 7.65% = $3,825, Paid Leave $50,000 × 0.4% = $200, Wilmington $50,000 × 918.9 / 1,059,952 = $43.346302.
  const payroll = 3825 + 200;
  const cityExpected = (50000 * 918.9) / 1059952;
  for (const home of ["US-DE", "US-TX"] as const) {
    const s = makeScenario([60000], { home, age: 65, premiums: [10000], pension: 20000, dePension: "unclassified" });
    s.household = { annualTaxableSpending: 0, annualMiles: 0 };
    const view = wageComparison({ scenario: s, destination: home === "US-DE" ? undefined : "US-DE" }, year);
    const column = home === "US-DE" ? view.home : view.destination;
    assert.equal(column.status, "available");
    const { tax } = column;
    assert.equal(tax.status, "incomplete");
    assert.equal(tax.netYearlyTax, null);
    assert.match(JSON.stringify(tax.gaps), /annualQualifyingPension/);
    assert.ok(!JSON.stringify(tax.gaps).includes("city-income"));
    const city = tax.lines.find(l => l.id === "city-income");
    near(city?.amount ?? Number.NaN, cityExpected, home);
    near(tax.knownTaxSubtotal, payroll + cityExpected, `${home} subtotal`);
    assert.equal(tax.knownTaxSubtotal.toFixed(2), "4068.35");
  }

  // An entered percentage still replaces the default during an incomplete return.
  const entered = makeScenario([60000], {
    age: 65,
    premiums: [10000],
    pension: 20000,
    dePension: "unclassified",
    overrides: { cityEffectivePercentOfGross: 1 },
  });
  const [overridden] = calculateHousehold(entered, deData).results;
  assert.equal(overridden.tax.status, "incomplete");
  const enteredCity = overridden.tax.lines.find(l => l.id === "city-income");
  assert.equal(enteredCity?.amount, 600);
  assert.equal(enteredCity?.householdLocal, undefined);
  assert.equal(enteredCity?.independentOfReturn, undefined);
});

test("DE Wilmington line and tooltip cite authority, rate, wage-base rule and resident counts", () => {
  const estimate = wageComparison({ scenario: makeScenario([100000], { premiums: [24000] }) }, deData);
  assert.equal(estimate.home.status, "available");
  const line = estimate.home.tax.lines.find(l => l.id === "city-income");
  assert.ok(line?.amount !== undefined);
  const cited = new Set(line.evidence.flatMap(e => e.sources));
  for (const id of [
    "p4-sa-de-local-authority",
    "p4-sa-fix-de-wilmington",
    "p1183-de-wilmington-wage",
    "p4-sa-census-places",
    "p4-sa-census-counties",
  ]) {
    assert.ok(cited.has(id), id);
    assert.ok(estimate.sources[id], `${id} has no tooltip text`);
  }
});

test("DE topic field shows estimated household dollar tax rather than misleading benchmark percent", () => {
  const scenario = makeScenario([100000], { premiums: [24000] });
  const estimate = wageComparison({ scenario }, deData);
  const fields = fieldsFor("Household", scenario, viewSchema.parse({}), estimate);
  const cityField = fields.find(f => f.id === "cityEffectivePercentOfGross");
  assert.ok(cityField?.hint);
  assert.equal(cityField.effective, "Estimated tax $65.89");
  assert.ok(!cityField.effective.includes("%"));
  assert.ok(cityField.hint.startsWith(expectedAssumption));
  assert.match(cityField.hint, /Enter a percentage of household gross wages to replace this estimate\./);
});

test("DE result row hides benchmark percent and keeps explanation in tooltip only", () => {
  type FakeEl = {
    tag: string;
    textContent: string;
    className: string;
    type: string;
    href: string;
    open: boolean;
    isConnected: boolean;
    dataset: Record<string, string | undefined>;
    attrs: Record<string, string>;
    children: (FakeEl | string)[];
    append: (...nodes: (FakeEl | string)[]) => void;
    replaceChildren: () => void;
    setAttribute: (name: string, value: string) => void;
  };
  const makeEl = (tag: string): FakeEl => {
    const el: FakeEl = {
      tag,
      textContent: "",
      className: "",
      type: "",
      href: "",
      open: false,
      isConnected: false,
      dataset: {},
      attrs: {},
      children: [],
      append(...nodes) {
        for (const n of nodes) {
          this.children.push(n);
          if (typeof n === "string") this.textContent += n;
        }
      },
      replaceChildren() {
        this.children.length = 0;
        this.textContent = "";
      },
      setAttribute(name, value) {
        this.attrs[name] = value;
      },
    };
    return el;
  };
  const findAll = (root: FakeEl, pred: (el: FakeEl) => boolean): FakeEl[] => {
    const out: FakeEl[] = [];
    if (pred(root)) out.push(root);
    for (const c of root.children) if (typeof c !== "string") out.push(...findAll(c, pred));
    return out;
  };
  const prevDoc = (globalThis as { document?: unknown }).document;
  (globalThis as { document?: unknown }).document = {
    createElement: makeEl,
    createDocumentFragment: () => makeEl("fragment"),
  };
  try {
    const scenario = makeScenario([100000], { premiums: [24000] });
    const estimate = wageComparison({ scenario }, deData);
    const root = makeEl("div");
    showEstimate(root as unknown as HTMLElement, estimate.home, "US-DE", estimate.sources);
    const dd = findAll(root, el => el.tag === "dd" && el.dataset.line === "city-income")[0];
    assert.ok(dd);
    assert.equal(dd.textContent, "$66 · Default");
    const dl = findAll(root, el => el.tag === "dl")[0];
    assert.ok(dl);
    const ddIndex = dl.children.indexOf(dd);
    const dt = dl.children[ddIndex - 1] as FakeEl;
    assert.equal(dt.tag, "dt");
    assert.equal(dt.textContent, "City income tax ");
    const tip = findAll(dt, el => el.tag === "button" && el.className === "info")[0];
    assert.ok(tip?.dataset.tip?.startsWith(expectedAssumption));

    const overrideEstimate = wageComparison(
      { scenario: makeScenario([100000], { premiums: [24000], overrides: { cityEffectivePercentOfGross: 1 } }) },
      deData,
    );
    showEstimate(root as unknown as HTMLElement, overrideEstimate.home, "US-DE", overrideEstimate.sources);
    const ovDd = findAll(root, el => el.tag === "dd" && el.dataset.line === "city-income")[0];
    assert.equal(ovDd?.textContent, "$1,000 at 1% · User-entered");
  } finally {
    if (prevDoc === undefined) delete (globalThis as { document?: unknown }).document;
    else (globalThis as { document?: unknown }).document = prevDoc;
  }
});

test("DE reports each missing fact instead of pricing Wilmington tax without it", () => {
  const broken = structuredClone(year);
  const brokenDe = broken.jurisdictions.find(j => j.jurisdiction === "US-DE");
  assert.ok(brokenDe && brokenDe.localIncome.status === "available" && brokenDe.localIncome.cityWageTaxes);
  delete brokenDe.localIncome.cityWageTaxes.cities.wilmington;
  assert.throws(() => validateYear(broken), /city wage tax schedules must match/);

  const baseWorkers = {
    status: "complete" as const,
    value: [
      {
        workerId: "adult-1",
        grossAnnualWages: 100000,
        federalIncomeWages: 76000,
        socialSecurityWages: 76000,
        medicareWages: 76000,
        section125Reduction: 24000,
        traditional401kReduction: 0,
        roth401kPayment: 0,
        healthPremium: {
          status: "available" as const,
          value: 24000,
          unit: "USD/year" as const,
          origin: "User-entered" as const,
          estimated: false as const,
        },
        healthPremiumTreatment: "section125" as const,
        treatmentOrigin: "User-entered" as const,
        traditional401k: {
          status: "available" as const,
          value: 0,
          unit: "USD/year" as const,
          origin: "Default" as const,
          evidence: { sources: ["p4-fed-model-defaults"], vintage: "2026", basis: "derived" as const, estimated: true },
        },
        roth401k: {
          status: "available" as const,
          value: 0,
          unit: "USD/year" as const,
          origin: "Default" as const,
          evidence: { sources: ["p4-fed-model-defaults"], vintage: "2026", basis: "derived" as const, estimated: true },
        },
      },
    ],
  };

  const price = (
    change: (local: Local) => void,
    workers: typeof baseWorkers | { status: "incomplete"; gaps: { path: string; reason: string }[] } = baseWorkers,
  ) => {
    const data = structuredClone(de);
    assert.ok(data.localIncome.status === "available" && data.localIncome.cityEffectivePercentOfGross);
    const { cityEffectivePercentOfGross: percent } = data.localIncome;
    assert.equal(percent.status, "available");
    change(data.localIncome as Local);
    return deCityWageTax(data, workers, { ...percent, origin: "Default" });
  };
  const gone = <U extends string>(unit: U) => ({ status: "missing", unit, reason: "Removed" }) as const;
  assert.equal(price(() => {})?.status, "available");

  const incomplete = price(() => {}, {
    status: "incomplete",
    gaps: [{ path: "healthPremium", reason: "Missing premium" }],
  });
  assert.equal(incomplete?.status, "missing");
  assert.equal(incomplete.reason, "Missing premium");

  const cases: Array<[string, (local: Local) => void]> = [
    ["Missing Delaware city wage tax schedule for wilmington", l => delete l.cityWageTaxes.cities.wilmington],
    [
      "Missing Delaware city wage tax rate for wilmington",
      l => {
        l.cityWageTaxes.cities.wilmington.rate = gone("fraction");
      },
    ],
    [
      "Missing Delaware population",
      l => {
        l.population.stateTotal = gone("count");
      },
    ],
    [
      "Missing Delaware resident count for wilmington",
      l => {
        const area = l.population.areas.find(a => a.id === "wilmington");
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
