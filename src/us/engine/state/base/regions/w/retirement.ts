import { attainedAge, type FilingUnit } from "../../../../../contracts/household.ts";
import type { StateTaxBase } from "../../../../../contracts/stages.ts";
import type { CoverageGap, Jurisdiction } from "../../../../../contracts/values.ts";
import { benefitStatements, taxableBenefitTotal } from "../../../../federal/seniors.ts";
import { decimalSum } from "../../../../wage-arithmetic.ts";
import { calculateStateSchedule } from "../../../schedules/index.ts";
import {
  amount,
  byStatus,
  CoverageError,
  excess,
  federalLines,
  group,
  medicalExpenses,
  number,
  positive,
} from "../../shared.ts";
import type { BaseRuleContext } from "../../types.ts";

type Adult = FilingUnit["adults"][number];
export function westPensionType(a: Adult, state: Jurisdiction) {
  if (state === "US-HI") return a.hiExemptPension === undefined ? undefined : "classified";
  if (state === "US-CA") return a.caPension;
  if (state === "US-OR") return a.orPension;
  if (state === "US-AZ") return a.azPension;
  if (state === "US-ID") return a.idPension;
  if (state === "US-NM") return a.nmPension;
}

// Household pricing compares complete elections. A standalone filed return can compare
// the two schedules directly because all other credit inputs stay fixed.
export function retirementBase(
  context: BaseRuleContext,
  retired: { subtraction: number; uncertainty?: { minimum: number; gap: CoverageGap } },
  build: (subtraction: number) => StateTaxBase,
) {
  const { uncertainty, subtraction } = retired;
  const bound = context.input.jurisdictionInputs.westRetirementBound;
  if (uncertainty && bound === "minimum") return build(uncertainty.minimum);
  const base = build(subtraction);
  if (uncertainty && !bound && uncertainty.minimum !== subtraction) {
    const tax = (candidate: StateTaxBase) => {
      const schedule = calculateStateSchedule({ ...context.input, base: candidate });
      if (schedule.status === "incomplete") throw new CoverageError(schedule.gaps[0].path, schedule.gaps[0].reason);
      return schedule.value.taxBeforeCredits;
    };
    if (tax(base) !== tax(build(uncertainty.minimum)))
      throw new CoverageError(uncertainty.gap.path, uncertainty.gap.reason);
  }
  return base;
}

