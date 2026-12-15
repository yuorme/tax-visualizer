import materiality from "../../../../../data/us/materiality.json" with { type: "json" };
import { attainedAge, type FilingUnit, type UsScenario } from "../../../contracts/household.ts";
import type { JurisdictionInputs, StateBaseInput } from "../../../contracts/stages.ts";
import type { CoverageGap, Covered } from "../../../contracts/values.ts";
import type { FederalData } from "../../../data/schema.ts";
import { CoverageError, covered, type Fields, number } from "../../federal/parameters.ts";
import { minCombinedBox5 } from "../../federal/seniors.ts";
import type { ScoredElection } from "../../household/elections.ts";
import { decimalProduct, decimalSum } from "../../wage-arithmetic.ts";
import { roundPercent, roundShare } from "../federal-deduction/rounding.ts";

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
  joint?: { combined: number; firstIncome: number };
  reliefAt?: (first: number, pensions: PensionMap) => number;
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
  const totalTaxable = Math.round(decimalSum(...adults.map(a => a.socialSecurityBenefits?.taxable ?? 0)));
  const defaultNet = adults.map(a => Math.max(0, rawBenefitMax(a.socialSecurityBenefits)));
  const totalDefaultNet = decimalSum(...defaultNet);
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
  const exemptPension = decimalSum(type?.military ?? 0, type?.railroad ?? 0);
  const publicPension = type?.public ?? 0;
  const privatePension = decimalSum(adult.annualQualifyingPension ?? 0, -publicPension, -exemptPension);
  if (privatePension < 0)
    throw new CoverageError("moPensions", "Classified pensions exceed this recipient's taxable pension");
  return {
    publicPension,
    privatePension,
    modification: decimalSum(exemptPension, adult.railroadEquivalentBenefits?.taxable ?? 0),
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
  const privateLimit = number(p, joint ? "private-joint-threshold" : "private-single-threshold", "USD/year");
  function classify(allocation: number, pensions: JurisdictionInputs["moPensions"]) {
    let privatePension = 0;
    let publicAndBenefits = 0;
    const recipients = adults.map((a, i) => {
      const pension = a.annualQualifyingPension ?? 0;
      const type = pensions?.[a.id];
      if (taxableBeforeRetirement && pension && !type && !facts.ordinaryPrivatePension)
        throw new CoverageError(MO_PENSION_GAP.path, MO_PENSION_GAP.reason);
      const classified = moClassifiedRetirement(a, pensions);
      const taxable = i === 0 ? allocation : totalTaxable - allocation;
      if (taxableBeforeRetirement && taxable && a.age < benefitAge && facts.moFullYearSsdi?.[a.id] === undefined)
        throw new CoverageError(
          "moFullYearSsdi",
          "MO-A requires full-year SSDI status for this benefit recipient (#794)",
        );
      const ss = a.age >= benefitAge || facts.moFullYearSsdi?.[a.id] ? taxable : 0;
      publicAndBenefits = decimalSum(publicAndBenefits, Math.max(ss, Math.min(classified.publicPension, publicCap)));
      privatePension = decimalSum(privatePension, Math.min(classified.privatePension, privateCap));
      return { income: pension + taxable, modification: classified.modification };
    });
    const modifications = decimalSum(...recipients.map(a => a.modification));
    const phaseout = Math.max(0, decimalSum(line6, -modifications, -totalTaxable, -privateLimit));
    const exemption = decimalSum(publicAndBenefits, Math.max(0, decimalSum(privatePension, -phaseout)));
    return { recipients, modifications, exemption };
  }
  const result = classify(first, facts.moPensions);
  const { modifications, exemption } = result;
  if (audit) {
    if (joint)
      audit.reliefAt ??= (allocation, pensions) => {
        const variant = classify(allocation, pensions);
        return decimalSum(variant.modifications, variant.exemption);
      };
    // Single returns round Part 3 before subtracting it. Joint returns round the allocated subtotal.
    include(audit.relief, decimalSum(modifications, joint ? exemption : Math.round(exemption)));
  }
  return result;
}

type PensionChoice = NonNullable<JurisdictionInputs["moPensions"]>[string];

