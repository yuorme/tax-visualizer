import { displayEfficiency, metricDistance } from "../../ui/driving-units.ts";
import type { UsScenario } from "../contracts/household.ts";
import type { ResolvedInput } from "../contracts/values.ts";
import type { TopicEstimate } from "./topics/estimate.ts";
import type { TopicField } from "./topics/fields.ts";
import type { TopicView } from "./topics/view.ts";

const roundedMoney = (input: ResolvedInput | undefined) =>
  input?.status === "available" ? String(Math.round(input.value)) : undefined;

const sharedMoneyKeys = new Set([
  "homeValue",
  "annualMortgageInterest",
  "annualCharitableGifts",
  "annualUnreimbursedMedical",
] as const);

/** What the shown totals use for an earner's gross wages, or undefined if the worker bases are unavailable. */
export function resolvedWageValue(name: string, estimate: TopicEstimate | undefined): string | undefined {
  const match = /^wages-(\d+)$/.exec(name);
  if (!match || !estimate || estimate.home.status !== "available" || estimate.quantities.workers.status !== "complete")
    return undefined;
  const worker = estimate.quantities.workers.value[Number(match[1]) - 1];
  return worker ? String(worker.grossAnnualWages) : undefined;
}

/**
 * What the shown totals actually use for a topic field, taken from the calculator's resolved inputs rather than the
 * raw entered value when the engine caps, defaults or withholds it. Returns undefined when no single value is in use.
 */
export function resolvedTopicValue(
  field: Pick<TopicField, "id" | "entered" | "entry" | "effective" | "choices">,
  estimate: TopicEstimate | undefined,
  scenario: Pick<UsScenario, "home" | "tenure">,
  units: TopicView["units"],
): string | undefined {
  if (!estimate) return undefined;
  const { quantities: q } = estimate;
  const workers = q.workers.status === "complete" ? q.workers.value : undefined;
  const home = estimate.home.status === "available" ? estimate.home : undefined;

  const premium = /^premium-(\d+)$/.exec(field.id);
  if (premium) return roundedMoney(workers?.[Number(premium[1]) - 1]?.healthPremium);

  const traditional = /^traditional401kAnnual-(\d+)$/.exec(field.id);
  if (traditional) {
    const worker = workers?.[Number(traditional[1]) - 1];
    return worker?.traditional401k.status === "available"
      ? String(Math.round(worker.traditional401kReduction))
      : undefined;
  }

  const roth = /^roth401kAnnual-(\d+)$/.exec(field.id);
  if (roth) {
    const worker = workers?.[Number(roth[1]) - 1];
    return worker?.roth401k.status === "available" ? String(Math.round(worker.roth401kPayment)) : undefined;
  }

  if (field.id === "annualTaxableSpending") {
    if (!home || home.tax.lines.find(line => line.id === "sales")?.status === "missing") return undefined;
    return roundedMoney(q.annualTaxableSpending);
  }

  if (field.id === "annualMiles") {
    if (q.annualMiles.status !== "available" || q.annualGasolineUsGallons.status !== "complete") return undefined;
    const distance = units === "metric" ? metricDistance(q.annualMiles.value, "us") : q.annualMiles.value;
    return String(Math.round(distance));
  }

  if (field.id === "litresPer100Km") {
    if (q.litresPer100Km.status !== "available" || q.annualGasolineUsGallons.status !== "complete") return undefined;
    const { value } = q.litresPer100Km;
    return units === "us" && value === 0 ? "∞" : Number(displayEfficiency(value, units).toFixed(6)).toString();
  }

  if (field.id === "qualifyingRentMonths") {
    return q.qualifyingRentMonths.status === "available" ? String(q.qualifyingRentMonths.value) : undefined;
  }

  if (
    sharedMoneyKeys.has(
      field.id as "homeValue" | "annualMortgageInterest" | "annualCharitableGifts" | "annualUnreimbursedMedical",
    )
  ) {
    return roundedMoney(
      q[field.id as "homeValue" | "annualMortgageInterest" | "annualCharitableGifts" | "annualUnreimbursedMedical"],
    );
  }

  if (field.id === "monthlyQualifyingRent" && scenario.tenure === "renter") {
    return roundedMoney(home?.inputs.dcLaunchLease ?? q.monthlyQualifyingRent);
  }

  if (field.id === "annualPropertyBill") {
    if (!home || home.tax.lines.find(line => line.id === "property")?.status === "missing") return undefined;
    return roundedMoney(home.inputs.annualOwnerTax);
  }

  if (field.id === "nePtcQualifiedPaid") {
    return roundedMoney(home?.inputs.nePtcQualifiedPaid);
  }

  if (field.id === "combinedSalesPercent") {
    return home?.inputs.combinedSalesPercent.status === "available"
      ? String(home.inputs.combinedSalesPercent.value)
      : undefined;
  }

  if (field.id === "countyEffectivePercentOfGross" || field.id === "cityEffectivePercentOfGross") {
    if (!home) return undefined;
    const input = home.inputs[field.id];
    if (field.entered) return input.status === "available" ? String(input.value) : undefined;
    const lineId = field.id.startsWith("county") ? "county-income" : "city-income";
    const line = home.tax.lines.find(item => item.id === lineId);
    if (!line || line.status === "missing" || line.amount === undefined) return undefined;
    if (field.id === "countyEffectivePercentOfGross" && home.inputs.inCountyTax) return undefined;
    if (field.id === "cityEffectivePercentOfGross" && home.inputs.miCityTax) return undefined;
    if (line.householdLocal || (scenario.home === "US-WV" && field.id === "cityEffectivePercentOfGross"))
      return field.effective;
    return input.status === "available" ? String(input.value) : undefined;
  }

  if (field.id === "paCityIncomeTaxPercentOfGross") {
    if (field.entered) return field.entry;
    return home?.inputs.cityEffectivePercentOfGross.status === "available"
      ? String(home.inputs.cityEffectivePercentOfGross.value)
      : undefined;
  }

  const text = field.entered ? field.entry : field.effective;
  return field.choices?.find(([value]) => value === text)?.[1] ?? text;
}
