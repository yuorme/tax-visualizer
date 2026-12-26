import materiality from "../../../../data/us/materiality.json" with { type: "json" };
import type { UsScenario } from "../../contracts/household.ts";
import type {
  DeductionCandidate,
  ElectionPair,
  FederalReturnLines,
  StateBaseInput,
  StateContext,
  StateElection,
  StateIncomeTax,
  StateScheduleCalculator,
  StateScheduleTax,
  StateTaxBase,
} from "../../contracts/stages.ts";
import type { CoverageGap, Covered, Evidence, FilingStatus, ResolvedInput } from "../../contracts/values.ts";
import type { FederalData } from "../../data/schema.ts";
import { dcElectionRange } from "../defaults/resolve.ts";
import { careEarnings, careExpenseLimit, deemedCareAdults, section21Expenses } from "../federal/care.ts";
import { calculateFederal, calculateFederalProvisional } from "../federal/index.ts";
import { CoverageError, covered, group, number, positive, program, rows } from "../federal/parameters.ts";
import type { NontaxableBenefitBound } from "../federal/seniors.ts";
import { calculateEmployeePayroll } from "../payroll/index.ts";
import {
  calculateStateBase,
  type StateBaseCandidate,
  type StateBaseOptions,
  stateBaseCandidates,
} from "../state/base/index.ts";
import { indianaIncomeTaxPayment } from "../state/base/regions/mw/indiana.ts";
import { njCareComparison } from "../state/base/regions/ne/new-jersey-care.ts";
import {
  mississippiNewbornResidenceGap,
  mississippiNewbornResidenceMateriality,
} from "../state/base/regions/sc/other-bases.ts";
import { repaymentDeductionGap } from "../state/base/repayments.ts";
import { dcHouseholdElection } from "../state/credits/dc.ts";
import {
  type CreditRegistry,
  createStateCreditCalculator,
  propertyTaxForDeductions,
  stateCreditRegistry,
} from "../state/credits/index.ts";
import { ndMarriageGap, ndMarriageWorksheet, ndMarriageWorksheetV2 } from "../state/credits/regions/mw/worksheets.ts";
import { maineProviderTrials } from "../state/credits/regions/ne/maine-care.ts";
import { marylandLocalTaxes } from "../state/credits/regions/sa/maryland-local.ts";
import { careElectionOutcome, isSouthCentralCareGap } from "../state/credits/regions/sc/care-outcomes.ts";
import { calculateFederalSubtraction } from "../state/federal-deduction/index.ts";
import { apportionLocalIncomeTax } from "../state/local-income.ts";
import { invariantAcrossNdPensionClassifications, ndPensionClassification } from "../state/north-dakota-pension.ts";
import { calculateStateSchedule } from "../state/schedules/index.ts";
import { decimalSum } from "../wage-arithmetic.ts";
import { splitSchedule } from "./dc-schedule.ts";
import { type IowaLocalTax, iowaSurtax } from "./iowa-surtax.ts";
import { isSplitCandidates, type SplitCandidates } from "./split-candidates.ts";
import { columnScheduleTax, SplitRecord } from "./split-scan.ts";

interface Inputs extends Omit<StateContext, "elections" | "filingUnit"> {
  /** Include losing routes when checking whether a missing answer can change local taxes. */
  observeRoute?: (election: ScoredElection) => void;
  scenario: UsScenario;
  federalData: FederalData;
  eligibleGeneralSalesTax: ResolvedInput<"USD/year">;
  localIncomeTax: number;
  paymentEvidence: readonly Evidence[];
}

interface ElectionInputs extends Inputs {
  creditRegistry?: CreditRegistry;
  nontaxableBenefitBound?: NontaxableBenefitBound;
  iowaLocal?: ReturnType<typeof iowaSurtax>;
  deductibleLocalTax: number;
  deductibleRealPropertyTax: DeductionCandidate["deductibleRealPropertyTax"];
  mississippiNewbornFullYear?: boolean;
  applyStateRepayment?: boolean;
}

type EstimatedPayment = Extract<DeductionCandidate["estimatedStateLocalIncomeTaxPaid"], { status: "complete" }>;
export interface ScoredElection {
  elections: ElectionPair;
  stateReturn: StateBaseCandidate;
  stateTaxes: readonly StateIncomeTax[];
  federal: FederalReturnLines;
  estimatedStateLocalIncomeTaxPaid: EstimatedPayment["value"];
  /** Oregon Schedule OR-A line 5 input before the sales-tax election. */
  preliminaryLocalPayment?: number;
  score: number;
  /** With unresolved care months, score is the highest winning total for this pension trial. */
  careMinimum?: number;
  iowaLocalTax?: IowaLocalTax;
}

type SelectedUnit = { base: StateTaxBase; schedule: StateScheduleTax };
function scheduleUnits(
  input: StateBaseInput,
  candidate: StateBaseCandidate,
  calculate: StateScheduleCalculator = calculateStateSchedule,
): Covered<SelectedUnit[]> {
  const units = [];
  for (const base of candidate.bases) {
    const schedule = calculate({ ...input, base });
    if (schedule.status === "incomplete") return schedule;
    units.push({ base, schedule: schedule.value });
  }
  return { status: "complete", value: units };
}

function stateTaxes(
  input: StateBaseInput,
  selectedUnits: SelectedUnit[],
  federalData: FederalData,
  registry?: CreditRegistry,
): Covered<StateIncomeTax[]> {
  const credits = createStateCreditCalculator({ federalData, selectedUnits, registry });
  const taxes = [];
  for (const unit of selectedUnits) {
    const tax = credits({ ...input, ...unit });
    if (tax.status === "incomplete") return tax;
    if (input.data.jurisdiction === "US-MD") {
      const local = covered(() => marylandLocalTaxes({ ...input, ...unit }, federalData, tax.value));
      if (local.status === "incomplete") return local;
      taxes.push(local.value);
    } else taxes.push(tax.value);
  }
  return { status: "complete", value: taxes };
}

type FirstPass = Extract<StateBaseInput, { pass: "preliminary" }>;
interface PreliminaryRoute {
  first: FirstPass;
  candidate: StateBaseCandidate;
  units: SelectedUnit[];
}

/** A split costing d more can save at most rate * (d + row width) + one dollar of lookup rounding.
 * Only use this bound within a covered table band and bracket. Across boundaries, price every distinct payment. */
