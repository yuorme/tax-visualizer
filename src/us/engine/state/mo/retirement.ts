import materiality from "../../../../../data/us/materiality.json" with { type: "json" };
import { attainedAge, type FilingUnit, type UsScenario } from "../../../contracts/household.ts";
import type { JurisdictionInputs, StateBaseInput } from "../../../contracts/stages.ts";
import type { CoverageGap, Covered } from "../../../contracts/values.ts";
import type { FederalData } from "../../../data/schema.ts";
import { CoverageError, covered, type Fields, number } from "../../federal/parameters.ts";
import { minCombinedBox5 } from "../../federal/seniors.ts";
import type { ScoredElection } from "../../household/elections.ts";
import { decimalSum } from "../../wage-arithmetic.ts";
import { roundShare } from "../federal-deduction/rounding.ts";

interface MoFirstBounds {
  totalTaxable: number;
  defaultFirst: number;
  min: number;
  max: number;
  uncertain: boolean;
}

interface MoAudit {
  taxable: boolean;
  params?: Fields;
  first?: MoFirstBounds;
  relief: Range;
  percent: Range;
  routes?: ScoredElection[];
  preliminary: Map<string, (relief: number, percent: number) => number>;
}

interface Range {
  min: number;
  max: number;
}

function emptyRange(): Range {
  return { min: Infinity, max: -Infinity };
}

function include(range: Range, value: number) {
  range.min = Math.min(range.min, value);
  range.max = Math.max(range.max, value);
}

function auditReturn(): MoAudit {
  return { taxable: false, relief: emptyRange(), percent: emptyRange(), preliminary: new Map() };
}

declare module "../../../contracts/stages.ts" {
  interface JurisdictionInputs {
    /** Filed MO-A classification by recipient. The remainder is ordinary private pension. */
    moPensions?: NonNullable<UsScenario["homeOverrides"]>["moPensions"];
    moFullYearSsdi?: Record<string, boolean>;
    /** Established claim-year disability, veteran or surviving-spouse eligibility under §135.010. */
    moPtcEligible?: boolean;
    moPtcHouseholdIncome?: number;
    /** Price joint pension and claim uncertainty on a complete household return. */
    moPtcAwardBound?: "low" | "high";
    /** Internal bound-pricing override for MO-A Part 3 Section C first-spouse taxable Social Security. */
    moSocialSecurityFirst?: number;
    /** Price a chart subtotal independently of the rounded spouse share and line 12 band. */
    moChart?: { relief: number; percent: number };
    /** Internal collector for Missouri household bound pricing. */
    moAudit?: MoAudit;
  }
}

export const MO_PENSION_GAP: CoverageGap = {
  path: "moPensions",
  reason: "Identify public, military, railroad and private pensions for MO-A (#794)",
};

export const MO_NET_BENEFIT_GAP: CoverageGap = {
  path: "socialSecurityBenefits.nontaxable",
  reason: "MO-A needs both spouses' net benefits after repayments (#794)",
};

function rawBenefitMax(b: FilingUnit["adults"][number]["socialSecurityBenefits"]): number {
  if (!b) return 0;
  return b.nontaxable === undefined ? b.gross : decimalSum(b.taxable, b.nontaxable);
}

