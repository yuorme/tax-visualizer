import { attainedAge } from "../../../../../contracts/household.ts";
import type { StateBaseInput } from "../../../../../contracts/stages.ts";
import { type Fields, number, rows } from "../../../../federal/parameters.ts";
import { taxableBenefitTotal } from "../../../../federal/seniors.ts";
import { decimalSum } from "../../../../wage-arithmetic.ts";
import { roundProduct, roundShare } from "../../../federal-deduction/rounding.ts";
import { CoverageError, federalLines } from "../../shared.ts";
import { classification, netBenefits } from "./retirement.ts";

function ctBenefits(input: StateBaseInput, p: Fields, agi: number) {
  const taxable = Math.round(taxableBenefitTotal(input.filingUnit));
  if (!taxable || agi < number(p, "social-threshold", "USD/year")) return taxable;
  const facts = input.jurisdictionInputs;
  const bounds = netBenefits(input);
  // CT-1040 page 24, A–F. Supported filing units use federal worksheet line 9.
  function retainedAt(amount: number) {
    const net = Math.round(amount);
    const excess =
      agi - taxable + roundProduct(net, number(p, "social-weight", "fraction")) - number(p, "social-base", "USD/year");
    return Math.min(
      taxable,
      roundShare(Math.max(0, Math.min(net, excess)), number(p, "social-retained", "percent"), 100),
    );
  }
  const low = retainedAt(bounds.minimum);
  const high = retainedAt(bounds.maximum);
  const retained = facts.northeastBenefitBound === "low" ? low : high;
  const railroad = Math.round(
    decimalSum(...input.filingUnit.adults.map(a => a.railroadEquivalentBenefits?.taxable ?? 0)),
  );
  if (!railroad) return taxable - retained;
  if (railroad === taxable) return taxable;
  // A supplied line 43 fixes the railroad portion retained after line 41.
  // The remaining portion must fit within taxable SSA at both feasible ends.
  const entered = input.filingUnit.ctRailroadRemainder;
  if (entered !== undefined) {
    const remainder = Math.round(entered);
    const minimum = Math.max(low, remainder);
    const maximum = Math.min(high, remainder + taxable - railroad);
    if (remainder > railroad || minimum > maximum)
      throw new CoverageError(
        "ctRailroadRemainder",
        "Check CT line 43 against railroad benefits remaining after line 41",
      );
    return taxable - (facts.northeastBenefitBound === "low" ? minimum : maximum) + remainder;
  }
  const least = Math.max(0, railroad - (taxable - retained));
  const most = Math.min(railroad, retained);
  return taxable - retained + (facts.northeastClaimBound === "maximum" ? most : least);
}

export function connecticutSubtraction(input: StateBaseInput, p: Fields) {
  const agi = Math.round(federalLines(input).adjustedGrossIncome);
  const row = rows(p["pension-bands"], "pension-bands").findLast(
    r => Math.max(0, agi) >= number(r, "from", "USD/year"),
  );
  if (!row) throw new CoverageError("pension-bands", "Missing Connecticut pension phaseout band");
  const rate = number(row, "fraction", "fraction");
  let exempt = 0,
    ordinary = 0,
    teacher = 0;
  for (const a of input.filingUnit.adults) {
    const value = a.annualQualifyingPension;
    if (!value) continue;
    switch (classification(input.jurisdictionInputs, a.ctPension)) {
      case "teacher":
        teacher += value;
        break;
      case "ordinary":
      case "ira":
        ordinary += value;
        break;
      case "taxable":
        break;
      default:
        exempt += value;
    }
  }
  // Choose line 45 or include TRB pay on line 48b, never both.
  return (
    ctBenefits(input, p, agi) +
    Math.round(exempt) +
    Math.max(
      roundProduct(Math.round(ordinary + teacher), rate),
      roundProduct(Math.round(ordinary), rate) +
        roundShare(Math.round(teacher), number(p, "teacher-share", "percent"), 100),
    )
  );
}

export function rhodeIslandSubtraction(input: StateBaseInput, p: Fields) {
  const unit = input.filingUnit;
  const agi = Math.round(federalLines(input).adjustedGrossIncome);
  const limit = number(
    p,
    unit.filingStatus === "married-filing-jointly" ? "retirement-joint" : "retirement-other",
    "USD/year",
  );
  const eligible = unit.adults.map(a => attainedAge(a) >= number(p, "retirement-age", "years"));
  const ss = unit.adults.map(a => a.socialSecurityBenefits);
  let deduction = decimalSum(...input.filingUnit.adults.map(a => a.railroadEquivalentBenefits?.taxable ?? 0));
  for (const [i, a] of unit.adults.entries()) {
    const pension = a.annualQualifyingPension;
    if (!pension) continue;
    switch (classification(input.jurisdictionInputs, a.riPension)) {
      case "ordinary":
        if (eligible[i] && agi <= limit) deduction += Math.min(pension, number(p, "pension-limit", "USD/year"));
        break;
      case "ira":
      case "taxable":
        break;
      default:
        deduction += pension;
    }
  }
  // Schedule M line 1q is strict. Line 1r above includes equality.
  const taxable = Math.round(decimalSum(...ss.map(b => b?.taxable ?? 0)));
  if (!taxable || agi >= limit || !eligible.some(Boolean)) return Math.round(deduction);
  if (eligible.every(Boolean)) return Math.round(deduction) + taxable;
  // Maximize the eligible share by putting uncertain repayments on the younger
  // recipient. The opposite allocation minimizes it. Railroad never enters this ratio.
  const bound = input.jurisdictionInputs.northeastBenefitBound;
  const budget = netBenefits(input).repayment / 100;
  const net = ss.map((b, i) => {
    if (!b) return 0;
    if (b.nontaxable !== undefined) return Math.max(0, decimalSum(b.taxable, b.nontaxable));
    return bound && eligible[i] === (bound === "low") ? Math.max(b.taxable, decimalSum(b.gross, -budget)) : b.gross;
  });
  const total = Math.round(decimalSum(...net));
  if (!total) return Math.round(deduction);
  const scale = 10 ** number(p, "social-decimals", "count");
  const share = roundShare(scale, Math.round(net[eligible.indexOf(true)]), total);
  return Math.round(deduction) + roundShare(taxable, share, scale);
}
