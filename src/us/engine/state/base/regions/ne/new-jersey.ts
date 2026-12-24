import materiality from "../../../../../../../data/us/materiality.json" with { type: "json" };
import type { FilingUnit } from "../../../../../contracts/household.ts";
import type { JurisdictionInputs, StateBaseInput } from "../../../../../contracts/stages.ts";
import type { Covered, StateFilingStatus } from "../../../../../contracts/values.ts";
import type { JurisdictionData } from "../../../../../data/schema.ts";
import { covered, type Fields } from "../../../../federal/parameters.ts";
import { hasBenefitStatements } from "../../../../federal/seniors.ts";
import type { ScoredElection } from "../../../../household/elections.ts";
import { decimalProduct, decimalSum } from "../../../../wage-arithmetic.ts";
import { createStateCreditCalculator } from "../../../credits/index.ts";
import { njLevyInputs, unconfirmedNjRental } from "../../../credits/regions/ne/housing.ts";
import { possiblePriorFreeze } from "../../../credits/regions/ne/new-jersey.ts";
import { roundShare } from "../../../federal-deduction/rounding.ts";
import { calculateStateSchedule } from "../../../schedules/index.ts";
import { CoverageError, number } from "../../shared.ts";
import type { BaseRuleContext, StateBaseRuleWithCandidates } from "../../types.ts";

export function njPensionLimit(p: Fields, status: StateFilingStatus, gross: number, basis: number) {
  const suffix =
    status === "married-filing-jointly" ? "joint" : status === "married-filing-separately" ? "separate" : "other";

  if (gross <= number(p, "pension-full", "USD/year")) return number(p, `pension-cap-${suffix}`, "USD/year");
  if (gross > number(p, "pension-upper", "USD/year")) return 0;
  const band = gross <= number(p, "pension-middle", "USD/year") ? "middle" : "upper";
  return roundShare(basis, number(p, `${band}-${suffix}`, "percent"), 100);
}

// NJ-1040 lines 20a, 27 and 28. Social Security and railroad equivalents never enter gross wages.
export function njRetirement(input: StateBaseInput, p: Fields, wages: number) {
  const { filingUnit: unit, jurisdictionInputs: facts } = input;
  const age = number(p, "pension-age", "years");
  const senior = number(p, "senior-age", "years");
  const amounts = unit.adults.map(a => {
    const older = a.age >= age;
    const federal = a.annualQualifyingPension ?? 0;
    const pension =
      typeof a.njTaxablePension === "number"
        ? a.njTaxablePension
        : facts.northeastPensionBound === "exempt"
          ? 0
          : facts.northeastPensionBound === "taxable"
            ? (a.njGrossPension ?? federal)
            : federal;
    const worker = input.workers.find(w => w.workerId === a.id);
    const pay = worker ? decimalSum(worker.grossAnnualWages, -worker.traditional401kReduction) : 0;
    return { older, pension, pay, eligible: older || a.legallyBlind || a.njPensionDisability };
  });
  const total = Math.round(decimalSum(...amounts.map(a => a.pension)));
  const eligible = Math.round(decimalSum(...amounts.map(a => (a.eligible ? a.pension : 0))));
  const gross = wages + total;
  const joint = unit.filingStatus === "married-filing-jointly";
  const limit = (basis: number) => njPensionLimit(p, unit.filingStatus, gross, basis);
  // GIT-1 & 2 p.21 applies the percentage to only the qualifying spouse's receipts.
  const pensionExclusion = Math.min(eligible, limit(eligible));
  let other = 0;
  if (amounts.some(a => a.older)) {
    // Worksheet D starts from line 27 instead. The earnings gate is joint, the unused
    // exclusion can shelter only income belonging to a recipient who meets the age test.
    if (wages <= number(p, "earned-limit", "USD/year") && limit(gross) > pensionExclusion) {
      const both = amounts.every(a => a.older);
      const older = amounts.filter(a => a.older);
      const [minimum, maximum] = careWages(unit, age);
      const assigned = facts.northeastClaimBound === "maximum" ? maximum : minimum;
      const ownWages = both ? wages : Math.round(decimalSum(older[0].pay, assigned));
      const ownPension = Math.round(decimalSum(...older.map(a => a.pension)));
      const remaining = ownWages + Math.max(0, ownPension - Math.min(ownPension, limit(ownPension)));
      other = Math.min(remaining, limit(gross) - pensionExclusion);
    }
    // Employer nonparticipation is a distinct exclusion even above the income cliff.
    if (!hasBenefitStatements(unit) && (unit.njSpecialExclusion ?? facts.northeastClaimBound === "maximum")) {
      const category = joint || unit.filingStatus === "head-of-household" ? "joint-head" : "single-separate";
      other += number(p, `special-${category}`, "USD/year");
    }
  }
  const boxes = unit.adults.reduce(
    (n, a) => n + Number(a.age >= senior) + Number(!!(a.legallyBlind || a.njDisabled)),
    0,
  );
  return {
    taxablePension: total,
    pensionExclusion,
    otherRetirementExclusion: other,
    additionalExemptions: boxes * number(p, "exemption-per-box", "USD/year"),
  };
}

