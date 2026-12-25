import type { CountryResult, LedgerEntry } from "../ui/country-result.ts";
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

/** One state's result for the chart and the table. Only a complete state has a breakdown, because an unanswered
 * question can change any part of it. */
export type StateResult = {
  jurisdiction: Jurisdiction;
  /** The subtotal the page shows. It is the total when the status is complete. */
  subtotal: number;
} & (
  | (Pick<CountryResult<UsLine, number>, "grossTax" | "netTax"> & {
      status: "complete";
      canOrder: true;
      /** Amounts by type. Refunds are negative, and the parts add up to netTax. */
      ledger: Record<UsLine, Exclude<LedgerEntry, { coverage: "missing" }>>;
      /** Credits already counted in the ledger. */
      credits: StateCredit[];
    })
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
  return [line.jurisdiction === "US" ? "fed" : "state", "benefits"];
}

function coverageOf(lines: readonly TaxLine[]) {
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
function questions({ filingUnit }: UsScenario, { incomeTax, inputs, tax }: HouseholdJurisdictionResult): CoverageGap[] {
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
  const { cityEffectivePercentOfGross: city } = inputs;
  const open = filingUnit.adults.some(
    a =>
      (a.paPension === "taxable" || !!a.paTaxablePension) &&
      a.paLocalTaxablePension === undefined &&
      !("value" in city && city.value === 0),
  );
  return gaps
    .filter((gap, i) => gaps.findIndex(g => answer(g) === answer(gap) || g.reason === gap.reason) === i)
    .filter(gap => gap.path !== "paLocalTaxablePension" || !pension || open)
    .map(gap => ({ ...gap, path: answer(gap) }));
}

/** Sort one state's finished tax lines into types. Nothing here prices a tax. */
export function stateResult(scenario: UsScenario, result: HouseholdJurisdictionResult, withheld: boolean): StateResult {
  const { jurisdiction, tax, incomeTax } = result;
  const shared = { jurisdiction, subtotal: tax.knownTaxSubtotal };
  if (withheld || tax.status !== "complete" || incomeTax.status !== "complete")
    return {
      ...shared,
      status: withheld ? "withheld" : "blank",
      netTax: null,
      canOrder: false,
      questions: questions(scenario, result),
    };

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
  for (const line of tax.lines) {
    if (line.amount === undefined) continue;
    if (line.category === "local-income" || line.category === "property") settle(line.credits, lineOf[line.category]);
    if (line.category === "refundable-credit") add(line.id, 0 - line.amount, "benefits");
  }

  const ledger = Object.fromEntries(
    usLines.map(key => {
      const lines = tax.lines.filter(line => linesOf(line).includes(key));
      return [key, { amount: decimalSum(...parts[key]), coverage: coverageOf(lines) }];
    }),
  ) as Extract<StateResult, { status: "complete" }>["ledger"];
  return {
    ...shared,
    status: "complete",
    ledger,
    grossTax: decimalSum(...usLines.filter(key => key !== "benefits").map(key => ledger[key].amount)),
    credits,
    netTax: tax.netYearlyTax,
    canOrder: tax.eligibleForRanking,
  };
}
