import { outsideWorkingAgeCoverage, type UsScenario } from "../../contracts/household.ts";
import type { Evidence, Jurisdiction, ResolvedInput } from "../../contracts/values.ts";
import type { NhDp8Town, UsYearData } from "../../data/schema.ts";
import { seniorResidenceExample } from "../../data/senior-residences.ts";
import { socialSecurityMaxTaxableRate } from "../../engine/federal/seniors.ts";
import { disclosure } from "../../engine/household/senior-answers.ts";
import { calculateHousehold, type HouseholdJurisdictionResult, type HouseholdOptions } from "../../engine/household.ts";
import { maineProviderLimits } from "../../engine/state/credits/regions/ne/maine-care.ts";
import { nmCountyEligible } from "../../engine/state/credits/regions/w/housing.ts";
import { ohioHistoryAssumption } from "../../engine/state/mi-oh-claims.ts";
import { stateResult } from "../../results.ts";

export interface EstimateRequest {
  scenario: UsScenario;
  destination?: UsScenario["home"];
  chartMembers?: readonly Jurisdiction[];
}

export interface FederalTopicLimits {
  careQualifyingChildAgeExclusive?: number;
  socialSecurityMaxTaxableRate?: number;
}

const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

/** A benchmark percentage isn't a household answer. Keep the engine inputs intact for
 * calculations and give the editor the charge when no rate on gross pay applies. */
function displayInputs(
  result: HouseholdJurisdictionResult,
  reducedWages: boolean,
): HouseholdJurisdictionResult["inputs"] | NonNullable<HouseholdJurisdictionResult["display"]> {
  const inputs = { ...(result.display ?? result.inputs) };
  const state = result.jurisdiction;
  // NJ rounds its deduction input, but the property line charges the actual estimate.
  const bill = inputs.annualOwnerTax;
  if (state === "US-NJ" && bill.status === "available" && bill.origin === "Default") {
    const charge = result.tax.lines.find(l => l.id === "property")?.amount;
    if (charge !== undefined && Math.round(charge) === bill.value) inputs.annualOwnerTax = { ...bill, value: charge };
  }
  function showBill(kind: "county" | "city") {
    const key = `${kind}EffectivePercentOfGross` as const;
    const rate = inputs[key];
    if (rate.status !== "available" || rate.origin !== "Default") return;
    const line = result.tax.lines.find(l => l.id === `${kind}-income`);
    if (!line) return;
    inputs[key] = {
      status: "inapplicable",
      unit: "percent",
      reason: line.amount === undefined ? "Unavailable" : `Estimated annual tax ${dollars.format(line.amount)}`,
      evidence: line.amount === undefined ? rate.evidence : (line.evidence[0] ?? rate.evidence),
    };
  }
  // Iowa's school and EMS surtaxes and Indiana's CT-40 use the filed return.
  if (state === "US-IA" || inputs.inCountyTax) showBill("county");
  // Missouri's earnings rate is also a gross rate when there are no pretax deductions.
  if (inputs.miCityTax || state === "US-IA" || state === "US-PA" || (state === "US-MO" && reducedWages))
    showBill("city");
  return inputs;
}

export function federalTopicLimits(federal: UsYearData["federal"]): FederalTopicLimits {
  if (federal.incomeTax.status !== "available") return {};
  const maxTaxableRate = socialSecurityMaxTaxableRate(federal);

  const careParams = federal.incomeTax.programs.find(
    p => p.program === "us-federal-child-dependent-care-credit-v1",
  )?.params;
  const ageField = careParams?.["qualifying-child-age-exclusive"];
  const careQualifyingChildAgeExclusive =
    ageField && typeof ageField === "object" && "status" in ageField && ageField.status === "available"
      ? ageField.value
      : undefined;

  return {
    ...(careQualifyingChildAgeExclusive !== undefined && { careQualifyingChildAgeExclusive }),
    ...(maxTaxableRate !== undefined && { socialSecurityMaxTaxableRate: maxTaxableRate }),
  };
}

