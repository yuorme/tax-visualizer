import { attainedAge, type FilingUnit } from "../../../../../contracts/household.ts";
import { taxableBenefitTotal } from "../../../../federal/seniors.ts";
import { decimalSum } from "../../../../wage-arithmetic.ts";
import { excess, federalLines, group, number } from "../../shared.ts";
import type { BaseRuleContext } from "../../types.ts";
import { uncertainPension } from "./retirement.ts";

type Adult = FilingUnit["adults"][number];

function pensionExclusion({ input, program }: BaseRuleContext, adult: Adult, index: number) {
  const facts = input.jurisdictionInputs;
  const pension = Math.round(adult.annualQualifyingPension ?? 0);
  const va = input.data.jurisdiction === "US-VA";
  if (uncertainPension(adult, input.data.jurisdiction, facts))
    return facts.saPensionExclusions?.[index] ?? (facts.saRetirementBound === "maximum" ? pension : 0);
  const kind = va ? adult.vaPension : adult.wvPension;
  if (kind === "military" && va) return Math.min(pension, number(program.params, "military-maximum", "USD/year"));
  if (kind === "public") return Math.min(pension, number(program.params, "public-limit", "USD/year"));
  return kind === "military" || kind === "railroad" || kind === "exempt" || kind === "public-safety" ? pension : 0;
}

// Form 760 line 4 uses federal AGI less taxable line 6b, before Schedule ADJ subtractions.
export function virginiaRetirement(context: BaseRuleContext, claim: boolean) {
  const { input, program } = context;
  const { adults, filingStatus } = input.filingUnit;
  const age = group(program.params["age-deduction"], "age-deduction");
  const benefits = Math.round(taxableBenefitTotal(input.filingUnit));
  const afagi = Math.round(federalLines(input).adjustedGrossIncome) - benefits;
  const eligible = adults.filter(a => claim && attainedAge(a) >= number(age, "minimum-age", "years"));
  const fixed = (a: Adult) => input.data.year - attainedAge(a) < number(age, "last-fixed-birth-year", "years");
  const tested = eligible.filter(a => !fixed(a));
  const maximum = number(age, "maximum", "USD/year");
  const start = number(
    age,
    filingStatus === "married-filing-jointly" ? "married-start" : "unmarried-start",
    "USD/year",
  );
  const shared = excess(tested.length * maximum, excess(afagi, start));
  const lines: Record<string, number> = { taxableBenefitsExcluded: benefits };
  let exemptions = 0;
  let total = benefits;
  let remaining = afagi;
  adults.forEach((a, i) => {
    const wage = input.workers.find(w => w.workerId === a.id)?.federalIncomeWages ?? 0;
    const share = i === adults.length - 1 ? remaining : Math.round(decimalSum(wage, a.annualQualifyingPension ?? 0));
    remaining -= share;
    const pension = pensionExclusion(context, a, i);
    const deduction = !eligible.includes(a)
      ? 0
      : fixed(a)
        ? maximum
        : a === tested[0]
          ? Math.round(shared / tested.length)
          : Math.floor(shared / tested.length);
    const boxes = Number(eligible.includes(a)) + Number(claim && !!a.legallyBlind);
    const extra = boxes * number(age, "exemption", "USD/year");
    total += pension + deduction;
    exemptions += extra;
    lines[`ageDeduction:${a.id}`] = deduction;
    lines[`ageExemption:${a.id}`] = extra;
    lines[`pensionExclusion:${a.id}`] = pension;
    lines[`virginiaAgi:${a.id}`] = share - pension - deduction;
    lines[`subtractions:${a.id}`] =
      deduction +
      pension +
      Math.round(decimalSum(a.socialSecurityBenefits?.taxable ?? 0, a.railroadEquivalentBenefits?.taxable ?? 0));
  });
  return { lines, total, exemptions };
}

export function westVirginiaRetirement(context: BaseRuleContext, earnedExclusion: number) {
  const { input, program } = context;
  const { adults } = input.filingUnit;
  const facts = input.jurisdictionInputs;
  const maximum = facts.saRetirementBound === "maximum" && !facts.wvLaunchClaims;
  const survivor = adults.length === 1 ? (adults[0].wvSurvivor ?? (maximum ? "first-qualified" : "none")) : "none";
  const exemption = survivor === "none" ? 0 : number(program.params, "survivor-exemption", "USD/year");
  const limit = number(program.params, "modification-limit", "USD/year");
  const lines: Record<string, number> = { survivorExemption: exemption };
  let total = 0;
  adults.forEach((a, i) => {
    const wages = input.workers.find(w => w.workerId === a.id)?.federalIncomeWages ?? 0;
    const social = Math.round(
      (a.socialSecurityBenefits?.taxable ?? 0) * number(program.params, "social-security-share", "fraction"),
    );
    const railroad = Math.round(a.railroadEquivalentBenefits?.taxable ?? 0);
    const pension = pensionExclusion(context, a, i);
    const income = Math.round(decimalSum(wages, a.annualQualifyingPension ?? 0));
    // Schedule M line 40 is outside box (c). Lines 29–34 instead consume the person's limit in box (d).
    // The largest plausible subtraction is railroad income, which leaves room for wages.
    const rr = a.wvPension === "railroad" || uncertainPension(a, input.data.jurisdiction, facts) ? pension : 0;
    const used = social + pension - rr;
    const available = excess(Math.min(limit, income + social - rr), used);
    const senior = a.age >= number(program.params, "senior-age", "years") || (a.wvDisabled ?? maximum);
    const own = senior ? available : 0;
    const extra = !senior && survivor === "first-qualified" ? available : 0;
    lines[`seniorModification:${a.id}`] = own;
    lines[`survivorModification:${a.id}`] = extra;
    lines[`pensionExclusion:${a.id}`] = pension;
    lines[`taxableBenefitsExcluded:${a.id}`] = social + railroad;
    total += social + railroad + pension + own + extra;
  });
  // Excluding the same low-income wages twice cannot create a loss.
  return {
    total: Math.min(total, Math.max(0, Math.round(federalLines(input).adjustedGrossIncome) - earnedExclusion)),
    exemption,
    lines,
  };
}
