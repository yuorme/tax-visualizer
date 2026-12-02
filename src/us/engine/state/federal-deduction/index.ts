import type { FederalReturnLines, FederalSubtractionInput, StateContext } from "../../../contracts/stages.ts";
import type { Covered } from "../../../contracts/values.ts";
import type { Parameter } from "../../../data/schema.ts";
import { CoverageError, covered, type Fields, number, rows } from "../../federal/parameters.ts";

/** P8b must surface these limits alongside the carried-forward state data evidence. */
export const federalSubtractionCoverage = {
  scope: "Ordinary full-year resident wage households; one subtraction for the entire federal filing unit.",
  assumptions: [
    "No net investment income tax, foreign tax, premium tax credit, education/adoption credits, prior-year adjustments or federal income-tax recaptures.",
    "Missouri AGI equals federal AGI for the supported wages; P6a allocates the combined deduction between spouses.",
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
  // P5 already includes AMT and CTC/saver credits here. Net liability also subtracts EITC and ACTC.
  return Math.max(0, federal.taxBeforeCredits - federal.nonrefundableCredits);
}

function missouri(input: StateContext & { federal: FederalReturnLines }, params: Fields): number {
  const bands = rows(params["agi-bands"], "agi-bands");
  let previous = -Infinity;
  const parsed = bands.map(band => {
    const through = number(band, "through", "USD/year");
    if (through <= previous) throw new CoverageError("agi-bands", "AGI bands must increase");
    previous = through;
    return { through, rate: number(band, "rate", "fraction") };
  });
  // MO-1040 line 6 is combined Missouri AGI, before deductions, including on a two-earner return.
  const agi = Math.round(input.federal.adjustedGrossIncome);
  const rate = parsed.find(band => agi <= band.through)?.rate ?? number(params, "rate-above-bands", "fraction");
  const maximum = number(
    params,
    input.filingUnit.filingStatus === "married-filing-jointly" ? "joint-maximum" : "maximum",
    "USD/year",
  );
  // Schedule 2 Part I is removed on line 9 and restored on line 10: AMT is included exactly once.
  const eligible = Math.round(
    Math.max(
      0,
      afterNonrefundableCredits(input.federal) -
        input.federal.earnedIncomeCredit -
        input.federal.additionalChildTaxCredit,
    ),
  );
  return Math.min(maximum, Math.round(eligible * rate));
}

function oregon(input: StateContext & { federal: FederalReturnLines }, params: Fields): number {
  const path = input.filingUnit.filingStatus === "single" ? "single-band-from" : "joint-hoh-band-from";
  const starts = amounts(params[path], path);
  const maxima = amounts(params["band-maximum"], "band-maximum");
  if (starts.length !== maxima.length || starts[0] !== 0) {
    throw new CoverageError("band-maximum", "Every AGI band must have a cap, starting at zero AGI");
  }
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
    if (input.federal.otherRefundableCredits !== 0) {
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
        return missouri(input, rule.params);
      case "or-federal-income-tax-subtraction":
        return oregon(input, rule.params);
      default:
        throw new CoverageError(rule.id, `Unsupported federal subtraction program: ${rule.program}`);
    }
  });
}
