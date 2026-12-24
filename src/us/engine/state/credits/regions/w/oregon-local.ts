import type { Evidence } from "../../../../../contracts/values.ts";
import { decimalProduct, decimalSum } from "../../../../wage-arithmetic.ts";
import { calculateFederalSubtraction } from "../../../federal-deduction/index.ts";
import { roundShare } from "../../../federal-deduction/rounding.ts";
import { amount, CoverageError, group, number } from "../../shared.ts";
import type { CreditInput } from "../../types.ts";

export interface OregonLocalResult {
  lines: Record<string, number>;
  assumption: string;
  evidence: readonly Evidence[];
}

/** Metro SHS and Multnomah County Preschool for All tax a full-year resident's Oregon taxable income
 * above their filing-status thresholds (Forms MET-40 and MC-40). Extend Oregon's resident-weighted
 * wage estimate with both taxes on wage-attributable taxable income. See docs/verification/2026/us/p1172-or.md. */
export function oregonLocal(input: CreditInput): OregonLocalResult | undefined {
  const { base, data, filingUnit, jurisdictionInputs: facts } = input;
  const countyInput = facts.countyEffectivePercentOfGross;
  if (countyInput.status !== "available" || countyInput.origin !== "Default") return;
  const grossWages = decimalSum(...input.workers.map(w => w.grossAnnualWages));
  if (grossWages <= 0) return;
  const set = data.incomeTax.base;
  const rule = set.status === "available" ? set.programs.find(p => p.program === "or-resident-base-v2") : undefined;
  const population = data.localIncome.status === "available" ? data.localIncome.population : undefined;
  if (!rule?.params["or-resident-local-v1"] || population?.stateTotal.status !== "available") return;
  // On the preliminary pass, base.taxableIncome precedes Oregon's federal tax subtraction.
  // Subtract the provisional federal tax subtraction so households under both thresholds do
  // not remit preliminary Metro/Multnomah tax into Schedule A or OR-A line 5.
  let preliminaryFedSub = 0;
  if (input.federal.pass === "preliminary") {
    const sub = calculateFederalSubtraction({
      ...input,
      pass: "final",
      federal: input.federal.linesBeforeIncomeTaxSalt,
    });
    if (sub.status === "complete") preliminaryFedSub = sub.value;
  }
  // Exclude Oregon-taxable pensions so retirement income stays identical to main (#1176).
  const pension = filingUnit.adults.reduce(
    (sum, _, i) =>
      sum + (i ? (base.returnLines.spouseTaxablePension ?? 0) : (base.returnLines.primaryTaxablePension ?? 0)),
    0,
  );
  const wageTaxable = Math.max(0, base.taxableIncome - preliminaryFedSub - pension);
  if (wageTaxable <= 0) return;
  const p = group(rule.params["or-resident-local-v1"], "or-resident-local-v1");
  const single = base.filingStatus === "single" || base.filingStatus === "married-filing-separately";
  const status = single ? "single" : "joint";
  const limit = (key: string) => number(group(p[key], key), status, "USD/year");
  const tax = (threshold: string, rate: string) =>
    roundShare(Math.max(0, wageTaxable - limit(threshold)), number(p, rate, "percent"), 100);
  const metroBill = tax("metro-threshold", "metro-rate");
  // MC-40 Part II rounds Tier 1 (line 6) and Tier 2 (line 7) separately to whole dollars before adding on line 8.
  const preschoolBill =
    tax("preschool-threshold", "preschool-rate") + tax("preschool-second-threshold", "preschool-second-rate");
  if (!metroBill && !preschoolBill) return;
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
  const total = population.stateTotal.value;
  if (total <= 0) throw new CoverageError("localIncome.population", "Missing state population");
  const metroShare = (residents("metro-shs") * number(p, "metro-district-share", "fraction")) / total;
  const preschoolShare = residents("multnomah-pfa") / total;
  const countyIncrease = metroBill * metroShare + preschoolBill * preschoolShare;
  const wageTax = (key: "countyEffectivePercentOfGross" | "cityEffectivePercentOfGross") =>
    decimalProduct(grossWages, amount(facts[key], key), 0.01);
  const countyIncomeTax = decimalSum(wageTax("countyEffectivePercentOfGross"), countyIncrease);
  const cityIncomeTax = wageTax("cityEffectivePercentOfGross");
  const evidence: Evidence[] = [population.stateTotal.evidence];
  for (const key of ["metro-district-share", "metro-rate", "preschool-rate"] as const) {
    const entry = p[key];
    if (entry && typeof entry === "object" && "evidence" in entry && entry.evidence) evidence.push(entry.evidence);
  }
  const percent = (share: number) => `${(share * 100).toFixed(2)}%`;
  return {
    lines: { countyIncomeTax, cityIncomeTax },
    assumption: `We assume you live and work in the same place. Above the income thresholds, Metro SHS applies in the Metro district (${percent(metroShare)} of Oregon residents). Preschool for All applies only in Multnomah County (${percent(preschoolShare)}). Most Oregonians pay neither. We weight each tax by its share of residents.`,
    evidence,
  };
}
