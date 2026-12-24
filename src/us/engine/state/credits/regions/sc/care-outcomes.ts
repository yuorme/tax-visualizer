import type { FilingUnit, UsScenario } from "../../../../../contracts/household.ts";
import type { DeductionCandidate, JurisdictionInputs, StateContext } from "../../../../../contracts/stages.ts";
import type { CoverageGap, Covered } from "../../../../../contracts/values.ts";
import type { FederalData } from "../../../../../data/schema.ts";
import { calculateFederal } from "../../../../federal/index.ts";
import { group, number, type Program } from "../../../../federal/parameters.ts";
import type { ScoredElection } from "../../../../household/elections.ts";
import { decimalSum } from "../../../../wage-arithmetic.ts";
import { byStatus } from "../../../base/shared.ts";
import { roundShare } from "../../../federal-deduction/rounding.ts";
import { calculateStateSchedule } from "../../../schedules/index.ts";
import { CoverageError, unmodelled } from "../../shared.ts";
import { additionalAmount } from "./arkansas.ts";
import { allocationCare, recipientQuestion, reimbursedRecipients } from "./arkansas-care.ts";

// Only Arkansas care trials need to carry their extrema through the pension and bill search.
// Each household gets its own accumulator. The ordinary election remains the displayed one.
const arkansasRange = Symbol("Arkansas annual range");
type Range = { low: number; high: number };
type ArkansasInputs = JurisdictionInputs & { [arkansasRange]?: Range };

export function arkansasCarePricing(price: (facts: JurisdictionInputs) => Covered<ScoredElection>) {
  const range = { low: Infinity, high: -Infinity };
  return (facts: JurisdictionInputs) => {
    const trial: ArkansasInputs = { ...facts, [arkansasRange]: range };
    return price(trial);
  };
}

type SplitContext = Omit<StateContext, "elections">;
interface CareElectionInputs extends Omit<SplitContext, "filingUnit"> {
  scenario: UsScenario;
  federalData: FederalData;
  eligibleGeneralSalesTax: DeductionCandidate["eligibleGeneralSalesTax"];
  deductibleRealPropertyTax: DeductionCandidate["deductibleRealPropertyTax"];
  deductibleLocalTax: number;
}

type Price = (
  unit: FilingUnit,
  stateRoutes?: ScoredElection[],
) => {
  winner?: ScoredElection;
  byFederal: Partial<Record<DeductionCandidate["elections"]["federal"], ScoredElection>>;
  gaps: CoverageGap[];
};

function liabilityBeforeCare(
  context: SplitContext,
  route: ScoredElection,
  standard: number,
  additional: Program,
  personalId: string,
) {
  const total = (key: string) => route.stateTaxes.reduce((sum, t) => sum + t.returnLines[key], 0);
  const personal = total(`credit:${personalId}:entitlement`);
  const bases = route.stateReturn.bases;
  if (bases.length === 1) {
    const liability = route.stateTaxes[0].taxBeforeCredits - personal - total(`credit:${additional.id}:entitlement`);
    return () => liability;
  }
  const wages = bases[0].adjustedGrossIncome - bases[0].additions;
  const combined = bases[0].returnLines.combinedAdjustedGrossIncome;
  const deduction = bases[0].returnLines.combinedDeduction;
  // Both MFS columns use the same ordinary schedule and line 36. Cache their net amounts by line 28.
  const cache = new Map<number, number>();
  const template = bases[0];
  const selected = { ...context, elections: route.elections };
  function column(taxable: number) {
    const cached = cache.get(taxable);
    if (cached !== undefined) return cached;
    const schedule = calculateStateSchedule({ ...selected, base: { ...template, taxableIncome: taxable } });
    if (schedule.status === "incomplete") throw new CoverageError(schedule.gaps[0].path, schedule.gaps[0].reason);
    const net =
      schedule.value.taxBeforeCredits -
      additionalAmount({ base: template, schedule: schedule.value }, additional.params);
    cache.set(taxable, net);
    return net;
  }
  return (share: number) => {
    const first = wages + share;
    const second = combined - first;
    const itemized = template.election === "itemized";
    const firstDeduction = itemized ? Math.round((deduction * Math.round((first * 100) / combined)) / 100) : standard;
    const secondDeduction = itemized ? deduction - firstDeduction : standard;
    return column(Math.max(0, first - firstDeduction)) + column(Math.max(0, second - secondDeduction)) - personal;
  };
}

