import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { cpiSchema } from "../src/data/cpi.ts";
import { loadCpi, loadYear } from "../src/data/load.ts";
import { historyComparison, scaleHousehold } from "../src/engine/history.ts";
import { blank, compute, type Household, type Province } from "../src/engine/index.ts";

// Preserve the original synthetic specimens when real 2025 data later gains historical carbon programs.
const withoutCarbon = () => {
  const data = loadYear(2025);
  for (const p of data.provinces) delete p.carbon;
  return data;
};

const input: Household = {
  people: [{ ...blank(100000), cg: -4000, ed: 2000, ded: 3000, rrsp: 5000, fhsa: 12000 }, blank(20000)],
  active: 0,
  spouse: true,
  adults: 2,
  kids: 2,
  under6: 1,
  useBpa: true,
  useCredits: true,
  whRate: 0.15,
  homeValue: 600000,
  rent: 1500,
  monthlySpending: 2500,
  propertyRates: { ON: 0.01 },
  driving: { km: 12000, lPer100km: 8 },
};

test("annual CPI matches Statistics Canada's published Canada all-items observations", () => {
  // Table18-10-0005-01, vectorv41693271; downloaded CSV is cached in2025/sources/cpi-canada-all-items.txt.
  assert.deepEqual(loadCpi().values, {
    2019: 136,
    2020: 137,
    2021: 141.6,
    2022: 151.2,
    2023: 157.1,
    2024: 160.9,
    2025: 164.2,
  });
  assert.throws(() => cpiSchema.parse({ ...loadCpi(), values: { 2025: 0 } }));
});

test("real-income conversion scales all money including losses and claims, preserving household and driving", () => {
  const before = structuredClone(input);
  const scaled = scaleHousehold(input, 0.5);
  assert.equal(scaled.people[0].ord, 50000);
  assert.equal(scaled.people[0].cg, -2000);
  assert.equal(scaled.people[0].ded, 1500);
  assert.equal(scaled.people[0].rrsp, 2500);
  assert.equal(scaled.people[0].fhsa, 6000);
  assert.equal(scaled.homeValue, 300000);
  assert.equal(scaled.rent, 750);
  assert.equal(scaled.monthlySpending, 1250);
  assert.equal(scaled.kids, 2);
  assert.equal(scaled.under6, 1);
  assert.equal(scaled.whRate, 0.15);
  assert.deepEqual(scaled.propertyRates, input.propertyRates);
  assert.deepEqual(scaled.driving, input.driving);
  assert.deepEqual(input, before);
});

test("history converts tax back to base-year dollars, keeps nominal inputs fixed and omits unpublished CPI", () => {
  const recent = withoutCarbon();
  const older = { ...recent, year: 2019 };
  const current = loadYear(2026);
  const cpi = { ...loadCpi(), values: { 2019: 50, 2025: 100 } };
  const hh = {
    ...input,
    people: [blank(100000)],
    adults: 1,
    kids: 0,
    under6: 0,
    homeValue: 0,
    rent: 0,
    monthlySpending: 0,
  };
  const real = historyComparison([current, recent, older], cpi, hh, ["ON"], "real");
  assert.deepEqual(real.omittedYears, [2026]);
  assert.deepEqual(
    real.rows.map(r => r.year),
    [2019, 2025],
  );
  const on = recent.provinces.find(p => p.code === "ON");
  assert.ok(on);
  const halfIncomeTax = compute(recent, on, { ...hh, people: [blank(50000)] });
  assert.equal(real.rows[0].provinces[0].tax, halfIncomeTax.total * 2);
  assert.equal(real.rows[0].provinces[0].income, 100000);
  assert.equal(real.rows[0].provinces[0].rate, halfIncomeTax.avg);
  const nominal = historyComparison([current, recent, older], cpi, hh, ["ON"], "nominal");
  assert.equal(nominal.rows.length, 3);
  assert.equal(nominal.rows[0].provinces[0].tax, nominal.rows[1].provinces[0].tax);
  assert.equal(real.rows[1].provinces[0].tax, nominal.rows[1].provinces[0].tax);
  assert.notEqual(real.rows[0].provinces[0].tax, nominal.rows[0].provinces[0].tax);
});

