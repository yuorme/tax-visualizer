import type { CountryResult, LedgerEntry } from "../ui/country-result.ts";
import type { AppliedCredit, FederalReturnLines, TaxLine } from "./contracts/stages.ts";
import type { CoverageGap, Jurisdiction } from "./contracts/values.ts";
import type { HouseholdJurisdictionResult } from "./engine/household.ts";
import { ohioHistoryAssumption } from "./engine/state/mi-oh-claims.ts";
import { decimalSum } from "./engine/wage-arithmetic.ts";

/** The Canadian chart's types, with the state in place of the province. County and city income taxes have no
 * Canadian counterpart, so they keep their own type. The US has no foreign withholding or carbon amounts. */
export const usLines = ["fed", "state", "local", "payroll", "sales", "property", "fuel", "benefits"] as const;
export type UsLine = (typeof usLines)[number];

export interface StateCredit {
  /** The program's id in the year's data, or federal-* for a credit on the federal return. */
  id: string;
  /** Positive dollars applied this year. */
  amount: number;
  /** The type this credit has already reduced. Those in benefits add up to that type's amount. */
  line: "fed" | "state" | "property" | "benefits";
}

/** A usual answer used in place of a blank one. #1164 supplies more of these on the household result. */
export interface AssumedAnswer {
  /** The id of the box that changes the answer. It is on the page when this state is the home or the comparison. */
  control: string;
  label: string;
  effective: string;
  note: string;
}

/** One state's result for the chart, the table and the list of assumed answers. Refunds are negative. */
export type StateResult = Pick<CountryResult<UsLine>, "ledger" | "grossTax"> & {
  jurisdiction: Jurisdiction;
  /** Sum of the ledger. It is a known part of the tax unless the status is complete. */
  subtotal: number;
  /** Credits on a finished income tax return. When that return is blank, only separate refunds are known. */
  credits: StateCredit[];
  assumedAnswers: readonly AssumedAnswer[];
} & (
    | { status: "complete"; netTax: number; canOrder: true }
    /** A missing answer could change the total. */
    | { status: "blank"; netTax: null; canOrder: false; questions: CoverageGap[] }
    /** Our own checks for this state haven't passed, so its amounts aren't a result to show. */
    | { status: "withheld"; netTax: null; canOrder: false; questions: CoverageGap[] }
  );

const lineOf = {
  "employee-payroll": "payroll",
  "local-income": "local",
  sales: "sales",
  property: "property",
  gasoline: "fuel",
  "refundable-credit": "benefits",
} as const satisfies Record<Exclude<TaxLine["category"], "income">, UsLine>;

/** The types a tax line belongs to. A return's refundable credits move to benefits, as on the Canadian page. */
function linesOf(line: TaxLine): readonly UsLine[] {
  if (line.category !== "income") return [lineOf[line.category]];
  if (line.id === "income-election") return ["fed", "state", "benefits"];
  return [line.jurisdiction === "US" ? "fed" : "state", "benefits"];
}

function coverageOf(lines: readonly TaxLine[]): LedgerEntry["coverage"] {
  if (lines.some(l => l.status === "missing")) return "missing";
  if (lines.some(l => l.status === "estimated")) return "estimated";
  return lines.some(l => l.status === "calculated") ? "calculated" : "inapplicable";
}

const federalCredits = (federal: FederalReturnLines) => {
  const { additionalLines: extra } = federal;
  return {
    nonrefundable: {
      "federal-dependent-care-credit": extra.dependentCareCredit,
      "federal-elderly-credit": extra.elderlyCredit,
      "federal-education-credit": extra.nonrefundableEducationCredit,
      "federal-savers-credit": extra.saversCredit,
      "federal-child-tax-credit": federal.childTaxCredit,
    },
    refundable: {
      "federal-earned-income-credit": federal.earnedIncomeCredit,
      "federal-additional-child-tax-credit": federal.additionalChildTaxCredit,
      "federal-american-opportunity-credit": federal.otherRefundableCredits,
      "federal-claim-of-right-credit": extra.claimOfRightCredit,
    },
  };
};

// North Dakota pays this relief through the property line, never the income tax line.
const propertyCredit = "nd-income-return-housing-credit";

/** Answers that would complete the state. A line that only waits for the income tax return isn't a question. */
function questions({ incomeTax, tax }: HouseholdJurisdictionResult): CoverageGap[] {
  const gaps = incomeTax.status === "incomplete" ? [...incomeTax.gaps] : [];
  for (const line of tax.lines) {
    if (line.status !== "missing" || line.id === "income-election") continue;
    if (line.category === "local-income" && gaps.length) continue;
    gaps.push({ path: line.id, reason: line.reason });
  }
  return gaps.filter((gap, i) => gaps.findIndex(g => g.reason === gap.reason) === i);
}

