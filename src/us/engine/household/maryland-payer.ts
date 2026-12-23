import materiality from "../../../../data/us/materiality.json" with { type: "json" };
import type { UsScenario } from "../../contracts/household.ts";
import type { JurisdictionInputs } from "../../contracts/stages.ts";
import type { CoverageGap, Covered } from "../../contracts/values.ts";
import type { FederalData, JurisdictionData } from "../../data/schema.ts";
import { careExpenseLimit, deemedCareAdults, section21Expenses } from "../federal/care.ts";
import { group, number, program } from "../federal/parameters.ts";
import { type CarePayerInputs, carePayerGap, scanSteps } from "../state/base/regions/sa/maryland-payer.ts";
import { retirementGap } from "../state/base/regions/sa/retirement.ts";
import { decimalSum } from "../wage-arithmetic.ts";
import type { ScoredElection } from "./elections.ts";

type Price = (inputs: JurisdictionInputs, variant?: UsScenario) => Covered<ScoredElection>;
/** Signed distance from the reported total to the lowest and highest totals the open facts allow. */
type PayerElection = ScoredElection & { carePayerRange?: readonly [number, number] };

export const saBillGap: CoverageGap = {
  path: "annualPropertyBill",
  reason: "Enter the bill after homestead or disability relief (#794)",
};

export function carePayerRange(outcome: Covered<ScoredElection>): readonly [number, number] {
  const election: PayerElection | undefined = outcome.status === "complete" ? outcome.value : undefined;
  return election?.carePayerRange ?? [0, 0];
}

class Withheld extends Error {
  readonly gaps: CoverageGap[];
  constructor(gaps: CoverageGap[]) {
    super("Withheld");
    this.gaps = gaps;
  }
}

/**
 * Every line 6 basis that an incomplete list of student or incapacity months can give, lowest first.
 * resolveCareMonths prices the same set for a known payer. `pay` is the claimant's annual earned income.
 */
function careMonthTrials(scenario: UsScenario, pay: number, federal: FederalData): UsScenario[] {
  const unit = scenario.filingUnit;
  const care = unit.dependentCare;
  const { eligible } = deemedCareAdults(unit);
  if (!care || eligible.length !== 1) return [];
  const [adult] = eligible;
  const { params } = program(federal, "incomeTax", "us-federal-child-dependent-care-credit-v1", unit.filingStatus);
  const expenses = section21Expenses(unit, params);
  if (!expenses.length) return [];
  const { expenseLimit } = careExpenseLimit(unit, expenses, params);
  const floor = number(
    group(params["deemed-earned-income-monthly-minimum"], "monthly minimum"),
    expenses.length === 1 ? "one-person" : "two-or-more-persons",
    "USD/month",
  );
  const entered = care.deemedEarningsMonths;
  const recorded = entered?.flatMap(m => m.actualEarnedIncome ?? []) ?? [];
  const remaining = Math.max(0, decimalSum(pay, -decimalSum(...recorded)));
  const first = adult.careFullTimeStudent ? number(params, "full-time-student-minimum-months", "months") : 1;
  const trials = new Map<number, UsScenario>();
  for (let count = entered?.length ?? first; count <= (entered?.length ?? 12); count++) {
    const months =
      entered ??
      Array.from({ length: count }, (_, i) => ({
        workerId: adult.id,
        month: i + 1,
        reason: adult.careFullTimeStudent ? ("student" as const) : ("incapable" as const),
        actualEarnedIncome: undefined,
      }));
    const missing = count - recorded.length;
    const gross = decimalSum(pay, ...recorded.map(v => Math.max(0, floor - v)), missing * floor);
    // Pay in a claimed month replaces its supplement. A full year must hold all of the pay.
    const least = count === 12 && missing ? Math.min(remaining, floor) : 0;
    for (let offset = Math.min(remaining, missing * floor); ; offset = Math.max(least, offset - 1)) {
      const basis = Math.min(expenseLimit, Math.round(decimalSum(gross, -offset)));
      if (!trials.has(basis)) {
        let balance = offset;
        const excess = count === 12 ? decimalSum(remaining, -offset) : 0;
        let placed = false;
        const deemedEarningsMonths = months.map(m => {
          if (m.actualEarnedIncome !== undefined) return m;
          const paid = Math.min(floor, balance);
          balance = decimalSum(balance, -paid);
          const extra = placed ? 0 : excess;
          placed = true;
          return { ...m, actualEarnedIncome: decimalSum(paid, extra) };
        });
        trials.set(basis, {
          ...scenario,
          filingUnit: { ...unit, dependentCare: { ...care, deemedEarningsMonths } },
        });
      }
      if (offset <= least || basis === expenseLimit) break;
    }
  }
  return [...trials].sort(([a], [b]) => a - b).map(([, trial]) => trial);
}

/**
 * Worksheet 13D charges care to the spouse who paid it, which the household does not say. When that leaves the
 * return open, repeat the state's own comparison of pensions and bills with every payer split and every
 * unsettled month of deemed earnings. Withhold only if the signed totals, taken together, differ materially.
 */