function splitPriceWindow(data: FederalData, status: FilingStatus, low: number, high: number): number {
  const window = covered(() => {
    const layout = program(data, "incomeTax", "us-federal-table-layout-v1", status).params;
    const ceiling = number(layout, "regular-tax-table-income-ceiling-exclusive", "USD/year");
    let width = 0;
    if (low < ceiling) {
      if (high >= ceiling) return Infinity;
      const lowRows = rows(layout["regular-tax-table-low-rows"], "regular-tax-table-low-rows");
      if (lowRows.some(row => low < number(row, "income-through-exclusive", "USD/year"))) return Infinity;
      const bands = rows(layout["regular-tax-table-bands"], "regular-tax-table-bands").filter(
        row =>
          high >= number(row, "income-from", "USD/year") && low < number(row, "income-through-exclusive", "USD/year"),
      );
      if (
        bands.length !== 1 ||
        low < number(bands[0], "income-from", "USD/year") ||
        high >= number(bands[0], "income-through-exclusive", "USD/year")
      )
        return Infinity;
      width = positive(bands[0], "band-width", "USD/year");
    }
    const ordinary = program(data, "incomeTax", "us-federal-ordinary-income-v1", status).params;
    const schedule = group(group(ordinary.schedules, "schedules")[status], status);
    const brackets = rows(schedule.brackets, "brackets");
    for (const bracket of brackets) {
      const start = number(bracket, "income-from", "USD/year");
      if (start > low - width / 2 && start <= high + width / 2) return Infinity;
    }
    const rate = Math.max(...brackets.map(bracket => number(bracket, "rate", "fraction")));
    return rate >= 1 ? Infinity : (rate * width + (width ? 1 : 0)) / (1 - rate);
  });
  // Optional pricing metadata must neither create a gap nor hide one on a return P5 actually needs.
  return window.status === "complete" ? window.value : Infinity;
}

/**
 * Record every split as the candidate loop would, pricing each column with columnScheduleTax, then build and
 * price with P6b only the splits the record keeps. Returns undefined, so the caller prices every split, when a
 * column's schedule is outside the fast path or a kept split's P6b subtotal differs from the scan's.
 */
function scanSplits(
  first: FirstPass,
  splits: SplitCandidates,
  calculate: StateScheduleCalculator,
  incomeElection: boolean,
  subtotalOf: (units: readonly SelectedUnit[]) => number,
): SplitRecord<PreliminaryRoute> | undefined {
  if (!splits.count) return new SplitRecord(incomeElection);
  const template = splits.candidate(0).bases;
  const columns = template.map(base => columnScheduleTax(first, base));
  if (!columns.every(column => column !== undefined)) return undefined;
  const taxable = template.map(() => 0);
  const scanned = new SplitRecord<number>(incomeElection);
  const subtotals: number[] = [];
  for (let k = 0; k < splits.count; k++) {
    splits.taxable(k, taxable);
    let subtotal = 0;
    for (let i = 0; i < columns.length; i++) {
      const tax = columns[i](taxable[i]);
      if (tax === undefined) return undefined;
      subtotal += tax;
    }
    subtotals[k] = subtotal;
    scanned.add(subtotal, k);
  }
  const routes = new Map<number, PreliminaryRoute>();
  const route = (k: number | undefined): PreliminaryRoute | undefined | false => {
    if (k === undefined) return undefined;
    const known = routes.get(k);
    if (known) return known;
    const candidate = splits.candidate(k);
    const units = scheduleUnits(first, candidate, calculate);
    if (units.status === "incomplete" || subtotalOf(units.value) !== subtotals[k]) return false;
    const built = { first, candidate, units: units.value };
    routes.set(k, built);
    return built;
  };
  const record = new SplitRecord<PreliminaryRoute>(incomeElection);
  for (const [subtotal, k] of scanned.payments) {
    const built = route(k);
    if (!built) return undefined;
    record.payments.set(subtotal, built);
  }
  const best = route(scanned.best);
  const largest = route(scanned.largest);
  if (best === false || largest === false) return undefined;
  record.best = best;
  record.largest = largest;
  record.lowest = scanned.lowest;
  record.highest = scanned.highest;
  return record;
}

/** DC household refunds and MS's verified-zero credits are invariant across spouse allocations.
 * DC's nonrefundable credits currently default to zero. Revisit this shortcut when dependent care can offset unit 0. */
function* preliminaryRoutes(
  inputs: ElectionInputs,
  first: FirstPass,
  candidates: Iterable<StateBaseCandidate>,
): Generator<Covered<PreliminaryRoute>> {
  const incomeElection = first.elections.federal === "itemized-income-tax";
  // A changing federal section 68 reduction can change DC's final deduction pool.
  const stableSplit =
    first.data.jurisdiction === "US-MS" ||
    (first.data.jurisdiction === "US-DC" &&
      (!incomeElection || first.federal.linesBeforeIncomeTaxSalt.additionalLines.section68Reduction === 0));
  const calculate = splitSchedule(first);
  const subtotalOf = (units: readonly SelectedUnit[]) =>
    units.reduce((sum, unit) => sum + unit.schedule.taxBeforeCredits, 0);
  // Leading candidates are other arrangements; every split comes from the index.
  const indexed =
    stableSplit &&
    isSplitCandidates(candidates) &&
    candidates.leading.every(candidate => candidate.filing !== "separate-on-one-return")
      ? candidates
      : undefined;
  let record = new SplitRecord<PreliminaryRoute>(incomeElection);
  for (const candidate of indexed ? indexed.leading : candidates) {
    const units = scheduleUnits(first, candidate, calculate);
    if (units.status === "incomplete") {
      yield units;
      return;
    }
    const route = { first, candidate, units: units.value };
    if (candidate.filing !== "separate-on-one-return" || !stableSplit) {
      yield { status: "complete", value: route };
      continue;
    }
    record.add(subtotalOf(units.value), route);
  }
  if (indexed) {
    const scanned = scanSplits(first, indexed, calculate, incomeElection, subtotalOf);
    if (scanned) record = scanned;
    else {
      // Price every split as P6b would when the fast scan cannot match it.
      for (let k = 0; k < indexed.count; k++) {
        const candidate = indexed.candidate(k);
        const units = scheduleUnits(first, candidate, calculate);
        if (units.status === "incomplete") {
          yield units;
          return;
        }
        record.add(subtotalOf(units.value), { first, candidate, units: units.value });
      }
    }
  }
  const { payments: distinctPayments, largest, lowest: lowestSubtotal } = record;
  let bestSplit = record.best;
  // The largest payment gives the lowest taxable income and exercises any conditional refundable-credit
  // payroll lookup. Between it and the provisional return, SALT cannot reduce taxable income by more than d.
  if (distinctPayments.size > 1 && largest) {
    const endpoint = priceRoute(inputs, largest);
    if (endpoint.status === "incomplete") {
      yield endpoint;
      return;
    }
    const window = splitPriceWindow(
      inputs.federalData,
      first.filingUnit.filingStatus,
      endpoint.value.federal.taxableIncome,
      first.federal.linesBeforeIncomeTaxSalt.taxableIncome,
    );
    let lowestScore = Infinity;
    // Preserve the first allocation on ties, including ties between different payments.
    for (const [subtotal, route] of distinctPayments) {
      if (subtotal - lowestSubtotal > window) continue;
      const priced = route === largest ? endpoint : priceRoute(inputs, route);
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
          base.returnLines.arWaived === prior.returnLines.arWaived &&
          base.returnLines.arRegularTable === prior.returnLines.arRegularTable &&
          (!msSplit || (base.deduction === prior.deduction && base.exemptions === prior.exemptions))
        );
      })
    )
      return { status: "complete", value: route };
  }
  return { status: "complete", value: undefined };
}

