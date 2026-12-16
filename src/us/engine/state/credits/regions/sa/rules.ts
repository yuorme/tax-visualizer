import type { Fields } from "../../../../federal/parameters.ts";
import { decimalProduct, totalIncomeWages } from "../../../../wage-arithmetic.ts";
import { roundShare } from "../../../federal-deduction/rounding.ts";
import { bracketTax, round, ScheduleGap } from "../../../schedules/parameters.ts";
import {
  amount,
  CoverageError,
  federalLines,
  number,
  percentage,
  positive,
  requiredCredit,
  resolvedEvidence,
  rows,
} from "../../shared.ts";
import type { CreditComponentDefinition, CreditDefinition, CreditEnvironment } from "../../types.ts";
import { companion, dependents, familySize, householdSize, poverty } from "./common.ts";

/** Collected ordinary-household zeros retain their own evidence rather than silently disabling a program. */
export const ordinaryDefault: CreditDefinition = {
  order: 0,
  scope: "filing-unit",
  refundability: () => false,
  calculate: (_environment, { params }) => ({ amount: number(params, "annual-amount", "USD/year") }),
};

export const georgiaLowIncome: CreditDefinition = {
  order: 10,
  scope: "filing-unit",
  calculate: ({ input }, { params }) => {
    const income = Math.round(federalLines(input).adjustedGrossIncome);
    const band = rows(params["per-person-bands"], "per-person-bands").findLast(
      row => income >= number(row, "from", "USD/year"),
    );
    const extra = params["senior-age"]
      ? input.filingUnit.adults.filter(a => a.age >= number(params, "senior-age", "years")).length
      : 0;
    const exemptions =
      extra + input.filingUnit.adults.length + dependents(input).filter(d => d.relationship === "child").length;
    return { amount: band ? exemptions * number(band, "per-person", "USD/year") : 0 };
  },
};

export const georgiaChild: CreditComponentDefinition = {
  order: 100,
  scope: "filing-unit",
  calculate: ({ input }, { params }) => ({
    amount:
      input.filingUnit.dependents.filter(
        d =>
          d.childTaxCreditQualifyingChild &&
          d.relationship !== "other" &&
          d.age < number(params, "age-under", "years") &&
          (input.base.filingStatus === "married-filing-jointly" ||
            d.monthsInHome > number(params, "custody-months-must-exceed", "months")),
      ).length * number(params, "per-child", "USD/year"),
  }),
};

export const georgiaItemizer: CreditDefinition = {
  order: 20,
  scope: "state-unit",
  calculate: ({ input }, { params }) => ({
    amount:
      input.base.election === "itemized" ? input.base.adultIds.length * number(params, "per-taxpayer", "USD/year") : 0,
  }),
};

export const southCarolinaTwoEarners: CreditDefinition = {
  order: 10,
  scope: "filing-unit",
  calculate: ({ input }, { params }) => ({
    amount: round(
      Math.min(
        number(params, "credit-cap", "USD/year"),
        Math.min(
          number(params, "lower-spouse-income-cap", "USD/year"),
          ...input.workers.map(w => Math.round(w.federalIncomeWages)),
        ) * percentage(params, "lower-spouse-income-percent"),
      ),
    ),
  }),
};

export const southCarolinaEitc: CreditDefinition = {
  order: 100,
  scope: "filing-unit",
  calculate: ({ input }, { params }) => ({
    amount: Math.round(
      Math.min(
        number(params, "annual-cap", "USD/year"),
        federalLines(input).earnedIncomeCredit * number(params, "federal-credit-multiplier", "multiplier"),
      ),
    ),
  }),
};

function virginiaBase(input: CreditEnvironment["input"]) {
  const base = input.data.incomeTax.base;
  const current = base.status === "available" && base.programs.some(p => p.program === "va-resident-base-v2");
  return companion(input, "base", current ? "va-resident-base-v2" : "va-resident-base-v1");
}

