import materiality from "../../../../../../../data/us/materiality.json" with { type: "json" };
import { attainedAge, type FilingUnit } from "../../../../../contracts/household.ts";
import type { JurisdictionInputs, StateBaseInput } from "../../../../../contracts/stages.ts";
import type { FederalData } from "../../../../../data/schema.ts";
import type { Fields } from "../../../../federal/parameters.ts";
import {
  benefitStatements,
  minimumBox5AtRate,
  socialSecurityMaxTaxableRate,
  taxableBenefitTotal,
} from "../../../../federal/seniors.ts";
import { decimalSum } from "../../../../wage-arithmetic.ts";
import { createStateCreditCalculator } from "../../../credits/index.ts";
import { massachusettsLowIncome } from "../../../credits/regions/ne/common.ts";
import { missingPaLocalPension, paLocalWages, paRetirementEit } from "../../../local-income.ts";
import {
  missingNyDisability,
  missingNyOverlap,
  missingNyPayments,
  nyPaymentWindow,
  type PensionKey,
  priceNortheast,
  unresolvedPension,
  withPaWorkers,
} from "../../../northeast.ts";
import { calculateStateSchedule } from "../../../schedules/index.ts";
import { CoverageError, federalLines, number, positive } from "../../shared.ts";
import type { BaseRuleContext, StateBaseFormula } from "../../types.ts";

export function additionalStandard({ input, program }: BaseRuleContext) {
  const p = program.params;
  if (program.program !== "me-resident-base-v2" && program.program !== "vt-resident-base-v2") return 0;
  const age = number(p, "box-age", "years");
  return (
    input.filingUnit.adults.reduce((n, a) => n + Number(attainedAge(a) >= age) + Number(!!a.legallyBlind), 0) *
    number(p, "additional-per-box", "USD/year")
  );
}

// Line 6b limits repayment room for the whole return. Keep the recipient limits in cents
// because P3 rounds each spouse's net benefits separately. A zero-tax statement can be negative.
export function netBenefits(input: Pick<StateBaseInput, "filingUnit" | "data">, data?: FederalData) {
  const unit = input.filingUnit;
  const recipients = unit.adults.map(a => {
    let netCents = 0,
      room = 0;
    for (const b of benefitStatements({ ...unit, adults: [a] })) {
      if (b.nontaxable === undefined) {
        netCents += Math.round(b.gross * 100);
        room += b.taxable ? Math.round((b.gross - b.taxable) * 100) : Infinity;
      } else netCents += Math.round((b.taxable + b.nontaxable) * 100);
    }
    return { netCents, room };
  });
  const maximum = recipients.reduce((n, r) => n + r.netCents, 0) / 100;
  const room = recipients.reduce((n, r) => n + r.room, 0);
  if (!room) return { minimum: maximum, maximum, recipients, repayment: 0 };
  const base = input.data.incomeTax.base;
  const rule =
    base.status === "available" &&
    base.programs.find(p => p.filingStatuses.includes(unit.filingStatus) && p.params["federal-benefit-upper-rate"]);
  const rate =
    (data && socialSecurityMaxTaxableRate(data)) ||
    (rule && positive(rule.params, "federal-benefit-upper-rate", "fraction")) ||
    ((input.data.jurisdiction === "US-CT" || input.data.jurisdiction === "US-RI") &&
      input.data.federalBenefitLimits &&
      positive(input.data.federalBenefitLimits, "upper-rate", "fraction"));
  const floor = rate ? minimumBox5AtRate(taxableBenefitTotal(unit), maximum, rate) : 0;
  const repayment = Math.min(room, Math.max(0, Math.round((maximum - floor) * 100)));
  return { minimum: decimalSum(maximum, -repayment / 100), maximum, recipients, repayment };
}