function moSocialSecurityFirstBounds(unit: FilingUnit, federalData?: FederalData, agi?: number): MoFirstBounds {
  const { adults, filingStatus } = unit;
  const totalTaxable = Math.round(adults.reduce((sum, a) => sum + (a.socialSecurityBenefits?.taxable ?? 0), 0));
  const defaultNet = adults.map(a => Math.max(0, rawBenefitMax(a.socialSecurityBenefits)));
  const totalDefaultNet = defaultNet.reduce((sum, n) => sum + n, 0);
  const defaultFirst = totalDefaultNet ? roundShare(totalTaxable, defaultNet[0], totalDefaultNet) : 0;
  const joint = filingStatus === "married-filing-jointly" && adults.length === 2;
  const hasMissingNet =
    joint &&
    totalTaxable > 0 &&
    defaultNet.every(n => n > 0) &&
    adults.some(
      a =>
        a.socialSecurityBenefits?.nontaxable === undefined &&
        a.socialSecurityBenefits?.gross !== a.socialSecurityBenefits?.taxable,
    );
  if (!hasMissingNet) return { totalTaxable, defaultFirst, min: defaultFirst, max: defaultFirst, uncertain: false };
  const minBox5 = minCombinedBox5(unit, federalData, agi);
  const ssRawMax = adults.map(a => rawBenefitMax(a.socialSecurityBenefits));
  const rrRawMax = decimalSum(...adults.map(a => rawBenefitMax(a.railroadEquivalentBenefits)));
  const ssRawMin = adults.map((a, i) => {
    const b = a.socialSecurityBenefits;
    if (!b || b.nontaxable !== undefined) return ssRawMax[i];
    const indivMin = b.taxable > 0 ? b.taxable : -Infinity;
    const otherMax = decimalSum(ssRawMax[1 - i], rrRawMax);
    return Math.min(ssRawMax[i], Math.max(indivMin, decimalSum(minBox5, -otherMax)));
  });
  const netMin = ssRawMin.map(v => Math.max(0, v));
  const netMax = ssRawMax.map(v => Math.max(0, v));
  const minDen = decimalSum(netMin[0], netMax[1]);
  const maxDen = decimalSum(netMax[0], netMin[1]);
  const min = minDen > 0 ? roundShare(totalTaxable, netMin[0], minDen) : 0;
  const max = maxDen > 0 ? roundShare(totalTaxable, netMax[0], maxDen) : 0;
  return { totalTaxable, defaultFirst, min, max, uncertain: min < max };
}

function moUnclassifiedAdults(unit: FilingUnit, facts: JurisdictionInputs) {
  if (facts.ordinaryPrivatePension) return [];
  return unit.adults.filter(a => (a.annualQualifyingPension ?? 0) > 0 && !facts.moPensions?.[a.id]);
}

/** MO-A Part 1 retirement subtractions precede the line 6 AGI lookup on MO-1040. */
export function moClassifiedRetirement(
  adult: StateBaseInput["filingUnit"]["adults"][number],
  pensions: JurisdictionInputs["moPensions"],
) {
  const type = pensions?.[adult.id];
  const exemptPension = (type?.military ?? 0) + (type?.railroad ?? 0);
  const publicPension = type?.public ?? 0;
  const privatePension = (adult.annualQualifyingPension ?? 0) - (publicPension + exemptPension);
  if (privatePension < 0)
    throw new CoverageError("moPensions", "Classified pensions exceed this recipient's taxable pension");
  return {
    publicPension,
    privatePension,
    modification: exemptPension + (adult.railroadEquivalentBenefits?.taxable ?? 0),
  };
}

export function moAdditionalStandard(input: StateBaseInput, p: Fields) {
  const { adults, filingStatus } = input.filingUnit;
  const age = number(p, "additional-standard-age", "years");
  const boxes = adults.reduce((sum, a) => sum + Number(attainedAge(a) >= age) + Number(!!a.legallyBlind), 0);
  return (
    boxes *
    number(
      p,
      filingStatus === "married-filing-jointly" ? "additional-standard-joint" : "additional-standard-single",
      "USD/year",
    )
  );
}