export const virginiaSpouse: CreditDefinition = {
  order: 10,
  scope: "filing-unit",
  refundability: () => false,
  calculate: ({ input }, { params }) => {
    const taxable = input.base.taxableIncome;
    if (taxable <= number(params, "joint-taxable-income-must-exceed", "USD/year")) return { amount: 0 };
    const base = virginiaBase(input);
    const lower = Math.min(
      ...input.workers.map(
        w =>
          (input.base.returnLines[`virginiaAgi:${w.workerId}`] ??
            Math.round(w.federalIncomeWages) - (input.base.returnLines[`ageDeduction:${w.workerId}`] ?? 0)) -
          number(base.params, "per-person-exemption", "USD/year") -
          (input.base.returnLines[`ageExemption:${w.workerId}`] ?? 0),
      ),
    );
    if (lower <= 0) return { amount: 0 };
    const maximum = number(params, "maximum", "USD/year");
    if (
      lower > number(params, "split-threshold", "USD/year") &&
      taxable > number(params, "joint-threshold", "USD/year")
    )
      return { amount: maximum };
    const schedule = companion(input, "schedule", "va-resident-schedule-v1");
    // Worksheet halves the combined taxable amount, then splits at the smaller spouse's net VAGI.
    const split = Math.min(lower, taxable / input.filingUnit.adults.length);
    let combined: number;
    try {
      combined =
        round(bracketTax(schedule.params.brackets, split)) +
        round(bracketTax(schedule.params.brackets, taxable - split));
    } catch (error) {
      if (error instanceof ScheduleGap) throw new CoverageError(schedule.id, error.message);
      throw error;
    }
    return { amount: Math.max(0, Math.min(maximum, input.schedule.scheduleTax - combined)) };
  },
};

function independentVirginiaElection(environment: CreditEnvironment, params: Fields, unroundedCredit: number) {
  const { input } = environment;
  const earned = totalIncomeWages(input.workers);
  let familyRefund = 0;
  let refundable = 0;
  for (const worker of input.workers) {
    const share = unroundedCredit === 0 ? 0 : roundShare(unroundedCredit, worker.federalIncomeWages, earned);
    familyRefund += share;
    if (worker.workerId === input.base.adultIds[0]) refundable = share;
  }
  if (!refundable && input.schedule.taxBeforeCredits === 0) return { cli: 0, refundable: 0 };
  const familyAgi = input.base.returnLines.familyVirginiaAgi;
  if (!Number.isFinite(familyAgi)) throw new CoverageError("familyVirginiaAgi", "Missing family Virginia AGI");
  if (familyAgi <= poverty(params, familySize(input))) {
    // A spouse below the filing threshold has zero liability. Otherwise the
    // caller must supply both schedules so each possible claimant has its own cap.
    const spouseBelowThreshold = familyAgi - input.base.adjustedGrossIncome < input.base.returnLines.filingThreshold;
    const units = spouseBelowThreshold ? [input] : environment.selectedUnits;
    if (
      !units ||
      (!spouseBelowThreshold && units.length !== 2) ||
      units.some(unit => unit.base.returnLines.independentReturn !== 1)
    )
      throw new CoverageError(
        "selectedUnits",
        "Both independent Virginia liabilities are needed for the low-income credit election",
      );
    // Schedule ADJ lines 12–17: one CLI claimant, capped by that return's liability.
    const personal = positive(virginiaBase(input).params, "per-person-exemption", "USD/year");
    const perPerson = number(params, "low-income-per-person", "USD/year");
    const amounts = units.map(({ base, schedule }) =>
      Math.min(schedule.taxBeforeCredits, (base.exemptions / personal) * perPerson),
    );
    const best = amounts.indexOf(Math.max(...amounts));
    if (amounts[best] > familyRefund)
      return { cli: units[best].base.unitId === input.base.unitId ? amounts[best] : 0, refundable: 0 };
  }
  return { cli: 0, refundable };
}

