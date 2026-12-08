import type { FilingUnit } from "../../contracts/household.ts";
import { CoverageError } from "../federal/parameters.ts";
import { taxableBenefitTotal } from "../federal/seniors.ts";
import { decimalProduct, decimalSum } from "../wage-arithmetic.ts";
import { roundShare } from "./federal-deduction/rounding.ts";

type Adult = FilingUnit["adults"][number];

export function ndPensionExclusions(adult: Adult, requireClassification = true) {
  const pension = adult.annualQualifyingPension ?? 0;
  const excluded = adult.ndPensionExclusions;
  if (requireClassification && pension && !excluded)
    throw new CoverageError("annualQualifyingPension", `Classify ${adult.id}'s ND-1 pension exclusions (#703)`);
  if (excluded && decimalSum(excluded.railroad ?? 0, excluded.peaceOfficer ?? 0, excluded.military ?? 0) > pension)
    throw new CoverageError("ndPensionExclusions", `Exclusions exceed ${adult.id}'s taxable pension (#703)`);
  return excluded ?? {};
}

/** The mixed-benefit ratio is established on the joint return, even for the individual worksheet columns. */
function ndBenefitAllocation(unit: FilingUnit) {
  const { adults } = unit;
  const grossByType = (recipients: readonly Adult[], kind: "railroadEquivalentBenefits" | "socialSecurityBenefits") =>
    decimalSum(...recipients.map(a => a[kind]?.gross ?? 0));
  const railroad = grossByType(adults, "railroadEquivalentBenefits");
  const social = grossByType(adults, "socialSecurityBenefits");
  const gross = decimalSum(railroad, social);
  const taxable = taxableBenefitTotal(unit);
  return (recipients: readonly Adult[]) => {
    const rr = grossByType(recipients, "railroadEquivalentBenefits");
    const ss = grossByType(recipients, "socialSecurityBenefits");
    const mixed = railroad > 0 && social > 0;
    // With only one type, each statement already supplies its recipient's taxable share.
    const taxableRR = decimalSum(...recipients.map(a => a.railroadEquivalentBenefits?.taxable ?? 0));
    const taxableSS = decimalSum(...recipients.map(a => a.socialSecurityBenefits?.taxable ?? 0));
    return {
      line8: (pension: number) =>
        mixed
          ? roundShare(decimalSum(decimalProduct(taxable, rr), decimalProduct(pension, gross)), 1, gross)
          : Math.round(decimalSum(pension, taxableRR)),
      line15: mixed ? roundShare(taxable, ss, gross) : Math.round(taxableSS),
    };
  };
}

/** ND-1 lines 8 and 15 divide federal line 6b by gross benefit type when both statements are present. */
export function ndRetirementLines(unit: FilingUnit, requireClassification = false) {
  const { adults } = unit;
  const pensions = adults.map(a => ndPensionExclusions(a, requireClassification));
  const total = (key: "railroad" | "peaceOfficer" | "military") => decimalSum(...pensions.map(p => p[key] ?? 0));
  const { line8, line15 } = ndBenefitAllocation(unit)(adults);
  const lines = {
    ndRailroadBenefits: line8(total("railroad")),
    ndPeaceOfficerBenefits: Math.round(total("peaceOfficer")),
    ndMilitaryBenefits: Math.round(total("military")),
    ndSocialSecurityBenefits: line15,
  };
  // Each filed line increases monotonically. Assigning all unknown pensions to it gives its attainable maximum.
  const unknown = decimalSum(...adults.map(a => (a.ndPensionExclusions ? 0 : (a.annualQualifyingPension ?? 0))));
  if (
    unknown &&
    (line8(decimalSum(total("railroad"), unknown)) !== lines.ndRailroadBenefits ||
      Math.round(decimalSum(total("peaceOfficer"), unknown)) !== lines.ndPeaceOfficerBenefits ||
      Math.round(decimalSum(total("military"), unknown)) !== lines.ndMilitaryBenefits)
  )
    throw new CoverageError(
      "annualQualifyingPension",
      "Classify the pension amounts that change ND-1 lines 8, 9 or 14 (#703)",
    );
  return lines;
}

/** Both columns must remove exactly what the joint return entered on lines 8 and 15. */
export function ndWorksheetBenefits(unit: FilingUnit) {
  const { adults } = unit;
  if (!taxableBenefitTotal(unit)) return [adults.map(a => -(a.ndPensionExclusions?.railroad ?? 0))];
  const allocate = ndBenefitAllocation(unit);
  const joint = allocate(adults);
  const columns = adults.map(a => allocate([a]));
  const pensions = adults.map(a => a.ndPensionExclusions?.railroad ?? 0);
  const shares = (amounts: number[], filed: number) => {
    const remainder = filed - decimalSum(...amounts);
    if (!remainder) return [amounts];
    // Separately rounded spouse shares can disagree with the one filed dollar. Either spouse can take it.
    return amounts.map((_, i) => amounts.map((v, j) => (i === j ? v + remainder : v)));
  };
  const railroad = shares(
    columns.map((c, i) => c.line8(pensions[i])),
    joint.line8(decimalSum(...pensions)),
  );
  const social = shares(
    columns.map(c => c.line15),
    joint.line15,
  );
  return railroad.flatMap(rr =>
    social.map(ss =>
      adults.map((a, i) =>
        decimalSum(a.socialSecurityBenefits?.taxable ?? 0, a.railroadEquivalentBenefits?.taxable ?? 0, -rr[i], -ss[i]),
      ),
    ),
  );
}
