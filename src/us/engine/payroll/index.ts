import materiality from "../../../../data/us/materiality.json" with { type: "json" };
import type { FilingUnit, UsScenario } from "../../contracts/household.ts";
import type { EmployeePayrollCalculator, TaxLine, TaxLineIdentity, WorkerWageBases } from "../../contracts/stages.ts";
import type { Evidence, Unit } from "../../contracts/values.ts";
import type { JurisdictionData, Parameter } from "../../data/schema.ts";

import { CoverageError } from "../federal/parameters.ts";
import { njCareTotals } from "../state/base/regions/ne/new-jersey-care.ts";
import { paCareSetAside } from "../state/local-income.ts";
import { decimalProduct } from "../wage-arithmetic.ts";

type Program = Extract<JurisdictionData["employeePayroll"], { status: "available" }>["programs"][number];

class PayrollGap extends Error {}

/** Read only parameters used by this rule; an unavailable cap is never an unlimited cap. */
function datum(program: Program, key: string, unit: Unit, evidence: Evidence[]): number {
  const param: Parameter | undefined = program.params[key];
  if (!param || typeof param !== "object" || Array.isArray(param) || !("status" in param) || param.unit !== unit) {
    throw new PayrollGap(`${key}: expected a ${unit} datum`);
  }
  if (param.status !== "available") throw new PayrollGap(`${key}: ${param.reason}`);
  evidence.push(param.evidence);
  return param.value;
}

function unlimited(program: Program, key: string): void {
  if (program.params[key] !== "unlimited")
    throw new PayrollGap(`${key}: this rule requires explicit unlimited coverage`);
}

type Exclusion = "section125-health" | "employer-plan-health" | "traditional" | "roth";

function employerPlanPremium(worker: WorkerWageBases): number {
  const premium = worker.healthPremium;
  if (premium.status === "missing") throw new PayrollGap(`healthPremium: ${premium.reason}`);
  return premium.status === "available" ? premium.value : 0;
}

/** Apply caps to each worker after the program's own exclusions, never to household combined wages. */
function wageContribution(
  workers: readonly WorkerWageBases[],
  rate: number,
  cap: number,
  evidence: Evidence[],
  exclusions: readonly Exclusion[] = [],
): number {
  return workers.reduce((sum, worker) => {
    const reductions = {
      "section125-health": { amount: worker.section125Reduction, input: worker.healthPremium },
      "employer-plan-health": {
        amount: exclusions.includes("employer-plan-health") ? employerPlanPremium(worker) : 0,
        input: worker.healthPremium,
      },
      traditional: { amount: worker.traditional401kReduction, input: worker.traditional401k },
      roth: { amount: worker.roth401kPayment, input: worker.roth401k },
    };
    const base = worker.grossAnnualWages - exclusions.reduce((total, key) => total + reductions[key].amount, 0);
    const subject = Math.min(cap, Math.max(0, base));
    for (const key of exclusions) {
      const { amount, input } = reductions[key];
      // Only reductions that change subject wages can contribute Default evidence.
      if (
        rate > 0 &&
        amount > 0 &&
        Math.min(cap, Math.max(0, base + amount)) !== subject &&
        (key !== "section125-health" || worker.healthPremiumTreatment === "section125") &&
        input.status === "available" &&
        input.origin === "Default"
      ) {
        evidence.push(input.evidence);
      }
    }
    return sum + subject * rate;
  }, 0);
}

function zeroContribution(program: Program, key: string, evidence: Evidence[]): number {
  const amount = datum(program, key, "USD/year", evidence);
  if (amount !== 0) throw new PayrollGap(`${key}: verified employee zero requires an explicit zero`);
  return amount;
}

function weeklyContribution(
  workers: readonly WorkerWageBases[],
  rate: number,
  cap: number,
  weeks: number,
  wageCap = Infinity,
): number {
  if (weeks <= 0) throw new PayrollGap("weeks: must be positive for the equal-week wage proxy");
  return workers.reduce(
    (sum, worker) => sum + Math.min(Math.min(worker.grossAnnualWages / weeks, wageCap) * rate, cap) * weeks,
    0,
  );
}

function activeWorkerCharge(workers: readonly WorkerWageBases[], annual: number): number {
  return workers.reduce((sum, worker) => sum + (worker.grossAnnualWages > 0 ? annual : 0), 0);
}

