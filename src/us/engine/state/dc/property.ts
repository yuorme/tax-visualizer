import materiality from "../../../../../data/us/materiality.json" with { type: "json" };
import { type FilingUnit, outsideWorkingAgeCoverage } from "../../../contracts/household.ts";
import type { JurisdictionInputs } from "../../../contracts/stages.ts";

export const dcBillReason =
  "Enter the actual DC bill after homestead, assessment cap and senior or disability relief (#702). https://github.com/yuorme/tax-visualizer/issues/794";

export function needsDcNetBill(unit: FilingUnit, inputs: JurisdictionInputs) {
  const bill = inputs.annualOwnerTax;
  // §47-863 requires the actual birthday in the property year, independent of the federal January 1 rule.
  if (
    !inputs.dcDisabledOwner &&
    !unit.adults.some(({ age, legallyBlind }) => outsideWorkingAgeCoverage({ age, legallyBlind }))
  )
    return false;
  if (bill.status !== "available") return true;
  if (bill.origin === "Default") return !inputs.seniorLaunchParcel;
  return !inputs.propertyReliefAlreadyIncluded && bill.value > materiality.annualTaxUsd;
}
