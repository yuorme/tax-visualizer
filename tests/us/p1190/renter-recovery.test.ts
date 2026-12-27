import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { defaultUsScenario } from "../../../src/ui/country/us-scenario.ts";
import { changeHome, parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { applySocialSecurity, fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { topicNames, viewSchema } from "../../../src/us/ui/topics/view.ts";
import { complete } from "../p5/helpers.ts";
import golden from "./golden.json" with { type: "json" };

let data: ReturnType<typeof productionYear>;

test.beforeEach(() => {
  const year = productionYear(2026);
  data = {
    ...year,
    jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-NJ" || j.jurisdiction === "US-IN"),
  };
});

function edit(s: UsScenario, id: string, value: string | number) {
  const field = topicNames.flatMap(topic => fieldsFor(topic, s, viewSchema.parse({}))).find(f => f.id === id);
  assert.ok(field?.set, id);
  field.set(String(value));
}

function renter(wages: number, payment: number) {
  const s = changeHome(defaultUsScenario(), "US-NJ");
  Object.assign(s.filingUnit.adults[0], { age: 62, grossAnnualWages: wages });
  edit(s, "tenure", "renter");
  edit(s, "premium-1", 0);
  edit(s, "monthlyQualifyingRent", 1500);
  edit(s, "njTaxableRental", "true");
  edit(s, "njPriorDisability-1", "false");
  edit(s, "njPropertyPayments", payment);
  return s;
}

function benefits(s: UsScenario, gross: number, taxable: number, nontaxable?: number) {
  const entries = [
    ["socialSecurityGross-1", String(gross)],
    ["socialSecurityTaxable-1", String(taxable)],
    ["socialSecurityNontaxable-1", nontaxable === undefined ? "" : String(nontaxable)],
  ] as const;
  applySocialSecurity(s.filingUnit.adults[0], 1, new Map(entries));
}

function run(s: UsScenario) {
  const { results } = calculateHousehold(parseScenario(JSON.parse(JSON.stringify(s))), data);
  const nj = results.find(b => b.jurisdiction === "US-NJ");
  const indiana = results.find(b => b.jurisdiction === "US-IN");
  assert.ok(nj && indiana);
  return { nj, indiana };
}

const annual = (bar: ReturnType<typeof run>["nj"]) => bar.tax.netYearlyTax?.toFixed(2) ?? null;
const asks = (bar: ReturnType<typeof run>["nj"], text: string) =>
  bar.tax.status === "incomplete" && bar.tax.gaps.some(g => g.reason.includes(text));

// A renter can truthfully leave the taxable part blank after a tenant payment, which federal tax ignores, or
// after moving from an owned home, where any part up to the whole payment can be taxable.
test("a renter's blank taxable recovery asks when it moves the spending row", () => {
  const s = renter(18999, 10);
  benefits(s, 1000, 0, 1000);
  for (const row of golden.crossing) {
    if (row.taxable !== null) edit(s, "njTaxableRecovery", row.taxable);
    const { nj, indiana } = run(s);
    assert.equal(annual(nj), row.home);
    assert.equal(annual(indiana), row.indiana);
    if (row.taxable === null)
      for (const bar of [nj, indiana]) assert.ok(asks(bar, "taxable part of NJ prior payments"));
    else assert.equal(complete(nj.incomeTax).federal.netIncomeTax, row.federal);
  }
  // Without a payment there is nothing to ask about.
  edit(s, "njPropertyPayments", 0);
  assert.equal(annual(run(s).nj), "2720.12");
});

test("one dollar less in wages keeps one row and the renter's total", () => {
  // Wages, benefits and the whole payment come to $19,999 here.
  const s = renter(18989, 10);
  benefits(s, 1000, 0, 1000);
  for (const taxable of ["", 0, 10]) {
    edit(s, "njTaxableRecovery", taxable);
    const { nj, indiana } = run(s);
    assert.equal(annual(nj), golden.sameRow.home);
    assert.equal(annual(indiana), golden.sameRow.indiana);
  }
});

test("the renter's sales and income tax changes add up before the $15 test", () => {
  const s = renter(18999, 10);
  benefits(s, 1000, 0, 1000);
  for (const { rate, ...expected } of golden.combined) {
    edit(s, "combinedSalesPercent", rate);
    for (const [key, taxable] of [
      ["zero", 0],
      ["full", 10],
      ["blank", ""],
    ] as const) {
      edit(s, "njTaxableRecovery", taxable);
      const { nj } = run(s);
      assert.equal(annual(nj), expected[key], `${key} at ${rate}%`);
      if (expected[key] === null) assert.ok(asks(nj, "taxable part of NJ prior payments"));
    }
  }
});

test("a renter's payment and taxable part count whatever the special exclusion answer", () => {
  const sales = (bar: ReturnType<typeof run>["nj"]) => bar.tax.lines.find(l => l.id === "sales")?.amount?.toFixed(2);
  const totals = new Set<string | null>();
  const s = renter(49999, 1500);
  for (const answer of ["", "false", "true"]) {
    edit(s, "njSpecialExclusion", answer);
    edit(s, "njTaxableRecovery", "");
    assert.ok(asks(run(s).indiana, "taxable part of NJ prior payments"));
    edit(s, "njTaxableRecovery", 1500);
    const reported = run(s);
    totals.add(annual(reported.indiana));
    assert.equal(sales(reported.indiana), golden.indianaSales.reported);
    assert.equal(annual(reported.nj) === null, answer === "");
    edit(s, "njTaxableRecovery", 1501);
    const stale = run(s);
    assert.equal(annual(stale.nj), null);
    assert.equal(sales(stale.indiana), golden.indianaSales.rejected);
  }
  assert.equal(totals.size, 1);
  assert.ok(!totals.has(null));
});

test("two blanks keep a renter's totals when no pair of answers reaches the other row", () => {
  for (const { wages, payment, gross, taxable, blank, full } of golden.oneRow) {
    const s = renter(wages, payment);
    benefits(s, gross, taxable);
    const { nj, indiana } = run(s);
    assert.deepEqual([annual(nj), annual(indiana)], blank);
    edit(s, "njTaxableRecovery", payment);
    benefits(s, gross, taxable, full.nontaxable);
    const answered = run(s);
    assert.deepEqual([annual(answered.nj), annual(answered.indiana)], full.totals);
  }
});

test("two blanks name both missing parts when a pair of answers crosses the row", () => {
  for (const { wages, payment, gross, taxable, pairs } of golden.twoRows) {
    const s = renter(wages, payment);
    benefits(s, gross, taxable);
    for (const bar of Object.values(run(s)))
      assert.ok(asks(bar, "Annual taxable spending under Household to resolve the split and taxable part of NJ prior"));
    for (const { recovery, nontaxable, totals } of pairs) {
      edit(s, "njTaxableRecovery", recovery);
      benefits(s, gross, taxable, nontaxable);
      const { nj, indiana } = run(s);
      assert.deepEqual([annual(nj), annual(indiana)], totals);
    }
    edit(s, "njTaxableRecovery", "");
    benefits(s, gross, taxable);
    edit(s, "annualTaxableSpending", 9517);
    assert.ok(Object.values(run(s)).every(bar => annual(bar) !== null));
  }
});

test("a renter with two blanks is asked exactly where Worksheet 2-2 reaches both rows", () => {
  const asked = new Set<boolean>();
  // $4,000 of benefits with line 6b worked out at gross. Rounding allows net benefits $2 lower, and each
  // dollar of recovery allows another $2. Spending income runs from wages + $3,998 - P to wages + $4,000 + P.
  for (const payment of [10, 30, 50]) {
    for (let wages = 25940; wages <= 26060; wages += 6) {
      const s = renter(wages, payment);
      benefits(s, 4000, (wages - 23000) / 2);
      const crosses = wages + 3998 - payment < 30000 && wages + 4000 + payment >= 30000;
      asked.add(crosses);
      for (const bar of Object.values(run(s)))
        assert.equal(annual(bar) === null, crosses, `${bar.jurisdiction} $${wages} wages, $${payment} payment`);
    }
  }
  assert.equal(asked.size, 2);
});

test("the least spending income in the upper benefit tier can need little of the payment", () => {
  // Line 6b is $4,500 + 85% × ($30,960 + $4,500 − $34,000) = $5,741. With none of the payment taxable,
  // spending income is $39,960. Taking all $1,500 as taxable lowers net benefits by less than that.
  const s = renter(30960, 1500);
  benefits(s, 9000, 5741);
  assert.ok(asks(run(s).indiana, "taxable part of NJ prior"));
  const totals = [0, 1500].map(recovery => {
    edit(s, "njTaxableRecovery", recovery);
    benefits(s, 9000, 5741, 3259);
    return run(s).indiana.tax.netYearlyTax;
  });
  assert.ok(totals[0] !== null && totals[1] !== null && totals[1] - totals[0] > 15);
});

test("seeded renters never get a total more than $15 from a possible answer", () => {
  let seed = 1190;
  const draw = (limit: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 2 ** 32) * limit);
  };
  const count = { asked: 0, answered: 0 };
  for (let i = 0; i < 40; i++) {
    const payment = [10, 45, 450, 1500][draw(4)];
    const cutoff = [20000, 30000, 40000, 50000, 60000, 80000][draw(6)];
    const s = renter(cutoff - 1 - draw(2 * payment), payment);
    edit(s, "monthlyQualifyingRent", 600 + draw(2400));
    edit(s, "combinedSalesPercent", [0, 0.5, 1, 6.625][draw(4)]);
    edit(s, "njSpecialExclusion", "false");
    const totals = (taxable: number | "") => {
      edit(s, "njTaxableRecovery", taxable);
      return Object.values(run(s)).map(bar => bar.tax.netYearlyTax);
    };
    const blank = totals("");
    const explicit = [0, payment / 2, payment].map(totals);
    for (const [column, total] of blank.entries()) {
      const values = explicit.map(row => {
        const value = row[column];
        assert.ok(value !== null);
        return value;
      });
      const spread = Math.max(...values) - Math.min(...values);
      if (total === null) {
        count.asked++;
        assert.ok(spread > 15, `renter ${i}, column ${column} asked over $${spread}`);
      } else {
        count.answered++;
        for (const value of values) assert.ok(Math.abs(value - total) <= 15 + 1e-8, `renter ${i}, column ${column}`);
      }
    }
  }
  assert.ok(count.asked > 0 && count.answered > 0);
});
