import type { UsScenario } from "../../contracts/household.ts";
import type {
  DeductionCandidate,
  ElectionPair,
  FederalCalculator,
  FederalReturnLines,
  StateBaseInput,
  StateContext,
  StateIncomeTax,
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

function stateTaxes(
  input: StateBaseInput,
  candidate: StateBaseCandidate,
  federalData: FederalData,
): Covered<StateIncomeTax[]> {
  const selectedUnits = [];
  for (const base of candidate.bases) {
    const schedule = calculateStateSchedule({ ...input, base });
    if (schedule.status === "incomplete") return schedule;
    selectedUnits.push({ base, schedule: schedule.value });
  }
  const credits = createStateCreditCalculator({ federalData, selectedUnits });
  const taxes = [];
  for (const unit of selectedUnits) {
    const tax = credits({ ...input, ...unit });
    if (tax.status === "incomplete") return tax;
    taxes.push(tax.value);
  }
  return { status: "complete", value: taxes };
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
  for (const route of routes.value) {
    if (
      route.filing === previous.filing &&
      route.bases.length === previous.bases.length &&
      route.bases.every((base, i) => base.unitId === previous.bases[i].unitId)
    )
      return { status: "complete", value: route };
  }
  return { status: "complete", value: undefined };
}

function scoreCandidate(
  first: Extract<StateBaseInput, { pass: "preliminary" }>,
  candidate: StateBaseCandidate,
  federalInput: Omit<Parameters<FederalCalculator>[0], "candidate">,
  deductions: Omit<DeductionCandidate, "estimatedStateLocalIncomeTaxPaid">,
  localIncomeTax: number,
  paymentEvidence: readonly Evidence[],
): Covered<ScoredElection | undefined> {
  const { elections, eligibleGeneralSalesTax } = deductions;
  const federalData = federalInput.data;
  const preliminary = stateTaxes(first, candidate, federalData);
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
    ...federalInput,
    candidate: { ...deductions, estimatedStateLocalIncomeTaxPaid: payment },
  });
  if (federal.status === "incomplete") return federal;
  const subtraction = calculateFederalSubtraction({ ...first, pass: "final", federal: federal.value });
  if (subtraction.status === "incomplete") return subtraction;
  const final: StateBaseInput = {
    ...first,
    pass: "final",
    federal: { pass: "final", lines: federal.value },
    federalTaxSubtraction: subtraction.value,
  };
  const electedPayment =
    elections.federal === "itemized-sales-tax" && eligibleGeneralSalesTax.status === "available"
      ? eligibleGeneralSalesTax.value
      : payment.value.value;
  const route = finalRoute(final, { federalData, itemizedIncomeOrSalesTax: electedPayment }, candidate);
  if (route.status === "incomplete") return route;
  if (!route.value) return { status: "complete", value: undefined };
  const taxes = stateTaxes(final, route.value, federalData);
  if (taxes.status === "incomplete") return taxes;
  const stateNet = taxes.value.reduce((sum, unit) => sum + unit.netIncomeTax, 0);
  return {
    status: "complete",
    value: {
      elections,
      stateReturn: route.value,
      stateTaxes: taxes.value,
      federal: federal.value,
      estimatedStateLocalIncomeTaxPaid: payment.value,
      score: federal.value.netIncomeTax + stateNet + localIncomeTax,
    },
  };
}

function* scorePair(inputs: Inputs, elections: ElectionPair): Generator<Covered<ScoredElection | undefined>> {
  const { scenario, workers, data, quantities, jurisdictionInputs, federalData, eligibleGeneralSalesTax } = inputs;
  const filingUnit = scenario.filingUnit;
  const context = { filingUnit, workers, data, quantities, jurisdictionInputs, elections };
  const federalInput = { filingUnit, workers, scenario, data: federalData };
  const deductions = {
    elections,
    eligibleGeneralSalesTax,
    deductibleRealPropertyTax: jurisdictionInputs.annualOwnerTax,
  };
  const provisional = calculateFederalProvisional({ ...federalInput, candidate: deductions });
  if (provisional.status === "incomplete") {
    yield provisional;
    return;
  }
  const subtraction = calculateFederalSubtraction({ ...context, pass: "preliminary" });
  if (subtraction.status === "incomplete") {
    yield subtraction;
    return;
  }
  const first: StateBaseInput = {
    ...context,
    pass: "preliminary",
    federal: provisional.value,
    federalTaxSubtraction: subtraction.value,
  };
  const itemizedIncomeOrSalesTax =
    elections.federal === "itemized-sales-tax" && eligibleGeneralSalesTax.status === "available"
      ? eligibleGeneralSalesTax.value
      : 0;
  const candidates = stateBaseCandidates(first, { federalData, itemizedIncomeOrSalesTax });
  if (candidates.status === "incomplete") {
    yield candidates;
    return;
  }
  for (const candidate of candidates.value)
    yield scoreCandidate(first, candidate, federalInput, deductions, inputs.localIncomeTax, inputs.paymentEvidence);
}

/** P6a owns deduction legality and the return groups within each deduction pair. Retain its order on a tie. */
export function selectElection(inputs: Inputs): Covered<ScoredElection> {
  let winner: ScoredElection | undefined;
  const gaps = new Map<string, CoverageGap>();
  function record(incomplete: { gaps: CoverageGap[] }) {
    for (const gap of incomplete.gaps) {
      if (gap.path !== "elections.state") gaps.set(JSON.stringify(gap), gap);
    }
  }
  for (const federal of ["standard", "itemized-income-tax", "itemized-sales-tax"] as const) {
    for (const state of ["standard", "itemized", "no-deduction"] as const) {
      for (const result of scorePair(inputs, { federal, state })) {
        if (result.status === "incomplete") record(result);
        else if (result.value && (!winner || result.value.score < winner.score)) winner = result.value;
      }
    }
  }
  if (gaps.size) return { status: "incomplete", gaps: [...gaps.values()] };
  return winner
    ? { status: "complete", value: winner }
    : { status: "incomplete", gaps: [{ path: "elections", reason: "No legal election completed both state passes" }] };
}
