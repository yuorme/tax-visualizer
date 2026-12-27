import type { UsScenario } from "../../contracts/household.ts";
import type { HouseholdDefaultsResolver, SharedHouseholdQuantities } from "../../contracts/stages.ts";
import type { FederalData, JurisdictionData, UsYearData } from "../../data/schema.ts";
import type { HouseholdJurisdictionResult } from "../household.ts";
import { roundProduct } from "../state/federal-deduction/rounding.ts";
import { type AssumedAnswer, disclosure } from "./senior-answers.ts";
import { withUsualAnswers } from "./usual-answers.ts";

type Price = (
  s: UsScenario,
  federal: FederalData,
  nj: JurisdictionData,
  q: SharedHouseholdQuantities,
  actual?: number,
) => Omit<HouseholdJurisdictionResult, "healthCost">;

// Resolve payment and taxable part on a calculation copy before the
// shared spending table and all elections. A payment alone tells us
// nothing about the federal benefit on last year's return.
export function resolveNjPayments(
  scenario: UsScenario,
  data: UsYearData,
  nj: JurisdictionData,
  actual: number | undefined,
  defaults: HouseholdDefaultsResolver,
  price: Price,
) {
  const unit = scenario.filingUnit;
  if (unit.njPropertyPayments === 0 || unit.njTaxableRecovery !== undefined) return;
  const filingUnit = { ...unit, njTaxableRecovery: 0 };
  const answers: AssumedAnswer[] = [];
  if (unit.njPropertyPayments === undefined) {
    const draft = { ...scenario, filingUnit };
    const q = defaults(draft, data, actual);
    if (q.workers.status !== "complete") return;
    const median = data.jurisdictions.find(j => j.jurisdiction === scenario.home)?.housing.medianOwnerValue;
    const result = withUsualAnswers(
      draft,
      nj,
      s => price(s, data.federal, nj, q, scenario.home === nj.jurisdiction ? actual : undefined),
      q,
      [],
      median,
    );
    if (result.incomeTax.status !== "complete") return;
    const payment = result.incomeTax.value.stateTaxes[0].returnLines.priorYearPropertyTaxRefund ?? 0;
    filingUnit.njPropertyPayments = roundProduct(payment, 100) / 100;
    // A resolved zero hides the embedded-relief question on the calculation
    // copy. Keep the original bill's separate assumption in the list.
    for (const answer of result.assumedAnswers ?? [])
      if (
        answer.control === "njPropertyPayments" ||
        (!filingUnit.njPropertyPayments && answer.control === "njEmbeddedRelief")
      )
        answers.push(answer);
  }
  if (filingUnit.njPropertyPayments)
    answers.push(
      disclosure(
        "njTaxableRecovery",
        "Federally taxable NJ property recovery (USD)",
        "$0",
        unit.njPropertyPayments === undefined ? "Home after entering prior payments" : "Home",
      ),
    );
  return { filingUnit, answers };
}
