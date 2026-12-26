import { parseScenario, type UsScenario } from "../../contracts/household.ts";
import type {
  JurisdictionInputs,
  SharedHouseholdQuantities,
  TaxLine,
  TaxLineIdentity,
} from "../../contracts/stages.ts";
import type { Evidence, ResolvedInput } from "../../contracts/values.ts";
import type { FederalData, JurisdictionData } from "../../data/schema.ts";
import { covered } from "../federal/parameters.ts";
import { iowaResidentProgram } from "../household/iowa-surtax.ts";
import { northDakotaPropertyTax } from "../household/north-dakota.ts";
import { ohioLocalReturn } from "../state/base/regions/mw/ohio.ts";
import { oregonEugeneCityTax } from "../state/credits/regions/w/oregon-local.ts";
import { paCareSetAside, paLocalWages, paRetirementEit } from "../state/local-income.ts";
import { decimalSum, totalIncomeWages } from "../wage-arithmetic.ts";
import { coCityOccupationalFees } from "./colorado.ts";
import { deCityWageTax } from "./delaware.ts";
import { michiganCityTax } from "./michigan-city.ts";
import { product, spendingAtRate } from "./resolve.ts";
import { wvServiceFees } from "./west-virginia.ts";
import { workerOccupationalTax } from "./worker-occupational.ts";

export interface DefaultTaxesInput {
  scenario: UsScenario;
  quantities: SharedHouseholdQuantities;
  inputs: JurisdictionInputs;
  federal: FederalData;
  data: JurisdictionData;
}

function line(identity: TaxLineIdentity, amount: ResolvedInput<"USD/year">): TaxLine {
  if (amount.status !== "available") {
    return amount.status === "missing"
      ? {
          ...identity,
          status: "missing",
          reason: amount.reason,
          ...(amount.gaps && { gaps: amount.gaps }),
          // The property line itself stands for its bill.
          ...(amount.path &&
            amount.path !== "annualPropertyBill" && { gaps: [{ path: amount.path, reason: amount.reason }] }),
        }
      : { ...identity, status: "inapplicable", reason: amount.reason, evidence: [amount.evidence] };
  }
  const evidence = amount.origin === "Default" ? [amount.evidence] : [];
  return {
    ...identity,
    status: evidence.some(e => e.estimated) ? "estimated" : "calculated",
    amount: amount.value,
    ...(amount.origin === "Default" && amount.assumption && { assumption: amount.assumption }),
    ...(amount.origin === "Default" && amount.credits?.some(c => c.amount) && { credits: amount.credits }),
    evidence,
  };
}

/** Uniform annual driving: weight inclusive effective periods by actual UTC calendar days. */
function fuelLine(
  identity: TaxLineIdentity,
  fuel: FederalData["gasoline"],
  quantities: SharedHouseholdQuantities,
  federal: FederalData,
): TaxLine {
  const gallons = quantities.annualGasolineUsGallons;
  if (gallons.status === "complete" && gallons.value === 0) {
    return { ...identity, status: "calculated", amount: 0, evidence: [] };
  }
  if (fuel.status === "missing") return { ...identity, ...fuel };
  const evidence: Evidence[] = [quantities.annualMiles, quantities.litresPer100Km].flatMap(i =>
    i.status === "available" && i.origin === "Default" ? [i.evidence] : [],
  );
  for (const factor of [federal.defaults.kmPerMile, federal.defaults.litresPerUsGallon]) {
    if (factor.status === "available") evidence.push(factor.evidence);
  }
  let weightedRate = 0;
  let days = 0;
  let applicablePeriods = 0;
  const inapplicableReasons: string[] = [];
  for (const period of fuel.periods) {
    if (period.rate.status === "missing") return { ...identity, status: "missing", reason: period.rate.reason };
    const from = new Date(`${period.effective.from}T00:00:00Z`);
    const through = new Date(`${period.effective.through}T00:00:00Z`);
    through.setUTCDate(through.getUTCDate() + 1);
    const duration = through.getTime() - from.getTime();
    // Exempt days stay in the full-year denominator, without erasing liability in applicable periods.
    days += duration;
    evidence.push(period.rate.evidence);
    if (period.rate.status === "inapplicable") {
      inapplicableReasons.push(period.rate.reason);
    } else {
      weightedRate += period.rate.value * duration;
      applicablePeriods++;
    }
  }
  if (applicablePeriods === 0) {
    return { ...identity, status: "inapplicable", reason: [...new Set(inapplicableReasons)].join("; "), evidence };
  }
  // A full-year exemption is known independently of driving quantities; taxable periods still need gallons.
  if (gallons.status === "incomplete") {
    return {
      ...identity,
      status: "missing",
      reason: gallons.gaps.map(g => `${g.path}: ${g.reason}`).join("; "),
      gaps: gallons.gaps,
    };
  }
  return {
    ...identity,
    status: evidence.some(e => e.estimated) ? "estimated" : "calculated",
    amount: (gallons.value * weightedRate) / days,
    evidence,
  };
}