/** Candidate first-spouse Social Security allocations including endpoints and MO-A public/private kink points. */
function moFirstCandidates(
  unit: FilingUnit,
  facts: JurisdictionInputs,
  firstBounds: MoFirstBounds,
  publicCap: number,
  privateCap: number,
  military?: number[],
): number[] {
  if (firstBounds.min === firstBounds.max) return [firstBounds.min];
  const { min, max, totalTaxable } = firstBounds;
  const clamp = (v: number) => Math.max(min, Math.min(max, v));
  const candidates = new Set<number>([min, max, clamp(firstBounds.defaultFirst)]);
  const [a0, a1] = unit.adults;
  for (const [index, adult] of [a0, a1].entries()) {
    const pension = decimalSum(adult.annualQualifyingPension ?? 0, -(military?.[index] ?? 0));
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
  section?: { military: number[]; privateCap: number; publicCap: number },
): NonNullable<JurisdictionInputs["moPensions"]>[] {
  const base = facts.moPensions ?? {};
  const unclassified = moUnclassifiedAdults(unit, facts);
  if (!unclassified.length) return [base];
  let maps: NonNullable<JurisdictionInputs["moPensions"]>[] = [base];
  for (const adult of unclassified) {
    const index = unit.adults.indexOf(adult);
    const military = section?.military[index] ?? 0;
    const rest = decimalSum(adult.annualQualifyingPension ?? 0, -military);
    const splits = new Set([0, rest, Math.min(rest, ssPerAdult[index])]);
    if (section) {
      splits.add(Math.min(rest, section.publicCap));
      splits.add(Math.max(0, decimalSum(rest, -section.privateCap)));
    }
    const choices: PensionChoice[] = Array.from(splits, amount => ({ public: amount, military }));
    if (!section) choices.push({ public: 0, military: rest });
    maps = maps.flatMap(current => choices.map(choice => ({ ...current, [adult.id]: choice })));
  }
  return maps;
}

type PensionMap = NonNullable<JurisdictionInputs["moPensions"]>;

// With positive combined income, the first share rises with first-spouse taxable benefits
// and second-spouse Part 1 exemptions, and falls with first-spouse Part 1 exemptions.
// Project the requested percentage onto each input at the favorable opposite corners.
function shareLimits(joint: NonNullable<MoAudit["joint"]>, bounds: MoFirstBounds, pensions: number[], percent: number) {
  const low = [-Math.round(pensions[0] * 100), 0, bounds.min];
  const high = [0, Math.round(pensions[1] * 100), bounds.max];
  const share = ([negativeFirst, second, first]: number[]) => {
    const combined = decimalSum(joint.combined, negativeFirst / 100, -second / 100);
    const income = decimalSum(joint.firstIncome, negativeFirst / 100, first, -bounds.defaultFirst);
    return Math.min(100, roundPercent(Math.max(0, income), combined));
  };
  function crossing(i: number, other: number[], target: number) {
    const point = [...other];
    let lo = low[i];
    let hi = high[i] + 1;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      point[i] = mid;
      if (share(point) < target) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }
  const min = low.map((_, i) => crossing(i, high, percent));
  const max = high.map((_, i) => crossing(i, low, percent + 1) - 1);
  if (min.some((v, i) => v > max[i])) return;
  return {
    first: { ...bounds, min: min[2], max: max[2] },
    least: [-max[0] / 100, min[1] / 100],
    most: [-min[0] / 100, max[1] / 100],
  };
}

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
  const pensions = unit.adults.map(a => (unknown.includes(a) ? (a.annualQualifyingPension ?? 0) : 0));
  const ssAt = (first: number) =>
    unit.adults.map((a, i) =>
      a.age >= benefitAge || facts.moFullYearSsdi?.[a.id] ? (i ? bounds.totalTaxable - first : first) : 0,
    );
  function partOne(amounts: number[]) {
    const map: PensionMap = { ...facts.moPensions };
    for (const a of unknown) map[a.id] = { public: 0, military: amounts[unit.adults.indexOf(a)] };
    return map;
  }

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
      for (const map of moPensionCornerMaps(unit, facts, ssAt(first))) observe(first, map, gap);
    }
  }

  if (standardDominates(unit, audit, elections)) return baseline.result;
  const { percent, relief } = audit;
  if (!Number.isFinite(percent.min)) include(percent, 100);
  const routes: Range[] = [];
  // For a fixed share and preliminary payment, more relief cannot increase either column's
  // chart tax. Bound line 12 independently by the two extreme Part 1 modifications.
  function probe(value: number, share: number, lower: boolean, amounts: number[]) {
    const collector = auditReturn();
    collector.routes = [];
    const choice = price(
      {
        ...common,
        moAudit: collector,
        moChart: { relief: value, percent: share },
        moPensions: partOne(amounts),
        moPtcAwardBound: lower ? "high" : "low",
      },
      amounts.some(Boolean),
    );
    const scores = collector.routes.length ? collector.routes.map(r => r.score) : [choice.score()];
    for (const [i, score] of scores.entries()) {
      routes[i] ??= emptyRange();
      include(routes[i], score);
    }
  }

  // Form 5695 can change the allocation between elections. Only project a common
  // line 6 when its inputs are fixed and the denominator stays positive.
  const { joint, reliefAt } = audit;
  const variablePremium =
    elections.length > 0 &&
    unit.adults.some(a => a.healthPremiumTreatment === "after-tax" && a.annualHealthPremium !== 0);
  const project =
    !variablePremium &&
    percent.min !== percent.max &&
    joint &&
    joint.combined > decimalSum(...pensions) &&
    pensions.every(v => Math.round(v * 100) / 100 === v);
  for (let p = percent.min; p <= percent.max; p++) {
    let least = pensions.map(() => 0);
    let most = pensions;
    let interval = relief;
    if (project && joint && reliefAt) {
      const limits = shareLimits(joint, bounds, pensions, p);
      if (!limits) continue;
      ({ least, most } = limits);
      interval = emptyRange();
      // Part 1 relief rises by one per dollar moved out of Part 3. Part 3 can lose
      // at most that dollar. Thus only the two Part 1 endpoints can be extremal.
      for (const military of [least, most]) {
        const section = { military, privateCap, publicCap };
        for (const first of moFirstCandidates(unit, facts, limits.first, publicCap, privateCap, military)) {
          for (const map of moPensionCornerMaps(unit, facts, ssAt(first), section))
            include(interval, reliefAt(first, map));
        }
      }
    }
    const min = Math.floor(decimalProduct(interval.min, 100));
    const max = Math.ceil(decimalProduct(interval.max, 100));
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
      probe(start / 100, p, false, least);
      probe(((sorted[i + 1] ?? max + 1) - 1) / 100, p, true, most);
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
