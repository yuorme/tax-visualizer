import type { StateIncomeTax } from "../../../../../contracts/stages.ts";
import type { LineCredit } from "../../../../../contracts/values.ts";
import type { FederalData } from "../../../../../data/schema.ts";
import { group, number, rows } from "../../../../federal/parameters.ts";
import { earnedIncomeCredit } from "../../../../federal/tables.ts";
import { decimalProduct, decimalSum } from "../../../../wage-arithmetic.ts";
import { combineEvidence } from "../../evidence.ts";
import { CoverageError, earnedIncome, federalLines, itemizationCredit } from "../../shared.ts";
import type { CreditInput } from "../../types.ts";
import { defaultLocal, wageLocalTax } from "../local.ts";
import { federalReference } from "./maryland.ts";

type Locality = NonNullable<CreditInput["jurisdictionInputs"]["marylandLocality"]>;

/** Form 502 lines 28–33 for one county or Baltimore City. */
function marylandLocalBill(input: CreditInput, federalData: FederalData, state: StateIncomeTax) {
  const programs = input.data.incomeTax.credits;
  const status = input.base.filingStatus;
  const eitc = itemizationCredit(programs, "md-eitc-reconciliation-v1", status);
  if (!eitc) throw new CoverageError("localIncome", "Maryland local credit worksheets require state credit parameters");
  const p = eitc.params;
  const federal = federalReference({ input, federalData });
  const wages = Math.round(earnedIncome(input));
  const statePoverty = state.nonrefundableCredits.find(c => c.programId === "md-poverty-credit");
  if (!statePoverty) throw new CoverageError("localIncome", "Worksheet 19C requires the state poverty credit");
  const eligible = statePoverty.amount > 0;
  const taxable = input.base.taxableIncome;
  const bill = (locality: Locality) => {
    let rate: number;
    let tax: number;
    if (locality === "anne-arundel" || locality === "frederick") {
      const joint = status === "married-filing-jointly" || status === "head-of-household";
      const key = `${locality}-${joint ? "joint-and-head" : "single"}`;
      const bands = rows(p[key], key);
      if (locality === "frederick") {
        const band = bands.findLast(b => taxable > number(b, "above", "USD/year")) ?? bands[0];
        rate = number(band, "rate", "percent");
        tax = Math.round(decimalProduct(taxable, rate) / 100);
      } else {
        const table = group(p["anne-arundel-table"], "anne-arundel-table");
        let income = taxable;
        if (taxable < number(table, "below", "USD/year")) {
          const short =
            taxable >= number(table, "short-rows-from", "USD/year") &&
            taxable < number(table, "short-rows-below", "USD/year");
          const width = number(table, short ? "short-row-width" : "row-width", "USD/year");
          income = (Math.floor(taxable / width) + 0.5) * width;
        }
        const cents = bands.reduce((sum, b, i) => {
          const ceiling = bands[i + 1] ? number(bands[i + 1], "above", "USD/year") : income;
          const slice = Math.max(0, Math.min(income, ceiling) - number(b, "above", "USD/year"));
          return decimalSum(sum, decimalProduct(slice, number(b, "rate", "percent")));
        }, 0);
        tax = taxable ? Math.round(cents / 100) : 0;
        rate = number(bands[0], "rate", "percent"); // Worksheet 19B/C uses the first rate at all incomes.
      }
    } else {
      rate = number(group(p["local-rates"], "local-rates"), locality, "percent");
      tax = Math.round(decimalProduct(taxable, rate) / 100);
    }
    const credit = Math.round(
      decimalProduct(federal, rate, number(p, "local-credit-rate-multiplier", "multiplier")) / 100,
    );
    // Form 502 takes the earned income credit before the poverty credit. Neither is refundable.
    const earned = Math.min(tax, credit);
    const poverty = Math.min(tax - earned, eligible ? Math.round(decimalProduct(wages, rate) / 100) : 0);
    return { net: tax - earned - poverty, earned, poverty };
  };
  return { bill, areas: p["local-areas"] };
}

