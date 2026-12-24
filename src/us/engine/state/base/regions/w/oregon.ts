import { attainedAge } from "../../../../../contracts/household.ts";
import type { FederalData } from "../../../../../data/schema.ts";
import type { Fields } from "../../../../federal/parameters.ts";
import { taxableBenefitTotal } from "../../../../federal/seniors.ts";
import { oregonPensionLimit } from "../../../credits/regions/w/oregon.ts";
import { itemizationCredit } from "../../../credits/shared.ts";
import type { CreditInput } from "../../../credits/types.ts";
import { byStatus, CoverageError, federalLines, number } from "../../shared.ts";
import type { BaseRuleContext } from "../../types.ts";
import { roundedRatio } from "./common.ts";

/** OR-ASC 351. The part below the OR-A floor is allocated before applying individual caps. */
function specialMedical({ input, program }: BaseRuleContext, medical: number, floor: number, standard: boolean) {
  const { adults, dependents, filingStatus } = input.filingUnit;
  const p = program.params;
  const eligible = adults.filter(a => a.age >= number(p, "medical-age", "years"));
  const agi = Math.round(federalLines(input).adjustedGrossIncome);
  const total = adults.reduce((sum, a) => sum + Math.round(a.orMedical ?? 0), 0);
  if (total > medical)
    throw new CoverageError(
      "orMedical",
      "Oregon medical shares exceed the household expenses including after-tax premiums",
    );
  if (!medical || !eligible.length || agi > byStatus(p, "medical-last-through", filingStatus)) return 0;
  const band =
    agi <= byStatus(p, "medical-first-through", filingStatus)
      ? "first"
      : agi <= byStatus(p, "medical-second-through", filingStatus)
        ? "second"
        : "last";
  const cap = number(p, `medical-${band}-cap`, "USD/year");
  const scale = 10 ** number(p, "medical-share-decimals", "count");
  const share = (expense: number) =>
    Math.min(
      cap,
      standard ? expense : roundedRatio(Math.min(medical, floor), scale, roundedRatio(expense, medical, scale)),
    );
  const known = eligible.reduce((sum, a) => sum + share(Math.round(a.orMedical ?? 0)), 0);
  const remaining = medical - total;
  const unknown = eligible.filter(a => a.orMedical === undefined).length;
  if (!remaining || !unknown) return known;
  const allEligible = !dependents.length && adults.every(a => a.orMedical !== undefined || eligible.includes(a));
  const low = allEligible ? share(remaining) : 0;
  // With two undivided shares the rounded proportions can sum to one plus one unit.
  const available = standard ? remaining : Math.ceil(Math.min(medical, floor) * (remaining / medical + 1 / scale)) + 1;
  const high = unknown === 1 ? share(remaining) : Math.min(unknown * cap, available);
  if (low === high) return known + low;
  const bound = input.jurisdictionInputs.westRetirementBound;
  if (!bound)
    throw new CoverageError(
      "orMedical",
      "Allocate OR-ASC 351 medical expenses including after-tax premiums between household members (#794)",
    );
  const fraction = input.jurisdictionInputs.orMedicalFraction;
  if (fraction !== undefined) {
    // Allocate actual expenses before rounding the shares, never interpolate the tax.
    if (unknown === 1) return known + share(Math.round(remaining * fraction));
    const allocated = allEligible ? remaining : Math.round(remaining * fraction);
    const first = Math.floor((allEligible ? remaining * fraction : allocated) / 2);
    return known + share(first) + share(allocated - first);
  }
  return known + (bound === "minimum" ? low : high);
}

