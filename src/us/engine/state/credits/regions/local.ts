import type { JurisdictionInputs, WorkerWageBases } from "../../../../contracts/stages.ts";
import { decimalProduct, decimalSum } from "../../../wage-arithmetic.ts";
import { amount } from "../shared.ts";

type LocalInputs = Pick<JurisdictionInputs, "countyEffectivePercentOfGross" | "cityEffectivePercentOfGross">;

/** The benchmark or entered percentages on household gross wages. */
export function wageLocalTax(facts: LocalInputs, workers: readonly WorkerWageBases[]) {
  const wages = decimalSum(...workers.map(w => w.grossAnnualWages));
  const on = (key: keyof LocalInputs) => decimalProduct(wages, amount(facts[key], key), 0.01);
  return { county: on("countyEffectivePercentOfGross"), city: on("cityEffectivePercentOfGross") };
}

export function defaultLocal(input: LocalInputs[keyof LocalInputs]) {
  return input.status === "available" && input.origin === "Default";
}

/** Add the resident-weighted tax on pensions to the wage estimate. An entered percentage, including zero,
 * already states that component's whole tax. Return no lines when nothing changes. */
export function pensionLocalLines(
  facts: LocalInputs,
  workers: readonly WorkerWageBases[],
  increase: { county: number; city: number },
): Record<string, number> {
  const county = defaultLocal(facts.countyEffectivePercentOfGross) ? increase.county : 0;
  const city = defaultLocal(facts.cityEffectivePercentOfGross) ? increase.city : 0;
  if (!county && !city) return {};
  const wages = wageLocalTax(facts, workers);
  return {
    countyIncomeTax: decimalSum(wages.county, county),
    cityIncomeTax: decimalSum(wages.city, city),
    localPensionTax: decimalSum(county, city),
  };
}
