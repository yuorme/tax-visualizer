import type { WorkerWageBases } from "../contracts/stages.ts";
import { CoverageError } from "./federal/parameters.ts";

/** Add the signed decimal inputs at a common scale, retaining fractional cents until a form requests rounding. */
export function decimalSum(...amounts: number[]): number {
  const terms = amounts.map(amount => {
    if (!Number.isFinite(amount)) throw new CoverageError("decimalSum", "Expected a finite payroll amount");
    const [coefficient, exponent = "0"] = amount.toString().split("e");
    const [whole, fraction = ""] = coefficient.split(".");
    return { digits: BigInt(whole + fraction), places: fraction.length - Number(exponent) };
  });
  const places = Math.max(0, ...terms.map(term => term.places));
  const total = terms.reduce((sum, term) => sum + term.digits * 10n ** BigInt(places - term.places), 0n);
  return Number(`${total}e-${places}`);
}

export function totalIncomeWages(workers: readonly WorkerWageBases[]): number {
  return decimalSum(...workers.map(worker => worker.federalIncomeWages));
}