function pensionLines(
  input: Pick<CreditInput, "filingUnit" | "jurisdictionInputs" | "data" | "federal">,
  p: Fields,
  federalData?: FederalData,
) {
  const { adults, filingStatus } = input.filingUnit;
  const scale = 10 ** number(p, "service-decimals", "count");
  const uncertain = new Set<number>();
  const net = adults.map((a, i) => {
    const pension = Math.round(a.annualQualifyingPension ?? 0);
    const type = a.orPension ?? (input.jurisdictionInputs.pensionFullyExempt ? "railroad" : "ordinary");
    if (!a.orPension && !input.jurisdictionInputs.westLaunchClaims) uncertain.add(i);
    if (!pension) return 0;
    const fraction = input.jurisdictionInputs.orServiceFraction;
    const partial = (share: number) => {
      const months = a.orTotalService;
      const ratio =
        months && a.orPriorService === undefined
          ? roundedRatio(Math.round(months * share), months, scale)
          : Math.round(share * scale);
      return pension - roundedRatio(pension, scale, ratio);
    };
    if (fraction !== undefined && uncertain.has(i)) return partial(fraction);
    if (type === "railroad") return 0;
    if (type !== "federal") return pension;
    const { orPriorService: prior, orTotalService: total } = a;
    if (prior === 0) return pension;
    if (prior === undefined || !total) {
      uncertain.add(i);
      const bound = input.jurisdictionInputs.westRetirementBound;
      if (!bound)
        throw new CoverageError(
          "orPriorService",
          "OR-ASC 307 needs pre-October 1991 and total service months or points (#696)",
        );
      if (fraction !== undefined) return partial(fraction);
      return bound === "minimum" ? pension : 0;
    }
    if (prior > total) throw new CoverageError("orPriorService", "Pre-October 1991 service exceeds total service");
    return pension - roundedRatio(pension, scale, roundedRatio(prior, total, scale));
  });
  // Below the 811 cap, the credit can grow faster than the tax. Above it only tax grows.
  // Price that turning point after subtracting known eligible pensions. A younger spouse
  // adds liability but no credit, so also price that pension alone at its maximum.
  const variant = input.jurisdictionInputs.orPensionCase;
  if (variant && uncertain.size) {
    const credit = itemizationCredit(input.data.incomeTax.credits, "or-retirement-income-credit-v1", filingStatus);
    if (credit) {
      const age = number(credit.params, "minimum-age", "years");
      let remaining = oregonPensionLimit(input, credit.params, false, federalData);
      for (const [i, a] of adults.entries())
        if (!uncertain.has(i) && a.age >= age) remaining = Math.max(0, remaining - net[i]);
      for (const i of uncertain) {
        const a = adults[i];
        const amount = Math.round(a.annualQualifyingPension ?? 0);
        const eligible = a.age >= age;
        net[i] = variant === "credit-limit" ? (eligible ? Math.min(remaining, amount) : 0) : eligible ? 0 : amount;
        if (eligible) remaining -= net[i];
      }
    }
  }
  return {
    pensionSubtraction: adults.reduce((sum, a, i) => sum + Math.round(a.annualQualifyingPension ?? 0) - net[i], 0),
    primaryTaxablePension: net[0],
    spouseTaxablePension: net[1] ?? 0,
  };
}

// Keep the filed deduction, federal subtraction and non-pension adjustments fixed for credit-stage trials.
export function filedOregonPensionBase(input: CreditInput, federalData?: FederalData) {
  const { base, data } = input;
  const set = data.incomeTax.base;
  const rule = set.status === "available" && set.programs.find(p => p.program === "or-resident-base-v2");
  if (!rule || base.returnLines.pensionSubtraction === undefined) return base;
  const lines = pensionLines(input, rule.params, federalData);
  const delta = lines.pensionSubtraction - base.returnLines.pensionSubtraction;
  if (!delta && lines.primaryTaxablePension === base.returnLines.primaryTaxablePension) return base;
  const adjustedGrossIncome = base.adjustedGrossIncome - delta;
  return {
    ...base,
    adjustedGrossIncome,
    subtractions: base.subtractions + delta,
    taxableIncome: Math.max(0, adjustedGrossIncome - base.federalTaxSubtraction - base.deduction - base.exemptions),
    returnLines: { ...base.returnLines, ...lines },
  };
}

export function oregonRetirement(context: BaseRuleContext) {
  const { input, program } = context;
  const { adults, filingStatus } = input.filingUnit;
  const p = program.params;
  const boxes = adults.reduce(
    (sum, a) => sum + Number(attainedAge(a) >= number(p, "senior-age", "years")) + Number(!!a.legallyBlind),
    0,
  );
  const pensions = pensionLines(input, p, context.options.federalData);
  return {
    additional: boxes * byStatus(p, "additional-standard", filingStatus),
    lines: (medical: number, floor: number, standard: boolean) => ({
      socialSecuritySubtraction: Math.round(taxableBenefitTotal(input.filingUnit)),
      ...pensions,
      medicalMinimumAge: number(p, "medical-age", "years"),
      specialMedical: specialMedical(context, medical, floor, standard),
    }),
  };
}
