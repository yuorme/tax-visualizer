import { attainedAge, type FilingUnit } from "../../../../../contracts/household.ts";
import type { Jurisdiction } from "../../../../../contracts/values.ts";
import { benefitStatements, taxableBenefitTotal } from "../../../../federal/seniors.ts";
import { decimalSum } from "../../../../wage-arithmetic.ts";
import {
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
  if (state === "US-AZ") return a.azPension;
  if (state === "US-ID") return a.idPension;
  if (state === "US-NM") return a.nmPension;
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
    let allowed = 0;
    if (eligible) {
      const cap = byStatus(p, "retirement-cap", filingStatus);
      const statements = benefitStatements(unit);
      const maximumOffset = Math.round(decimalSum(...statements.map(b => b.gross)));
      if (
        eligible > excess(cap, railroad + maximumOffset) &&
        statements.some(b => b.nontaxable === undefined && b.gross !== b.taxable)
      )
        throw new CoverageError("idPension", "Form 39R needs net Box 5 benefits for both spouses (#696)");
      const offset = Math.max(0, Math.round(decimalSum(...statements.flatMap(b => [b.taxable, b.nontaxable ?? 0]))));
      allowed = Math.min(eligible, excess(cap, railroad + offset));
    }
    return { subtraction: benefits + railroad + allowed, exemption: 0 };
  }
  if (program.program === "nm-resident-base-v2") {
    const age = number(p, "senior-age", "years");
    const centenarians = adults.filter(a => a.age >= number(p, "centenarian-age", "years")).length;
    if (centenarians && centenarians < adults.length && agi > 0)
      throw new CoverageError(
        "nmCommunityIncome",
        "PIT-ADJ line 12 needs the centenarian's separate and community income (#696)",
      );
    const medical =
      adults.some(a => a.age >= age) && medicalExpenses(input) >= number(p, "medical-minimum", "USD/year")
        ? number(p, "medical-exemption", "USD/year")
        : 0;
    if (centenarians) return { subtraction: agi, exemption: 0, medical };
    const boxes = adults.filter(a => a.age >= age || a.legallyBlind).length;
    const steps = Math.ceil(
      excess(agi, byStatus(p, "full-through", filingStatus)) /
        positive(group(p["band-width"], "band-width"), filingStatus, "USD/year"),
    );
    const exemption =
      boxes * excess(number(p, "full-exemption", "USD/year"), steps * number(p, "band-reduction", "USD/year"));
    const military = Math.round(
      decimalSum(
        ...adults.map(a => (type(a) === "military" ? Math.min(pension(a), number(p, "military-cap", "USD/year")) : 0)),
      ),
    );
    const exemptBenefits =
      agi <= byStatus(p, "social-security-limit", filingStatus)
        ? benefits
        : Math.round(decimalSum(...adults.map(a => a.railroadEquivalentBenefits?.taxable ?? 0)));
    return { subtraction: railroad + military + exemptBenefits, exemption: exemption + medical, medical };
  }
  return { subtraction: 0, exemption: 0 };
}