// Keep the filed deduction pair fixed when comparing retirement treatments.
export function filedRetirement(formula: StateBaseFormula, key: PensionKey): StateBaseFormula {
  return context => {
    const { input } = context;
    const j = input.jurisdictionInputs;
    if (j.northeastClaimBound) return formula(context);
    const unknown = unresolvedPension(input.filingUnit, j, key);
    const partial =
      key === "nyPension" &&
      missingNyPayments(input.filingUnit, j, number(context.program.params, "pension-age", "years"));
    const ctOrRi = key === "ctPension" || key === "riPension";
    const benefits =
      (key === "mePension" || ctOrRi) && benefitStatements(input.filingUnit).some(b => b.nontaxable === undefined);
    const ny = key === "nyPension";
    const pensionAge = ny ? number(context.program.params, "pension-age", "years") : undefined;
    const disabilityAge = ny ? number(context.program.params, "disability-age-under", "years") : undefined;
    const local = key === "paPension" && missingPaLocalPension(input.filingUnit, j);
    if (
      !(key === "ctPension" && input.filingUnit.adults.some(a => a.railroadEquivalentBenefits?.taxable)) &&
      !(ctOrRi && input.quantities.tenure === "owner" && !j.propertyReliefAlreadyIncluded) &&
      !unknown &&
      !benefits &&
      !partial &&
      !local &&
      !missingNyOverlap(input.filingUnit, disabilityAge, pensionAge) &&
      !missingNyDisability(input.filingUnit, disabilityAge)
    )
      return formula(context);
    if (ny || key === "paPension" || ctOrRi) {
      // Hold the supplied federal lines and deduction pair fixed. Reconcile the
      // selected units together so refundable credits enter the score only once.
      const result = priceNortheast(
        input.data,
        input.filingUnit,
        input.quantities.tenure,
        input.quantities.housingSubsidyStatus,
        key === "paPension" ? withPaWorkers(j, input.workers) : j,
        facts => {
          const variant = { ...input, jurisdictionInputs: facts };
          const bases = formula({ ...context, input: variant });
          const selectedUnits = bases.map(base => {
            const schedule = calculateStateSchedule({ ...variant, base });
            if (schedule.status === "incomplete")
              throw new CoverageError(schedule.gaps[0].path, schedule.gaps[0].reason);
            return { base, schedule: schedule.value };
          });
          const credits = createStateCreditCalculator({ federalData: context.options.federalData, selectedUnits });
          // The filed federal return and payroll are fixed. Include local taxes
          // and refunds alongside the state returns in the comparison.
          let total = 0;
          if (key === "paPension") {
            const city = facts.cityEffectivePercentOfGross;
            if (city.status === "available" && city.origin === "Default") {
              const local = paLocalWages(variant);
              if (local.refundGap) return { status: "incomplete", gaps: [local.refundGap] };
              total = decimalSum(local.bill, -local.refund);
            } else {
              // At an entered rate the wage charge is fixed and there is no petition.
              total = paRetirementEit(input.data, facts, input.filingUnit);
            }
          }
          for (const unit of selectedUnits) {
            const tax = credits({ ...variant, ...unit });
            if (tax.status === "incomplete") return tax;
            total = decimalSum(total, tax.value.netIncomeTax);
            if (ny)
              total = decimalSum(
                total,
                tax.value.returnLines.cityIncomeTax ?? 0,
                -(tax.value.localSupplement?.amount ?? 0),
              );
          }
          return { status: "complete", value: { bases, total } };
        },
        v => v.total,
        undefined,
        ny ? number(context.program.params, "pension-age", "years") : undefined,
        disabilityAge,
        v => v.bases[0],
      );
      if (result.status === "incomplete") throw new CoverageError(result.gaps[0].path, result.gaps[0].reason);
      return ny
        ? result.value.bases.map(base => ({ ...base, nyRetirementCompared: true as const }))
        : result.value.bases;
    }
    const compute = (facts: JurisdictionInputs) =>
      formula({ ...context, input: { ...input, jurisdictionInputs: facts } });
    const common = compute({ ...j, ordinaryPrivatePension: true, northeastClaimBound: "common" });
    const taxes = [
      common,
      compute({ ...j, northeastPensionBound: "exempt", northeastClaimBound: "maximum" }),
      compute({ ...j, northeastPensionBound: "taxable", northeastClaimBound: "minimum" }),
    ].map(bases =>
      bases.reduce((sum, base) => {
        const scheduled = calculateStateSchedule({ ...input, base });
        if (scheduled.status === "incomplete")
          throw new CoverageError(scheduled.gaps[0].path, scheduled.gaps[0].reason);
        const schedule = scheduled.value;
        const credits = input.data.incomeTax.credits;
        const lowIncome =
          key === "maPension" &&
          credits.status === "available" &&
          credits.programs.find(c => c.program === "ma-low-income" && c.filingStatuses.includes(base.filingStatus));
        const reduction = lowIncome
          ? massachusettsLowIncome({ base, schedule, filingUnit: input.filingUnit }, lowIncome.params).amount
          : 0;
        return sum + schedule.taxBeforeCredits - reduction;
      }, 0),
    );
    if (Math.max(...taxes) - Math.min(...taxes) > materiality.annualTaxUsd)
      throw new CoverageError(
        unknown ? key : partial ? "nyAfterBirthday" : "nontaxable",
        "Confirm pension class and net benefit amounts (#696)",
      );
    return common;
  };
}

