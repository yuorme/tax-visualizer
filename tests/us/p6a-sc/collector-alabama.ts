import assert from "node:assert/strict";
import type { JurisdictionData } from "../../../src/us/data/schema.ts";

export function addCollectorAlabamaCharityFloor(column: JurisdictionData) {
  assert.equal(column.jurisdiction, "US-AL");
  const base = column.incomeTax.base;
  assert.equal(base.status, "available");
  const program = base.programs.find(p => p.id === "al-base");
  assert.ok(program);
  assert.ok(!Object.hasOwn(program.params, "charitable-agi-floor"));
  // The pinned collector cases supply gifts already adjusted for Alabama's limits.
  program.params["charitable-agi-floor"] = {
    status: "available",
    value: 0,
    unit: "percent",
    evidence: program.evidence,
  };
}
