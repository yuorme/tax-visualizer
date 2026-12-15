import materiality from "../../../../../../../data/us/materiality.json" with { type: "json" };
import { attainedAge, type FilingUnit } from "../../../../../contracts/household.ts";
import type { JurisdictionInputs } from "../../../../../contracts/stages.ts";
import type { FederalData } from "../../../../../data/schema.ts";
import type { Fields } from "../../../../federal/parameters.ts";
import { benefitStatements, minCombinedBox5, taxableBenefitTotal } from "../../../../federal/seniors.ts";
import { decimalSum } from "../../../../wage-arithmetic.ts";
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

// A filed line 6b bounds combined Box 5 even if other income on the federal worksheet is unknown.
// Each recipient's pension worksheet can use only the slack left by the other statements.
export function netBenefits(unit: FilingUnit, data?: FederalData) {
  const statements = benefitStatements(unit);
  const values = statements.map(b => (b.nontaxable === undefined ? b.gross : decimalSum(b.taxable, b.nontaxable)));
  const maximum = values.length ? decimalSum(...values) : 0;
  const missing = statements.some(b => b.nontaxable === undefined && b.gross > b.taxable);
  const minimum = missing
    ? Math.min(
        maximum,
        Math.max(
          minCombinedBox5(unit, data),
          decimalSum(...statements.map((b, i) => (b.nontaxable === undefined ? b.taxable : values[i]))),
        ),
      )
    : maximum;
  return {
    minimum,
    maximum,
    recipient(a: FilingUnit["adults"][number], low: boolean) {
      const own = benefitStatements({ ...unit, adults: [a] });
      const total = own.reduce((n, b) => n + values[statements.indexOf(b)], 0);
      const slack = own.reduce((n, b) => n + (b.nontaxable === undefined ? b.gross - b.taxable : 0), 0);
      return Math.max(0, low ? decimalSum(total, -Math.min(slack, maximum - minimum)) : total);
    },
  };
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
      return scheduled.value.taxBeforeCredits;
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
  const net = netBenefits(input.filingUnit, context.options.federalData);
  const deductions = input.filingUnit.adults.map(a => {
    const pension = Math.round(a.annualQualifyingPension ?? 0);
    if (!pension) return 0;
    const kind = classification(input.jurisdictionInputs, a.mePension);
    if (kind === "ineligible" || kind === "taxable") return 0;
    if (kind !== "ordinary") return pension;
    const limit = number(p, "pension-maximum", "USD/year");
    const benefits = net.recipient(a, input.jurisdictionInputs.northeastClaimBound === "maximum");
    const allowed = Math.min(pension, Math.max(0, limit - Math.round(benefits)));
    return allowed - Math.round((allowed * ratio) / scale);
  });
  return Math.round(taxableBenefitTotal(input.filingUnit)) + decimalSum(...deductions);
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