export function classification(inputs: JurisdictionInputs, kind?: string) {
  if (kind && kind !== "unclassified") return kind;
  if (inputs.northeastPensionBound) return inputs.northeastPensionBound;
  if (inputs.ordinaryPrivatePension) return "ordinary";
  throw new CoverageError("annualQualifyingPension", "Classify each pension for this state (#696)");
}

// Cents of the missing benefits repaid in this trial. PTFC income and the pension deduction must use the same amount.
export function maineRepayment(inputs: JurisdictionInputs, most: number) {
  const trial = inputs.maineTrial?.cents;
  if (trial !== undefined) return Math.min(most, trial);
  return inputs.northeastClaimBound === "maximum" ? most : 0;
}

// Schedule 1S P1–P10. Apply the federal AGI fraction separately to each recipient's limited deduction.
export function maineSubtraction(context: BaseRuleContext) {
  const { input, program } = context;
  if (program.program !== "me-resident-base-v2") return 0;
  const trial = input.jurisdictionInputs.maineTrial;
  const taxable = Math.round(taxableBenefitTotal(input.filingUnit));
  if (trial?.pension !== undefined) return taxable + trial.pension;
  const p = program.params;
  const scale = 10 ** number(p, "phaseout-fraction-decimals", "count");
  const excess = Math.max(
    0,
    Math.round(federalLines(input).adjustedGrossIncome) - number(p, "pension-phaseout-start", "USD/year"),
  );
  const ratio = Math.min(scale, Math.round((excess * scale) / positive(p, "pension-phaseout-width", "USD/year")));
  const net = netBenefits(input, context.options.federalData);
  const limit = number(p, "pension-maximum", "USD/year");
  const budget = maineRepayment(input.jurisdictionInputs, net.repayment);
  const worksheets = input.filingUnit.adults.map((a, i) => {
    const pension = Math.round(a.annualQualifyingPension ?? 0);
    const kind =
      pension && classification(input.jurisdictionInputs, a.mePension ?? input.jurisdictionInputs.mainePensions?.[i]);
    const { netCents, room } = net.recipients[i];
    const allowed = (repayment: number) => {
      const benefits = Math.max(0, Math.round((netCents - Math.min(room, repayment)) / 100));
      return Math.min(pension, Math.max(0, limit - benefits));
    };
    function deduction(repayment: number) {
      if (!kind || kind === "ineligible" || kind === "taxable") return 0;
      if (kind !== "ordinary") return pension;
      const amount = allowed(repayment);
      return amount - Math.round((amount * ratio) / scale);
    }
    return { deduction, netCents, room, allowed, ordinary: kind === "ordinary" };
  });
  const [first, second] = worksheets;
  let best = first.deduction(budget);
  if (second) {
    // For a fixed P5 of the first spouse the second deduction can only fall as
    // more cents go to the first. Check the feasible ends and both sides of
    // each P5 step, including when P8 rounds the phaseout back to the same dollar.
    const from = Math.max(0, budget - second.room);
    const to = Math.min(first.room, budget);
    const combined = (used: number) => first.deduction(used) + second.deduction(budget - used);
    const choose = trial?.minimum ? Math.min : Math.max;
    best = choose(combined(from), combined(to));
    const last = first.ordinary ? first.allowed(to) : 0;
    for (let amount = first.allowed(from) + 1; amount <= last; amount++) {
      const used = first.netCents - (limit - amount) * 100 - 49;
      best = choose(best, combined(trial?.minimum ? used - 1 : used));
    }
  }
  if (trial) trial.pension = best;
  return taxable + best;
}

