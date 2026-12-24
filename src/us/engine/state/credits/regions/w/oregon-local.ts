import materiality from "../../../../../../../data/us/materiality.json" with { type: "json" };
import { decimalProduct, decimalSum } from "../../../../wage-arithmetic.ts";
import { CoverageError, claimedDependents, group, number } from "../../shared.ts";
import type { CreditInput } from "../../types.ts";
import { defaultLocal, pensionLocalLines } from "../local.ts";

export const oregonLocalGap = {
  path: "orPension",
  reason:
    "Oregon’s total is unavailable because Oregon PERS benefits are exempt from the Metro and Multnomah County income taxes and other ordinary pensions are not (#696).",
};

export const oregonLocalAssumption =
  "Adds Metro, Multnomah County and Portland tax on taxable pensions, weighted by residents, to the wage estimate. Assumes no Oregon PERS benefits, which these taxes exempt.";

/** Metro, Multnomah County and Portland tax a resident's Oregon taxable income above their thresholds. Add the
 * part due to pensions, weighted by residents, to the wage estimate. See docs/verification/2026/us/p1157.md. */
export function oregonLocal(input: CreditInput): Record<string, number> {
  const { base, data, filingUnit, jurisdictionInputs: facts } = input;
  if (!defaultLocal(facts.countyEffectivePercentOfGross) && !defaultLocal(facts.cityEffectivePercentOfGross)) return {};
  const set = data.incomeTax.base;
  const rule = set.status === "available" ? set.programs.find(p => p.program === "or-resident-base-v2") : undefined;
  const population = data.localIncome.status === "available" ? data.localIncome.population : undefined;
  if (!rule?.params["or-resident-local-v1"] || population?.stateTotal.status !== "available") return {};
  // Oregon's own subtractions have already removed railroad and pre-1991 federal service.
  const taxed = filingUnit.adults.map((_, i) =>
    i ? (base.returnLines.spouseTaxablePension ?? 0) : (base.returnLines.primaryTaxablePension ?? 0),
  );
  const pension = taxed.reduce((sum, v) => sum + v, 0);
  // MET-40 and MC-40 line 2 and the arts tax exempt federal and Oregon PERS benefits.
  const federal = taxed.reduce((sum, v, i) => sum + (filingUnit.adults[i].orPension === "federal" ? v : 0), 0);
  if (pension === federal || facts.orLocalPension === "exempt") return {};
  const p = group(rule.params["or-resident-local-v1"], "or-resident-local-v1");
  const { filingStatus } = base;
  const single = filingStatus === "single" || filingStatus === "married-filing-separately";
  const status = single ? "single" : "joint";
  const limit = (key: string) => number(group(p[key], key), status, "USD/year");
  const levy = (income: number, threshold: string, rate: string) =>
    decimalProduct(Math.max(0, income - limit(threshold)), number(p, rate, "percent"), 0.01);
  const residents = (id: string) => {
    let count = 0;
    for (const area of population.areas) {
      if (!area.levies.some(l => l.id === id)) continue;
      if (area.residents.status !== "available") throw new CoverageError(id, "Missing resident weight");
      count += area.residents.value;
    }
    if (!count) throw new CoverageError(id, "Missing resident levy");
    return count;
  };
  const weights = {
    metro: number(p, "metro-residents", "count"),
    preschool: residents("multnomah-pfa"),
    arts: residents("portland-arts"),
  };
  const dependents = claimedDependents(input).length * limit("arts-dependent");
  const bills = (income: number) => ({
    county:
      Math.round(levy(income, "metro-threshold", "metro-rate")) * weights.metro +
      Math.round(
        decimalSum(
          levy(income, "preschool-threshold", "preschool-rate"),
          levy(income, "preschool-second-threshold", "preschool-second-rate"),
        ),
      ) *
        weights.preschool,
    city:
      income - dependents > limit("arts-threshold")
        ? number(p, filingStatus === "married-filing-jointly" ? "arts-joint-tax" : "arts-tax", "USD/year") *
          weights.arts
        : 0,
  });
  const full = bills(Math.max(0, base.taxableIncome - federal));
  const lower = bills(Math.max(0, base.taxableIncome - pension));
  const total = population.stateTotal.value;
  const lines = pensionLocalLines(facts, input.workers, {
    county: (full.county - lower.county) / total,
    city: (full.city - lower.city) / total,
  });
  // Household pricing compares both kinds of pension across complete returns. A standalone filed return can't.
  if (facts.orLocalPension === undefined && lines.localPensionTax > materiality.annualTaxUsd)
    throw new CoverageError(oregonLocalGap.path, oregonLocalGap.reason);
  return lines;
}
