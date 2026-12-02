import type { CountryResult } from "./country-result.ts";

export const chartMetrics = ["pct", "usd", "after-tax"] as const;
export type ChartMetric = (typeof chartMetrics)[number];
export const chartMetricOf = (value: unknown): ChartMetric => chartMetrics.find(metric => metric === value) ?? "pct";

export type Segment<Key extends string> = readonly [key: Key, cssClass: string, label: string];

export interface ChartSeries<Key extends string> {
  segments: readonly Segment<Key>[];
  offset: Segment<Key>;
  compactTick: Intl.NumberFormat;
}

type ChartAmounts = Pick<
  CountryResult<string, number>,
  "income" | "grossTax" | "netTax" | "effectiveRate" | "afterTax"
>;

export function chartValue(amounts: ChartAmounts, metric: ChartMetric) {
  return metric === "after-tax" ? amounts.afterTax : metric === "usd" ? amounts.netTax : amounts.effectiveRate;
}

export interface ChartColumn<Key extends string> extends ChartAmounts {
  id: string;
  label: string;
  name: string;
  role: "home" | "dest" | undefined;
  /** Both jurisdictions and their difference for this year, in the selected metric. */
  comparison?: { label: string; difference: string };
  amount: (key: Key) => number;
  detail?: {
    marginal: number;
    iconHtml?: string;
    marker?: string;
    benefitLabel: string;
    base: number;
    note: (kind: Key) => string;
  };
}
