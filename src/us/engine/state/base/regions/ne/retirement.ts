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
import { massachusettsLowIncome } from "../../../credits/regions/ne/common.ts";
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
    (rule && positive(rule.params, "federal-benefit-upper-rate", "fraction"));
  const floor = rate ? minimumBox5AtRate(taxableBenefitTotal(unit), maximum, rate) : 0;
  const repayment = Math.min(room, Math.max(0, Math.round((maximum - floor) * 100)));
  return { minimum: decimalSum(maximum, -repayment / 100), maximum, recipients, repayment };
}

// The standalone base has no election scorer. Compare the filed schedule on the same deduction pair.
export function filedRetirement(
  formula: StateBaseFormula,
  key: "mePension" | "maPension" | "vtPension",
): StateBaseFormula {
  return context => {
    const { input } = context;
    const j = input.jurisdictionInputs;
    if (j.northeastClaimBound) return formula(context);
    const unknown =
      !j.ordinaryPrivatePension && input.filingUnit.adults.some(a => a.annualQualifyingPension && !a[key]);
    const benefits = key === "mePension" && benefitStatements(input.filingUnit).some(b => b.nontaxable === undefined);
    if (!unknown && !benefits) return formula(context);
    const compute = (facts: JurisdictionInputs) =>
      formula({ ...context, input: { ...input, jurisdictionInputs: facts } });
    const common = compute({ ...j, ordinaryPrivatePension: true });
    const taxes = [
      common,
      compute({ ...j, northeastPensionBound: "exempt", northeastClaimBound: "maximum" }),
      compute({ ...j, northeastPensionBound: "taxable", northeastClaimBound: "minimum" }),
    ].map(([base]) => {
      const scheduled = calculateStateSchedule({ ...input, base });
      if (scheduled.status === "incomplete") throw new CoverageError(scheduled.gaps[0].path, scheduled.gaps[0].reason);
      const schedule = scheduled.value;
      const credits = input.data.incomeTax.credits;
      const lowIncome =
        key === "maPension" &&
        credits.status === "available" &&
        credits.programs.find(c => c.program === "ma-low-income" && c.filingStatuses.includes(base.filingStatus));
      const reduction = lowIncome
        ? massachusettsLowIncome({ base, schedule, filingUnit: input.filingUnit }, lowIncome.params).amount
        : 0;
      return schedule.taxBeforeCredits - reduction;
    });
    if (Math.max(...taxes) - Math.min(...taxes) > materiality.annualTaxUsd)
      throw new CoverageError(unknown ? key : "nontaxable", "Confirm pension class and net benefit amounts (#696)");
    return common;
  };
}

function classification(inputs: JurisdictionInputs, kind?: string) {
  if (kind) return kind;
  if (inputs.ordinaryPrivatePension) return "ordinary";
  if (inputs.northeastPensionBound) return inputs.northeastPensionBound;
  throw new CoverageError("annualQualifyingPension", "Classify each pension for this state (#696)");
}

// Schedule 1S P1–P10. Apply the federal AGI fraction separately to each recipient's limited deduction.
export function maineSubtraction(context: BaseRuleContext) {
  const { input, program } = context;
  if (program.program !== "me-resident-base-v2") return 0;
  const p = program.params;
  const scale = 10 ** number(p, "phaseout-fraction-decimals", "count");
  const excess = Math.max(
    0,
    Math.round(federalLines(input).adjustedGrossIncome) - number(p, "pension-phaseout-start", "USD/year"),
  );
  const ratio = Math.min(scale, Math.round((excess * scale) / positive(p, "pension-phaseout-width", "USD/year")));
  const net = netBenefits(input, context.options.federalData);
  const limit = number(p, "pension-maximum", "USD/year");
  const budget = input.jurisdictionInputs.northeastClaimBound === "maximum" ? net.repayment : 0;
  const worksheets = input.filingUnit.adults.map((a, i) => {
    const pension = Math.round(a.annualQualifyingPension ?? 0);
    const kind = pension && classification(input.jurisdictionInputs, a.mePension);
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
    return { deduction, netCents, first: allowed(0), last: kind === "ordinary" ? allowed(budget) : 0 };
  });
  const [first, second] = worksheets;
  let best = first.deduction(budget);
  if (second) {
    // For each attainable P5 of the first spouse, spend the fewest cents that produce it.
    // Give the rest to the second spouse. This covers both caps and the P8 rounding steps.
    // The largest P3 amount rounding to a given dollar is that dollar plus 49 cents.
    const combined = (used: number) => first.deduction(used) + second.deduction(budget - used);
    best = combined(0);
    for (let amount = first.first + 1; amount <= first.last; amount++) {
      const used = first.netCents - (limit - amount) * 100 - 49;
      best = Math.max(best, combined(used));
    }
  }
  return Math.round(taxableBenefitTotal(input.filingUnit)) + best;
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
