import type { CountryResult, LedgerEntry } from "../ui/country-result.ts";
import { type AssumedAnswer, assumedAnswers } from "./assumed-answers.ts";
import type { UsScenario } from "./contracts/household.ts";
import type { AppliedCredit, FederalReturnLines, TaxLine } from "./contracts/stages.ts";
import type { CoverageGap, Jurisdiction, LineCredit } from "./contracts/values.ts";
import type { HouseholdJurisdictionResult } from "./engine/household.ts";
import { decimalSum } from "./engine/wage-arithmetic.ts";

/** The Canadian chart's types, with the state in place of the province. County and city income taxes have no
 * Canadian counterpart, so they keep their own type. The US has no foreign withholding or carbon amounts. */
export const usLines = ["fed", "state", "local", "payroll", "sales", "property", "fuel", "benefits"] as const;
export type UsLine = (typeof usLines)[number];

export interface StateCredit {
  /** The program's id in the year's data, federal-* on the federal return, or the local worksheet's own id. */
  id: string;
  /** Positive dollars applied this year. */
  amount: number;
  /** The type this credit has already reduced. Those in benefits add up to that type's amount. */
  line: "fed" | "state" | "local" | "property" | "benefits";
}

export type UsLedgerEntry = LedgerEntry & {
  /** Another line of this type is still unknown, so the amount is only the known part. An amount of null is
   * unknown altogether. */
  incomplete?: true;
};

