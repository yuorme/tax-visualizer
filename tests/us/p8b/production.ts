import assert from "node:assert/strict";
import { freezeYear } from "../../../scripts/us/test-fixtures/freeze-year.ts";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";

const year = productionYear(2026);

function column(code: string) {
  const jurisdiction = year.jurisdictions.find(column => column.jurisdiction === code);
  assert.ok(jurisdiction, `Missing production pilot jurisdiction ${code}`);
  return jurisdiction;
}

export const pilot = freezeYear({ ...year, jurisdictions: [column("US-CA"), column("US-NY"), column("US-TX")] });
export const [, newYork, texas] = pilot.jurisdictions;
