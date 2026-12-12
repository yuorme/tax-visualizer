import {
  attainedAge,
  type FilingUnit,
  federallyClaimable,
  outsideWorkingAgeCoverage,
} from "../../contracts/household.ts";
import type { FederalData } from "../../data/schema.ts";
import { decimalProduct, decimalSum } from "../wage-arithmetic.ts";
import { byStatus, CoverageError, type Fields, group, number, program } from "./parameters.ts";

export const legacySeniorProgram = "us-federal-senior-return-v1";
export const seniorProgram = "us-federal-senior-return-v2";

export function socialSecurityMaxTaxableRate(data: FederalData) {
  if (data.incomeTax.status !== "available") return;
  const rule = data.incomeTax.programs.find(p => p.program === seniorProgram);
  const group = rule?.params["social-security-taxability"];
  const rate = group && typeof group === "object" && "fields" in group ? group.fields["upper-rate"] : undefined;
  if (rate && typeof rate === "object" && "status" in rate && rate.status === "available") return rate.value;
}

/** Publication 915 Worksheet 1, lines 8–19. Net Box 5 and other income are in dollars. */
export function benefitWorksheet(fields: Fields, unit: FilingUnit) {
  const weight = number(fields, "provisional-benefit-weight", "fraction");
  const lowerRate = number(fields, "lower-rate", "fraction");
  const upperRate = number(fields, "upper-rate", "fraction");
  const base = byStatus(fields, "base-amount", unit.filingStatus);
  const adjustedBase = byStatus(fields, "adjusted-base-amount", unit.filingStatus);
  function taxableAtNet(net: number, otherIncome: number) {
    const income = decimalSum(otherIncome, decimalProduct(weight, net));
    const lower = Math.max(0, Math.min(net, decimalSum(income, -base), decimalSum(adjustedBase, -base)));
    const upper = Math.max(0, decimalSum(income, -adjustedBase));
    return Math.min(
      decimalProduct(upperRate, net),
      decimalSum(decimalProduct(lowerRate, lower), decimalProduct(upperRate, upper)),
    );
  }
  return { weight, lowerRate, upperRate, base, adjustedBase, taxableAtNet };
}

const benefitKinds = ["socialSecurityBenefits", "railroadEquivalentBenefits"] as const;

export type NontaxableBenefitBound = "low" | "high";

export function benefitStatements(unit: FilingUnit) {
  return unit.adults.flatMap(a => benefitKinds.flatMap(kind => a[kind] ?? []));
}

export function taxableBenefitTotal(unit: FilingUnit) {
  const statements = benefitStatements(unit);
  return statements.length ? decimalSum(...statements.map(b => b.taxable)) : 0;
}

export function hasBenefitStatements(unit: FilingUnit) {
  return benefitStatements(unit).some(b => b.gross > 0);
}

export function taxableSocialSecurityBenefits(unit: FilingUnit, data: FederalData) {
  const statements = benefitStatements(unit);
  if (!statements.length) return 0;
  if (data.incomeTax.status !== "available" || !data.incomeTax.programs.some(rule => rule.program === seniorProgram))
    throw new CoverageError("filingUnit.adults", "Benefit statements require current federal data (#717)");
  const taxable = decimalSum(...statements.map(b => b.taxable));
  // Positive filed line 6b requires positive combined net benefits. With zero on line 6b,
  // gross bounds Box 5 only from above: a prior-year repayment can exceed any gross amount.
  if (!taxable && statements.some(b => b.nontaxable === undefined || b.nontaxable < 0)) {
    const params = program(data, "incomeTax", seniorProgram, unit.filingStatus).params;
    const ss = group(params["social-security-taxability"], "social-security-taxability");
    const threshold = number(ss, "prior-year-repayment-threshold", "USD/year");
    if (
      statements.some(b => b.nontaxable === undefined) ||
      -decimalSum(...statements.map(b => b.nontaxable ?? 0)) > threshold
    )
      throw new CoverageError(
        "filingUnit.adults",
        "Excess benefit repayments require prior-year taxable amounts and tax paid (#790)",
      );
  }
  return taxable;
}

