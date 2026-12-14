import materiality from "../../../../../../../data/us/materiality.json" with { type: "json" };
import { program as federalProgram } from "../../../../federal/parameters.ts";
import { calculateFederalPayroll } from "../../../../federal/payroll.ts";
import { decimalSum } from "../../../../wage-arithmetic.ts";
import { createStateCreditCalculator } from "../../../credits/index.ts";
import { calculateFederalSubtraction, missouriPremiumAdjustments } from "../../../federal-deduction/index.ts";
import { roundPercent, roundProduct, roundShare } from "../../../federal-deduction/rounding.ts";
import {
  MO_NET_BENEFIT_GAP,
  MO_PENSION_GAP,
  type MoAudit,
  moAdditionalStandard,
  moFirstCandidates,
  moPensionCornerMaps,
  moRetirement,
  moUncertainty,
} from "../../../mo/retirement.ts";
import { calculateStateSchedule } from "../../../schedules/index.ts";
import {
  amount,
  byStatus,
  CoverageError,
  federalLines,
  finiteAmount,
  group,
  makeBase,
  number,
  requireElection,
} from "../../shared.ts";
import type { StateBaseRuleWithCandidates } from "../../types.ts";
import { base, income, incomeTaxPayment, propertyTax } from "./common.ts";

const classifiedBase: StateBaseRuleWithCandidates["calculate"] = context => {
  const { input, program, options } = context;
  const p = program.params;
  requireElection(input.elections.state, ["standard", "itemized"]);
  const standard = byStatus(p, "standard-deduction", input.filingUnit.filingStatus);
  const premiumAdjustments = missouriPremiumAdjustments({ ...input, federal: federalLines(input) });
  const totalPremiumAdjustment = premiumAdjustments.reduce((sum, premium) => sum + premium, 0);
  const line6 = income(context).adjustedGrossIncome - totalPremiumAdjustment;
  const seniorRules = program.program === "mo-combined-return-v2";
  const standardWithBoxes = standard + (seniorRules ? moAdditionalStandard(input, p) : 0);
  let deduction = standardWithBoxes;
  if (input.elections.state === "itemized") {
    if (input.elections.federal === "standard") {
      throw new CoverageError("elections.state", "Federal standard requires state standard");
    }
    if (!options.federalData)
      throw new CoverageError("federalData", "Missouri itemization requires federal payroll data");
    const payroll = calculateFederalPayroll({
      filingUnit: input.filingUnit,
      workers: input.workers,
      data: options.federalData,
    });
    const ss = federalProgram(
      options.federalData,
      "payroll",
      "us-federal-social-security-v1",
      input.filingUnit.filingStatus,
    ).params;
    const socialSecurity = input.workers.reduce(
      (sum, w) =>
        sum +
        Math.round(
          Math.min(w.socialSecurityWages, number(ss, "wage-base-per-worker", "USD/year")) *
            number(ss, "employee-rate", "fraction"),
        ),
      0,
    );
    let medicare = 0;
    for (const id of ["federal-medicare", "federal-additional-medicare"]) {
      const line = payroll.find(l => l.id === id);
      if (!line || (line.status !== "calculated" && line.status !== "estimated")) {
        throw new CoverageError(id, "Missouri itemization requires complete employee FICA");
      }
      medicare += line.amount;
    }
    const federal = federalLines(input);
    const incomeTax = input.elections.federal === "itemized-income-tax" ? incomeTaxPayment(context) : 0;
    // MO-A worksheet lines 1 and 2 transfer Schedule A lines 5d (total taxes) and 5a (income tax) separately.
    const taxes = Math.round(incomeTax + propertyTax(input));
    const paid = Math.round(incomeTax);
    const cityEarnings =
      paid > 0
        ? roundShare(
            input.workers.reduce((sum, w) => sum + w.grossAnnualWages, 0),
            amount(input.jurisdictionInputs.cityEffectivePercentOfGross, "cityEffectivePercentOfGross"),
            100,
          )
        : 0;
    const salt = group(
      federalProgram(
        options.federalData,
        "incomeTax",
        "us-federal-itemized-deductions-v1",
        input.filingUnit.filingStatus,
      ).params.salt,
      "salt",
    );
    const worksheetRequired =
      taxes > number(salt, "maximum-deduction", "USD/year") ||
      (taxes > number(salt, "minimum-cap", "USD/year") &&
        Math.round(federal.modifiedAdjustedGrossIncome) > number(salt, "magi-phase-down-start", "USD/year"));
    const netIncomeTax = Math.max(0, paid - cityEarnings);
    // MO-A worksheet line 7 multiplies the whole-dollar SALT on line 6 by the whole percent on line 5.
    const removed = worksheetRequired
      ? roundShare(Math.round(federal.allowedSalt), roundPercent(netIncomeTax, taxes), 100)
      : netIncomeTax;
    deduction = Math.max(0, Math.round(federal.deduction) + socialSecurity + Math.round(medicare) - removed);
  }
  const exemptions =
    input.filingUnit.filingStatus === "head-of-household"
      ? number(p, "head-of-household-additional-exemption", "USD/year")
      : number(p, "personal-exemption", "USD/year");
  const retirement = seniorRules
    ? moRetirement(input, p, line6, deduction, standardWithBoxes, options.federalData)
    : undefined;
  const retirementExemption = retirement?.exemption ?? 0;
  if (input.filingUnit.filingStatus !== "married-filing-jointly") {
    if (options.filing === "separate-on-one-return")
      throw new CoverageError("filing", "Combined filing needs two spouses");
    return [
      base(
        context,
        deduction,
        exemptions + retirementExemption,
        totalPremiumAdjustment + (retirement?.modifications ?? 0),
      ),
    ];
  }
  const combined = line6 - (retirement?.modifications ?? 0);
  const adultAdjustments: number[] = [];
  const incomes = input.filingUnit.adults.map((a, i) => {
    const workerIndex = input.workers.findIndex(w => w.workerId === a.id);
    const worker = input.workers[workerIndex];
    if (!worker) throw new CoverageError("workers", "Missing spouse wage base");
    const recipient = retirement?.recipients[i];
    const adjustment = premiumAdjustments[workerIndex] + (recipient?.modification ?? 0);
    adultAdjustments.push(adjustment);
    return (
      Math.round(worker.federalIncomeWages + (recipient?.income ?? 0) + (a.railroadEquivalentBenefits?.taxable ?? 0)) -
      adjustment
    );
  });
  incomes[0] += combined - incomes.reduce((sum, value) => sum + value, 0);
  // MO-1040 assigns 0%/100% when only one spouse has negative income.
  const firstPercent = combined > 0 ? Math.min(100, roundPercent(Math.max(0, incomes[0]), combined)) : 100;
  const firstShare = firstPercent / 100;
  const deductions = [roundProduct(deduction, firstShare), 0];
  deductions[1] = deduction - deductions[0];
  if (
    options.deductionAllocation &&
    (options.deductionAllocation.length !== deductions.length ||
      options.deductionAllocation.some((v, i) => v !== deductions[i]))
  ) {
    throw new CoverageError("deductionAllocation", "Only the prescribed AGI allocation is permitted");
  }
  const subtraction = Math.round(finiteAmount(input.federalTaxSubtraction, "federalTaxSubtraction"));
  const federalShares = [roundProduct(subtraction, firstShare), 0];
  federalShares[1] = subtraction - federalShares[0];
  const taxableSubtotal = Math.max(0, combined - deduction - retirementExemption - subtraction);
  return incomes.map((agi, i) => ({
    ...makeBase(
      input.pass === "final" ? { ...input, federalTaxSubtraction: federalShares[i] } : input,
      {
        adjustedGrossIncome: agi,
        additions: 0,
        subtractions: adultAdjustments[i],
        deduction: deductions[i],
        exemptions: 0,
      },
      {
        combinedAdjustedGrossIncome: combined,
        ...(retirement && { pensionAndSocialSecurityExemption: retirementExemption }),
        combinedDeduction: deduction,
        combinedFederalTaxSubtraction: subtraction,
        combinedTaxableSubtotal: taxableSubtotal,
        spouseAgiShare: (i === 0 ? firstPercent : 100 - firstPercent) / 100,
        separateOnOneReturn: 1,
        creditOwner: i === 0 ? 1 : 0,
      },
    ),
    taxableIncome: roundProduct(taxableSubtotal, (i === 0 ? firstPercent : 100 - firstPercent) / 100),
    unitId: `state-unit:${input.filingUnit.adults[i].id}`,
    adultIds: [input.filingUnit.adults[i].id],
    filingStatus: "married-filing-separately" as const,
  }));
};

