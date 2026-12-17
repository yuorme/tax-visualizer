import assert from "node:assert/strict";

import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateFederalPayroll } from "../../../src/us/engine/federal/index.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { federalLines, makeBase } from "../../../src/us/engine/state/base/shared.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { marylandLocalTaxes } from "../../../src/us/engine/state/credits/regions/sa/maryland-local.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { complete as covered, inputFor } from "../p6a-sa/helpers.ts";
import { child, household, year } from "../p414-south-central/production.ts";
import golden from "./review.json" with { type: "json" };

export const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-MD") };
export const options = { federalData: year.federal };
const credits = createStateCreditCalculator(options);

export function owner(wages: number[]) {
  const joint = wages.length === 2;
  const s = household("US-MD", {
    wages,
    tenure: "owner",
    status: joint ? "married-filing-jointly" : "single",
    dependents: joint ? [child(5)] : [],
    overrides: { annualPropertyBill: 0, marylandLocality: joint ? "montgomery" : "allegany" },
  });
  s.filingUnit.adults[0].age = 70;
  return s;
}

export function filed(s: UsScenario, preliminary: boolean, agi: number, additionalLines: Record<string, number> = {}) {
  const input = inputFor({
    jurisdiction: "US-MD",
    preliminary,
    wages: s.filingUnit.adults.map(a => a.grossAnnualWages),
  });
  input.data = data.jurisdictions[0];
  input.filingUnit = s.filingUnit;
  input.jurisdictionInputs.marylandLocality = s.homeOverrides?.marylandLocality;
  const federal = federalLines(input);
  Object.assign(federal, { adjustedGrossIncome: agi, earnedIncomeCredit: 0, netIncomeTax: 0, additionalLines });
  return input;
}

// These filed returns have no property, spending, fuel or state payroll charges.
export function settle(input: ReturnType<typeof filed>, base = covered(calculateStateBase(input, options))[0]) {
  const schedule = covered(calculateStateSchedule({ ...input, base }));
  const stage = { ...input, base, schedule };
  const state = marylandLocalTaxes(stage, year.federal, covered(credits(stage)));
  const local = state.returnLines.countyIncomeTax + state.returnLines.cityIncomeTax;
  const payroll = calculateFederalPayroll({ ...input, data: year.federal }).reduce((sum, line) => {
    assert.ok(line.amount !== undefined);
    return sum + line.amount;
  }, 0);
  const net =
    payroll + federalLines(input).netIncomeTax + state.netIncomeTax + local - (state.localSupplement?.amount ?? 0);
  return { base, state, local, annual: (Math.sign(net) * Math.round(Math.abs(net) * 100)) / 100 };
}

export function careOwner(ira = 0) {
  const row = golden.joint;
  const s = owner([row.wages[0] + ira, row.wages[1]]);
  s.filingUnit.adults[0].socialSecurityBenefits = row.benefits;
  s.filingUnit.dependentCare = {
    persons: [{ personId: "child-5", ageAtCare: 5, netExpenses: row.expenses }],
  };
  return s;
}

export function filedCare(preliminary: boolean, ira = 0) {
  const row = golden.joint;
  const input = filed(careOwner(ira), preliminary, row.agi, {
    careExpenseBasis: row.expenses,
    dependentCareCredit: row.federalCare,
  });
  const federal = federalLines(input);
  federal.earnedIncomeCredit = row.federalEic;
  federal.netIncomeTax = row.federalNet;
  federal.taxBeforeCredits = row.federalCare;
  return input;
}

// Supply each hand-computed Worksheet 13D endpoint directly to the schedule,
// credits and county stages. The base input has no field for payer shares.
export function careEndpoint(input: ReturnType<typeof filed>, below: boolean, line14: number) {
  const care = federalLines(input).additionalLines.careExpenseBasis;
  const benefits = input.filingUnit.adults[0].socialSecurityBenefits?.taxable ?? 0;
  const subtractions = Math.round(benefits) + care + line14;
  const base = makeBase(
    input,
    {
      adjustedGrossIncome: Math.round(federalLines(input).adjustedGrossIncome) - subtractions,
      additions: 0,
      subtractions,
      deduction: 6850,
      exemptions: 10600,
    },
    {
      belowFilingThreshold: Number(below),
      filingThreshold: 33850,
      dependentCareSubtraction: care,
      twoIncomeSubtraction: line14,
    },
  );
  return settle(input, base);
}
