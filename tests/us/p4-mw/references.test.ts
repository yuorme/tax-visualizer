import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { parse } from "yaml";
import { jurisdictionDataSchema, type Parameter, type ProgramSet } from "../../../src/us/data/schema.ts";
import references from "./references.json" with { type: "json" };

const root = path.resolve(import.meta.dirname, "../../..");
const states = new Map(
  references.topRates.map(({ state }) => [
    state,
    jurisdictionDataSchema.parse(parse(fs.readFileSync(path.join(root, `data/us/2026/midwest/${state}.yaml`), "utf8"))),
  ]),
);
const state = (code: string) => {
  const result = states.get(code);
  assert.ok(result, code);
  return result;
};
function number(p: Parameter | undefined): number {
  assert.ok(p && typeof p === "object" && !Array.isArray(p) && "status" in p && p.status === "available");
  return p.value;
}
function program(set: ProgramSet, id?: string) {
  assert.equal(set.status, "available");
  if (set.status !== "available") throw new Error("Unavailable program set");
  const found = id ? set.programs.find(p => p.id === id) : set.programs[0];
  assert.ok(found, id ?? "Missing program");
  return found;
}
function schedule(code: string, taxable: number, status = "single") {
  const set = state(code).incomeTax.schedule;
  assert.equal(set.status, "available");
  if (set.status !== "available") throw new Error("Unavailable schedule");
  const p = set.programs.find(p => p.filingStatuses.some(s => s === status));
  assert.ok(p);
  if (p.program === "verified-zero") return number(p.params.amount);
  if (p.program === "zero-band-with-base-tax")
    return taxable <= number(p.params["zero-through"])
      ? 0
      : number(p.params["base-tax"]) + (taxable - number(p.params["zero-through"])) * number(p.params["excess-rate"]);
  const brackets = p.params.brackets as { fields: Record<string, Parameter> }[];
  if (p.program === "brackets-with-published-base-tax") {
    const b = brackets.findLast(b => number(b.fields.from) < taxable) ?? brackets[0];
    return number(b.fields["base-tax"]) + Math.max(0, taxable - number(b.fields.from)) * number(b.fields.rate);
  }
  return brackets.reduce(
    (sum, b, i) =>
      sum +
      Math.max(
        0,
        Math.min(taxable, brackets[i + 1] ? number(brackets[i + 1].fields.from) : Infinity) - number(b.fields.from),
      ) *
        number(b.fields.rate),
    0,
  );
}

test("published top state wage rates include the verified South Dakota zero", () => {
  const comparison = fs
    .readFileSync(path.join(root, "docs/verification/2026/sources/p4-mw-income-comparison-2026.txt"), "utf8")
    .split("\n");
  for (const row of references.topRates) {
    const p = program(state(row.state).incomeTax.schedule);
    const b = p.params.brackets as { fields: Record<string, Parameter> }[] | undefined;
    const top = b ? number(b.at(-1)?.fields.rate) : p.program === "verified-zero" ? 0 : number(p.params["excess-rate"]);
    assert.ok(Math.abs(top * 100 - row.percent) < 1e-10, row.state);
    assert.ok(fs.existsSync(path.join(root, `docs/verification/2026/sources/${row.source}.txt`)));
    const name = state(row.state).name;
    const lines = comparison.filter(
      line => line.startsWith(`${name} |`) || line.startsWith(`${name} (`) || line.startsWith(`- ${name} |`),
    );
    const percentages = lines.flatMap(line => [...line.matchAll(/\| ([\d.]+)%/g)].map(m => Number(m[1])));
    assert.equal(Math.max(0, ...percentages), row.percent, `Tax Foundation top-rate cross-check ${row.state}`);
  }
});

test("independent arithmetic checks every state's published schedule", () => {
  for (const row of references.scheduleCalculations)
    assert.ok(Math.abs(schedule(row.state, row.taxable) - row.tax) < 1e-8, row.state);
});

