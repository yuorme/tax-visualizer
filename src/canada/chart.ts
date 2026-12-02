import type { Province } from "../data/schema.ts";
import type { Result } from "../engine/household.ts";
import type { ChartColumn, ChartSeries } from "../ui/chart-model.ts";
import { provinceFlags } from "../ui/province-flags.ts";
import type { CanadianLine, CanadianResult } from "./results.ts";

export const canadianSeries: ChartSeries<CanadianLine> = {
  segments: [
    ["fed", "f", "Federal income tax"],
    ["prov", "p", "Provincial / territorial income tax"],
    ["payroll", "y", "CPP/QPP, EI & health premiums"],
    ["wh", "w", "Foreign tax withheld"],
    ["sales", "s", "Sales tax"],
    ["property", "h", "Property tax"],
    ["fuel", "g", "Fuel tax"],
    ["carbon", "c", "Carbon pricing"],
  ],
  offset: ["benefits", "ben", "Benefits and credits"],
  compactTick: new Intl.NumberFormat("en-CA", {
    style: "currency",
    currency: "CAD",
    notation: "compact",
    maximumFractionDigits: 1,
  }),
};

export const provinceView = (d: Province) => ({
  c: d.code,
  n: d.name,
  qc: d.system === "quebec",
  geo: d.order,
  b: d.brackets,
  d,
});
export type ProvView = ReturnType<typeof provinceView>;
export interface Row {
  p: ProvView;
  r: Result;
  summary: CanadianResult;
}

export function provinceColumn(
  { p, r, summary }: Row,
  home: string,
  dest: string,
  note: (key: CanadianLine) => string,
): ChartColumn<CanadianLine> {
  const code = summary.jurisdiction;
  return {
    id: `col-${code}`,
    label: code,
    name: p.n,
    ...summary,
    // The domestic plot stacks the known charges even in historical years with partial coverage.
    amount: key => summary.ledger[key].amount ?? 0,
    detail: {
      marginal: r.marg,
      iconHtml: `<img class="province-flag" src="${provinceFlags[code]}" data-province="${code}" alt="" aria-hidden="true" width="72" height="52">`,
      marker: p.qc ? "†" : undefined,
      base: r.base,
      role: code === home ? "home" : code === dest ? "dest" : undefined,
      benefitLabel:
        r.breakdown.gisAllowance || r.breakdown.provincialSupplements || r.breakdown.publicPensionTaxFreePayments
          ? "benefits and credits"
          : "child benefits",
      note,
    },
  };
}