export function massachusettsAdjustments(unit: FilingUnit, inputs: JurisdictionInputs, p?: Fields) {
  let pension = 0,
    exemptPension = 0,
    reciprocal = 0,
    ageBlind = 0;
  if (p) {
    for (const a of unit.adults) {
      if (a.age >= number(p, "exemption-age", "years")) ageBlind += number(p, "age-exemption", "USD/year");
      if (a.legallyBlind) ageBlind += number(p, "blind-exemption", "USD/year");
      if (!a.annualQualifyingPension) continue;
      const kind = classification(inputs, a.maPension);
      if (kind === "reciprocal") reciprocal += a.annualQualifyingPension;
      if (kind === "ordinary" || kind === "taxable" || kind === "reciprocal") pension += a.annualQualifyingPension;
      else exemptPension += a.annualQualifyingPension;
    }
  }
  return {
    reciprocal: Math.round(reciprocal),
    pension: Math.round(pension),
    exemptPension: Math.round(exemptPension),
    ageBlind,
  };
}

// IN-112 lines 12–14. Military can coexist with one other election. Railroad is independent.
export function vermontSubtraction(context: BaseRuleContext) {
  const { input, program } = context;
  if (program.program !== "vt-resident-base-v2") return 0;
  const p = program.params;
  const agi = Math.round(federalLines(input).adjustedGrossIncome);
  const scale = 10 ** number(p, "retirement-fraction-decimals", "count");
  function partial(value: number, limit: string, width: string) {
    const remaining = Math.max(0, number(p, limit, "USD/year") - agi);
    const fraction = Math.min(scale, Math.round((remaining * scale) / positive(p, width, "USD/year")));
    return Math.round((Math.round(value) * fraction) / scale);
  }
  let military = 0,
    railroad = 0,
    csrs = 0,
    other = 0,
    ssa = 0;
  for (const a of input.filingUnit.adults) {
    ssa += a.socialSecurityBenefits?.taxable ?? 0;
    railroad += a.railroadEquivalentBenefits?.taxable ?? 0;
    const pension = a.annualQualifyingPension;
    if (!pension) continue;
    switch (classification(input.jurisdictionInputs, a.vtPension)) {
      case "military":
        military += pension;
        break;
      case "csrs":
        csrs += pension;
        break;
      case "other":
        other += pension;
        break;
      case "railroad":
      case "exempt":
        railroad += pension;
        break;
    }
  }
  const eligible = Math.max(ssa, Math.min(number(p, "pension-cap", "USD/year"), Math.max(csrs, other)));
  const joint = input.filingUnit.filingStatus === "married-filing-jointly";
  return (
    Math.round(railroad) +
    partial(eligible, joint ? "retirement-limit-joint" : "retirement-limit-other", "retirement-width") +
    partial(military, "military-limit", "military-width")
  );
}