type NmAssessmentInput = Pick<
  Parameters<EmployeePayrollCalculator>[0],
  "workers" | "nmPitRcRange" | "nmCoveredQuarters"
>;

export function nmQuarterCounts({ workers, nmCoveredQuarters }: NmAssessmentInput) {
  let known = 0;
  const earners: string[] = [];
  for (const [i, { workerId, grossAnnualWages }] of workers.entries()) {
    if (!grossAnnualWages) continue;
    const count =
      nmCoveredQuarters && Object.hasOwn(nmCoveredQuarters, workerId) ? nmCoveredQuarters[workerId] : undefined;
    if (count === undefined) earners.push(`earner ${i + 1}`);
    else known += count;
  }
  return { known, unknown: earners.length, earners };
}

function nmAssessment(program: Program, input: NmAssessmentInput, evidence: Evidence[]) {
  const fee = datum(program, "quarterly-employee-fee", "USD", evidence);
  const { known, unknown, earners } = nmQuarterCounts(input);
  if (!unknown) return { amount: known * fee };
  const other = input.nmPitRcRange?.() ?? 0;
  const full = datum(program, "qualifying-quarters-assumed", "count", evidence);
  // Preserve completed returns. Only retry a former gap at the minimax count.
  let count = full;
  if (unknown * full * fee + other > materiality.annualTaxUsd) {
    if (program.program === "nm-workers-compensation-assessment")
      throw new PayrollGap("Enter NM covered quarter-ends for paid workers under Household.");
    count = datum(program, "midpoint-quarters", "count", evidence);
    const error = unknown * Math.max(count, full - count) * fee;
    if (error + other > materiality.annualTaxUsd)
      throw new PayrollGap("Enter NM covered quarter-ends for paid workers under Household.");
  }
  return {
    amount: (known + unknown * count) * fee,
    assumedQuarters: count,
    assumption: `${count} NM covered quarter-ends assumed for ${earners.join(" and ")}. Enter actual counts under Household to override.`,
  };
}

/** The filed credit stage checks the same uncertainty without posting a second payroll charge. */
export function nmFiledAssessmentGap(data: JurisdictionData, input: NmAssessmentInput) {
  const set = data.employeePayroll;
  if (set.status !== "available") return;
  const rule = set.programs.find(
    p => p.program === "nm-workers-compensation-assessment-v2" || p.program === "nm-workers-compensation-assessment",
  );
  if (!rule) return;
  try {
    nmAssessment(rule, input, []);
  } catch (error) {
    if (!(error instanceof PayrollGap)) throw error;
    return { path: rule.id, reason: error.message };
  }
}

function oregonWbf(
  program: Program,
  workers: readonly WorkerWageBases[],
  evidence: Evidence[],
  hours: UsScenario["orWbfHours"],
) {
  const rate = datum(program, "employee-hourly-amount", "USD", evidence);
  let flat: number | undefined;
  let fullTime: number | undefined;
  const assumed: string[] = [];
  let cents = 0;
  for (const [i, { workerId, grossAnnualWages }] of workers.entries()) {
    if (!grossAnnualWages) continue;
    const entry = hours && Object.hasOwn(hours, workerId) ? hours[workerId] : undefined;
    let periods: number[];
    if (entry === undefined) {
      fullTime ??= datum(program, "full-time-annual-hours", "count", evidence);
      assumed.push(`earner ${i + 1}`);
      periods = [fullTime];
    } else if (entry === "untracked-flat") {
      flat ??= datum(program, "assumed-annual-hours", "count", evidence);
      periods = [flat];
    } else {
      periods = Array.isArray(entry) ? entry : [entry];
    }
    // OAR 436-070-0020(1)(b) rounds cents half up per pay period, never hours.
    for (const period of periods) cents += Math.round(decimalProduct(rate, period, 100));
  }
  const amount = cents / 100;
  if (fullTime === undefined) return { amount };
  return {
    amount,
    assumption: `Full-time work assumed for ${assumed.join(" and ")} (${fullTime.toLocaleString("en-US")} hours each). Enter actual hours under Household to override.`,
  };
}

