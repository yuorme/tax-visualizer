import type { YearData } from "../data/schema.ts";
import { computeAll, type PensionSearchCache, type Result, suppliedPropertyBill } from "../engine/household.ts";
import type { Household, Province } from "../engine/types.ts";
import type { CountryResult, LedgerEntry } from "../ui/country-result.ts";

export type CanadianLine = "fed" | "prov" | "payroll" | "wh" | "sales" | "property" | "fuel" | "carbon" | "benefits";
export type CanadianResult = CountryResult<CanadianLine, number>;

function propertyEntry(hh: Household, p: Province, r: Result): LedgerEntry {
  if (suppliedPropertyBill(p, hh) !== undefined)
    return { amount: r.property, coverage: "calculated", origin: "User-entered" };
  const origin = hh.propertyRates?.[p.code] != null ? "User-entered" : "Default";
  return hh.homeValue
    ? { amount: r.property, coverage: "estimated", origin }
    : { amount: 0, coverage: "inapplicable", origin };
}

/** Keep the detailed return for Canadian editors. Only the signed summary crosses the shared display boundary. */
export function canadianResults(year: YearData, hh: Household, cache?: PensionSearchCache) {
  const grossWages = hh.people.reduce((sum, person) => sum + person.ord, 0);
  return computeAll(year, hh, cache).map(({ p, r }) => {
    const { propertyRelief, gisAllowance } = r.breakdown;
    const benefitsMissing = propertyRelief?.complete === false || (!!gisAllowance && !p.seniorSupplements);
    const summary: CanadianResult = {
      country: "CA",
      jurisdiction: p.code,
      year: year.year,
      currency: "CAD",
      grossWages,
      income: r.cash,
      grossTax: r.gross,
      netTax: r.total,
      effectiveRate: r.avg,
      afterTax: r.breakdown.left,
      ledger: {
        fed: { amount: r.fed, coverage: "calculated" },
        prov: { amount: r.prov, coverage: "calculated" },
        payroll: { amount: r.payroll, coverage: "calculated" },
        wh: hh.people.some(person => person.fd > 0)
          ? { amount: r.wh, coverage: "calculated" }
          : { amount: 0, coverage: "inapplicable" },
        sales: { amount: r.sales, coverage: "estimated" },
        property: propertyEntry(hh, p, r),
        fuel: r.fuel ? { amount: r.fuel.total, coverage: "estimated" } : { amount: null, coverage: "missing" },
        carbon: r.carbon ? { amount: r.carbon.total, coverage: "estimated" } : { amount: 0, coverage: "inapplicable" },
        benefits: {
          amount: 0 - r.benefits,
          // Benefit-year schedules use current income as a proxy, including when they yield zero.
          coverage: benefitsMissing
            ? "missing"
            : hh.useCredits || hh.kids || gisAllowance || r.benefits
              ? "estimated"
              : "calculated",
        },
      },
    };
    return { p, r, summary };
  });
}
