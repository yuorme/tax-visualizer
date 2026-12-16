import assert from "node:assert/strict";
import test from "node:test";
import type { StateIncomeTax, StateTaxBase } from "../../../src/us/contracts/stages.ts";
import { createHouseholdDefaultsResolver, resolveJurisdictionInputs } from "../../../src/us/engine/defaults/resolve.ts";
import { calculateFederal, calculateWageBases } from "../../../src/us/engine/federal/index.ts";
import { CoverageError } from "../../../src/us/engine/federal/parameters.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { type CreditInput, createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { marylandLocalTaxes } from "../../../src/us/engine/state/credits/regions/sa/maryland-local.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { candidate } from "../p5/helpers.ts";
import { child, household, year } from "../p414-south-central/production.ts";
import golden from "./golden.json" with { type: "json" };

const foundMd = year.jurisdictions.find(j => j.jurisdiction === "US-MD");
if (!foundMd) throw new Error("Missing US-MD data");
const mdData = foundMd;
const mdYear = { ...year, jurisdictions: [mdData] };
const calculateCredits = createStateCreditCalculator({ federalData: year.federal });

function complete<T>(result: { status: "complete"; value: T } | { status: "incomplete"; gaps: unknown }): T {
  assert.equal(result.status, "complete", JSON.stringify(result));
  if (result.status !== "complete") throw new Error("Expected complete result");
  return result.value;
}

function alleganyFamilyContext(wages: number, pension: number, dependents = [child(20), child(21)]) {
  const scenario = household("US-MD", {
    wages: [wages],
    status: "head-of-household",
    dependents,
    overrides: { marylandLocality: "allegany" },
  });
  if (pension > 0) scenario.filingUnit.adults[0].annualQualifyingPension = pension;
  const workers = complete(calculateWageBases(scenario, year.federal));
  const quantities = createHouseholdDefaultsResolver(calculateWageBases)(scenario, mdYear);
  const jurisdictionInputs = resolveJurisdictionInputs({ scenario, quantities, data: mdData });
  const elections = { federal: "standard", state: "standard" } as const;
  const federalLines = complete(
    calculateFederal({
      filingUnit: scenario.filingUnit,
      workers,
      data: year.federal,
      scenario,
      candidate: candidate("standard"),
    }),
  );
  const deduction = 6850;
  const exemptions = 3 * 3200;
  const taxableIncome = Math.max(0, Math.round(federalLines.adjustedGrossIncome) - deduction - exemptions);
  const base: StateTaxBase = {
    unitId: "state-unit",
    adultIds: scenario.filingUnit.adults.map(a => a.id),
    filingStatus: "head-of-household",
    adjustedGrossIncome: Math.round(federalLines.adjustedGrossIncome),
    additions: 0,
    subtractions: 0,
    federalTaxSubtraction: 0,
    deduction,
    exemptions,
    taxableIncome,
    election: "standard",
    returnLines: { belowFilingThreshold: 0 },
  };
  return {
    scenario,
    federalLines,
    base,
    context: {
      filingUnit: scenario.filingUnit,
      workers,
      quantities,
      jurisdictionInputs,
      data: mdData,
      elections,
    },
  };
}

for (const row of golden.agiAboveEarnedBoundary) {
  test(`Maryland poverty credit separates AGI from earned income at the threshold: ${row.id}`, () => {
    const { scenario, federalLines, base, context } = alleganyFamilyContext(row.wages, row.pension);
    // At the capped boundary, poverty relief clears both taxes even with a fully taxable
    // pension. All three other rows still need the classification (#696). See p856.md.
    const unclassified = calculateHousehold(scenario, mdYear).results[0];
    if (row.id === "pension-at-threshold-capped") {
      assert.equal(complete(unclassified.incomeTax).stateTaxes[0].netIncomeTax, row.stateTax);
      assert.equal(unclassified.tax.netYearlyTax, 1530);
    } else {
      assert.equal(unclassified.incomeTax.status, "incomplete");
      assert.equal(unclassified.incomeTax.gaps[0].path, "annualQualifyingPension");
    }
    const classified = structuredClone(scenario);
    classified.filingUnit.adults[0].mdPension = "ineligible";
    const filed = complete(calculateHousehold(classified, mdYear).results[0].incomeTax);
    assert.equal(filed.stateReturn.bases[0].taxableIncome, row.taxable);
    assert.equal(filed.stateTaxes[0].netIncomeTax, row.stateTax);
    assert.equal(filed.stateTaxes[0].returnLines.countyIncomeTax, row.county);

    assert.equal(federalLines.adjustedGrossIncome, row.agi);
    assert.equal(federalLines.earnedIncomeCredit, 0);
    assert.equal(base.taxableIncome, row.taxable);

    const schedule = complete(calculateStateSchedule({ ...context, base }));
    assert.equal(schedule.taxBeforeCredits, row.stateSchedule);

    const creditInput: CreditInput = {
      ...context,
      base,
      schedule,
      federal: { pass: "final", lines: federalLines },
    };
    const state = complete(calculateCredits(creditInput));
    const poverty = state.nonrefundableCredits.find(c => c.programId === "md-poverty-credit");
    assert.ok(poverty);
    assert.equal(poverty.amount, row.povertyCredit);
    assert.equal(state.netIncomeTax, row.stateTax);

    const withLocal = marylandLocalTaxes(creditInput, year.federal, state);
    assert.equal(withLocal.returnLines.countyIncomeTax, row.county);
    assert.equal(withLocal.returnLines.cityIncomeTax, 0);
  });
}

