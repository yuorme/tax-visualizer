// Runs in the US worker. The main thread sends the selected province's Canadian year; the worker holds the US year
// and the bundled exchange rate. The answer keeps only what the pair view shows.
import type { YearData } from "../../../data/schema.ts";
import type { FilingUnit } from "../../contracts/household.ts";
import type { CoverageGap, Evidence } from "../../contracts/values.ts";
import type { UsYearData } from "../../data/schema.ts";
import type { Fx } from "../../engine/pair/fx.ts";
import { calculatePair, type PairResult, type PairScenario, pairScenarioSchema } from "../../engine/pair/index.ts";

type CreditFlags = Pick<
  FilingUnit["dependents"][number],
  "childTaxCreditQualifyingChild" | "otherDependentCreditEligible"
>;

export interface PairRequest {
  pair: PairScenario;
  canada: YearData;
  /** The editor's credit answers for each child, in order. The pair derives them from age and the year's data. */
  childCredits: CreditFlags[];
}

const adultAge = pairScenarioSchema.shape.adults.element.shape.age;
const childAge = pairScenarioSchema.shape.children.element.shape.age;

/** Ages and credit answers that the P11 profile would read differently from the editor. */
function profileReasons(pair: PairScenario, result: PairResult | null, childCredits: CreditFlags[]): string[] {
  const reasons: string[] = [];
  for (const [i, adult] of pair.adults.entries())
    if (!adultAge.safeParse(adult.age).success)
      reasons.push(`Earner ${i + 1} must be ${adultAge.minValue} to ${adultAge.maxValue} at year end.`);
  for (const [i, child] of pair.children.entries())
    if (!childAge.safeParse(child.age).success)
      reasons.push(`Dependent ${i + 1} must be ${childAge.maxValue} or younger at year end.`);
  for (const [i, mapped] of (result?.inputs.us.filingUnit.dependents ?? []).entries()) {
    const entered = childCredits[i];
    if (
      entered &&
      (entered.childTaxCreditQualifyingChild !== mapped.childTaxCreditQualifyingChild ||
        entered.otherDependentCreditEligible !== mapped.otherDependentCreditEligible)
    )
      reasons.push(
        `Dependent ${i + 1} should be marked ${mapped.childTaxCreditQualifyingChild ? "a qualifying child for the child tax credit" : "eligible for the other dependent credit"}, and not the other, as the pair treats a child of this age.`,
      );
  }
  return reasons;
}

export function pairEstimate({ pair, canada, childCredits }: PairRequest, us: UsYearData, fx: Fx) {
  const early = profileReasons(pair, null, childCredits);
  if (early.length) return { status: "outside" as const, reasons: early };
  // Anything else P11's profile rejects is a reason too, never a failed calculation.
  const parsed = pairScenarioSchema.safeParse(pair);
  if (!parsed.success)
    return { status: "outside" as const, reasons: parsed.error.issues.map(issue => `${issue.message}.`) };
  const result = calculatePair(pair, { us, canada, fx });
  const late = profileReasons(pair, result, childCredits);
  if (late.length) return { status: "outside" as const, reasons: late };

  const sources: Record<string, string> = {};
  const cite = (evidence?: Evidence) => {
    for (const id of evidence?.sources ?? []) sources[id] = us.sources[id]?.label ?? fx.sources[id]?.label ?? id;
  };
  const evidenceOf = (input: object) => ("evidence" in input ? (input.evidence as Evidence | undefined) : undefined);
  const { inputs } = result;
  cite(result.fx.evidence);
  cite(evidenceOf(inputs.annualTaxableSpending));
  cite(evidenceOf(inputs.housing));
  cite(evidenceOf(inputs.driving.distance));
  cite(evidenceOf(inputs.driving.litresPer100Km));
  const health = result.healthCost.us;
  if (health.status === "complete")
    for (const { premium } of health.value.native.payments) if ("evidence" in premium) cite(premium.evidence);
  const usGaps: CoverageGap[] = result.us.result.tax.status === "incomplete" ? result.us.result.tax.gaps : [];
  return {
    status: "ready" as const,
    year: result.year,
    tenure: pair.tenure,
    propertyBill: pair.actualPropertyBill?.side ?? null,
    province: result.canada.province,
    adultIds: pair.adults.map(a => a.id),
    usFilingStatus: inputs.us.filingUnit.filingStatus,
    displayCurrency: result.displayCurrency,
    fx: result.fx,
    shared: {
      grossAnnualWages: inputs.grossAnnualWages,
      annualTaxableSpending: inputs.annualTaxableSpending,
      housing: inputs.housing,
      driving: inputs.driving,
    },
    us: { ...side(result.us), assumedAnswers: result.us.result.assumedAnswers ?? [] },
    canada: side(result.canada),
    usGaps,
    canadaGaps: result.canada.gaps,
    matched: result.matched,
    healthCost: result.healthCost,
    grossAnnualWageDenominator: result.grossAnnualWageDenominator,
    sources,
  };
}
export type PairReply = ReturnType<typeof pairEstimate>;
export type PairAnswer = Extract<PairReply, { status: "ready" }>;

function side({ currency, byCategory, nativeTotal, displayTotal }: PairResult["us"] | PairResult["canada"]) {
  return { currency, byCategory, nativeTotal, displayTotal };
}
