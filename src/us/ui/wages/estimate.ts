import type { UsScenario } from "../../contracts/household.ts";
import type { Jurisdiction } from "../../contracts/values.ts";
import type { UsYearData } from "../../data/schema.ts";
import { type EstimateRequest, type TopicEstimate, topicEstimate } from "../topics/estimate.ts";

export function wageEstimate(scenario: UsScenario, data: UsYearData) {
  return wageComparison({ scenario }, data).home;
}
export type WageEstimate = TopicEstimate["home"];

/** A payroll assumption belongs to the NM column alone. The other household inputs are shared. */
export function wageComparison(request: EstimateRequest, data: UsYearData, withheld?: readonly Jurisdiction[]) {
  const result = topicEstimate(request, data, withheld);
  for (const key of ["home", "destination"] as const) {
    const column = result[key];
    if (column.status !== "available") continue;
    const line = column.tax.lines.find(l => l.id === "nm-workers-compensation-assessment");
    if (
      line?.status !== "estimated" ||
      !line.assumption ||
      !("assumedQuarters" in line) ||
      typeof line.assumedQuarters !== "number"
    )
      continue;
    const evidence = { ...line.evidence[0], derivation: line.assumption };
    const sources = evidence.sources.map(id => {
      const label = data.sources[id]?.label ?? id;
      result.sources[id] = label;
      return label;
    });
    const earners = line.assumption.match(/earner \d+/g)?.join(" and ");
    result[key] = {
      ...column,
      assumptions: [
        ...column.assumptions,
        {
          label: `NM covered quarter-ends assumed for ${earners}`,
          input: {
            status: "available",
            origin: "Default",
            unit: "count",
            value: line.assumedQuarters,
            evidence,
          } as const,
          sources,
        },
      ],
    };
    const bar = result.chart.find(c => c.jurisdiction === line.jurisdiction);
    if (bar) bar.assumption = [bar.assumption, line.assumption].filter(Boolean).join(" ");
  }
  return result;
}