export function seniorReturn(unit: FilingUnit, data: FederalData, agi: number) {
  const rule =
    data.incomeTax.status === "available" &&
    data.incomeTax.programs.find(rule => rule.program === seniorProgram || rule.program === legacySeniorProgram);
  // Archived program sets without a senior rule covered only the original adult age range.
  if (!rule) {
    if (unit.adults.some(outsideWorkingAgeCoverage))
      throw new CoverageError("filingUnit.adults.age", "Senior or blind return requires current federal data (#696)");
    return;
  }
  const p = program(data, "incomeTax", rule.program, unit.filingStatus).params;
  const minimum = number(p, "minimum-age", "years");
  const seniors = unit.adults.filter(a => attainedAge(a) >= minimum);
  const boxes = seniors.length + unit.adults.filter(a => a.legallyBlind).length;
  if (!boxes) return;
  if (unit.adults.some(federallyClaimable))
    throw new CoverageError("claimableAsDependent", "Dependent senior or blind filer needs a limited deduction (#696)");
  const additionalStandard = boxes * byStatus(p, "additional-standard", unit.filingStatus);
  const excess = Math.max(0, decimalSum(agi, -byStatus(p, "phaseout-start", unit.filingStatus)));
  const perPerson = Math.max(
    0,
    decimalSum(
      number(p, "enhanced-per-person", "USD/year"),
      -decimalProduct(excess, number(p, "phaseout-rate", "fraction")),
    ),
  );
  const enhanced = decimalProduct(perPerson, seniors.filter(a => a.eligibleSsn).length);
  // Schedule R boxes 1, 3 and 7. Disability retirement and line 13b income remain outside the wage return.
  const credit = group(p["elderly-credit"], "elderly-credit");
  const initial = seniors.length
    ? number(credit, seniors.length === 2 ? "two-eligible" : "one-eligible", "USD/year")
    : 0;
  const excessAgi = Math.max(0, decimalSum(agi, -byStatus(credit, "income-from", unit.filingStatus)));
  const creditBase = Math.max(
    0,
    decimalSum(initial, -decimalProduct(excessAgi, number(credit, "income-reduction", "fraction"))),
  );
  return {
    additionalStandard,
    enhanced,
    elderlyCredit(taxLimit: number, bound?: NontaxableBenefitBound) {
      if (!creditBase || !taxLimit) return 0;
      let known = 0;
      let totalTaxable = 0;
      let unknownMaximum = 0;
      let missingPath = "";
      for (const [i, adult] of unit.adults.entries()) {
        for (const kind of benefitKinds) {
          const statement = adult[kind];
          if (!statement) continue;
          totalTaxable = decimalSum(totalTaxable, statement.taxable);
          if (statement.nontaxable !== undefined) {
            known = decimalSum(known, statement.nontaxable);
          } else if (statement.gross > statement.taxable) {
            unknownMaximum = decimalSum(unknownMaximum, statement.gross, -statement.taxable);
            missingPath ||= `filingUnit.adults[${i}].${kind}.nontaxable`;
          }
        }
      }
      let unknownMinimum = 0;
      if (unknownMaximum && totalTaxable > 0 && p["social-security-taxability"]) {
        const ss = group(p["social-security-taxability"], "social-security-taxability");
        const {
          weight,
          lowerRate,
          upperRate,
          base: baseAmount,
          adjustedBase,
          taxableAtNet,
        } = benefitWorksheet(ss, unit);
        // Form 1040 line 6b can round an exact half-dollar up. A cents entry gives the exact amount.
        const minTaxable = Number.isInteger(totalTaxable) ? totalTaxable - 0.5 : totalTaxable;
        // IRC §86(a)(2): taxable benefits never exceed 85% of net (Box 5) benefits.
        let minBox5 = minTaxable / upperRate;
        const otherIncome = decimalSum(agi, -totalTaxable);
        const maxBox5 = decimalSum(totalTaxable, known, unknownMaximum);
        const tier1Cap = lowerRate * (adjustedBase - baseAmount);
        const maxModeledTaxable = taxableAtNet(maxBox5, otherIncome);
        // When modeled income can reach the filed amount, invert §86 at the bottom of its rounding interval.
        if (maxModeledTaxable >= minTaxable) {
          const fromProvisional =
            minTaxable <= tier1Cap
              ? Math.max(minTaxable / lowerRate, (minTaxable / lowerRate + baseAmount - otherIncome) / weight)
              : Math.max(
                  minTaxable / upperRate,
                  ((minTaxable - tier1Cap) / upperRate + adjustedBase - otherIncome) / weight,
                );
          minBox5 = Math.max(minBox5, fromProvisional);
        }
        const minTotalNontaxable = Math.max(0, minBox5 - totalTaxable);
        unknownMinimum = Math.min(unknownMaximum, Math.max(0, minTotalNontaxable - known));
      }
      const rate = number(credit, "credit-rate", "fraction");
      const applied = (unknown: number) => {
        const line13a = Math.max(0, decimalSum(known, unknown));
        return Math.min(taxLimit, decimalProduct(Math.max(0, decimalSum(creditBase, -line13a)), rate));
      };
      const highestCredit = applied(unknownMinimum);
      if (bound === "low") return highestCredit;
      const lowestCredit = applied(unknownMaximum);
      if (bound === "high") return lowestCredit;
      if (highestCredit !== lowestCredit)
        throw new CoverageError(missingPath, "Enter the nontaxable benefits for Schedule R line 13a (#717)");
      return highestCredit;
    },
  };
}