const localCredits = (earned: number, poverty: number): LineCredit[] => [
  { programId: "md-local-earned-income-credit", refundable: false, amount: earned },
  { programId: "md-local-poverty-credit", refundable: false, amount: poverty },
];

export function marylandLocalAssumptions(facts: CreditInput["jurisdictionInputs"]) {
  if (facts.marylandLocality) return;
  const county = defaultLocal(facts.countyEffectivePercentOfGross);
  const city = defaultLocal(facts.cityEffectivePercentOfGross);
  if (!county && !city) return;
  const explanation =
    "We estimate local tax from your Maryland taxable income and local credits, weighted by where Maryland residents live.";
  return {
    ...(county && {
      "county-income":
        "We average county tax after credits by population. For Montgomery County’s share, we estimate the Working Families Income Supplement using federal earned income credit rules, including otherwise eligible ITIN filers.",
    }),
    ...(city && { "city-income": explanation }),
  };
}

/** One Form 502 per locality, with wages and taxable pensions sharing line 20. */
function statewideLocalTaxes(input: CreditInput, federalData: FederalData, state: StateIncomeTax): StateIncomeTax {
  const { data, jurisdictionInputs: facts } = input;
  const defaults = facts.localAssumptions ?? marylandLocalAssumptions(facts);
  const entered = wageLocalTax(facts, input.workers);
  // §10-809 clears calculated levies only. An entered rate is the household's net payment.
  if (input.base.returnLines.belowFilingThreshold)
    return {
      ...state,
      returnLines: {
        ...state.returnLines,
        countyIncomeTax: defaults?.["county-income"] ? 0 : entered.county,
        cityIncomeTax: defaults?.["city-income"] ? 0 : entered.city,
      },
    };
  if (!defaults) return state; // Keep the two entered amounts on the gross-wage ledger.
  const { bill, areas } = marylandLocalBill(input, federalData, state);
  const population = data.localIncome.status === "available" ? data.localIncome.population : undefined;
  if (population?.stateTotal.status !== "available" || !population.stateTotal.value)
    throw new CoverageError("local-areas", "Missing Maryland population");
  const none = { net: 0, earned: 0, poverty: 0 };
  const weighted = { county: { ...none }, city: { ...none } };
  for (const [name, id] of Object.entries(group(areas, "local-areas"))) {
    const area = population.areas.find(a => a.id === id);
    if (area?.residents.status !== "available" || area.levies.length !== 1)
      throw new CoverageError("local-areas", `Missing the population of ${name}`);
    const sum = weighted[area.levies[0].component];
    const local = bill(name as Locality);
    for (const key of ["net", "earned", "poverty"] as const) sum[key] += local[key] * area.residents.value;
  }
  const total = population.stateTotal.value;
  const credits = ({ earned, poverty }: typeof none) => localCredits(earned / total, poverty / total);
  return {
    ...state,
    // An entered percentage is already net of any credit.
    localCredits: {
      ...(defaults["county-income"] && { "county-income": credits(weighted.county) }),
      ...(defaults["city-income"] && { "city-income": credits(weighted.city) }),
    },
    returnLines: {
      ...state.returnLines,
      countyIncomeTax: defaults["county-income"] ? weighted.county.net / total : entered.county,
      cityIncomeTax: defaults["city-income"] ? weighted.city.net / total : entered.city,
    },
  };
}

/** Both entered percentages use the original gross-wage path, including in filing comparisons. */
export function marylandLocalPayment({ workers, jurisdictionInputs: facts }: CreditInput, state: StateIncomeTax) {
  const { countyIncomeTax, cityIncomeTax } = state.returnLines;
  if (countyIncomeTax !== undefined) return decimalSum(countyIncomeTax, cityIncomeTax);
  return decimalSum(...Object.values(wageLocalTax(facts, workers)));
}

