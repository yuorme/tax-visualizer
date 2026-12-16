import materiality from "../../../../../../../data/us/materiality.json" with { type: "json" };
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
import type { BaseRuleContext, StateBaseFormula } from "../../types.ts";
import { filedTax } from "../sc/filed.ts";
import { base, income } from "./common.ts";

const retirementProgram = "in-resident-income-v4";
const benefitPrograms = ["in-resident-income-v3", retirementProgram];
const countyPrograms = ["in-resident-income-v2", ...benefitPrograms];

type Adult = FilingUnit["adults"][number];

export function unknownIndianaPension(adult: Adult, ordinary = false) {
  return !!adult.annualQualifyingPension && (adult.inPension === "unclassified" || (!adult.inPension && !ordinary));
}

export function pensionGap(adult: Adult) {
  return new CoverageError(
    adult.id + ".inPension",
    "Identify Indiana Schedule 2 pension portions or confirm ordinary income (#696)",
  );
}

// Schedule 2 line 6 and codes 601, 602 and 632. Line 5 (1040 line 6b) is handled separately.
function retirement(unit: FilingUnit, rule: Program, agi: number) {
  if (rule.program !== retirementProgram) return 0;
  const p = rule.params;
  let military = 0,
    railroad = 0,
    civil = 0,
    disability = 0;
  for (const a of unit.adults) {
    const parts = a.inPension;
    if (!parts || parts === "unclassified") continue;
    military = decimalSum(military, parts.military ?? 0);
    railroad = decimalSum(railroad, parts.railroad ?? 0);
    const own = a.age >= number(p, "civil-service-age", "years") ? (parts.civil ?? 0) : 0;
    const capped = Math.min(decimalSum(own, parts.survivor ?? 0), number(p, "civil-service-limit", "USD/year"));
    const offset = decimalSum(
      a.socialSecurityBenefits?.gross ?? 0,
      a.railroadEquivalentBenefits?.gross ?? 0,
      parts.railroad ?? 0,
      parts.railroadExtra ?? 0,
    );
    civil = decimalSum(civil, Math.max(0, decimalSum(capped, -offset)));
    disability += Math.min(Math.round(parts.disability ?? 0), number(p, "disability-limit", "USD/year"));
  }
  // IT-2440 line 4 applies once to the combined allowance.
  const excess = Math.max(0, agi - number(p, "disability-agi", "USD/year"));
  return Math.round(military) + Math.round(railroad) + Math.round(civil) + Math.max(0, disability - excess);
}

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
    const guardian = countyPrograms.includes(rule.program) && d.inLegalGuardianship;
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
  priceAssumedPayment = false,
) {
  // Schedule 3 line 5 tests Form IT-40 line 1 (federal AGI) before Schedule 2 deductions.
  const exempt = exemptions(unit, rule, agi);
  const deductions = benefits + retirement(unit, rule, agi);
  const standard = number(rule.params, "standard-deduction", "USD/year");
  const renter = tenure === "renter";
  const paid = Math.round(amount(renter ? inputs.annualQualifyingRent : inputs.annualOwnerTax, "housingPayment"));
  const cap = number(rule.params, renter ? "renter-deduction-cap" : "owner-tax-deduction-cap", "USD/year");
  let housing = Math.min(paid, cap);
  let lakeCredit = 0;
  // The claim attests where the principal-home bill was paid. CT-40 uses the separate January 1 county.
  if (inputs.inLakeResidentialCreditClaimed) {
    const credit = itemizationCredit(data.incomeTax.credits, "in-lake-residential-credit", unit.filingStatus);
    if (!credit) throw new CoverageError("in-lake-county", "Missing Lake County worksheet");
    const p = credit.params;
    const modified = Math.max(0, agi - deductions - standard - exempt - housing) + housing;
    const headroom = number(p, "income-ceiling", "USD/year") - modified;
    lakeCredit = Math.min(
      paid,
      modified < number(p, "phaseout-from", "USD/year")
        ? number(p, "maximum", "USD/year")
        : Math.round(decimalProduct(Math.max(0, headroom), number(p, "phaseout-headroom-fraction", "fraction"))),
    );
    if (lakeCredit > 0) {
      if (
        renter ||
        inputs.annualOwnerTax.status !== "available" ||
        (!priceAssumedPayment && inputs.annualOwnerTax.origin !== "User-entered")
      )
        throw lakePaymentGap();
      housing = 0;
    }
  }
  return {
    exempt,
    standard,
    housing,
    lakeCredit,
    deductions,
    taxable: Math.max(0, agi - deductions - standard - exempt - housing),
  };
}

function lakePaymentGap() {
  return new CoverageError(
    "annualPropertyBill",
    "Schedule 5 line 7 requires actual property tax paid on the Lake County home (#794)",
  );
}

function filedBase(context: BaseRuleContext, priceAssumedPayment = false) {
  const { input, program } = context;
  requireElection(input.elections.state, ["no-deduction"]);
  const benefits = benefitPrograms.includes(program.program) ? Math.round(taxableBenefitTotal(input.filingUnit)) : 0;
  const lines = residentLines(
    input.filingUnit,
    input.quantities.tenure,
    input.jurisdictionInputs,
    input.data,
    program,
    income(context).adjustedGrossIncome,
    benefits,
    priceAssumedPayment,
  );
  const result = base(context, lines.standard, lines.exempt, lines.housing + lines.deductions);
  if (benefits > 0) result.returnLines = { ...result.returnLines, socialSecurityDeduction: benefits };
  if (input.jurisdictionInputs.inLakeResidentialCreditClaimed)
    result.returnLines = { ...result.returnLines, lakeResidentialCredit: lines.lakeCredit };
  return result;
}