for (const row of golden.earnedBoundaryWithLowerAgi) {
  test(`Maryland poverty credit enforces earned <= threshold independently of AGI: ${row.id}`, () => {
    const scenario = household("US-MD", { wages: [row.earned], status: "single" });
    const workers = complete(calculateWageBases(scenario, year.federal));
    const quantities = createHouseholdDefaultsResolver(calculateWageBases)(scenario, mdYear);
    const jurisdictionInputs = resolveJurisdictionInputs({ scenario, quantities, data: mdData });
    const base: StateTaxBase = {
      unitId: "state-unit",
      adultIds: scenario.filingUnit.adults.map(a => a.id),
      filingStatus: "single",
      adjustedGrossIncome: row.agi,
      additions: 0,
      subtractions: 0,
      federalTaxSubtraction: 0,
      deduction: 0,
      exemptions: 0,
      taxableIncome: row.agi,
      election: "standard",
      returnLines: { belowFilingThreshold: 0 },
    };
    const federalLines = complete(
      calculateFederal({
        filingUnit: scenario.filingUnit,
        workers,
        data: year.federal,
        scenario,
        candidate: candidate("standard"),
      }),
    );
    const state = complete(
      calculateCredits({
        filingUnit: scenario.filingUnit,
        workers,
        quantities,
        jurisdictionInputs,
        data: mdData,
        elections: { federal: "standard", state: "standard" },
        base,
        schedule: {
          unitId: "state-unit",
          scheduleTax: row.tax,
          recapture: 0,
          surcharges: 0,
          taxBeforeCredits: row.tax,
          returnLines: {},
        },
        federal: {
          pass: "final",
          lines: { ...federalLines, adjustedGrossIncome: row.agi, earnedIncomeCredit: 0 },
        },
      }),
    );
    const poverty = state.nonrefundableCredits.find(c => c.programId === "md-poverty-credit");
    assert.ok(poverty);
    assert.equal(poverty.amount, row.povertyCredit);
    assert.equal(state.netIncomeTax, row.stateTax);
  });
}

for (const row of golden.countyEligibilityDirect) {
  test(`Maryland county poverty credit gates solely on positive state poverty credit: ${row.id}`, () => {
    const { federalLines, base, context } = alleganyFamilyContext(row.wages, row.pension);
    assert.equal(base.taxableIncome, row.taxable);
    const schedule = complete(calculateStateSchedule({ ...context, base }));
    const creditInput: CreditInput = {
      ...context,
      base,
      schedule,
      federal: { pass: "final", lines: { ...federalLines, earnedIncomeCredit: 0 } },
    };
    const state: StateIncomeTax = {
      unitId: "state-unit",
      taxBeforeCredits: schedule.taxBeforeCredits,
      nonrefundableCredits: [
        {
          programId: "md-poverty-credit",
          refundable: false,
          amount: row.statePovertyAmount,
          evidence: { sources: ["p612-md-poverty-credit"], vintage: "2026", basis: "published", estimated: false },
        },
      ],
      refundableCredits: [],
      netIncomeTax: Math.max(0, schedule.taxBeforeCredits - row.statePovertyAmount),
      returnLines: {},
    };
    const withLocal = marylandLocalTaxes(creditInput, year.federal, state);
    assert.equal(withLocal.returnLines.countyIncomeTax, row.county);
    assert.equal(withLocal.returnLines.cityIncomeTax, 0);
  });
}

test("Maryland county poverty credit throws CoverageError if state poverty credit is absent", () => {
  const { federalLines, base, context } = alleganyFamilyContext(27320, 0);
  const schedule = complete(calculateStateSchedule({ ...context, base }));
  const creditInput: CreditInput = {
    ...context,
    base,
    schedule,
    federal: { pass: "final", lines: federalLines },
  };
  const stateWithoutPoverty: StateIncomeTax = {
    unitId: "state-unit",
    taxBeforeCredits: schedule.taxBeforeCredits,
    nonrefundableCredits: [],
    refundableCredits: [],
    netIncomeTax: schedule.taxBeforeCredits,
    returnLines: {},
  };
  assert.throws(
    () => marylandLocalTaxes(creditInput, year.federal, stateWithoutPoverty),
    err => err instanceof CoverageError && err.path === "localIncome",
  );
});

for (const row of golden.countyEligibilityAfterStateEitc) {
  test(`Maryland county poverty credit flips at $1 vs $0 state credit after EITC: ${row.id}`, () => {
    const { federalLines, base, context } = alleganyFamilyContext(row.wages, row.pension, [child(5), child(20)]);
    assert.equal(base.taxableIncome, row.taxable);
    const creditInput: CreditInput = {
      ...context,
      base,
      schedule: {
        unitId: "state-unit",
        scheduleTax: row.stateSchedule,
        recapture: 0,
        surcharges: 0,
        taxBeforeCredits: row.stateSchedule,
        returnLines: {},
      },
      federal: { pass: "final", lines: { ...federalLines, earnedIncomeCredit: row.federalEitc } },
    };
    const state = complete(calculateCredits(creditInput));
    const poverty = state.nonrefundableCredits.find(c => c.programId === "md-poverty-credit");
    assert.ok(poverty);
    assert.equal(poverty.amount, row.statePoverty);
    const withLocal = marylandLocalTaxes(creditInput, year.federal, state);
    assert.equal(withLocal.returnLines.countyIncomeTax, row.county);
  });
}