test("history tax components match the single-year result and sum to net tax in both dollar modes", () => {
  const years = [2019, 2023, 2025, 2026].map(loadYear);
  const cpi = loadCpi();
  const household = { ...input, people: [{ ...input.people[0], fd: 4000 }, input.people[1]] };
  for (const mode of ["nominal", "real"] as const) {
    const comparison = historyComparison(years, cpi, household, ["AB", "ON", "QC"], mode);
    for (const { year, factor, provinces } of comparison.rows) {
      const data = years.find(y => y.year === year);
      assert.ok(data);
      const scaled = scaleHousehold(household, factor);
      for (const { code, tax, gross, afterTax, breakdown } of provinces) {
        const province: Province | undefined = data.provinces.find(p => p.code === code);
        assert.ok(province);
        const result = compute(data, province, scaled);
        const label = `${year} ${code} ${mode}`;
        assert.deepEqual(
          breakdown,
          {
            fed: result.fed / factor,
            prov: result.prov / factor,
            wh: result.wh / factor,
            payroll: result.payroll / factor,
            sales: result.sales / factor,
            property: result.property / factor,
            fuel: (result.fuel?.total ?? 0) / factor,
            carbon: (result.carbon?.total ?? 0) / factor,
            benefits: 0 - result.benefits / factor,
          },
          label,
        );
        const sum = Object.values(breakdown).reduce((total, component) => total + component, 0);
        assert.ok(Math.abs(sum - tax) < 1e-8, `${label}: components add up to ${sum}, net tax is ${tax}`);
        assert.ok(Math.abs(gross - (sum - breakdown.benefits)) < 1e-8, `${label}: gross excludes benefits`);
        assert.ok(Math.abs(afterTax - (result.cash / factor - tax)) < 1e-8, `${label}: cash left after net tax`);
      }
    }
  }
});

test("real conversion scales childcare money while preserving missing values, ages and eligibility", () => {
  const hh: Household = {
    ...input,
    childcare: {
      mode: "manual",
      children: [
        { age: 3, expenses: 10000, qcEligibleExpenses: 4000, disabilityTaxCredit: true },
        { age: 8, expenses: 0 },
      ],
      earnedIncome: [20000, null],
      manualClaims: [8000, 0],
      declaredAnnualExpenses: 10000,
    },
  };
  const before = structuredClone(hh);
  const result = scaleHousehold(hh, 0.5).childcare;
  assert.deepEqual(result, {
    mode: "manual",
    children: [
      { age: 3, expenses: 5000, qcEligibleExpenses: 2000, disabilityTaxCredit: true },
      { age: 8, expenses: 0, qcEligibleExpenses: undefined },
    ],
    earnedIncome: [10000, null],
    manualClaims: [4000, 0],
    declaredAnnualExpenses: 5000,
  });
  assert.deepEqual(hh, before);
  assert.throws(() => scaleHousehold(hh, 0));
  assert.throws(() => scaleHousehold(hh, Infinity));
});

test("history golden: independently calculated progressive tax and monetary conversion", () => {
  // This deliberately synthetic tax system isolates CPI conversion from Canadian tax-rule changes.
  // Foreign dividends have no payroll, withholding is zero, and credits/benefits are disabled.
  const base = withoutCarbon();
  const ab = base.provinces.find(p => p.code === "AB");
  assert.ok(ab);
  const specimen = {
    ...base,
    federal: {
      ...base.federal,
      brackets: [
        [50000, 0.1],
        [Infinity, 0.2],
      ] as [number, number][],
    },
    provinces: [
      { ...ab, brackets: [[Infinity, 0]] as [number, number][], propertyTax: { ...ab.propertyTax, rate: 0.01 } },
    ],
  };
  const years = [2019, 2025, 2026].map(year => ({ ...specimen, year }));
  const hh: Household = {
    ...input,
    people: [{ ...blank(0), fd: 100000 }],
    spouse: false,
    adults: 1,
    kids: 0,
    under6: 0,
    useBpa: false,
    useCredits: false,
    whRate: 0,
    homeValue: 200000,
    rent: 0,
    monthlySpending: 1000,
    propertyRates: undefined,
    driving: undefined,
  };
  const cpi = { ...loadCpi(), values: { 2019: 50, 2025: 100 } };
  const expected = JSON.parse(fs.readFileSync(new URL("./golden/features/history.json", import.meta.url), "utf8"));
  for (const mode of ["real", "nominal"] as const) {
    const comparison = historyComparison(years, cpi, hh, ["AB"], mode);
    assert.deepEqual(
      {
        ...comparison,
        rows: comparison.rows.map(row => ({
          ...row,
          provinces: row.provinces.map(({ code, name, income, tax, rate }) => ({ code, name, income, tax, rate })),
        })),
      },
      expected[mode],
    );
    // The first $50,000 is taxed at 10%, the next $50,000 at 20%. The old real row earns $50,000 before conversion.
    // Alberta sales tax is $1,000 × 12 × 5% and property tax is $200,000 × 1%, in the displayed dollars.
    for (const row of comparison.rows) {
      const gross = mode === "real" && row.year === 2019 ? 12600 : 17600;
      assert.equal(row.provinces[0].gross, gross);
      assert.equal(row.provinces[0].afterTax, 100000 - gross);
      assert.deepEqual(row.provinces[0].breakdown, {
        fed: mode === "real" && row.year === 2019 ? 10000 : 15000,
        prov: 0,
        wh: 0,
        payroll: 0,
        sales: 600,
        property: 2000,
        fuel: 0,
        carbon: 0,
        benefits: 0,
      });
    }
  }
});

