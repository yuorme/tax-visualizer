import materiality from "../../../../data/us/materiality.json" with { type: "json" };
import type { FilingUnit, UsScenario } from "../../contracts/household.ts";
import type { JurisdictionInputs, WorkerWageBases } from "../../contracts/stages.ts";
import type { Covered } from "../../contracts/values.ts";
import type { FederalData, JurisdictionData } from "../../data/schema.ts";
import { covered, number, positive, program } from "../federal/parameters.ts";
import { missingDisabilityWages } from "../federal/seniors.ts";
import type { HouseholdJurisdictionResult } from "../household.ts";
import {
  missingNyDisability,
  missingNyOverlap,
  missingNyPayments,
  nyBoundedTiming,
  nyUsesTables,
  unresolvedPension,
} from "../state/northeast.ts";
import { maxNyInteriorSteps, nyInteriorWithin } from "../state/ny-tables.ts";
import { decimalSum } from "../wage-arithmetic.ts";

type Adult = FilingUnit["adults"][number];
type Result = Omit<HouseholdJurisdictionResult, "healthCost">;

const questions = {
  annualPropertyBill: "Enter the final property bill after relief",
  nyPension: "Identify the New York pension class",
  nyAfterBirthday: "Enter qualifying payments received after the NY half birthday",
  nyDisabilityPay: "Enter NY disability pay on IT-221 line 1, or zero",
  nyDisabilityLine5: "Enter IT-221 line 5, or zero if ineligible",
  nyDisabilityOverlap: "Enter the IT-221 exclusion also eligible for line 29",
  disabilityLine1h: "Enter disability pay on federal line 1h, or zero",
  disabilityPayrollExempt: "Confirm whether disability pay is exempt from payroll taxes",
};

function retirementAnswers(unit: FilingUnit, inputs: JurisdictionInputs, pensionAge: number, disabilityAge: number) {
  const open = new Set<keyof typeof questions>();
  const recipients = unit.adults.map(a => {
    const person = { ...unit, adults: [a] };
    const unclassified = unresolvedPension(person, inputs, "nyPension");
    const timing = missingNyPayments(person, inputs, pensionAge);
    const line5 = missingNyDisability(person, disabilityAge);
    const overlap = missingNyOverlap(person, disabilityAge, pensionAge);
    const nonexempt = decimalSum(a.annualQualifyingPension ?? 0, -(a.nyExemptPension ?? 0));
    const possible =
      a.age < disabilityAge &&
      (!a.nyPension || unclassified || a.nyPension === "ordinary" || a.nyPension === "ineligible");
    const pay = a.nyDisabilityPay ?? (possible || missingDisabilityWages(a) ? nonexempt : 0);
    const earned = a.disabilityLine1h ?? pay;
    const federal = a.disabilityLine1h === undefined && earned > 0;
    const payroll = earned > 0 && a.disabilityPayrollExempt === undefined;
    if (unclassified) open.add("nyPension");
    if (timing) open.add("nyAfterBirthday");
    if (!unclassified) {
      if (a.nyDisabilityPay === undefined && federal && possible) open.add("nyDisabilityPay");
      if (line5) open.add("nyDisabilityLine5");
      if (overlap) open.add("nyDisabilityOverlap");
      if (federal) open.add("disabilityLine1h");
      if (payroll && !federal) open.add("disabilityPayrollExempt");
    }
    return {
      a,
      line5,
      unclassified,
      nonexempt,
      state: unclassified || timing || line5 || overlap,
      earned,
      federal,
      payroll,
    };
  });
  return { open, recipients };
}

type Recipient = ReturnType<typeof retirementAnswers>["recipients"][number];

type EarnedRows = { start: number; width: number };

