import "../../../scripts/us/test-fixtures/metrics.ts";
import assert from "node:assert/strict";
import { loadYear } from "../../../src/us/data/load.ts";

const year = loadYear(2026);

function column(code: string) {
  const jurisdiction = year.jurisdictions.find(column => column.jurisdiction === code);
  assert.ok(jurisdiction, `Missing production pilot jurisdiction ${code}`);
  return jurisdiction;
}

export const texas = column("US-TX");
export const newYork = column("US-NY");
export const pilot = { ...year, jurisdictions: [column("US-CA"), newYork, texas] };