// Schedule A line 5a names the disability, unemployment and WA supplemental funds.
// Rev. Rul. 2025-4 covers employee payments to state PFML plans. See docs/verification/2026/us/p545.md.
// Minnesota also needs its fund ID because its capped-wage formula can serve other purposes.
const deductibleStatePlans: Partial<Record<StateContext["data"]["jurisdiction"], readonly string[]>> = {
  "US-AK": ["ak-unemployment-employee"],
  "US-CA": ["ca-state-disability"],
  "US-CO": ["co-famli"],
  "US-CT": ["ct-paid-leave"],
  "US-DE": ["de-full-coverage-state-plan-v1"],
  "US-MA": ["ma-pfml-family", "ma-pfml-medical"],
  "US-ME": ["me-pfml"],
  "US-MN": ["mn-paid-leave"],
  "US-NJ": ["nj-family-leave", "nj-temporary-disability", "nj-unemployment"],
  "US-NY": ["ny-paid-family-leave", "ny-disability"],
  "US-OR": ["or-paid-family-medical-leave", "or-statewide-transit"],
  "US-PA": ["pa-employee-unemployment"],
  "US-RI": ["ri-tdi-tci"],
  "US-WA": ["wa-paid-family-medical-leave", "wa-workers-compensation-employee"],
};

function estimatedPayment(
  inputs: ElectionInputs,
  first: FirstPass,
  incomeTaxPaid: number,
): Covered<EstimatedPayment["value"]> {
  return covered(() => {
    const actual = inputs.jurisdictionInputs.dcIncomeTaxPaid;
    if (first.data.jurisdiction === "US-DC" && actual !== undefined)
      return { value: actual, unit: "USD/year", estimated: false, method: "actual-dc-payment", evidence: [] };
    let value = incomeTaxPaid;
    let evidence = inputs.paymentEvidence;
    const required = deductibleStatePlans[first.data.jurisdiction];
    if (first.elections.federal === "itemized-income-tax" && required) {
      const set = first.data.employeePayroll;
      if (set.status === "missing") throw new CoverageError("employeePayroll", set.reason);
      if (set.status === "inapplicable") evidence = [...evidence, set.evidence];
      if (set.status === "available") {
        const programs = required.flatMap(name => {
          const periods = set.programs.filter(p =>
            name === "mn-paid-leave"
              ? p.id === name && p.program === "capped-worker-wage-contribution"
              : p.program === name,
          );
          if (!periods.length) throw new CoverageError(name, "Missing state-plan contribution");
          if (name !== "wa-workers-compensation-employee") return periods;
          // Price just the supplemental fund with payroll's normal hours, active-worker and coverage rules.
          return periods.map(p => {
            const key = "supplemental-pension-hourly-rate";
            number(p.params, key, "USD");
            return { ...p, params: { ...p.params, "employee-hourly-amount": p.params[key] } };
          });
        });
        const lines = calculateEmployeePayroll({
          filingUnit: first.data.jurisdiction === "US-NJ" ? inputs.scenario.filingUnit : first.filingUnit,
          workers: first.workers,
          federal: inputs.federalData,
          mnPaidLeaveWithheld: inputs.jurisdictionInputs.mnPaidLeaveWithheld,
          jurisdiction: { ...first.data, employeePayroll: { ...set, programs } },
        });
        for (const line of lines) {
          if (line.status === "missing") throw new CoverageError(line.id, line.reason);
          const pickup = line.id === "mn-paid-leave" ? inputs.jurisdictionInputs.mnPaidLeaveEmployerPickup : undefined;
          value = decimalSum(value, line.amount ?? 0, pickup ?? 0);
          evidence = [...evidence, ...line.evidence];
        }
      }
    }
    return {
      value,
      unit: "USD/year",
      estimated: true,
      method: "preliminary-liabilities-federal-subtraction-disabled",
      evidence,
    };
  });
}

function localTotal(taxes: readonly StateIncomeTax[], fallback: number) {
  const lines = taxes[0].returnLines;
  return lines.countyIncomeTax === undefined ? fallback : lines.countyIncomeTax + lines.cityIncomeTax;
}

// Schedule A line 5a estimates ordinary withholding. Refundable credits still count in the signed score.
function beforeRefunds(taxes: readonly StateIncomeTax[]) {
  return taxes.reduce((sum, unit) => {
    const applied = unit.nonrefundableCredits.reduce((used, credit) => used + credit.amount, 0);
    // Each return's ledger already caps applied credits at that return's liability.
    return sum + (unit.taxBeforeCredits - applied);
  }, 0);
}

// Arkansas nets both spouse columns on one return until https://github.com/yuorme/tax-visualizer/issues/1166.
function arkansasNetPayment(taxes: readonly StateIncomeTax[]) {
  return Math.max(
    0,
    taxes.reduce((sum, unit) => sum + unit.returnLines.incomeTaxAfterCredits, 0),
  );
}

