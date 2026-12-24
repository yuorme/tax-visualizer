import type { StateContext } from "../../contracts/stages.ts";
import { CoverageError, number, rows } from "../federal/parameters.ts";
import { decimalProduct, decimalSum } from "../wage-arithmetic.ts";

export interface IowaLocalTax {
  "city-income": number;
  "county-income": number;
}

export function iowaResidentProgram(data: StateContext["data"]) {
  const set = data.incomeTax.base;
  return set.status === "available"
    ? set.programs.find(p =>
        ["ia-resident-income-v2", "ia-resident-income-v3", "ia-resident-income-v4"].includes(p.program),
      )
    : undefined;
}

/** Price the one filed line 19 per area before population weighting. Keep explicit gross-rate entries in their own units. */
export function iowaSurtax(input: Pick<StateContext, "data" | "workers" | "jurisdictionInputs">) {
  const rule = iowaResidentProgram(input.data);
  if (!rule) return undefined;
  const groups = rows(rule.params["surtax-population"], "surtax-population").map(row => ({
    school: number(row, "school", "percent"),
    ems: number(row, "ems", "percent"),
    residents: number(row, "residents", "count"),
  }));
  const population = groups.reduce((sum, group) => sum + group.residents, 0);
  if (!population) throw new CoverageError("surtax-population", "Missing resident weights");
  const wages = decimalSum(...input.workers.map(w => w.grossAnnualWages));
  const override = (rate: typeof input.jurisdictionInputs.cityEffectivePercentOfGross) =>
    rate.status === "available" && rate.origin === "User-entered" ? decimalProduct(wages, rate.value, 0.01) : undefined;
  const city = override(input.jurisdictionInputs.cityEffectivePercentOfGross);
  const county = override(input.jurisdictionInputs.countyEffectivePercentOfGross);
  return (line18: number) => {
    if (city !== undefined && county !== undefined) {
      return {
        localTax: { "city-income": city, "county-income": county },
        payment: decimalSum(line18, city, county),
      };
    }
    let schools = 0;
    let emergencyServices = 0;
    for (const { school, ems, residents } of groups) {
      const schoolTax = Math.round((line18 * school) / 100);
      // The printed rate includes EMS. Allocate the rounding residual to EMS where both components apply.
      const emsTax =
        city === undefined ? Math.round((line18 * (school + ems)) / 100) - schoolTax : Math.round((line18 * ems) / 100);
      schools += schoolTax * residents;
      emergencyServices += emsTax * residents;
    }
    const localTax = {
      "city-income": city ?? schools / population,
      "county-income": county ?? emergencyServices / population,
    };
    return { localTax, payment: decimalSum(line18, localTax["city-income"], localTax["county-income"]) };
  };
}