// Bound the older spouse's part of line 15 from the two W-2 exclusion amounts.
// Where a payment is entirely taxable in NJ, a known split fixes both endpoints.
function careWages(u: FilingUnit, age: number) {
  const taxable = u.njTaxableCareBenefits ?? 0;
  const [a, b] = u.adults;
  if (!taxable || !b || a.age >= age === b.age >= age) return [0, 0];
  const total = (u.dependentCare ?? u.paScheduleDC)?.excludedDependentCareBenefits;
  const first = u.njFirstWorkerExcludedCareBenefits;
  const second = total !== undefined && first !== undefined ? Math.max(0, total - first) : undefined;
  const older = a.age >= age ? first : second;
  const younger = a.age >= age ? second : first;
  return [Math.max(0, taxable - (younger ?? taxable)), Math.min(taxable, older ?? taxable)];
}

const pensionGap = { path: "njTaxablePension", reason: "Enter NJ line 20a after basis recovery, or zero (#696)" };
const recoveryGap = {
  path: "njTaxableRecovery",
  reason: "Enter the federally taxable part of NJ prior payments, or zero (#794)",
};

function invalidAmounts(u: FilingUnit, unbounded: boolean) {
  // Federal taxable payments can be below line 20a after NJ finishes recovering basis.
  if (
    unbounded ||
    u.adults.some(
      a =>
        a.njGrossPension !== undefined &&
        a.njGrossPension <
          Math.max(a.annualQualifyingPension ?? 0, typeof a.njTaxablePension === "number" ? a.njTaxablePension : 0),
    )
  )
    return pensionGap;
  if ((u.njTaxableRecovery ?? 0) > (u.njPropertyPayments ?? 0)) return recoveryGap;
}

// Keep the pension and special-exclusion uncertainties together. Both can change
// line 29, refundable credits, the Worksheet H winner and the federal election.
function uncertain(u: FilingUnit, p: Fields, facts: JurisdictionInputs) {
  const unknown = u.adults.filter(
    a =>
      (a.annualQualifyingPension || a.njGrossPension) &&
      (a.njTaxablePension === "unclassified" ||
        ((!facts.ordinaryPrivatePension || a.njGrossPension !== undefined) && a.njTaxablePension === undefined)),
  );
  const pension = unknown.length > 0;
  const unbounded = unknown.some(a => a.njGrossPension === undefined);
  const special =
    u.njSpecialExclusion === undefined &&
    !hasBenefitStatements(u) &&
    u.adults.some(a => a.age >= number(p, "pension-age", "years"));
  const bill = facts.annualOwnerTax;
  const net = facts.propertyReliefAlreadyIncluded && bill.status === "available" && bill.origin === "User-entered";
  const embedded = net && facts.njEmbeddedRelief === undefined && u.njPropertyPayments !== 0;
  const worksheet =
    !facts.seniorLaunchParcel &&
    u.njWorksheetH === undefined &&
    bill.status === "available" &&
    (bill.value > 0 || embedded || (net && (facts.njEmbeddedRelief ?? 0) > 0)) &&
    u.adults.some(
      a =>
        a.age >= number(p, "senior-age", "years") ||
        a.legallyBlind ||
        a.njDisabled ||
        a.njPensionDisability ||
        possiblePriorFreeze(a),
    );
  const [min, max] = careWages(u, number(p, "pension-age", "years"));
  return { pension, unbounded, special, worksheet, embedded, care: min !== max };
}

// Calculation-local inputs for the household path. Filed returns hold federal lines fixed.
export const njPricing = Symbol("NJ net bill pricing");
export interface NjPricing {
  withSales?: (embedded: number, recovery: number | undefined, election: ScoredElection) => Covered<number>;
}
type Priced = ScoredElection | { total: number; next: BaseRuleContext };

// A complete election can still cover several recoveries and scores within tolerance.
// Keep their bounds on the trial result, never on the saved household.
const njRange = Symbol("NJ election bounds");
type NjRange = { low: number; high: number; leastRecovery: number; mostRecovery: number };
export function njElectionRange(election: ScoredElection & { [njRange]?: NjRange }) {
  return election[njRange];
}

