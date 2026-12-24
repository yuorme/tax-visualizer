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
