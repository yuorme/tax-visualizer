import {
  attainedAge,
  type FilingUnit,
  federallyClaimable,
  outsideWorkingAgeCoverage,
} from "../../contracts/household.ts";
import type { WorkerWageBases } from "../../contracts/stages.ts";
import type { FederalData } from "../../data/schema.ts";
import { decimalProduct, decimalSum, totalIncomeWages } from "../wage-arithmetic.ts";
import { byStatus, CoverageError, covered, type Fields, group, number, program } from "./parameters.ts";

export const legacySeniorProgram = "us-federal-senior-return-v1";
export const seniorProgram = "us-federal-senior-return-v2";

export function missingDisabilityWages(a: FilingUnit["adults"][number]) {
  const indiana = a.inPension && a.inPension !== "unclassified" && a.inPension.disability;
  return a.disabilityLine1h === undefined && !!(a.nyDisabilityPay || a.nyDisabilityLine5 || indiana);
}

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

// A whole-dollar line 6b can round up from an exact half. A cents entry is exact.
function leastTaxable(taxable: number) {
  return Number.isInteger(taxable) ? taxable - 0.5 : taxable;
}

function minimumNetBenefits(
  worksheet: ReturnType<typeof benefitWorksheet> | undefined,
  taxable: number,
  maximum: number,
  agi: number | undefined,
  upperRate: number,
  filedCents = false,
) {
  const target = leastTaxable(taxable);
  const other = agi === undefined ? undefined : decimalSum(agi, -taxable);
  let minimum = target / upperRate;
  let taxableAt = (net: number) => decimalProduct(upperRate, net);
  // If modeled income cannot explain the filed amount, only the unconditional §86 cap applies.
  if (worksheet && other !== undefined && worksheet.taxableAtNet(maximum, other) >= target) {
    const { weight, lowerRate, base, adjustedBase } = worksheet;
    // Line 17 can reach the target either on line 15 alone or with line 16.
    // In the upper tier line 15 is the lesser of the net-benefit and band limits.
    // Solve both limits with line 16 included, even for a small filed line 6b.
    const band = lowerRate * (adjustedBase - base);
    const lowerOnly =
      target <= band ? Math.max(target / lowerRate, (target / lowerRate + base - other) / weight) : Infinity;
    const withUpper = Math.max(
      (adjustedBase - other) / weight,
      (target + upperRate * (adjustedBase - other)) / (lowerRate + upperRate * weight),
      ((target - band) / upperRate + adjustedBase - other) / weight,
    );
    minimum = Math.max(minimum, Math.min(lowerOnly, withUpper));
    taxableAt = net => worksheet.taxableAtNet(net, other);
  }
  if (!filedCents) return minimum;
  // Check the nearest cent in the forward worksheet, avoiding a spurious cent from division noise.
  const cents = Math.round(minimum * 100);
  return Math.min(maximum, (cents + Number(taxableAt(cents / 100) < target)) / 100);
}

/** Standalone state returns can invert the statutory cap without a federal income worksheet. */
export function minimumBox5AtRate(taxable: number, maximum: number, rate: number) {
  return taxable > 0 ? minimumNetBenefits(undefined, taxable, maximum, undefined, rate, true) : 0;
}

/** Least combined Box 5 in filed cents, including railroad equivalents and any known repayments. */
export function minCombinedBox5(unit: FilingUnit, data?: FederalData, agi?: number, filedLimits?: Fields) {
  const taxable = taxableBenefitTotal(unit);
  if (taxable <= 0) return 0;
  const rate = data ? socialSecurityMaxTaxableRate(data) : filedLimits && number(filedLimits, "upper-rate", "fraction");
  if (!rate) return 0;
  const maximum = Math.max(0, maximumBox5(benefitStatements(unit)));
  const worksheet = covered(() => {
    if (!data) return benefitWorksheet(filedLimits ?? {}, unit);
    const params = program(data, "incomeTax", seniorProgram, unit.filingStatus).params;
    return benefitWorksheet(group(params["social-security-taxability"], "social-security-taxability"), unit);
  });
  return minimumNetBenefits(
    worksheet.status === "complete" ? worksheet.value : undefined,
    taxable,
    maximum,
    agi,
    rate,
    true,
  );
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
  return checkedTaxableBenefits(unit, socialSecurityMaxTaxableRate(data));
}

// For an omitted split, gross is the most that could remain after repayments.
function maximumBox5(statements: ReturnType<typeof benefitStatements>) {
  return decimalSum(
    ...statements.map(b => (b.nontaxable === undefined ? b.gross : decimalSum(b.taxable, b.nontaxable))),
  );
}

export function checkedTaxableBenefits(unit: FilingUnit, rate?: number) {
  const taxable = taxableBenefitTotal(unit);
  if (!taxable) return 0;
  const maximum = maximumBox5(benefitStatements(unit));
  if (maximum <= 0)
    throw new CoverageError("filingUnit.adults", "Enter zero taxable benefits when combined Box 5 is not positive");
  if (rate !== undefined && leastTaxable(taxable) > decimalProduct(rate, maximum))
    throw new CoverageError("filingUnit.adults", "Taxable benefits exceed the statutory limit on combined Box 5");
  return taxable;
}

