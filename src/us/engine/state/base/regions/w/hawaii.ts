import { attainedAge, federallyClaimable } from "../../../../../contracts/household.ts";
import { taxableBenefitTotal } from "../../../../federal/seniors.ts";
import { decimalSum } from "../../../../wage-arithmetic.ts";
import { CoverageError, dependentExemptions, number } from "../../shared.ts";
import type { BaseRuleContext } from "../../types.ts";

export function hawaiiAdjustments({ input, program }: BaseRuleContext) {
  const { filingUnit: unit, jurisdictionInputs: facts } = input;
  const p = program.params;
  const ordinary = number(p, "exemption-per-person", "USD/year");
  const regular = dependentExemptions(input, ordinary, ordinary);
  if (program.program !== "hi-resident-base-v2") return { exemptions: regular, subtraction: 0 };

  const bill = facts.annualOwnerTax;
  if (
    input.quantities.tenure === "owner" &&
    (bill.status === "missing" ||
      (bill.status === "available" &&
        bill.origin === "Default" &&
        bill.value > 0 &&
        !facts.westLaunchClaims &&
        !facts.propertyReliefAlreadyIncluded))
  )
    throw new CoverageError("annualPropertyBill", "Enter the final Hawaii property bill after county relief (#794)");
  const dependent = unit.adults.some(federallyClaimable);
  const age = number(p, "senior-age", "years");
  const disabled = number(p, "certified-disability", "USD/year");
  let normal = regular;
  let special = 0;
  let certified = false;
  const payments = unit.adults.map(a => {
    const senior = attainedAge(a) >= age;
    if (senior) normal += ordinary;
    // N-11 line 25 replaces the claimant's own age box and all dependent boxes.
    // The other spouse retains both ordinary boxes. Federal blindness alone is not N-172.
    const unknown = !dependent && a.hiDisability === undefined && (!facts.westLaunchClaims || a.legallyBlind);
    if (unknown && !facts.westRetirementBound)
      throw new CoverageError("hiDisability", "Confirm the Hawaii N-172 disability exemption (#696)");
    if (a.hiDisability ?? (unknown && facts.westRetirementBound === "maximum")) {
      certified = true;
      special += disabled;
    } else special += ordinary * (1 + Number(senior));

    const pension = a.annualQualifyingPension ?? 0;
    if ((a.hiExemptPension ?? 0) > pension)
      throw new CoverageError("hiExemptPension", "Hawaii exemption exceeds the recipient's pension");
    // N-11 lines 13 and 14. The entered share includes allowed Schedule J rollovers.
    return (
      a.hiExemptPension ??
      pension * (facts.hiPensionFraction ?? Number(!!(facts.westLaunchClaims || facts.pensionFullyExempt)))
    );
  });
  return {
    exemptions: dependent ? 0 : certified ? Math.max(normal, special) : normal,
    subtraction: Math.round(taxableBenefitTotal(unit)) + Math.round(decimalSum(...payments)),
  };
}