// IT-201 lines 26, 27 and 29. IT-221 lines 5–11 reduce the joint disability
// exclusion by excess FAGI, then allocate by disability pay (line 1).
export function newYorkSubtraction(input: StateBaseInput, params: Fields) {
  if (input.jurisdictionInputs.nyTrialSubtraction !== undefined) return input.jurisdictionInputs.nyTrialSubtraction;
  const age = number(params, "pension-age", "years");
  const cap = number(params, "pension-cap", "USD/year");
  const disabilityAge = number(params, "disability-age-under", "years");
  const weekly = number(params, "disability-weekly", "USD/week");
  const excess = Math.max(
    0,
    Math.round(federalLines(input).adjustedGrossIncome) - number(params, "disability-phaseout", "USD/year"),
  );
  const best = input.jurisdictionInputs.northeastPensionBound === "exempt";
  // The worksheet handles short weeks. Bound an absent line 5 by all weekly payments possible this year.
  const weeks = Math.ceil(
    (Date.UTC(input.data.year + 1, 0, 1) - Date.UTC(input.data.year, 0, 1)) / (7 * 24 * 60 * 60 * 1000),
  );
  const portions = input.filingUnit.adults.map(a => {
    const pension = a.annualQualifyingPension ?? 0;
    const kind = pension
      ? classification(
          input.jurisdictionInputs,
          a.nyPension ?? (input.jurisdictionInputs.ordinaryPrivatePension ? "ordinary" : undefined),
        )
      : "taxable";
    const ordinary = kind === "ordinary";
    const exempt = ordinary ? (a.nyExemptPension ?? 0) : kind === "ineligible" || kind === "taxable" ? 0 : pension;
    const remaining = decimalSum(pension, -exempt);
    const privatePay = ordinary ? decimalSum(remaining, -(a.nyIneligiblePension ?? 0)) : 0;
    const window = nyPaymentWindow(a, age);
    if ((a.nyAfterBirthday ?? 0) > privatePay || privatePay < 0)
      throw new CoverageError("nyAfterBirthday", "Check NY private pension amounts");
    const rawPay = a.age < disabilityAge && (ordinary || kind === "ineligible") ? (a.nyDisabilityPay ?? remaining) : 0;
    const limit = Math.min(rawPay, weeks * weekly);
    const line5 = rawPay ? Math.round(a.nyDisabilityLine5 ?? (best ? limit : 0)) : 0;
    if (line5 > Math.round(limit))
      throw new CoverageError("nyDisabilityLine5", "Check IT-221 line 5 against the weekly limit");
    return {
      a,
      exempt,
      remaining,
      privatePay,
      window,
      afterBirthday: a.nyAfterBirthday,
      line5,
      pay: line5 ? rawPay : 0,
      rawPay,
      limit: Math.round(limit),
      openLine5: rawPay > 0 && a.nyDisabilityLine5 === undefined,
      openPay: rawPay > 0 && a.nyDisabilityPay === undefined,
      overlap: a.nyDisabilityOverlap,
    };
  });
  const totalPay = decimalSum(...portions.map(p => p.pay));
  const allowed = Math.max(0, decimalSum(...portions.map(p => p.line5), -excess));
  const amounts = portions.map((p, i) => {
    const disability = totalPay ? Math.round((allowed * p.pay) / totalPay) : 0;
    // S-124 is already deducted. Only the part of line 29 outside that same payment is additional.
    // With timing open and overlap given, limit timing to amounts that can yield that overlap
    // for this IT-221 line 11 exclusion: [overlap, min(privatePay, remaining - disability + overlap)].
    const minEligible = Math.min(p.privatePay, p.overlap ?? 0);
    const maxEligible =
      p.overlap === undefined
        ? p.privatePay
        : Math.max(0, Math.min(p.privatePay, decimalSum(p.remaining, -disability, p.overlap)));
    const eligible =
      p.window === "none"
        ? 0
        : p.window === "all"
          ? p.privatePay
          : (p.afterBirthday ?? (best ? maxEligible : minEligible));
    const least = Math.max(0, decimalSum(disability, eligible, -p.remaining));
    const most = Math.min(disability, eligible);
    const shared = p.overlap ?? (best ? least : most);
    if (shared < least || shared > most) {
      if (input.jurisdictionInputs.nyPensionTrial && p.overlap !== undefined) {
        const fixed = p.window === "none" ? 0 : p.window === "all" ? p.privatePay : p.afterBirthday;
        if (p.overlap <= (fixed ?? p.privatePay)) {
          const reqMin = p.overlap;
          const reqMax = fixed === undefined ? p.remaining : decimalSum(p.remaining, -fixed, p.overlap);
          const other = portions[1 - i];
          if (p.openLine5) {
            const maxSelf = Math.max(0, decimalSum(p.limit, -excess));
            if (maxSelf >= reqMin)
              throw new CoverageError("nyDisabilityLine5", "Enter IT-221 line 5, or zero if ineligible (#696)");
          }
          if (other?.openLine5 && p.pay > 0) {
            const solo = Math.max(0, decimalSum(p.line5, -excess));
            const lowD = Math.round(
              (Math.max(0, decimalSum(p.line5, 1, -excess)) * p.pay) / decimalSum(p.pay, other.rawPay),
            );
            const minOtherPay = other.openPay ? other.limit : other.rawPay;
            const highD = Math.round(
              (Math.max(0, decimalSum(p.line5, other.limit, -excess)) * p.pay) / decimalSum(p.pay, minOtherPay),
            );
            if ((solo >= reqMin && solo <= reqMax) || (lowD <= reqMax && highD >= reqMin)) {
              if (!other.a.nyPension || other.a.nyPension === "unclassified")
                throw new CoverageError("nyPension", "Identify the New York pension class (#696)");
              throw new CoverageError("nyDisabilityLine5", "Enter IT-221 line 5, or zero if ineligible (#696)");
            }
          }
        }
      }
      throw new CoverageError(
        "nyDisabilityOverlap",
        "Check the overlap of IT-221 line 11 and eligible line 29 payments (#696)",
      );
    }
    return decimalSum(p.exempt, Math.min(cap, p.remaining, decimalSum(eligible, disability, -shared)));
  });
  return Math.round(taxableBenefitTotal(input.filingUnit)) + Math.round(decimalSum(...amounts));
}
