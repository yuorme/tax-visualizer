// Published 2024 reference values. Official sources are cached in docs/verification/2024/sources/federal-*;
// the combined-rate tables use the same independent secondary publisher as the existing 2025 references.
import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { loadYear } from "../../src/data/load.ts";
import {
  blank,
  ccbOf,
  compute,
  creditsOf,
  type Household,
  payrollOf,
  provincialChildBenefit,
} from "../../src/engine/index.ts";

const year = Number(path.basename(import.meta.filename, ".test.ts"));
const y = loadYear(year);
const prov = (code: string) => {
  const p = y.provinces.find(p => p.code === code);
  if (!p) throw new Error(`no province ${code}`);
  return p;
};
const single = (ord: number, extra: Partial<Household> = {}): Household => ({
  people: [blank(ord)],
  active: 0,
  spouse: true,
  adults: 1,
  kids: 0,
  under6: 0,
  useBpa: true,
  whRate: 0.15,
  useCredits: true,
  homeValue: 0,
  rent: 0,
  monthlySpending: 0,
  ...extra,
});
const near = (actual: number, expected: number, message: string) =>
  assert.ok(Math.abs(actual - expected) < 0.005, `${message}: ${actual} vs ${expected}`);

test(`${year} owner-occupied Moncton levy includes the provincial cost of assessment`, () => {
  // Moncton's budget history and Real Property Tax Act s. 5(2.02) give rates per $100 of assessment.
  const nb = prov("NB");
  const bill = compute(y, nb, single(0, { homeValue: 100_000 })).property;
  near(bill, (1.4231 + 0.0194) * 1_000, "Moncton municipal levy plus cost-of-assessment tax");
  assert.equal(nb.propertyTax.estimated, true);
});

// TaxTips.ca 2024 columns: https://www.taxtips.ca/priortaxrates/tax-rates-2024-2025/<code>.htm
// Cached as reference-rates-<code>.txt. Quebec includes the federal abatement and Ontario includes surtax.
// NT/NU published ordinary rates are 47.05%/44.5%; add the territories' 2% employee payroll tax for this model.
// Dividends and gains are rates per dollar received; the capital-gains proposal did not take effect in 2024.
// Columns: employment income, capital gains, eligible dividends, non-eligible dividends.
const TOP: Record<string, [number, number, number, number]> = {
  BC: [53.5, 26.75, 36.54, 48.89],
  YT: [48, 24, 28.93, 44.04],
  AB: [48, 24, 34.31, 42.31],
  NT: [49.05, 23.53, 28.33, 36.82],
  SK: [47.5, 23.75, 29.64, 41.34],
  MB: [50.4, 25.2, 37.78, 46.67],
  NU: [46.5, 22.25, 33.08, 37.79],
  ON: [53.53, 26.76, 39.34, 47.74],
  QC: [53.31, 26.65, 40.11, 48.7],
  NB: [52.5, 26.25, 32.4, 46.83],
  PE: [51.75, 25.88, 36.2, 47.63],
  NS: [54, 27, 41.58, 48.28],
  NL: [54.8, 27.4, 46.2, 48.96],
};

test(`${year} top marginal rates in all jurisdictions match published tables`, () => {
  for (const [code, expected] of Object.entries(TOP)) {
    const actual = compute(y, prov(code), single(2_000_000)).margBy;
    for (const [i, kind] of (["ord", "cg", "ed", "nd"] as const).entries()) {
      // Published percentages are rounded to two places; avoid floating-point tie-breaking at .005.
      assert.ok(Math.abs(actual[kind] * 100 - expected[i]) <= 0.0051, `${code} ${kind}: ${actual[kind] * 100}`);
    }
  }
});

test("2024 payroll maximums match T4127 tables 8.4–8.10, including the first CPP2/QPP2 year", () => {
  const cpp = payrollOf(y.federal, prov("ON"), blank(100_000));
  near(cpp.base, 3217.5, "CPP base");
  near(cpp.enh, 838, "CPP enhanced: $650 first additional plus $188 second additional");
  near(cpp.ei, 1049.12, "EI maximum");
  const qpp = payrollOf(y.federal, prov("QC"), blank(100_000));
  near(qpp.base, 3510, "QPP base");
  near(qpp.enh, 838, "QPP enhanced");
  near(qpp.ei, 834.24, "Quebec EI maximum");
  near(qpp.qpip, 464.36, "QPIP maximum");
  near(payrollOf(y.federal, prov("ON"), blank(68_500)).enh, 650, "CPP at YMPE before CPP2 starts");
  near(payrollOf(y.federal, prov("ON"), blank(73_200)).enh, 838, "CPP at YAMPE");
});

