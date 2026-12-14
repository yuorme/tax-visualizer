import materiality from "../../../../../data/us/materiality.json" with { type: "json" };
import { attainedAge, type FilingUnit, type UsScenario } from "../../../contracts/household.ts";
import type { JurisdictionInputs, StateBaseInput } from "../../../contracts/stages.ts";
import type { CoverageGap, Covered } from "../../../contracts/values.ts";
import type { FederalData, JurisdictionData } from "../../../data/schema.ts";
import {
  CoverageError,
  covered,
  type Fields,
  program as federalProgram,
  group,
  number,
} from "../../federal/parameters.ts";
import {
  benefitStatements,
  benefitWorksheet,
  seniorProgram,
  socialSecurityMaxTaxableRate,
} from "../../federal/seniors.ts";
import type { ScoredElection } from "../../household/elections.ts";
import { decimalSum } from "../../wage-arithmetic.ts";
import { roundShare } from "../federal-deduction/rounding.ts";

export interface MoFirstBounds {
  totalTaxable: number;
  defaultFirst: number;
  min: number;
  max: number;
  uncertain: boolean;
}

export interface MoAudit {
  taxableBeforeRetirement: boolean;
  firstBounds?: MoFirstBounds;
  publicCap?: number;
  privateCap?: number;
  benefitAge?: number;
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
    moSocialSecurityBound?: "default" | "min" | "max";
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

function moneyCents(value: number): bigint {
  if (value < 0) return -moneyCents(-value);
  const [coefficient, exponent = "0"] = String(value).split("e");
  const [whole, fraction = ""] = coefficient.split(".");
  const digits = BigInt(whole + fraction);
  const shift = Number(exponent) + 2 - fraction.length;
  if (shift >= 0) return digits * 10n ** BigInt(shift);
  const divisor = 10n ** BigInt(-shift);
  return (digits + divisor / 2n) / divisor;
}

/**
 * Lower bound on combined net Box 5 Social Security and Railroad Tier 1 benefits under IRC §86 / IRS Pub. 915.
 * Uses the unconditional statutory upper-rate cap and tightens with Worksheet 1 when modeled income reaches line 6b.
 */
export function moMinBox5(unit: FilingUnit, federalData: FederalData | undefined, agi?: number): number {
  const statements = benefitStatements(unit);
  const totalTaxable = statements.length ? decimalSum(...statements.map(b => b.taxable)) : 0;
  if (totalTaxable <= 0 || !federalData) return 0;
  const upperRate = socialSecurityMaxTaxableRate(federalData);
  if (!upperRate) return 0;
  const taxableCents = moneyCents(totalTaxable);
  if (taxableCents <= 0n) return 0;
  // Whole-dollar Form 1040 line 6b may round an exact half-dollar up; cents entries are exact.
  const leastTaxableCents = taxableCents % 100n === 0n ? taxableCents - 50n : taxableCents;
  const ratePercent = BigInt(Math.round(upperRate * 100));
  let minimum = (leastTaxableCents * 100n + ratePercent - 1n) / ratePercent;
  const maxRaw = statements.reduce(
    (sum, b) => decimalSum(sum, b.nontaxable === undefined ? b.gross : decimalSum(b.taxable, b.nontaxable)),
    0,
  );
  const maxCents = moneyCents(Math.max(0, maxRaw));
  if (minimum >= maxCents) return Number(maxCents) / 100;
  if (agi !== undefined) {
    const worksheet = covered(() => {
      const params = federalProgram(federalData, "incomeTax", seniorProgram, unit.filingStatus).params;
      return benefitWorksheet(group(params["social-security-taxability"], "social-security-taxability"), unit);
    });
    if (worksheet.status === "complete") {
      const otherIncome = decimalSum(agi, -totalTaxable);
      const target = Number(leastTaxableCents) / 100;
      const fits = (netCents: bigint) => worksheet.value.taxableAtNet(Number(netCents) / 100, otherIncome) >= target;
      if (fits(maxCents)) {
        let high = maxCents;
        while (minimum < high) {
          const mid = (minimum + high) / 2n;
          if (fits(mid)) high = mid;
          else minimum = mid + 1n;
        }
      }
    }
  }
  return Number(minimum) / 100;
}

function rawBenefitMax(b: FilingUnit["adults"][number]["socialSecurityBenefits"]): number {
  if (!b) return 0;
  return b.nontaxable === undefined ? b.gross : decimalSum(b.taxable, b.nontaxable);
}

export function moSocialSecurityFirstBounds(unit: FilingUnit, federalData?: FederalData, agi?: number): MoFirstBounds {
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
  const minBox5 = moMinBox5(unit, federalData, agi);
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

export function moUnclassifiedAdults(unit: FilingUnit, facts: JurisdictionInputs) {
  if (facts.ordinaryPrivatePension) return [];
  return unit.adults.filter(a => (a.annualQualifyingPension ?? 0) > 0 && !facts.moPensions?.[a.id]);
}

export function moUncertainty(unit: FilingUnit, facts: JurisdictionInputs, federalData?: FederalData, agi?: number) {
  const unclassifiedAdults = moUnclassifiedAdults(unit, facts);
  const firstBounds = moSocialSecurityFirstBounds(unit, federalData, agi);
  const hasPension = unclassifiedAdults.length > 0;
  const hasNetBenefits =
    firstBounds.uncertain && facts.moSocialSecurityFirst === undefined && !facts.moSocialSecurityBound;
  if (!hasPension && !hasNetBenefits) return undefined;
  return { unclassifiedAdults, firstBounds, hasPension, hasNetBenefits };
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
  if (facts.moAudit) {
    facts.moAudit.taxableBeforeRetirement ||= taxableBeforeRetirement;
    facts.moAudit.publicCap = publicCap;
    facts.moAudit.privateCap = privateCap;
    facts.moAudit.benefitAge = benefitAge;
    const prev = facts.moAudit.firstBounds;
    facts.moAudit.firstBounds = prev
      ? {
          totalTaxable: firstBounds.totalTaxable,
          defaultFirst: firstBounds.defaultFirst,
          min: Math.min(prev.min, firstBounds.min),
          max: Math.max(prev.max, firstBounds.max),
          uncertain: prev.uncertain || firstBounds.uncertain,
        }
      : firstBounds;
  }
  const { totalTaxable } = firstBounds;
  let first = firstBounds.defaultFirst;
  if (facts.moSocialSecurityFirst !== undefined) first = facts.moSocialSecurityFirst;
  else if (facts.moSocialSecurityBound === "min") first = firstBounds.min;
  else if (facts.moSocialSecurityBound === "max") first = firstBounds.max;
  else if (facts.moSocialSecurityBound === "default") first = firstBounds.defaultFirst;
  else if (taxableBeforeRetirement && firstBounds.uncertain) {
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
  return { recipients, modifications, exemption };
}

type PensionChoice = NonNullable<JurisdictionInputs["moPensions"]>[string];

function adultPensionCorners(pension: number, ss: number): PensionChoice[] {
  const choices: PensionChoice[] = [{ public: 0 }, { public: 0, military: pension }, { public: pension }];
  if (ss > 0 && ss < pension) choices.push({ public: ss });
  return choices;
}

/** Candidate first-spouse Social Security allocations including endpoints and MO-A public/private kink points. */
export function moFirstCandidates(
  unit: FilingUnit,
  facts: JurisdictionInputs,
  firstBounds: MoFirstBounds,
  publicCap: number,
  privateCap: number,
): number[] {
  if (!firstBounds.uncertain) return [firstBounds.defaultFirst];
  const { min, max, totalTaxable } = firstBounds;
  const clamp = (v: number) => Math.max(min, Math.min(max, Math.round(v)));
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
      candidates.add(clamp(index === 0 ? k : totalTaxable - k));
    }
  }
  return [...candidates].sort((a, b) => a - b);
}

/** Build the feasible corner/kink pension maps over all unclassified adults, preserving classified spouses. */
export function moPensionCornerMaps(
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

function sameElections(a: ScoredElection, b: ScoredElection): boolean {
  return a.elections.federal === b.elections.federal && a.elections.state === b.elections.state;
}

function sameSpouseShares(a: ScoredElection, b: ScoredElection): boolean {
  const sa = a.stateReturn.bases[0]?.returnLines.spouseAgiShare;
  const sb = b.stateReturn.bases[0]?.returnLines.spouseAgiShare;
  return sa === sb;
}

function stateNetOf(e: ScoredElection): number {
  return e.stateTaxes.reduce((sum, t) => decimalSum(sum, t.netIncomeTax), 0);
}

interface PricedPoint {
  low: ScoredElection;
  high: ScoredElection;
  fed: number;
  stateLow: number;
  stateHigh: number;
  local: number;
  pay: number;
}

function toPricedPoint(low: ScoredElection, high: ScoredElection): PricedPoint {
  const fed = high.federal.netIncomeTax;
  const stateHigh = stateNetOf(high);
  const stateLow = stateNetOf(low);
  const local = decimalSum(high.score, -fed, -stateHigh);
  return {
    low,
    high,
    fed,
    stateLow,
    stateHigh,
    local,
    pay: high.estimatedStateLocalIncomeTaxPaid.value,
  };
}

function moFederalAgiBands(data: JurisdictionData, status: FilingUnit["filingStatus"]): number[] {
  if (data.incomeTax.federalSubtraction.status !== "available") return [];
  const rule = data.incomeTax.federalSubtraction.programs.find(p => p.filingStatuses.includes(status));
  const raw = rule?.params["agi-bands"];
  if (!Array.isArray(raw)) return [];
  const bands: number[] = [];
  for (const row of raw) {
    if (row && typeof row === "object" && "fields" in row) {
      const through = row.fields.through;
      if (through && typeof through === "object" && "status" in through && through.status === "available")
        bands.push(through.value);
    }
  }
  return bands;
}

/**
 * Household-level Missouri retirement and repayment bound pricing.
 * Publishes the disclosed default when every admissible classification and net-benefit allocation keeps
 * the signed annual total within materiality, including Schedule A itemization and joint allocation effects.
 */
export function priceMissouriElection(
  scenario: UsScenario,
  data: JurisdictionData,
  inputs: JurisdictionInputs,
  price: (inputs: JurisdictionInputs) => Covered<ScoredElection>,
): Covered<ScoredElection> {
  const unit = scenario.filingUnit;
  const { adults, filingStatus } = unit;
  const hasPension = moUnclassifiedAdults(unit, inputs).length > 0;
  const totalTaxableSS = Math.round(adults.reduce((sum, a) => sum + (a.socialSecurityBenefits?.taxable ?? 0), 0));
  const defaultNet = adults.map(a => Math.max(0, rawBenefitMax(a.socialSecurityBenefits)));
  const hasPotentialNetSS =
    filingStatus === "married-filing-jointly" &&
    adults.length === 2 &&
    totalTaxableSS > 0 &&
    defaultNet.every(n => n > 0) &&
    adults.some(
      a =>
        a.socialSecurityBenefits?.nontaxable === undefined &&
        a.socialSecurityBenefits?.gross !== a.socialSecurityBenefits?.taxable,
    );
  if (!hasPension && !hasPotentialNetSS) return price(inputs);

  const audit: MoAudit = { taxableBeforeRetirement: false };
  const commonInputs: JurisdictionInputs = {
    ...inputs,
    ...(hasPension && { ordinaryPrivatePension: true }),
    ...(hasPotentialNetSS && { moSocialSecurityBound: "default" as const }),
    moAudit: audit,
  };
  const baseline = price(commonInputs);
  if (baseline.status === "incomplete") return baseline;

  const firstBounds = audit.firstBounds;
  const hasNetSS = hasPotentialNetSS && (firstBounds?.uncertain ?? false);
  if (!hasPension && !hasNetSS) return baseline;
  if (!audit.taxableBeforeRetirement) return baseline;

  const ptcProgram =
    data.housingCredits.status === "available"
      ? data.housingCredits.programs.find(
          p => p.program === "mo-property-tax-credit-v1" && p.filingStatuses.includes(filingStatus),
        )
      : undefined;
  const seniorAge =
    ptcProgram && typeof ptcProgram.params["senior-age"] === "object" && "value" in ptcProgram.params["senior-age"]
      ? ptcProgram.params["senior-age"].value
      : undefined;
  const senior = seniorAge !== undefined && adults.some(a => a.age >= seniorAge);
  const missingPtcBenefit =
    inputs.moPtcHouseholdIncome === undefined &&
    adults.some(a =>
      [a.socialSecurityBenefits, a.railroadEquivalentBenefits].some(b => b && b.nontaxable === undefined),
    );
  const hasPtcUncertainty = (!senior && inputs.moPtcEligible === undefined) || missingPtcBenefit;
  const hasAfterTaxPremium = adults.some(
    a => a.healthPremiumTreatment === "after-tax" && (a.annualHealthPremium ?? 0) > 0,
  );

  const cleanCommon: JurisdictionInputs = {
    ...inputs,
    ...(hasPension && { ordinaryPrivatePension: true }),
    ...(hasNetSS && { moSocialSecurityBound: "default" as const }),
  };

  let needBothPtc = false;
  if (hasPtcUncertainty) {
    const lowPtc = price({ ...cleanCommon, moPtcAwardBound: "low" });
    if (lowPtc.status === "incomplete") return lowPtc;
    const highPtc = price({ ...cleanCommon, moPtcAwardBound: "high" });
    if (highPtc.status === "incomplete") return highPtc;
    needBothPtc = lowPtc.value.score !== highPtc.value.score || hasAfterTaxPremium;
  }

  const evalPoint = (override: Partial<JurisdictionInputs>): Covered<PricedPoint> => {
    const baseFacts = { ...inputs, ...override };
    if (!needBothPtc) {
      const r = price(baseFacts);
      return r.status === "incomplete" ? r : { status: "complete", value: toPricedPoint(r.value, r.value) };
    }
    const low = price({ ...baseFacts, moPtcAwardBound: "high" });
    if (low.status === "incomplete") return low;
    const high = price({ ...baseFacts, moPtcAwardBound: "low" });
    if (high.status === "incomplete") return high;
    return { status: "complete", value: toPricedPoint(low.value, high.value) };
  };

  const publicCap = audit.publicCap ?? 0;
  const privateCap = audit.privateCap ?? 0;
  const benefitAge = audit.benefitAge ?? 62;
  const activeFirstBounds: MoFirstBounds = firstBounds ?? {
    totalTaxable: totalTaxableSS,
    defaultFirst: totalTaxableSS,
    min: totalTaxableSS,
    max: totalTaxableSS,
    uncertain: false,
  };
  const firstCandidates = moFirstCandidates(unit, inputs, activeFirstBounds, publicCap, privateCap);

  const gapFor = (netAloneExceeds: boolean): Covered<ScoredElection> => ({
    status: "incomplete",
    gaps: [netAloneExceeds || !hasPension ? MO_NET_BENEFIT_GAP : MO_PENSION_GAP],
  });

  // Check net-benefit spread alone (holding unclassified pensions at ordinary private) so gap attribution is exact.
  let netAloneExceeds = false;
  let observedMin = Infinity;
  let observedMax = -Infinity;
  const record = (pt: PricedPoint) => {
    observedMin = Math.min(observedMin, pt.low.score);
    observedMax = Math.max(observedMax, pt.high.score);
  };

  const cornerPoints: PricedPoint[] = [];
  if (hasNetSS) {
    let netMin = Infinity;
    let netMax = -Infinity;
    for (const first of firstCandidates) {
      const r = evalPoint({
        ...(hasPension && { ordinaryPrivatePension: true }),
        moSocialSecurityFirst: first,
      });
      if (r.status === "incomplete") return r;
      netMin = Math.min(netMin, r.value.low.score);
      netMax = Math.max(netMax, r.value.high.score);
      record(r.value);
      cornerPoints.push(r.value);
    }
    if (decimalSum(netMax, -netMin) > materiality.annualTaxUsd) {
      netAloneExceeds = true;
      return gapFor(true);
    }
  }

  if (hasPension) {
    for (const first of firstCandidates) {
      const ssPerAdult = adults.map((a, i) => {
        const taxable = i === 0 ? first : activeFirstBounds.totalTaxable - first;
        return a.age >= benefitAge || inputs.moFullYearSsdi?.[a.id] ? taxable : 0;
      });
      const pensionMaps = moPensionCornerMaps(unit, inputs, ssPerAdult);
      for (const moPensions of pensionMaps) {
        const r = evalPoint({
          moPensions,
          ordinaryPrivatePension: undefined,
          ...(hasNetSS && { moSocialSecurityFirst: first }),
        });
        if (r.status === "incomplete") return r;
        record(r.value);
        cornerPoints.push(r.value);
        if (decimalSum(observedMax, -observedMin) > materiality.annualTaxUsd) return gapFor(netAloneExceeds);
      }
    }
  }

  if (decimalSum(observedMax, -observedMin) > materiality.annualTaxUsd) return gapFor(netAloneExceeds);

  // Soundness proof across all interior classifications and allocations.
  const firstCorner = cornerPoints[0];
  const allSamePercent = cornerPoints.every(pt => sameSpouseShares(pt.high, firstCorner.high));
  const allSameElections = cornerPoints.every(
    pt => sameElections(pt.high, firstCorner.high) && sameElections(pt.low, firstCorner.high),
  );
  const anyItemizedIncome = cornerPoints.some(
    pt => pt.high.elections.federal === "itemized-income-tax" || pt.low.elections.federal === "itemized-income-tax",
  );
  const minPay = Math.min(...cornerPoints.map(pt => pt.pay));
  const maxPay = Math.max(...cornerPoints.map(pt => pt.pay));
  const minFed = Math.min(...cornerPoints.map(pt => pt.fed));
  const maxFed = Math.max(...cornerPoints.map(pt => pt.fed));
  const minState = Math.min(...cornerPoints.map(pt => pt.stateLow));
  const maxState = Math.max(...cornerPoints.map(pt => pt.stateHigh));

  // Fast path 1: constant spouse shares and no federal tax change across all admissible outcomes.
  if (allSamePercent && (!anyItemizedIncome || (allSameElections && (minPay === maxPay || minFed === maxFed)))) {
    return baseline;
  }
  // Fast path 2: constant spouse shares and elections, and decoupled fed + state spread still stays within $15.
  if (
    allSamePercent &&
    allSameElections &&
    decimalSum(decimalSum(maxFed, -minFed), decimalSum(maxState, -minState)) <= materiality.annualTaxUsd
  ) {
    return baseline;
  }

  // Exact 1D interval branch-and-bound for single-variable uncertainty (one unclassified pension OR joint SS allocation).
  const unclassified = moUnclassifiedAdults(unit, inputs);
  const cache = new Map<string, Covered<PricedPoint>>();
  let budget = 96;
  const cachedEval = (key: string, override: Partial<JurisdictionInputs>): Covered<PricedPoint> | "budget" => {
    const hit = cache.get(key);
    if (hit) return hit;
    if (budget <= 0) return "budget";
    budget--;
    const res = evalPoint(override);
    cache.set(key, res);
    return res;
  };

  const checkMonotonePath = (
    knots: number[],
    buildOverride: (value: number) => { key: string; override: Partial<JurisdictionInputs> },
  ): "ok" | "gap" | Covered<ScoredElection> => {
    const sorted = [...new Set(knots)].sort((a, b) => a - b);
    let leafMin = observedMin;
    let leafMax = observedMax;
    const stack: [number, PricedPoint, number, PricedPoint][] = [];
    const evalAt = (v: number): Covered<PricedPoint> | "budget" => {
      const { key, override } = buildOverride(v);
      return cachedEval(key, override);
    };
    let prevV = sorted[0];
    const firstRes = evalAt(prevV);
    if (firstRes === "budget") return "gap";
    if (firstRes.status === "incomplete") return firstRes;
    let prevPt = firstRes.value;
    record(prevPt);
    if (decimalSum(observedMax, -observedMin) > materiality.annualTaxUsd) return "gap";

    for (let i = 1; i < sorted.length; i++) {
      const nextV = sorted[i];
      const nextRes = evalAt(nextV);
      if (nextRes === "budget") return "gap";
      if (nextRes.status === "incomplete") return nextRes;
      record(nextRes.value);
      if (decimalSum(observedMax, -observedMin) > materiality.annualTaxUsd) return "gap";
      stack.push([prevV, prevPt, nextV, nextRes.value]);
      prevV = nextV;
      prevPt = nextRes.value;
    }

    while (stack.length) {
      const next = stack.pop();
      if (!next) break;
      const [a, ptA, b, ptB] = next;
      const consistent =
        sameElections(ptA.high, ptB.high) &&
        sameElections(ptA.low, ptB.low) &&
        sameElections(ptA.high, ptA.low) &&
        sameSpouseShares(ptA.high, ptB.high) &&
        sameSpouseShares(ptA.low, ptB.low);
      if (consistent) {
        const local = ptA.local;
        const pieceLow = decimalSum(Math.min(ptA.fed, ptB.fed), Math.min(ptA.stateLow, ptB.stateLow), local);
        const pieceHigh = decimalSum(Math.max(ptA.fed, ptB.fed), Math.max(ptA.stateHigh, ptB.stateHigh), local);
        if (pieceLow >= observedMin && pieceHigh <= observedMax) continue;
        if (decimalSum(Math.max(leafMax, pieceHigh), -Math.min(leafMin, pieceLow)) <= materiality.annualTaxUsd) {
          leafMin = Math.min(leafMin, pieceLow);
          leafMax = Math.max(leafMax, pieceHigh);
          continue;
        }
      }
      // Adjacent whole dollars contain no strictly interior integer classification/allocation.
      if (b - a <= 1) continue;
      const mid = Math.floor((a + b) / 2);
      if (mid <= a || mid >= b) continue;
      const midRes = evalAt(mid);
      if (midRes === "budget") return "gap";
      if (midRes.status === "incomplete") return midRes;
      record(midRes.value);
      if (decimalSum(observedMax, -observedMin) > materiality.annualTaxUsd) return "gap";
      stack.push([mid, midRes.value, b, ptB], [a, ptA, mid, midRes.value]);
    }
    return decimalSum(Math.max(leafMax, observedMax), -Math.min(leafMin, observedMin)) <= materiality.annualTaxUsd
      ? "ok"
      : "gap";
  };

  if (unclassified.length === 1 && !hasNetSS) {
    const adult = unclassified[0];
    const pension = adult.annualQualifyingPension ?? 0;
    const basePensions = inputs.moPensions ?? {};
    const index = adults.indexOf(adult);
    const taxableSS =
      index === 0 ? activeFirstBounds.defaultFirst : activeFirstBounds.totalTaxable - activeFirstBounds.defaultFirst;
    const ss = adult.age >= benefitAge || inputs.moFullYearSsdi?.[adult.id] ? taxableSS : 0;
    const baseAgi =
      baseline.value.stateReturn.bases[0]?.returnLines.combinedAdjustedGrossIncome ??
      baseline.value.stateReturn.bases[0]?.adjustedGrossIncome ??
      0;
    const agiBandKnots = moFederalAgiBands(data, filingStatus)
      .flatMap(through => [baseAgi - through - 1, baseAgi - through])
      .filter(e => e > 0 && e < pension);

    // Path 1: private -> military (e in [0, P], u = 0)
    const p1 = checkMonotonePath([0, ...agiBandKnots, pension], e => ({
      key: `e:${e}:u:0`,
      override: {
        moPensions: { ...basePensions, [adult.id]: { public: 0, military: e } },
        ordinaryPrivatePension: undefined,
      },
    }));
    if (p1 !== "ok") return p1 === "gap" ? gapFor(false) : p1;

    // Path 2: private -> public (e = 0, u in [0, P]), split at SS overlap and publicCap kinks
    const uKnots = [0, pension];
    if (ss > 0 && ss < pension) uKnots.push(ss);
    if (publicCap > 0 && publicCap < pension) uKnots.push(publicCap);
    const p2 = checkMonotonePath(uKnots, u => ({
      key: `e:0:u:${u}`,
      override: { moPensions: { ...basePensions, [adult.id]: { public: u } }, ordinaryPrivatePension: undefined },
    }));
    if (p2 !== "ok") return p2 === "gap" ? gapFor(false) : p2;

    // Path 3: public -> military (e in [0, P], u = P - e)
    const p3 = checkMonotonePath([0, ...agiBandKnots, pension], e => ({
      key: `e:${e}:u:${decimalSum(pension, -e)}`,
      override: {
        moPensions: { ...basePensions, [adult.id]: { public: decimalSum(pension, -e), military: e } },
        ordinaryPrivatePension: undefined,
      },
    }));
    if (p3 !== "ok") return p3 === "gap" ? gapFor(false) : p3;

    // If an AGI band threshold was crossed inside (0, P) and federal tax varied across payments,
    // check the 2D mix at each AGI band knot with u in [0, P - e].
    if (agiBandKnots.length && minFed !== maxFed) {
      for (const eBand of agiBandKnots) {
        const rem = decimalSum(pension, -eBand);
        const remKnots = [0, rem];
        if (ss > 0 && ss < rem) remKnots.push(ss);
        if (publicCap > 0 && publicCap < rem) remKnots.push(publicCap);
        const pm = checkMonotonePath(remKnots, u => ({
          key: `e:${eBand}:u:${u}`,
          override: {
            moPensions: { ...basePensions, [adult.id]: { public: u, military: eBand } },
            ordinaryPrivatePension: undefined,
          },
        }));
        if (pm !== "ok") return pm === "gap" ? gapFor(false) : pm;
      }
    }
    return baseline;
  }

  if (!hasPension && hasNetSS) {
    const pf = checkMonotonePath(firstCandidates, first => ({
      key: `f:${first}`,
      override: { moSocialSecurityFirst: first },
    }));
    if (pf !== "ok") return pf === "gap" ? gapFor(true) : pf;
    return baseline;
  }

  // Multi-dimensional coupled uncertainty where neither fast path proved spread <= $15: keep gap soundly.
  return gapFor(netAloneExceeds);
}
