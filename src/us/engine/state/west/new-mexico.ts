import materiality from "../../../../../data/us/materiality.json" with { type: "json" };
import { outsideWorkingAgeCoverage } from "../../../contracts/household.ts";
import type { JurisdictionInputs, StateContext } from "../../../contracts/stages.ts";
import type { Covered } from "../../../contracts/values.ts";
import { nmQuarterCounts } from "../../payroll/index.ts";
import { decimalSum } from "../../wage-arithmetic.ts";
import { missingPensionBasis, statewidePitRc } from "../credits/regions/w/common.ts";

type Claim = Pick<StateContext, "filingUnit" | "workers" | "jurisdictionInputs" | "quantities">;

// A small gross bill survives the initial coverage check. Price the actual payment
// on both sides of each whole-dollar rounding step on lines 15 and 18a. The two
// rebates can move together, so neither the largest nor the smallest bill need win.
function propertyPayments({ quantities, filingUnit, jurisdictionInputs: facts }: Claim) {
  const bill = facts.annualOwnerTax;
  if (
    quantities.tenure !== "owner" ||
    bill.status !== "available" ||
    bill.origin !== "User-entered" ||
    !(facts.nmGrossBill || (!facts.propertyReliefAlreadyIncluded && filingUnit.adults.some(outsideWorkingAgeCoverage)))
  )
    return [bill];
  if (bill.value > materiality.annualTaxUsd) return [];
  const values = new Set([bill.value, 0]);
  for (let step = 0.5; step <= bill.value; step++) {
    values.add(step);
    values.add(decimalSum(step, -0.01));
  }
  return Array.from(values, value => ({ ...bill, value }));
}

/** Re-elect for each household trial. A filed trial keeps the supplied federal lines
 * and state base fixed. Only the independent quarter assessment is added afterwards. */
export function priceNmExposure<T>(
  input: Claim,
  baseline: Covered<T>,
  price: (facts: JurisdictionInputs, observe: (total: number) => void) => Covered<T>,
  score: (result: T) => number,
) {
  const { filingUnit: unit, quantities, jurisdictionInputs: facts, workers } = input;
  const { unknown } = nmQuarterCounts({ workers, nmCoveredQuarters: facts.nmCoveredQuarters });
  const payments = propertyPayments(input);
  const county = quantities.tenure === "owner" && unit.nmRebateCounty === undefined;
  const rent =
    quantities.tenure === "renter" &&
    unit.nmPitRcRent === undefined &&
    !facts.westLaunchClaims &&
    quantities.housingSubsidyStatus !== "unsubsidized";
  // Wages are required for PIT-CG. Pension and housing can still move the same return without wages.
  const pension = !facts.ordinaryPrivatePension && unit.adults.some(a => a.annualQualifyingPension && !a.nmPension);
  const combinedPension = pension && (county || rent);
  const combinedCare = (county || rent || pension) && workers.some(w => w.grossAnnualWages > 0);
  if (baseline.status === "incomplete" || (!unknown && payments.length === 1 && !combinedPension && !combinedCare))
    return { baseline };
  const receipts =
    !statewidePitRc(input) && (missingPensionBasis(unit) || unit.nmPitRc?.additionalHouseholdIncome === undefined);
  const trials: NonNullable<JurisdictionInputs["nmPitRcTrial"]>[] = [{ claimCounty: false }];
  // The household observer sees both pension classifications at each care endpoint.
  // A different bill can also move the signed total in either direction.
  if (pension || payments.length > 1) trials.push({ claimCounty: false, minimumCare: true });
  if (county || rent) trials.push({ claimCounty: county, maximumRent: rent });
  // Both omissions affect the same income measure. Eliminate the awards once.
  if (receipts) trials.push({ claimCounty: false, highReceipts: true });

  const signed = (value: T, bill: JurisdictionInputs["annualOwnerTax"]) =>
    decimalSum(score(value), bill.status === "available" ? bill.value : 0);
  let low = signed(baseline.value, facts.annualOwnerTax);
  let high = low;
  const observe = (total: number) => {
    low = Math.min(low, total);
    high = Math.max(high, total);
  };
  const range = () => {
    if (!payments.length) return Infinity;
    for (const annualOwnerTax of payments) {
      for (const nmPitRcTrial of trials) {
        const trial = price({ ...facts, annualOwnerTax, nmPitRcTrial }, observe);
        if (trial.status === "incomplete") return Infinity;
        observe(signed(trial.value, annualOwnerTax));
      }
    }
    return decimalSum(high, -low);
  };
  if (unknown) return { baseline, range };
  // A confirmed assessment stays on the ledger even when other unknowns prevent a total.
  if (range() <= materiality.annualTaxUsd) return { baseline };
  function gap() {
    if (payments.length !== 1)
      return { path: "annualPropertyBill", reason: "Enter the final NM property bill after valuation relief (#794)" };
    if (combinedPension)
      return {
        path: county ? "nmRebateCounty" : "nmPitRcRent",
        reason: `Confirm the PIT-RC ${county ? "rebate county" : "qualifying rent"} or pension classification (#914).`,
      };
    return { path: "nmPitRc.qualifyingCare", reason: "Confirm PIT-CG recipients and eligible days (#669)." };
  }
  return { baseline: { status: "incomplete" as const, gaps: [gap()] } };
}
