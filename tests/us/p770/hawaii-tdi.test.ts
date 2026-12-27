import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { parseScenario } from "../../../src/us/contracts/household.ts";
import { calculateWageBases } from "../../../src/us/engine/federal/wages.ts";
import { calculateEmployeePayroll } from "../../../src/us/engine/payroll/index.ts";
import golden from "./golden.json" with { type: "json" };

let federal: ReturnType<typeof productionYear>["federal"];
let hawaii: ReturnType<typeof productionYear>["jurisdictions"][number];

test.beforeEach(() => {
  const year = productionYear(2026);
  federal = year.federal;
  const column = year.jurisdictions.find(j => j.jurisdiction === "US-HI");
  assert.ok(column);
  hawaii = column;
});

for (const fixture of golden) {
  test(`Hawaii TDI: ${fixture.id}`, () => {
    const scenario = parseScenario({
      country: "US",
      year: 2026,
      home: "US-HI",
      residenceAndWork: "full-year-same-jurisdiction",
      employment: "ordinary-covered-private-sector",
      tenure: "owner",
      household: {},
      filingUnit: {
        filingStatus: fixture.workers.length === 1 ? "single" : "married-filing-jointly",
        eligibleForFilingStatus: true,
        dependents: [],
        adults: fixture.workers.map((worker, i) => ({
          id: `adult-${i}`,
          age: 40,
          eligibleSsn: true,
          traditional401kAnnual: 0,
          roth401kAnnual: 0,
          ...worker,
        })),
      },
    });
    const wages = calculateWageBases(scenario, federal);
    assert.ok(wages.status === "complete");
    const lines = calculateEmployeePayroll({
      filingUnit: scenario.filingUnit,
      workers: wages.value,
      jurisdiction: hawaii,
      federal,
    });
    const tdi = lines.find(line => line.id === "hi-temporary-disability");
    assert.ok(tdi?.status === "estimated");
    assert.ok(Math.abs(tdi.amount - fixture.tdi) < 1e-8, `expected ${fixture.tdi}, got ${tdi.amount}`);
  });
}

test("Hawaii TDI: nonzero Roth 401(k) deferral stays in below-cap wages (#776)", () => {
  // HRS §392-3 incorporates HRS §383-11(1)(C): Section 125 health premiums are excluded from
  // TDI wages, while employee traditional and Roth 401(k) deferrals remain in TDI wages.
  // 2026 elective deferral limit is $24,500 ($3,000 + $12,000 = $15,000 <= $24,500).
  // TDI wages = $55,000 - $7,471 = $47,529 (below the $78,000 cap = 52 * min($1,500.21, $7.50 / 0.005)).
  // Expected TDI = $47,529 * 0.005 = $237.645 (deducting the $12,000 Roth deferral would give $177.645).
  const scenario = parseScenario({
    country: "US",
    year: 2026,
    home: "US-HI",
    residenceAndWork: "full-year-same-jurisdiction",
    employment: "ordinary-covered-private-sector",
    tenure: "owner",
    household: {},
    filingUnit: {
      filingStatus: "single",
      eligibleForFilingStatus: true,
      dependents: [],
      adults: [
        {
          id: "adult-0",
          age: 40,
          eligibleSsn: true,
          grossAnnualWages: 55000,
          annualHealthPremium: 7471,
          healthPremiumTreatment: "section125",
          traditional401kAnnual: 3000,
          roth401kAnnual: 12000,
        },
      ],
    },
  });
  const wages = calculateWageBases(scenario, federal);
  assert.ok(wages.status === "complete");
  assert.equal(wages.value[0].roth401kPayment, 12000);
  const lines = calculateEmployeePayroll({
    filingUnit: scenario.filingUnit,
    workers: wages.value,
    jurisdiction: hawaii,
    federal,
  });
  const tdi = lines.find(line => line.id === "hi-temporary-disability");
  assert.ok(tdi?.status === "estimated");
  assert.ok(Math.abs(tdi.amount - 237.645) < 1e-8, `expected 237.645, got ${tdi.amount}`);
});

test("Hawaii TDI: family fixture omitting premium and treatment uses default Section 125 reduction (#776)", () => {
  // Two adults select the 2026 KFF family default ($7,471) with default Section 125 treatment on
  // the higher earner ($60,000). Under Hawaii Prepaid Health Care (hi-prepaid-health-premium-limit),
  // $60,000 >= 12 * $1,387 = $16,644, so the employee-only share (min($1,672, $7,471) = $1,672) is
  // capped at 1.5% * $60,000 = $900; adding the dependent share ($7,471 - $1,672 = $5,799) gives
  // a $6,699 Section 125 reduction.
  // Worker 0 TDI wages = $60,000 - $6,699 = $53,301 (< $78,000 cap) -> $53,301 * 0.005 = $266.505.
  // Worker 1 has $0 default premium -> $55,000 * 0.005 = $275.00.
  // Total expected TDI = $266.505 + $275.00 = $541.505 (ignoring the default would give $575.00).
  const scenario = parseScenario({
    country: "US",
    year: 2026,
    home: "US-HI",
    residenceAndWork: "full-year-same-jurisdiction",
    employment: "ordinary-covered-private-sector",
    tenure: "owner",
    household: {},
    filingUnit: {
      filingStatus: "married-filing-jointly",
      eligibleForFilingStatus: true,
      dependents: [],
      adults: [
        {
          id: "adult-0",
          age: 40,
          eligibleSsn: true,
          grossAnnualWages: 60000,
          traditional401kAnnual: 0,
          roth401kAnnual: 0,
        },
        {
          id: "adult-1",
          age: 40,
          eligibleSsn: true,
          grossAnnualWages: 55000,
          traditional401kAnnual: 0,
          roth401kAnnual: 0,
        },
      ],
    },
  });
  const wages = calculateWageBases(scenario, federal);
  assert.ok(wages.status === "complete");
  assert.equal(wages.value[0].healthPremium.status, "available");
  assert.equal(wages.value[0].healthPremium.origin, "Default");
  assert.equal(wages.value[0].section125Reduction, 6699);
  const lines = calculateEmployeePayroll({
    filingUnit: scenario.filingUnit,
    workers: wages.value,
    jurisdiction: hawaii,
    federal,
  });
  const tdi = lines.find(line => line.id === "hi-temporary-disability");
  assert.ok(tdi?.status === "estimated");
  assert.ok(Math.abs(tdi.amount - 541.505) < 1e-8, `expected 541.505, got ${tdi.amount}`);
});
