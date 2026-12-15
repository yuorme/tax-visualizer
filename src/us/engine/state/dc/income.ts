import type { FilingUnit } from "../../../contracts/household.ts";
import type { JurisdictionInputs } from "../../../contracts/stages.ts";
import type { CoverageGap } from "../../../contracts/values.ts";
import { type Fields, number } from "../../federal/parameters.ts";

export const disabilityGap = {
  path: "dcDisabilityClaimants",
  reason:
    "Confirm the recipients eligible for Schedule I line 7a, including the household income test (https://github.com/yuorme/tax-visualizer/issues/696)",
};

export const pensionGap = {
  path: "annualQualifyingPension",
  reason:
    "Enter each recipient’s DC or federal survivor benefits within taxable pension income, or zero for ordinary income (#702). https://github.com/yuorme/tax-visualizer/issues/696",
};

// Use the same recipient bounds for a filed D-40 and for the household's two-pass election.
export function dcIncomeBounds(unit: FilingUnit, inputs: JurisdictionInputs, params: Fields) {
  const unknownPension =
    !inputs.ordinaryPrivatePension &&
    unit.adults.some(
      a =>
        a.annualQualifyingPension &&
        a.dcGovernmentSurvivorBenefits === undefined &&
        a.age >= number(params, "survivor-minimum-age", "years"),
    );
  const unknownDisability =
    inputs.dcDisabilityClaimants === "unconfirmed" || (inputs.dcDisabledOwner && !inputs.dcDisabilityClaimants);
  const common: JurisdictionInputs = {
    ...inputs,
    ...(unknownPension && { ordinaryPrivatePension: true }),
    ...(unknownDisability && { dcDisabilityClaimants: [] }),
  };
  const variants: { inputs: JurisdictionInputs; gap?: CoverageGap }[] = [{ inputs: common }];
  if (unknownPension) variants.push({ inputs: { ...common, pensionFullyExempt: true }, gap: pensionGap });
  if (unknownDisability)
    variants.push(
      ...variants.map(v => ({
        inputs: { ...v.inputs, dcDisabilityClaimants: unit.adults.map(a => a.id) },
        gap: disabilityGap,
      })),
    );
  return variants;
}