export function marylandLocalTaxes(
  input: CreditInput,
  federalData: FederalData,
  state: StateIncomeTax,
): StateIncomeTax {
  const locality = input.jurisdictionInputs.marylandLocality;
  const below = input.base.returnLines.belowFilingThreshold;
  if (!locality) {
    const local = statewideLocalTaxes(input, federalData, state);
    // A county entry is already net. A city entry does not replace the county grant.
    if (!defaultLocal(input.jurisdictionInputs.countyEffectivePercentOfGross)) return local;
    return withMontgomerySupplement(input, federalData, local, true);
  }

  const returnLines = { ...state.returnLines, countyIncomeTax: 0, cityIncomeTax: 0 };
  let credits: StateIncomeTax["localCredits"];
  if (!below) {
    const { net, earned, poverty } = marylandLocalBill(input, federalData, state).bill(locality);
    const city = locality === "baltimore-city";
    returnLines[city ? "cityIncomeTax" : "countyIncomeTax"] = net;
    credits = { [city ? "city-income" : "county-income"]: localCredits(earned, poverty) };
  }
  const local = { ...state, returnLines, ...(credits && { localCredits: credits }) };
  return locality === "montgomery" ? withMontgomerySupplement(input, federalData, local, false) : local;
}

// §20-78's state-only exception expired after 2022. FY27 staff include eligible ITIN filers.
// Test the filers' IDs separately, retaining federal ages and qualifying-child rules.
function montgomeryEligible(input: CreditInput, federalData: FederalData) {
  const unit = input.filingUnit;
  const lines = federalLines(input);
  if (unit.adults.every(a => a.eligibleSsn)) return lines.earnedIncomeCredit > 0;
  const adults = unit.adults.map(a => ({ ...a, eligibleSsn: true }));
  const earned = decimalSum(earnedIncome(input), ...adults.map(a => a.disabilityLine1h ?? 0));
  return earnedIncomeCredit({ ...unit, adults }, earned, lines.adjustedGrossIncome, federalData) > 0;
}

// The county funds a separate grant even on a refund-only return. Keep it out of Schedule A.
function withMontgomerySupplement(
  input: CreditInput,
  federalData: FederalData,
  state: StateIncomeTax,
  statewide: boolean,
): StateIncomeTax {
  const refund = state.refundableCredits.find(c => c.programId === "md-eitc-reconciliation:refundable");
  if (!refund) throw new CoverageError("localIncome", "The county supplement requires the refundable Maryland EITC");
  if (statewide && !refund.amount) return state;
  if (refund.amount && !montgomeryEligible(input, federalData)) return state;
  const eitc = itemizationCredit(input.data.incomeTax.credits, "md-eitc-reconciliation-v1", input.base.filingStatus);
  const match = eitc?.params["montgomery-supplement-percent"];
  if (
    !match ||
    typeof match !== "object" ||
    !("status" in match) ||
    match.status !== "available" ||
    match.unit !== "percent"
  )
    throw new CoverageError("montgomery-supplement-percent", "Montgomery County requires a refundable EITC match rate");
  const award = Math.round(decimalProduct(refund.amount, match.value) / 100);
  const evidence = [refund.evidence, match.evidence];
  let amount = award;
  if (statewide) {
    const { localIncome } = input.data;
    const population = localIncome.status === "available" ? localIncome.population : undefined;
    const id = group(eitc.params["local-areas"], "local-areas").montgomery;
    const residents = population?.areas.find(area => area.id === id)?.residents;
    const total = population?.stateTotal;
    if (residents?.status !== "available" || !residents.value || total?.status !== "available" || !total.value)
      throw new CoverageError("local-areas", "Missing Montgomery County or Maryland population");
    amount = (award * residents.value) / total.value;
    evidence.push(residents.evidence, total.evidence);
  }
  return {
    ...state,
    localSupplement: {
      programId: "montgomery-working-families-income-supplement",
      refundable: true,
      amount,
      evidence: combineEvidence(evidence),
    },
  };
}