function assumedAnswers(
  result: HouseholdJurisdictionResult & { assumedAnswers?: readonly AssumedAnswer[] },
): readonly AssumedAnswer[] {
  const answers = [...(result.assumedAnswers ?? [])];
  for (const line of result.tax.lines) {
    if (!("assumption" in line) || !line.assumption) continue;
    const note = line.assumption;
    if (note.includes(ohioHistoryAssumption))
      answers.push({
        control: "ohPriorLumpSumRetirementCredit",
        label: "Prior Ohio lump sum retirement credit",
        effective: "No past claim",
        note: ohioHistoryAssumption,
      });
    const quarters = "assumedQuarters" in line ? line.assumedQuarters : undefined;
    if (line.id !== "or-workers-benefit-fund" && quarters === undefined) continue;
    for (const [, n] of note.matchAll(/earner (\d+)/g))
      answers.push(
        quarters === undefined
          ? {
              control: `orWbfHours-${n}`,
              label: `Earner ${n} Oregon WBF annual assessable hours`,
              effective: "Full-time",
              note,
            }
          : {
              control: `nmCoveredQuarters-${n}`,
              label: `Earner ${n} NM covered quarter-ends`,
              effective: `${quarters} quarter-ends`,
              note,
            },
      );
  }
  return answers;
}

/** Sort one state's finished tax lines into types. Nothing here prices a tax. */
export function stateResult(result: HouseholdJurisdictionResult, withheld: boolean): StateResult {
  const { jurisdiction, tax, incomeTax } = result;
  const parts = Object.fromEntries(usLines.map(line => [line, [] as number[]])) as Record<UsLine, number[]>;
  for (const line of tax.lines) if (line.amount !== undefined) parts[linesOf(line)[0]].push(line.amount);

  const credits: StateCredit[] = [];
  const add = (id: string, amount: number | undefined, line: StateCredit["line"]) => {
    if (!amount) return;
    // A joint federal return can split into two state returns with the same credit.
    const same = credits.find(c => c.id === id && c.line === line);
    if (same) same.amount = decimalSum(same.amount, amount);
    else credits.push({ id, amount, line });
  };
  const refund = (id: string, amount: number | undefined, from: "fed" | "state") => {
    if (!amount) return;
    parts[from].push(amount);
    parts.benefits.push(-amount);
    add(id, amount, "benefits");
  };
  // A property refund above the bill, such as North Dakota's for renters, is a benefit.
  const propertyRefund = Math.max(0, -decimalSum(...parts.property));
  parts.property.push(propertyRefund);
  parts.benefits.push(-propertyRefund);

  if (incomeTax.status === "complete") {
    const { federal, stateTaxes } = incomeTax.value;
    const { nonrefundable, refundable } = federalCredits(federal);
    for (const [id, amount] of Object.entries(nonrefundable)) add(id, amount, "fed");
    for (const [id, amount] of Object.entries(refundable)) refund(id, amount, "fed");
    const applied = (key: "nonrefundableCredits" | "refundableCredits"): AppliedCredit[] =>
      stateTaxes.flatMap(t => t[key]);
    for (const { programId, amount } of applied("nonrefundableCredits")) add(programId, amount, "state");
    for (const { programId, amount } of applied("refundableCredits")) {
      if (programId !== propertyCredit) refund(programId, amount, "state");
      else {
        const paid = Math.min(amount, propertyRefund);
        add(programId, paid, "benefits");
        add(programId, decimalSum(amount, -paid), "property");
      }
    }
  }
  for (const line of tax.lines)
    if (line.category === "refundable-credit" && line.amount !== undefined) add(line.id, 0 - line.amount, "benefits");

  const ledger = Object.fromEntries(
    usLines.map(key => {
      const lines = tax.lines.filter(line => linesOf(line).includes(key));
      const coverage = coverageOf(lines);
      const known =
        coverage !== "missing" || lines.some(l => l.amount !== undefined) || (key === "benefits" && propertyRefund);
      return [key, { amount: known ? decimalSum(...parts[key]) : null, coverage }];
    }),
  ) as Record<UsLine, LedgerEntry>;
  const shared = {
    jurisdiction,
    ledger,
    grossTax: decimalSum(...usLines.filter(key => key !== "benefits").map(key => ledger[key].amount ?? 0)),
    subtotal: tax.knownTaxSubtotal,
    credits,
    assumedAnswers: assumedAnswers(result),
  };
  if (!withheld && tax.status === "complete")
    return { ...shared, status: "complete", netTax: tax.netYearlyTax, canOrder: tax.eligibleForRanking };
  return {
    ...shared,
    status: withheld ? "withheld" : "blank",
    netTax: null,
    canOrder: false,
    questions: questions(result),
  };
}
