import {
  attainedAge,
  type BenefitStatement,
  type FilingUnit,
  federallyClaimable,
  outsideWorkingAgeCoverage,
} from "../../contracts/household.ts";
import type { FederalData } from "../../data/schema.ts";
import { decimalProduct, decimalSum } from "../wage-arithmetic.ts";
import { byStatus, CoverageError, group, number, program } from "./parameters.ts";

export const seniorProgram = "us-federal-senior-return-v1";

type BenefitRange = {
  minNontaxable: number;
  maxNontaxable: number;
  unknownPath?: string;
};

function statementBounds(statement: BenefitStatement, path: string): BenefitRange {
  const knownTaxable =
    statement.taxable ??
    (statement.gross !== undefined && statement.nontaxable !== undefined
      ? decimalSum(statement.gross, -statement.nontaxable)
      : statement.gross === 0
        ? 0
        : undefined);
  if (knownTaxable !== undefined && knownTaxable > 0)
    throw new CoverageError(
      `${path}.taxable`,
      "Taxable Social Security and Tier 1 railroad benefits are not yet included in federal AGI (#703)",
    );
  if (statement.nontaxable !== undefined)
    return { minNontaxable: statement.nontaxable, maxNontaxable: statement.nontaxable };
  if (statement.gross !== undefined && statement.taxable !== undefined) {
    const nontaxable = decimalSum(statement.gross, -statement.taxable);
    return { minNontaxable: nontaxable, maxNontaxable: nontaxable };
  }
  if (statement.gross === 0) return { minNontaxable: 0, maxNontaxable: 0 };
  return {
    minNontaxable: 0,
    maxNontaxable: statement.gross ?? Number.POSITIVE_INFINITY,
    unknownPath: `${path}.nontaxable`,
  };
}

function nontaxableBenefits(unit: FilingUnit): BenefitRange {
  let minNontaxable = 0;
  let maxNontaxable = 0;
  let unknownPath: string | undefined;
  for (const [i, adult] of unit.adults.entries()) {
    for (const key of ["socialSecurityBenefits", "railroadRetirementBenefits"] as const) {
      const statement = adult[key];
      if (!statement) continue;
      const bounds = statementBounds(statement, `filingUnit.adults.${i}.${key}`);
      minNontaxable = decimalSum(minNontaxable, bounds.minNontaxable);
      maxNontaxable =
        Number.isFinite(maxNontaxable) && Number.isFinite(bounds.maxNontaxable)
          ? decimalSum(maxNontaxable, bounds.maxNontaxable)
          : Number.POSITIVE_INFINITY;
      unknownPath ??= bounds.unknownPath;
    }
  }
  return { minNontaxable, maxNontaxable, unknownPath };
}

export function seniorReturn(unit: FilingUnit, data: FederalData, agi: number) {
  // Archived program sets covered only the original adult input range.
  if (data.incomeTax.status !== "available" || !data.incomeTax.programs.some(rule => rule.program === seniorProgram)) {
    if (unit.adults.some(outsideWorkingAgeCoverage))
      throw new CoverageError("filingUnit.adults.age", "Senior or blind return requires current federal data (#696)");
    if (unit.adults.some(a => a.socialSecurityBenefits || a.railroadRetirementBenefits))
      throw new CoverageError(
        "filingUnit.adults.socialSecurityBenefits",
        "Social Security and railroad benefit statements require current federal data (#717)",
      );
    return;
  }
  const benefits = nontaxableBenefits(unit);
  const p = program(data, "incomeTax", seniorProgram, unit.filingStatus).params;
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
  // Schedule R boxes 1, 3 and 7. Lines 13a and 18–20 subtract nontaxable Social Security and Tier 1 railroad benefits.
  const credit = group(p["elderly-credit"], "elderly-credit");
  const initial = seniors.length
    ? number(credit, seniors.length === 2 ? "two-eligible" : "one-eligible", "USD/year")
    : 0;
  const excessAgi = Math.max(0, decimalSum(agi, -byStatus(credit, "income-from", unit.filingStatus)));
  const agiReduction = decimalProduct(excessAgi, number(credit, "income-reduction", "fraction"));
  const creditRate = number(credit, "credit-rate", "fraction");
  const creditAt = (nontaxable: number) => {
    if (!Number.isFinite(nontaxable)) return 0;
    const totalReduction = decimalSum(nontaxable, agiReduction);
    const creditBase = Math.max(0, decimalSum(initial, -totalReduction));
    return decimalProduct(creditBase, creditRate);
  };
  const elderlyCredit = (taxLimit: number) => {
    const limit = Math.max(0, taxLimit);
    const minApplied = Math.min(limit, creditAt(benefits.maxNontaxable));
    const maxApplied = Math.min(limit, creditAt(benefits.minNontaxable));
    if (minApplied !== maxApplied)
      throw new CoverageError(
        benefits.unknownPath ?? "filingUnit.adults.socialSecurityBenefits.nontaxable",
        "Enter the nontaxable portion of Social Security or Tier 1 railroad benefits for Schedule R line 13a (#717)",
      );
    return minApplied;
  };
  return {
    additionalStandard,
    enhanced,
    elderlyCredit,
  };
}
