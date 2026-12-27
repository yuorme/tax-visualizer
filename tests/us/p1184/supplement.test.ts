import assert from "node:assert/strict";
import test from "node:test";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { child, household, near, year } from "../p414-midwest/production.ts";
import election from "./election.json" with { type: "json" };
import golden from "./golden.json" with { type: "json" };

const id = "montgomery-working-families-income-supplement";
const data = { ...year, jurisdictions: year.jurisdictions.filter(j => ["US-MD", "US-TX"].includes(j.jurisdiction)) };
type Overrides = Parameters<typeof household>[1]["overrides"];

// Full-year residents. See p1184.md for the independent annual totals.
function price(row: (typeof golden)[number], overrides?: Overrides, home: UsScenario["home"] = "US-MD") {
  const { wages, kids, age = 7, rent = 0 } = row;
  const s = household(home, {
    wages,
    status: wages.length === 2 ? "married-filing-jointly" : kids ? "head-of-household" : "single",
    dependents: Array.from({ length: kids }, (_, i) => child(i + age)),
    entries: { monthlyQualifyingRent: rent, qualifyingRentMonths: 12 },
    overrides,
  });
  if (rent) s.filingUnit.mdRtcIncome = 15000;
  const bar = calculateHousehold(s, data).results.find(r => r.jurisdiction === "US-MD");
  assert.ok(bar?.tax.eligibleForRanking, JSON.stringify(bar?.tax.gaps));
  assert.equal(bar.incomeTax.status, "complete");
  const { stateTaxes, estimatedStateLocalIncomeTaxPaid, score } = bar.incomeTax.value;
  const county = bar.tax.lines.find(l => l.id === "county-income");
  assert.ok(county && county.amount !== undefined);
  const lines = bar.tax.lines.filter(l => l.id === id);
  assert.equal(lines.length, stateTaxes[0].localSupplement ? 1 : 0);
  return {
    annual: bar.tax.netYearlyTax,
    paid: estimatedStateLocalIncomeTaxPaid.value,
    state: stateTaxes[0],
    county,
    line: lines.at(0),
    score,
  };
}

for (const row of golden) {
  test(`Maryland average at $${row.wages[0]} with ${row.kids} children`, () => {
    const average = price(row);
    const named = price(row, { marylandLocality: "montgomery" });
    const other = price(row, { marylandLocality: "allegany" });
    assert.equal(
      average.state.refundableCredits.find(c => c.programId === "md-eitc-reconciliation:refundable")?.amount,
      row.refund,
    );
    assert.equal(average.state.netIncomeTax, other.state.netIncomeTax);
    assert.equal(average.paid, 0);
    assert.equal(average.county.amount, 0);
    assert.equal(named.line?.amount, -row.match || 0);
    assert.equal(other.line, undefined);
    near(other.annual, row.before, "Allegany");
    near(named.annual, row.before - row.match, "Montgomery");
    assert.equal(Number(average.annual?.toFixed(2)), row.annual);
    const share = (row.match * 1074582) / 6265347;
    near(average.annual, row.before - share, "resident average");
    near(average.score, other.score - share, "election");
    if (!row.match) return assert.equal(average.line, undefined);
    assert.equal(average.line?.status, "estimated");
    near(average.line.amount, -share, "signed payment");
    assert.ok(
      average.line.evidence.some(
        e => e.sources.includes("p4-sa-census-counties") && e.sources.includes("p1184-md-budget"),
      ),
    );
    assert.match(average.county.assumption ?? "", /average.*Montgomery/i);
    assert.equal(price(row, { countyEffectivePercentOfGross: 0 }).line, undefined);
    assert.equal(price(row, { cityEffectivePercentOfGross: 0 }).line?.amount, average.line.amount);
  });
}

test("A Maryland comparison ignores home percentages, each home entry replaces only its component", () => {
  const head = golden[2];
  const both = { countyEffectivePercentOfGross: 0, cityEffectivePercentOfGross: 1 };
  const away = price(head, both, "US-TX");
  assert.match(away.county.assumption ?? "", /average.*Montgomery/i);
  assert.equal(Number(away.annual?.toFixed(2)), head.annual);
  assert.equal(away.paid, 0);
  for (const [entry, annual] of [
    [{ countyEffectivePercentOfGross: 1 }, -5187.5],
    [{ cityEffectivePercentOfGross: 1 }, -5322.31],
    [both, -5187.5],
  ] as const) {
    const home = price(head, entry);
    assert.equal(home.paid, 250);
    assert.equal(Number(home.annual?.toFixed(2)), annual);
    assert.equal(!!home.line, !("countyEffectivePercentOfGross" in entry));
  }
});

test("A nonrefundable EIC alone produces no supplement", () => {
  const { state, line } = price({ ...golden[2], wages: [42100] });
  assert.ok(
    state.nonrefundableCredits.some(c => c.programId === "md-eitc-reconciliation:nonrefundable" && c.amount > 0),
  );
  assert.equal(line, undefined);
});

test("Missing county residents cannot silently zero a refund-only grant", () => {
  const copy = structuredClone(data);
  const md = copy.jurisdictions.find(j => j.jurisdiction === "US-MD");
  assert.ok(md && md.localIncome.status === "available" && md.localIncome.population);
  const area = md.localIncome.population.areas.find(a => a.id === "md-031");
  assert.ok(area);
  area.residents = { status: "missing", unit: "count", reason: "absent count" };
  const scenario = household("US-MD", { wages: [13300] });
  const result = calculateHousehold(scenario, copy).results.find(r => r.jurisdiction === "US-MD");
  assert.equal(result?.incomeTax.status, "incomplete");
  assert.ok(result.incomeTax.gaps.some(g => g.path === "local-areas"));
});

test("The grant can make itemizing worthwhile even when standard wins before the match", () => {
  const { wages, standard, itemized } = election;
  for (const entered of [false, true]) {
    const s = household("US-MD", {
      wages,
      status: "married-filing-jointly",
      tenure: "owner",
      dependents: [child(0)],
      entries: { annualTaxableSpending: 17897, annualMortgageInterest: 13437 },
      overrides: {
        annualPropertyBill: 9482,
        propertyReliefAlreadyIncluded: true,
        ...(entered && { countyEffectivePercentOfGross: 0 }),
      },
    });
    const bar = calculateHousehold(s, data).results.find(r => r.jurisdiction === "US-MD");
    assert.ok(bar);
    assert.equal(bar.incomeTax.status, "complete");
    const { federal, elections, stateTaxes, estimatedStateLocalIncomeTaxPaid } = bar.incomeTax.value;
    const expected = entered ? standard : itemized;
    assert.equal(elections.federal, entered ? "standard" : "itemized-sales-tax");
    assert.equal(elections.state, entered ? "standard" : "itemized");
    assert.equal(federal.netIncomeTax, expected.federal);
    assert.equal(stateTaxes[0].netIncomeTax, -expected.refund);
    assert.equal(estimatedStateLocalIncomeTaxPaid.value, 0);
    if (entered) near(bar.tax.netYearlyTax, standard.annual, "standard total");
    else {
      near(stateTaxes[0].localSupplement?.amount, (itemized.match * 1074582) / 6265347, "itemized grant");
      assert.equal(Number(bar.tax.netYearlyTax?.toFixed(2)), itemized.annual);
    }
  }
});