/** An omitted split can conceal a larger excess unless positive line 6b rules it out. */
export function checkRepaymentBasis(unit: FilingUnit, basis: number) {
  const statements = benefitStatements(unit);
  const taxable = taxableBenefitTotal(unit);
  if (!taxable && statements.some(b => b.nontaxable === undefined)) return;
  const repaid = taxable ? 0 : Math.max(0, -maximumBox5(statements));
  if (basis > repaid)
    throw new CoverageError(
      "filingUnit.excessBenefitRepayment.includedInPriorIncome",
      "The repayment included in earlier years' income cannot exceed the negative combined Box 5",
    );
  return repaid;
}

export function repaymentThreshold(data: FederalData, unit: FilingUnit) {
  const params = program(data, "incomeTax", seniorProgram, unit.filingStatus).params;
  const ss = group(params["social-security-taxability"], "social-security-taxability");
  return number(ss, "prior-year-repayment-threshold", "USD/year");
}

/**
 * Publication 915 "Repayments More Than Gross Benefits". Returns the Schedule A deduction and the I.R.C. 1341
 * credit when the repayment previously included in income exceeds the threshold; otherwise tax is unchanged.
 * Call after taxableSocialSecurityBenefits, which checks line 6b against combined Box 5.
 */
export function excessBenefitRepayment(unit: FilingUnit, data: FederalData) {
  const statements = benefitStatements(unit);
  const claim = unit.excessBenefitRepayment;
  if (!statements.length && !claim) return;
  const repaid = checkRepaymentBasis(unit, claim?.includedInPriorIncome ?? 0);
  const threshold = repaymentThreshold(data, unit);
  if (claim && claim.priorTaxDecrease !== undefined && claim.priorTaxDecrease < 0)
    throw new CoverageError("filingUnit.excessBenefitRepayment.priorTaxDecrease", "Enter a nonnegative tax decrease");
  // The deduction is the part of the negative Box 5 included in earlier income; at or below the threshold
  // it is a suspended miscellaneous itemized deduction, so neither the deduction nor the credit applies.
  if (claim ? claim.includedInPriorIncome <= threshold : repaid !== undefined && repaid <= threshold) return;
  // A positive included part attests a combined excess even if individual net amounts are missing.
  if (!claim && repaid === undefined) {
    const unknownKind = (adult: FilingUnit["adults"][number]) =>
      benefitKinds.find(k => adult[k] && adult[k].nontaxable === undefined);
    const missing = unit.adults.findIndex(unknownKind);
    throw new CoverageError(
      `filingUnit.adults[${missing}].${unknownKind(unit.adults[missing])}.nontaxable`,
      "Enter net benefits after repayments to check for an excess repayment previously included in income (#865)",
    );
  }
  if (!claim)
    throw new CoverageError(
      "filingUnit.excessBenefitRepayment.includedInPriorIncome",
      "Enter the part of the excess benefit repayment included in earlier years' income (#865)",
    );
  if (claim.priorTaxDecrease === undefined)
    throw new CoverageError(
      "filingUnit.excessBenefitRepayment.priorTaxDecrease",
      "Enter the decrease in earlier years' tax from excluding the repaid benefits (#865)",
    );
  return { deduction: claim.includedInPriorIncome, credit: claim.priorTaxDecrease };
}

/** Unearned income a dependent's standard deduction still covers beyond their wages. */
export function dependentEarnedIncrement(data: FederalData, unit: FilingUnit): number {
  const { params } = program(data, "incomeTax", seniorProgram, unit.filingStatus);
  return number(params, "dependent-earned-increment", "USD/year");
}

export function seniorReturn(
  unit: FilingUnit,
  data: FederalData,
  agi: number,
  workers: readonly WorkerWageBases[] = [],
) {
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
  const dependentLimit = unit.adults.some(federallyClaimable)
    ? Math.max(
        number(p, "dependent-minimum", "USD/year"),
        decimalSum(totalIncomeWages(workers), number(p, "dependent-earned-increment", "USD/year")),
      )
    : undefined;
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
    dependentLimit,
    additionalStandard,
    enhanced,
    elderlyCredit(taxLimit: number, bound?: NontaxableBenefitBound) {
      if (!creditBase || !taxLimit) return 0;
      // A net repayment leaves no positive line 13a, even with a missing recipient split.
      const netRepayment = (unit.excessBenefitRepayment?.includedInPriorIncome ?? 0) > 0;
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
        const maxBox5 = decimalSum(totalTaxable, known, unknownMaximum);
        const worksheet = benefitWorksheet(ss, unit);
        const minBox5 = minimumNetBenefits(worksheet, totalTaxable, maxBox5, agi, worksheet.upperRate);
        const minTotalNontaxable = Math.max(0, minBox5 - totalTaxable);
        unknownMinimum = Math.min(unknownMaximum, Math.max(0, minTotalNontaxable - known));
      }
      const rate = number(credit, "credit-rate", "fraction");
      const applied = (unknown: number) => {
        const line13a = netRepayment ? 0 : Math.max(0, decimalSum(known, unknown));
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