export function njProxyRecoveries(home: JurisdictionData, income: Covered<ScoredElection>) {
  if (income.status === "complete") {
    const range = njElectionRange(income.value);
    return range
      ? [range.leastRecovery, range.mostRecovery]
      : [income.value.federal.additionalLines.schedule1Line8z ?? 0];
  }
  // A missing home total proves nothing about the recovery for a destination.
  const base = home.incomeTax.base;
  const rule = base.status === "available" && base.programs.find(p => p.program === "nj-resident-base-v2");
  if (!rule) return [0];
  const ceiling = covered(() => number(rule.params, "owner-anchor-maximum", "USD/year"));
  return ceiling.status === "complete" ? [0, ceiling.value] : [0];
}

// With fixed receipts and recovery, each cent embedded removes one cent of cash.
// Group cents by the actual rounded Worksheet H input. Within each group the only
// other change is a nondecreasing SALT deduction. If tax excluding cash differs
// at the ends, check every intervening cent too.
function* levyBands(bill: number, end: number) {
  for (let first = 1; first <= end; ) {
    const h = Math.round(decimalSum(bill, first / 100));
    const next = Math.ceil(decimalProduct(decimalSum(h, 0.5, -bill), 100));
    const last = Math.min(end, Math.max(first, next - 1));
    yield { first, last };
    first = last + 1;
  }
}

export function priceNj<T extends Priced>(
  u: FilingUnit,
  p: Fields,
  facts: JurisdictionInputs & { [njPricing]?: NjPricing },
  price: (j: JurisdictionInputs) => Covered<T>,
  score: (v: T) => number,
  household = false,
): Covered<T> {
  if (facts.northeastClaimBound) return price(facts);
  const { pension, unbounded, special, worksheet, embedded, care } = uncertain(u, p, facts);
  const invalid = invalidAmounts(u, unbounded);
  if (invalid) return { status: "incomplete", gaps: [invalid] };
  const cash = u.njPropertyPayments;
  const recovery = household && cash && u.njTaxableRecovery === undefined;
  const common = {
    ...facts,
    northeastClaimBound: "common" as const,
    ...(household &&
      (cash !== undefined || facts.seniorLaunchParcel) && { njTaxableRecovery: u.njTaxableRecovery ?? 0 }),
  };
  const result = price(njLevyInputs(common));
  if (result.status === "incomplete" || (!pension && !special && !worksheet && !care && !recovery && !embedded))
    return result;
  let low = score(result.value),
    high = low;
  const recovered = (v: T) => ("federal" in v ? (v.federal.additionalLines.schedule1Line8z ?? 0) : 0);
  let leastRecovery = recovered(result.value);
  let mostRecovery = leastRecovery;
  const variants: JurisdictionInputs[] = [common];
  function vary(change: Partial<JurisdictionInputs>) {
    variants.push(...variants.map(v => ({ ...v, ...change })));
  }
  // A previous PAS assessment can exceed this year's bill. Above the cap the election is unchanged.
  if (worksheet) variants.push({ ...common, njFreezeBound: "floor" }, { ...common, njFreezeBound: "cap" });
  if (recovery) vary({ njTaxableRecovery: cash });
  if (special || care) vary({ northeastClaimBound: "maximum" });
  if (pension) {
    const original = variants.slice();
    for (const northeastPensionBound of ["taxable", "exempt"] as const)
      variants.push(...original.map(v => ({ ...v, northeastPensionBound })));
  }
  const pricing = household ? facts[njPricing] : undefined;
  function* trials() {
    for (const variant of variants) {
      if (variant !== common) yield { variant, trial: price(njLevyInputs(variant)) };
      if (!embedded) continue;
      const max = cash ?? number(p, "owner-anchor-maximum", "USD/year");
      const end = Math.floor(decimalProduct(max, 100));
      const bill = variant.annualOwnerTax;
      if (end < 1 || bill.status !== "available") continue;
      function* sample(cents: number) {
        const next = { ...variant, njEmbeddedRelief: cents / 100 };
        const trial = price(njLevyInputs(next));
        yield { variant: next, trial };
        return trial.status === "complete" ? decimalSum(score(trial.value), -cents / 100) : undefined;
      }

      // Try the ceiling first for a quick material result. A fully offset bill
      // qualifies for the credit from the first cent even if H rounds to zero.
      const ceiling = yield* sample(end);
      if (cash === undefined) {
        if (end > 1) yield* sample(1);
        // Re-elect every possible whole-dollar proxy award. Neither a capped H
        // nor identical endpoint taxes establish what happens to federal credits.
        const middle = Math.floor(max / 2) * 100;
        if (middle) yield* sample(middle);
        for (let cents = 100; cents < end; cents += 100) {
          if (cents !== middle) yield* sample(cents);
        }
      } else {
        for (const { first, last } of levyBands(bill.value, end)) {
          if (first === end) break;
          const left = yield* sample(first);
          if (first === last) continue;
          const right = last === end ? ceiling : yield* sample(last);
          if (left === right) continue;
          for (let cents = first + 1; cents < last; cents++) yield* sample(cents);
        }
      }
    }
  }
  for (const { variant, trial } of trials()) {
    if (trial.status === "incomplete") return trial;
    let total = score(trial.value);
    if (pricing?.withSales && "federal" in trial.value) {
      const priced = pricing.withSales(variant.njEmbeddedRelief ?? 0, variant.njTaxableRecovery, trial.value);
      if (priced.status === "incomplete") return priced;
      total = priced.value;
    }
    low = Math.min(low, total);
    high = Math.max(high, total);
    const amount = recovered(trial.value);
    leastRecovery = Math.min(leastRecovery, amount);
    mostRecovery = Math.max(mostRecovery, amount);
    if (decimalSum(high, -low) > materiality.annualTaxUsd) {
      const gaps = [];
      if (pension) gaps.push(pensionGap);
      if (recovery) gaps.push(recoveryGap);
      if (worksheet)
        gaps.push({ path: "njWorksheetH", reason: "Enter the NJ Worksheet H tax after Senior Freeze (#794)" });
      if (embedded)
        gaps.push({
          path: "njEmbeddedRelief",
          reason: "Enter ANCHOR and Stay NJ included in the bill, or zero (#794)",
        });
      if (special)
        gaps.push({
          path: "njSpecialExclusion",
          reason: "Confirm NJ Worksheet D special exclusion eligibility (#696)",
        });
      if (care)
        gaps.push({
          path: "njFirstWorkerExcludedCareBenefits",
          reason: "Allocate joint NJ care wages for Worksheet D (#700)",
        });
      return { status: "incomplete", gaps };
    }
  }
  if (household && hasBenefitStatements(u))
    return { ...result, value: { ...result.value, [njRange]: { low, high, leastRecovery, mostRecovery } } };
  return result;
}

