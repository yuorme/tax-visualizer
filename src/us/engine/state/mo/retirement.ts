import { attainedAge } from "../../../contracts/household.ts";
import type { JurisdictionInputs, StateBaseInput } from "../../../contracts/stages.ts";
import { CoverageError, type Fields, number } from "../../federal/parameters.ts";
import { roundShare } from "../federal-deduction/rounding.ts";

declare module "../../../contracts/stages.ts" {
  interface JurisdictionInputs {
    /** Filed MO-A classification by recipient. The remainder is ordinary private pension. */
    moPensions?: Record<string, { public: number; military?: number; railroad?: number }>;
    moFullYearSsdi?: Record<string, boolean>;
    /** Established claim-year disability, veteran or surviving-spouse eligibility under §135.010. */
    moPtcEligible?: boolean;
    moPtcHouseholdIncome?: number;
  }
}

/** MO-A Part 1 retirement subtractions precede the line 6 AGI lookup on MO-1040. */
export function moClassifiedRetirement(
  adult: StateBaseInput["filingUnit"]["adults"][number],
  pensions: JurisdictionInputs["moPensions"],
) {
  const type = pensions?.[adult.id];
  const exemptPension = (type?.military ?? 0) + (type?.railroad ?? 0);
  const publicPension = type?.public ?? 0;
  const privatePension = (adult.annualQualifyingPension ?? 0) - (publicPension + exemptPension);
  if (privatePension < 0)
    throw new CoverageError("moPensions", "Classified pensions exceed this recipient's taxable pension");
  return {
    publicPension,
    privatePension,
    modification: exemptPension + (adult.railroadEquivalentBenefits?.taxable ?? 0),
  };
}

export function moAdditionalStandard(input: StateBaseInput, p: Fields) {
  const { adults, filingStatus } = input.filingUnit;
  const age = number(p, "additional-standard-age", "years");
  const boxes = adults.reduce((sum, a) => sum + Number(attainedAge(a) >= age) + Number(!!a.legallyBlind), 0);
  return (
    boxes *
    number(
      p,
      filingStatus === "married-filing-jointly" ? "additional-standard-joint" : "additional-standard-single",
      "USD/year",
    )
  );
}

export function moRetirement(input: StateBaseInput, p: Fields, line6: number, deduction: number, standard: number) {
  const { adults, filingStatus } = input.filingUnit;
  const facts = input.jurisdictionInputs;
  const joint = filingStatus === "married-filing-jointly";
  // If the elected deduction already absorbs all income, every pension classification produces zero chart tax.
  // MO-PTS independently restores gross benefits and exempt retirement income.
  // In the household election, a zero-tax standard return dominates an itemization producing positive tax.
  const boundedHousehold =
    input.federalCareSource === "household" &&
    line6 <= standard &&
    (input.federal.pass === "final" ? input.federal.lines : input.federal.linesBeforeIncomeTaxSalt)
      .adjustedGrossIncome <= standard;
  const taxableBeforeRetirement = line6 > deduction && !boundedHousehold;
  const benefitAge = number(p, "benefit-age", "years");
  const totalGross = adults.reduce((sum, a) => sum + (a.socialSecurityBenefits?.gross ?? 0), 0);
  const totalTaxable = Math.round(adults.reduce((sum, a) => sum + (a.socialSecurityBenefits?.taxable ?? 0), 0));
  const first = totalGross ? roundShare(totalTaxable, adults[0].socialSecurityBenefits?.gross ?? 0, totalGross) : 0;
  const privateCap = number(p, "private-cap", "USD/year");
  const publicCap = number(p, "public-cap", "USD/year");
  let privatePension = 0;
  let publicAndBenefits = 0;
  const recipients = adults.map((a, i) => {
    const pension = a.annualQualifyingPension ?? 0;
    const type = facts.moPensions?.[a.id];
    if (taxableBeforeRetirement && pension && !type && !facts.ordinaryPrivatePension)
      throw new CoverageError("moPensions", "Identify public, military, railroad and private pensions for MO-A (#794)");
    const classified = moClassifiedRetirement(a, facts.moPensions);
    const taxable = i === 0 ? first : totalTaxable - first;
    if (taxableBeforeRetirement && taxable && a.age < benefitAge && facts.moFullYearSsdi?.[a.id] === undefined)
      throw new CoverageError(
        "moFullYearSsdi",
        "MO-A requires full-year SSDI status for this benefit recipient (#794)",
      );
    const ss = a.age >= benefitAge || facts.moFullYearSsdi?.[a.id] ? taxable : 0;
    publicAndBenefits += ss + Math.max(0, Math.min(classified.publicPension, publicCap) - ss);
    privatePension += Math.min(classified.privatePension, privateCap);
    return { income: pension + taxable, modification: classified.modification };
  });
  const modifications = recipients.reduce((sum, a) => sum + a.modification, 0);
  const privateLimit = number(p, joint ? "private-joint-threshold" : "private-single-threshold", "USD/year");
  const exemption =
    publicAndBenefits + Math.max(0, privatePension - Math.max(0, line6 - modifications - totalTaxable - privateLimit));
  return { recipients, modifications, exemption };
}
