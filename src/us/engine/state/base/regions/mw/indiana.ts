import {
  attainedAge,
  type FilingUnit,
  outsideWorkingAgeCoverage,
  type UsScenario,
} from "../../../../../contracts/household.ts";
import type {
  JurisdictionInputs,
  SharedHouseholdQuantities,
  WorkerWageBases,
} from "../../../../../contracts/stages.ts";
import type { Evidence } from "../../../../../contracts/values.ts";
import type { JurisdictionData } from "../../../../../data/schema.ts";
import { amount, CoverageError, covered, group, number, type Program } from "../../../../federal/parameters.ts";
import { taxableBenefitTotal } from "../../../../federal/seniors.ts";
import { decimalProduct, decimalSum, totalIncomeWages } from "../../../../wage-arithmetic.ts";
import { trackEvidence } from "../../../credits/evidence.ts";
import { claimedDependents, itemizationCredit } from "../../../credits/shared.ts";
import { requireElection } from "../../shared.ts";
import type { StateBaseFormula } from "../../types.ts";
import { base, income } from "./common.ts";

type Inputs = Pick<JurisdictionInputs, "annualQualifyingRent" | "annualOwnerTax" | "inLakeResidentialCreditClaimed">;

function exemptions(unit: FilingUnit, rule: Program, agi: number) {
  const p = rule.params;
  const dependents = claimedDependents({ filingUnit: unit });
  let total =
    unit.adults.length * number(p, "personal-exemption", "USD/year") +
    dependents.length * number(p, "dependent-exemption", "USD/year");
  const seniorRule = p["in-schedule-3-senior-exemptions-v1"];
  if (seniorRule) {
    const params = group(seniorRule, "in-schedule-3-senior-exemptions-v1");
    const minimum = number(params, "minimum-age", "years");
    const seniors = unit.adults.filter(a => attainedAge(a) >= minimum).length;
    const boxes = seniors + unit.adults.filter(a => a.legallyBlind).length;
    total += boxes * number(params, "age-or-blind-exemption", "USD/year");
    if (agi < number(params, "agi-below", "USD/year"))
      total += seniors * number(params, "additional-age-exemption", "USD/year");
  } else if (unit.adults.some(outsideWorkingAgeCoverage)) {
    throw new CoverageError("in-base", "Senior or blind Indiana return requires Schedule 3 parameters (#696)");
  }
  for (const d of dependents) {
    const guardian =
      (rule.program === "in-resident-income-v2" || rule.program === "in-resident-income-v3") && d.inLegalGuardianship;
    const child =
      ["child", "stepchild"].includes(d.relationship) ||
      (d.relationship === "foster-child" && d.monthsInHome === 12) ||
      guardian;
    if (
      child &&
      (d.age < number(p, "student-status-required-from-age", "years") ||
        (d.fullTimeStudent && d.age <= number(p, "student-status-required-through-age", "years")))
    ) {
      const first = guardian === "first-eligible-year" || d.age === number(p, "newborn-age", "years");
      total += number(
        p,
        first ? "first-year-child-total-exemption" : "qualifying-child-additional-exemption",
        "USD/year",
      );
    }
  }
  return total;
}

/** IT-40 lines 4–7 and Schedule 5 line 7 use the same exemptions and paid housing expense. */
function residentLines(
  unit: FilingUnit,
  tenure: UsScenario["tenure"],
  inputs: Inputs,
  data: JurisdictionData,
  rule: Program,
  agi: number,
  benefits = 0,
) {
  // Schedule 3 line 5 tests Form IT-40 line 1 (federal AGI) before Schedule 2 deductions.
  const exempt = exemptions(unit, rule, agi);
  const standard = number(rule.params, "standard-deduction", "USD/year");
  const renter = tenure === "renter";
  const paid = Math.round(amount(renter ? inputs.annualQualifyingRent : inputs.annualOwnerTax, "housingPayment"));
  const cap = number(rule.params, renter ? "renter-deduction-cap" : "owner-tax-deduction-cap", "USD/year");
  let housing = Math.min(paid, cap);
  let lakeCredit = 0;
  // The claim attests where the principal-home bill was paid. CT-40 uses the separate January 1 county.
  if (inputs.inLakeResidentialCreditClaimed) {
    if (renter || inputs.annualOwnerTax.status !== "available" || inputs.annualOwnerTax.origin !== "User-entered")
      throw new CoverageError(
        "annualPropertyBill",
        "Schedule 5 line 7 requires actual property tax paid on the Lake County home",
      );
    const credit = itemizationCredit(data.incomeTax.credits, "in-lake-residential-credit", unit.filingStatus);
    if (!credit) throw new CoverageError("in-lake-county", "Missing Lake County worksheet");
    const p = credit.params;
    const modified = Math.max(0, agi - benefits - standard - exempt - housing) + housing;
    const headroom = number(p, "income-ceiling", "USD/year") - modified;
    lakeCredit = Math.min(
      paid,
      modified < number(p, "phaseout-from", "USD/year")
        ? number(p, "maximum", "USD/year")
        : Math.round(decimalProduct(Math.max(0, headroom), number(p, "phaseout-headroom-fraction", "fraction"))),
    );
    if (lakeCredit > 0) housing = 0;
  }
  return { exempt, standard, housing, lakeCredit, taxable: Math.max(0, agi - benefits - standard - exempt - housing) };
}