function arkansasAllocationFits(
  inputs: CareElectionInputs,
  filingUnit: FilingUnit,
  routes: readonly ScoredElection[],
  fixedFederal: number,
  addition: number,
  include: (score: number) => boolean,
) {
  const { data, federalData } = inputs;
  const context = { ...inputs, filingUnit };
  const { base, schedule, credits } = data.incomeTax;
  if (base.status !== "available" || schedule.status !== "available" || credits.status !== "available") return false;
  const standardRule = base.programs.find(p =>
    ["ar-deduction-election-care-v1", "ar-resident-base-v2"].includes(p.program),
  );
  // The aggregation below is the AR1000F ledger. New active programs need their own treatment here.
  const supported = [
    ...credits.programs,
    ...(data.housingCredits.status === "available" ? data.housingCredits.programs : []),
  ].every(
    p =>
      unmodelled(p) ||
      ["ar-personal-tax-credit", "ar-additional-low-income-credit", "ar-dependent-care-v1"].includes(p.program),
  );
  const arSchedule = schedule.programs.every(p => p.program === "ar-two-schedules-and-low-income-table");
  const personal = credits.programs.find(p => p.program === "ar-personal-tax-credit");
  const additional = credits.programs.find(p => p.program === "ar-additional-low-income-credit");
  const careRule = credits.programs.find(p => p.program === "ar-dependent-care-v1");
  if (!supported || !standardRule || !arSchedule || !personal || !additional || !careRule || !routes.length)
    return false;
  const standard = byStatus(standardRule.params, "standard-deduction", "married-filing-separately");
  const liabilities = routes.map(r => liabilityBeforeCare(context, r, standard, additional, personal.id));
  const primary = routes[0];
  const care = allocationCare(
    { ...context, base: primary.stateReturn.bases[0], federal: { pass: "final", lines: primary.federal } },
    federalData,
    careRule.params,
  );
  const days = filingUnit.ar2441?.attendance;
  const federalTaxes = new Map<number, number>();
  const federalTax = (paid: number) => {
    const cached = federalTaxes.get(paid);
    if (cached !== undefined) return cached;
    const payment = {
      ...primary.estimatedStateLocalIncomeTaxPaid,
      value: decimalSum(paid, inputs.deductibleLocalTax),
    };
    const federal = calculateFederal({
      scenario: inputs.scenario,
      filingUnit,
      workers: inputs.workers,
      data: federalData,
      candidate: {
        elections: { federal: "itemized-income-tax", state: "standard" },
        eligibleGeneralSalesTax: inputs.eligibleGeneralSalesTax,
        taxablePropertyTaxRecovery: inputs.jurisdictionInputs.mnPriorYearPropertyTaxRefund?.federallyTaxableAmount,
        deductibleRealPropertyTax: inputs.deductibleRealPropertyTax,
        estimatedStateLocalIncomeTaxPaid: { status: "complete", value: payment },
      },
    });
    if (federal.status === "incomplete") throw new CoverageError(federal.gaps[0].path, federal.gaps[0].reason);
    const result = Math.min(fixedFederal, federal.value.netIncomeTax);
    federalTaxes.set(paid, result);
    return result;
  };
  const score = (net: number, refund: number) => {
    const paid = Math.max(0, net + refund);
    return decimalSum(federalTax(paid), paid, -refund);
  };
  try {
    for (let i = 0; i <= addition; i++) {
      // Alternate from the two ends to find material spreads early; visit every integer on success.
      const share = i % 2 ? Math.floor(i / 2) : addition - i / 2;
      const total = care.total(share);
      const refund = care.young && days ? roundShare(total, days.approvedDays, days.approvedDays + days.otherDays) : 0;
      const maximum = care.young && !days ? total : refund;
      let ordinaryScore = Infinity;
      let certifiedScore = Infinity;
      for (const liability of liabilities) {
        const net = liability(share) - total;
        ordinaryScore = Math.min(ordinaryScore, score(net, refund));
        certifiedScore = Math.min(certifiedScore, score(net, maximum));
      }
      if (!include(ordinaryScore) || !include(certifiedScore)) return false;
    }
  } catch (error) {
    if (error instanceof CoverageError) return false;
    throw error;
  }
  return true;
}

