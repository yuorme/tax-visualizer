import { careEarnedIncomeLimit } from "../../../../federal/care.ts";
import { program } from "../../../../federal/parameters.ts";
import { decimalProduct, decimalSum } from "../../../../wage-arithmetic.ts";
import { careWorksheet } from "../../../base/care-coverage.ts";
import { roundProduct } from "../../../federal-deduction/rounding.ts";
import { CoverageError, federalLines, number, positive } from "../../shared.ts";
import type { CreditEnvironment, CreditRegistry } from "../../types.ts";

function rateReduction(income: number, start: number, width: number, step: number) {
  return decimalProduct(Math.ceil(Math.max(0, income - start) / width), step);
}

// Federal line 3 can bind before Wisconsin line 6. Recheck uncertain months at the WI ceiling.
function wisconsinEarnings(
  { input, federalData }: CreditEnvironment,
  persons: number,
  earnings: number,
  limit: number,
) {
  const unit = input.filingUnit;
  const care = unit.dependentCare;
  if (!care || unit.adults.length !== 2 || earnings >= limit) return earnings;
  const uncertainMonths = care.deemedEarningsMonths
    ? care.deemedEarningsMonths.some(m => m.actualEarnedIncome === undefined)
    : unit.adults.some(
        a =>
          a.careFullTimeStudent ||
          care.persons.some(p => p.personId === a.id && p.incapableOfSelfCare && p.residenceTestMet !== false),
      );
  if (!uncertainMonths) return earnings;
  if (!federalData)
    throw new CoverageError(
      "federalData",
      "WI-2441 needs the federal monthly earnings rules. https://github.com/yuorme/tax-visualizer/issues/692",
    );
  const rule = program(federalData, "incomeTax", "us-federal-child-dependent-care-credit-v1", unit.filingStatus);
  return careEarnedIncomeLimit(unit, input.workers, persons, rule.params, limit, undefined, 692);
}