export function priceCarePayer(
  scenario: UsScenario,
  data: JurisdictionData,
  inputs: JurisdictionInputs,
  federal: FederalData,
  price: Price,
  compare: (price: Price) => Covered<ScoredElection>,
): Covered<ScoredElection> {
  const outcome = compare(price);
  const unit = scenario.filingUnit;
  if (
    outcome.status === "complete" ||
    unit.filingStatus !== "married-filing-jointly" ||
    !(unit.dependentCare ?? unit.paScheduleDC)
  )
    return outcome;
  let low = Infinity;
  let high = -Infinity;
  let open = false;
  let breach: JurisdictionInputs | undefined;
  let first: JurisdictionInputs | undefined;
  let total: number | undefined;

  function elect(facts: JurisdictionInputs, mdTwoIncomeOffset: number, variant?: UsScenario) {
    const trial: CarePayerInputs = { ...facts, mdTwoIncomeOffset };
    const result = price(trial, variant);
    if (result.status === "incomplete") throw new Withheld(result.gaps);
    return result.value;
  }
  let variants: readonly (UsScenario | undefined)[] | undefined;
  function careMonths(facts: JurisdictionInputs) {
    const care = unit.dependentCare;
    if (
      !care ||
      deemedCareAdults(unit).eligible.length !== 1 ||
      care.deemedEarningsMonths?.every(m => m.actualEarnedIncome !== undefined)
    )
      return [undefined];
    // With no deemed months, line 5 is the lower earner's own pay.
    const none = { ...scenario, filingUnit: { ...unit, dependentCare: { ...care, deemedEarningsMonths: [] } } };
    const pay = elect(facts, 0, none).federal.additionalLines.careEarnedIncomeLimit;
    if (pay === undefined) return [undefined];
    // Line 5 is rounded. Leave a dollar outside the listed months if the pay itself might have cents.
    const whole = unit.adults.every(a =>
      [a.grossAnnualWages, a.annualHealthPremium ?? 0.5, a.traditional401kAnnual ?? 0, a.disabilityLine1h ?? 0].every(
        Number.isInteger,
      ),
    );
    const trials = careMonthTrials(scenario, whole ? pay : Math.max(0, pay - 1), federal);
    return trials.length ? trials : [undefined];
  }
  /** Returns the highest total, which resolveCareMonths also reports. */
  function visit(facts: JurisdictionInputs): ScoredElection {
    variants ??= careMonths(facts);
    const list = variants;
    let highest: ScoredElection | undefined;
    scanSteps(list.length - 1, index => {
      const variant = list[index];
      const [base] = elect(facts, 0, variant).stateReturn.bases;
      const { twoIncomeSubtraction: least, maxTwoIncomeSubtraction: most = least } = base.returnLines;
      open ||= most > least;
      return scanSteps(most - least, offset => {
        const election = elect(facts, offset, variant);
        if (!highest || election.score > highest.score) highest = election;
        const total = decimalSum(election.score, billOf(facts));
        low = Math.min(low, total);
        high = Math.max(high, total);
        if (decimalSum(high, -low) > materiality.annualTaxUsd) {
          breach = facts;
          throw new Withheld([]);
        }
        const [state] = election.stateTaxes;
        const { countyIncomeTax, cityIncomeTax } = state.returnLines;
        // Equal state tax before credits also fixes the poverty credit and the Schedule A payment.
        return [
          election.elections.federal,
          election.elections.state,
          election.score,
          election.federal.netIncomeTax,
          state.taxBeforeCredits,
          state.netIncomeTax,
          countyIncomeTax,
          cityIncomeTax,
        ].join();
      });
    });
    return highest ?? elect(facts, 0);
  }

  const joint = compare(facts => {
    try {
      first ??= facts;
      const highest = visit(facts);
      if (facts.saRetirementBound === undefined) {
        // Without an unclassified pension the maximum bound still carries a small unconfirmed renters' claim,
        // which is independent of line 14.
        const claim: JurisdictionInputs = { ...facts, saRetirementBound: "maximum" };
        if (elect(claim, 0, variants?.[0]).score !== elect(facts, 0, variants?.[0]).score) visit(claim);
      }
      if (facts !== first) return { status: "complete", value: highest };
      // The first call is the published return. Let the ordinary election settle its month-dependent lines.
      const common = elect(facts, 0);
      total ??= decimalSum(common.score, billOf(facts));
      return { status: "complete", value: common };
    } catch (error) {
      if (error instanceof Withheld) return { status: "incomplete", gaps: error.gaps };
      throw error;
    }
  });
  if (joint.status === "complete") {
    if (!open || total === undefined) return joint;
    const value: PayerElection = {
      ...joint.value,
      carePayerRange: [decimalSum(low, -total), decimalSum(high, -total)],
    };
    return { status: "complete", value };
  }
  // Another fact stops even a known payer from settling the return.
  if (!breach) return joint;
  if (!open) return outcome;
  // Name the payer with each other fact that took part in the material difference.
  const payer = carePayerGap();
  const gaps = [...outcome.gaps, { path: payer.path, reason: payer.message }];
  if (breach.saRetirementBound !== first?.saRetirementBound)
    gaps.push(
      retirementGap(unit, data, inputs) ?? {
        path: unit.mdRtcIncome === undefined ? "mdRtcIncome" : "mdRtcEligible",
        reason: "Confirm the Maryland RTC-1 renters' claim (#794)",
      },
    );
  if (first && billOf(breach) !== billOf(first)) gaps.push(saBillGap);
  return { status: "incomplete", gaps: gaps.filter((gap, i) => gaps.findIndex(g => g.path === gap.path) === i) };
}

function billOf({ annualOwnerTax: bill }: JurisdictionInputs) {
  return bill.status === "available" ? bill.value : 0;
}
