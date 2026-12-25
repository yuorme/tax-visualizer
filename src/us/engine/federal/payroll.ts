import type { FilingUnit } from "../../contracts/household.ts";
import type { TaxLine, WorkerWageBases } from "../../contracts/stages.ts";
import type { FederalData } from "../../data/schema.ts";
import { byStatus, covered, number, program, validateWorkerIds } from "./parameters.ts";

export interface FederalPayrollInput {
  filingUnit: FilingUnit;
  workers: readonly WorkerWageBases[];
  data: FederalData;
}

/** Employee liability, never employer shares or withholding. Additional Medicare uses the filing unit. */
export function calculateFederalPayroll({ filingUnit, workers, data }: FederalPayrollInput): readonly TaxLine[] {
  const definitions = [
    { id: "federal-social-security", formula: "us-federal-social-security-v1", additional: false },
    { id: "federal-medicare", formula: "us-federal-medicare-v1", additional: false },
    { id: "federal-additional-medicare", formula: "us-federal-medicare-v1", additional: true },
  ];
  const lines: TaxLine[] = definitions.map(definition => {
    const identity = {
      kind: "tax" as const,
      category: "employee-payroll" as const,
      jurisdiction: "US" as const,
      id: definition.id,
    };
    const result = covered(() => {
      validateWorkerIds(filingUnit, workers);
      const rule = program(data, "payroll", definition.formula, filingUnit.filingStatus);
      const p = rule.params;
      const wages = workers.reduce((sum, w) => sum + w.medicareWages, 0);
      const amount = definition.additional
        ? Math.max(0, wages - byStatus(p, "additional-threshold", filingUnit.filingStatus)) *
          number(p, "additional-rate", "fraction")
        : definition.formula === "us-federal-social-security-v1"
          ? workers.reduce(
              (sum, w) =>
                sum +
                Math.min(w.socialSecurityWages, number(p, "wage-base-per-worker", "USD/year")) *
                  number(p, "employee-rate", "fraction"),
              0,
            )
          : wages * number(p, "employee-rate", "fraction");
      const wageEvidence = workers.flatMap(w =>
        w.section125Reduction > 0 && w.healthPremium.status === "available" && w.healthPremium.origin === "Default"
          ? [w.healthPremium.evidence]
          : [],
      );
      return { amount, evidence: [rule.evidence, ...wageEvidence] };
    });
    return result.status === "complete"
      ? {
          ...identity,
          status: result.value.evidence.some(e => e.estimated) ? "estimated" : "calculated",
          ...result.value,
        }
      : {
          ...identity,
          status: "missing" as const,
          reason: result.gaps.map(g => `${g.path}: ${g.reason}`).join("; "),
          gaps: result.gaps,
        };
  });
  if (data.payroll.status === "available") {
    for (const rule of data.payroll.programs) {
      if (rule.filingStatuses.includes(filingUnit.filingStatus) && !definitions.some(d => d.formula === rule.program)) {
        lines.push({
          kind: "tax",
          category: "employee-payroll",
          jurisdiction: "US",
          id: rule.id,
          status: "missing",
          reason: `Unsupported federal payroll program: ${rule.program}`,
        });
      }
    }
  }
  return lines;
}
