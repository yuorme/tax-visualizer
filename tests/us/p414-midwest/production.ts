import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { deriveDriving } from "../../../scripts/us/derive/driving.ts";
import { deriveHousing } from "../../../scripts/us/derive/housing.ts";
import { deriveIrsSpending } from "../../../scripts/us/derive/irs-spending.ts";
import { readPinned } from "../../../scripts/us/derive/shared.ts";
import { freezeYear } from "../../../scripts/us/test-fixtures/freeze-year.ts";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { changeHome, parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import households from "../p8b/households.json" with { type: "json" };

export const year = freezeYear(productionYear(2026));

interface ExpectedHousehold {
  elections: { federal: string; state: string };
  payment: number;
  federalTaxable: number;
  stateTaxable: number[];
  score: number;
  netYearlyTax: number;
  lines: Record<string, number>;
}

export function moved(id: string, home: UsScenario["home"]) {
  const saved = households.find(household => household.id === id);
  assert.ok(saved, id);
  return changeHome(parseScenario(saved.scenario), home);
}

export function near(actual: number | null | undefined, expected: number, field: string) {
  assert.ok(typeof actual === "number" && Math.abs(actual - expected) < 1e-8, `${field}: ${actual} != ${expected}`);
}

export type Dependent = UsScenario["filingUnit"]["dependents"][number];

export function child(age: number, extra: Partial<Dependent> = {}): Dependent {
  return {
    id: `child-${age}`,
    age,
    eligibleSsn: true,
    monthsInHome: 12,
    relationship: "child",
    fullTimeStudent: false,
    permanentlyDisabled: false,
    eitcQualifyingChild: age < 19,
    childTaxCreditQualifyingChild: age < 17,
    otherDependentCreditEligible: age >= 17,
    ...extra,
  };
}

/** A whole-dollar household with zero premiums, local overrides unset, spending and miles unless given. */
export function household(
  home: UsScenario["home"],
  options: {
    status?: UsScenario["filingUnit"]["filingStatus"];
    wages: number[];
    dependents?: Dependent[];
    tenure?: UsScenario["tenure"];
    entries?: UsScenario["household"];
    overrides?: Omit<NonNullable<UsScenario["homeOverrides"]>, "home" | "year">;
    adultAge?: number;
  },
): UsScenario {
  return parseScenario({
    country: "US",
    year: 2026,
    home,
    // Existing Oregon worksheets assume full-year untracked weekly flat reporting.
    ...(home === "US-OR" && {
      orWbfHours: Object.fromEntries(options.wages.map((_, i) => [`adult-${i}`, "untracked-flat"])),
    }),
    employment: "ordinary-covered-private-sector",
    residenceAndWork: "full-year-same-jurisdiction",
    tenure: options.tenure ?? "renter",
    filingUnit: {
      filingStatus: options.status ?? "single",
      eligibleForFilingStatus: true,
      ...(home === "US-OH" && { ohPriorLumpSumRetirementCredit: false }),
      adults: options.wages.map((wages, index) => ({
        id: `adult-${index}`,
        age: options.adultAge ?? 40,
        eligibleSsn: true,
        grossAnnualWages: wages,
        annualHealthPremium: 0,
        healthPremiumTreatment: "section125",
      })),
      dependents: options.dependents ?? [],
    },
    household: { annualTaxableSpending: 0, annualMiles: 0, ...options.entries },
    homeOverrides: { home, year: 2026, ...options.overrides },
  });
}

// Earlier worksheets assume no Iowa reimbursement, Missouri non-age PTC claim or Nebraska college payment.
export function withoutHousingClaim(scenario: UsScenario): UsScenario {
  const { home, year } = scenario;
  if (home !== "US-IA" && home !== "US-MO" && !(home === "US-NE" && scenario.tenure === "owner")) return scenario;
  return {
    ...scenario,
    homeOverrides: {
      home,
      year,
      ...(home === "US-IA"
        ? { iaRentReceipts: [] }
        : home === "US-MO"
          ? { moPtcEligible: false }
          : { nePtcQualifiedPaid: 0 }),
      ...scenario.homeOverrides,
    },
  };
}

export function householdWithoutHousingClaim(...args: Parameters<typeof household>) {
  return withoutHousingClaim(household(...args));
}

export function complete(scenario: UsScenario, data = year) {
  const bar = calculateHousehold(scenario, data).results.find(result => result.jurisdiction === scenario.home);
  assert.ok(bar, scenario.home);
  if (bar.incomeTax.status === "incomplete") assert.fail(JSON.stringify(bar.incomeTax.gaps));
  assert.equal(bar.tax.status, "complete");
  assert.equal(bar.tax.eligibleForRanking, true);
  const income = bar.incomeTax.value;
  const lines = Object.assign({}, ...income.stateTaxes.map(tax => tax.returnLines)) as Record<string, number>;
  return {
    bar,
    income,
    line: (id: string) => lines[id],
    credit: (id: string) =>
      income.stateTaxes.reduce((sum, tax) => sum + (tax.returnLines[`credit:${id}:applied`] ?? 0), 0),
    tax: (id: string) => bar.tax.lines.find(line => line.id === id)?.amount,
  };
}

export function registerHouseholdTests(home: UsScenario["home"], golden: Record<string, ExpectedHousehold>) {
  const code = home.slice(3);
  for (const [id, expected] of Object.entries(golden)) {
    test(`Midwest batch 1 ${code} production household ${id}`, () => {
      const { bar, income } = complete(moved(id, home));
      assert.deepEqual(bar.selectedElections, { status: "complete", value: expected.elections });
      near(income.estimatedStateLocalIncomeTaxPaid.value, expected.payment, "preliminary payment");
      near(income.federal.taxableIncome, expected.federalTaxable, "federal taxable income");
      assert.deepEqual(
        income.stateReturn.bases.map(base => base.taxableIncome),
        expected.stateTaxable,
      );
      assert.deepEqual(
        income.stateReturn.bases.map(base => base.federalTaxSubtraction),
        [0],
      );
      near(income.score, expected.score, "combined income tax");

      const { lines } = expected;
      assert.deepEqual(bar.tax.lines.map(line => line.id).sort(), Object.keys(lines).sort());
      for (const line of bar.tax.lines) near(line.amount, lines[line.id], line.id);
      near(bar.tax.netYearlyTax, expected.netYearlyTax, "yearly tax");
      near(bar.tax.knownTaxSubtotal, expected.netYearlyTax, "known subtotal");
      assert.equal(bar.healthCost.status, "complete");
      assert.equal(bar.healthCost.value.annualEmployeePremium, households.find(h => h.id === id)?.annualHealthPremium);
    });
  }

  test(`Midwest batch 1 ${code} publisher packets reproduce production defaults`, () => {
    const column = year.jurisdictions.find(j => j.jurisdiction === home);
    assert.ok(column, home);
    const packet = (kind: string) =>
      readPinned(
        fileURLToPath(
          new URL(`../efff0289f6e0ef995427ae7349f2783f4ba0cbca/inputs/${code}-${kind}.json`, import.meta.url),
        ),
      );
    const { gasoline: _gasoline, ...driving } = column.driving;
    assert.deepEqual(deriveHousing(packet("housing")).housing, column.housing);
    assert.deepEqual(deriveDriving(packet("driving")).driving, driving);
    assert.deepEqual(deriveIrsSpending(packet("irs-spending")).sales.spending, column.sales.spending);
  });
}
