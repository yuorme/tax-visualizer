import type { FilingUnit } from "../../contracts/household.ts";
import type { WorkerWageBases } from "../../contracts/stages.ts";
import type { FederalData } from "../../data/schema.ts";
import { totalIncomeWages } from "../wage-arithmetic.ts";
import { byStatus, group, number, positive, program, rows } from "./parameters.ts";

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
  const saver = program(data, "incomeTax", "us-federal-savers-credit-v1", unit.filingStatus).params;
  const saverBand = rows(group(saver.schedules, "schedules")[unit.filingStatus], unit.filingStatus).find(
    row => agi <= number(row, "agi-through", "USD/year"),
  );
  // Form 8880 line 4 enters current-year qualified distributions in both joint-return columns.
  const distributions = unit.adults.reduce((sum, adult) => sum + (adult.annualQualifyingPension ?? 0), 0);
  const saverBase = workers.reduce((sum, w) => {
    const adult = unit.adults.find(a => a.id === w.workerId);
    return (
      sum +
      (adult && adult.age >= number(saver, "minimum-age", "years")
        ? Math.min(
            number(saver, "contribution-cap-per-adult", "USD/year"),
            Math.max(0, w.traditional401kReduction + w.roth401kPayment - distributions),
          )
        : 0)
    );
  }, 0);
  // Form 8880 precedes Schedule 8812's credit limit. EITC never consumes this nonrefundable credit limit.
  const saversCredit = Math.min(
    remainingTax,
    saverBase * (saverBand ? number(saverBand, "credit-rate", "fraction") : 0),
  );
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
