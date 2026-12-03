import type { UsScenario } from "../../contracts/household.ts";
import type {
  DeductionCandidate,
  ElectionPair,
  FederalReturnLines,
  StateBaseInput,
  StateContext,
  StateElection,
  StateIncomeTax,
  StateScheduleTax,
  StateTaxBase,
} from "../../contracts/stages.ts";
import type { CoverageGap, Covered, Evidence, ResolvedInput } from "../../contracts/values.ts";
import type { FederalData } from "../../data/schema.ts";
import { calculateFederal, calculateFederalProvisional } from "../federal/index.ts";
import {
  calculateStateBase,
  type StateBaseCandidate,
  type StateBaseOptions,
  stateBaseCandidates,
} from "../state/base/index.ts";
import { createStateCreditCalculator } from "../state/credits/index.ts";
import { calculateFederalSubtraction } from "../state/federal-deduction/index.ts";
import { calculateStateSchedule } from "../state/schedules/index.ts";

interface Inputs extends Omit<StateContext, "elections" | "filingUnit"> {
  scenario: UsScenario;
  federalData: FederalData;
  eligibleGeneralSalesTax: ResolvedInput<"USD/year">;
  localIncomeTax: number;
  paymentEvidence: readonly Evidence[];
}

type EstimatedPayment = Extract<DeductionCandidate["estimatedStateLocalIncomeTaxPaid"], { status: "complete" }>;
export interface ScoredElection {
  elections: ElectionPair;
  stateReturn: StateBaseCandidate;
  stateTaxes: readonly StateIncomeTax[];
  federal: FederalReturnLines;
  estimatedStateLocalIncomeTaxPaid: EstimatedPayment["value"];
  score: number;
}

type SelectedUnit = { base: StateTaxBase; schedule: StateScheduleTax };
function scheduleUnits(input: StateBaseInput, candidate: StateBaseCandidate): Covered<SelectedUnit[]> {
  const units = [];
  for (const base of candidate.bases) {
    const schedule = calculateStateSchedule({ ...input, base });
    if (schedule.status === "incomplete") return schedule;
    units.push({ base, schedule: schedule.value });
  }
  return { status: "complete", value: units };
}

function stateTaxes(
  input: StateBaseInput,
  selectedUnits: SelectedUnit[],
  federalData: FederalData,
): Covered<StateIncomeTax[]> {
  const credits = createStateCreditCalculator({ federalData, selectedUnits });
  const taxes = [];
  for (const unit of selectedUnits) {
    const tax = credits({ ...input, ...unit });
    if (tax.status === "incomplete") return tax;
    taxes.push(tax.value);
  }
  return { status: "complete", value: taxes };
}

type FirstPass = Extract<StateBaseInput, { pass: "preliminary" }>;
interface PreliminaryRoute {
  first: FirstPass;
  candidate: StateBaseCandidate;
  units: SelectedUnit[];
}

/** DC household refunds and MS's verified-zero credits are invariant across spouse allocations.
 * Within a split group the lowest schedule subtotal therefore also has the lowest preliminary net tax. */
function* preliminaryRoutes(
  inputs: Inputs,
  first: FirstPass,
  candidates: Iterable<StateBaseCandidate>,
): Generator<Covered<PreliminaryRoute>> {
  const incomeElection = first.elections.federal === "itemized-income-tax";
  const distinctPayments = new Map<number, PreliminaryRoute>();
  // A changing federal section 68 reduction can change DC's final deduction pool.
  const stableSplit =
    first.data.jurisdiction === "US-MS" ||
    (first.data.jurisdiction === "US-DC" &&
      (!incomeElection || first.federal.linesBeforeIncomeTaxSalt.additionalLines.section68Reduction === 0));
  let bestSplit: PreliminaryRoute | undefined;
  let lowestSubtotal = Infinity;
  for (const candidate of candidates) {
    const units = scheduleUnits(first, candidate);
    if (units.status === "incomplete") {
      yield units;
      return;
    }
    const route = { first, candidate, units: units.value };
    if (candidate.filing !== "separate-on-one-return" || !stableSplit) {
      yield { status: "complete", value: route };
      continue;
    }
    const subtotal = units.value.reduce((sum, unit) => sum + unit.schedule.taxBeforeCredits, 0);
    if (incomeElection && !distinctPayments.has(subtotal)) distinctPayments.set(subtotal, route);
    if (subtotal < lowestSubtotal) {
      lowestSubtotal = subtotal;
      bestSplit = route;
    }
  }
  // A dollar of extra SALT can cross a federal tax-table row. Price one representative of
  // each distinct liability when it feeds P5. Stable splits have identical state tax in both passes.
  if (distinctPayments.size > 1) {
    let lowestScore = Infinity;
    for (const route of distinctPayments.values()) {
      const priced = priceRoute(inputs, route);
      if (priced.status === "incomplete") {
        yield priced;
        return;
      }
      const score = priced.value.federal.netIncomeTax + priced.value.preliminaryStateTax;
      if (score < lowestScore) {
        lowestScore = score;
        bestSplit = route;
      }
    }
  }
  if (bestSplit) yield { status: "complete", value: bestSplit };
}

