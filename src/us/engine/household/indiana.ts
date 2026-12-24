import materiality from "../../../../data/us/materiality.json" with { type: "json" };
import type { FilingUnit, UsScenario } from "../../contracts/household.ts";
import type { WorkerWageBases } from "../../contracts/stages.ts";
import { assumedSeniorResidence } from "../../data/senior-residences.ts";
import { number, type Program } from "../federal/parameters.ts";
import { hasBenefitStatements, missingDisabilityWages } from "../federal/seniors.ts";
import type { HouseholdJurisdictionResult } from "../household.ts";
import { unknownIndianaPension } from "../state/base/regions/mw/indiana.ts";
import { decimalSum } from "../wage-arithmetic.ts";

type Result = Omit<HouseholdJurisdictionResult, "healthCost">;
type Adult = FilingUnit["adults"][number];

function classifications(a: Adult, unknown: boolean): Adult[] {
  const parts = a.inPension === "unclassified" ? undefined : a.inPension;
  const choices: Adult[] = unknown
    ? [
        { ...a, inPension: {} },
        { ...a, inPension: { military: a.annualQualifyingPension } },
      ]
    : [a];
  if (a.disabilityLine1h !== undefined) {
    // No and unanswered both leave the payroll-taxable portion unknown.
    if (a.disabilityLine1h && !a.disabilityPayrollExempt)
      return choices.map(choice => ({ ...choice, disabilityPayrollExempt: true }));
    return choices;
  }
  if (!unknown && !missingDisabilityWages(a)) return choices;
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
  return [
    ...choices.map(choice => ({ ...choice, disabilityLine1h: 0 })),
    {
      ...a,
      ...(unknown && { inPension: { disability: pay } }),
      disabilityLine1h: pay,
      disabilityPayrollExempt: true,
    },
  ];
}

// Vary only payroll bases. The pension is already in AGI, and line 1h supplies
// earned income. A taxable sick-pay trial never becomes the published return.
function payrollTrial(adults: Adult[], original: Adult[], workers: readonly WorkerWageBases[]) {
  let changed = false;
  const wages = workers.map(w => {
    const i = adults.findIndex(a => a.id === w.workerId);
    const a = original[i];
    const pay = adults[i].disabilityLine1h;
    // The trial can be the first evidence of disability in an unclassified pension.
    if (!pay || a.disabilityPayrollExempt) return w;
    changed = true;
    return {
      ...w,
      socialSecurityWages: decimalSum(w.socialSecurityWages, pay),
      medicareWages: decimalSum(w.medicareWages, pay),
    };
  });
  return changed ? wages : undefined;
}

// Federal disability facts follow the worker to every destination. Only Indiana
// combines those bounds with its pension classifications and Lake election.
export function pricePensionBounds(
  scenario: UsScenario,
  destination: UsScenario["home"],
  workers: readonly WorkerWageBases[],
  housing: Program | undefined,
  price: (s: UsScenario, trialWorkers?: WorkerWageBases[], observeNy?: (score: number) => void) => Result,
) {
  const { filingUnit, homeOverrides } = scenario;
  const indiana = destination === "US-IN";
  const ordinary = indiana && assumedSeniorResidence(scenario, destination)?.ordinaryPrivatePension;
  const choices = filingUnit.adults.map(a => classifications(a, indiana && unknownIndianaPension(a, ordinary)));
  const indianaOwner = indiana && scenario.home === destination && scenario.tenure === "owner";
  const owner = indianaOwner ? homeOverrides?.annualPropertyBill : undefined;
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
  const unverified = indianaOwner && owner === undefined && homeOverrides?.inLakeResidentialCreditClaimed;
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
            // Each disability trial has its own payroll and pension extrema.
            // Translate election scores to that trial's signed household total.
            let minScore = Infinity,
              maxScore = -Infinity;
            const observe = (score: number) => {
              minScore = Math.min(minScore, score);
              maxScore = Math.max(maxScore, score);
            };
            const trial = price(variant, wages, destination === "US-NY" ? observe : undefined);
            const cost = trial.tax.netYearlyTax;
            if (cost === null) return;
            const score = trial.incomeTax.status === "complete" ? trial.incomeTax.value.score : 0;
            low = Math.min(low, cost, decimalSum(cost, minScore === Infinity ? 0 : minScore - score));
            high = Math.max(high, cost, decimalSum(cost, maxScore === -Infinity ? 0 : maxScore - score));
            if (decimalSum(high, -low) > materiality.annualTaxUsd) return;
            common ??= trial;
          }
        }
      }
    }
  if (common && gross) common.inputs.propertyReliefAlreadyIncluded = false;
  if (common && lake) delete common.inputs.inLakeResidentialCreditClaimed;
  return common;
}
