// Runs in the US worker. The main thread sends the selected province's Canadian year; the worker holds the US year
// and the bundled exchange rate. The answer keeps only what the pair view shows.
import type { YearData } from "../../../data/schema.ts";
import type { Evidence } from "../../contracts/values.ts";
import type { UsYearData } from "../../data/schema.ts";
import type { Fx } from "../../engine/pair/fx.ts";
import { calculatePair, type PairResult, type PairScenario } from "../../engine/pair/index.ts";

export interface PairRequest {
  pair: PairScenario;
  canada: YearData;
}

export function pairEstimate({ pair, canada }: PairRequest, us: UsYearData, fx: Fx) {
  const result = calculatePair(pair, { us, canada, fx });
  const sources: Record<string, string> = {};
  const cite = (evidence?: Evidence) => {
    for (const id of evidence?.sources ?? []) sources[id] = us.sources[id]?.label ?? fx.sources[id]?.label ?? id;
  };
  const { inputs } = result;
  cite(result.fx.evidence);
  cite(inputs.annualTaxableSpending.evidence);
  cite(inputs.housing.evidence);
  cite(inputs.driving.distance.evidence);
  cite(inputs.driving.litresPer100Km.evidence);
  const health = result.healthCost.us;
  if (health.status === "complete")
    for (const { premium } of health.value.native.payments) if ("evidence" in premium) cite(premium.evidence);
  return {
    year: result.year,
    province: result.canada.province,
    usFilingStatus: inputs.us.filingUnit.filingStatus,
    displayCurrency: result.displayCurrency,
    fx: result.fx,
    shared: {
      grossAnnualWages: inputs.grossAnnualWages,
      annualTaxableSpending: inputs.annualTaxableSpending,
      housing: inputs.housing,
      driving: inputs.driving,
    },
    us: side(result.us),
    canada: side(result.canada),
    usGaps: result.us.result.tax.status === "incomplete" ? result.us.result.tax.gaps : [],
    matched: result.matched,
    healthCost: result.healthCost,
    grossAnnualWageDenominator: result.grossAnnualWageDenominator,
    sources,
  };
}
export type PairAnswer = ReturnType<typeof pairEstimate>;

function side({ currency, byCategory, nativeTotal, displayTotal }: PairResult["us"] | PairResult["canada"]) {
  return { currency, byCategory, nativeTotal, displayTotal };
}