function njCareContribution(
  unit: FilingUnit,
  workers: readonly WorkerWageBases[],
  excluded: number,
  cap: number,
  rate: number,
) {
  const first = workers.find(w => w.workerId === unit.adults[0].id);
  const second = workers.find(w => w.workerId !== unit.adults[0].id);
  if (!first) throw new PayrollGap("Missing first NJ worker");
  const allocated = unit.njFirstWorkerExcludedCareBenefits;
  const capacity = (w: WorkerWageBases) => Math.max(0, cap - w.grossAnnualWages);
  const firstRoom = capacity(first);
  const secondRoom = second ? capacity(second) : 0;
  const ordinary = wageContribution(workers, rate, cap, []);
  const split = second ? allocated : excluded;
  if (allocated !== undefined && (allocated > excluded || (!second && allocated !== excluded)))
    throw new PayrollGap(
      "Reconcile the NJ worker allocation with excluded benefits. See https://github.com/yuorme/tax-visualizer/issues/700.",
    );
  if (split !== undefined)
    return ordinary + rate * (Math.min(firstRoom, split) + Math.min(secondRoom, excluded - split));
  // The least subject pay puts everything on the worker with less room. Filling both caps maximizes it.
  const least = Math.min(firstRoom, secondRoom, excluded);
  const most = Math.min(firstRoom + secondRoom, excluded);
  if (rate && least !== most)
    throw new PayrollGap(
      "Allocate excluded dependent-care benefits between NJ workers for this payroll cap. See https://github.com/yuorme/tax-visualizer/issues/700.",
    );
  return ordinary + rate * least;
}

