import {
  attainedAge,
  type FilingUnit,
  federallyClaimable,
  outsideWorkingAgeCoverage,
} from "../../contracts/household.ts";
import type { FederalData } from "../../data/schema.ts";
import { decimalProduct, decimalSum } from "../wage-arithmetic.ts";
import { byStatus, CoverageError, group, number, program } from "./parameters.ts";

export const seniorProgram = "us-federal-senior-return-v1";

export function seniorReturn(unit: FilingUnit, data: FederalData, agi: number) {
  // Archived program sets covered only the original adult input range.
  if (data.incomeTax.status !== "available" || !data.incomeTax.programs.some(rule => rule.program === seniorProgram)) {
    if (unit.adults.some(outsideWorkingAgeCoverage))
      throw new CoverageError("filingUnit.adults.age", "Senior or blind return requires current federal data (#696)");
    return;
  }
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
  // Schedule R boxes 1, 3 and 7. The wage return has no nontaxable retirement benefits or disability pension.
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
    elderlyCredit: decimalProduct(creditBase, number(credit, "credit-rate", "fraction")),
  };
}