function priceRoute(
  inputs: ElectionInputs,
  { first, units }: PreliminaryRoute,
): Covered<{
  federal: FederalReturnLines;
  payment: EstimatedPayment;
  localPayment: number;
  preliminaryStateTax: number;
}> {
  const { federalData, scenario, eligibleGeneralSalesTax } = inputs;
  const preliminary = stateTaxes(
    { ...first, jurisdictionInputs: inputs.jurisdictionInputs },
    units,
    federalData,
    inputs.creditRegistry,
  );
  if (preliminary.status === "incomplete") return preliminary;
  const preliminaryStateTax = preliminary.value.reduce((sum, unit) => sum + unit.netIncomeTax, 0);
  const statePayment =
    first.data.jurisdiction === "US-AR" ? arkansasNetPayment(preliminary.value) : beforeRefunds(preliminary.value);
  const lines = preliminary.value[0].returnLines;
  const localPayment =
    lines.nyCityPayment === undefined
      ? localTotal(preliminary.value, inputs.deductibleLocalTax)
      : lines.countyIncomeTax + lines.nyCityPayment;
  const incomeTaxPaid =
    indianaIncomeTaxPayment(inputs.jurisdictionInputs, inputs.workers, statePayment) ??
    inputs.iowaLocal?.(statePayment).payment ??
    decimalSum(statePayment, localPayment);
  const payment = estimatedPayment(inputs, first, incomeTaxPaid);
  if (payment.status === "incomplete") return payment;
  const federal = calculateFederal(
    {
      scenario,
      data: federalData,
      filingUnit: first.filingUnit,
      workers: first.workers,
      candidate: {
        elections: first.elections,
        eligibleGeneralSalesTax,
        taxablePropertyTaxRecovery:
          inputs.jurisdictionInputs.njTaxableRecovery ??
          inputs.jurisdictionInputs.mnPriorYearPropertyTaxRefund?.federallyTaxableAmount,
        deductibleRealPropertyTax: inputs.deductibleRealPropertyTax,
        estimatedStateLocalIncomeTaxPaid: payment,
        priorYearPropertyTaxRefund:
          inputs.jurisdictionInputs.njTaxableRecovery !== undefined
            ? (scenario.filingUnit.njPropertyPayments ?? 0)
            : preliminary.value.reduce((sum, unit) => sum + (unit.returnLines.priorYearPropertyTaxRefund ?? 0), 0),
      },
    },
    inputs.nontaxableBenefitBound,
  );
  return federal.status === "complete"
    ? { status: "complete", value: { federal: federal.value, payment, localPayment, preliminaryStateTax } }
    : federal;
}

function* finishRoute(
  inputs: ElectionInputs,
  preliminary: PreliminaryRoute,
  deferred: readonly StateElection[],
  stateUsesSalesTax: boolean,
): Generator<Covered<ScoredElection>> {
  const { federalData, eligibleGeneralSalesTax, localIncomeTax } = inputs;
  const { first, candidate } = preliminary;
  const priced = priceRoute(inputs, preliminary);
  if (priced.status === "incomplete") {
    yield priced;
    return;
  }
  const { federal, payment } = priced.value;
  const trial = inputs.jurisdictionInputs.maineTrial;
  const records = trial?.rows;
  if (records && first.elections.federal === "itemized-income-tax") {
    // Above the table, a dollar less of deductible Maine tax costs less than a
    // dollar federally. Only use that bound when the same Maine payment reaches
    // both passes, without a care-credit recalculation or a section 68 adjustment.
    const layout = program(federalData, "incomeTax", "us-federal-table-layout-v1", first.filingUnit.filingStatus);
    const continuous =
      federal.taxableIncome >= number(layout.params, "regular-tax-table-income-ceiling-exclusive", "USD/year") &&
      !first.filingUnit.dependentCare &&
      !first.filingUnit.paScheduleDC &&
      !federal.additionalLines.section68Reduction;
    const bill = first.jurisdictionInputs.annualOwnerTax;
    records.push(
      continuous ? Infinity : federal.taxBeforeCredits,
      Math.round(federal.deduction - federal.allowedSalt + (bill.status === "available" ? bill.value : 0)),
    );
  }
  const itemizedIncomeOrSalesTax =
    stateUsesSalesTax && eligibleGeneralSalesTax.status === "available"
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
    const route = finalRoute(
      final,
      {
        federalData,
        itemizedIncomeOrSalesTax,
        // OR-A line 5 takes the same local income tax paid as Schedule A line 5a (unless sales tax is elected).
        localIncomeTaxPaid: first.data.jurisdiction === "US-OR" ? priced.value.localPayment : inputs.deductibleLocalTax,
        mississippiNewbornFullYear: inputs.mississippiNewbornFullYear,
        applyStateRepayment: inputs.applyStateRepayment,
      },
      candidate,
    );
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
    const taxes = stateTaxes(
      { ...final, jurisdictionInputs: inputs.jurisdictionInputs },
      selected.value,
      federalData,
      inputs.creditRegistry,
    );
    if (taxes.status === "incomplete") {
      yield taxes;
      continue;
    }
    if (trial && trial.fairness === undefined) {
      // Both refundable awards depend on combined receipts alone, regardless of the election.
      const lines = taxes.value[0].returnLines;
      trial.fairness =
        lines["credit:me-property-fairness:applied"] +
        lines[`credit:me-sales-fairness-${first.filingUnit.filingStatus}:applied`];
    }
    const iowaLocalTax = inputs.iowaLocal?.(beforeRefunds(taxes.value)).localTax;
    const localTax = iowaLocalTax
      ? decimalSum(iowaLocalTax["city-income"], iowaLocalTax["county-income"])
      : localTotal(taxes.value, localIncomeTax);
    const stateNet = taxes.value.reduce((sum, unit) => sum + unit.netIncomeTax, 0);
    yield {
      status: "complete",
      value: {
        elections,
        stateReturn: route.value,
        stateTaxes: taxes.value,
        federal,
        estimatedStateLocalIncomeTaxPaid: payment.value,
        ...(first.data.jurisdiction === "US-OR" && { preliminaryLocalPayment: priced.value.localPayment }),
        ...(iowaLocalTax && { iowaLocalTax }),
        score: decimalSum(federal.netIncomeTax, stateNet, localTax, -(taxes.value[0].localSupplement?.amount ?? 0)),
      },
    };
  }
}

