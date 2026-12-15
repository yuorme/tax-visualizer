import { attainedAge } from "../../../../../contracts/household.ts";
import { taxableBenefitTotal } from "../../../../federal/seniors.ts";
import { decimalSum } from "../../../../wage-arithmetic.ts";
import { CoverageError, federalLines, number, positive } from "../../shared.ts";
import type { BaseRuleContext } from "../../types.ts";

export function additionalStandard({ input, program }: BaseRuleContext) {
  const p = program.params;
  if (program.program !== "me-resident-base-v2" && program.program !== "vt-resident-base-v2") return 0;
  const age = number(p, "box-age", "years");
  return (
    input.filingUnit.adults.reduce((n, a) => n + Number(attainedAge(a) >= age) + Number(!!a.legallyBlind), 0) *
    number(p, "additional-per-box", "USD/year")
  );
}

function classification(context: BaseRuleContext, kind?: string) {
  if (kind) return kind;
  const inputs = context.input.jurisdictionInputs;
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
  const deductions = input.filingUnit.adults.map(a => {
    const pension = Math.round(a.annualQualifyingPension ?? 0);
    if (!pension) return 0;
    const kind = classification(context, a.mePension);
    if (kind === "ineligible" || kind === "taxable") return 0;
    if (kind !== "ordinary") return pension;
    const limit = number(p, "pension-maximum", "USD/year");
    const benefits = decimalSum(a.socialSecurityBenefits?.gross ?? 0, a.railroadEquivalentBenefits?.gross ?? 0);
    const allowed = Math.min(pension, Math.max(0, limit - Math.round(benefits)));
    return allowed - Math.round((allowed * ratio) / scale);
  });
  return Math.round(taxableBenefitTotal(input.filingUnit)) + decimalSum(...deductions);
}

export function massachusettsAdjustments(context: BaseRuleContext) {
  const { input, program } = context;
  let pension = 0,
    exemptPension = 0,
    ageBlind = 0;
  if (program.program === "ma-resident-base-v2") {
    const p = program.params;
    for (const a of input.filingUnit.adults) {
      if (a.age >= number(p, "exemption-age", "years")) ageBlind += number(p, "age-exemption", "USD/year");
      if (a.legallyBlind) ageBlind += number(p, "blind-exemption", "USD/year");
      if (!a.annualQualifyingPension) continue;
      const kind = classification(context, a.maPension);
      if (kind === "ordinary" || kind === "taxable") pension += a.annualQualifyingPension;
      else exemptPension += a.annualQualifyingPension;
    }
  }
  return { pension: Math.round(pension), exemptPension: Math.round(exemptPension), ageBlind };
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
    switch (classification(context, a.vtPension)) {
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