export function moRetirement(
  input: StateBaseInput,
  p: Fields,
  line6: number,
  deduction: number,
  standard: number,
  federalData?: FederalData,
) {
  const { adults, filingStatus } = input.filingUnit;
  const facts = input.jurisdictionInputs;
  const joint = filingStatus === "married-filing-jointly";
  // If the elected deduction already absorbs all income, every pension classification produces zero chart tax.
  // MO-PTS independently restores nontaxable net benefits and exempt retirement income.
  // In the household election, a zero-tax standard return dominates an itemization producing positive tax.
  const federalAgi = (input.federal.pass === "final" ? input.federal.lines : input.federal.linesBeforeIncomeTaxSalt)
    .adjustedGrossIncome;
  const boundedHousehold = input.federalCareSource === "household" && line6 <= standard && federalAgi <= standard;
  const taxableBeforeRetirement = line6 > deduction && !boundedHousehold;
  const benefitAge = number(p, "benefit-age", "years");
  const privateCap = number(p, "private-cap", "USD/year");
  const publicCap = number(p, "public-cap", "USD/year");
  const firstBounds = moSocialSecurityFirstBounds(input.filingUnit, federalData, federalAgi);
  const audit = facts.moAudit;
  if (audit) {
    audit.taxable ||= taxableBeforeRetirement;
    audit.params = p;
    audit.first = firstBounds;
  }
  const { totalTaxable } = firstBounds;
  const first = facts.moSocialSecurityFirst ?? firstBounds.defaultFirst;
  if (!audit && facts.moSocialSecurityFirst === undefined && taxableBeforeRetirement && firstBounds.uncertain) {
    throw new CoverageError(MO_NET_BENEFIT_GAP.path, MO_NET_BENEFIT_GAP.reason);
  }
  let privatePension = 0;
  let publicAndBenefits = 0;
  const recipients = adults.map((a, i) => {
    const pension = a.annualQualifyingPension ?? 0;
    const type = facts.moPensions?.[a.id];
    if (taxableBeforeRetirement && pension && !type && !facts.ordinaryPrivatePension)
      throw new CoverageError(MO_PENSION_GAP.path, MO_PENSION_GAP.reason);
    const classified = moClassifiedRetirement(a, facts.moPensions);
    const taxable = i === 0 ? first : totalTaxable - first;
    if (taxableBeforeRetirement && taxable && a.age < benefitAge && facts.moFullYearSsdi?.[a.id] === undefined)
      throw new CoverageError(
        "moFullYearSsdi",
        "MO-A requires full-year SSDI status for this benefit recipient (#794)",
      );
    const ss = a.age >= benefitAge || facts.moFullYearSsdi?.[a.id] ? taxable : 0;
    publicAndBenefits += ss + Math.max(0, Math.min(classified.publicPension, publicCap) - ss);
    privatePension += Math.min(classified.privatePension, privateCap);
    return { income: pension + taxable, modification: classified.modification };
  });
  const modifications = recipients.reduce((sum, a) => sum + a.modification, 0);
  const privateLimit = number(p, joint ? "private-joint-threshold" : "private-single-threshold", "USD/year");
  const exemption =
    publicAndBenefits + Math.max(0, privatePension - Math.max(0, line6 - modifications - totalTaxable - privateLimit));
  // Single returns round Part 3 before subtracting it. Joint returns round the allocated subtotal.
  if (audit) include(audit.relief, modifications + (joint ? exemption : Math.round(exemption)));
  return { recipients, modifications, exemption };
}

type PensionChoice = NonNullable<JurisdictionInputs["moPensions"]>[string];

function adultPensionCorners(pension: number, ss: number): PensionChoice[] {
  const choices: PensionChoice[] = [{ public: 0 }, { public: 0, military: pension }, { public: pension }];
  if (ss > 0 && ss < pension) choices.push({ public: ss });
  return choices;
}

/** Candidate first-spouse Social Security allocations including endpoints and MO-A public/private kink points. */
function moFirstCandidates(
  unit: FilingUnit,
  facts: JurisdictionInputs,
  firstBounds: MoFirstBounds,
  publicCap: number,
  privateCap: number,
): number[] {
  if (!firstBounds.uncertain) return [firstBounds.defaultFirst];
  const { min, max, totalTaxable } = firstBounds;
  const clamp = (v: number) => Math.max(min, Math.min(max, v));
  const candidates = new Set<number>([min, max, clamp(firstBounds.defaultFirst)]);
  const [a0, a1] = unit.adults;
  for (const [index, adult] of [a0, a1].entries()) {
    const pension = adult.annualQualifyingPension ?? 0;
    const fixedPub = facts.moPensions?.[adult.id]?.public ?? 0;
    const kinks = [
      Math.min(fixedPub, publicCap),
      Math.min(pension, publicCap),
      pension,
      Math.max(0, pension - privateCap),
    ];
    for (const k of kinks) {
      if (k <= 0) continue;
      const at = index === 0 ? k : totalTaxable - k;
      candidates.add(clamp(Math.floor(at)));
      candidates.add(clamp(Math.ceil(at)));
    }
  }
  return [...candidates].sort((a, b) => a - b);
}

