import assert from "node:assert/strict";
import { beforeEach } from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";

function pilotYear() {
  const year = productionYear(2026);
  function column(code: string) {
    const jurisdiction = year.jurisdictions.find(column => column.jurisdiction === code);
    assert.ok(jurisdiction, `Missing production pilot jurisdiction ${code}`);
    return jurisdiction;
  }
  year.jurisdictions = [column("US-CA"), column("US-NY"), column("US-TX")];
  return year;
}

export let pilot = pilotYear();
export let [, newYork, texas] = pilot.jurisdictions;
beforeEach(() => {
  pilot = pilotYear();
  [, newYork, texas] = pilot.jurisdictions;
});