/** One state's result for the chart, the table and the list of assumed answers. Refunds are negative. */
export type StateResult = Pick<CountryResult<UsLine>, "grossTax"> & {
  jurisdiction: Jurisdiction;
  ledger: Record<UsLine, UsLedgerEntry>;
  /** Sum of the ledger. It is a known part of the tax unless the status is complete. */
  subtotal: number;
  /** Credits already counted in the ledger. When the income tax return is blank, its credits are unknown, but
   * those on a local or property bill stay. */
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

// One answer can go by several names, depending on which worksheet asks for it.
const bill = "annualPropertyBill";
const answerOf: Readonly<Record<string, string>> = { housingPayment: bill, annualOwnerTax: bill, property: bill };

/** Answers that would complete the state, each once. A line that only waits for the income tax return isn't a
 * question. */
function questions({ filingUnit }: UsScenario, { incomeTax, tax }: HouseholdJurisdictionResult): CoverageGap[] {
  const missing = tax.lines.filter(line => line.status === "missing");
  // The return can wait for a whole line, which knows its own answers. A line priced only for a comparison
  // names one in front of its reason.
  const named = (gap: CoverageGap): readonly CoverageGap[] => {
    const own = missing.find(line => line.id === gap.path)?.gaps;
    if (own) return own;
    const [, path, reason] = (gap.path.includes("-") && gap.reason.match(/^([A-Za-z][\w.-]*): (.+)$/)) || [];
    return path ? [{ path, reason }] : [gap];
  };
  const returned = incomeTax.status === "incomplete" ? incomeTax.gaps : [];
  const gaps = returned.flatMap(named);
  for (const { id, category, reason } of missing) {
    if (id === "income-election") continue;
    const own = named({ path: id, reason });
    // A local line with no named answer waits for the return.
    if (category !== "local-income" || !returned.length || own[0].path !== id) gaps.push(...own);
  }
  const answer = ({ path }: CoverageGap) => answerOf[path] ?? path;
  // The kind of pension usually settles Pennsylvania's local amount too. Its box only opens for a taxable pension.
  const pension = gaps.some(g => g.path === "paPension");
  const open = filingUnit.adults.some(
    a => (a.paPension === "taxable" || !!a.paTaxablePension) && a.paLocalTaxablePension === undefined,
  );
  return gaps
    .filter((gap, i) => gaps.findIndex(g => answer(g) === answer(gap) || g.reason === gap.reason) === i)
    .filter(gap => gap.path !== "paLocalTaxablePension" || !pension || open)
    .map(gap => ({ ...gap, path: answer(gap) }));
}

/** Sort one state's finished tax lines into types. Nothing here prices a tax. */
export function stateResult(scenario: UsScenario, result: HouseholdJurisdictionResult, withheld: boolean): StateResult {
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
  const refund = (id: string, amount: number | undefined, from: "fed" | "state" | "local" | "property") => {
    if (!amount) return;
    parts[from].push(amount);
    parts.benefits.push(-amount);
    add(id, amount, "benefits");
  };
  const settle = (credits: readonly LineCredit[] = [], line: "local" | "property") => {
    for (const { programId, amount, refundable } of credits)
      if (refundable) refund(programId, amount, line);
      else add(programId, amount, line);
  };

  if (incomeTax.status === "complete") {
    const { federal, stateTaxes } = incomeTax.value;
    const { nonrefundable, refundable } = federalCredits(federal);
    for (const [id, amount] of Object.entries(nonrefundable)) add(id, amount, "fed");
    for (const [id, amount] of Object.entries(refundable)) refund(id, amount, "fed");
    const applied = (key: "nonrefundableCredits" | "refundableCredits"): AppliedCredit[] =>
      stateTaxes.flatMap(t => t[key]);
    for (const { programId, amount } of applied("nonrefundableCredits")) add(programId, amount, "state");
    for (const { programId, amount } of applied("refundableCredits"))
      if (programId !== propertyCredit) refund(programId, amount, "state");
    // Local worksheets on the state return, such as New York City's and Maryland's.
    for (const { localCredits } of stateTaxes)
      for (const list of Object.values(localCredits ?? {})) settle(list, "local");
  }
  for (const line of tax.lines) {
    if (line.amount === undefined) continue;
    if (line.category === "local-income" || line.category === "property") settle(line.credits, lineOf[line.category]);
    if (line.category === "refundable-credit") add(line.id, 0 - line.amount, "benefits");
  }

  const waits = new Set<UsLine>();
  if (incomeTax.status === "incomplete") {
    // Until the return is finished, an amount that rests on a guess counts only up to the part that is known.
    for (const line of tax.lines)
      if ("guessed" in line && line.guessed !== undefined) {
        waits.add("local");
        parts.local.push(-line.guessed);
      }
    // West Virginia lowers a disabled owner's bill. Only an entered bill already shows it.
    const disability = scenario.filingUnit.adults.some(a => a.wvDisabled === undefined);
    if (
      jurisdiction === "US-WV" &&
      disability &&
      tax.lines.some(l => l.category === "property" && l.status === "estimated")
    ) {
      waits.add("property");
      parts.property = [];
    }
  }

  const ledger = Object.fromEntries(
    usLines.map(key => {
      const lines = tax.lines.filter(line => linesOf(line).includes(key));
      const coverage = waits.has(key) ? "missing" : coverageOf(lines);
      const amount = decimalSum(...parts[key]);
      if (coverage !== "missing") return [key, { amount, coverage }];
      // Zeros beside an unknown line say nothing about the type, so only a real amount counts as a known part.
      return [key, amount ? { amount, coverage, incomplete: true } : { amount: null, coverage }];
    }),
  ) as Record<UsLine, UsLedgerEntry>;
  const shared = {
    jurisdiction,
    ledger,
    grossTax: decimalSum(...usLines.filter(key => key !== "benefits").map(key => ledger[key].amount ?? 0)),
    subtotal: tax.knownTaxSubtotal,
    credits,
    assumedAnswers: assumedAnswers(scenario, result),
  };
  if (!withheld && tax.status === "complete")
    return { ...shared, status: "complete", netTax: tax.netYearlyTax, canOrder: tax.eligibleForRanking };
  return {
    ...shared,
    status: withheld ? "withheld" : "blank",
    netTax: null,
    canOrder: false,
    questions: questions(scenario, result),
  };
}
