import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { parseScenario } from "../../../src/us/contracts/household.ts";
import { resolveJurisdictionInputs } from "../../../src/us/engine/defaults/resolve.ts";
import { renter } from "../../../src/us/engine/state/credits/regions/sa/maryland.ts";
import { calculate, complete, type Fixture, input, near } from "./helpers.ts";

const cases = ["round1-golden.json", "round2-golden.json", "round3-golden.json"].flatMap(file => {
  const golden: { cases: Fixture[] } = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, file), "utf8"));
  return golden.cases;
});

for (const c of cases)
  test(`independent regional regression: ${c.id}`, () => {
    const value = input(c);
    if (c.useDefaultRent) {
      assert.equal(value.quantities.rentBasis, "acs-gross-rent-proxy");
      const rent = value.jurisdictionInputs.annualQualifyingRent;
      assert.ok(rent.status === "available" && rent.origin === "Default");
      assert.equal(rent.value, c.annualRent);
    }
    const result = complete(calculate(value));
    const all = [...result.nonrefundableCredits, ...result.refundableCredits];
    for (const [id, expected] of Object.entries(c.expected)) {
      const credit = all.find(p => p.programId === id);
      assert.ok(credit, id);
      near(credit.amount, expected, `${c.id}: ${id}`);
      if (c.useDefaultRent) assert.ok(credit.evidence.sources.includes("p4-sa-acs-housing"));
    }
    for (const credit of all) if (credit.amount !== 0) assert.ok(credit.programId in c.expected, credit.programId);
    near(result.netIncomeTax, c.net, c.id);
    if (c.traditional401k || c.healthPremiums)
      for (const [i, worker] of value.workers.entries()) {
        const reduced =
          worker.grossAnnualWages -
          (c.traditional401k?.[i] ?? 0) -
          (c.healthTreatments?.[i] === "after-tax" ? 0 : (c.healthPremiums?.[i] ?? 0));
        near(worker.federalIncomeWages, reduced, `${c.id}: resolved wage ${i}`);
      }
  });

function fixture(id: string) {
  const c = cases.find(c => c.id === id);
  assert.ok(c, id);
  return c;
}

test("MD under-60 child documentation is a gap only when an ITIN-only child is needed for a positive award", () => {
  const c = fixture("md-renter-prior-child");
  const missing = calculate(input({ ...c, childEligibleSsns: [false, false] }));
  assert.equal(missing.status, "incomplete");
  if (missing.status !== "incomplete") throw new Error("Expected documentation gap");
  assert.ok(missing.gaps.some(g => g.path.includes("eligibleSsn") && g.reason.includes("Social Security card")));
  assert.equal(calculate(input({ ...c, childEligibleSsns: [true, false] })).status, "complete");
  const zero = input({ ...c, annualRent: 0, childEligibleSsns: [false, false] });
  assert.equal(calculate(zero).status, "complete");
  zero.quantities.rentBasis = "acs-gross-rent-proxy";
  assert.equal(complete(calculate(zero)).refundableCredits[0].amount, 0);
});

test("MD ACS gross-rent estimates disclose the possible utility component", () => {
  const value = input(fixture("md-renter-prior-child"));
  value.quantities.rentBasis = "acs-gross-rent-proxy";
  const result = complete(calculate(value));
  const credit = result.refundableCredits[0];
  assert.equal(credit.evidence.estimated, true);
  if (value.data.housingCredits.status !== "available" || !("calculate" in renter))
    throw new Error("Missing renter formula");
  const program = value.data.housingCredits.programs[0];
  const details = renter.calculate({ input: value, applied: new Map(), entitlements: new Map() }, program);
  assert.ok(details.evidence?.some(e => /ACS gross rent.*may include utilities/.test(e.derivation ?? "")));
});

test("MD default net bills cannot earn duplicate owner relief even when the relief flag is false", () => {
  const value = input(fixture("md-owner-entered-gross"));
  const scenario = parseScenario({
    country: "US",
    year: 2026,
    home: "US-MD",
    residenceAndWork: "full-year-same-jurisdiction",
    employment: "ordinary-covered-private-sector",
    tenure: "owner",
    household: {},
    filingUnit: value.filingUnit,
  });
  value.jurisdictionInputs = resolveJurisdictionInputs({ scenario, quantities: value.quantities, data: value.data });
  const bill = value.jurisdictionInputs.annualOwnerTax;
  assert.equal(bill.status, "available");
  if (bill.status !== "available") throw new Error("Missing bill");
  assert.equal(bill.origin, "Default");
  near(Math.round(bill.value), 1825);
  assert.equal(value.jurisdictionInputs.propertyReliefAlreadyIncluded, false);
  near(complete(calculate(value)).netIncomeTax, 0);
});