function* treatments(recipient: Recipient, other: Recipient | undefined, interior?: EarnedRows) {
  const { a, earned, federal, payroll, unclassified, nonexempt } = recipient;
  function* amounts() {
    if (federal) yield 0;
    yield earned;
    if (!interior || !federal) return;
    // Within a federal EIC row the payroll extrema for a fixed combined
    // amount put one spouse at an endpoint. Include both sides of each step
    // with either spouse there. A personal care limit needs each dollar.
    const { start, width } = interior;
    const values = new Set<number>();
    for (const spouse of other?.federal ? [0, other.earned] : [0]) {
      const offset = Math.floor(decimalSum(start, spouse));
      if (!offset) values.add(1);
      for (let step = width - (offset % width); step <= earned; step += width) {
        values.add(step - 1);
        values.add(step);
      }
    }
    for (const value of values) if (value > 0 && value < earned) yield value;
  }
  for (const amount of amounts()) {
    // The federal return takes line 1h as earned income once. Account for taxable
    // sick pay separately in the worker's FICA bases before pricing the election.
    const adult: Adult = {
      ...a,
      ...(federal && { disabilityLine1h: amount }),
      ...(amount && { disabilityPayrollExempt: true }),
    };
    // A dollar on line 1h cannot also be a fully exempt government pension.
    const exempt =
      unclassified && amount
        ? { ...adult, nyPension: "ordinary" as const, nyExemptPension: decimalSum(nonexempt, -amount) }
        : adult;
    for (const taxable of payroll && amount ? [false, true] : [a.disabilityPayrollExempt === false])
      yield { adult, exempt, wages: taxable ? amount : 0, interior: amount > 0 && amount < earned };
  }
}

function* combinations(recipients: Recipient[], interior?: EarnedRows) {
  for (const first of treatments(recipients[0], recipients[1], interior))
    for (const second of recipients[1] ? treatments(recipients[1], recipients[0], interior) : [undefined]) {
      const pair = second ? [first, second] : [first];
      if (!interior || pair.some(p => p.interior)) yield pair;
    }
}

function* stateReturns(
  data: JurisdictionData,
  unit: FilingUnit,
  compare: boolean,
  facts: JurisdictionInputs,
  common: JurisdictionInputs,
  first: boolean,
  trial: (j: JurisdictionInputs) => Result,
  budget: { left: number },
) {
  if (first || !compare) yield trial(common);
  if (!compare) return;
  const exempt = trial({ ...facts, northeastPensionBound: "exempt" });
  yield exempt;
  const taxable = trial({ ...facts, northeastPensionBound: "taxable" });
  yield taxable;
  if (exempt.incomeTax.status !== "complete" || taxable.incomeTax.status !== "complete") return;
  const exemptBase = exempt.incomeTax.value.stateReturn.bases[0];
  const taxableBase = taxable.incomeTax.value.stateReturn.bases[0];
  const bounded = nyBoundedTiming(data, unit, exempt.incomeTax.value.federal.adjustedGrossIncome);
  const steps = nyInteriorWithin(
    data,
    exemptBase,
    taxableBase,
    !!unit.dependentCare,
    bounded ? budget.left : Infinity,
  );
  if (!steps) {
    yield undefined;
    return;
  }
  if (bounded) budget.left -= steps.length;
  for (const nyTrialSubtraction of steps) yield trial({ ...common, nyTrialSubtraction });
}