/** Build the feasible corner/kink pension maps over all unclassified adults, preserving classified spouses. */
function moPensionCornerMaps(
  unit: FilingUnit,
  facts: JurisdictionInputs,
  ssPerAdult: readonly number[],
): NonNullable<JurisdictionInputs["moPensions"]>[] {
  const base = facts.moPensions ?? {};
  const unclassified = moUnclassifiedAdults(unit, facts);
  if (!unclassified.length) return [base];
  let maps: NonNullable<JurisdictionInputs["moPensions"]>[] = [base];
  for (const adult of unclassified) {
    const index = unit.adults.indexOf(adult);
    const choices = adultPensionCorners(adult.annualQualifyingPension ?? 0, ssPerAdult[index] ?? 0);
    maps = maps.flatMap(current => choices.map(choice => ({ ...current, [adult.id]: choice })));
  }
  return maps;
}

type PensionMap = NonNullable<JurisdictionInputs["moPensions"]>;

function tooWide(r: Range) {
  return decimalSum(r.max, -r.min) > materiality.annualTaxUsd;
}

function fail(gap: CoverageGap): never {
  throw new CoverageError(gap.path, gap.reason);
}

// Avoid scanning thousands of losing itemized payments when even the least retirement
// relief leaves the whole standard subtotal in the zero bracket. With no Form 5695
// premium adjustment, all elections have the same MO-PTS award for a given claim.
function standardDominates(unit: FilingUnit, audit: MoAudit, elections: ScoredElection[]) {
  const standard = elections.find(e => e.elections.federal === "standard");
  const chart = audit.preliminary.get("standard");
  if (!standard || !chart || standard.federal.alternativeMinimumTax) return false;
  if (unit.adults.some(a => a.healthPremiumTreatment === "after-tax")) return false;
  if (chart(audit.relief.min, 100) > 0) return false;
  // Charge every column the entire preliminary subtotal. Local and property taxes
  // are already in the baseline deduction. SALT can add at most the extra payment.
  const extra = unit.adults.length * Math.max(...Array.from(audit.preliminary.values(), tax => tax(0, 100)));
  return elections.every(e => {
    const increase = e.elections.federal === "itemized-income-tax" ? extra : 0;
    return e.federal.deduction + increase <= standard.federal.deduction;
  });
}

