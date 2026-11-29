// The cap is eligibility data; the published award tables and gross/net accounting are the same program.
import assert from "node:assert/strict";
import test from "node:test";
import { loadYear } from "../src/data/load.ts";
import { provinceSchema } from "../src/data/schema.ts";
import { blank, propertyReliefOf } from "../src/engine/index.ts";
import type { PropertyReliefInput } from "../src/engine/property-relief.ts";

const province = loadYear(2026).provinces.find(p => p.code === "NS");
assert.ok(province);
const rule = province.propertyRelief?.find(r => r.program === "halifax-low-income-property-exemption");
assert.ok(rule);
const withCap = (assessmentLimit: unknown) => ({
  ...province,
  propertyRelief: [{ ...rule, params: { ...rule.params, assessmentLimit } }],
});
const evaluate = (cap: number | null, assessment: number, over: Partial<PropertyReliefInput> = {}) => {
  const p = provinceSchema.parse(withCap(cap));
  assert.ok(p.propertyRelief);
  return propertyReliefOf(p.propertyRelief, {
    bill: { amount: 5000, supplied: false, defaultCity: true, basis: "gross", applied: {} },
    people: [{ ...blank(0), age: 40 }],
    couple: false,
    kids: 0,
    famNet: 35000,
    provincialFamNet: 35000,
    federalNets: [35000],
    totalIncomes: [35000],
    federalBenefits: [{ gis: 0, allowance: 0 }],
    homeValue: assessment,
    rent: 0,
    existingCredits: {},
    ...over,
  }).lines[0];
};

test("Halifax cap schema requires an explicit finite nonnegative amount or null", () => {
  for (const cap of [null, 0, 425000]) assert.equal(provinceSchema.safeParse(withCap(cap)).success, true);
  for (const cap of [undefined, -1, Infinity, NaN, "null"])
    assert.equal(provinceSchema.safeParse(withCap(cap)).success, false, String(cap));
});

test("null is uncapped; zero and other finite caps retain their exact inclusive eligibility boundary", () => {
  assert.equal(evaluate(null, 10000000)?.entitled, 1400, "uncapped non-GIS owner still qualifies");
  assert.equal(evaluate(425000, 425000)?.entitled, 1400, "exactly at the cap qualifies");
  assert.equal(evaluate(425000, 425000.01)?.entitled, 0, "one cent above the cap fails");
  assert.equal(evaluate(0, 1)?.entitled, 0, "zero is a real cap, not another spelling of null");
  assert.equal(evaluate(1000000, 1000000)?.entitled, 1400);
  assert.equal(evaluate(1000000, 1000000.01)?.entitled, 0, "the cap comes from data, not a fixed constant");
});

test("finite-cap GIS exception requires receipt; neither a senior age nor a GIS election substitutes", () => {
  assert.equal(
    evaluate(425000, 1000000, {
      people: [{ ...blank(0), age: 70, gis: true }],
      federalBenefits: [{ gis: 0, allowance: 0 }],
    })?.entitled,
    0,
  );
  assert.equal(evaluate(425000, 1000000, { federalBenefits: [{ gis: 1, allowance: 0 }] })?.entitled, 1400);
});

test("uncapped and capped variants use identical award arithmetic, income tests, and municipal scope", () => {
  for (const income of [39000, 39001, 59000, 59001]) {
    const over = { totalIncomes: [income] };
    assert.deepEqual(evaluate(null, 300000, over), evaluate(425000, 300000, over));
  }
  assert.equal(evaluate(null, 1000000, { totalIncomes: [59001] })?.entitled, 0);
  assert.equal(
    evaluate(null, 1000000, {
      bill: { amount: 5000, supplied: true, defaultCity: false, basis: "gross", applied: {} },
    })?.status,
    "city-bill-required",
  );
});

test("2025 and 2026 share a Halifax program id and distinguish uncapped from capped in data", () => {
  const h25 = loadYear(2025).provinces.find(p => p.code === "NS")?.propertyRelief;
  assert.deepEqual(
    h25?.map(r => r.program),
    province.propertyRelief?.map(r => r.program),
  );
  const cap25 = h25?.find(r => r.program === "halifax-low-income-property-exemption")?.params.assessmentLimit;
  assert.equal(cap25, null);
  assert.equal(rule.params.assessmentLimit, 425000);
});

test("2025 NS payment minimum and preceding-year GIS age are read from program data", () => {
  const rules = loadYear(2025).provinces.find(p => p.code === "NS")?.propertyRelief;
  assert.ok(rules);
  const id = "ns-senior-property-rebate";
  const input: PropertyReliefInput = {
    bill: { amount: 20, supplied: true, defaultCity: false, basis: "gross", applied: {} },
    people: [{ ...blank(0), age: 65 }],
    couple: false,
    kids: 0,
    famNet: 0,
    provincialFamNet: 0,
    federalNets: [0],
    federalBenefits: [{ gis: 1, allowance: 0 }],
    homeValue: 300000,
    rent: 0,
    existingCredits: {},
  };
  const amount = (r: typeof rules, h = input) => propertyReliefOf(r, h).lines.find(l => l.program === id)?.entitled;
  assert.equal(amount(rules), 0, "turning 65 in 2025 cannot satisfy age 65 in 2024");
  const currentAge = rules.map(r => (r.program === id ? { ...r, params: { ...r.params, gisAgeYearOffset: 0 } } : r));
  assert.equal(amount(currentAge), 15);
  const changedMinimum = rules.map(r => (r.program === id ? { ...r, params: { ...r.params, minimum: 31 } } : r));
  assert.equal(amount(changedMinimum, { ...input, people: [{ ...blank(0), age: 66 }] }), 31);
});