// Keep a single signed range across both people, both payroll bases and every
// attainable IT-201 subtraction. Stop once two actual returns exceed the limit.
export function priceNyRetirement(
  scenario: UsScenario,
  data: JurisdictionData,
  federal: FederalData,
  inputs: JurisdictionInputs,
  workers: readonly WorkerWageBases[],
  payrollResolved: () => boolean,
  price: (variant: UsScenario, facts: JurisdictionInputs, workers: readonly WorkerWageBases[]) => Result,
): Covered<Result> | undefined {
  const unit = scenario.filingUnit;
  const bill = inputs.annualOwnerTax;
  const gross =
    scenario.tenure === "owner" &&
    scenario.home === data.jurisdiction &&
    scenario.homeOverrides?.propertyReliefAlreadyIncluded === false &&
    inputs.propertyReliefAlreadyIncluded &&
    bill.status === "available" &&
    bill.origin === "User-entered" &&
    bill.value > 0;
  if (!gross && !unit.adults.some(a => a.annualQualifyingPension)) return;
  const set = data.incomeTax.base;
  const rule = set.status === "available" && set.programs.find(p => p.program === "ny-resident-base-v2");
  if (!rule) return;
  const pensionAge = number(rule.params, "pension-age", "years");
  const disabilityAge = number(rule.params, "disability-age-under", "years");
  const answers = covered(() => retirementAnswers(unit, inputs, pensionAge, disabilityAge));
  if (answers.status === "incomplete") return answers;
  const { open, recipients } = answers.value;
  if (gross) open.add("annualPropertyBill");
  const tables = nyUsesTables(unit, inputs, pensionAge, disabilityAge);
  if (!open.size && !tables) return;
  // “No” does not specify how much sick pay was taxable. Keep the federal
  // coverage check even when blank line 5 would trigger a New York comparison.
  if (
    recipients.some(({ a, line5 }) => line5 && a.disabilityLine1h && a.disabilityPayrollExempt === false) &&
    !payrollResolved()
  )
    return {
      status: "incomplete",
      gaps: [
        {
          path: "disabilityPayrollExempt",
          reason: "The amount of disability pay subject to payroll taxes is missing (#696).",
        },
      ],
    };
  const state = recipients.some(r => r.state);
  const facts: JurisdictionInputs = {
    ...inputs,
    northeastClaimBound: "common",
    ...(tables && { nyPensionTrial: true }),
  };
  const common = { ...facts, ...(open.has("nyPension") && { ordinaryPrivatePension: true }) };
  const budget = { left: maxNyInteriorSteps };
  let baseline: Result | undefined;
  let low = 0,
    high = 0;
  let split = false,
    perDollar = false;
  let rows: EarnedRows | undefined;
  for (const interior of [false, true]) {
    if (interior) {
      if ((!split && !perDollar) || baseline?.incomeTax.status !== "complete") break;
      const width = covered(() =>
        perDollar
          ? 1
          : positive(
              program(federal, "incomeTax", "us-federal-table-layout-v1", unit.filingStatus).params,
              "eitc-table-band-width",
              "USD/year",
            ),
      );
      if (width.status === "incomplete") return width;
      rows = { start: baseline.incomeTax.value.federal.additionalLines.earnedIncome, width: width.value };
    }
    for (const pair of combinations(recipients, rows)) {
      const bases = workers.map(w => {
        const pay = pair.find(p => p.adult.id === w.workerId)?.wages;
        return pay
          ? {
              ...w,
              socialSecurityWages: decimalSum(w.socialSecurityWages, pay),
              medicareWages: decimalSum(w.medicareWages, pay),
            }
          : w;
      });
      for (const annualOwnerTax of gross && bill.status === "available" ? [bill, { ...bill, value: 0 }] : [bill]) {
        const trial = (j: JurisdictionInputs) => {
          const adults = pair.map(p => (j.northeastPensionBound === "exempt" ? p.exempt : p.adult));
          return price({ ...scenario, filingUnit: { ...unit, adults } }, { ...j, annualOwnerTax }, bases);
        };
        for (const result of stateReturns(data, unit, state, facts, common, !baseline, trial, budget)) {
          if (!result)
            return {
              status: "incomplete",
              gaps: [...open].map(path => ({ path, reason: `${questions[path]} (#696)` })),
            };
          if (result.tax.status === "incomplete") return { status: "complete", value: result };
          baseline ??= result;
          // Within an EIC row the earned route for ACTC is flat or linear up
          // to its cap. Payroll can peak just before the next EIC row, the
          // start of the earned route, or a change to the care expense limit.
          if (result.incomeTax.status === "complete" && baseline.incomeTax.status === "complete") {
            const start = baseline.incomeTax.value.federal;
            const end = result.incomeTax.value.federal;
            split ||= start.earnedIncomeCredit !== end.earnedIncomeCredit;
            perDollar ||=
              start.additionalLines.careExpenseBasis !== end.additionalLines.careExpenseBasis ||
              (!start.additionalLines.actcEarnedIncomeRoute &&
                end.additionalChildTaxCredit > start.additionalChildTaxCredit);
          }
          // Cancel unchanged lines before comparing, including at an exact $15 tie.
          const delta = decimalSum(
            ...result.tax.lines.map(l => l.amount ?? 0),
            ...baseline.tax.lines.map(l => -(l.amount ?? 0)),
          );
          low = Math.min(low, delta);
          high = Math.max(high, delta);
          if (decimalSum(high, -low) > materiality.annualTaxUsd)
            return {
              status: "incomplete",
              gaps: [...open].map(path => ({ path, reason: `${questions[path]} (#696)` })),
            };
        }
      }
    }
  }
  if (baseline)
    return {
      status: "complete",
      value: { ...baseline, inputs: { ...inputs, eligibleGeneralSalesTax: baseline.inputs.eligibleGeneralSalesTax } },
    };
}
