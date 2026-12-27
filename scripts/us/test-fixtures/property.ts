import assert from "node:assert/strict";
import { defaultUsScenario, usScenarioHash } from "../../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { jurisdictionSchema } from "../../../src/us/contracts/values.ts";
import type { UsYearData } from "../../../src/us/data/schema.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { distinctEstimates } from "./assumption-estimates.ts";

export function owner(code: string, annualPropertyBill: number, grossAnnualWages = 40000, age = 70) {
  const s = defaultUsScenario();
  s.home = jurisdictionSchema.parse(`US-${code}`);
  Object.assign(s.filingUnit.adults[0], { age, grossAnnualWages });
  s.homeOverrides = { home: s.home, year: s.year, annualPropertyBill };
  return s;
}

export function propertyPrices(getYear: () => UsYearData) {
  const estimate = distinctEstimates((s: UsScenario) => {
    const year = getYear();
    const [r] = calculateHousehold(
      s,
      { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) },
      { typicalSeniorHomes: [s.home] },
    ).results;
    // A full election can retain the year's program data. Copy only the
    // evidence these tests inspect, including both completion statuses.
    const { tax, incomeTax } = r;
    return {
      tax,
      display: r.display,
      answers: r.assumedAnswers ?? [],
      incomeTax:
        incomeTax.status === "complete"
          ? {
              status: incomeTax.status,
              taxable: incomeTax.value.federal.taxableIncome,
              creditLines: incomeTax.value.stateTaxes[0].returnLines,
              recovery: incomeTax.value.federal.additionalLines.schedule1Line8z,
            }
          : incomeTax,
    };
  });
  return function price(s: UsScenario) {
    const hash = usScenarioHash(s);
    const r = estimate(s);
    assert.equal(usScenarioHash(s), hash);
    assert.equal(r.tax.status, "complete");
    assert.equal(r.incomeTax.status, "complete");
    return {
      ...r.incomeTax,
      unrounded: r.tax.netYearlyTax,
      total: r.tax.netYearlyTax.toFixed(2),
      sales: r.tax.lines.find(l => l.id === "sales")?.amount,
      display: r.display,
      answers: r.answers,
      answer: (id: string) => r.answers.find(a => a.control === id),
    };
  };
}

export function confirmationTopic(id: string) {
  return /^(njSpecialExclusion|njDisabled-|njPriorDisability-|njPensionDisability-|mnDisabilityIncome-|wvSurvivor|wvHeptcOtherIncome|miSpecialExemption|miOtherReceipts|miAdditionalPremiums)/.test(
    id,
  )
    ? "Retirement"
    : "Home";
}