const calculate: StateBaseRuleWithCandidates["calculate"] = context => {
  const { input } = context;
  if (context.program.program !== "mo-combined-return-v2" || input.federalCareSource === "household")
    return classifiedBase(context);
  const federalAgi = (input.federal.pass === "final" ? input.federal.lines : input.federal.linesBeforeIncomeTaxSalt)
    .adjustedGrossIncome;
  const uncertainty = moUncertainty(
    input.filingUnit,
    input.jurisdictionInputs,
    context.options.federalData,
    federalAgi,
  );
  if (!uncertainty) return classifiedBase(context);

  const { unclassifiedAdults, firstBounds, hasPension, hasNetBenefits } = uncertainty;
  const audit: MoAudit = { taxableBeforeRetirement: false };
  const defaultFacts = {
    ...input.jurisdictionInputs,
    ...(hasPension && { ordinaryPrivatePension: true }),
    ...(hasNetBenefits && { moSocialSecurityBound: "default" as const }),
    moAudit: audit,
  };
  const defaultBases = classifiedBase({ ...context, input: { ...input, jurisdictionInputs: defaultFacts } });
  if (!audit.taxableBeforeRetirement) return defaultBases;

  const netTaxForBases = (bases: typeof defaultBases, facts: typeof input.jurisdictionInputs) => {
    const selectedUnits = bases.map(unitBase => {
      const schedule = calculateStateSchedule({ ...input, base: unitBase, jurisdictionInputs: facts });
      if (schedule.status === "incomplete") throw new CoverageError(schedule.gaps[0].path, schedule.gaps[0].reason);
      return { base: unitBase, schedule: schedule.value };
    });
    const credits = createStateCreditCalculator({ federalData: context.options.federalData, selectedUnits });
    let total = 0;
    for (const unit of selectedUnits) {
      const tax = credits({ ...input, ...unit, jurisdictionInputs: facts });
      if (tax.status === "incomplete") throw new CoverageError(tax.gaps[0].path, tax.gaps[0].reason);
      total = decimalSum(total, tax.value.netIncomeTax);
    }
    return total;
  };

  const evaluateVariant = (facts: typeof input.jurisdictionInputs, recomputeFedSub: boolean) => {
    const variantInput = { ...input, jurisdictionInputs: facts };
    // The filed ordinary base consumes its caller's line 12. Recompute that deduction for
    // military/railroad alternatives because Part 1 subtractions can change the percentage band.
    if (recomputeFedSub && variantInput.pass === "final") {
      const deduction = calculateFederalSubtraction({ ...variantInput, federal: variantInput.federal.lines });
      if (deduction.status === "incomplete") throw new CoverageError(deduction.gaps[0].path, deduction.gaps[0].reason);
      variantInput.federalTaxSubtraction = deduction.value;
    }
    const bases = classifiedBase({ ...context, input: variantInput });
    const high = netTaxForBases(bases, { ...facts, moPtcAwardBound: "low" });
    const low = netTaxForBases(bases, { ...facts, moPtcAwardBound: "high" });
    const subtotal = bases[0].returnLines.combinedTaxableSubtotal ?? bases[0].taxableIncome;
    const share = bases[0].returnLines.spouseAgiShare;
    const percent = share !== undefined ? Math.round(share * 100) : undefined;
    return { bases, low, high, subtotal, percent };
  };

  const throwGap = (netAloneExceeds: boolean): never => {
    const gap = netAloneExceeds || !hasPension ? MO_NET_BENEFIT_GAP : MO_PENSION_GAP;
    throw new CoverageError(gap.path, gap.reason);
  };

  const publicCap = audit.publicCap ?? 0;
  const privateCap = audit.privateCap ?? 0;
  const benefitAge = audit.benefitAge ?? 62;
  const firstCandidates = moFirstCandidates(
    input.filingUnit,
    input.jurisdictionInputs,
    firstBounds,
    publicCap,
    privateCap,
  );

  let observedMin = Infinity;
  let observedMax = -Infinity;
  let minSubtotal = Infinity;
  let maxSubtotal = -Infinity;
  let minPercent = Infinity;
  let maxPercent = -Infinity;
  const recordVariant = (v: ReturnType<typeof evaluateVariant>) => {
    observedMin = Math.min(observedMin, v.low);
    observedMax = Math.max(observedMax, v.high);
    minSubtotal = Math.min(minSubtotal, v.subtotal);
    maxSubtotal = Math.max(maxSubtotal, v.subtotal);
    if (v.percent !== undefined) {
      minPercent = Math.min(minPercent, v.percent);
      maxPercent = Math.max(maxPercent, v.percent);
    }
  };

  if (hasNetBenefits) {
    let netMin = Infinity;
    let netMax = -Infinity;
    for (const first of firstCandidates) {
      const v = evaluateVariant(
        {
          ...input.jurisdictionInputs,
          ...(hasPension && { ordinaryPrivatePension: true }),
          moSocialSecurityFirst: first,
        },
        false,
      );
      netMin = Math.min(netMin, v.low);
      netMax = Math.max(netMax, v.high);
      recordVariant(v);
    }
    if (decimalSum(netMax, -netMin) > materiality.annualTaxUsd) throwGap(true);
  }

  if (hasPension) {
    for (const first of firstCandidates) {
      const ssPerAdult = input.filingUnit.adults.map((a, i) => {
        const taxable = i === 0 ? first : firstBounds.totalTaxable - first;
        return a.age >= benefitAge || input.jurisdictionInputs.moFullYearSsdi?.[a.id] ? taxable : 0;
      });
      const pensionMaps = moPensionCornerMaps(input.filingUnit, input.jurisdictionInputs, ssPerAdult);
      for (const moPensions of pensionMaps) {
        const hasMod = unclassifiedAdults.some(
          a => (moPensions[a.id]?.military ?? 0) + (moPensions[a.id]?.railroad ?? 0) > 0,
        );
        const v = evaluateVariant(
          {
            ...input.jurisdictionInputs,
            moPensions,
            ordinaryPrivatePension: undefined,
            ...(hasNetBenefits && { moSocialSecurityFirst: first }),
          },
          hasMod,
        );
        recordVariant(v);
        if (decimalSum(observedMax, -observedMin) > materiality.annualTaxUsd) throwGap(false);
      }
    }
  }

  if (decimalSum(observedMax, -observedMin) > materiality.annualTaxUsd) throwGap(!hasPension);

  // Single / HoH corners are globally exact (military minimizes taxable income; e=0 with u in {0, min(P,ss), P} maximizes it).
  if (input.filingUnit.filingStatus !== "married-filing-jointly") return defaultBases;

  // Joint soundness proof over the [minSubtotal, maxSubtotal] x [minPercent, maxPercent] box.
  const baseFactsForSplit = { ...defaultFacts, moAudit: undefined };
  const netTaxAtSplit = (subtotal: number, percent: number, bound: "low" | "high") => {
    const bases = defaultBases.map((unitBase, i) => ({
      ...unitBase,
      taxableIncome: roundProduct(subtotal, (i === 0 ? percent : 100 - percent) / 100),
    }));
    return netTaxForBases(bases, { ...baseFactsForSplit, moPtcAwardBound: bound });
  };

  let boxLow = Infinity;
  let boxHigh = -Infinity;
  for (let p = minPercent; p <= maxPercent; p++) {
    boxLow = Math.min(boxLow, netTaxAtSplit(minSubtotal, p, "high"));
    boxHigh = Math.max(boxHigh, netTaxAtSplit(maxSubtotal, p, "low"));
  }
  if (decimalSum(boxHigh, -boxLow) <= materiality.annualTaxUsd) return defaultBases;

  // Per-percent refinement for 1D uncertainty when p varies and T is coupled to p.
  if (minPercent < maxPercent && !hasPension && hasNetBenefits) {
    const percentAt = (first: number) => {
      const b = classifiedBase({
        ...context,
        input: { ...input, jurisdictionInputs: { ...input.jurisdictionInputs, moSocialSecurityFirst: first } },
      });
      return Math.round((b[0].returnLines.spouseAgiShare ?? 0) * 100);
    };
    const pAtMin = percentAt(firstBounds.min);
    const pAtMax = percentAt(firstBounds.max);
    const increasing = pAtMax >= pAtMin;
    let refinedLow = Infinity;
    let refinedHigh = -Infinity;
    for (let p = minPercent; p <= maxPercent; p++) {
      // Binary search the exact closed interval [fLo, fHi] of first where firstPercent === p.
      let lo = firstBounds.min;
      let hi = firstBounds.max;
      while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2);
        if (increasing ? percentAt(mid) < p : percentAt(mid) > p) lo = mid + 1;
        else hi = mid;
      }
      const fLo = lo;
      if (percentAt(fLo) !== p) continue;
      lo = fLo;
      hi = firstBounds.max;
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        if (increasing ? percentAt(mid) > p : percentAt(mid) < p) hi = mid - 1;
        else lo = mid;
      }
      const fHi = lo;
      const points = [fLo, fHi, ...firstCandidates.filter(f => f > fLo && f < fHi)];
      let tMin = Infinity;
      let tMax = -Infinity;
      for (const f of points) {
        const v = evaluateVariant({ ...input.jurisdictionInputs, moSocialSecurityFirst: f }, false);
        tMin = Math.min(tMin, v.subtotal);
        tMax = Math.max(tMax, v.subtotal);
      }
      refinedLow = Math.min(refinedLow, netTaxAtSplit(tMin, p, "high"));
      refinedHigh = Math.max(refinedHigh, netTaxAtSplit(tMax, p, "low"));
    }
    if (decimalSum(refinedHigh, -refinedLow) <= materiality.annualTaxUsd) return defaultBases;
  }

  if (minPercent < maxPercent && !hasNetBenefits && unclassifiedAdults.length === 1) {
    const adult = unclassifiedAdults[0];
    const pension = Math.floor(adult.annualQualifyingPension ?? 0);
    const basePensions = input.jurisdictionInputs.moPensions ?? {};
    const index = input.filingUnit.adults.indexOf(adult);
    const taxableSS = index === 0 ? firstBounds.defaultFirst : firstBounds.totalTaxable - firstBounds.defaultFirst;
    const ss = adult.age >= benefitAge || input.jurisdictionInputs.moFullYearSsdi?.[adult.id] ? taxableSS : 0;
    const percentAt = (e: number) => {
      const facts = {
        ...input.jurisdictionInputs,
        moPensions: { ...basePensions, [adult.id]: { public: 0, military: e } },
        ordinaryPrivatePension: undefined,
      };
      const b = classifiedBase({ ...context, input: { ...input, jurisdictionInputs: facts } });
      return Math.round((b[0].returnLines.spouseAgiShare ?? 0) * 100);
    };
    const pAt0 = percentAt(0);
    const pAtP = percentAt(pension);
    const increasing = pAtP >= pAt0;
    let refinedLow = Infinity;
    let refinedHigh = -Infinity;
    for (let p = minPercent; p <= maxPercent; p++) {
      let lo = 0;
      let hi = pension;
      while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2);
        if (increasing ? percentAt(mid) < p : percentAt(mid) > p) lo = mid + 1;
        else hi = mid;
      }
      const eLo = lo;
      if (percentAt(eLo) !== p) continue;
      lo = eLo;
      hi = pension;
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        if (increasing ? percentAt(mid) > p : percentAt(mid) < p) hi = mid - 1;
        else lo = mid;
      }
      const eHi = lo;
      // On [eLo, eHi], min taxable subtotal is at e = eHi (with max exemption on remainder),
      // and max taxable subtotal is at e = eLo (with min exemption on remainder).
      let tMin = Infinity;
      let tMax = -Infinity;
      for (const e of [eLo, eHi]) {
        const rem = decimalSum(adult.annualQualifyingPension ?? 0, -e);
        const uChoices = [0, rem];
        if (ss > 0 && ss < rem) uChoices.push(ss);
        for (const u of uChoices) {
          const v = evaluateVariant(
            {
              ...input.jurisdictionInputs,
              moPensions: { ...basePensions, [adult.id]: { public: u, military: e } },
              ordinaryPrivatePension: undefined,
            },
            e > 0,
          );
          tMin = Math.min(tMin, v.subtotal);
          tMax = Math.max(tMax, v.subtotal);
        }
      }
      refinedLow = Math.min(refinedLow, netTaxAtSplit(tMin, p, "high"));
      refinedHigh = Math.max(refinedHigh, netTaxAtSplit(tMax, p, "low"));
    }
    if (decimalSum(refinedHigh, -refinedLow) <= materiality.annualTaxUsd) return defaultBases;
  }

  const gap = !hasPension ? MO_NET_BENEFIT_GAP : MO_PENSION_GAP;
  throw new CoverageError(gap.path, gap.reason);
};

/** Missouri combined filing always supplies two tax bases; it is not an optional joint schedule. */
export const missouri: StateBaseRuleWithCandidates = {
  calculate,
  candidates(context) {
    return [{ filing: "federal-unit", bases: calculate(context) }];
  },
};
