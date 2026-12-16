import { attainedAge, type FilingUnit } from "../../../../../contracts/household.ts";
import { taxableBenefitTotal } from "../../../../federal/seniors.ts";
import { decimalSum } from "../../../../wage-arithmetic.ts";
import { amount, CoverageError, excess, federalLines, group, number } from "../../shared.ts";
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
export function virginiaRetirement(context: BaseRuleContext, claim: boolean, election?: number) {
  const { input, program } = context;
  const { adults, filingStatus } = input.filingUnit;
  const age = group(program.params["age-deduction"], "age-deduction");
  const benefits = Math.round(taxableBenefitTotal(input.filingUnit));
  const afagi = Math.round(federalLines(input).adjustedGrossIncome) - benefits;
  const eligible = adults.filter(a => claim && attainedAge(a) >= number(age, "minimum-age", "years"));
  const fixed = (a: Adult) => input.data.year - attainedAge(a) < number(age, "last-fixed-birth-year", "years");
  const facts = input.jurisdictionInputs;
  const disability = adults.map(a => {
    const wages = input.workers.find(w => w.workerId === a.id)?.federalIncomeWages ?? 0;
    const pension = a.vaPension === "ordinary" ? (a.annualQualifyingPension ?? 0) : 0;
    const available = decimalSum(wages, pension);
    const pay =
      a.vaDisabilityIncome ?? (facts.saRetirementBound === "maximum" && !facts.vaLaunchClaims ? available : 0);
    if (pay > available)
      throw new CoverageError(
        "vaDisabilityIncome",
        "Disability pay must already be included in taxable wages or ordinary payments in lieu of wages",
      );
    return Math.min(Math.round(pay), number(program.params, "disability-maximum", "USD/year"));
  });
  const maximum = number(age, "maximum", "USD/year");
  const start = number(
    age,
    filingStatus === "married-filing-jointly" ? "married-start" : "unmarried-start",
    "USD/year",
  );
  // Worksheet line 1 counts only spouses actually taking the income-based deduction.
  // The age exemption remains available when the recipient chooses disability.
  const options = [0];
  adults.forEach((a, i) => {
    if (eligible.includes(a) && disability[i]) options.push(...options.map(mask => mask | (1 << i)));
  });
  function worksheet(mask: number) {
    const useAge = (a: Adult, i: number) => eligible.includes(a) && !(mask & (1 << i));
    const tested = adults.filter((a, i) => useAge(a, i) && !fixed(a));
    const shared = excess(tested.length * maximum, excess(afagi, start));
    const columns = adults.map((a, i) => {
      const ageAmount = !useAge(a, i)
        ? 0
        : fixed(a)
          ? maximum
          : a === tested[0]
            ? Math.round(shared / tested.length)
            : Math.floor(shared / tested.length);
      return { ageAmount, pay: useAge(a, i) ? 0 : disability[i] };
    });
    return { mask, columns, total: columns.reduce((sum, c) => sum + c.ageAmount + c.pay, 0) };
  }
  const selected =
    election === undefined ? options.map(worksheet).reduce((a, b) => (b.total > a.total ? b : a)) : worksheet(election);
  const federal = federalLines(input);
  let premium = 0;
  // Only amounts outside the federal medical deduction and any tax-free benefit qualify.
  let used = (federal.additionalLines.medicalDeduction ?? 0) + (federal.additionalLines.excludedMedicalPremiums ?? 0);

  const lines: Record<string, number> = { taxableBenefitsExcluded: benefits, disabilityElection: selected.mask };
  let exemptions = 0;
  let total = benefits;
  let remaining = afagi;
  adults.forEach((a, i) => {
    const wage = input.workers.find(w => w.workerId === a.id)?.federalIncomeWages ?? 0;
    const share =
      i === adults.length - 1
        ? remaining
        : Math.round(decimalSum(wage, a.annualQualifyingPension ?? 0)) + (facts.vaFirstOtherIncome ?? 0);
    remaining -= share;
    const pension = pensionExclusion(context, a, i);
    const { ageAmount, pay } = selected.columns[i];
    const deduction = ageAmount + pay;
    const worker = input.workers.find(w => w.workerId === a.id);
    if (
      (worker?.healthPremiumTreatment === "after-tax" || a.vaFuneralPremium) &&
      attainedAge(a) >= number(program.params, "premium-age", "years") &&
      wage >= number(program.params, "premium-earned-minimum", "USD/year") &&
      federal.adjustedGrossIncome <= number(program.params, "premium-agi-limit", "USD/year")
    ) {
      const paid = worker?.healthPremiumTreatment === "after-tax" ? amount(worker.healthPremium, "healthPremium") : 0;
      // Code 114 also covers the payer's own policy, outside the federal medical pool.
      const allowed = Math.round(decimalSum(excess(paid, used), a.vaFuneralPremium ?? 0));
      used = excess(used, paid);
      premium += allowed;
      lines[`premiumDeduction:${a.id}`] = allowed;
    }
    const boxes = Number(eligible.includes(a)) + Number(claim && !!a.legallyBlind);
    const extra = boxes * number(age, "exemption", "USD/year");
    total += pension + deduction;
    exemptions += extra;
    lines[`ageDeduction:${a.id}`] = ageAmount;
    lines[`disabilitySubtraction:${a.id}`] = pay;
    lines[`ageExemption:${a.id}`] = extra;
    lines[`pensionExclusion:${a.id}`] = pension;
    lines[`virginiaAgi:${a.id}`] = share - pension - deduction;
    lines[`subtractions:${a.id}`] =
      deduction +
      pension +
      Math.round(decimalSum(a.socialSecurityBenefits?.taxable ?? 0, a.railroadEquivalentBenefits?.taxable ?? 0));
  });
  return { lines, total, exemptions, premium, options };
}

