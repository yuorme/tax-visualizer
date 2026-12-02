/** Annual amounts in the result's native currency. Credits reduce the signed sum.
 * A missing component can leave a known partial amount in a country's domestic total. */
export type LedgerEntry = (
  | { amount: number; coverage: "calculated" | "estimated" }
  | { amount: 0; coverage: "inapplicable" }
  | { amount: number | null; coverage: "missing" }
) & {
  /** Origin of a jurisdiction-specific input, when the country accepts an override on this line. */
  origin?: "Default" | "User-entered";
};

/** The shell can compare results without knowing the country's household, tax rules or detailed return. */
export interface CountryResult<Key extends string = string, Total extends number | null = number | null> {
  country: string;
  jurisdiction: string;
  year: number;
  currency: string;
  grossWages: number;
  income: number;
  ledger: Record<Key, LedgerEntry>;
  grossTax: number;
  /** A country may withhold totals and rates when required coverage is missing. */
  netTax: Total;
  effectiveRate: Total;
  afterTax: Total;
}
