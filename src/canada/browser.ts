// Browser bindings for the Canadian editor and its legacy fragment format.
import cpi from "virtual:canada/cpi";
import workerSource from "virtual:canada/worker";
import years from "virtual:canada/years";
import { CalculationClient } from "../ui/calculation-client.ts";
import { portfolioAssumptions } from "../ui/portfolio.ts";
import { readScenario, scenarioHash } from "../ui/scenario-url.ts";
import type { CalculationAnswer, CalculationJob } from "./calculation-jobs.ts";

export { cpi, years };
export const availableYears = Object.keys(years)
  .map(Number)
  .sort((a, b) => b - a);
// The newest installed portfolio assumptions apply whichever year the scenario selects.
export const portfolioDefaults = portfolioAssumptions(Object.values(years));
const scenarioContext = {
  years: availableYears,
  provinces: years[availableYears[0]].provinces.map(p => p.code),
  treatyRate: (year: number) => years[year].federal.investment.foreignWithholding.usTreaty,
  portfolioDefaults,
};
export const readCanadaScenario = (hash: string) => readScenario(hash, scenarioContext);
export const canadaScenarioHash = (state: unknown) => scenarioHash(state, scenarioContext);
export const createCalculator = () => new CalculationClient<CalculationJob, CalculationAnswer>(workerSource);