function* scorePair(
  inputs: ElectionInputs,
  federal: ElectionPair["federal"],
  stateUsesSalesTax: boolean,
): Generator<Covered<ScoredElection>> {
  const { scenario, workers, data, quantities, jurisdictionInputs, federalData, eligibleGeneralSalesTax } = inputs;
  const nj = covered(() =>
    data.jurisdiction === "US-NJ" ? njCareComparison(scenario.filingUnit, federalData) : undefined,
  );
  if (nj.status === "incomplete") {
    yield nj;
    return;
  }
  const filingUnit = nj.value?.minimum ?? scenario.filingUnit;
  const context = {
    filingUnit,
    workers,
    data,
    quantities,
    jurisdictionInputs:
      data.jurisdiction === "US-DC" || data.jurisdiction === "US-KS"
        ? jurisdictionInputs
        : { ...jurisdictionInputs, annualOwnerTax: inputs.deductibleRealPropertyTax },
  };
  const groups: { first: FirstPass; candidates: Iterable<StateBaseCandidate> }[] = [];
  const deferred: StateElection[] = [];
  const itemizedIncomeOrSalesTax =
    stateUsesSalesTax && eligibleGeneralSalesTax.status === "available" ? eligibleGeneralSalesTax.value : 0;
  for (const state of ["standard", "itemized", "no-deduction"] as const) {
    const elections = { federal, state };
    const provisional = calculateFederalProvisional(
      {
        filingUnit,
        workers,
        scenario,
        data: federalData,
        candidate: {
          elections,
          eligibleGeneralSalesTax,
          taxablePropertyTaxRecovery:
            inputs.jurisdictionInputs.njTaxableRecovery ??
            inputs.jurisdictionInputs.mnPriorYearPropertyTaxRefund?.federallyTaxableAmount,
          deductibleRealPropertyTax: inputs.deductibleRealPropertyTax,
        },
      },
      inputs.nontaxableBenefitBound,
    );
    if (provisional.status === "incomplete") {
      yield provisional;
      return;
    }
    if (nj.value) {
      const checked = covered(() => nj.value?.check(provisional.value.linesBeforeIncomeTaxSalt, workers));
      if (checked.status === "incomplete") {
        yield checked;
        return;
      }
    }
    const subtraction = calculateFederalSubtraction({ ...context, elections, pass: "preliminary" });
    if (subtraction.status === "incomplete") {
      yield subtraction;
      return;
    }
    const first: FirstPass = {
      ...context,
      elections,
      federalCareSource: "household",
      pass: "preliminary",
      federal: provisional.value,
      federalTaxSubtraction: subtraction.value,
    };
    const result = stateBaseCandidates(first, {
      federalData,
      itemizedIncomeOrSalesTax,
      localIncomeTaxPaid: inputs.deductibleLocalTax,
      mississippiNewbornFullYear: inputs.mississippiNewbornFullYear,
      applyStateRepayment: inputs.applyStateRepayment,
    });
    if (result.status === "complete") groups.push({ first, candidates: result.value });
    else if (result.gaps.every(gap => gap.path === "elections.state")) deferred.push(state);
    else {
      yield result;
      return;
    }
  }
  // A legally available preliminary election owns its payment. Only an election lacking a legal
  // first pass needs another route's estimate. Retry deferred elections on every route: each fixed payment
  // can give a different final deduction and hence a different legal election.
  for (const { first, candidates } of groups) {
    for (const route of preliminaryRoutes(inputs, first, candidates)) {
      if (route.status === "incomplete") yield route;
      else yield* finishRoute(inputs, route.value, deferred, stateUsesSalesTax);
    }
  }
}

function* scoreFederal(inputs: ElectionInputs, federal: ElectionPair["federal"]) {
  const federalUsesSalesTax = federal === "itemized-sales-tax";
  yield* scorePair(inputs, federal, federalUsesSalesTax);
  // N-11 Worksheet A-2 has its own income/sales box. Each choice keeps its preliminary payment in the final pass.
  if (inputs.data.jurisdiction === "US-HI") yield* scorePair(inputs, federal, !federalUsesSalesTax);
}

function betterElection(next: ScoredElection, current?: ScoredElection) {
  if (!current) return true;
  if (next.score !== current.score) return next.score < current.score;
  // Pub. 915 prefers method 1 on equal federal tax. Preserve the order of all other ties.
  return (
    next.federal.netIncomeTax === current.federal.netIncomeTax &&
    !!next.federal.additionalLines.claimOfRightDeduction &&
    current.federal.additionalLines.claimOfRightCredit !== undefined
  );
}

function bestElection(inputs: ElectionInputs, stateRoutes?: ScoredElection[]) {
  let winner: ScoredElection | undefined;
  const byFederal: Partial<Record<ElectionPair["federal"], ScoredElection>> = {};
  const gaps = new Map<string, CoverageGap>();
  for (const federal of ["standard", "itemized-income-tax", "itemized-sales-tax"] as const) {
    for (const result of scoreFederal(inputs, federal)) {
      if (result.status === "incomplete") {
        for (const gap of result.gaps) if (gap.path !== "elections.state") gaps.set(JSON.stringify(gap), gap);
      } else {
        inputs.observeRoute?.(result.value);
        inputs.jurisdictionInputs.moAudit?.routes?.push(result.value);
        if (federal === "standard") stateRoutes?.push(result.value);
        const current = byFederal[federal];
        if (betterElection(result.value, current)) byFederal[federal] = result.value;
        if (betterElection(result.value, winner)) winner = result.value;
      }
    }
  }
  return { winner, byFederal, gaps: [...gaps.values()] };
}

function sameStateTax(a: StateIncomeTax, b: StateIncomeTax): boolean {
  return (
    a.unitId === b.unitId &&
    a.netIncomeTax === b.netIncomeTax &&
    a.taxBeforeCredits === b.taxBeforeCredits &&
    a.nonrefundableCredits.length === b.nonrefundableCredits.length &&
    a.nonrefundableCredits.every(
      (c, i) => c.programId === b.nonrefundableCredits[i].programId && c.amount === b.nonrefundableCredits[i].amount,
    ) &&
    a.refundableCredits.length === b.refundableCredits.length &&
    a.refundableCredits.every(
      (c, i) => c.programId === b.refundableCredits[i].programId && c.amount === b.refundableCredits[i].amount,
    )
  );
}

