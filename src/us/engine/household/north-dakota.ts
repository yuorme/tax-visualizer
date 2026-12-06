import { filingUnitSchema } from "../../contracts/household.ts";
import type { JurisdictionInputs } from "../../contracts/stages.ts";
import type { Evidence, FilingStatus, ResolvedInput } from "../../contracts/values.ts";
import type { JurisdictionData } from "../../data/schema.ts";
import { CoverageError, covered } from "../federal/parameters.ts";
import { combineEvidence, trackEvidence } from "../state/credits/evidence.ts";
import { northDakotaCredits } from "../state/credits/regions/mw/north-dakota.ts";
import { dataRefundability, unmodelled } from "../state/credits/shared.ts";
import { decimalSum } from "../wage-arithmetic.ts";

const maximumFilerAge = filingUnitSchema.shape.adults.element.shape.age.maxValue ?? Infinity;

export function requireNorthDakotaWorkingAgeReturn(ages: readonly number[]) {
  const index = ages.findIndex(age => age > maximumFilerAge);
  if (index >= 0)
    throw new CoverageError(
      `filingUnit.adults[${index}].age`,
      "The North Dakota income return requires federal senior deductions (#673)",
    );
}

/** The bill and any separate lot/renter refund depend solely on the property application, including when ND-1 is missing. */
export function northDakotaPropertyTax(
  inputs: JurisdictionInputs,
  data: JurisdictionData,
  status: FilingStatus,
): ResolvedInput<"USD/year"> {
  const bill = inputs.annualOwnerTax;
  if (!inputs.ndPropertyRelief || bill.status !== "available") return bill;
  const award = covered(() => {
    const set = data.housingCredits;
    if (set.status !== "available") throw new CoverageError("housingCredits", set.reason);
    const program = set.programs.find(
      p => p.id === "nd-income-return-housing-credit" && p.filingStatuses.includes(status),
    );
    if (!program || unmodelled(program) || !Object.hasOwn(northDakotaCredits, program.program))
      throw new CoverageError("ndPropertyRelief", "Missing North Dakota property relief program for this claim");
    if (!dataRefundability(program))
      throw new CoverageError(program.id, "North Dakota property relief must be independent of ND-1 liability");
    if (program.effective.from !== `${data.year}-01-01` || program.effective.through !== `${data.year}-12-31`)
      throw new CoverageError(program.id, "Partial-year North Dakota property relief is unsupported");
    const rule = northDakotaCredits[program.program as keyof typeof northDakotaCredits];
    const evidence = new Set<Evidence>([program.evidence]);
    const relief = rule.propertyAward(trackEvidence(inputs, evidence), trackEvidence(program, evidence).params);
    if (!relief) return bill;
    if (bill.origin === "Default") evidence.add(bill.evidence);
    return {
      status: "available",
      origin: "Default",
      value: decimalSum(bill.value, -relief),
      unit: bill.unit,
      evidence: combineEvidence([...evidence]),
    } as const;
  });
  return award.status === "complete"
    ? award.value
    : { status: "missing", unit: bill.unit, reason: award.gaps.map(g => `${g.path}: ${g.reason}`).join("; ") };
}