export function retirement({ input, program }: BaseRuleContext, agi: number) {
  const p = program.params;
  const unit = input.filingUnit;
  const { adults, filingStatus } = unit;
  const enhanced = Math.round(federalLines(input).additionalLines.enhancedSeniorDeduction ?? 0);
  const type = (a: Adult) =>
    westPensionType(a, input.data.jurisdiction) ??
    (input.jurisdictionInputs.pensionFullyExempt ? "railroad" : "ordinary");
  const pension = (a: Adult) => a.annualQualifyingPension ?? 0;
  const railroad = Math.round(decimalSum(...adults.map(a => (type(a) === "railroad" ? pension(a) : 0))));
  const benefits = Math.round(taxableBenefitTotal(unit));
  if (program.program === "az-resident-base-v2") {
    const seniors = adults.filter(a => attainedAge(a) >= number(p, "senior-age", "years")).length;
    const blind = adults.filter(a => a.legallyBlind).length;
    const exemption =
      seniors * number(p, "age-exemption", "USD/year") + blind * number(p, "blind-exemption", "USD/year");
    const capped = number(p, "public-pension-cap", "USD/year");
    const special = Math.round(
      decimalSum(
        ...adults.map(a =>
          type(a) === "public" ? Math.min(capped, pension(a)) : type(a) === "military" ? pension(a) : 0,
        ),
      ),
    );
    return { subtraction: benefits + railroad + special + enhanced, exemption };
  }
  if (program.program === "id-resident-base-v2") {
    // Form 39R line 8e qualifies each recipient separately. Lines 8a–d share one limit.
    const age = number(p, "retirement-age", "years");
    const disabledAge = number(p, "disabled-retirement-age", "years");
    const eligible = Math.round(
      decimalSum(
        ...adults.map(a => {
          switch (type(a)) {
            case "public":
              return a.age >= age ? pension(a) : 0;
            case "public-disabled":
            case "military":
              return a.age >= disabledAge ? pension(a) : 0;
            case "military-qualified":
              return pension(a);
            default:
              return 0;
          }
        }),
      ),
    );
    const exempt = benefits + railroad;
    if (!eligible) return { subtraction: exempt, exemption: 0 };
    const cap = byStatus(p, "retirement-cap", filingStatus);
    const statements = benefitStatements(unit);
    // Line 7 removes the taxable pension. Line 8b instead includes RRB-1099-R Box 7 less Box 8.
    const pensions = adults.filter(a => type(a) === "railroad" || (!pension(a) && a.idRailroadNet !== undefined));
    // Prior-year repayments can reduce net receipts below the taxable amount. Disability
    // reported on 1040 line 1h is part of line 7 and a separate component of line 8b.
    const missingNet = pensions.some(a => a.idRailroadNet === undefined);
    const missingDisability = pensions.some(a => pension(a) && a.idRailroadDisabilityWages === undefined);
    const deduction = (upper: boolean) => {
      if (upper && missingNet) return 0;
      const net = Math.round(
        decimalSum(
          ...pensions.flatMap(a => [a.idRailroadNet ?? 0, a.idRailroadDisabilityWages ?? (upper ? pension(a) : 0)]),
        ),
      );
      const offset = Math.max(
        0,
        Math.round(
          decimalSum(
            ...statements.map(b =>
              b.nontaxable !== undefined ? decimalSum(b.taxable, b.nontaxable) : upper ? b.gross : b.taxable,
            ),
          ),
        ),
      );
      return Math.min(eligible, excess(cap, net + offset));
    };
    const gap = missingNet
      ? { path: "idRailroadNet", reason: "Form 39R line 8b needs RRB-1099-R Box 7 less Box 8 (#696)" }
      : missingDisability
        ? {
            path: "idRailroadDisabilityWages",
            reason: "Confirm railroad disability on Form 1040 line 1h for Form 39R line 8b (#696)",
          }
        : { path: "idPension", reason: "Form 39R needs net Box 5 benefits for both spouses (#696)" };
    return {
      subtraction: exempt + deduction(false),
      exemption: 0,
      uncertainty: { minimum: exempt + deduction(true), gap },
    };
  }
  if (program.program === "nm-resident-base-v2") {
    const age = number(p, "senior-age", "years");
    const centenarians = adults.filter(a => a.age >= number(p, "centenarian-age", "years")).length;
    let medical = 0;
    if (adults.some(a => a.age >= age)) {
      const threshold = number(p, "medical-minimum", "USD/year");
      const total = medicalExpenses(input);
      const expenses = amount(input.quantities.annualUnreimbursedMedical, "annualUnreimbursedMedical");
      const premiums = decimalSum(total, -expenses);
      // Federal medical expenses can exclude part of a qualified long-term care premium.
      if (unit.nmMedical === undefined && expenses > 0 && premiums < threshold)
        throw new CoverageError(
          "nmMedical",
          "Confirm PIT-ADJ line 18 expenses including full eligible care premiums and excluding guide dogs (#794)",
        );
      if (decimalSum(unit.nmMedical ?? 0, premiums) >= threshold) medical = number(p, "medical-exemption", "USD/year");
    }
    const military = Math.round(
      decimalSum(
        ...adults.map(a => (type(a) === "military" ? Math.min(pension(a), number(p, "military-cap", "USD/year")) : 0)),
      ),
    );
    const exemptBenefits =
      agi <= byStatus(p, "social-security-limit", filingStatus)
        ? benefits
        : Math.round(decimalSum(...adults.map(a => a.railroadEquivalentBenefits?.taxable ?? 0)));
    const independent = railroad + military + exemptBenefits;
    // Only line 12 depends on the allocation. Keep lines 10, 18, 24 and 25 at both
    // endpoints and limit the combined exemption to income. Line 13 cannot be stacked.
    if (centenarians)
      return {
        subtraction: excess(agi, medical),
        exemption: Math.min(medical, agi),
        medical,
        uncertainty:
          centenarians < adults.length && agi > 0
            ? {
                minimum: Math.min(independent, excess(agi, medical)),
                gap: {
                  path: "nmCommunityIncome",
                  reason: "PIT-ADJ line 12 needs the centenarian's separate and community income (#696)",
                },
              }
            : undefined,
      };
    const boxes = adults.filter(a => a.age >= age || a.legallyBlind).length;
    const steps = Math.ceil(
      excess(agi, byStatus(p, "full-through", filingStatus)) /
        positive(group(p["band-width"], "band-width"), filingStatus, "USD/year"),
    );
    const exemption =
      boxes * excess(number(p, "full-exemption", "USD/year"), steps * number(p, "band-reduction", "USD/year"));
    return { subtraction: independent, exemption: exemption + medical, medical };
  }
  return { subtraction: 0, exemption: 0 };
}