function paCityTax({
  data,
  quantities,
  scenario,
  inputs,
}: Omit<DefaultTaxesInput, "federal">): { tax: ResolvedInput<"USD/year">; refund?: TaxLine } | undefined {
  const rate = inputs.cityEffectivePercentOfGross;
  if (data.jurisdiction !== "US-PA" || rate.status !== "available" || rate.origin !== "Default") return;
  const { workers } = quantities;
  const local =
    workers.status === "incomplete"
      ? workers
      : covered(() =>
          paLocalWages({
            data,
            workers: workers.value,
            filingUnit: scenario.filingUnit,
            jurisdictionInputs: inputs,
          }),
        );
  if (local.status === "incomplete")
    return {
      tax: { status: "missing", unit: "USD/year", reason: local.gaps.map(g => g.reason).join("; "), gaps: local.gaps },
    };
  const { bill, refund, refundGap } = local.value;
  const petition = {
    kind: "tax",
    jurisdiction: data.jurisdiction,
    category: "refundable-credit",
    id: "pa-philadelphia-wage-refund",
  } as const;
  const method =
    "Resident-weighted EIT, Philadelphia gross withholding and weekly Local Services Tax. Locally taxable retirement pay counts at the worker's worksite. Pension alone incurs no worker fee. Unclassified pensions assume ordinary treatment within tolerance (#909).";
  return {
    tax: {
      ...rate,
      unit: "USD/year",
      value: bill,
      assumption: paCareSetAside(scenario.filingUnit)
        ? `Dependent care benefits assumed set aside from pay, which Philadelphia and employee unemployment taxes count. Care the employer pays for or provides in its own facility is an exception. ${method}`
        : method,
    },
    refund: refundGap
      ? { ...petition, status: "missing", reason: `${refundGap.path}: ${refundGap.reason}`, gaps: [refundGap] }
      : refund
        ? {
            ...petition,
            status: "estimated",
            amount: -refund,
            evidence: [rate.evidence],
            assumption:
              "Assumes eligible workers obtain Schedule SP approval and petition Philadelphia for a Wage Tax refund after withholding (#909).",
          }
        : undefined,
  };
}

