import type { FilingUnit } from "../../contracts/household.ts";
import type { WorkerWageBases } from "../../contracts/stages.ts";
import type { FederalData } from "../../data/schema.ts";
import { decimalSum, totalIncomeWages } from "../wage-arithmetic.ts";
import { byStatus, CoverageError, group, number, positive, program, rows } from "./parameters.ts";

function retirementSavingsCredit(
  unit: FilingUnit,
  workers: readonly WorkerWageBases[],
  agi: number,
  remainingTax: number,
  data: FederalData,
) {
  const saver = program(data, "incomeTax", "us-federal-savers-credit-v1", unit.filingStatus).params;
  const saverBand = rows(group(saver.schedules, "schedules")[unit.filingStatus], unit.filingStatus).find(
    row => agi <= number(row, "agi-through", "USD/year"),
  );
  let countable = 0;
  let unclassified = 0;
  for (const adult of unit.adults) {
    const total = adult.annualQualifyingPension ?? 0;
    const payments = adult.iaSurvivorPensions ?? [];
    if (!payments.length && !total) continue;
    if (decimalSum(...payments.map(p => p.amount)) > total)
      throw new CoverageError("iaSurvivorPensions", "Survivor payments exceed the recipient's taxable pension");
    countable = decimalSum(countable, total);
    for (const p of payments) {
      if (p.inheritedIra && p.coveredPublicSafetyPlan)
        throw new CoverageError("inheritedIra", "A covered public-safety plan cannot also be an inherited IRA");
      if (p.beneficiary === "surviving-spouse" || p.coveredPublicSafetyPlan) continue;
      if (p.inheritedIra) countable = decimalSum(countable, -p.amount);
      else if (p.inheritedIra === undefined) unclassified = decimalSum(unclassified, p.amount);
    }
  }

  // Form 8880 line 4 uses the same current-year countable distributions in both joint-return columns.
  const rate = saverBand ? number(saverBand, "credit-rate", "fraction") : 0;
  const eligible = workers.filter(w => {
    const adult = unit.adults.find(a => a.id === w.workerId);
    const studentMonth = unit.dependentCare?.deemedEarningsMonths?.some(
      m => m.workerId === w.workerId && m.reason === "student",
    );
    return adult && !adult.careFullTimeStudent && !studentMonth && adult.age >= number(saver, "minimum-age", "years");
  });
  const creditAt = (distributions: number) => {
    const base = eligible.reduce((sum, w) => {
      const contribution = decimalSum(w.traditional401kReduction, w.roth401kPayment, -distributions);
      return sum + Math.min(number(saver, "contribution-cap-per-adult", "USD/year"), Math.max(0, contribution));
    }, 0);
    return Math.min(remainingTax, base * rate);
  };
  const credit = creditAt(countable);
  if (unclassified && credit !== creditAt(decimalSum(countable, -unclassified)))
    throw new CoverageError("inheritedIra", "Classify the nonspouse survivor payment for Form 8880 line 4 (#682)");
  return credit;
}

export function federalCredits(
  unit: FilingUnit,
  workers: readonly WorkerWageBases[],
  agi: number,
  remainingTax: number,
  eitc: number,
  employeeFica: () => number,
  data: FederalData,
  earnedIncome = totalIncomeWages(workers),
) {
  // Form 8880 precedes Schedule 8812's credit limit. EITC never consumes this nonrefundable credit limit.
  const saversCredit = retirementSavingsCredit(unit, workers, agi, remainingTax, data);
  const child = program(data, "incomeTax", "us-federal-child-credits-v1", unit.filingStatus).params;
  // #422 assumes every false eligibleSsn is a timely ITIN; any joint SSN suffices for CTC, all for EITC.
  const filerEligible = unit.adults.some(a => a.eligibleSsn);
  const ctcChildren = unit.dependents.filter(
    d =>
      filerEligible &&
      d.childTaxCreditQualifyingChild &&
      d.age < number(child, "child-age-exclusive", "years") &&
      d.eligibleSsn,
  );
  const odcDependents = unit.dependents.filter(
    d => !ctcChildren.includes(d) && (d.otherDependentCreditEligible || d.childTaxCreditQualifyingChild),
  );
  const childCreditBeforePhaseout = ctcChildren.length * number(child, "child-credit", "USD/year");
  const otherDependentCreditBeforePhaseout = odcDependents.length * number(child, "other-dependent-credit", "USD/year");
  const childCreditPhaseout =
    Math.ceil(
      Math.max(0, agi - byStatus(child, "phaseout-start", unit.filingStatus)) /
        positive(child, "phaseout-income-step", "USD/year"),
    ) * number(child, "phaseout-reduction-per-step", "USD/year");
  const childCreditsAfterPhaseout = Math.max(
    0,
    childCreditBeforePhaseout + otherDependentCreditBeforePhaseout - childCreditPhaseout,
  );
  const childTaxCredit = Math.min(childCreditsAfterPhaseout, remainingTax - saversCredit);
  const earnedRoute =
    Math.max(0, earnedIncome - number(child, "refundable-earned-income-floor", "USD/year")) *
    number(child, "refundable-earned-income-rate", "fraction");
  const refundableLimit = Math.min(
    childCreditsAfterPhaseout - childTaxCredit,
    ctcChildren.length * number(child, "refundable-child-ceiling", "USD/year"),
  );
  // Schedule 8812 skips Part II-B when earned income already supplies the maximum refundable amount.
  const payrollRoute =
    ctcChildren.length >= number(child, "payroll-alternative-minimum-children", "count") &&
    earnedRoute < refundableLimit
      ? Math.max(0, employeeFica() - eitc)
      : 0;
  const additionalChildTaxCredit = Math.min(refundableLimit, Math.max(earnedRoute, payrollRoute));
  return {
    saversCredit,
    childTaxCredit, // Combined CTC/ODC, Schedule 8812 line 14 / Form 1040 line 19.
    additionalChildTaxCredit,
    childCreditBeforePhaseout,
    otherDependentCreditBeforePhaseout,
    childCreditPhaseout,
    childCreditsAfterPhaseout,
    actcEarnedIncomeRoute: earnedRoute,
    actcPayrollRoute: payrollRoute,
  };
}