function virginiaElection(environment: CreditEnvironment, params: Fields) {
  const { input, applied } = environment;
  if (input.base.returnLines.claimsAge) return { cli: 0, refundable: 0 };
  const unroundedCredit = decimalProduct(
    federalLines(input).earnedIncomeCredit,
    percentage(params, "federal-eitc-percent"),
  );
  if (input.base.returnLines.independentReturn === 1)
    return independentVirginiaElection(environment, params, unroundedCredit);
  const refundable = Math.round(unroundedCredit);
  const spouse =
    input.base.filingStatus === "married-filing-jointly" ? requiredCredit(applied, "va-spouse-tax-adjustment-v1") : 0;
  const available = Math.max(0, input.schedule.taxBeforeCredits - spouse);
  const cli =
    Math.round(input.base.adjustedGrossIncome) <= poverty(params, familySize(input))
      ? Math.min(available, familySize(input) * number(params, "low-income-per-person", "USD/year"))
      : 0;
  // The equally sized nonrefundable EITC option can never improve on the refundable option.
  return { cli: cli > refundable ? cli : 0, refundable: cli > refundable ? 0 : refundable };
}

export const virginiaLowIncome: CreditDefinition = {
  components: [
    {
      id: "nonrefundable",
      order: 100,
      scope: "state-unit",
      refundability: () => false,
      calculate: (environment, { params }) => ({ amount: virginiaElection(environment, params).cli }),
    },
    {
      id: "refundable",
      order: 110,
      scope: "state-unit",
      refundability: () => true,
      calculate: (environment, { params }) => ({ amount: virginiaElection(environment, params).refundable }),
    },
  ],
};

export const westVirginiaFamily: CreditDefinition = {
  order: 10,
  scope: "filing-unit",
  calculate: ({ input }, { params }) => {
    if (federalLines(input).alternativeMinimumTax > 0) return { amount: 0 };
    const separate = input.base.filingStatus === "married-filing-separately";
    // FTC-1 uses exemptions on this return; an absent spouse supplies no exemption.
    const size = Math.min(number(params, "maximum-family-size", "count"), familySize(input));
    const threshold = poverty(params, size) * (separate ? percentage(params, "separate-threshold-percent") : 1);
    const step = positive(params, separate ? "separate-phaseout-step" : "phaseout-step", "USD/year");
    const income = round(federalLines(input).adjustedGrossIncome + input.base.additions);
    const steps = Math.ceil(Math.max(0, income - threshold) / step);
    const percent = Math.max(
      0,
      number(params, "initial-tax-credit", "percent") - steps * number(params, "credit-step", "percent"),
    );
    return { amount: round((input.schedule.taxBeforeCredits * percent) / 100) };
  },
};

export const westVirginiaProperty: CreditComponentDefinition = {
  order: 130,
  scope: "filing-unit",
  calculate: ({ input, applied }, { params }) => {
    if (input.quantities.tenure !== "owner" || federalLines(input).alternativeMinimumTax > 0) return { amount: 0 };
    const income = Math.round(federalLines(input).adjustedGrossIncome);
    if (income > poverty(params, householdSize(input)) * number(params, "poverty-eligibility-multiplier", "multiplier"))
      return { amount: 0 };
    const contributionIncome = round(federalLines(input).adjustedGrossIncome + input.base.additions);
    const credit = Math.max(
      0,
      Math.min(
        number(params, "maximum", "USD/year"),
        round(amount(input.jurisdictionInputs.annualOwnerTax, "jurisdictionInputs.annualOwnerTax")) -
          round(contributionIncome * percentage(params, "income-contribution-percent")),
      ),
    );
    const remaining = Math.max(
      0,
      input.schedule.taxBeforeCredits -
        (applied.get("wv-family-tax-credit-v1") ?? 0) -
        (applied.get("wv-dependent-care-v1") ?? 0),
    );
    const refund = Math.max(0, credit - remaining);
    return {
      // Section 11-21-23(b) restricts the refund, not the amount used to offset remaining tax.
      amount: refund < number(params, "minimum-refund", "USD/year") ? Math.min(credit, remaining) : credit,
      evidence: resolvedEvidence(input.jurisdictionInputs.annualOwnerTax),
    };
  },
};