function sameElectionOutcome(a: ScoredElection, b: ScoredElection): boolean {
  return (
    a.elections.federal === b.elections.federal &&
    a.elections.state === b.elections.state &&
    a.score === b.score &&
    a.federal.netIncomeTax === b.federal.netIncomeTax &&
    a.stateTaxes.length === b.stateTaxes.length &&
    a.stateTaxes.every((u, i) => sameStateTax(u, b.stateTaxes[i]))
  );
}

// Reprice each possible basis, including preliminary payments and the losing itemizations.
function resolveCareMonths(
  inputs: ElectionInputs,
  initial: ReturnType<typeof bestElection>,
  recordMinimum?: (score: number) => void,
): ScoredElection | undefined {
  if (
    !["US-KS", "US-NE", "US-NM", "US-OH", "US-MD", "US-DC", "US-PA", "US-CA", "US-IA", "US-LA"].includes(
      inputs.data.jurisdiction,
    )
  )
    return;
  const unit = inputs.scenario.filingUnit;
  const care = unit.dependentCare;
  if (!care || unit.adults.length !== 2) return;
  const { eligible } = deemedCareAdults(unit);
  if (eligible.length !== 1) return;
  const [adult] = eligible;
  const worker = inputs.workers.find(w => w.workerId === adult.id);
  if (!worker) return;
  const { params } = program(
    inputs.federalData,
    "incomeTax",
    "us-federal-child-dependent-care-credit-v1",
    unit.filingStatus,
  );
  const expenses = section21Expenses(unit, params);
  if (!expenses.length) return;
  const childWorksheet = inputs.data.jurisdiction === "US-LA" && expenses.length > 1;
  const { expenseLimit } = careExpenseLimit(unit, expenses, params);
  const floor = number(
    group(params["deemed-earned-income-monthly-minimum"], "monthly minimum"),
    expenses.length === 1 ? "one-person" : "two-or-more-persons",
    "USD/month",
  );
  const entered = care.deemedEarningsMonths;
  if (entered?.some(m => m.workerId !== adult.id)) return;
  const pay = careEarnings(unit, worker);
  const recorded = entered?.flatMap(m => m.actualEarnedIncome ?? []) ?? [];
  const remaining = decimalSum(pay, -decimalSum(...recorded));
  if (remaining < 0) return;
  const first =
    entered?.length ?? (adult.careFullTimeStudent ? number(params, "full-time-student-minimum-months", "months") : 1);
  const seen = new Set<number>();
  let common: ScoredElection | undefined;
  const tentative = new Set<number>();
  let least = Infinity;
  const price = (deemedEarningsMonths: NonNullable<typeof entered>) => {
    const filingUnit = { ...unit, dependentCare: { ...care, deemedEarningsMonths } };
    const run = bestElection({ ...inputs, scenario: { ...inputs.scenario, filingUnit } });
    if (run.gaps.length || !run.winner) return false;
    const lines = run.winner.federal.additionalLines;
    seen.add(lines.careExpenseBasis);
    tentative.add(lines.careTentativeCredit);
    if (!common || run.winner.score > common.score) common = run.winner;
    least = Math.min(least, run.winner.score);
    return decimalSum(common.score, -least) <= materiality.annualTaxUsd;
  };
  // Check the extremes first so large gaps usually need just two elections.
  const counts = entered ? [first] : [first, 12, ...Array.from({ length: 11 - first }, (_, i) => first + i + 1)];
  for (const count of counts) {
    const months =
      entered ??
      Array.from({ length: count }, (_, i) => ({
        workerId: adult.id,
        month: i + 1,
        reason: adult.careFullTimeStudent ? ("student" as const) : ("incapable" as const),
        actualEarnedIncome: undefined,
      }));
    const missing = count - recorded.length;
    if (!missing) continue;
    if (childWorksheet) {
      // Louisiana's child-only floor can change even at a fixed federal basis. For each
      // count, even pay minimizes both supplements. Pay outside the months (or all in
      // one month for a full year) maximizes both. Both credits increase with the basis.
      for (const spread of remaining ? [true, false] : [false]) {
        const share = spread ? Math.floor(remaining / missing) : 0;
        let balance = decimalSum(remaining, -share * missing);
        const entries = months.map(m => {
          if (m.actualEarnedIncome !== undefined) return m;
          const extra = spread ? Math.min(1, balance) : count === 12 ? balance : 0;
          balance = decimalSum(balance, -extra);
          return { ...m, actualEarnedIncome: decimalSum(share, extra) };
        });
        if (!price(entries)) return;
      }
      continue;
    }
    // Each dollar paid in a deemed month offsets its supplement up to the monthly floor.
    // With all months covered put any excess in the first missing month, otherwise outside.
    const maxOffset = Math.min(remaining, missing * floor);
    const minOffset = count === 12 ? Math.min(remaining, floor) : 0;
    const gross = decimalSum(pay, ...recorded.map(v => Math.max(0, floor - v)), missing * floor);
    for (let offset = maxOffset; ; offset = Math.max(minOffset, offset - 1)) {
      const basis = Math.min(expenseLimit, Math.round(decimalSum(gross, -offset)));
      if (!seen.has(basis)) {
        let balance = offset;
        const deemedEarningsMonths = months.map(m => {
          if (m.actualEarnedIncome !== undefined) return m;
          const paid = Math.min(floor, balance);
          const excess = count === 12 && balance === offset ? decimalSum(remaining, -offset) : 0;
          balance = decimalSum(balance, -paid);
          return { ...m, actualEarnedIncome: decimalSum(paid, excess) };
        });
        if (!price(deemedEarningsMonths)) return;
      }
      if (offset === minOffset || basis === expenseLimit) break;
    }
  }
  if (!common) return;
  recordMinimum?.(least);
  const range = inputs.jurisdictionInputs.localAssumptions ? { careMinimum: least } : {};
  if (initial.winner && sameElectionOutcome(initial.winner, common)) return { ...initial.winner, ...range };
  // Report the higher total within tolerance, without presenting inferred pay or unsettled lines as filed.
  const additionalLines = { ...common.federal.additionalLines };
  delete additionalLines.careEarnedIncomeLimit;
  if (seen.size > 1) delete additionalLines.careExpenseBasis;
  if (tentative.size > 1) delete additionalLines.careTentativeCredit;
  return { ...common, ...range, federal: { ...common.federal, additionalLines } };
}