test("2024 CCB maximums and reductions match T4114 July 2024–June 2025", () => {
  near(ccbOf(y.federal, 36_502, 1, 1), 7787, "under-6 maximum");
  near(ccbOf(y.federal, 36_502, 1, 0), 6570, "age 6–17 maximum");
  // At $80,000 AFNI, use the guide's published fixed reductions and the second-tier reduction of $913.
  // These detect mistakenly using 2025 values, or deriving rounded fixed reductions from the thresholds.
  const expected = [7787 - 2981 - 913 * 0.032, 15574 - 5749 - 913 * 0.057, 23361 - 8091 - 913 * 0.08];
  expected.push(31148 - 9795 - 913 * 0.095);
  for (let kids = 1; kids <= 4; kids++)
    near(ccbOf(y.federal, 80_000, kids, kids), expected[kids - 1], `${kids} children`);
});

const benefits = (code: string, net: number, work: number, couple = false, kids = 0, second = 0) =>
  Object.fromEntries(
    creditsOf(y.federal, prov(code), {
      famNet: net,
      famEmp: work + second,
      couple,
      kids,
      ppl: couple ? [blank(work), blank(second)] : [blank(work)],
      // These form-line specimens supply net income independently of employment/payroll deductions.
      federalNets: couple ? [net - second, second] : [net],
      propTax: 0,
      rent: 0,
    }),
  );

test("2024–25 GST/HST credit matches CRA's calculation sheet and single-parent supplement", () => {
  near(benefits("ON", 25_000, 25_000)["GST/HST credit"], 519, "single maximum");
  near(benefits("ON", 25_000, 25_000, true)["GST/HST credit"], 680, "couple maximum");
  near(benefits("ON", 0, 0, false, 1)["GST/HST credit"], 859, "single parent with one child at zero income");
  near(benefits("ON", 44_324, 44_324, true, 2)["GST/HST credit"], 1038, "couple with two children at threshold");
  near(benefits("ON", 46_324, 46_324, true, 2)["GST/HST credit"], 938, "5% reduction on $2,000");
});

test("2024 Canada Workers Benefit standard and regional schedules give their published maxima", () => {
  // Schedule 6 line 21; QC supplies four separate family types. Working income chosen below phase-out bases.
  for (const [code, singleMax, familyMax] of [
    ["ON", 1590, 2739],
    ["AB", 1704, 2551],
    ["NU", 1578, 2371],
  ] as const) {
    near(benefits(code, 25_000, 25_000)["Canada Workers Benefit"], singleMax, `${code} single`);
    near(benefits(code, 25_000, 25_000, true)["Canada Workers Benefit"], familyMax, `${code} family`);
  }
  near(benefits("QC", 13_000, 13_000)["Canada Workers Benefit"], 3705.38, "QC single");
  near(benefits("QC", 13_000, 13_000, false, 1)["Canada Workers Benefit"], 1986.8, "QC single parent");
  near(benefits("QC", 20_000, 20_000, true)["Canada Workers Benefit"], 5778.52, "QC couple");
  near(benefits("QC", 20_000, 20_000, true, 1)["Canada Workers Benefit"], 3702.59, "QC couple with child");
});

test("2024 CWB reduction thresholds, regional rates and secondary-earner exemption match Schedule 6", () => {
  near(benefits("ON", 27_149, 27_149)["Canada Workers Benefit"], 1440, "standard: $1,590 less 15% of $1,000");
  near(benefits("AB", 26_472, 26_472)["Canada Workers Benefit"], 1554, "AB: $1,704 less 15% of $1,000");
  near(benefits("NU", 27_127, 27_127)["Canada Workers Benefit"], 1538, "NU single: $1,578 less 4% of $1,000");
  near(benefits("NU", 36_957, 36_957, true)["Canada Workers Benefit"], 2291, "NU family: $2,371 less 8% of $1,000");
  near(benefits("QC", 14_829.82, 14_829.82)["Canada Workers Benefit"], 3505.38, "QC: maximum less 20% of $1,000");
  // Line 14 exempts up to $15,955 of the secondary earner's income: AFNI 46,788 - 15,955 = 30,833.
  near(benefits("ON", 46_788, 30_788, true, 0, 16_000)["Canada Workers Benefit"], 2589, "secondary-earner exemption");
});