test("Missouri and Wisconsin publisher examples retain statutory table rounding", () => {
  for (const row of references.publisherCases.mo.cases) assert.equal(Math.round(schedule("MO", row.taxable)), row.tax);
  const wi = references.publisherCases.wi;
  assert.equal(Math.floor(wi.jointTaxable / 100) * 100 + 50, wi.tableMidpoint);
  assert.equal(Math.round(schedule("WI", wi.tableMidpoint, "married-filing-jointly")), wi.tax);
});

test("Minnesota's published marriage-credit example independently checks both schedules", () => {
  const c = references.publisherCases.mn;
  const p = program(state("MN").incomeTax.credits, "mn-marriage");
  const taxableA = c.lesserEarningsMidpoint - number(p.params["half-joint-standard"]);
  const a = schedule("MN", taxableA);
  const b = schedule("MN", c.jointTaxableMidpoint - taxableA);
  const joint = schedule("MN", c.jointTaxableMidpoint, "married-filing-jointly");
  // The publisher rounds intermediate bracket subtotals to cents; its B is one cent above full precision.
  for (const [actual, expected] of [
    [a, c.taxA],
    [b, c.taxB],
    [joint, c.taxC],
  ])
    assert.ok(Math.abs(actual - expected) <= 0.01000001);
  assert.equal(Math.round(joint - a - b), c.credit);
});

test("Iowa withholding example checks its rate without treating payroll deductions as annual deductions", () => {
  const c = references.publisherCases.iaWithholding;
  const brackets = program(state("IA").incomeTax.schedule).params.brackets as { fields: Record<string, Parameter> }[];
  const tax = (c.grossBiweekly - c.deductionBiweekly) * number(brackets[0].fields.rate) - c.annualAllowance / c.periods;
  assert.equal(Math.round(tax * 100) / 100, c.withheld);
});

test("Ohio's published joint-household exemption example uses the middle MAGI tier", () => {
  const c = references.publisherCases.oh;
  const tiers = program(state("OH").incomeTax.base).params["exemption-tiers"] as {
    fields: Record<string, Parameter>;
  }[];
  const tier = tiers.find(t => t.fields["income-through"] && number(t.fields["income-through"]) >= c.magi);
  assert.ok(tier);
  assert.equal(number(tier.fields["per-person"]) * c.persons, c.exemptions);
});

test("Minnesota paid-leave maximum uses its rounded statutory wage cap", () => {
  const p = program(state("MN").employeePayroll, "mn-paid-leave");
  assert.equal(number(p.params.rate), 0.0044);
  assert.equal(number(p.params["wage-cap"]), 185000);
  assert.equal(number(p.params["maximum-employee-charge"]), 814);
  assert.equal(number(p.params.rate) * number(p.params["wage-cap"]), 814);
});

test("Indiana fuel suspension preserves inspection and marks the scheduled resumption estimated", () => {
  const fuel = state("IN").driving.gasoline;
  assert.equal(fuel.status, "available");
  if (fuel.status !== "available") return;
  assert.deepEqual(
    fuel.periods.map(p => [p.effective.from, p.effective.through, number(p.rate)]),
    [
      ["2026-01-01", "2026-05-05", 0.37],
      ["2026-05-06", "2026-12-04", 0.01],
      ["2026-12-05", "2026-12-31", 0.38],
    ],
  );
  assert.equal(fuel.periods[2].rate.status === "available" && fuel.periods[2].rate.evidence.estimated, true);
});

test("Ohio holiday and Minnesota cleanup fee override the EIA snapshot periods", () => {
  for (const [code, expected] of [
    [
      "OH",
      [
        ["2026-01-01", "2026-10-03", 0.385],
        ["2026-10-04", "2026-12-31", 0.0001],
      ],
    ],
    [
      "MN",
      [
        ["2026-01-01", "2026-06-30", 0.327],
        ["2026-07-01", "2026-10-31", 0.347],
        ["2026-11-01", "2026-12-31", 0.327],
      ],
    ],
  ] as const) {
    const fuel = state(code).driving.gasoline;
    assert.equal(fuel.status, "available");
    if (fuel.status !== "available") continue;
    assert.deepEqual(
      fuel.periods.map(p => [p.effective.from, p.effective.through, number(p.rate)]),
      expected,
    );
  }
});
