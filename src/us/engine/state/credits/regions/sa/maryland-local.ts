import type { StateIncomeTax } from "../../../../../contracts/stages.ts";
import type { FederalData } from "../../../../../data/schema.ts";
import { group, number, rows } from "../../../../federal/parameters.ts";
import { decimalProduct, decimalSum } from "../../../../wage-arithmetic.ts";
import { combineEvidence } from "../../evidence.ts";
import { CoverageError, earnedIncome, itemizationCredit } from "../../shared.ts";
import type { CreditInput } from "../../types.ts";
import { defaultLocal, pensionLocalLines, wageLocalTax } from "../local.ts";
import { federalReference } from "./maryland.ts";

type Locality = NonNullable<CreditInput["jurisdictionInputs"]["marylandLocality"]>;

/** Form 502 lines 28–33 for one county or Baltimore City. The credits stay fixed as taxable income varies. */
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
  const bill = (locality: Locality, taxable: number) => {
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
    return Math.max(0, tax - credit - (eligible ? Math.round(decimalProduct(wages, rate) / 100) : 0));
  };
  return { bill, areas: p["local-areas"] };
}

/** Pension still in Maryland income raises each locality's bill. Weight the increases by residents, as the
 * wage estimate does, and add them to it. Deductions are used once, first against wages. See p1157.md. */
function marylandPensionLines(input: CreditInput, federalData: FederalData, state: StateIncomeTax) {
  const { base, data, filingUnit, jurisdictionInputs: facts } = input;
  const pension = decimalSum(
    ...filingUnit.adults.map(a => Math.round(a.annualQualifyingPension ?? 0)),
    -(base.returnLines.pensionExclusion ?? 0),
  );
  if (pension <= 0 || !base.taxableIncome) return {};
  const population = data.localIncome.status === "available" ? data.localIncome.population : undefined;
  if (population?.stateTotal.status !== "available" || !population.stateTotal.value) return {};
  const { bill, areas } = marylandLocalBill(input, federalData, state);
  const lower = Math.max(0, base.taxableIncome - pension);
  const increase = { county: 0, city: 0 };
  for (const [locality, id] of Object.entries(group(areas, "local-areas"))) {
    const area = population.areas.find(a => a.id === id);
    if (area?.residents.status !== "available" || area.levies.length !== 1)
      throw new CoverageError("local-areas", `Missing the population of ${locality}`);
    const { component } = area.levies[0];
    const change = bill(locality as Locality, base.taxableIncome) - bill(locality as Locality, lower);
    increase[component] += change * area.residents.value;
  }
  const total = population.stateTotal.value;
  return pensionLocalLines(facts, input.workers, { county: increase.county / total, city: increase.city / total });
}

/** Without a selected locality the wage benchmark applies above the filing threshold. */
function marylandLocalLines(
  input: CreditInput,
  federalData: FederalData,
  state: StateIncomeTax,
): Record<string, number> {
  const zero = { countyIncomeTax: 0, cityIncomeTax: 0 };
  if (input.base.returnLines.belowFilingThreshold) return zero;
  const locality = input.jurisdictionInputs.marylandLocality;
  if (!locality) return marylandPensionLines(input, federalData, state);
  const net = marylandLocalBill(input, federalData, state).bill(locality, input.base.taxableIncome);
  return locality === "baltimore-city" ? { ...zero, cityIncomeTax: net } : { ...zero, countyIncomeTax: net };
}

/** The local payment for comparing returns. Without return lines it is the wage benchmark. */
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
  const returnLines = { ...state.returnLines, ...marylandLocalLines(input, federalData, state) };
  if (input.jurisdictionInputs.marylandLocality !== "montgomery")
    return {
      ...state,
      ...(returnLines.localPensionTax && {
        localAssumptions: {
          ...(defaultLocal(input.jurisdictionInputs.countyEffectivePercentOfGross) && {
            "county-income":
              "The county percentage applies to gross wages. We add each county’s tax on taxable pensions, weighted by its share of Maryland residents.",
          }),
          ...(defaultLocal(input.jurisdictionInputs.cityEffectivePercentOfGross) && {
            "city-income":
              "The city percentage applies to gross wages. We add Baltimore City’s tax on taxable pensions, weighted by its share of Maryland residents.",
          }),
        },
      }),
      returnLines,
    };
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
  const refund = state.refundableCredits.find(c => c.programId === "md-eitc-reconciliation:refundable");
  if (!refund) throw new CoverageError("localIncome", "The county supplement requires the refundable Maryland EITC");
  return {
    ...state,
    returnLines,
    localSupplement: {
      programId: "montgomery-working-families-income-supplement",
      refundable: true,
      amount: Math.round(decimalProduct(refund.amount, match.value) / 100),
      evidence: combineEvidence([refund.evidence, match.evidence]),
    },
  };
}
