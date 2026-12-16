import assert from "node:assert/strict";
import test from "node:test";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { createHouseholdDefaultsResolver, resolveJurisdictionInputs } from "../../../src/us/engine/defaults/resolve.ts";
import { calculateWageBases } from "../../../src/us/engine/federal/index.ts";
import { resolveSeniorProperty, seniorHouseholdProgram } from "../../../src/us/engine/household/senior-property.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase, stateBaseCandidates } from "../../../src/us/engine/state/base/index.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { inputFor, complete as value } from "../p6a-sa/helpers.ts";
import { child, household, year } from "../p414-midwest/production.ts";
import { actual, data, filed, saved } from "../p841/support.ts";
import g from "./round2.json" with { type: "json" };

const opts = { federalData: year.federal };
const rtc = "credit:md-renters-credit:applied";

function family(owner = false) {
  const s = household("US-MD", {
    status: "head-of-household",
    wages: [16000],
    dependents: [child(8)],
    tenure: owner ? "owner" : "renter",
    entries: { monthlyQualifyingRent: 900, qualifyingRentMonths: 12 },
    overrides: { marylandLocality: "allegany", ...(owner && { annualPropertyBill: 1500 }) },
  });
  s.filingUnit.mdRtcEligible = false;
  return s;
}

for (const path of ["household", "saved", "filed"] as const) {
  const scenario = (s: UsScenario) => (path === "household" ? s : saved(s));
  function checkRent(s: UsScenario, expected: number[], owner = false) {
    if (path === "filed") {
      const tax = value(filed(saved(s), confirmed(owner)));
      assert.equal(tax.returnLines[rtc], expected[0]);
      assert.equal(tax.netIncomeTax, expected[1]);
    } else {
      const r = actual(scenario(s));
      assert.equal(r.line(rtc), expected[0]);
      assert.equal(r.bar.tax.netYearlyTax, expected[2]);
    }
  }
  function confirmed(owner = false) {
    const s = family(owner);
    s.housingSubsidyStatus = "unsubsidized";
    s.filingUnit.mdRtcIncome = 16000;
    return s;
  }
  function gap(s: UsScenario, field: string) {
    const result =
      path === "filed"
        ? filed(saved(s), confirmed(s.tenure === "owner"))
        : calculateHousehold(scenario(s), data(s)).results[0].incomeTax;
    assert.equal(result.status, "incomplete");
    assert.ok(
      result.gaps.some(gap => gap.path === field),
      JSON.stringify(result.gaps),
    );
  }
  for (const home of ["US-DE", "US-MD"] as const) {
    test(`${home} claimable pension after exclusions, ${path}`, () => {
      const s = household(home, { adultAge: 67, wages: [0], entries: { monthlyQualifyingRent: 0 } });
      const key = home === "US-DE" ? "dePension" : "mdPension";
      const a = s.filingUnit.adults[0];
      a.claimableAsDependent = true;
      for (const [income, kind] of [
        [400, "railroad"],
        [4000, "railroad"],
        [4000, "ordinary"],
        [400, "unclassified"],
        [400, "ineligible"],
      ] as const) {
        a.annualQualifyingPension = income;
        a[key] = kind;
        if (path === "filed") {
          const input = inputFor({ jurisdiction: home, wages: [0] });
          input.filingUnit = saved(s).filingUnit;
          input.data = data(s).jurisdictions[0];
          assert.equal(input.federal.pass, "final");
          input.federal.lines.adjustedGrossIncome = income;
          assert.equal(value(calculateStateBase(input, opts))[0].taxableIncome, 0);
          assert.equal(stateBaseCandidates(input, opts).status, "complete");
          input.federal.lines.adjustedGrossIncome += 50000;
          assert.equal(calculateStateBase(input, opts).status, "incomplete");
        } else {
          const r = actual(scenario(s));
          assert.equal(r.income.federal.netIncomeTax, 0);
          assert.equal(r.income.stateTaxes[0].netIncomeTax, 0);
          assert.equal(r.bar.tax.netYearlyTax, g.claimable[home]);
        }
      }
    });
  }
  test(`DE January birthday below June cutoff, ${path}`, () => {
    const s = household("US-DE", { wages: [50000], tenure: "owner", adultAge: 64 });
    s.seniorResidence = "launch-2026";
    s.filingUnit.adults[0].januaryFirstBirthday = true;
    if (path === "filed") {
      const input = inputFor({ jurisdiction: s.home, wages: [50000] });
      input.data = data(s).jurisdictions[0];
      input.filingUnit = saved(s).filingUnit;
      input.quantities = createHouseholdDefaultsResolver(calculateWageBases)(s, data(s));
      const raw = resolveJurisdictionInputs({ scenario: s, quantities: input.quantities, data: input.data });
      const bill = resolveSeniorProperty(
        s,
        input.data,
        raw,
        seniorHouseholdProgram(input.data, input.filingUnit),
      ).annualOwnerTax;
      assert.equal(bill.status, "available");
      assert.equal(bill.value, g.younger[0]);
      input.jurisdictionInputs.annualOwnerTax = bill;
      assert.equal(value(calculateStateBase(input, opts))[0].taxableIncome, g.younger[1]);
    } else {
      const r = actual(scenario(s));
      assert.equal(r.tax("property"), g.younger[0]);
      assert.equal(Number(r.bar.tax.netYearlyTax?.toFixed(2)), g.younger[2]);
    }
  });
  test(`MD family missing prior income, ${path}`, () => {
    const s = family();
    gap(s, "mdRtcIncome");
    s.filingUnit.mdRtcIncome = 60000;
    checkRent(s, g.renterNo);
    delete s.filingUnit.mdRtcIncome;
    delete s.filingUnit.mdRtcEligible;
    gap(s, "mdRtcIncome");
  });
  test(`MD both RTC routes agree, ${path}`, () => {
    const s = family();
    s.filingUnit.mdRtcIncome = 16000;
    delete s.filingUnit.mdRtcEligible;
    checkRent(s, g.renterYes);
    s.filingUnit.mdRtcIncome = 21149;
    checkRent(s, g.boundary);
    s.filingUnit.mdRtcIncome = 21150;
    gap(s, "mdRtcEligible");
    s.filingUnit.mdRtcIncome = 60000;
    checkRent(s, g.renterNo);
  });
  test(`MD family prior subsidy after purchase, ${path}`, () => {
    const s = family(true);
    s.filingUnit.mdRtcIncome = 16000;
    gap(s, "quantities.housingSubsidyStatus");
    s.housingSubsidyStatus = "unsubsidized";
    checkRent(s, g.ownerYes, true);
    delete s.filingUnit.mdRtcEligible;
    checkRent(s, g.ownerYes, true);
    s.housingSubsidyStatus = "subsidized";
    gap(s, "mdRtcEligible");
    s.filingUnit.mdRtcEligible = true;
    checkRent(s, g.ownerYes, true);
    s.filingUnit.mdRtcEligible = false;
    checkRent(s, g.ownerNo, true);
    delete s.filingUnit.mdRtcIncome;
    checkRent(s, g.ownerNo, true);
    delete s.housingSubsidyStatus;
    s.household.qualifyingRentMonths = 5;
    checkRent(s, g.ownerNo, true);
  });
}

