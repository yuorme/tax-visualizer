import materiality from "../../../../data/us/materiality.json" with { type: "json" };
import type { FilingUnit, UsScenario } from "../../contracts/household.ts";
import type { WorkerWageBases } from "../../contracts/stages.ts";
import { assumedSeniorResidence } from "../../data/senior-residences.ts";
import { number, type Program } from "../federal/parameters.ts";
import { hasBenefitStatements } from "../federal/seniors.ts";
import type { HouseholdJurisdictionResult } from "../household.ts";
import { unknownIndianaPension } from "../state/base/regions/mw/indiana.ts";
import { decimalSum } from "../wage-arithmetic.ts";

type Result = Omit<HouseholdJurisdictionResult, "healthCost">;
type Adult = FilingUnit["adults"][number];

function classifications(a: Adult, ordinary?: boolean): Adult[] {
  const unknown = unknownIndianaPension(a, ordinary);
  const parts = a.inPension === "unclassified" ? undefined : a.inPension;
  const choices: Adult[] = unknown
    ? [
        { ...a, inPension: {} },
        { ...a, inPension: { military: a.annualQualifyingPension } },
      ]
    : [a];
  if (!unknown && !parts?.disability) return choices;
  // IT-2440 is capped by week. The federal payment can include the excess,
  // but not amounts already identified as other kinds of retirement income.
  const pay = Math.min(
    a.nyDisabilityPay ?? Infinity,
    decimalSum(
      a.annualQualifyingPension ?? 0,
      -(parts?.military ?? 0),
      -(parts?.railroad ?? 0),
      -(parts?.civil ?? 0),
      -(parts?.survivor ?? 0),
    ),
  );
  if (a.disabilityLine1h === undefined) {
    if (!unknown) choices[0] = { ...a, disabilityLine1h: 0 };
    choices.push({
      ...a,
      inPension: unknown ? { disability: pay } : parts,
      disabilityLine1h: pay,
      disabilityPayrollExempt: true,
    });
  } else if (a.disabilityLine1h && a.disabilityPayrollExempt === undefined) {
    return choices.map(choice => ({ ...choice, disabilityPayrollExempt: true }));
  }
  return choices;
}

// Vary only payroll bases. The pension is already in AGI, and line 1h supplies
// earned income. A taxable sick-pay trial never becomes the published return.
function payrollTrial(adults: Adult[], original: Adult[], workers: readonly WorkerWageBases[]) {
  let changed = false;
  const wages = workers.map(w => {
    const i = adults.findIndex(a => a.id === w.workerId);
    const a = original[i];
    const pay = adults[i].disabilityLine1h;
    if (
      !pay ||
      a.disabilityPayrollExempt ||
      !(a.disabilityLine1h || (a.inPension && a.inPension !== "unclassified" && a.inPension.disability))
    )
      return w;
    changed = true;
    return {
      ...w,
      socialSecurityWages: decimalSum(w.socialSecurityWages, pay),
      medicareWages: decimalSum(w.medicareWages, pay),
    };
  });
  return changed ? wages : undefined;
}

// Price each spouse independently and re-elect both Lake and federal deductions.
export function priceIndianaBounds(
  scenario: UsScenario,
  workers: readonly WorkerWageBases[],
  housing: Program | undefined,
  price: (s: UsScenario, trialWorkers?: WorkerWageBases[]) => Result,
) {
  const { filingUnit, homeOverrides } = scenario;
  const ordinary = assumedSeniorResidence(scenario, "US-IN")?.ordinaryPrivatePension;
  const choices = filingUnit.adults.map(a => classifications(a, ordinary));
  const owner =
    scenario.home === "US-IN" && scenario.tenure === "owner" ? homeOverrides?.annualPropertyBill : undefined;
  const gross = owner && homeOverrides?.propertyReliefAlreadyIncluded === false;
  // The working launch example assumes no disability, including when editing
  // the gross payment. Form 43708 tests the survivor's age on the prior roll.
  const wageExample =
    gross &&
    scenario.seniorResidence &&
    housing?.params["prior-year-survivor-age"] &&
    !hasBenefitStatements(filingUnit) &&
    filingUnit.adults.every(
      a =>
        a.grossAnnualWages &&
        !a.legallyBlind &&
        !a.annualQualifyingPension &&
        a.age - 1 < number(housing.params, "prior-year-survivor-age", "years"),
    );
  const unverified =
    scenario.home === "US-IN" &&
    scenario.tenure === "owner" &&
    owner === undefined &&
    homeOverrides?.inLakeResidentialCreditClaimed;
  const lake = unverified || (owner && homeOverrides?.inLakeResidentialCreditClaimed === undefined);
  if (!gross && !lake && choices.every((list, i) => list.length === 1 && list[0] === filingUnit.adults[i])) return;
  let low = Infinity,
    high = -Infinity;
  let common: Result | undefined;
  for (const first of choices[0])
    for (const second of choices[1] ?? [undefined]) {
      const adults = second ? [first, second] : [first];
      const payroll = payrollTrial(adults, filingUnit.adults, workers);
      for (const bill of gross && !wageExample ? [owner, 0] : [homeOverrides?.annualPropertyBill]) {
        for (const claim of lake ? [false, true] : [homeOverrides?.inLakeResidentialCreditClaimed]) {
          // For a saved Yes with no entered bill, test the same default amount
          // as a qualifying payment. Only the original deduction can be kept.
          const assumed = common?.inputs.annualOwnerTax;
          const payment = unverified && claim && assumed?.status === "available" ? assumed.value : bill;
          const variant = {
            ...scenario,
            filingUnit: { ...filingUnit, adults },
            homeOverrides: !homeOverrides
              ? undefined
              : {
                  ...homeOverrides,
                  annualPropertyBill: payment,
                  ...(gross && { propertyReliefAlreadyIncluded: true }),
                  inLakeResidentialCreditClaimed: claim,
                },
          };
          for (const wages of payroll ? [undefined, payroll] : [undefined]) {
            const trial = price(variant, wages);
            const cost = trial.tax.netYearlyTax;
            if (cost === null) return;
            low = Math.min(low, cost);
            high = Math.max(high, cost);
            if (high - low > materiality.annualTaxUsd) return;
            common ??= trial;
          }
        }
      }
    }
  if (common && gross) common.inputs.propertyReliefAlreadyIncluded = false;
  if (common && lake) delete common.inputs.inLakeResidentialCreditClaimed;
  return common;
}
