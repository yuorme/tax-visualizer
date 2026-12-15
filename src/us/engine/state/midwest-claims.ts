import materiality from "../../../../data/us/materiality.json" with { type: "json" };
import { attainedAge, type FilingUnit } from "../../contracts/household.ts";
import type { JurisdictionInputs } from "../../contracts/stages.ts";
import type { CoverageGap, Covered } from "../../contracts/values.ts";
import type { FederalData, JurisdictionData } from "../../data/schema.ts";
import { covered, group, number, program } from "../federal/parameters.ts";
import { hasBenefitStatements } from "../federal/seniors.ts";
import { decimalSum } from "../wage-arithmetic.ts";

type Facts = JurisdictionInputs;
type Variation = { gap: CoverageGap; apply: ((facts: Facts) => Facts)[] };

export function variation(path: string, reason: string, ...alternatives: Partial<Facts>[]): Variation {
  return { gap: { path, reason }, apply: alternatives.map(change => facts => ({ ...facts, ...change })) };
}

// Compare applied dollars after all nonrefundable limits, including combinations
// where one fact can matter only after another changes. Keep the common case first.
export function compareClaims<T>(
  inputs: Facts,
  changes: Variation[],
  price: (facts: Facts) => Covered<T>,
  score: (value: T, facts: Facts) => number,
): Covered<T> {
  const baseline = price(inputs);
  if (!changes.length || baseline.status === "incomplete") return baseline;
  const variants = [inputs];
  const scores = [score(baseline.value, inputs)];
  let low = scores[0],
    high = low;
  const gaps = new Map<string, CoverageGap>();
  for (const { gap, apply } of changes) {
    const count = variants.length;
    for (const change of apply)
      for (let i = 0; i < count; i++) {
        const facts = change(variants[i]);
        const next = price(facts);
        if (next.status === "incomplete") return next;
        const value = score(next.value, facts);
        variants.push(facts);
        scores.push(value);
        if (value !== scores[i]) gaps.set(gap.path, gap);
        low = Math.min(low, value);
        high = Math.max(high, value);
      }
  }
  return decimalSum(high, -low) > materiality.annualTaxUsd
    ? { status: "incomplete", gaps: [...gaps.values()] }
    : baseline;
}

export function wisconsinClaims(
  unit: FilingUnit,
  owner: boolean,
  data: JurisdictionData,
  inputs: Facts,
  federal?: FederalData,
) {
  return covered(() => {
    const changes: Variation[] = [];
    const housing = data.housingCredits;
    const h = housing.status === "available" && housing.programs.find(p => p.program === "wi-homestead-v2");
    if (!h) return changes;
    const { adults } = unit;
    const blind = adults.some(a => a.legallyBlind);
    const age = number(h.params, "unearned-eligibility-age", "years");
    const ageEligible = adults.some(a => attainedAge(a) >= age);
    const retirement =
      ageEligible ||
      blind ||
      unit.wiHomesteadDisabled ||
      adults.some(a => a.annualQualifyingPension) ||
      hasBenefitStatements(unit);
    const assumed = owner ? inputs.seniorLaunchParcel || inputs.wiLaunchClaims : inputs.wiLaunchClaims;
    if (adults.some(a => a.legallyBlind && a.grossAnnualWages && a.wiBlindTransport === undefined))
      changes.push(
        variation("wiBlindTransport", "Enter qualifying transportation or zero under Retirement (#696)", {
          wiMaximumTransport: true,
        }),
      );
    // The Schedule H formula applies this endpoint only when Box 1 earned income is zero.
    if (!ageEligible && unit.wiHomesteadDisabled === undefined && blind)
      changes.push(
        variation("wiHomesteadDisabled", "Confirm disability for Schedule H under Home (#794)", {
          wiDisabledClaim: true,
        }),
      );
    if (!owner && unit.wiRentIncludesHeat === undefined && !assumed)
      changes.push(
        variation("wiRentIncludesHeat", "Confirm whether rent includes heat under Home (#794)", {
          wiSeparateHeat: true,
        }),
      );
    if (unit.wiAdditionalHomesteadIncome === undefined && !assumed)
      changes.push(
        variation(
          "wiAdditionalHomesteadIncome",
          "Enter additional Schedule H receipts including pension basis or zero under Home (#794)",
          { wiNoHomestead: true },
        ),
      );
    if (owner && retirement && !assumed && inputs.wiPropertyTaxPaid === undefined) {
      const school = housing.programs.find(p => p.program === "wi-school-property-v2");
      if (school) {
        const schoolLimit = number(school.params, "maximum", "USD/year") / number(school.params, "rate", "fraction");
        const salt = federal
          ? group(
              program(federal, "incomeTax", "us-federal-itemized-deductions-v1", unit.filingStatus).params.salt,
              "salt",
            )
          : undefined;
        const maximum = salt ? Math.max(schoolLimit, number(salt, "maximum-deduction", "USD/year")) : schoolLimit;
        changes.push(
          variation(
            "wiPropertyTaxPaid",
            "Enter property tax paid during the year after refunds, or zero, under Home (#794)",
            { wiPropertyTaxPaid: 0 },
            { wiPropertyTaxPaid: maximum },
          ),
        );
      }
    }
    return changes;
  });
}
