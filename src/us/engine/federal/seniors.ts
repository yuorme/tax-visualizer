import {
  attainedAge,
  type FilingUnit,
  federallyClaimable,
  outsideWorkingAgeCoverage,
} from "../../contracts/household.ts";
import type { FederalData } from "../../data/schema.ts";
import { decimalProduct, decimalSum } from "../wage-arithmetic.ts";
import { byStatus, CoverageError, group, number, program } from "./parameters.ts";

export const legacySeniorProgram = "us-federal-senior-return-v1";
export const seniorProgram = "us-federal-senior-return-v2";

const benefitKinds = ["socialSecurityBenefits", "railroadEquivalentBenefits"] as const;

export function taxableSocialSecurityBenefits(unit: FilingUnit, data: FederalData) {
  const statements = unit.adults.flatMap(a => benefitKinds.flatMap(kind => a[kind] ?? []));
  if (!statements.length) return 0;
  if (data.incomeTax.status !== "available" || !data.incomeTax.programs.some(rule => rule.program === seniorProgram))
    throw new CoverageError("filingUnit.adults", "Benefit statements require current federal data (#717)");
  return decimalSum(...statements.map(b => b.taxable));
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
    elderlyCredit(taxLimit: number) {
      if (!creditBase || !taxLimit) return 0;
      let known = 0;
      let unknownMaximum = 0;
      let missingPath = "";
      for (const [i, adult] of unit.adults.entries()) {
        for (const kind of benefitKinds) {
          const statement = adult[kind];
          if (!statement) continue;
          if (statement.nontaxable !== undefined) {
            known = decimalSum(known, statement.nontaxable);
          } else if (statement.gross > statement.taxable) {
            unknownMaximum = decimalSum(unknownMaximum, statement.gross, -statement.taxable);
            missingPath ||= `filingUnit.adults[${i}].${kind}.nontaxable`;
          }
        }
      }
      const rate = number(credit, "credit-rate", "fraction");
      const applied = (unknown: number) =>
        Math.min(taxLimit, decimalProduct(Math.max(0, decimalSum(creditBase, -known, -unknown)), rate));
      const upper = applied(0);
      if (unknownMaximum && upper !== applied(unknownMaximum))
        throw new CoverageError(missingPath, "Enter the nontaxable benefits for Schedule R line 13a (#717)");
      return upper;
    },
  };
}
