import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { createYearFixture } from "../scripts/test-fixtures/year.ts";
import { blank, compute, type Household, household, type Person } from "../src/engine/index.ts";

const yearForCase = createYearFixture();

interface Case {
  id: string;
  year: number;
  code: string;
  people: Partial<Person>[];
  input: Partial<Household>;
  expected: { cash: number; senior: number; property: number; combined: number; famNet: number; federalGis: number };
}
const fixture: { cases: Case[] } = JSON.parse(
  fs.readFileSync(
    new URL("./golden/features/senior-supplements-history/combined-property.json", import.meta.url),
    "utf8",
  ),
);
const near = (a: number, b: number, label: string) => assert.ok(Math.abs(a - b) < 1e-8, `${label}: ${a} != ${b}`);
const input = (c: Case): Household => ({
  active: 0,
  spouse: c.people.length === 2,
  adults: c.people.length,
  kids: 0,
  under6: 0,
  useBpa: false,
  useCredits: true,
  whRate: 0,
  rent: 0,
  monthlySpending: 0,
  homeValue: 0,
  ...c.input,
  people: c.people.map(p => ({ ...blank(0), ...p })),
});
for (const c of fixture.cases)
  test(`combined supplement/property golden: ${c.id}`, () => {
    const y = yearForCase(c.year);
    const p = y.provinces.find(p => p.code === c.code);
    assert.ok(p);
    const h = input(c);
    const r = household(y, p, h);
    const cash = r.breakdown.provincialSupplements?.total ?? 0;
    const seniorNames = new Set(p.seniorSupplements?.map(rule => rule.name));
    const seniors = r.credits.filter(([name]) => seniorNames.has(name));
    const senior = seniors.reduce((s, [, amount]) => s + amount, 0);
    const property = r.breakdown.propertyRelief?.lines.reduce((s, line) => s + (line.remaining ?? 0), 0) ?? 0;
    near(cash, c.expected.cash, "cash");
    near(senior, c.expected.senior, "senior credits");
    near(property, c.expected.property, "property");
    near(cash + senior + property, c.expected.combined, "combined provincial assistance");
    near(r.famNet, c.expected.famNet, "net income includes reported cash, excludes refunds");
    near(r.breakdown.gisAllowance?.adults.reduce((s, adult) => s + adult.gis, 0) ?? 0, c.expected.federalGis, "GIS");
    for (const line of r.breakdown.propertyRelief?.lines ?? []) {
      const entries = r.credits.filter(([name]) => name === line.name);
      assert.equal(entries.length, (line.remaining ?? 0) > 0 ? 1 : 0, `${line.name} appears once`);
      near(entries[0]?.[1] ?? 0, line.remaining ?? 0, line.name);
    }
    near(
      r.refund,
      r.credits.reduce((s, [, amount]) => s + amount, 0),
      "all credits once",
    );
    near(
      r.benefits,
      r.childBen + r.refund + (r.breakdown.gisAllowance?.total ?? 0) + cash + r.breakdown.publicPensionTaxFreePayments,
      "cash and refunds counted once",
    );
    near(r.netTotal, r.fed + r.prov + r.payroll + r.wh - r.benefits, "net tax");
    const withoutRelief = household(y, { ...p, propertyRelief: undefined }, h);
    assert.deepEqual(r.breakdown.gisAllowance, withoutRelief.breakdown.gisAllowance);
    near(r.famNet, withoutRelief.famNet, "property relief never feeds net income");
    near(r.netTotal, withoutRelief.netTotal - (r.refund - withoutRelief.refund), "property enters net tax once");
    const off = household(y, p, { ...h, useCredits: false });
    assert.deepEqual(off.breakdown.gisAllowance, r.breakdown.gisAllowance);
    near(off.breakdown.provincialSupplements?.total ?? 0, cash, "credit switch preserves cash supplements");
    assert.equal(off.breakdown.propertyRelief, undefined);
  });

test("2024 Manitoba joint assistance and both on-bill advances preserve the complete household burden", () => {
  const gross = fixture.cases.find(c => c.id === "2024-MB-1-received");
  const net = fixture.cases.find(c => c.id === "2024-MB-1-received-net");
  assert.ok(gross && net);
  const y = yearForCase(2024);
  const p = y.provinces.find(p => p.code === "MB");
  assert.ok(p);
  const a = compute(y, p, input(gross));
  const b = compute(y, p, input(net));
  near(a.total, b.total, "same gross levy less the same entitlements");
  near(a.refund - b.refund, 1350, "only the two already-applied amounts leave the refundable ledger");
  const noSupplements = compute(y, { ...p, seniorSupplements: undefined }, input(gross));
  // Independent arithmetic: cash 647.20 + senior credit 86.63 - property reduction 9.71 = 724.12.
  near(noSupplements.total - a.total, 724.12, "supplement income reduces property relief before summing");
});
