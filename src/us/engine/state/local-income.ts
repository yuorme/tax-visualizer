import type { FilingUnit, UsScenario } from "../../contracts/household.ts";
import type { JurisdictionInputs, StateContext } from "../../contracts/stages.ts";
import { decimalProduct, decimalSum } from "../wage-arithmetic.ts";
import { amount, CoverageError } from "./base/shared.ts";

export function paRetirementCompensation(a: FilingUnit["adults"][number], facts: JurisdictionInputs) {
  const kind = a.paPension;
  if (kind === "ordinary") return a.paTaxablePension ?? 0;
  const unknown = (!kind && !facts.ordinaryPrivatePension) || kind === "unclassified";
  return kind === "taxable" || (unknown && facts.northeastPensionBound === "taxable")
    ? (a.annualQualifyingPension ?? 0)
    : 0;
}

export function missingPaLocalPension(unit: FilingUnit, facts: JurisdictionInputs) {
  return unit.adults.some(a => a.paLocalTaxablePension === undefined && paRetirementCompensation(a, facts) > 0);
}

// Act 32 follows state compensation. Philadelphia §104 excludes qualifying periodic payments.
// A rate alone cannot distinguish the two. Price the missing portion separately from worker fees.
export function paRetirementEit(data: StateContext["data"], jurisdictionInputs: JurisdictionInputs, unit: FilingUnit) {
  if (data.jurisdiction !== "US-PA") return 0;
  const taxable = decimalSum(
    ...unit.adults.map(
      a =>
        a.paLocalTaxablePension ??
        (jurisdictionInputs.paExcludeLocalPension ? 0 : paRetirementCompensation(a, jurisdictionInputs)),
    ),
  );
  return taxable ? incomeComponent(data, jurisdictionInputs, "city", taxable) : 0;
}

function incomeComponent(
  data: StateContext["data"],
  jurisdictionInputs: JurisdictionInputs,
  component: "city" | "county",
  gross: number,
) {
  const local = data.localIncome;
  const areas = local.status === "available" ? (local.population?.areas ?? []) : [];
  const paCityIncomeTax = jurisdictionInputs.paCityIncomeTaxPercentOfGross;
  const rate = jurisdictionInputs[`${component}EffectivePercentOfGross`];
  if (rate.status === "inapplicable" || (rate.status === "available" && rate.value === 0)) return 0;
  // A PA city entry represents the filed income tax unless the household supplies the split.
  if (
    component === "city" &&
    data.jurisdiction === "US-PA" &&
    rate.status === "available" &&
    rate.origin === "User-entered"
  ) {
    return decimalProduct(gross, paCityIncomeTax ?? rate.value, 0.01);
  }
  const levies = areas.flatMap(area =>
    area.levies.filter(levy => levy.component === component).map(levy => ({ levy, residents: area.residents })),
  );
  const isOccupational = ({ levy }: (typeof levies)[number]) => levy.statutoryBase.kind === "per-worker";
  let share = 1;
  if (levies.some(isOccupational)) {
    if (levies.every(isOccupational)) return 0;
    // A mixed component uses the same resident-weighted benchmark dollars as its effective rate.
    let income = 0;
    let total = 0;
    for (const row of levies) {
      const tax = row.levy.annualTaxAtBenchmark;
      if (tax.status !== "available" || row.residents.status !== "available")
        throw new CoverageError("localIncome.population", "Missing weights for the deductible share of local tax");
      const weighted = tax.value * row.residents.value;
      total += weighted;
      if (!isOccupational(row)) income += weighted;
    }
    if (!total) throw new CoverageError("localIncome.population", "No benchmark tax to apportion the local payment");
    share = income / total;
  }
  return decimalProduct(gross, amount(rate, component), 0.01, share);
}

/** Schedule A line 5a excludes flat occupational privilege taxes.
 * The levy inventory supplies the default split for mixed income taxes and fees. */
export function apportionLocalIncomeTax({
  data,
  workers,
  jurisdictionInputs,
  localIncomeTax: billed,
  scenario,
}: Pick<StateContext, "data" | "workers" | "jurisdictionInputs"> & {
  localIncomeTax: number;
  scenario: UsScenario;
}): number {
  const local = data.localIncome;
  const areas = local.status === "available" ? (local.population?.areas ?? []) : [];
  const paCityIncomeTax = jurisdictionInputs.paCityIncomeTaxPercentOfGross;
  if (!billed || (!areas.length && paCityIncomeTax === undefined)) return billed;
  const gross = decimalSum(...workers.map(w => w.grossAnnualWages));
  return decimalSum(
    incomeComponent(data, jurisdictionInputs, "city", gross),
    incomeComponent(data, jurisdictionInputs, "county", gross),
    paRetirementEit(data, jurisdictionInputs, scenario.filingUnit),
  );
}
