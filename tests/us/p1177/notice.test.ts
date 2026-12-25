import assert from "node:assert/strict";
import { test } from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { resolvedTopicValue, resolvedWageValue } from "../../../src/us/ui/notice.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { type Topic, viewSchema } from "../../../src/us/ui/topics/view.ts";

const data = loadYear(2026);
const view = (topic: Topic, units: "us" | "metric" = "us") => viewSchema.parse({ topic, advanced: [topic], units });

function scenario(
  home: UsScenario["home"],
  adults: UsScenario["filingUnit"]["adults"],
  more: Partial<UsScenario> = {},
): UsScenario {
  return parseScenario({
    country: "US",
    year: 2026,
    home,
    residenceAndWork: "full-year-same-jurisdiction",
    employment: "ordinary-covered-private-sector",
    tenure: "owner",
    household: { annualTaxableSpending: 0, annualMiles: 0 },
    filingUnit: {
      filingStatus: adults.length > 1 ? "married-filing-jointly" : "single",
      eligibleForFilingStatus: true,
      adults,
      dependents: [],
    },
    ...more,
  });
}

function fieldValue(s: UsScenario, topic: Topic, fieldId: string, units: "us" | "metric" = "us") {
  const v = view(topic, units);
  const estimate = topicEstimate({ scenario: s }, data);
  const field = fieldsFor(topic, s, v, estimate).find(f => f.id === fieldId);
  assert.ok(field, `missing field ${fieldId}`);
  return { estimate, field, value: resolvedTopicValue(field, estimate, s, units) };
}

test("notice names the capped health premium the total uses for each worker", () => {
  // Issue #1217: Nevada, $40,200 wages, $62,100 health premium -> total caps at $40,200.
  const nv = scenario("US-NV", [
    { id: "adult-1", age: 40, eligibleSsn: true, grossAnnualWages: 40200, annualHealthPremium: 62100 },
  ]);
  const single = fieldValue(nv, "Household", "premium-1");
  assert.equal(single.field.entry, "62100");
  assert.equal(single.value, "40200");

  // After-tax treatment also caps at gross wages.
  const afterTax = scenario("US-NV", [
    {
      id: "adult-1",
      age: 40,
      eligibleSsn: true,
      grossAnnualWages: 40200,
      annualHealthPremium: 62100,
      healthPremiumTreatment: "after-tax",
    },
  ]);
  assert.equal(fieldValue(afterTax, "Household", "premium-1").value, "40200");

  // Second earner capped independently, and zero wages caps to zero.
  const joint = scenario("US-NV", [
    { id: "adult-1", age: 40, eligibleSsn: true, grossAnnualWages: 50000, annualHealthPremium: 3000 },
    { id: "adult-2", age: 40, eligibleSsn: true, grossAnnualWages: 10000, annualHealthPremium: 25000 },
  ]);
  assert.equal(fieldValue(joint, "Household", "premium-1").value, "3000");
  assert.equal(fieldValue(joint, "Household", "premium-2").value, "10000");

  const zeroWages = scenario("US-NV", [
    { id: "adult-1", age: 40, eligibleSsn: true, grossAnnualWages: 0, annualHealthPremium: 5000 },
  ]);
  assert.equal(fieldValue(zeroWages, "Household", "premium-1").value, "0");
});

test("notice names the accepted 401(k) reduction and Roth payment when capped or spilled over", () => {
  // Age 35 on $40,200 wages: elective deferral limit is $24,500 in 2026.
  const overTrad = scenario("US-NV", [
    {
      id: "adult-1",
      age: 35,
      eligibleSsn: true,
      grossAnnualWages: 40200,
      annualHealthPremium: 0,
      traditional401kAnnual: 50000,
    },
  ]);
  assert.equal(fieldValue(overTrad, "Retirement", "traditional401kAnnual-1").value, "24500");

  // Capped by FICA wages when wages are below the deferral limit.
  const lowWages = scenario("US-NV", [
    {
      id: "adult-1",
      age: 35,
      eligibleSsn: true,
      grossAnnualWages: 10000,
      annualHealthPremium: 0,
      roth401kAnnual: 15000,
    },
  ]);
  assert.equal(fieldValue(lowWages, "Retirement", "roth401kAnnual-1").value, "10000");

  // Mandatory Roth catch-up for age 55 above the wage threshold shifts catch-up from traditional to Roth.
  const catchup = scenario("US-NV", [
    {
      id: "adult-1",
      age: 55,
      eligibleSsn: true,
      grossAnnualWages: 200000,
      annualHealthPremium: 0,
      traditional401kAnnual: 30000,
      roth401kAnnual: 0,
    },
  ]);
  assert.equal(fieldValue(catchup, "Retirement", "traditional401kAnnual-1").value, "24500");
  assert.equal(fieldValue(catchup, "Retirement", "roth401kAnnual-1").value, "5500");
});

