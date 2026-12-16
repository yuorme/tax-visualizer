import materiality from "../../../../data/us/materiality.json" with { type: "json" };
import { outsideWorkingAgeCoverage, type UsScenario } from "../../contracts/household.ts";
import { assumedSeniorResidence } from "../../data/senior-residences.ts";
import type { HouseholdJurisdictionResult } from "../household.ts";
import { unknownIndianaPension } from "../state/base/regions/mw/indiana.ts";

type Result = Omit<HouseholdJurisdictionResult, "healthCost">;

// Run both household elections again, including the county payment and the choice
// of Lake credit vs deduction. A pension classification never changes federal AGI.
export function priceIndianaBounds(scenario: UsScenario, price: (s: UsScenario) => Result) {
  const { filingUnit, homeOverrides } = scenario;
  const ordinary = assumedSeniorResidence(scenario, "US-IN")?.ordinaryPrivatePension;
  const unknown = (adult: UsScenario["filingUnit"]["adults"][number]) => unknownIndianaPension(adult, ordinary);
  const missing = filingUnit.adults.some(unknown);
  const gross =
    scenario.home === "US-IN" &&
    scenario.tenure === "owner" &&
    homeOverrides?.propertyReliefAlreadyIncluded === false &&
    filingUnit.adults.some(({ age, legallyBlind }) => outsideWorkingAgeCoverage({ age, legallyBlind }))
      ? homeOverrides.annualPropertyBill
      : undefined;
  if (!missing && !gross) return;
  const costs: number[] = [];
  let common: Result | undefined;
  for (const exempt of missing ? [false, true] : [false]) {
    const adults = filingUnit.adults.map(a =>
      unknown(a) ? { ...a, inPension: exempt ? { military: a.annualQualifyingPension } : {} } : a,
    );
    for (const bill of gross ? [gross, 0] : [undefined]) {
      const trial = price({
        ...scenario,
        filingUnit: { ...filingUnit, adults },
        homeOverrides:
          bill === undefined || !homeOverrides
            ? homeOverrides
            : { ...homeOverrides, annualPropertyBill: bill, propertyReliefAlreadyIncluded: true },
      });
      if (trial.tax.netYearlyTax === null) return;
      costs.push(trial.tax.netYearlyTax);
      common ??= trial;
    }
  }
  // Otherwise leave the payment unresolved so the ledger excludes uncertain lines.
  if (common && Math.max(...costs) - Math.min(...costs) <= materiality.annualTaxUsd) {
    if (gross) common.inputs.propertyReliefAlreadyIncluded = false;
    return common;
  }
}
