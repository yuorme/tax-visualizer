import type { FederalReturnLines, FederalSubtractionInput, StateContext } from "../../../contracts/stages.ts";
import type { Covered } from "../../../contracts/values.ts";
import type { Parameter } from "../../../data/schema.ts";
import {
  amount,
  CoverageError,
  covered,
  type Fields,
  number,
  rows,
  validateWorkerIds,
} from "../../federal/parameters.ts";
import { moClassifiedRetirement } from "../mo/retirement.ts";
import { roundPercent, roundProduct, roundShare } from "./rounding.ts";

/** P8b must surface these limits alongside the carried-forward state data evidence. */
export const federalSubtractionCoverage = {
  scope: "Ordinary full-year resident wage households; one subtraction for the entire federal filing unit.",
  assumptions: [
    "No net investment income tax, foreign tax, premium tax credit, adoption credits, prior-year adjustments or federal income-tax recaptures. Missouri accepts a separately identified refundable American Opportunity Credit.",
    "Missouri AGI subtracts qualified Form 5695 premiums and applicable MO-A military and railroad retirement modifications. P6a allocates the combined deduction between spouses.",
    "Alabama joint federal filers use a joint state return; separate-state allocation is outside this scalar interface.",
  ],
  provisional:
    "Use the collectors' 2026 parameters and carried annual-form procedures pending final 2026 resident forms.",
} as const;

function amounts(value: Parameter | undefined, path: string): number[] {
  if (!Array.isArray(value) || !value.length) throw new CoverageError(path, "Expected nonempty datum array");
  return value.map(datum => number({ datum }, "datum", "USD/year"));
}

function afterNonrefundableCredits(federal: FederalReturnLines): number {
  // Form 1040 line 22 already reflects AMT and nonrefundable credits.
  return Math.max(0, federal.taxBeforeCredits - federal.nonrefundableCredits);
}

/** Existing Form 5695 line 17 adjustments, in input.workers order, shared with the state base. */
export function missouriPremiumAdjustments(input: StateContext & { federal: FederalReturnLines }): readonly number[] {
  validateWorkerIds(input.filingUnit, input.workers);
  // Form 5695: no Social Security income; only accepted, qualified after-tax workplace premiums.
  const afterTaxPremiums = input.workers.map(worker =>
    worker.healthPremiumTreatment === "after-tax"
      ? amount(worker.healthPremium, `${worker.workerId}.healthPremium`)
      : 0,
  );
  // Lines 6Y/6S and 7Y/7S are separately rounded dollar entries, summed on line 8.
  const premiumEntries = afterTaxPremiums.map(premium => Math.round(premium));
  const premiums = premiumEntries.reduce((sum, premium) => sum + premium, 0);
  if (premiums === 0) return premiumEntries;

  let eligible = premiums;
  if (input.elections.federal !== "standard") {
    // Lines 10–14 remove the premium share already deducted on federal Schedule A, not all medical costs.
    const medicalExpenses = Math.round(
      amount(input.quantities.annualUnreimbursedMedical, "annualUnreimbursedMedical") +
        afterTaxPremiums.reduce((sum, premium) => sum + premium, 0),
    );
    const medicalDeduction = input.federal.additionalLines.medicalDeduction;
    if (!Number.isFinite(medicalDeduction) || medicalDeduction < 0) {
      throw new CoverageError("federal.additionalLines.medicalDeduction", "Federal Schedule A line 4 is unavailable");
    }
    const deductedPercent = roundPercent(Math.round(medicalDeduction), medicalExpenses);
    if (deductedPercent > 100) {
      throw new CoverageError("federal.additionalLines.medicalDeduction", "Medical deduction exceeds medical expenses");
    }
    eligible -= roundProduct(premiums, deductedPercent / 100);
  }
  const allowed = Math.min(eligible, Math.round(input.federal.taxableIncome)); // Line 16.
  // Line 9 shares are exact ratios; round each line 17Y/17S entry independently before summing MO-A line 13.
  return premiumEntries.map(premium => roundShare(allowed, premium, premiums));
}

