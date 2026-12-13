import { federallyClaimable } from "../../contracts/household.ts";
import type { ResolvedInput } from "../../contracts/values.ts";
import { claimedDependents } from "../state/credits/shared.ts";
import { decimalProduct, totalIncomeWages } from "../wage-arithmetic.ts";
import type { DefaultTaxesInput } from "./taxes.ts";

export function michiganCityTax({
  data,
  quantities,
  scenario,
  inputs,
}: Pick<DefaultTaxesInput, "data" | "quantities" | "scenario" | "inputs">): ResolvedInput<"USD/year"> | undefined {
  const local = data.localIncome;
  const rate = inputs.cityEffectivePercentOfGross;
  if (
    local.status !== "available" ||
    !local.residentCityReturns ||
    rate.status !== "available" ||
    rate.origin === "User-entered"
  )
    return undefined;
  const { population, residentCityReturns: schedule } = local;
  const missing = (reason: string) => ({ status: "missing", unit: "USD/year", reason }) as const;
  if (population?.stateTotal.status !== "available" || !population.stateTotal.value)
    return missing("Michigan resident city tax requires the statewide resident population");
  if (quantities.workers.status === "incomplete") return missing(quantities.workers.gaps.map(g => g.reason).join("; "));
  const { filingUnit } = scenario;
  const wages = totalIncomeWages(quantities.workers.value);
  const claimableFilers = filingUnit.adults.filter(federallyClaimable).length;
  const ordinary = filingUnit.adults.length - claimableFilers + claimedDependents(scenario).length;
  const extra = filingUnit.adults.reduce(
    (n, a) => n + Number(a.age >= schedule.seniorAge) + Number(!!a.legallyBlind),
    0,
  );
  let weighted = 0;
  for (const area of population.areas) {
    for (const levy of area.levies) {
      const city = schedule.cities[levy.id];
      if (!city || area.residents.status !== "available")
        return missing(`Missing city terms or population for ${levy.id}`);
      const exemptions =
        ordinary + (city.allowsClaimableFiler ? claimableFilers : 0) + (city.noAgeOrBlindAllowance ? 0 : extra);
      const taxable = Math.max(0, (city.keepsCents ? wages : Math.round(wages)) - exemptions * city.exemptionDollars);
      const tax = decimalProduct(taxable, city.rateFraction);
      const filed = city.keepsCents ? Math.round(decimalProduct(tax, 100)) / 100 : Math.round(tax);
      weighted += area.residents.value * filed;
    }
  }
  return {
    status: "available",
    origin: "Default",
    unit: "USD/year",
    value: weighted / population.stateTotal.value,
    evidence: schedule.evidence,
  };
}