function resolveNdMarriageV3(
  inputs: ElectionInputs,
  initial: ReturnType<typeof bestElection>,
): ScoredElection | undefined {
  if (!initial.gaps.length) return initial.winner;
  if (!initial.gaps.every(g => g.path === ndMarriageGap.path)) return undefined;
  const [worksheet, statute] = (["worksheet", "statute"] as const).map(reading => {
    const creditRegistry = {
      ...stateCreditRegistry,
      "nd-marriage-penalty-worksheet-v3": ndMarriageWorksheet(reading),
    };
    return bestElection({ ...inputs, creditRegistry });
  });
  if (
    !worksheet.gaps.length &&
    !statute.gaps.length &&
    worksheet.winner &&
    statute.winner &&
    sameElectionOutcome(worksheet.winner, statute.winner)
  ) {
    return initial.winner && sameElectionOutcome(initial.winner, worksheet.winner) ? initial.winner : worksheet.winner;
  }
  return undefined;
}

/**
 * Price both readings of Mississippi's birth-year Head of Family residence test (#755) through both passes, so the
 * federal Schedule A deduction of the state tax is included. Either reading is acceptable when the household's
 * income taxes differ by no more than the threshold: report the higher tax, Single on a tie.
 */
function resolveMississippiNewborn(inputs: ElectionInputs): ScoredElection | undefined {
  const [single, head] = [false, true].map(mississippiNewbornFullYear =>
    bestElection({ ...inputs, mississippiNewbornFullYear }),
  );
  if (single.gaps.length || head.gaps.length || !single.winner || !head.winner) return undefined;
  const difference = decimalSum(single.winner.score, -head.winner.score);
  if (Math.abs(difference) > mississippiNewbornResidenceMateriality(inputs.data)) return undefined;
  return difference >= 0 ? single.winner : head.winner;
}

const nontaxableBenefitPath =
  /^filingUnit\.adults\[\d+\]\.(socialSecurityBenefits|railroadEquivalentBenefits)\.nontaxable$/;

export function selectElection(inputs: Inputs): Covered<ScoredElection> {
  if (inputs.data.jurisdiction === "US-DC")
    return dcHouseholdElection(inputs, dcElectionRange(inputs.jurisdictionInputs), priceElection);
  return priceElection(inputs);
}