function missouri(
  input: StateContext & { federal: FederalReturnLines },
  params: Fields,
  line29: number,
  retirementModification: number,
): number {
  const bands = rows(params["agi-bands"], "agi-bands");
  let previous = -Infinity;
  const parsed = bands.map(band => {
    const through = number(band, "through", "USD/year");
    if (through <= previous) throw new CoverageError("agi-bands", "AGI bands must increase");
    previous = through;
    return { through, rate: number(band, "rate", "fraction") };
  });
  // MO-1040 line 12 uses combined line 6 AGI, before Part 3 pension and Social Security exemptions.
  const premiums = missouriPremiumAdjustments(input).reduce((sum, premium) => sum + premium, 0);
  const agi = Math.round(input.federal.adjustedGrossIncome - premiums - retirementModification);
  const rate = parsed.find(band => agi <= band.through)?.rate ?? number(params, "rate-above-bands", "fraction");
  const maximum = number(
    params,
    input.filingUnit.filingStatus === "married-filing-jointly" ? "joint-maximum" : "maximum",
    "USD/year",
  );
  // MO-1040 line 9 subtracts federal lines 27a and 29. Line 28 (ACTC) is excluded.
  // Schedule 2 Part I is removed on line 9 and restored on line 10, including AMT once.
  const eligible = Math.round(
    Math.max(0, afterNonrefundableCredits(input.federal) - input.federal.earnedIncomeCredit - line29),
  );
  return Math.min(maximum, roundProduct(eligible, rate));
}

function oregon(input: StateContext & { federal: FederalReturnLines }, params: Fields): number {
  const path = input.filingUnit.filingStatus === "single" ? "single-band-from" : "joint-hoh-band-from";
  const starts = amounts(params[path], path);
  const maxima = amounts(params["band-maximum"], "band-maximum");
  if (starts.length !== maxima.length || starts[0] !== 0) {
    throw new CoverageError("band-maximum", "Every AGI band must have a cap, starting at zero AGI");
  }
  // OR-40 Table 4 explicitly uses federal AGI, not Oregon AGI or gross wages.
  const agi = Math.round(input.federal.adjustedGrossIncome);
  let cap = maxima[0];
  for (let index = 0; index < starts.length; index++) {
    if (index && (starts[index] <= starts[index - 1] || maxima[index] > maxima[index - 1])) {
      throw new CoverageError(path, "AGI bands must increase and caps must not increase");
    }
    if (agi >= starts[index]) cap = maxima[index];
  }
  // OR-40 worksheet does not subtract EITC. Its refundable-credit rows are AOTC, adoption and PTC.
  return Math.round(Math.min(afterNonrefundableCredits(input.federal), cap, number(params, "maximum", "USD/year")));
}

/** P6d: return only the subtraction; P8b owns both passes and P6a owns state filing-unit allocation. */
export function calculateFederalSubtraction(input: StateContext & { pass: "preliminary" }): Covered<0>;
export function calculateFederalSubtraction(
  input: StateContext & { pass: "final"; federal: FederalReturnLines },
): Covered<number>;
export function calculateFederalSubtraction(input: FederalSubtractionInput): Covered<number> {
  if (input.pass === "preliminary") return { status: "complete", value: 0 };
  return covered(() => {
    const set = input.data.incomeTax.federalSubtraction;
    if (set.status === "inapplicable") return 0;
    if (set.status === "missing") throw new CoverageError("incomeTax.federalSubtraction", set.reason);
    const programs = set.programs.filter(p => p.filingStatuses.includes(input.filingUnit.filingStatus));
    if (programs.length !== 1) {
      throw new CoverageError("incomeTax.federalSubtraction", "Expected exactly one applicable subtraction program");
    }
    const rule = programs[0];
    if (rule.effective.from !== `${input.data.year}-01-01` || rule.effective.through !== `${input.data.year}-12-31`) {
      throw new CoverageError(rule.id, "Partial-year subtraction programs are not implemented");
    }
    if (rule.program === "verified-zero") return 0;
    const line29 =
      rule.params["deduct-refundable-aotc"] === true
        ? (input.federal.additionalLines.refundableAmericanOpportunityCredit ?? 0)
        : 0;
    if (!Number.isFinite(line29) || line29 < 0 || input.federal.otherRefundableCredits !== line29) {
      throw new CoverageError(
        "federal.otherRefundableCredits",
        "State-specific refundable-credit detail is unavailable",
      );
    }
    switch (rule.program) {
      case "al-net-federal-liability-deduction":
        return Math.round(
          Math.max(
            0,
            afterNonrefundableCredits(input.federal) -
              input.federal.earnedIncomeCredit -
              input.federal.additionalChildTaxCredit,
          ),
        );
      case "mo-federal-income-tax-deduction":
        return missouri(input, rule.params, line29, 0);
      case "mo-federal-income-tax-deduction-v2":
        return missouri(
          input,
          rule.params,
          line29,
          input.filingUnit.adults.reduce(
            (sum, adult) => sum + moClassifiedRetirement(adult, input.jurisdictionInputs.moPensions).modification,
            0,
          ),
        );
      case "or-federal-income-tax-subtraction":
        return oregon(input, rule.params);
      default:
        throw new CoverageError(rule.id, `Unsupported federal subtraction program: ${rule.program}`);
    }
  });
}
