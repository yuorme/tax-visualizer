import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { defaultUsScenario, restoreUsScenario } from "../../../src/ui/country/us-scenario.ts";
import { changeHome, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateEmployeePayroll, nmFiledAssessmentGap } from "../../../src/us/engine/payroll/index.ts";
import { wageComparison } from "../../../src/us/ui/wages/estimate.ts";
import { child } from "../p414-midwest/production.ts";
import cases from "./nm.json" with { type: "json" };

let year: ReturnType<typeof productionYear>;
let data: ReturnType<typeof productionYear>;

test.beforeEach(() => {
  year = productionYear(2026);
  data = { ...year, jurisdictions: year.jurisdictions.filter(j => ["US-TX", "US-NM"].includes(j.jurisdiction)) };
});

const id = "nm-workers-compensation-assessment";

function plain(home: UsScenario["home"], tenure: UsScenario["tenure"], wages: number[], children: number[]) {
  const s = changeHome(defaultUsScenario(), home);
  s.tenure = tenure;
  if (wages.length > 1) s.filingUnit.filingStatus = "married-filing-jointly";
  s.filingUnit.adults = wages.map((grossAnnualWages, i) => ({
    ...s.filingUnit.adults[0],
    id: `adult-${i + 1}`,
    grossAnnualWages,
  }));
  s.filingUnit.dependents = children.map(age => child(age));
  return restoreUsScenario(s);
}

for (const home of ["US-NM", "US-TX"] as const)
  for (const [tenure, wages, children] of [
    ["owner", [70000], []],
    ["renter", [70000], []],
    ["owner", [95000, 45000], []],
    ["renter", [60000, 40000], [5, 9]],
  ] as const)
    test(`NM from ${home} · ${tenure} · ${wages}`, () => {
      const scenario = plain(home, tenure, [...wages], [...children]);
      function result() {
        const estimate = wageComparison(
          { scenario, destination: home === "US-TX" ? "US-NM" : undefined, chartMembers: ["US-NM"] },
          data,
        );
        const column = home === "US-NM" ? estimate.home : estimate.destination;
        assert.equal(column.status, "available");
        assert.equal(column.tax.status, "complete");
        const line = column.tax.lines.find(l => l.id === id);
        assert.equal(line?.status, "estimated");
        const row = column.assumptions.find(a => a.label.startsWith("NM covered quarter-ends"));
        assert.equal(estimate.chart[0].assumption, line.assumption);
        if (home === "US-TX") {
          assert.equal(estimate.home.status, "available");
          assert.ok(!estimate.home.assumptions.some(a => a.label.startsWith("NM covered quarter-ends")));
        }
        return { line, row, total: column.tax.netYearlyTax };
      }
      const blank = result();
      const count = wages.length === 1 ? 4 : 2;
      assert.equal(blank.line.amount, 9);
      assert.equal(blank.row?.input.status, "available");
      assert.equal(blank.row.input.origin, "Default");
      assert.equal(blank.row.input.value, count);
      assert.equal(blank.row.input.evidence.derivation, blank.line.assumption);
      assert.equal(blank.row.label.includes("earner 2"), wages.length === 2);
      assert.ok(blank.line.assumption?.includes(`${count} NM covered quarter-ends assumed for earner 1`));
      assert.match(blank.line.assumption ?? "", /Household/);
      scenario.nmCoveredQuarters = Object.fromEntries(scenario.filingUnit.adults.map(a => [a.id, count]));
      const explicit = result();
      assert.equal(explicit.line.assumption, undefined);
      assert.equal(explicit.row, undefined);
      assert.equal(explicit.total, blank.total);
    });

for (const row of cases)
  test(`NM ${row.workers} blanks plus $${row.other} of other exposure`, () => {
    const s = plain("US-NM", "owner", [70000], []);
    const { workers } = calculateHousehold(s, data).quantities;
    assert.equal(workers.status, "complete");
    const jurisdiction = data.jurisdictions.find(j => j.jurisdiction === "US-NM");
    assert.ok(jurisdiction);
    // The editor supports two adults. Exercise the general payroll bound with a third wage base.
    const input = {
      workers: Array.from({ length: row.workers }, (_, i) => ({ ...workers.value[0], workerId: String(i) })),
      filingUnit: s.filingUnit,
      jurisdiction,
      federal: year.federal,
      nmPitRcRange: () => row.other,
    };
    const [line] = calculateEmployeePayroll(input);
    assert.equal(nmFiledAssessmentGap(jurisdiction, input)?.path, row.fee === null ? id : undefined);
    if (row.fee === null) {
      assert.equal(line.status, "missing");
      assert.match(line.reason, /covered quarter-ends/);
      return;
    }
    assert.equal(line.status, "estimated");
    assert.equal(line.amount, row.fee);
    assert.ok(line.assumption?.startsWith(`${row.count} NM`));
    let worst = 0;
    function enumerate(counts: number[]) {
      if (counts.length < row.workers) {
        for (let count = 0; count <= 4; count++) enumerate([...counts, count]);
        return;
      }
      const [entered] = calculateEmployeePayroll({ ...input, nmCoveredQuarters: Object.fromEntries(counts.entries()) });
      assert.equal(entered.status, "estimated");
      assert.equal(
        entered.amount,
        counts.reduce((sum, q) => sum + q * 2.25, 0),
      );
      assert.equal(entered.assumption, undefined);
      worst = Math.max(worst, Math.abs(entered.amount - (line.amount ?? 0)));
    }
    enumerate([]);
    assert.equal(worst, row.worst);
  });
