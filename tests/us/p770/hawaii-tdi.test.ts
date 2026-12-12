import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario } from "../../../src/us/contracts/household.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { calculateWageBases } from "../../../src/us/engine/federal/wages.ts";
import { calculateEmployeePayroll } from "../../../src/us/engine/payroll/index.ts";
import golden from "./golden.json" with { type: "json" };

const { federal, jurisdictions } = loadYear(2026);
const hawaii = jurisdictions.find(j => j.jurisdiction === "US-HI");
assert.ok(hawaii);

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