test("DE January birthday in either column leaves the full parcel until a co-owner qualifies", () => {
  const s = household("US-DE", { wages: [50000, 0], status: "married-filing-jointly", tenure: "owner", adultAge: 64 });
  s.seniorResidence = "launch-2026";
  const [younger, other] = s.filingUnit.adults;
  younger.januaryFirstBirthday = true;
  for (let i = 0; i < 2; i++) {
    other.age = 64;
    assert.equal(actual(saved(s)).tax("property"), g.younger[0]);
    other.age = 66;
    assert.equal(actual(saved(s)).tax("property"), 1500);
    s.filingUnit.adults.reverse();
  }
});

test("MD owner editor saves prior subsidy at home and destination", () => {
  for (const home of ["US-MD", "US-TX", "US-CA", "US-HI"] as const) {
    const s = family(true);
    s.home = home;
    if (home !== "US-MD") delete s.homeOverrides;
    const fields = fieldsFor("Home", s, viewSchema.parse({ destination: "US-MD" }));
    for (const key of ["monthlyQualifyingRent", "qualifyingRentMonths"])
      assert.equal(fields.filter(f => f.id === key).length, 1, home);
    const options = fields.filter(f => f.id === "subsidy");
    assert.equal(options.length, 1);
    const f = options[0];
    assert.ok(f.set);
    f.set("subsidized");
    assert.equal(saved(s).housingSubsidyStatus, "subsidized");
  }
});