/** P8b adds these lines once; premiums are health costs and renter credits belong to P6c. */
export function calculateDefaultTaxes({
  scenario: raw,
  quantities,
  inputs,
  federal,
  data,
}: DefaultTaxesInput): readonly TaxLine[] {
  const scenario = parseScenario(raw);
  const identity = (
    id: string,
    category: TaxLineIdentity["category"],
    jurisdiction: TaxLineIdentity["jurisdiction"] = data.jurisdiction,
  ): TaxLineIdentity => ({ kind: "tax", id, category, jurisdiction });
  const gross = decimalSum(...scenario.filingUnit.adults.map(w => w.grossAnnualWages));
  const wages: ResolvedInput<"USD/year"> = {
    status: "available",
    value: gross,
    unit: "USD/year",
    origin: "User-entered",
    estimated: false,
  };
  const countyFee = workerOccupationalTax(
    data,
    scenario.filingUnit.adults,
    inputs.countyEffectivePercentOfGross,
    "county",
  );
  const cityFee = workerOccupationalTax(data, scenario.filingUnit.adults, inputs.cityEffectivePercentOfGross, "city");
  const coFee = coCityOccupationalFees(data, scenario.filingUnit.adults, inputs.cityEffectivePercentOfGross);
  const deWage = deCityWageTax(data, quantities.workers, inputs.cityEffectivePercentOfGross);
  const pa = paCityTax({ data, quantities, scenario, inputs });
  const orCityDefault = (() => {
    const rate = inputs.cityEffectivePercentOfGross;
    if (data.jurisdiction !== "US-OR" || rate.status !== "available" || rate.origin !== "Default") return;
    const { workers } = quantities;
    if (workers.status === "incomplete")
      return {
        tax: {
          status: "missing",
          unit: "USD/year",
          reason: workers.gaps.map(g => g.reason).join("; "),
          gaps: workers.gaps,
        } as const,
      };
    const eugene = oregonEugeneCityTax(data, workers.value);
    if (!eugene) return;
    return {
      tax: {
        ...rate,
        unit: "USD/year",
        value: eugene.amount,
        evidence: {
          sources: [...new Set(eugene.evidence.flatMap(e => e.sources))],
          vintage: [...new Set(eugene.evidence.map(e => e.vintage))].join("; "),
          basis: "derived",
          estimated: true,
          derivation:
            "Preliminary resident-weighted Eugene Community Safety Payroll Tax withholding before Oregon return.",
        },
      } satisfies ResolvedInput<"USD/year">,
    };
  })();
  const cityTax = (): ResolvedInput<"USD/year"> => {
    const rate = inputs.cityEffectivePercentOfGross;
    if (data.jurisdiction === "US-WV" && rate.status === "available" && rate.origin === "Default")
      return wvServiceFees(data, scenario.filingUnit.adults);
    // Both Missouri cities exclude qualified deferrals and cafeteria premiums (RSMo 92.113).
    // A household override already expresses the effective tax as a percentage of gross.
    if (data.jurisdiction === "US-MO" && rate.status === "available" && rate.origin === "Default") {
      const { workers } = quantities;
      if (workers.status === "incomplete")
        return { status: "missing", unit: "USD/year", reason: workers.gaps.map(g => g.reason).join("; ") };
      return product(
        [{ ...wages, value: totalIncomeWages(workers.value) }, rate],
        "USD/year",
        1 / 100,
        "Kansas City and St. Louis apply the weighted city rate to wages after §125 premiums and traditional 401(k) deferrals. Roth contributions remain taxable.",
      );
    }
    const tax = localTax(
      rate,
      data.jurisdiction === "US-PA"
        ? "City rate on wages plus income tax on locally taxable retirement pay. Unspecified retirement follows Act 32 within tolerance. Worker fees apply only to wages."
        : "Household gross wages × city effective percent of gross / 100; district contributions occur once.",
    );
    if (tax.status !== "available") return tax;
    const eit = paRetirementEit(data, inputs, scenario.filingUnit);
    return eit ? { ...tax, value: decimalSum(tax.value, eit) } : tax;
  };
  const localTax = (
    rate: typeof inputs.countyEffectivePercentOfGross,
    derivation: string,
  ): ResolvedInput<"USD/year"> =>
    iowaResidentProgram(data) && !(rate.status === "available" && rate.origin === "User-entered")
      ? { status: "missing", unit: "USD/year", reason: "Iowa surtax requires IA 1040 line 18" }
      : product([wages, rate], "USD/year", 1 / 100, derivation);
  return [
    line(
      identity("sales", "sales"),
      product(
        [spendingAtRate(quantities, inputs.combinedSalesPercent, data.jurisdiction, true), inputs.combinedSalesPercent],
        "USD/year",
        1 / 100,
        quantities.spendingRange
          ? "Shared taxable spending assumes no additional repayments on the omitted benefit split, multiplied by the jurisdiction combined sales percent / 100."
          : "Shared taxable spending × jurisdiction combined sales percent / 100.",
      ),
    ),
    line(
      { ...identity("county-income", "local-income"), ...(countyFee && { householdLocal: true }) },
      inputs.inCountyTax?.tax ??
        ohioLocalReturn(scenario, data, quantities, "district", undefined, inputs.ohExemptPensionIds) ??
        countyFee ??
        localTax(
          inputs.countyEffectivePercentOfGross,
          "Household gross wages × county effective percent of gross / 100; not a statutory surtax base.",
        ),
    ),
    line(
      {
        ...identity("city-income", "local-income"),
        ...((cityFee || coFee || deWage || orCityDefault) && { householdLocal: true }),
        ...((coFee || deWage) && { independentOfReturn: true }),
      },
      inputs.miCityTax?.tax ??
        michiganCityTax({ scenario, data, quantities, inputs })?.tax ??
        ohioLocalReturn(scenario, data, quantities, "municipal", undefined, inputs.ohExemptPensionIds) ??
        pa?.tax ??
        orCityDefault?.tax ??
        cityFee ??
        coFee ??
        deWage ??
        cityTax(),
    ),
    ...(pa?.refund ? [pa.refund] : []),
    line(
      identity("property", "property"),
      data.jurisdiction === "US-ND"
        ? northDakotaPropertyTax(inputs, data, scenario.filingUnit.filingStatus)
        : inputs.annualOwnerTax,
    ),
    fuelLine(identity("federal-gasoline", "gasoline", "US"), federal.gasoline, quantities, federal),
    fuelLine(identity("state-gasoline", "gasoline"), data.driving.gasoline, quantities, federal),
  ];
}