function finalRoute(
  input: StateBaseInput,
  options: StateBaseOptions,
  previous: StateBaseCandidate,
): Covered<StateBaseCandidate | undefined> {
  // Calculation J enumerates every whole-dollar share. Replay the first spouse's election directly,
  // assigning the remaining final deduction to the second spouse, without scanning all earlier shares.
  if (input.data.jurisdiction === "US-DC" && previous.filing === "separate-on-one-return") {
    const split = { ...options, filing: previous.filing };
    const bases = calculateStateBase(input, split);
    if (bases.status === "incomplete") return bases;
    const first = previous.bases[0].deduction;
    const remainder = bases.value.reduce((sum, b) => sum + b.deduction, 0) - first;
    if (remainder < 0) return { status: "complete", value: undefined };
    const allocated = calculateStateBase(input, { ...split, deductionAllocation: [first, remainder] });
    return allocated.status === "complete"
      ? { status: "complete", value: { filing: previous.filing, bases: allocated.value } }
      : allocated;
  }
  const routes = stateBaseCandidates(input, options);
  if (routes.status === "incomplete") return routes;
  const msSplit = input.data.jurisdiction === "US-MS" && previous.filing === "separate-on-one-return";
  for (const route of routes.value) {
    if (
      route.filing === previous.filing &&
      route.bases.length === previous.bases.length &&
      route.bases.every((base, i) => {
        const prior = previous.bases[i];
        return (
          base.unitId === prior.unitId &&
          (!msSplit || (base.deduction === prior.deduction && base.exemptions === prior.exemptions))
        );
      })
    )
      return { status: "complete", value: route };
  }
  return { status: "complete", value: undefined };
}

function priceRoute(
  inputs: Inputs,
  { first, units }: PreliminaryRoute,
): Covered<{
  federal: FederalReturnLines;
  payment: EstimatedPayment;
  preliminaryStateTax: number;
}> {
  const { federalData, scenario, eligibleGeneralSalesTax, localIncomeTax, paymentEvidence } = inputs;
  const preliminary = stateTaxes(first, units, federalData);
  if (preliminary.status === "incomplete") return preliminary;
  const preliminaryStateTax = preliminary.value.reduce((sum, unit) => sum + unit.netIncomeTax, 0);
  const payment: EstimatedPayment = {
    status: "complete",
    value: {
      value: Math.max(0, preliminaryStateTax) + localIncomeTax,
      unit: "USD/year",
      estimated: true,
      method: "preliminary-liabilities-federal-subtraction-disabled",
      evidence: paymentEvidence,
    },
  };
  const federal = calculateFederal({
    scenario,
    data: federalData,
    filingUnit: first.filingUnit,
    workers: first.workers,
    candidate: {
      elections: first.elections,
      eligibleGeneralSalesTax,
      deductibleRealPropertyTax: first.jurisdictionInputs.annualOwnerTax,
      estimatedStateLocalIncomeTaxPaid: payment,
    },
  });
  return federal.status === "complete"
    ? { status: "complete", value: { federal: federal.value, payment, preliminaryStateTax } }
    : federal;
}

