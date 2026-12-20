import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario } from "../../../src/us/contracts/household.ts";
import { type KansasClaim, ksClaimSchema } from "../../../src/us/contracts/kansas.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import golden from "./golden.json" with { type: "json" };

const year = loadYear(2026);
const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-KS") };

function price(received: number | undefined, saved: KansasClaim, filed?: KansasClaim) {
  const s = parseScenario({
    country: "US",
    year: 2026,
    home: "US-KS",
    residenceAndWork: "full-year-same-jurisdiction",
    employment: "ordinary-covered-private-sector",
    tenure: "owner",
    seniorResidence: "launch-2026",
    household: {},
    filingUnit: {
      filingStatus: "single",
      eligibleForFilingStatus: true,
      adults: [{ id: "adult-1", age: 66, eligibleSsn: true, grossAnnualWages: 41430, annualHealthPremium: 0 }],
      dependents: [],
      ksFederalEitcReceived: received,
    },
    homeOverrides: { home: "US-KS", year: 2026, ksHomestead: saved },
  });
  return calculateHousehold(s, data, filed && { ksHomestead: { year: s.year, claim: filed } }).results[0];
}

for (const { received, claim, signed } of golden) {
  test(`Kansas senior with $${received} received and ${JSON.stringify(claim)}`, () => {
    const r = price(received, ksClaimSchema.parse(claim));
    assert.equal(r.inputs.seniorLaunchParcel, true);
    assert.equal(r.tax.netYearlyTax?.toFixed(2), signed.toFixed(2));
  });
}

test("Each non-parcel line alone preserves the Kansas bill and reaches the claim", () => {
  const baseline = price(3002, {});
  assert.equal(baseline.tax.netYearlyTax?.toFixed(2), "10671.44");
  const lines: KansasClaim[] = [
    { wagesOrKansasAgi: 41430 },
    { otherTaxableIncome: 0 },
    { eligibleSocialSecurityAndSsi: 0 },
    { additionalPensionsAndRailroad: 0 },
    { assistance: 0 },
    { otherHouseholdIncome: 0 },
    { svrOtherKansasAgi: 0 },
    { disabilityVeteranOrSurvivorQualification: false },
    { svrQualification: "none" },
    { otherClaimFiled: "K-40PT" },
    { timelyPaidTax: 0 },
  ];
  for (const line of lines) {
    const r = price(3002, line);
    assert.deepEqual(r.inputs.annualOwnerTax, baseline.inputs.annualOwnerTax);
    assert.deepEqual(r.inputs.ksHomestead, { ...baseline.inputs.ksHomestead, ...line });
    assert.equal(r.tax.netYearlyTax, baseline.tax.netYearlyTax);
  }
});

test("Filed answers override saved answers and example defaults without erasing unrelated history", () => {
  const saved: KansasClaim = { svrQualification: "none", priorYearRefundAwarded: false, timelyPaidTax: 0 };
  const filed: KansasClaim = { svrQualification: "veteran", timelyPaidTax: undefined };
  const r = price(undefined, saved, filed);
  assert.equal(r.tax.netYearlyTax?.toFixed(2), "10271.44");
  assert.equal(r.inputs.ksHomestead?.priorYearRefundAwarded, false);
  assert.equal(r.inputs.ksHomestead?.timelyPaidTax, 3000);
  const blank = price(undefined, saved);
  assert.equal(blank.tax.netYearlyTax, null);
  assert.equal(blank.incomeTax.status, "incomplete");
  assert.ok(blank.incomeTax.gaps.some(g => g.reason.includes("EITC")));
});

test("Any personal parcel line displaces the example even with a filed income line", () => {
  const parcels: KansasClaim[] = [
    { refundAdvance: 0 },
    { eligibleGeneralPropertyTax: 0 },
    { deductiblePropertyTaxPaid: 0 },
    { svrBaseYear: false },
  ];
  for (const parcel of parcels) {
    const filed = { wagesOrKansasAgi: 41430 };
    const { inputs } = price(3002, parcel, filed);
    assert.ok(!inputs.seniorLaunchParcel);
    assert.deepEqual(inputs.ksHomestead, { ...parcel, ...filed, federalEitcReceived: 3002 });
  }
});