function contribution(program: Program, input: Parameters<EmployeePayrollCalculator>[0], evidence: Evidence[]): number {
  const { workers, filingUnit: unit, federal } = input;
  switch (program.program) {
    case "verified-zero": {
      if (Object.hasOwn(program.params, "amount")) return zeroContribution(program, "amount", evidence);
      // NH and RI publish an explicit zero employee percentage rather than an annual dollar amount.
      const rate = datum(program, "rate", "percent", evidence);
      if (rate !== 0) throw new PayrollGap("rate: verified employee zero requires an explicit zero");
      return rate;
    }
    case "dc-employer-only-paid-leave-v1":
    case "fl-employee-program-default-v1":
    case "ga-employee-program-default-v1":
    case "md-no-2026-famli-contribution-v1":
    case "nc-employee-program-default-v1":
    case "sc-employee-program-default-v1":
    case "va-no-2026-paid-leave-contribution-v1":
    case "wv-employee-program-default-v1":
      return zeroContribution(program, "annual-amount", evidence);
    case "ca-state-disability": {
      const rate = datum(program, "rate", "fraction", evidence);
      const share = datum(program, "employee-share", "fraction", evidence);
      unlimited(program, "wage-ceiling");
      unlimited(program, "annual-contribution-cap");
      // Ordinary covered wages: qualifying cafeteria health premiums are exempt; retirement deferrals are not.
      return wageContribution(workers, rate * share, Infinity, evidence, ["section125-health"]);
    }
    case "ny-paid-family-leave": {
      const rate = datum(program, "rate", "percent", evidence) / 100;
      const cap = datum(program, "annual-cap", "USD/year", evidence);
      return workers.reduce((sum, worker) => sum + Math.min(worker.grossAnnualWages * rate, cap), 0);
    }
    case "ny-disability": {
      const rate = datum(program, "rate", "percent", evidence) / 100;
      const cap = datum(program, "weekly-cap", "USD/week", evidence);
      const weeks = datum(program, "weeks", "weeks/year", evidence);
      // The data explicitly assumes equal covered weeks and the maximum permitted pass-through.
      return weeklyContribution(workers, rate, cap, weeks);
    }
    case "wa-paid-family-medical-leave": {
      const total = datum(program, "total-rate", "fraction", evidence);
      const share = datum(program, "employee-share", "fraction", evidence);
      const cap = datum(program, "wage-base-cap", "USD/year", evidence);
      return wageContribution(workers, total * share, cap, evidence);
    }
    case "wa-cares-long-term-care": {
      const rate = datum(program, "rate", "fraction", evidence);
      unlimited(program, "wage-ceiling");
      return wageContribution(workers, rate, Infinity, evidence);
    }
    case "ak-unemployment-employee": {
      const rate = datum(program, "rate", "fraction", evidence);
      const cap = datum(program, "wage-base-cap", "USD/year", evidence);
      return wageContribution(workers, rate, cap, evidence, ["employer-plan-health", "traditional", "roth"]);
    }
    case "co-famli": {
      const total = datum(program, "total-rate", "fraction", evidence);
      const share = datum(program, "employee-share", "fraction", evidence);
      const cap = datum(program, "wage-cap", "USD/year", evidence);
      return wageContribution(workers, total * share, cap, evidence);
    }
    case "capped-worker-wage-contribution": {
      const rate = datum(program, "rate", "fraction", evidence);
      const cap = datum(program, "wage-cap", "USD/year", evidence);
      return wageContribution(workers, rate, cap, evidence);
    }
    case "de-full-coverage-state-plan-v1": {
      const rate = ["employee-parental-rate", "employee-medical-rate", "employee-family-care-rate"].reduce(
        (sum, key) => sum + datum(program, key, "percent", evidence) / 100,
        0,
      );
      const cap = datum(program, "per-worker-wage-cap", "USD/year", evidence);
      return wageContribution(workers, rate, cap, evidence, ["section125-health"]);
    }
    case "or-paid-family-medical-leave": {
      const total = datum(program, "total-rate", "fraction", evidence);
      const share = datum(program, "employee-share", "fraction", evidence);
      const cap = datum(program, "wage-cap", "USD/year", evidence);
      return wageContribution(workers, total * share, cap, evidence, ["section125-health"]);
    }
    case "nj-temporary-disability":
    case "nj-family-leave":
    case "nj-unemployment":
    case "nj-workforce": {
      const rate = datum(program, "rate", "percent", evidence) / 100;
      const cap = datum(program, "annual-wage-cap", "USD/year", evidence);
      const total = (unit.dependentCare ?? unit.paScheduleDC)?.excludedDependentCareBenefits;
      const bounds = njCareTotals(unit, federal);
      if (!bounds && !total && unit.njFirstWorkerExcludedCareBenefits === undefined)
        return wageContribution(workers, rate, cap, evidence);
      const excluded = total ?? bounds?.minimum ?? 0;
      if (excluded || bounds?.maximum) datum(program, "wage-base-evidence", "multiplier", evidence);
      const charge = (benefit: number) => njCareContribution(unit, workers, benefit, cap, rate);
      const amount = charge(excluded);
      if (bounds && bounds.maximum !== excluded && amount !== charge(bounds.maximum))
        throw new PayrollGap(
          "Enter total federally excluded benefits for NJ covered payroll wages. See https://github.com/yuorme/tax-visualizer/issues/700.",
        );
      return amount;
    }
    case "ct-paid-leave":
    case "me-pfml":
    case "ma-pfml-family":
    case "ma-pfml-medical":
    case "ri-tdi-tci": {
      const rate = datum(program, "rate", "percent", evidence) / 100;
      const cap = datum(program, "annual-wage-cap", "USD/year", evidence);
      const exclusions: Exclusion[] =
        program.program === "ri-tdi-tci"
          ? ["employer-plan-health", "traditional", "roth"]
          : program.program === "ct-paid-leave" || program.program === "me-pfml"
            ? ["section125-health"]
            : [];
      return wageContribution(workers, rate, cap, evidence, exclusions);
    }
    case "pa-employee-unemployment": {
      const rate = datum(program, "rate", "percent", evidence) / 100;
      // The handbook counts cafeteria benefits financed by employee contributions. The tax has no wage cap.
      return wageContribution(workers, rate, Infinity, evidence) + paCareSetAside(unit) * rate;
    }
    case "vt-child-care-contribution": {
      const rate = datum(program, "rate", "percent", evidence) / 100;
      return wageContribution(workers, rate, Infinity, evidence, ["section125-health", "traditional"]);
    }
    case "or-statewide-transit": {
      const rate = datum(program, "rate", "fraction", evidence);
      unlimited(program, "wage-ceiling");
      return wageContribution(workers, rate, Infinity, evidence, ["section125-health", "traditional"]);
    }
    case "hi-temporary-disability":
    case "hi-temporary-disability-v2": {
      const rate = datum(program, "rate", "fraction", evidence);
      const cap = datum(program, "weekly-cap", "USD/week", evidence);
      const weeks = datum(program, "assumed-paid-weeks", "weeks/year", evidence);
      const wageCap = datum(program, "weekly-wage-base", "USD/week", evidence);
      if (program.program === "hi-temporary-disability") return weeklyContribution(workers, rate, cap, weeks, wageCap);
      if (weeks <= 0) throw new PayrollGap("weeks: must be positive for the equal-week wage proxy");
      if (rate === 0) return 0;
      // With uniform paid weeks, the lower weekly limit gives a single annual wage cap per worker.
      const annualWageCap = Math.min(wageCap, cap / rate) * weeks;
      return wageContribution(workers, rate, annualWageCap, evidence, ["section125-health"]);
    }
    case "nm-workers-compensation-assessment":
      return nmAssessment(program, input, evidence).amount;
    case "or-workers-benefit-fund": // Original P7 collector snapshot.
    case "wa-workers-compensation-employee": {
      const hourly = datum(program, "employee-hourly-amount", "USD", evidence);
      const hours = datum(
        program,
        program.program === "or-workers-benefit-fund" ? "assumed-annual-hours" : "annual-hours-per-active-worker",
        "count",
        evidence,
      );
      return activeWorkerCharge(workers, hourly * hours);
    }
    default:
      throw new PayrollGap(`Unsupported employee payroll program: ${program.program}`);
  }
}