function* finishRoute(
  inputs: Inputs,
  preliminary: PreliminaryRoute,
  deferred: readonly StateElection[],
): Generator<Covered<ScoredElection>> {
  const { federalData, eligibleGeneralSalesTax, localIncomeTax } = inputs;
  const { first, candidate } = preliminary;
  const priced = priceRoute(inputs, preliminary);
  if (priced.status === "incomplete") {
    yield priced;
    return;
  }
  const { federal, payment } = priced.value;
  const itemizedIncomeOrSalesTax =
    first.elections.federal === "itemized-sales-tax" && eligibleGeneralSalesTax.status === "available"
      ? eligibleGeneralSalesTax.value
      : payment.value.value;
  for (const state of [first.elections.state, ...deferred]) {
    const elections = { ...first.elections, state };
    const subtraction = calculateFederalSubtraction({ ...first, elections, pass: "final", federal });
    if (subtraction.status === "incomplete") {
      yield subtraction;
      continue;
    }
    const final: StateBaseInput = {
      ...first,
      elections,
      pass: "final",
      federal: { pass: "final", lines: federal },
      federalTaxSubtraction: subtraction.value,
    };
    const route = finalRoute(final, { federalData, itemizedIncomeOrSalesTax }, candidate);
    if (route.status === "incomplete") {
      yield route;
      continue;
    }
    if (!route.value) continue;
    const selected = scheduleUnits(final, route.value);
    if (selected.status === "incomplete") {
      yield selected;
      continue;
    }
    const taxes = stateTaxes(final, selected.value, federalData);
    if (taxes.status === "incomplete") {
      yield taxes;
      continue;
    }
    const stateNet = taxes.value.reduce((sum, unit) => sum + unit.netIncomeTax, 0);
    yield {
      status: "complete",
      value: {
        elections,
        stateReturn: route.value,
        stateTaxes: taxes.value,
        federal,
        estimatedStateLocalIncomeTaxPaid: payment.value,
        score: federal.netIncomeTax + stateNet + localIncomeTax,
      },
    };
  }
}

function* scoreFederal(inputs: Inputs, federal: ElectionPair["federal"]): Generator<Covered<ScoredElection>> {
  const { scenario, workers, data, quantities, jurisdictionInputs, federalData, eligibleGeneralSalesTax } = inputs;
  const filingUnit = scenario.filingUnit;
  const context = { filingUnit, workers, data, quantities, jurisdictionInputs };
  const groups: { first: FirstPass; candidates: Iterable<StateBaseCandidate> }[] = [];
  const deferred: StateElection[] = [];
  const itemizedIncomeOrSalesTax =
    federal === "itemized-sales-tax" && eligibleGeneralSalesTax.status === "available"
      ? eligibleGeneralSalesTax.value
      : 0;
  for (const state of ["standard", "itemized", "no-deduction"] as const) {
    const elections = { federal, state };
    const provisional = calculateFederalProvisional({
      filingUnit,
      workers,
      scenario,
      data: federalData,
      candidate: {
        elections,
        eligibleGeneralSalesTax,
        deductibleRealPropertyTax: jurisdictionInputs.annualOwnerTax,
      },
    });
    if (provisional.status === "incomplete") {
      yield provisional;
      return;
    }
    const subtraction = calculateFederalSubtraction({ ...context, elections, pass: "preliminary" });
    if (subtraction.status === "incomplete") {
      yield subtraction;
      return;
    }
    const first: FirstPass = {
      ...context,
      elections,
      pass: "preliminary",
      federal: provisional.value,
      federalTaxSubtraction: subtraction.value,
    };
    const result = stateBaseCandidates(first, { federalData, itemizedIncomeOrSalesTax });
    if (result.status === "complete") groups.push({ first, candidates: result.value });
    else if (result.gaps.every(gap => gap.path === "elections.state")) deferred.push(state);
    else {
      yield result;
      return;
    }
  }
  // A legally available preliminary election owns its payment. Only an election lacking a legal
  // first pass needs another route's estimate. Final P6a determines eligibility with the fixed payment.
  for (const { first, candidates } of groups) {
    for (const route of preliminaryRoutes(inputs, first, candidates)) {
      if (route.status === "incomplete") yield route;
      else yield* finishRoute(inputs, route.value, deferred);
    }
  }
}

export function selectElection(inputs: Inputs): Covered<ScoredElection> {
  let winner: ScoredElection | undefined;
  const gaps = new Map<string, CoverageGap>();
  for (const federal of ["standard", "itemized-income-tax", "itemized-sales-tax"] as const) {
    for (const result of scoreFederal(inputs, federal)) {
      if (result.status === "incomplete") {
        for (const gap of result.gaps) if (gap.path !== "elections.state") gaps.set(JSON.stringify(gap), gap);
      } else if (!winner || result.value.score < winner.score) winner = result.value;
    }
  }
  if (gaps.size) return { status: "incomplete", gaps: [...gaps.values()] };
  return winner
    ? { status: "complete", value: winner }
    : { status: "incomplete", gaps: [{ path: "elections", reason: "No legal election completed both state passes" }] };
}