// Schedule M uses income from all sources. The household has recipient columns,
// but a filed line 11 may also include unallocated interest or other income.
export function unallocatedIncome({ input }: BaseRuleContext) {
  const reported = decimalSum(
    ...input.workers.map(w => w.federalIncomeWages),
    ...input.filingUnit.adults.map(a => a.annualQualifyingPension ?? 0),
    taxableBenefitTotal(input.filingUnit),
  );
  const residual = Math.round(federalLines(input).adjustedGrossIncome) - Math.round(reported);
  // Form 760 separates losses and adjustments too. Schedule M only adds other receipts.
  return input.data.jurisdiction === "US-VA" ? residual : Math.max(0, residual);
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
  const capacity: number[] = [];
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
    capacity.push(senior || survivor === "first-qualified" ? excess(limit, Math.max(used, income + social - rr)) : 0);
    const own = senior ? available : 0;
    const extra = !senior && survivor === "first-qualified" ? available : 0;
    lines[`seniorModification:${a.id}`] = own;
    lines[`survivorModification:${a.id}`] = extra;
    lines[`pensionExclusion:${a.id}`] = pension;
    lines[`taxableBenefitsExcluded:${a.id}`] = social + railroad;
    total += social + railroad + pension + own + extra;
  });
  // The minimum puts all unassigned income in the column with least room.
  // The maximum fills each eligible column before spilling into the next.
  let other = unallocatedIncome(context);
  const least = capacity.indexOf(Math.min(...capacity));
  adults.forEach((a, i) => {
    if (i !== least && facts.saRetirementBound !== "maximum") return;
    const extra = Math.min(other, capacity[i]);
    const survivorOnly = a.age < number(program.params, "senior-age", "years") && !(a.wvDisabled ?? maximum);
    lines[`${survivorOnly ? "survivor" : "senior"}Modification:${a.id}`] += extra;
    other -= extra;
    total += extra;
  });
  // Excluding the same low-income wages twice cannot create a loss.
  return {
    total: Math.min(total, Math.max(0, Math.round(federalLines(input).adjustedGrossIncome) - earnedExclusion)),
    exemption,
    lines,
  };
}