test("2024 Alberta child benefit follows the statutory child-specific reduction schedules", () => {
  // A30 s.30.2 and its 2019 enactment, cached as provincial-ab-act and provincial-ab-2019-enactment;
  // 2024 benefit-year maxima/thresholds from T4114. The 15% working phase-in is not its phase-out.
  const ab = (net: number, work: number, kids: number) =>
    provincialChildBenefit(prov("AB").childBenefit, net, work, kids, false);
  const base = [1388.5, 2083.3, 2778.1, 3472.9]; // $1,000 above $27,024 with no working component
  const working = [718, 1372.1, 1763.6, 1892.5]; // $1,000 above $45,285; base fully phased out
  for (let kids = 1; kids <= 4; kids++) {
    near(ab(28_024, 0, kids), base[kids - 1], `base component, ${kids} children`);
    near(ab(46_285, 50_000, kids), working[kids - 1], `working component, ${kids} children`);
  }
  near(ab(46_285, 50_000, 6), 1892.5, "four-or-more cap");
  near(ab(67_300, 70_000, 1), 10, "statutory minimum for a positive annual entitlement below $10");
  near(ab(67_500, 70_000, 1), 0, "no minimum once fully phased out");
});

test("2024 NWT annual amounts and taper match the Finance fact sheet", () => {
  const nt = (net: number, kids: number, under6: number) =>
    provincialChildBenefit(prov("NT").childBenefit, net, 0, kids, false, under6);
  near(nt(30_000, 1, 1), 815, "one child under six");
  near(nt(30_000, 1, 0), 652, "one older child");
  near(nt(30_000, 5, 5), 2812, "four-child maximum plus fifth child");
  near(nt(55_000, 3, 2), (1467 + 652) / 2, "half of the combined age-group amounts");
  near(nt(80_000, 3, 2), 0, "published exhaustion threshold");
});

// Published rates and exact source locations: docs/verification/236-fuel-history/<code>.md.
// AB Notices 48/50: 91 days at 9 cents, 275 at 13 cents in the leap year.
// MB Finance FUEL 23-01 (revised September 2024), s. 1: zero January 1–December 31.
// M.R. 45/2024 and 92/2024 extend that holiday; neither creates a mid-year restoration.
test("2024 published gasoline rates in all 13 reference cities, excluding carbon and sales tax", () => {
  const rates: Record<string, [number, number]> = {
    BC: [0.085, 0.185],
    AB: [(91 * 0.09 + 275 * 0.13) / 366, 0],
    SK: [0.15, 0],
    MB: [0, 0],
    ON: [0.09, 0],
    QC: [0.192, 0.03],
    NB: [0.1087, 0],
    NS: [0.155, 0],
    PE: [0.0847, 0],
    NL: [0.075, 0],
    YT: [0.062, 0],
    NT: [0.107, 0],
    NU: [0.064, 0],
  };
  assert.equal(y.federal.fuelTax?.gasoline, 0.1, "Excise Tax Act Schedule I, 9(a): 10 cents/L");
  assert.deepEqual(prov("AB").fuelTax?.gasoline, [
    { from: "2024-01-01", rate: 0.09 },
    { from: "2024-04-01", rate: 0.13 },
  ]);
  for (const [code, [provincial, regional]] of Object.entries(rates)) {
    const result = compute(y, prov(code), single(60_000, { driving: { km: 10_000, lPer100km: 10 } }));
    assert.ok(result.fuel, code);
    assert.equal(result.fuel.litres, 1000, code);
    assert.equal(result.fuel.federal, 100, code);
    assert.ok(Math.abs(result.fuel.perLitre.provincial - provincial) < 1e-12, code);
    assert.ok(Math.abs(result.fuel.perLitre.regional - regional) < 1e-12, code);
    near(result.fuel.provincial, 1000 * provincial, code);
    near(result.fuel.regional, 1000 * regional, code);
    near(result.fuel.total, 1000 * (0.1 + provincial + regional), code);
    assert.equal(result.fuel.regionalName, code === "BC" ? "TransLink" : code === "QC" ? "ARTM" : null);
  }
});
