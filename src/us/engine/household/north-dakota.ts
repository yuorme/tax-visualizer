import { filingUnitSchema } from "../../contracts/household.ts";
import type { StateIncomeTax, TaxLine } from "../../contracts/stages.ts";
import { CoverageError } from "../federal/parameters.ts";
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

/** ND-1 excludes both the owner award and the separate renter refund. Show both against property tax. */
export function northDakotaIncomeLine(tax: StateIncomeTax, lines: TaxLine[]) {
  const relief = tax.refundableCredits.find(c => c.programId === "nd-income-return-housing-credit");
  if (relief?.amount) {
    const property = lines.find(line => line.id === "property");
    if (property?.amount === undefined) throw new Error("North Dakota property relief requires a property tax line");
    property.amount = decimalSum(property.amount, -relief.amount);
    property.evidence = [...property.evidence, relief.evidence];
    if (relief.evidence.estimated) property.status = "estimated";
  }
  return tax.returnLines.incomeTaxAfterCredits;
}
