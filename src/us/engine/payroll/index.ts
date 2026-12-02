import type { EmployeePayrollCalculator, TaxLine, TaxLineIdentity, WorkerWageBases } from "../../contracts/stages.ts";
import type { Evidence, Unit } from "../../contracts/values.ts";
import type { JurisdictionData, Parameter } from "../../data/schema.ts";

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

function contribution(program: Program, workers: readonly WorkerWageBases[], evidence: Evidence[]): number {
  switch (program.program) {
    case "verified-zero": {
      const amount = datum(program, "amount", "USD/year", evidence);
      if (amount !== 0) throw new PayrollGap("amount: verified-zero requires an explicit zero");
      return amount;
    }
    case "ca-state-disability": {
      const rate = datum(program, "rate", "fraction", evidence);
      const share = datum(program, "employee-share", "fraction", evidence);
      unlimited(program, "wage-ceiling");
      unlimited(program, "annual-contribution-cap");
      for (const worker of workers) {
        const premium = worker.healthPremium;
        if (
          worker.healthPremiumTreatment === "section125" &&
          premium.status === "available" &&
          premium.origin === "Default"
        ) {
          evidence.push(premium.evidence);
        }
      }
      // Ordinary covered wages: qualifying cafeteria health premiums are exempt; retirement deferrals are not.
      return workers.reduce(
        (sum, worker) => sum + Math.max(0, worker.grossAnnualWages - worker.section125Reduction) * rate * share,
        0,
      );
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
      if (weeks <= 0) throw new PayrollGap("weeks: must be positive for the equal-week wage proxy");
      // The data explicitly assumes equal covered weeks and the maximum permitted pass-through.
      return workers.reduce((sum, worker) => sum + Math.min((worker.grossAnnualWages / weeks) * rate, cap) * weeks, 0);
    }
    default:
      throw new PayrollGap(`Unsupported employee payroll program: ${program.program}`);
  }
}

/** P7 state/DC worker contributions only. P5 owns federal FICA; P8b combines their tax lines. */
export const calculateEmployeePayroll: EmployeePayrollCalculator = ({ filingUnit, workers, jurisdiction }) => {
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
    const evidence = [program.evidence];
    try {
      const amount = contribution(program, workers, evidence);
      return { ...line, status: evidence.some(e => e.estimated) ? "estimated" : "calculated", amount, evidence };
    } catch (error) {
      if (!(error instanceof PayrollGap)) throw error;
      return { ...line, status: "missing", reason: error.message };
    }
  });
};
