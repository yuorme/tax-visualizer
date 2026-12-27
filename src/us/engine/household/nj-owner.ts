import type { UsScenario } from "../../contracts/household.ts";
import type { HouseholdDefaultsResolver, SharedHouseholdQuantities } from "../../contracts/stages.ts";
import type { FederalData, JurisdictionData, UsYearData } from "../../data/schema.ts";
import { deductions } from "../federal/deductions.ts";
import type { HouseholdJurisdictionResult } from "../household.ts";
import { njLevyInputs } from "../state/credits/regions/ne/housing.ts";
import { roundProduct } from "../state/federal-deduction/rounding.ts";
import { disclosure, dollars } from "./senior-answers.ts";
import { withUsualAnswers } from "./usual-answers.ts";

type Price = (
  s: UsScenario,
  federal: FederalData,
  nj: JurisdictionData,
  q: SharedHouseholdQuantities,
  actual?: number,
) => Omit<HouseholdJurisdictionResult, "healthCost">;

const cents = (amount: number) => roundProduct(amount, 100) / 100;

// Publication 525 asks what was deducted on the earlier return. Reuse
// the household's facts and current limits, but exclude this recovery
// from both AGI and the sales table on that independent return.
export function resolveNjOwner(
  scenario: UsScenario,
  data: UsYearData,
  nj: JurisdictionData,
  actual: number | undefined,
  defaults: HouseholdDefaultsResolver,
  price: Price,
) {
  const unit = scenario.filingUnit;
  if (unit.njPropertyPayments === 0 || unit.njTaxableRecovery !== undefined) return;
  const prior = { ...scenario, filingUnit: { ...unit, njTaxableRecovery: 0 } };
  const q = defaults(prior, data, actual);
  if (q.workers.status !== "complete") return;
  const median = data.jurisdictions.find(j => j.jurisdiction === scenario.home)?.housing.medianOwnerValue;
  const previous = withUsualAnswers(
    prior,
    nj,
    s => price(s, data.federal, nj, q, scenario.home === nj.jurisdiction ? actual : undefined),
    q,
    [],
    median,
  );
  if (previous.incomeTax.status !== "complete") return;
  const { elections, federal, stateTaxes, estimatedStateLocalIncomeTaxPaid } = previous.incomeTax.value;
  const payment = unit.njPropertyPayments ?? cents(stateTaxes[0].returnLines.priorYearPropertyTaxRefund ?? 0);
  // A resolved zero closes the embedded-relief question on the calculation
  // copy. Keep the assumption that led to it on the visitor's still-open bill.
  const answers =
    previous.assumedAnswers?.filter(
      a => a.control === "njPropertyPayments" || (!payment && a.control === "njEmbeddedRelief"),
    ) ?? [];
  const example = previous.inputs.seniorLaunchParcel;
  let share = 0;
  if (payment && !example && elections.federal !== "standard") {
    const candidate = {
      elections,
      priorYearPropertyTaxRefund: payment,
      deductibleRealPropertyTax: njLevyInputs(previous.inputs).annualOwnerTax,
      eligibleGeneralSalesTax: previous.inputs.eligibleGeneralSalesTax,
      estimatedStateLocalIncomeTaxPaid: { status: "complete" as const, value: estimatedStateLocalIncomeTaxPaid },
    };
    share = cents(
      deductions(prior, candidate, federal.adjustedGrossIncome, data.federal, unit.filingStatus, q.workers.value)
        .propertyTaxRecovery,
    );
  }
  if (payment) {
    const answer = disclosure(
      "njTaxableRecovery",
      "Federally taxable NJ property recovery (USD)",
      dollars(share),
      unit.njPropertyPayments === undefined ? "Home after entering prior payments" : "Home",
    );
    answer.note += example
      ? " The example assumes no earlier federal tax benefit on Schedule 1 line 8z."
      : " Schedule 1 line 8z assumes last year’s return used this year’s income, expenses and SALT cap before the recovery.";
    answers.push(answer);
  }
  return { filingUnit: { ...unit, njPropertyPayments: payment, njTaxableRecovery: share }, answers };
}