test("notice handles spending, miles and wages from resolved inputs and omits unavailable values", () => {
  const nv = scenario(
    "US-NV",
    [{ id: "adult-1", age: 70, eligibleSsn: true, grossAnnualWages: 40000, annualHealthPremium: 0 }],
    { household: {} },
  );
  const spending = fieldValue(nv, "Household", "annualTaxableSpending");
  assert.equal(spending.value, "9708");
  assert.equal(resolvedWageValue("wages-1", spending.estimate), "40000");
  assert.equal(resolvedWageValue("wages-1", undefined), undefined);

  // Missing spending or missing sales line omits the value instead of naming a reason string.
  const missingSpending = structuredClone(spending.estimate);
  missingSpending.quantities.annualTaxableSpending = {
    status: "missing",
    unit: "USD/year",
    reason: "Enter nontaxable Social Security benefits",
  };
  assert.equal(resolvedTopicValue(spending.field, missingSpending, nv, "us"), undefined);

  const missingSales = structuredClone(spending.estimate);
  assert.equal(missingSales.home.status, "available");
  if (missingSales.home.status === "available") {
    const idx = missingSales.home.tax.lines.findIndex(l => l.id === "sales");
    missingSales.home.tax.lines = missingSales.home.tax.lines.with(idx, {
      kind: "tax",
      category: "sales",
      id: "sales",
      jurisdiction: "US-NV",
      status: "missing",
      reason: "Sales tax unavailable",
    });
  }
  assert.equal(resolvedTopicValue(spending.field, missingSales, nv, "us"), undefined);
  assert.equal(
    resolvedTopicValue(spending.field, { ...spending.estimate, home: { status: "missing" } }, nv, "us"),
    undefined,
  );
  assert.equal(resolvedWageValue("wages-1", { ...spending.estimate, home: { status: "missing" } }), undefined);

  // Miles in US and metric units, and omitted when driving data is incomplete.
  const milesUs = fieldValue(nv, "Driving", "annualMiles", "us");
  const milesMetric = fieldValue(nv, "Driving", "annualMiles", "metric");
  assert.equal(milesUs.estimate.quantities.annualMiles.status, "available");
  if (milesUs.estimate.quantities.annualMiles.status === "available") {
    const rawMiles = milesUs.estimate.quantities.annualMiles.value;
    assert.equal(milesUs.value, String(Math.round(rawMiles)));
    assert.equal(milesMetric.value, String(Math.round(rawMiles * 1.609344)));
  }
  const missingGallons = structuredClone(milesUs.estimate);
  missingGallons.quantities.annualGasolineUsGallons = {
    status: "incomplete",
    gaps: [{ path: "litresPer100Km", reason: "Missing" }],
  };
  assert.equal(resolvedTopicValue(milesUs.field, missingGallons, nv, "us"), undefined);

  // Wages with unrounded cents in a legacy link name the exact amount, and incomplete workers omit it.
  const cents = scenario("US-NV", [
    { id: "adult-1", age: 40, eligibleSsn: true, grossAnnualWages: 40000.49, annualHealthPremium: 0 },
  ]);
  const centsEstimate = topicEstimate({ scenario: cents }, data);
  assert.equal(resolvedWageValue("wages-1", centsEstimate), "40000.49");
  const missingWorkers = structuredClone(centsEstimate);
  missingWorkers.quantities.workers = { status: "incomplete", gaps: [{ path: "healthPremium", reason: "Missing" }] };
  assert.equal(resolvedWageValue("wages-1", missingWorkers), undefined);
});

test("notice preserves entered PA city portion and omits withheld property bills", () => {
  const pa = scenario(
    "US-PA",
    [{ id: "adult-1", age: 40, eligibleSsn: true, grossAnnualWages: 60000, annualHealthPremium: 0 }],
    {
      homeOverrides: {
        home: "US-PA",
        year: 2026,
        cityEffectivePercentOfGross: 3,
        paCityIncomeTaxPercentOfGross: 2,
      },
    },
  );
  assert.equal(fieldValue(pa, "Household", "paCityIncomeTaxPercentOfGross").value, "2");
  assert.equal(fieldValue(pa, "Household", "cityEffectivePercentOfGross").value, "3");

  // Wisconsin gross bill leaves the property line missing in the total.
  const wi = scenario(
    "US-WI",
    [{ id: "adult-1", age: 70, eligibleSsn: true, grossAnnualWages: 20000, annualHealthPremium: 0 }],
    {
      homeOverrides: {
        home: "US-WI",
        year: 2026,
        annualPropertyBill: 3000,
        propertyReliefAlreadyIncluded: false,
      },
    },
  );
  assert.equal(fieldValue(wi, "Home", "annualPropertyBill").value, undefined);
});