/** The filed price is one fixed route. A household must also bound every competing deduction election. */
export function priceMoBounds<T>(
  unit: FilingUnit,
  facts: JurisdictionInputs,
  price: (inputs: JurisdictionInputs, modified: boolean) => { result: T; score: () => number },
): T {
  const unknown = moUnclassifiedAdults(unit, facts);
  const potential = moSocialSecurityFirstBounds(unit);
  if (!unknown.length && !potential.uncertain) return price(facts, false).result;

  const audit = auditReturn();
  const common = { ...facts, ordinaryPrivatePension: true, moAudit: audit };
  audit.routes = [];
  const baseline = price(common, false);
  const elections = audit.routes;
  audit.routes = undefined;
  const { params, first: bounds } = audit;
  if (!audit.taxable || !params || !bounds || (!unknown.length && !bounds.uncertain)) return baseline.result;
  const benefitAge = number(params, "benefit-age", "years");
  const publicCap = number(params, "public-cap", "USD/year");
  const privateCap = number(params, "private-cap", "USD/year");
  const gap = unknown.length ? MO_PENSION_GAP : MO_NET_BENEFIT_GAP;
  const observed = emptyRange();
  const firsts = moFirstCandidates(unit, facts, bounds, publicCap, privateCap);
  const exempt: PensionMap = { ...facts.moPensions };
  for (const a of unknown) exempt[a.id] = { public: 0, military: a.annualQualifyingPension };

  // MO-PTS restores Part 1 subtractions. Always carry both award bounds through the entire
  // election, even when Form 5695 makes two candidates' household incomes different.
  const observe = (first: number, pensions: PensionMap | undefined, reason: CoverageGap) => {
    const modified = unknown.some(a => pensions?.[a.id]?.military);
    for (const moPtcAwardBound of ["high", "low"] as const) {
      const variant = price(
        { ...common, moSocialSecurityFirst: first, moPensions: pensions, moPtcAwardBound },
        modified,
      );
      include(observed, variant.score());
      if (tooWide(observed)) fail(reason);
    }
  };
  if (bounds.uncertain) {
    for (const first of firsts) observe(first, facts.moPensions, MO_NET_BENEFIT_GAP);
  }
  if (unknown.length) {
    for (const first of firsts) {
      const ss = unit.adults.map((a, i) =>
        a.age >= benefitAge || facts.moFullYearSsdi?.[a.id] ? (i ? bounds.totalTaxable - first : first) : 0,
      );
      for (const pensions of moPensionCornerMaps(unit, facts, ss)) observe(first, pensions, gap);
    }
  }

  if (standardDominates(unit, audit, elections)) return baseline.result;
  const { percent, relief } = audit;
  if (!Number.isFinite(percent.min)) include(percent, 100);
  const routes: Range[] = [];
  // For a fixed share and preliminary payment, more relief cannot increase either column's
  // chart tax. Bound line 12 independently by the two extreme Part 1 modifications.
  function probe(value: number, share: number, lower: boolean) {
    const collector = auditReturn();
    collector.routes = [];
    const choice = price(
      {
        ...common,
        moAudit: collector,
        moChart: { relief: value, percent: share },
        moPensions: lower ? exempt : facts.moPensions,
        moPtcAwardBound: lower ? "high" : "low",
      },
      lower && unknown.length > 0,
    );
    const scores = collector.routes.length ? collector.routes.map(r => r.score) : [choice.score()];
    for (const [i, score] of scores.entries()) {
      routes[i] ??= emptyRange();
      include(routes[i], score);
    }
  }

  for (let p = percent.min; p <= percent.max; p++) {
    const min = Math.floor(relief.min * 100);
    const max = Math.ceil(relief.max * 100);
    const starts = new Set([min]);
    for (const tax of audit.preliminary.values()) {
      const at = (cents: number) => tax(cents / 100, p);
      // At a fixed spouse share preliminary tax is nonincreasing. Locate the first cent
      // of each new payment even when both endpoints have identical federal income tax.
      const split = (lo: number, hi: number, left: number, right: number) => {
        if (left === right) return;
        if (hi - lo === 1) {
          starts.add(hi);
          return;
        }
        const mid = Math.floor((lo + hi) / 2);
        const middle = at(mid);
        split(lo, mid, left, middle);
        split(mid, hi, middle, right);
      };
      split(min, max, at(min), at(max));
    }
    // Each interval fixes all Schedule A and MO-A Part 2 lines on every route.
    const sorted = [...starts].sort((a, b) => a - b);
    for (const [i, start] of sorted.entries()) {
      probe(start / 100, p, false);
      probe(((sorted[i + 1] ?? max + 1) - 1) / 100, p, true);
    }
  }
  // Each return elects its lowest score. A losing endpoint can still win in the interior.
  const low = Math.min(...routes.map(r => r.min));
  const high = Math.min(...routes.map(r => r.max));
  if (tooWide({ min: Math.min(low, observed.min), max: Math.max(high, observed.max) })) fail(gap);
  return baseline.result;
}

export function priceMissouriElection(
  scenario: UsScenario,
  inputs: JurisdictionInputs,
  price: (inputs: JurisdictionInputs) => Covered<ScoredElection>,
): Covered<ScoredElection> {
  let incomplete: Extract<Covered<ScoredElection>, { status: "incomplete" }> | undefined;
  const priced = covered(() =>
    priceMoBounds(scenario.filingUnit, inputs, facts => {
      const result = price(facts);
      if (result.status === "incomplete") {
        incomplete = result;
        return fail(result.gaps[0]);
      }
      return { result: result.value, score: () => result.value.score };
    }),
  );
  return incomplete ?? priced;
}