function maineCareQuestion(
  scenario: UsScenario,
  data: UsYearData,
  options: HouseholdOptions,
  me?: HouseholdJurisdictionResult,
) {
  const unit = scenario.filingUnit;
  if (!me || (!unit.dependentCare?.persons.length && !unit.paScheduleDC)) return;
  const providerGap = (result?: HouseholdJurisdictionResult) =>
    result?.incomeTax.status === "incomplete" && result.incomeTax.gaps.some(g => g.path === "me-child-dependent-care");
  // Recheck an answered question without its statement. A paid credit by itself
  // doesn't tell us whether changing providers can still affect the total.
  if (unit.meCareProviderExpenses) {
    const filingUnit = { ...unit };
    delete filingUnit.meCareProviderExpenses;
    const jurisdictions = data.jurisdictions.filter(
      j => j.jurisdiction === scenario.home || j.jurisdiction === "US-ME",
    );
    const without = calculateHousehold({ ...scenario, filingUnit }, { ...data, jurisdictions }, options).results.find(
      r => r.jurisdiction === "US-ME",
    );
    // An older link can contain a split for bills that no longer qualify.
    // Discard it only when it blocks reconciliation and no answer is needed.
    if (providerGap(me) && without?.incomeTax.status === "complete") return { replacement: without };
    me = without;
  }
  if (!providerGap(me) && !me?.assumedAnswers?.some(a => a.control === "meStar5")) return;
  const credits = data.jurisdictions.find(j => j.jurisdiction === "US-ME")?.incomeTax.credits;
  const federal = data.federal.incomeTax;
  if (credits?.status !== "available" || federal.status !== "available") return;
  const stateRule = credits.programs.find(
    p => p.program === "me-child-dependent-care" && p.filingStatuses.includes(unit.filingStatus),
  );
  const federalRule = federal.programs.find(
    p => p.program === "us-federal-child-dependent-care-credit-v1" && p.filingStatuses.includes(unit.filingStatus),
  );
  if (stateRule && federalRule) return { limits: maineProviderLimits(unit, federalRule.params, stateRule.params) };
}

export interface NhDp8TopicState {
  towns: readonly NhDp8Town[];
  incomplete: boolean;
}

function nhDp8Question(
  scenario: UsScenario,
  data: UsYearData,
  options: HouseholdOptions,
  nh?: HouseholdJurisdictionResult,
) {
  if (!nh) return;
  const dp8Gap = (result?: HouseholdJurisdictionResult) =>
    result?.incomeTax.status === "incomplete" &&
    result.incomeTax.gaps.some(g => g.path === "nh-low-moderate-property-relief");
  const entered =
    scenario.nhHomesteadRelief ?? (scenario.home === "US-NH" ? scenario.homeOverrides?.nhHomesteadRelief : undefined);
  const lookup = data.jurisdictions.find(j => j.jurisdiction === "US-NH")?.nhDp8Towns ?? data.nhDp8Towns ?? [];
  const ratio =
    (nh.display ?? nh.inputs).seniorLaunchParcel && options.typicalSeniorHomes?.includes("US-NH")
      ? seniorResidenceExample("US-NH")?.nhHomesteadRelief?.equalizationRatio
      : undefined;
  const towns =
    ratio === undefined ? lookup : lookup.map(t => (t.id === "manchester" ? { ...t, equalizationRatio: ratio } : t));
  if (entered) {
    const withoutScenario: UsScenario = { ...scenario };
    delete withoutScenario.nhHomesteadRelief;
    if (withoutScenario.homeOverrides?.nhHomesteadRelief) {
      const rest = { ...withoutScenario.homeOverrides };
      delete rest.nhHomesteadRelief;
      if (Object.keys(rest).length === 2) delete withoutScenario.homeOverrides;
      else withoutScenario.homeOverrides = rest;
    }
    const jurisdictions = data.jurisdictions.filter(
      j => j.jurisdiction === scenario.home || j.jurisdiction === "US-NH",
    );
    // Test structural DP-8 eligibility without the assumed senior residence or bill gap so clearing a
    // personal bill never discards a personal parcel and silently falls back to the launch example.
    const structuralScenario: UsScenario = {
      ...withoutScenario,
      home: "US-NH",
      ...(withoutScenario.tenure === "owner"
        ? { homeOverrides: { home: "US-NH", year: withoutScenario.year, annualPropertyBill: 0 } }
        : { homeOverrides: undefined }),
    };
    delete structuralScenario.seniorResidence;
    const nhOnly = data.jurisdictions.filter(j => j.jurisdiction === "US-NH");
    const structural = calculateHousehold(structuralScenario, { ...data, jurisdictions: nhOnly }).results[0];
    if (!dp8Gap(structural)) {
      const without = calculateHousehold(withoutScenario, { ...data, jurisdictions }, options).results.find(
        r => r.jurisdiction === "US-NH",
      );
      // Never discard a personal parcel when removing it would silently restore the assumed senior launch residence.
      if ((without?.display ?? without?.inputs)?.seniorLaunchParcel)
        return { state: { towns, incomplete: dp8Gap(nh) } as NhDp8TopicState };
      return { replacement: without, clearStale: true };
    }
    return { state: { towns, incomplete: dp8Gap(nh) } as NhDp8TopicState };
  }
  if (dp8Gap(nh)) return { state: { towns, incomplete: true } as NhDp8TopicState };
  if (nh.assumedAnswers?.some(a => a.control.startsWith("nhDp8")))
    return { state: { towns, incomplete: false } as NhDp8TopicState };
}