// For supplied federal lines, price both Worksheet H columns before comparing tax.
export function filedNjContext(context: BaseRuleContext, rule: StateBaseRuleWithCandidates) {
  const { input, program } = context;
  if (input.jurisdictionInputs.northeastClaimBound) return context;
  const { pension, unbounded, special, worksheet, embedded, care } = uncertain(
    input.filingUnit,
    program.params,
    input.jurisdictionInputs,
  );
  const invalid = invalidAmounts(input.filingUnit, unbounded);
  if (invalid) throw new CoverageError(invalid.path, invalid.reason);
  if (!pension && !special && !worksheet && !embedded && !care && !unconfirmedNjRental(input))
    return { ...context, input: { ...input, jurisdictionInputs: njLevyInputs(input.jurisdictionInputs) } };
  const credits = createStateCreditCalculator({ federalData: context.options.federalData });
  // The refundable NJ EITC depends only on the fixed federal lines, so it cancels from
  // every comparison. A standalone Worksheet H need not reconstruct federal age limits.
  const income = input.data.incomeTax;
  const data =
    income.credits.status === "available"
      ? {
          ...input.data,
          incomeTax: {
            ...income,
            credits: {
              ...income.credits,
              programs: income.credits.programs.filter(c => c.program !== "nj-earned-income"),
            },
          },
        }
      : input.data;
  const result = priceNj(
    input.filingUnit,
    program.params,
    input.jurisdictionInputs,
    facts => {
      const variant = { ...input, jurisdictionInputs: facts };
      const next = { ...context, input: variant };
      let total = Infinity;
      for (const {
        bases: [base],
      } of rule.candidates(next)) {
        const schedule = calculateStateSchedule({ ...variant, base });
        if (schedule.status === "incomplete") return schedule;
        const tax = credits({ ...variant, data, base, schedule: schedule.value });
        if (tax.status === "incomplete") return tax;
        total = Math.min(total, tax.value.netIncomeTax);
      }
      return { status: "complete", value: { total, next } };
    },
    v => v.total,
  );
  if (result.status === "incomplete") throw new CoverageError(result.gaps[0].path, result.gaps[0].reason);
  return result.value.next;
}
