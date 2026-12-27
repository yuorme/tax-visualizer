import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { parseScenario } from "../../../src/us/contracts/household.ts";
import { type KansasClaim, ksClaimSchema } from "../../../src/us/contracts/kansas.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import golden from "./golden.json" with { type: "json" };
import standalone from "./standalone.json" with { type: "json" };

let year: ReturnType<typeof productionYear>;
let data: ReturnType<typeof productionYear>;
test.beforeEach(() => {
  year = productionYear(2026);
  data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-KS") };
});

interface Owner {
  wages?: number;
  benefits?: number;
  bill?: number;
  age?: number;
}

function scenario(
  received: number | undefined,
  saved: KansasClaim,
  { wages = 41430, benefits, bill, age = 66 }: Owner,
) {
  return parseScenario({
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
}

function price(received: number | undefined, saved: KansasClaim, filed?: KansasClaim, facts: Owner = {}) {
  const s = scenario(received, saved, facts);
  return calculateHousehold(s, data, filed && { ksHomestead: { year: s.year, claim: filed } }).results[0];
}

for (const { received, claim, signed, ...facts } of golden) {
  test(`Kansas senior with $${received} received and ${JSON.stringify(claim)}`, () => {
    const parsed = ksClaimSchema.parse(claim);
    for (const r of [price(received, parsed, undefined, facts), price(received, {}, parsed, facts)]) {
      if (facts.bill === undefined && (parsed.otherClaimFiled === "K-40SVR" || (parsed.timelyPaidTax ?? 0) <= 3000))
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

// Prepare the base and schedule on a complete return, then pass the independent
// claim directly to the credit stage without the household's parcel resolution.
function credits(wages: number, received: number, claim: KansasClaim, bill?: number) {
  const s = scenario(received, {}, { wages, bill });
  const {
    quantities,
    results: [r],
  } = calculateHousehold(
    s,
    data,
    bill === undefined
      ? undefined
      : {
          ksHomestead: {
            year: s.year,
            claim: { eligibleGeneralPropertyTax: bill, refundAdvance: 0, timelyPaidTax: bill },
          },
        },
  );
  assert.equal(quantities.workers.status, "complete");
  assert.equal(r.incomeTax.status, "complete");
  const { stateReturn, federal, elections } = r.incomeTax.value;
  const input = {
    data: data.jurisdictions[0],
    quantities,
    workers: quantities.workers.value,
    filingUnit: s.filingUnit,
    elections,
    base: stateReturn.bases[0],
    federal: { pass: "final" as const, lines: federal },
    jurisdictionInputs: { ...r.inputs, ksHomestead: claim },
  };
  const schedule = calculateStateSchedule(input);
  assert.equal(schedule.status, "complete");
  return createStateCreditCalculator({ federalData: year.federal })({ ...input, schedule: schedule.value });
}

const parcel = { eligibleGeneralPropertyTax: 3000, refundAdvance: 0, svrBaseYear: { value: 200000, tax: 2600 } };

test("A filed K-40PT leaves line 11 open only when it can change the award", () => {
  const filed = { otherClaimFiled: "K-40PT" } as const;
  const facts = { wages: 25968 };
  const r = price(0, {}, filed, facts);
  missing(r, "ksPropertyClaim", /timely paid tax/);
  assert.equal(r.inputs.ksHomestead?.timelyPaidTax, undefined);
  assert.equal(credits(25968, 0, { ...parcel, ...filed }).status, "incomplete");
  assert.equal(price(0, { timelyPaidTax: 2000 }, filed, facts).tax.netYearlyTax?.toFixed(2), "5339.10");
  assert.equal(price(1, {}, filed, facts).tax.netYearlyTax?.toFixed(2), "6839.10");
  // At 75%, an unclassified $20 payment spans $15, and $21 spans $16 after rounding.
  for (const bill of [20, 21]) {
    const c = credits(25968, 0, { ...filed, eligibleGeneralPropertyTax: bill, refundAdvance: 0 }, bill);
    assert.equal(c.status, bill === 20 ? "complete" : "incomplete");
  }
});

test("An SVR income or special qualification answer cannot supply the certification", () => {
  for (const line of [
    { svrOtherKansasAgi: 0 },
    { svrOtherKansasAgi: 18006 },
    { disabilityVeteranOrSurvivorQualification: true },
  ]) {
    const r = price(3002, {}, line);
    missing(r, "ksHomestead.svrQualification", /veteran or surviving spouse/);
    assert.equal(r.inputs.ksHomestead?.svrQualification, undefined);
    assert.equal(credits(41430, 3002, { ...parcel, ...line }).status, "incomplete");
    assert.equal(price(3002, line, { svrQualification: "survivor" }).tax.netYearlyTax?.toFixed(2), "10271.44");
  }
  assert.equal(price(3002, { svrOtherKansasAgi: 18007 }).tax.netYearlyTax?.toFixed(2), "10671.44");
});

test("Filed K-40SVR lines 7–9 ignore a stale PT payment", () => {
  const filed = { ...parcel, otherClaimFiled: "K-40SVR", svrQualification: "survivor" } as const;
  for (const timelyPaidTax of [undefined, 0, 3000, 3100, 5000]) {
    const r = price(3002, { timelyPaidTax }, filed, { bill: 3000 });
    assert.equal(r.tax.netYearlyTax?.toFixed(2), "10271.44");
    const c = credits(41430, 3002, { ...filed, timelyPaidTax }, 3000);
    assert.equal(c.status, "complete");
    assert.equal(c.value.returnLines["credit:ks-svr-deferred:applied"], 400);
  }
  // A stale PT amount also cannot establish a missing SVR line 7.
  const incomplete = { ...filed, eligibleGeneralPropertyTax: undefined };
  assert.equal(credits(41430, 3002, { ...incomplete, timelyPaidTax: 3100 }, 3000).status, "incomplete");
  missing(
    price(3002, { timelyPaidTax: 3100 }, incomplete, { bill: 3000 }),
    "ksHomestead.eligibleGeneralPropertyTax",
    /general property tax/,
  );
});

test("Standalone K-40PT checks line 11 against gross tax before calculating line 12", () => {
  // Either amount alone can contradict the payment, even when the other covers it.
  for (const [bill, eligibleGeneralPropertyTax] of [
    [3200, 3000],
    [3000, 3200],
  ]) {
    const c = credits(25968, 0, { ...parcel, eligibleGeneralPropertyTax, timelyPaidTax: 3100 }, bill);
    assert.equal(c.status, "incomplete");
    assert.ok(c.gaps.some(g => g.path === "annualPropertyBill"));
  }
  for (const { bill, timelyPaidTax, advance, netAward } of standalone) {
    const claim = { ...parcel, eligibleGeneralPropertyTax: bill + advance, refundAdvance: advance, timelyPaidTax };
    const c = credits(25968, 0, claim, bill === 3000 && !advance ? undefined : bill);
    if (netAward === null) {
      assert.equal(c.status, "incomplete");
      assert.ok(c.gaps.some(g => g.path === "annualPropertyBill"));
    } else {
      assert.equal(c.status, "complete");
      assert.equal(c.value.returnLines["credit:ks-safesr-deferred:applied"], netAward);
    }
  }
});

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
    const expected = { ...baseline.inputs.ksHomestead, ...line };
    if (line.otherClaimFiled === "K-40PT") delete expected.timelyPaidTax;
    if (line.svrOtherKansasAgi !== undefined) delete expected.svrQualification;
    assert.deepEqual(r.inputs.ksHomestead, expected);
    if (line.svrOtherKansasAgi !== undefined) missing(r, "ksHomestead.svrQualification", /veteran or surviving spouse/);
    else assert.equal(r.tax.netYearlyTax, baseline.tax.netYearlyTax);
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