export const indianaResident: StateBaseFormula = context => {
  const { input, program } = context;
  requireElection(input.elections.state, ["no-deduction"]);
  const benefits = program.program === "in-resident-income-v3" ? Math.round(taxableBenefitTotal(input.filingUnit)) : 0;
  const lines = residentLines(
    input.filingUnit,
    input.quantities.tenure,
    input.jurisdictionInputs,
    input.data,
    program,
    income(context).adjustedGrossIncome,
    benefits,
  );
  const result = base(context, lines.standard, lines.exempt, lines.housing + benefits);
  if (benefits > 0) result.returnLines = { ...result.returnLines, socialSecurityDeduction: benefits };
  if (input.jurisdictionInputs.inLakeResidentialCreditClaimed)
    result.returnLines = { ...result.returnLines, lakeResidentialCredit: lines.lakeCredit };
  return [result];
};

export function resolveIndianaCountyTax(
  scenario: UsScenario,
  quantities: SharedHouseholdQuantities,
  inputs: JurisdictionInputs,
  data: JurisdictionData,
): JurisdictionInputs["inCountyTax"] {
  const set = data.incomeTax.base;
  const rule =
    set.status === "available" &&
    set.programs.find(p => p.program === "in-resident-income-v3" || p.program === "in-resident-income-v2");
  if (!rule) return undefined;
  const selected = data.jurisdiction === scenario.home && scenario.homeOverrides?.inCountyFips;
  const grossRate = inputs.countyEffectivePercentOfGross;
  if (grossRate.status === "available" && grossRate.origin === "User-entered") {
    const wages = decimalSum(...scenario.filingUnit.adults.map(a => a.grossAnnualWages));
    const tax = decimalProduct(wages, grossRate.value, 0.01);
    return { tax: { ...grossRate, unit: "USD/year", value: tax }, liabilities: [{ tax, residents: 1 }] };
  }
  const used = new Set<Evidence>([rule.evidence]);
  const result = covered(() => {
    const sources = trackEvidence(data, used);
    const countyRule = trackEvidence(rule, used);
    if (quantities.workers.status === "incomplete")
      throw new CoverageError("workers", "CT-40 requires household taxable wages");
    if (scenario.filingUnit.adults.some(a => a.annualQualifyingPension))
      throw new CoverageError("annualQualifyingPension", "Indiana pension adjustments require the pension type (#696)");
    const taxableBenefits = taxableBenefitTotal(scenario.filingUnit);
    if (taxableBenefits > 0 && rule.program !== "in-resident-income-v3")
      throw new CoverageError(
        "filingUnit.adults",
        "State treatment of taxable Social Security or railroad benefits is unverified for this destination (#724)",
      );
    const federalAgi = Math.round(decimalSum(totalIncomeWages(quantities.workers.value), taxableBenefits));
    const benefits = Math.round(taxableBenefits);
    const line7 = residentLines(
      scenario.filingUnit,
      quantities.tenure,
      trackEvidence(inputs, used),
      sources,
      countyRule,
      federalAgi,
      benefits,
    ).taxable;
    const rates = group(countyRule.params["county-rates"], "county-rates");
    const filed = (area: string) => Math.round(decimalProduct(line7, number(rates, area, "fraction")));
    if (selected) return [{ tax: filed(`in-area-${selected}`), residents: 1 }];
    const population = sources.localIncome.status === "available" && sources.localIncome.population;
    if (!population) throw new CoverageError("localIncome.population", "CT-40 estimate requires county populations");
    const counties = population.areas.map(area => {
      if (area.residents.status !== "available") throw new CoverageError(area.id, area.residents.reason);
      return { tax: filed(area.id), residents: area.residents.value };
    });
    const residents = counties.reduce((sum, c) => sum + c.residents, 0);
    if (!residents || population.stateTotal.status !== "available" || population.stateTotal.value !== residents)
      throw new CoverageError("localIncome.population", "County populations must cover the state");
    return counties;
  });
  if (result.status === "incomplete")
    return {
      tax: { status: "missing", unit: "USD/year", reason: result.gaps.map(g => `${g.path}: ${g.reason}`).join(", ") },
      liabilities: [],
    };
  const liabilities = result.value;
  const residents = liabilities.reduce((sum, c) => sum + c.residents, 0);
  const value = liabilities.reduce((sum, c) => sum + c.tax * c.residents, 0) / residents;
  const estimated = !selected || [...used].some(e => e.estimated);
  const evidence: Evidence = {
    sources: [...new Set([...used].flatMap(e => e.sources))],
    vintage: [...new Set([...used].map(e => e.vintage))].join("; "),
    estimated,
    basis: estimated ? "derived" : "published",
    ...(estimated && {
      derivation: selected
        ? "Filed county tax using estimated household inputs."
        : "Each county's rounded CT-40 liability on the household's IT-40 line 7, weighted by county population.",
    }),
  };
  return { tax: { status: "available", origin: "Default", unit: "USD/year", evidence, value }, liabilities };
}

/** Refundable Schedule 5 credits offset state and county tax on the same return. Floor each return before averaging. */
export function indianaIncomeTaxPayment(
  inputs: JurisdictionInputs,
  workers: readonly WorkerWageBases[],
  state: number,
) {
  const counties = inputs.inCountyTax?.liabilities;
  if (!counties?.length) return undefined;
  const rate = inputs.cityEffectivePercentOfGross;
  const city =
    rate.status === "available"
      ? decimalProduct(decimalSum(...workers.map(w => w.grossAnnualWages)), rate.value, 0.01)
      : 0;
  if (counties.length === 1) return Math.max(0, decimalSum(state, counties[0].tax, city));
  const whole = Math.floor(city);
  let balances = 0;
  let owing = 0;
  let population = 0;
  for (const { tax, residents } of counties) {
    const balance = state + whole + tax;
    if (balance >= 0) {
      balances += balance * residents;
      owing += residents;
    }
    population += residents;
  }
  return decimalSum(balances / population, decimalProduct(decimalSum(city, -whole), owing / population));
}