/** The page worker supplies the year's withheld list, even when empty. Without
 * publication status the editor can still check which explicit answers are missing. */
export function topicEstimate(
  { scenario, destination, chartMembers = [] }: EstimateRequest,
  data: UsYearData,
  withheld?: readonly Jurisdiction[],
) {
  // Without visitor defaults the editor still checks PIT-RC on the billed
  // amount. Keep this assumption out of the draft and filed calculations.
  const bill = scenario.homeOverrides;
  if (
    !withheld &&
    scenario.home === "US-NM" &&
    bill?.annualPropertyBill !== undefined &&
    bill.propertyReliefAlreadyIncluded === undefined &&
    !scenario.filingUnit.adults.some(outsideWorkingAgeCoverage)
  )
    scenario = { ...scenario, homeOverrides: { ...bill, propertyReliefAlreadyIncluded: false } };
  const requested = new Set([scenario.home, destination, ...chartMembers]);
  const jurisdictions = data.jurisdictions.filter(j => requested.has(j.jurisdiction));
  const options = {
    typicalSeniorHomes: withheld && jurisdictions.map(j => j.jurisdiction).filter(code => !withheld.includes(code)),
  };
  const { quantities, results: original } = calculateHousehold(scenario, { ...data, jurisdictions }, options);
  const me = maineCareQuestion(
    scenario,
    data,
    options,
    original.find(
      r => r.jurisdiction === "US-ME" && (r.jurisdiction === scenario.home || r.jurisdiction === destination),
    ),
  );
  const nh = nhDp8Question(
    scenario,
    data,
    options,
    original.find(
      r => r.jurisdiction === "US-NH" && (r.jurisdiction === scenario.home || r.jurisdiction === destination),
    ),
  );
  const results = original.map(r => {
    if (me?.replacement && r.jurisdiction === "US-ME") return me.replacement;
    if (nh?.replacement && r.jurisdiction === "US-NH") return nh.replacement;
    // No assessor reduction or Form PTC credit can change two explicit zeros.
    if (
      r.jurisdiction === "US-NE" &&
      bill?.home === r.jurisdiction &&
      bill.annualPropertyBill === 0 &&
      bill.nePtcQualifiedPaid === 0
    ) {
      const relief = r.assumedAnswers?.find(a => a.control === "relief");
      if (relief) {
        const line = r.tax.lines.find(l => l.id === "state-income");
        if (line?.amount !== undefined && line.assumption)
          line.assumption = line.assumption.replace(relief.note, "").trim();
        return { ...r, assumedAnswers: r.assumedAnswers?.filter(a => a !== relief) };
      }
    }
    return r;
  });
  // The owner editor shows one rent box, with Hawaii's label in either direction.
  if (scenario.home === "US-HI" || destination === "US-HI") {
    const ca = results.find(r => r.jurisdiction === "US-CA");
    const rent = ca?.assumedAnswers?.find(a => a.control === "monthlyQualifyingRent");
    if (rent) {
      const shared = disclosure(rent.control, "Monthly qualifying rent before purchase (USD)", rent.effective, "Home");
      shared.note += " California uses this same entry for mobile-home pad rent.";
      const line = ca?.tax.lines.find(l => l.id === "state-income");
      if (line?.amount !== undefined && line.assumption)
        line.assumption = line.assumption.replace(rent.note, shared.note);
      Object.assign(rent, shared);
    }
  }
  const home = results.find(r => r.jurisdiction === scenario.home);
  const away = results.find(r => r.jurisdiction === destination);
  const oregon = [home, away].find(r => r?.jurisdiction === "US-OR");
  const nm = results.find(r => r.jurisdiction === "US-NM");
  const nmHousing = nm && jurisdictions.find(j => j.jurisdiction === "US-NM")?.housingCredits;
  // Ask for the next unresolved fact. Keep a granted claim editable, including
  // when a launch example supplied the answers implicitly.
  const okRow = results.find(r => r.jurisdiction === "US-OK");
  const ok = okRow?.incomeTax;
  const returns = ok?.status === "complete" ? ok.value.stateTaxes : [];
  const okRelief = {
    gaps: [
      ...(ok?.status === "incomplete" ? ok.gaps.map(g => g.path) : []),
      ...(okRow?.assumedAnswers ?? []).map(a => (a.control.startsWith("okReceived-") ? "okEitcReceived" : a.control)),
    ],
    sales: returns.some(r => r.returnLines["credit:ok-sales-relief:applied"]),
    property: returns.some(r => r.returnLines["credit:ok-property-refund:applied"]),
  };
  const local = jurisdictions.find(j => j.jurisdiction === scenario.home)?.localIncome;
  const credits = jurisdictions.find(j => j.jurisdiction === scenario.home)?.incomeTax.credits;
  const base = jurisdictions.find(j => j.jurisdiction === scenario.home)?.incomeTax.base;
  const disabilityLimit =
    base?.status === "available"
      ? base.programs.find(p => p.program === "dc-resident-base-2026-v3")?.params["disability-income-under"]
      : undefined;
  const dcCareAge =
    credits?.status === "available"
      ? credits.programs.find(program => program.program === "dc-keeping-child-care-affordable-credit-v1")?.params[
          "keeping-care-age-under"
        ]
      : undefined;
  const reducedWages =
    quantities.workers.status !== "complete" ||
    quantities.workers.value.some(w => w.grossAnnualWages !== w.federalIncomeWages);
  const homeInputs = home && displayInputs(home, reducedWages);
  const benchmark = local?.status === "available" ? local.benchmark?.grossAnnualWages : undefined;
  const basicLocalRate = local?.status === "available" ? local.basicEffectivePercentOfGross : undefined;
  const aboveBenchmark =
    local?.status === "available"
      ? [
          ...new Set(
            local.population?.areas.flatMap(area => area.levies.filter(l => l.onlyAboveBenchmark).map(l => l.id)),
          ),
        ]
      : [];
  const sources: Record<string, string> = {};
  function collectEvidence(evidence: Evidence) {
    for (const id of evidence.sources) sources[id] = data.sources[id]?.label ?? id;
  }
  function collect(input: ResolvedInput) {
    if ("evidence" in input) collectEvidence(input.evidence);
  }
  for (const input of Object.values(quantities))
    if (input && typeof input === "object" && "unit" in input) collect(input);

  const assumptions: { label: string; input: ResolvedInput; sources: string[] }[] = [];
  function add(label: string, input: ResolvedInput) {
    collect(input);
    assumptions.push({
      label,
      input,
      sources: "evidence" in input ? input.evidence.sources.map(id => sources[id]) : [],
    });
  }
  const spending = quantities.annualTaxableSpending;
  if (
    scenario.home === "US-DC" &&
    scenario.tenure === "renter" &&
    spending.status === "available" &&
    spending.origin === "Default"
  ) {
    const note =
      "If you leave both housing subsidy and the rental supplement blank, the sales estimate assumes no rental assistance.";
    quantities.annualTaxableSpending = {
      ...spending,
      evidence: { ...spending.evidence, derivation: [spending.evidence.derivation, note].filter(Boolean).join(" ") },
    };
  }
  add("Taxable spending", quantities.annualTaxableSpending);
  if (scenario.tenure === "owner") add("Home value", quantities.homeValue);
  else
    add(
      scenario.home === "US-ME" || destination === "US-ME" ? "Gross rent" : "Qualifying rent",
      (home?.display ?? home?.inputs)?.dcLaunchLease ?? quantities.monthlyQualifyingRent,
    );
  add("Driving distance", quantities.annualMiles);
  add("Fuel consumption", quantities.litresPer100Km);
  if (quantities.workers.status === "complete")
    for (const [i, worker] of quantities.workers.value.entries()) {
      add(`Earner ${i + 1} health premium`, worker.healthPremium);
      add(`Earner ${i + 1} traditional 401(k)`, worker.traditional401k);
      add(`Earner ${i + 1} Roth 401(k)`, worker.roth401k);
    }
  function wbfDisclosure(tax?: HouseholdJurisdictionResult["tax"]) {
    const line = tax?.lines.find(line => line.id === "or-workers-benefit-fund");
    if (line?.amount === undefined || !line.assumption) return;
    const earners = line.assumption.match(/earner \d+/g) ?? [];
    const detail = earners.length === 1 ? line.assumption.replace(" hours each", " hours") : line.assumption;
    const evidence = line.evidence.find(e => e.sources.length === 1 && e.sources.includes("p4-w-or-wbf-detail"));
    return { amount: line.amount, detail, earners: earners.join(" and "), evidence };
  }
  const ohioHistory = (tax?: HouseholdJurisdictionResult["tax"]) =>
    tax?.lines.some(line => "assumption" in line && line.assumption?.includes(ohioHistoryAssumption))
      ? ohioHistoryAssumption
      : undefined;
  function column(result?: HouseholdJurisdictionResult) {
    if (!result) return { status: "missing" } as const;
    const inputs = result === home && homeInputs ? homeInputs : displayInputs(result, reducedWages);
    for (const input of Object.values(inputs)) if (typeof input === "object") collect(input);
    for (const line of result.tax.lines)
      if (line.householdLocal && line.amount !== undefined) line.evidence.forEach(collectEvidence);
    if (inputs.miCityTax) collectEvidence(inputs.miCityTax.evidence);
    const wbf = wbfDisclosure(result.tax);
    if (wbf?.evidence) collectEvidence(wbf.evidence);
    return {
      status: "available",
      tax: result.tax,
      wbf,
      assumedAnswers: result.assumedAnswers ?? [],
      ohioHistory: ohioHistory(result.tax),
      inputs,
      assumptions,
      gallons: quantities.annualGasolineUsGallons,
    } as const;
  }
  return {
    /** Every state in the request, for the layout's chart and table (#1211). */
    states: results.map(r => ({
      ...stateResult(scenario, r, !!withheld?.includes(r.jurisdiction)),
      assumedAnswers: r.assumedAnswers ?? [],
    })),
    home: column(home),
    destination: column(away),
    showNmRebateCounty:
      !!nmHousing &&
      nmCountyEligible(
        { filingUnit: scenario.filingUnit, quantities, jurisdictionInputs: { ...nm.inputs, ...nm.display } },
        nmHousing,
      ),
    okRelief,
    orCareMembers: (oregon?.display ?? oregon?.inputs)?.orCareMembers,
    meCare: me?.limits,
    clearStaleMeCare: !!me?.replacement,
    nhDp8: nh?.state,
    clearStaleNhDp8: !!nh?.clearStale,
    chart: chartMembers.map(jurisdiction => {
      const result = results.find(r => r.jurisdiction === jurisdiction);
      const tax = result?.tax;
      const wbf = wbfDisclosure(tax);
      const assumption = [
        wbf && `Oregon WBF · ${wbf.detail}`,
        ohioHistory(tax),
        ...(result?.assumedAnswers ?? []).map(a => a.note),
      ]
        .filter(Boolean)
        .join(" ");
      return {
        jurisdiction,
        total: tax?.netYearlyTax ?? null,
        subtotal: tax?.knownTaxSubtotal ?? null,
        ...(assumption && { assumption }),
      };
    }),
    quantities,
    sources,
    benchmark,
    basicLocalRate,
    aboveBenchmark,
    federalLimits: federalTopicLimits(data.federal),
    dcDisabilityLimit:
      typeof disabilityLimit === "object" && "status" in disabilityLimit && disabilityLimit.status === "available"
        ? disabilityLimit.value
        : undefined,
    dcCareAgeLimit:
      typeof dcCareAge === "object" && "status" in dcCareAge && dcCareAge.status === "available"
        ? dcCareAge.value
        : undefined,
  };
}
export type TopicEstimate = ReturnType<typeof topicEstimate>;
