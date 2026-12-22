import type { StateIncomeTax } from "../../../src/us/contracts/stages.ts";
import type { launchCases } from "./cases.ts";
import lines from "./worksheet-lines.json" with { type: "json" };

type Case = ReturnType<typeof launchCases> extends Iterable<infer T> ? T : never;
type WorksheetLines = {
  hand: string;
  required: string[];
  sparse: Record<string, string[]>;
  references: string[];
  payroll: string[];
  credits: Record<string, string[]>;
};

export const worksheetLines: Partial<Record<string, WorksheetLines>> = lines;

export function homeFields(id: string) {
  const plan = worksheetLines[id.slice(0, 2)];
  if (!plan) return new Set<string>();
  const fields = new Set(plan.required);
  for (const [field, homes] of Object.entries(plan.sparse)) if (homes.includes(id.slice(3))) fields.add(field);
  return fields;
}

const care = new Set([
  "ar-care",
  "ky-dependent-care",
  "la-dependent-care",
  "la-workforce-child-care",
  "md-dependent-care-nonrefundable",
  "md-dependent-care-refundable",
  "me-child-dependent-care-nonrefundable",
  "me-child-dependent-care-refundable",
  "me-adult-dependent-care-nonrefundable",
  "me-adult-dependent-care-refundable",
  "ms-dependent-care",
  "nj-child-dependent-care",
  "ny-dependent-care-2026",
  "nyc-dependent-care-inventory",
  "or-wfhdc",
  "vt-dependent-care",
  "wv-dependent-care",
]);

function applicable(input: Case["input"], field: string) {
  const { filingUnit, profile } = input;
  if (care.has(field)) return !!filingUnit.dependentCare;
  if (field === "mn-marriage" || field === "sc-two-wage-earner") return filingUnit.adults.length === 2;
  // The working-age launch returns have no disability claim and emit no 538-H award.
  if (field === "ri-elderly-disabled-property" || field === "ok-property-refund") return profile.includes("-senior-");
  return true;
}

// A split filing can have the same award on each return. Validate the exact
// program ID and amount on each return before combining those amounts.
export function worksheetAwards(input: Case["input"], taxes: readonly StateIncomeTax[]) {
  const plan = worksheetLines[input.state];
  return (field: string) => {
    const programs = plan?.credits[field];
    if (!programs) return undefined;
    let total = 0;
    for (const template of programs) {
      const id = template.replace("{status}", input.filingUnit.filingStatus);
      let found = false;
      for (const tax of taxes) {
        const matches = [...tax.nonrefundableCredits, ...tax.refundableCredits].filter(c => c.programId === id);
        if (!matches.length) continue;
        if (matches.length !== 1 || !Number.isFinite(matches[0].amount)) return NaN;
        found = true;
        total += matches[0].amount;
      }
      if (!found && applicable(input, field)) return NaN;
    }
    return total;
  };
}
