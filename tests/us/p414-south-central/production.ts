import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { deriveDriving } from "../../../scripts/us/derive/driving.ts";
import { deriveHousing } from "../../../scripts/us/derive/housing.ts";
import { deriveIrsSpending } from "../../../scripts/us/derive/irs-spending.ts";
import { deriveLocalIncome } from "../../../scripts/us/derive/local-income.ts";
import { readPinned } from "../../../scripts/us/derive/shared.ts";
import { changeHome, parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import households from "../p8b/households.json" with { type: "json" };

export const year = loadYear(2026);

interface ExpectedHousehold {
  elections: { federal: string; state: string };
  payment: number;
  federalTaxable: number;
  stateTaxable: number[];
  federalTaxSubtraction?: number[];
  score: number;
  netYearlyTax: number;
  lines: Record<string, number>;
}

export function moved(id: string, home: UsScenario["home"]) {
  const saved = households.find(household => household.id === id);
  assert.ok(saved, id);
  const s = changeHome(parseScenario(saved.scenario), home);
  if (home === "US-WV") s.filingUnit.wvHeptcOtherIncome = 0;
  for (const a of s.filingUnit.adults) {
    if (home === "US-VA") a.vaDisabilityIncome = 0;
    if (home === "US-WV") Object.assign(a, { wvDisabled: false, wvSurvivor: "none" });
  }
  return s;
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
    traditional401k?: number;
    roth401k?: number;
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
      ...(home === "US-WV" && { wvHeptcOtherIncome: 0 }),
      filingStatus: options.status ?? "single",
      eligibleForFilingStatus: true,
      adults: options.wages.map((wages, index) => ({
        // The regional wage and care worksheets have no disability, survivor or other income.
        ...(home === "US-VA" && { vaDisabilityIncome: 0 }),
        ...(home === "US-WV" && { wvDisabled: false, wvSurvivor: "none" }),
        ...(home === "US-OR" && { orSevereDisability: false }), // Care and support examples assume no certified disability.
        id: `adult-${index}`,
        age: 40,
        eligibleSsn: true,
        grossAnnualWages: wages,
        annualHealthPremium: 0,
        healthPremiumTreatment: "section125",
        traditional401kAnnual: index === 0 ? (options.traditional401k ?? 0) : 0,
        roth401kAnnual: index === 0 ? (options.roth401k ?? 0) : 0,
      })),
      dependents: options.dependents ?? [],
    },
    household: { annualTaxableSpending: 0, annualMiles: 0, ...options.entries },
    homeOverrides: { home, year: 2026, ...options.overrides },
  });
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

export function incomplete(scenario: UsScenario, data: typeof year) {
  const bar = calculateHousehold(scenario, data).results.find(result => result.jurisdiction === scenario.home);
  assert.ok(bar, scenario.home);
  assert.equal(bar.incomeTax.status, "incomplete");
  assert.equal(bar.tax.netYearlyTax, null);
  assert.equal(bar.tax.eligibleForRanking, false);
  return bar.incomeTax.status === "incomplete" ? bar.incomeTax.gaps : [];
}

export function registerHouseholdTests(
  home: UsScenario["home"],
  golden: Record<string, ExpectedHousehold>,
  label = "South Central batch 1",
) {
  const code = home.slice(3);
  for (const [id, expected] of Object.entries(golden)) {
    test(`${label} ${code} production household ${id}`, () => {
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
        expected.federalTaxSubtraction ?? income.stateReturn.bases.map(() => 0),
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

  test(`${label} ${code} publisher packets reproduce production defaults`, () => {
    const column = year.jurisdictions.find(j => j.jurisdiction === home);
    assert.ok(column, home);
    const packet = (kind: string) =>
      readPinned(fileURLToPath(new URL(`../p4-sc/packets/${code}-${kind}.json`, import.meta.url)));
    const { gasoline: _gasoline, ...driving } = column.driving;
    assert.deepEqual(deriveHousing(packet("housing")).housing, column.housing);
    assert.deepEqual(deriveDriving(packet("driving")).driving, driving);
    assert.deepEqual(deriveIrsSpending(packet("spending")).sales.spending, column.sales.spending);
    if (code === "KY" || code === "AL")
      assert.deepEqual(deriveLocalIncome(packet("local")).localIncome, column.localIncome);
  });
}