function priceElection(inputs: Inputs, recordMinimum?: (score: number) => void): Covered<ScoredElection> {
  const property = propertyTaxForDeductions({ ...inputs, filingUnit: inputs.scenario.filingUnit });
  if (property.status === "incomplete") return property;
  const local = inputs.data.localIncome;
  const hasFlatLevy =
    inputs.localIncomeTax > 0 &&
    local.status === "available" &&
    local.population?.areas.some(area => area.levies.some(levy => levy.statutoryBase.kind === "per-worker"));
  const hasEnteredSplit = inputs.jurisdictionInputs.paCityIncomeTaxPercentOfGross !== undefined;
  const deductibleLocalTax = covered(() =>
    hasFlatLevy || hasEnteredSplit ? apportionLocalIncomeTax(inputs) : inputs.localIncomeTax,
  );
  if (deductibleLocalTax.status === "incomplete") return deductibleLocalTax;
  const iowa = covered(() => iowaSurtax(inputs));
  if (iowa.status === "incomplete") return iowa;
  const electionInputs = {
    iowaLocal: iowa.value,
    ...inputs,
    deductibleLocalTax: deductibleLocalTax.value,
    deductibleRealPropertyTax: property.value,
  };
  const initial = bestElection(electionInputs);
  const { winner, gaps } = initial;
  if (
    inputs.data.jurisdiction === "US-ME" &&
    !inputs.scenario.filingUnit.meCareProviderExpenses &&
    gaps.length &&
    gaps.every(g => g.path === "me-child-dependent-care")
  ) {
    // A larger credit can reduce the federal SALT deduction enough to cross a
    // tax table boundary. Compare elected totals even for intermediate splits.
    let regular: ScoredElection | undefined;
    let low = Infinity;
    let high = -Infinity;
    const trial = inputs.jurisdictionInputs.maineTrial;
    let key: string | undefined;
    for (const credit of maineProviderTrials()) {
      const priced = bestElection({
        ...electionInputs,
        creditRegistry: { ...stateCreditRegistry, "me-child-dependent-care": credit },
      });
      if (priced.gaps.length || !priced.winner) return { status: "incomplete", gaps };
      if (!regular) {
        regular = priced.winner;
        // Within one pension-class, veteran and bill choice, repayments affect
        // every provider only through P8 and the two refundable fairness credits.
        if (trial && trial.pension !== undefined && Number.isFinite(trial.fairness)) {
          key = `${trial.pension}/${trial.fairness}`;
          const cached = trial.providers.get(key);
          if (cached) {
            ({ low, high } = cached);
            trial.rows = cached.rows;
            break;
          }
        }
      }
      low = Math.min(low, priced.winner.score);
      high = Math.max(high, priced.winner.score);
      if (decimalSum(high, -low) > materiality.annualTaxUsd) return { status: "incomplete", gaps };
    }
    if (regular) {
      if (trial && key) trial.providers.set(key, { low, high, rows: trial.rows });
      if (low < high)
        inputs.jurisdictionInputs.observeMaineCare?.(
          decimalSum(low, -regular.score),
          decimalSum(high, -regular.score),
          gaps[0],
        );
      return { status: "complete", value: regular };
    }
  }
  if (
    gaps.length &&
    gaps.every(g =>
      ["deemedEarningsMonths", "careExpenseBasis", "careTentativeCredit", "dependentCare"].includes(g.path),
    )
  ) {
    const resolved = resolveCareMonths(electionInputs, initial, recordMinimum);
    if (resolved) return { status: "complete", value: resolved };
  }
  // A Virginia dependent can itemize away both income taxes. With no EITC,
  // the unresolved standard deduction cannot improve on that zero.
  if (
    inputs.data.jurisdiction === "US-VA" &&
    gaps.length &&
    gaps.every(g => g.path === "claimableAsDependent") &&
    winner?.elections.state === "itemized" &&
    !winner.federal.earnedIncomeCredit &&
    winner.federal.netIncomeTax === 0 &&
    winner.stateTaxes.every(t => t.taxBeforeCredits === 0)
  )
    return { status: "complete", value: winner };
  if (gaps.length && gaps.every(g => g.reason === repaymentDeductionGap)) {
    // A losing itemization may change without moving the elected return. Recompute the SALT payment too.
    const without = bestElection({ ...electionInputs, applyStateRepayment: false });
    const withClaim = bestElection({ ...electionInputs, applyStateRepayment: true });
    if (
      !without.gaps.length &&
      !withClaim.gaps.length &&
      without.winner &&
      withClaim.winner &&
      Math.abs(decimalSum(without.winner.score, -withClaim.winner.score)) <= materiality.annualTaxUsd
    )
      return { status: "complete", value: without.winner };
  }
  if (gaps.length && gaps.every(isSouthCentralCareGap)) {
    const resolved = careElectionOutcome(electionInputs, (filingUnit, stateRoutes) =>
      bestElection({ ...electionInputs, scenario: { ...inputs.scenario, filingUnit } }, stateRoutes),
    );
    if (resolved) return { status: "complete", value: resolved };
  }
  if (gaps.length && gaps.every(g => g.path === mississippiNewbornResidenceGap)) {
    const resolved = resolveMississippiNewborn(electionInputs);
    if (resolved) return { status: "complete", value: resolved };
  }
  if (gaps.length) {
    if (inputs.data.jurisdiction === "US-ND") {
      const isNdBaseV3 =
        inputs.data.incomeTax.base.status === "available" &&
        inputs.data.incomeTax.base.programs.some(p => p.program === "nd-resident-income-v3");
      const isNdMarriageV3 =
        inputs.data.incomeTax.credits.status === "available" &&
        inputs.data.incomeTax.credits.programs.some(p => p.program === "nd-marriage-penalty-worksheet-v3");
      if (isNdMarriageV3 && gaps.every(g => g.path === ndMarriageGap.path)) {
        // Replay both ND v3 marriage-credit readings through both passes even when every preliminary
        // candidate gaps: the preliminary credit also sets the state income tax deducted on Schedule A.
        const resolved = resolveNdMarriageV3(electionInputs, initial);
        if (resolved) return { status: "complete", value: resolved };
      } else if (!isNdMarriageV3 && winner && gaps.every(g => g.path === ndMarriageGap.path)) {
        // Archived v2 replay preserves main's behavior: requires an already-complete winning candidate.
        const alwaysWins = (["worksheet", "statute"] as const).every(reading => {
          const creditRegistry = {
            ...stateCreditRegistry,
            "nd-marriage-penalty-worksheet-v2": ndMarriageWorksheetV2(reading),
          };
          const alternate = bestElection({ ...electionInputs, creditRegistry });
          // ND has one state filing arrangement per federal election. bestElection retains the first tie.
          return !alternate.gaps.length && alternate.winner?.elections.federal === winner.elections.federal;
        });
        if (alwaysWins) return { status: "complete", value: winner };
      }
      if (
        isNdBaseV3 &&
        gaps.every(g => g.path === "annualQualifyingPension" || (isNdMarriageV3 && g.path === ndMarriageGap.path)) &&
        inputs.scenario.filingUnit.adults.some(a => ndPensionClassification(a).unclassified)
      ) {
        // Replay bestElection across admissible classifications when a losing election hit a pension gap.
        const invariant = invariantAcrossNdPensionClassifications({
          adults: inputs.scenario.filingUnit.adults,
          workers: inputs.workers,
          evaluate: adults => {
            const classifiedInputs: ElectionInputs = {
              ...electionInputs,
              scenario: {
                ...electionInputs.scenario,
                filingUnit: { ...electionInputs.scenario.filingUnit, adults },
              },
            };
            const run = bestElection(classifiedInputs);
            const resolved = isNdMarriageV3
              ? resolveNdMarriageV3(classifiedInputs, run)
              : !run.gaps.length
                ? run.winner
                : undefined;
            return resolved ? { winner: resolved, byFederal: run.byFederal } : undefined;
          },
          same: (a, b) => sameElectionOutcome(a.winner, b.winner),
          skipPartial: (baseline, corners) => {
            if (!baseline.winner.stateTaxes.every(u => u.taxBeforeCredits === 0)) return false;
            const winFed = baseline.winner.elections.federal;
            const otherFeds = (["standard", "itemized-income-tax", "itemized-sales-tax"] as const).filter(
              f => f !== winFed,
            );
            return otherFeds.every(fed => {
              const ord = baseline.byFederal[fed];
              if (!ord) return false;
              const minState = Math.min(
                ...corners.map(c => c.byFederal[fed]?.stateTaxes[0]?.netIncomeTax ?? -Infinity),
              );
              if (!Number.isFinite(minState)) return false;
              const localDiff = decimalSum(
                ord.score,
                -ord.federal.netIncomeTax,
                -(ord.stateTaxes[0]?.netIncomeTax ?? 0),
              );
              const federalMargin = fed === "itemized-income-tax" ? 25 : 0;
              return (
                decimalSum(ord.federal.netIncomeTax, -federalMargin, Math.max(0, minState - 2), localDiff) >
                baseline.winner.score
              );
            });
          },
        });
        if (invariant) {
          const agreed =
            winner && sameElectionOutcome(winner, invariant.baseline.winner) ? winner : invariant.baseline.winner;
          return { status: "complete", value: agreed };
        }
      }
    }
    if (winner && gaps.every(g => nontaxableBenefitPath.test(g.path))) {
      // Price each candidate at both Schedule R bounds, using that pass's AGI and the original statements.
      const alwaysWins = (["low", "high"] as const).every(nontaxableBenefitBound => {
        const alternate = bestElection({ ...electionInputs, nontaxableBenefitBound });
        return (
          !alternate.gaps.length &&
          alternate.winner?.elections.federal === winner.elections.federal &&
          alternate.winner?.elections.state === winner.elections.state &&
          alternate.winner?.score === winner.score
        );
      });
      if (alwaysWins) return { status: "complete", value: winner };
    }
    return { status: "incomplete", gaps };
  }
  return winner
    ? { status: "complete", value: winner }
    : { status: "incomplete", gaps: [{ path: "elections", reason: "No legal election completed both state passes" }] };
}