export function careElectionOutcome(inputs: CareElectionInputs, price: Price): ScoredElection | undefined {
  const { data } = inputs;
  const unit = inputs.scenario.filingUnit;
  const winner = (unit: FilingUnit) => {
    const run = price(unit);
    return run.gaps.length ? undefined : run.winner;
  };
  const base = data.incomeTax.base;
  const credits = data.incomeTax.credits;
  if (credits.status !== "available") return;
  if (data.jurisdiction === "US-LA") {
    const rule = credits.programs.find(p => p.program === "la-workforce-child-care-v1");
    if (!rule) return;
    const rates = group(rule.params["stars-to-multiplier"], "stars-to-multiplier");
    const highest = Math.max(...Object.keys(rates).map(key => Number(key.slice("stars-".length))));
    const [ordinary, maximum] = [0, highest].map(stars =>
      winner({
        ...unit,
        dependents: unit.dependents.map(child => ({
          ...child,
          laCertifiedCareStars: child.laCertifiedCareStars ?? stars,
        })),
      }),
    );
    if (
      ordinary &&
      maximum &&
      Math.abs(ordinary.score - maximum.score) <= number(rule.params, "missing-facts-tolerance", "USD/year")
    )
      return ordinary;
    return;
  }
  const baseRule =
    base.status === "available" &&
    base.programs.find(p => ["ar-deduction-election-care-v1", "ar-resident-base-v2"].includes(p.program));
  const rule = credits.programs.find(p => p.program === "ar-dependent-care-v1");
  if (!rule || !baseRule) return;
  const excluded = (unit.dependentCare ?? unit.paScheduleDC)?.excludedDependentCareBenefits ?? 0;
  const addition = Math.max(0, excluded - number(baseRule.params, "care-exclusion-limit", "USD/year"));
  const limit = number(rule.params, "missing-facts-tolerance", "USD/year");
  const form = unit.ar2441;
  if (form?.firstSpouseWageAddition !== undefined && form.firstSpouseWageAddition > addition) return;
  const unknownSplit = addition > 0 && unit.adults.length > 1 && form?.firstSpouseWageAddition === undefined;
  const primaryShare = unknownSplit ? addition : form?.firstSpouseWageAddition;
  const young = unit.dependents.some(d => d.age <= number(rule.params, "early-childhood-age-through", "years") + 1);
  const attendances = form?.attendance
    ? [form.attendance]
    : [{ approvedDays: 0, otherDays: 1 }, ...(young ? [{ approvedDays: 1, otherDays: 0 }] : [])];
  // Daily proration moves dollars between refundable and ordinary at a fixed total, so the extrema suffice.
  const facts: ArkansasInputs = inputs.jurisdictionInputs;
  const range = facts[arkansasRange] ?? { low: Infinity, high: -Infinity };
  const bill = facts.annualOwnerTax.status === "available" ? facts.annualOwnerTax.value : 0;
  function include(score: number) {
    const total = decimalSum(score, bill);
    range.low = Math.min(range.low, total);
    range.high = Math.max(range.high, total);
    return decimalSum(range.high, -range.low) <= limit;
  }
  const uncertainRecipients = excluded && unit.dependentCare?.deemedEarningsMonths?.length;
  let common: ScoredElection | undefined;
  for (const reimbursed of uncertainRecipients ? [false, true] : [false]) {
    const trial = { ...unit, [reimbursedRecipients]: reimbursed };
    const withAttendance = (attendance: (typeof attendances)[number]) => ({
      ...trial,
      ar2441: { attendance, firstSpouseWageAddition: primaryShare },
    });
    const routes: ScoredElection[] = [];
    const run = price(withAttendance(attendances[0]), unknownSplit ? routes : undefined);
    if (run.gaps.length || !run.winner || !include(run.winner.score)) return;
    common ??= run.winner;
    if (unknownSplit) {
      const fixedFederal = Math.min(
        run.byFederal.standard?.federal.netIncomeTax ?? Infinity,
        run.byFederal["itemized-sales-tax"]?.federal.netIncomeTax ?? Infinity,
      );
      if (!arkansasAllocationFits(inputs, trial, routes, fixedFederal, addition, include)) return;
    } else if (attendances.length > 1) {
      const certified = winner(withAttendance(attendances[1]));
      if (!certified || !include(certified.score)) return;
    }
  }
  return common;
}

export const isSouthCentralCareGap = (gap: CoverageGap) =>
  gap.reason === recipientQuestion ||
  ["ar2441.firstSpouseWageAddition", "ar2441.attendance", "laCertifiedCareStars"].includes(gap.path);
