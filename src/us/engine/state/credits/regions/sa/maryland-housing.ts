import type { Fields } from "../../../../federal/parameters.ts";
import { number, rows } from "../../shared.ts";
import type { CreditInput } from "../../types.ts";

// Maryland compares the excess to the minimum before rounding. An assessment share can be a repeating fraction.
class Fraction {
  readonly numerator: bigint;
  readonly denominator: bigint;

  constructor(numerator: bigint, denominator: bigint) {
    this.numerator = numerator;
    this.denominator = denominator;
  }

  static from(value: number): Fraction {
    const [coefficient, exponent = "0"] = value.toString().split("e");
    const [whole, decimals = ""] = coefficient.split(".");
    const places = decimals.length - Number(exponent);
    return new Fraction(
      BigInt(whole + decimals) * 10n ** BigInt(Math.max(0, -places)),
      10n ** BigInt(Math.max(0, places)),
    );
  }

  plus(other: Fraction) {
    return new Fraction(
      this.numerator * other.denominator + other.numerator * this.denominator,
      this.denominator * other.denominator,
    );
  }

  minus(other: Fraction) {
    return this.plus(new Fraction(-other.numerator, other.denominator));
  }

  compare(other: Fraction) {
    return this.numerator * other.denominator - other.numerator * this.denominator;
  }

  scaleBy(top: number, bottom: number) {
    const a = Fraction.from(top);
    const b = Fraction.from(bottom);
    return new Fraction(this.numerator * a.numerator * b.denominator, this.denominator * a.denominator * b.numerator);
  }
}

export const decimal = Fraction.from;

export function housingIncome(input: Pick<CreditInput, "workers" | "filingUnit">) {
  const wages = input.workers.reduce((sum, worker) => sum.plus(decimal(worker.grossAnnualWages)), decimal(0));
  return input.filingUnit.adults.reduce(
    (sum, a) =>
      sum
        .plus(decimal(a.annualQualifyingPension ?? 0))
        .plus(decimal(a.socialSecurityBenefits?.gross ?? 0))
        .plus(decimal(a.railroadEquivalentBenefits?.gross ?? 0)),
    wages,
  );
}

export function contribution(params: Fields, income: Fraction) {
  const bands = rows(params["income-contribution-bands"], "income-contribution-bands");
  let remaining = income;
  let total = decimal(0);
  for (const band of bands.toReversed()) {
    const from = decimal(number(band, "from", "USD/year"));
    const slice = remaining.minus(from);
    if (slice.numerator <= 0n) continue;
    total = total.plus(slice.scaleBy(number(band, "rate", "percent"), 100));
    remaining = from;
  }
  return total;
}

export function housingAward(eligibleTax: Fraction, requiredContribution: Fraction, minimum: Fraction) {
  const excess = eligibleTax.minus(requiredContribution);
  if (excess.compare(minimum) < 0n) return 0;
  return Number((2n * excess.numerator + excess.denominator) / (2n * excess.denominator));
}