test("history claims goldens: scaled deductions and childcare flow through unchanged annual caps", () => {
  const data = withoutCarbon();
  const ab = data.provinces.find(p => p.code === "AB");
  assert.ok(ab);
  // Synthetic income-tax-only system, retaining the sourced 2025 federal childcare limits.
  const specimen = {
    ...data,
    federal: {
      ...data.federal,
      brackets: [
        [50000, 0.1],
        [Infinity, 0.2],
      ] as [number, number][],
      employmentAmount: 0,
      payroll: {
        ...data.federal.payroll,
        cpp: { ...data.federal.payroll.cpp, base: 0, enh1: 0, enh2: 0 },
        ei: { ...data.federal.payroll.ei, rate: 0 },
      },
      childBenefit: { ...data.federal.childBenefit, perChildUnder6: 0, perChild6to17: 0 },
    },
    provinces: [
      {
        ...ab,
        brackets: [[Infinity, 0]] as [number, number][],
        childBenefit: undefined,
        propertyTax: { ...ab.propertyTax, rate: 0.01 },
      },
    ],
  };
  const hh: Household = {
    ...input,
    people: [blank(100000)],
    spouse: false,
    adults: 1,
    kids: 1,
    under6: 1,
    useBpa: false,
    useCredits: false,
    whRate: 0,
    homeValue: 200000,
    rent: 0,
    monthlySpending: 1000,
    propertyRates: undefined,
    driving: undefined,
  };
  const fixture: Record<
    string,
    {
      expenses?: number;
      earned?: number;
      claim?: number;
      realOldTax: number;
      nominalTax: number;
    }
  > = JSON.parse(fs.readFileSync(new URL("./golden/features/history-claims.json", import.meta.url), "utf8"));
  const years = [2019, 2025].map(year => ({ ...specimen, year }));
  const cpi = { ...loadCpi(), values: { 2019: 50, 2025: 100 } };
  for (const [id, c] of Object.entries(fixture)) {
    const household = structuredClone(hh);
    if (id === "deductions") {
      household.people[0].ded = 3000;
      household.people[0].rrsp = 5000;
      household.people[0].fhsa = 12000;
    } else {
      assert.ok(c.expenses !== undefined);
      household.childcare = {
        mode: id === "manual" ? "manual" : "automatic",
        children: [{ age: 3, expenses: c.expenses }],
        declaredAnnualExpenses: c.expenses,
      };
      if (id === "manual") {
        assert.ok(c.claim !== undefined);
        household.childcare.manualClaims = [c.claim];
      } else {
        assert.ok(c.earned !== undefined);
        household.childcare.earnedIncome = [c.earned];
      }
    }
    const real = historyComparison(years, cpi, household, ["AB"], "real");
    const nominal = historyComparison(years, cpi, household, ["AB"], "nominal");
    const rounded = (n: number) => Math.round(n * 10000) / 10000;
    assert.equal(rounded(real.rows[0].provinces[0].tax), c.realOldTax, `${id}: real old year`);
    assert.equal(rounded(real.rows[1].provinces[0].tax), c.nominalTax, `${id}: real base year`);
    for (const row of nominal.rows)
      assert.equal(rounded(row.provinces[0].tax), c.nominalTax, `${id}: nominal ${row.year}`);
  }
});
