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
    return calculateHousehold(
      s,
      { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) },
      { typicalSeniorHomes: [s.home] },
    ).results[0];
  });
  return function price(s: UsScenario) {
    const hash = usScenarioHash(s);
    const r = estimate(s);
    assert.equal(usScenarioHash(s), hash);
    assert.equal(r.tax.status, "complete");
    const answer = (id: string) => r.assumedAnswers?.find(a => a.control === id);
    assert.equal(r.incomeTax.status, "complete");
    return {
      unrounded: r.tax.netYearlyTax,
      total: r.tax.netYearlyTax.toFixed(2),
      display: r.display,
      answer,
      answers: r.assumedAnswers ?? [],
      sales: r.tax.lines.find(l => l.id === "sales")?.amount,
      taxable: r.incomeTax.value.federal.taxableIncome,
      creditLines: r.incomeTax.value.stateTaxes[0].returnLines,
      recovery: r.incomeTax.value.federal.additionalLines.schedule1Line8z,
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