/** P7 state/DC worker contributions only. P5 owns federal FICA; P8b combines their tax lines. */
export const calculateEmployeePayroll: EmployeePayrollCalculator = input => {
  const { filingUnit, jurisdiction, mnPaidLeaveWithheld } = input;
  const identity = (id: string): TaxLineIdentity => ({
    kind: "tax",
    id,
    category: "employee-payroll",
    jurisdiction: jurisdiction.jurisdiction,
  });
  const set = jurisdiction.employeePayroll;
  if (set.status === "missing") return [{ ...identity("employee-payroll"), status: "missing", reason: set.reason }];
  if (set.status === "inapplicable") {
    return [{ ...identity("employee-payroll"), status: "inapplicable", reason: set.reason, evidence: [set.evidence] }];
  }

  const groups = new Map<string, Program[]>();
  for (const program of set.programs) {
    const group = groups.get(program.id) ?? [];
    group.push(program);
    groups.set(program.id, group);
  }
  return [...groups.values()].map((periods): TaxLine => {
    const program = periods[0];
    const line = identity(program.id);
    // Annual wages do not describe when pay was earned. Do not invent a proration across dated rule changes.
    if (
      periods.length !== 1 ||
      program.effective.from !== `${jurisdiction.year}-01-01` ||
      program.effective.through !== `${jurisdiction.year}-12-31`
    ) {
      return {
        ...line,
        status: "missing",
        reason: "Payroll rule needs full-year coverage; dated wage allocation is unavailable",
      };
    }
    if (!program.filingStatuses.includes(filingUnit.filingStatus)) {
      return {
        ...line,
        status: "inapplicable",
        reason: "Program does not apply to this filing status",
        evidence: [program.evidence],
      };
    }
    if (program.program === "hi-prepaid-health-premium-limit" && program.params["tax-line-item"] === false) {
      return {
        ...line,
        status: "inapplicable",
        evidence: [program.evidence],
        reason: "Prepaid health limits adjust the health premium; they are not an additional employee payroll tax",
      };
    }
    const evidence = [program.evidence];
    try {
      if (
        program.id === "mn-paid-leave" &&
        program.program === "capped-worker-wage-contribution" &&
        mnPaidLeaveWithheld !== undefined
      )
        return { ...line, status: "calculated", amount: mnPaidLeaveWithheld, evidence };
      if (program.program === "nm-workers-compensation-assessment-v2")
        return { ...line, status: "estimated", ...nmAssessment(program, input, evidence), evidence };
      if (program.program === "or-workers-benefit-fund-v3") {
        const fund = oregonWbf(program, input.workers, evidence, input.orWbfHours);
        return { ...line, status: "estimated", ...fund, evidence };
      }
      const amount = contribution(program, input, evidence);
      if (program.program === "pa-employee-unemployment" && paCareSetAside(filingUnit))
        return {
          ...line,
          status: "estimated",
          amount,
          assumption: "Dependent care benefits assumed set aside from pay, which counts as unemployment wages.",
          evidence,
        };
      return { ...line, status: evidence.some(e => e.estimated) ? "estimated" : "calculated", amount, evidence };
    } catch (error) {
      if (!(error instanceof PayrollGap || error instanceof CoverageError)) throw error;
      return { ...line, status: "missing", reason: error.message };
    }
  });
};