export const careCredits: CreditRegistry = {
  "mn-dependent-care-v1": {
    order: 100,
    scope: "filing-unit",
    calculate: ({ input, federalData }, { params }) => {
      const federal = federalLines(input);
      const unit = input.filingUnit;
      const agi = Math.round(federal.adjustedGrossIncome);
      const reduction = rateReduction(
        agi,
        number(params, "initial-agi-boundary", "USD/year"),
        positive(params, "rate-step-income", "USD/year"),
        number(params, "rate-step", "fraction"),
      );
      const rate = Math.max(
        number(params, "minimum-rate", "fraction"),
        decimalSum(number(params, "initial-rate", "fraction"), -reduction),
      );
      const phaseout = roundProduct(
        Math.max(0, agi - number(params, "phaseout-start", "USD/year")),
        number(params, "phaseout-rate", "fraction"),
      );
      if (unit.mnClaimsLicensedDayCareExpenses) {
        // An operator may claim deemed expenses for a child absent from the federal worksheet.
        const people = new Set([
          ...unit.dependents.map(d => d.id),
          ...(unit.dependentCare?.persons.map(p => p.personId) ?? []),
        ]);
        const multiple = (unit.paScheduleDC?.qualifyingExpenses.length ?? 0) + people.size > 1;
        const cap = number(params, multiple ? "expense-cap-multiple" : "expense-cap-one", "USD/year");
        const excluded = (unit.dependentCare ?? unit.paScheduleDC)?.excludedDependentCareBenefits ?? 0;
        if (roundProduct(Math.max(0, cap - excluded), rate) <= phaseout) return { amount: 0 };
        throw new CoverageError(
          "mnClaimsLicensedDayCareExpenses",
          "The licensed operator election needs the separate M1CD deemed-expense worksheet. https://github.com/yuorme/tax-visualizer/issues/692",
        );
      }
      const lines = careWorksheet(
        input,
        federalData,
        ["careQualifyingPersons", "careNetExpenses", "careExcludedBenefits", "careEarnedIncomeLimit"],
        692,
      );
      if (!lines.careQualifyingPersons) return { amount: 0 };
      const cap = number(
        params,
        lines.careQualifyingPersons === 1 ? "expense-cap-one" : "expense-cap-multiple",
        "USD/year",
      );
      const basis = Math.min(
        Math.round(lines.careNetExpenses),
        Math.max(0, cap - lines.careExcludedBenefits),
        lines.careEarnedIncomeLimit,
      );
      return { amount: Math.max(0, roundProduct(basis, rate) - phaseout) };
    },
  },
  "wi-dependent-care-v1": {
    order: 15,
    scope: "filing-unit",
    calculate: (environment, { params }) => {
      const { input, federalData } = environment;
      const federal = federalLines(input);
      const lines = careWorksheet(
        input,
        federalData,
        ["careQualifyingPersons", "careNetExpenses", "careEarnedIncomeLimit"],
        692,
      );
      const addition = input.base.returnLines.careWageAddition ?? 0;
      if (!lines.careQualifyingPersons) {
        if (addition)
          throw new CoverageError(
            "dependentCare.persons",
            "Identify the qualifying persons for the reimbursed expenses on WI-2441. https://github.com/yuorme/tax-visualizer/issues/692",
          );
        return { amount: 0 };
      }
      const cap = number(
        params,
        lines.careQualifyingPersons === 1 ? "expense-cap-one" : "expense-cap-multiple",
        "USD/year",
      );
      // WI-2441 subtracts line 4 before applying its unreduced expense ceiling on line 6.
      const expenseLimit = Math.min(Math.round(lines.careNetExpenses) + addition, cap);
      const earnings = wisconsinEarnings(
        environment,
        lines.careQualifyingPersons,
        lines.careEarnedIncomeLimit,
        expenseLimit,
      );
      const basis = Math.min(expenseLimit, earnings);
      const agi = Math.round(federal.adjustedGrossIncome);
      const joint = input.base.filingStatus === "married-filing-jointly" ? "joint" : "other";
      const step = number(params, "phaseout-rate-step", "fraction");
      const first = rateReduction(
        agi,
        number(params, "first-agi-boundary", "USD/year"),
        positive(params, "first-phaseout-step", "USD/year"),
        step,
      );
      const second = rateReduction(
        agi,
        number(params, `second-phaseout-start-${joint}`, "USD/year"),
        positive(params, `second-phaseout-step-${joint}`, "USD/year"),
        step,
      );
      const middle = Math.max(
        number(params, "middle-rate", "fraction"),
        decimalSum(number(params, "initial-rate", "fraction"), -first),
      );
      const rate = Math.max(number(params, "minimum-rate", "fraction"), decimalSum(middle, -second));
      return { amount: roundProduct(basis, rate) };
    },
  },
  "ia-dependent-care-v1": {
    order: 100,
    scope: "filing-unit",
    calculate: ({ input, federalData }, { params }) => {
      const limits = params["income-through-exclusive"];
      const rates = params["federal-tentative-rates"];
      if (!Array.isArray(limits) || !Array.isArray(rates) || rates.length !== limits.length + 1)
        throw new CoverageError("income-through-exclusive", "Expected a credit percentage for each Iowa income tier");
      const band = limits.findIndex(limit => input.base.taxableIncome < number({ limit }, "limit", "USD/year"));
      const rate = number({ rate: rates[band < 0 ? limits.length : band] }, "rate", "fraction");
      if (!rate) return { amount: 0 };
      if (input.filingUnit.iaClaimsEarlyChildhoodDevelopment)
        throw new CoverageError(
          "iaClaimsEarlyChildhoodDevelopment",
          "The elected early childhood development credit requires separately classified expenses and precludes the care credit. https://github.com/yuorme/tax-visualizer/issues/692",
        );
      const lines = careWorksheet(input, federalData, ["careTentativeCredit"], 692);
      return { amount: roundProduct(lines.careTentativeCredit ?? 0, rate) };
    },
  },
};