export function lakeGap() {
  return new CoverageError(
    "inLakeResidentialCreditClaimed",
    "Confirm whether the principal-home bill was paid to Lake County (#794)",
  );
}

function filedCost(context: BaseRuleContext) {
  const { input, program } = context;
  const facts = input.jurisdictionInputs;
  const base = filedBase(context, true);
  const rate = facts.countyEffectivePercentOfGross;
  const county =
    rate.status === "available" && rate.origin === "User-entered"
      ? 0
      : average(countyLiabilities(input.data, program, base.taxableIncome, facts.inCountyFips));
  return filedTax(context, [base]) + county;
}

export const indianaResident: StateBaseFormula = context => {
  const { input, program } = context;
  const facts = input.jurisdictionInputs;
  const bill = facts.annualOwnerTax;
  const unit = input.filingUnit;
  if (program.program !== retirementProgram) return [filedBase(context)];
  const missing = unit.adults.find(a => unknownIndianaPension(a, facts.ordinaryPrivatePension));
  const ownerBill = input.quantities.tenure === "owner" && bill.status === "available" && bill.value > 0;
  const personal = ownerBill && bill.origin === "User-entered";
  const gross = ownerBill && !facts.propertyReliefAlreadyIncluded;
  const unverified = facts.inLakeResidentialCreditClaimed && bill.status === "available" && bill.origin === "Default";
  const lake = unverified || (personal && facts.inLakeResidentialCreditClaimed === undefined);
  // The assumed bill establishes a deduction but cannot establish a Lake payment.
  if (unverified)
    context = {
      ...context,
      input: { ...input, jurisdictionInputs: { ...facts, inLakeResidentialCreditClaimed: false } },
    };
  const result = filedBase(context);
  if (unverified) result.returnLines = { ...result.returnLines, lakeResidentialCredit: 0 };
  if (!missing && !gross && !lake) return [result];
  // Filed federal lines are fixed. Price the state and county spread together, including Lake.
  const costs = [];
  for (const exempt of missing ? [false, true] : [false]) {
    const adults = unit.adults.map(a =>
      exempt && unknownIndianaPension(a, facts.ordinaryPrivatePension)
        ? { ...a, inPension: { military: a.annualQualifyingPension } }
        : a,
    );
    for (const paid of gross ? [bill, { ...bill, value: 0 }] : [bill]) {
      const cost = (claim: boolean | undefined) =>
        filedCost({
          ...context,
          input: {
            ...input,
            filingUnit: { ...unit, adults },
            jurisdictionInputs: { ...facts, annualOwnerTax: paid, inLakeResidentialCreditClaimed: claim },
          },
        });
      const payment = gross && paid.status === "available" ? paid.value : 0;
      const ordinary = cost(lake ? false : facts.inLakeResidentialCreditClaimed);
      costs.push(ordinary + payment);
      // Eligibility permits the deduction instead, even if the credit is positive.
      if (lake) costs.push(Math.min(ordinary, cost(true)) + payment);
    }
  }
  if (Math.max(...costs) - Math.min(...costs) > materiality.annualTaxUsd) {
    if (missing) throw pensionGap(missing);
    if (unverified) throw lakePaymentGap();
    if (lake && !gross) throw lakeGap();
    throw new CoverageError("annualPropertyBill", "Enter the Indiana property bill after relief (#794)");
  }
  return [result];
};

function countyLiabilities(sources: JurisdictionData, countyRule: Program, line7: number, selected?: string) {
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
}

function average(liabilities: { tax: number; residents: number }[]) {
  return (
    liabilities.reduce((sum, c) => sum + c.tax * c.residents, 0) / liabilities.reduce((sum, c) => sum + c.residents, 0)
  );
}

export function resolveIndianaCountyTax(
  scenario: UsScenario,
  quantities: SharedHouseholdQuantities,
  inputs: JurisdictionInputs,
  data: JurisdictionData,
): JurisdictionInputs["inCountyTax"] {
  const set = data.incomeTax.base;
  const rule = set.status === "available" && set.programs.find(p => countyPrograms.includes(p.program));
  if (!rule) return undefined;
  const selected = data.jurisdiction === scenario.home ? scenario.homeOverrides?.inCountyFips : undefined;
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
    const adults = scenario.filingUnit.adults;
    const missing = adults.find(a =>
      rule.program !== retirementProgram
        ? a.annualQualifyingPension
        : unknownIndianaPension(a, inputs.ordinaryPrivatePension),
    );
    if (missing) throw pensionGap(missing);
    const taxableBenefits = taxableBenefitTotal(scenario.filingUnit);
    if (taxableBenefits > 0 && !benefitPrograms.includes(rule.program))
      throw new CoverageError(
        "filingUnit.adults",
        "State treatment of taxable Social Security or railroad benefits is unverified for this destination (#724)",
      );
    const federalAgi = Math.round(
      decimalSum(
        totalIncomeWages(quantities.workers.value),
        taxableBenefits,
        ...adults.map(a => a.annualQualifyingPension ?? 0),
      ),
    );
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
    return countyLiabilities(sources, countyRule, line7, selected);
  });
  if (result.status === "incomplete")
    return {
      tax: { status: "missing", unit: "USD/year", reason: result.gaps.map(g => `${g.path}: ${g.reason}`).join(", ") },
      liabilities: [],
    };
  const liabilities = result.value;
  const value = average(liabilities);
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
