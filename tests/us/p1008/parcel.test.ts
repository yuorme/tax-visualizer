import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario } from "../../../src/us/contracts/household.ts";
import { type KansasClaim, ksClaimSchema } from "../../../src/us/contracts/kansas.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import golden from "./golden.json" with { type: "json" };

const year = loadYear(2026);
const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-KS") };

function price(
  received: number | undefined,
  saved: KansasClaim,
  filed?: KansasClaim,
  { wages = 41430, benefits, bill, age = 66 }: { wages?: number; benefits?: number; bill?: number; age?: number } = {},
) {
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
      adults: [
        {
          id: "adult-1",
          age,
          eligibleSsn: true,
          grossAnnualWages: wages,
          annualHealthPremium: 0,
          ...(benefits && { socialSecurityBenefits: { gross: benefits, taxable: 0, nontaxable: benefits } }),
        },
      ],
      dependents: [],
      ksFederalEitcReceived: received,
    },
    homeOverrides: { home: "US-KS", year: 2026, ksHomestead: saved, annualPropertyBill: bill },
  });
  return calculateHousehold(s, data, filed && { ksHomestead: { year: s.year, claim: filed } }).results[0];
}

for (const { received, claim, signed, ...facts } of golden) {
  test(`Kansas senior with $${received} received and ${JSON.stringify(claim)}`, () => {
    const parsed = ksClaimSchema.parse(claim);
    for (const r of [price(received, parsed, undefined, facts), price(received, {}, parsed, facts)]) {
      if (facts.bill === undefined && (parsed.timelyPaidTax ?? 0) <= 3000)
        assert.equal(r.inputs.seniorLaunchParcel, true);
      else assert.ok(!r.inputs.seniorLaunchParcel);
      if (signed === null) assert.equal(r.tax.netYearlyTax, null);
      else assert.equal(r.tax.netYearlyTax?.toFixed(2), signed.toFixed(2));
    }
  });
}

function missing(r: ReturnType<typeof price>, path: string, reason: RegExp) {
  assert.equal(r.tax.netYearlyTax, null);
  assert.equal(r.incomeTax.status, "incomplete");
  assert.ok(r.incomeTax.gaps.some(g => g.path === path && reason.test(g.reason)));
}

test("K-40PT lines 11–12 require a compatible bill and pay 75% of the timely amount", () => {
  const wages = 25968;
  const filed = { timelyPaidTax: 3100 };
  const unknown = price(0, { timelyPaidTax: 3000 }, filed, { wages });
  missing(unknown, "annualPropertyBill", /timely payment/);
  assert.deepEqual(unknown.inputs.ksHomestead, { ...filed, federalEitcReceived: 0 });
  const net = { wages, bill: 3000 };
  missing(price(0, { priorYearRefundAwarded: false }, filed, net), "annualPropertyBill", /timely payment/);
  missing(
    price(0, { eligibleGeneralPropertyTax: 3000 }, filed, { wages, bill: 3200 }),
    "annualPropertyBill",
    /timely payment/,
  );
  // A net bill plus the advance covers the payment. The same advance reduces the refund once.
  assert.equal(price(0, { refundAdvance: 100 }, filed, net).tax.netYearlyTax?.toFixed(2), "4614.10");
  for (const bill of [3000, 3100, 3200]) {
    const r = price(0, { refundAdvance: 0, eligibleGeneralPropertyTax: bill }, filed, { wages, bill });
    if (bill < 3100) {
      missing(r, "annualPropertyBill", /timely payment/);
      continue;
    }
    assert.equal(r.incomeTax.status, "complete");
    const credits = r.incomeTax.value.stateTaxes[0].refundableCredits;
    assert.equal(credits.find(c => c.programId === "ks-safesr-deferred")?.amount, 2325);
    assert.equal(r.tax.netYearlyTax?.toFixed(2), bill === 3100 ? "4614.10" : "4714.10");
  }
});

test("K-40SVR filing alone does not answer lines 1–3", () => {
  const filed = { otherClaimFiled: "K-40SVR" } as const;
  const r = price(3002, {}, filed);
  missing(r, "ksPropertyClaim", /veteran or surviving spouse/);
  assert.equal(r.inputs.ksHomestead?.svrQualification, undefined);
  assert.deepEqual(r.inputs.ksHomestead?.svrBaseYear, { value: 200000, tax: 2600 });
  const saved = { ...filed, svrQualification: "none" } as const;
  assert.equal(price(3002, saved, { svrQualification: "veteran" }).tax.netYearlyTax?.toFixed(2), "10271.44");
  assert.equal(price(3002, {}, filed, { age: 67 }).tax.netYearlyTax?.toFixed(2), "10271.44");
});

test("Personal lines cannot classify Social Security for K-40H or K-40PT line 6", () => {
  const facts = { wages: 19000, benefits: 12000 };
  const lines: KansasClaim[] = [
    { disabilityVeteranOrSurvivorQualification: true, svrQualification: "none" },
    { svrQualification: "veteran" },
    { svrQualification: "survivor" },
    { otherClaimFiled: "K-40PT" },
    { otherTaxableIncome: 1 },
    { timelyPaidTax: 3000 },
  ];
  for (const claim of lines) {
    const r = price(0, {}, claim, facts);
    missing(r, "ksPropertyClaim", /eligible benefits/);
    assert.equal(r.inputs.ksHomestead?.eligibleSocialSecurityAndSsi, undefined);
  }
  const saved = { ...lines[0], eligibleSocialSecurityAndSsi: 12000 };
  assert.equal(price(0, saved, { eligibleSocialSecurityAndSsi: 0 }, facts).tax.netYearlyTax?.toFixed(2), "3611.31");
  // An elected SVR depends on Kansas AGI alone, so neither line 6 classification changes it.
  const elected = price(0, { otherClaimFiled: "K-40SVR", svrQualification: "survivor" }, undefined, facts);
  assert.equal(elected.tax.netYearlyTax?.toFixed(2), "5461.31");
});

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
