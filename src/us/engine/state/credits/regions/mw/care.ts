import { careEarnedIncomeLimit, netCareExpense, section21Expenses } from "../../../../federal/care.ts";
import { type Fields, program } from "../../../../federal/parameters.ts";
import { decimalProduct, decimalSum } from "../../../../wage-arithmetic.ts";
import { careWorksheet } from "../../../base/care-coverage.ts";
import { roundProduct } from "../../../federal-deduction/rounding.ts";
import { hasForm2441Lines } from "../../form-2441-match.ts";
import { CoverageError, federalLines, number, positive } from "../../shared.ts";
import type { CreditEnvironment, CreditRegistry } from "../../types.ts";

function rateReduction(income: number, start: number, width: number, step: number) {
  return decimalProduct(Math.ceil(Math.max(0, income - start) / width), step);
}

function operatorCredit({ input, federalData }: CreditEnvironment, params: Fields, award: (basis: number) => number) {
  const unit = input.filingUnit;
  const care = unit.dependentCare;
  const filed = federalLines(input).additionalLines;
  const ageLimit = number(params, "operator-age-exclusive", "years");
  const people = care?.persons ?? [];
  const children = unit.dependents.filter(
    d => d.age < ageLimit && people.find(p => p.personId === d.id)?.residenceTestMet !== false,
  );
  const outsideRoster = people.some(
    p =>
      p.ageAtCare < ageLimit &&
      p.residenceTestMet !== false &&
      ![...unit.dependents, ...unit.adults].some(d => d.id === p.personId),
  );
  const filedOnly = !care && !unit.paScheduleDC && hasForm2441Lines(filed);
  const anonymous =
    unit.paScheduleDC?.qualifyingExpenses.length ?? (filedOnly ? (filed.careQualifyingPersons ?? Infinity) : 0);
  if (!children.length && !outsideRoster && !anonymous) return; // Ordinary paid care can still qualify.

  const roster = new Set([...unit.dependents.map(d => d.id), ...people.map(p => p.personId)]);
  const one = number(params, "expense-cap-one", "USD/year");
  const multiple = number(params, "expense-cap-multiple", "USD/year");
  const maxCap = Math.max(roster.size + anonymous, filed.careQualifyingPersons ?? 0) > 1 ? multiple : one;
  const excluded = filed.careExcludedBenefits ?? (care ?? unit.paScheduleDC)?.excludedDependentCareBenefits ?? 0;
  const ceiling = (cap: number) => Math.max(0, cap - excluded);
  if (!award(ceiling(maxCap))) return { amount: 0 };

  // The election identifies at least one enrolled child, but does not say which of several children attended.
  const newborn = number(params, "birth-year-age", "years");
  const earnings = input.workers.map(w => Math.round(w.federalIncomeWages));
  const mayHaveDeemedPay =
    unit.adults.length === 2 &&
    (care?.deemedEarningsMonths
      ? care.deemedEarningsMonths.length > 0
      : unit.adults.some(a => a.careFullTimeStudent || people.some(p => p.personId === a.id && p.incapableOfSelfCare)));
  if (
    !outsideRoster &&
    !anonymous &&
    children.every(d => d.age > newborn) &&
    !mayHaveDeemedPay &&
    !award(Math.min(ceiling(maxCap), Math.min(...earnings)))
  ) {
    return { amount: 0 };
  }
  const gap = new CoverageError(
    "mnClaimsLicensedDayCareExpenses",
    "Identify the enrolled children and their payments on M1CD. For an older child, enter the comparable fee for their hours of care. https://github.com/yuorme/tax-visualizer/issues/692",
  );
  if (
    outsideRoster ||
    !children.length ||
    !children.every(d => d.age === newborn && d.relationship === "child" && !d.providedOverHalfOwnSupport)
  )
    throw gap;

  // Step 5 identifies the older children's payments. Legacy amounts have no recipient IDs.
  if (
    unit.paScheduleDC?.qualifyingExpenses.some(n => n > 0) ||
    (filedOnly && (filed.careNetExpenses !== 0 || filed.careExcludedBenefits === undefined))
  )
    throw gap;
  for (const person of people) {
    const child = unit.dependents.find(d => d.id === person.personId);
    if (netCareExpense(person) && (child?.relationship !== "child" || (child.age === newborn && children.length > 1)))
      throw gap;
  }
  const others = people.filter(p => !children.some(d => d.id === p.personId));
  const rule =
    federalData && program(federalData, "incomeTax", "us-federal-child-dependent-care-credit-v1", unit.filingStatus);
  let otherCount = 0;
  let otherBasis = 0;
  if (care && others.length) {
    if (!rule) throw gap;
    const expenses = section21Expenses({ ...unit, dependentCare: { ...care, persons: others } }, rule.params);
    otherCount = expenses.length;
    const net = Math.round(decimalSum(...expenses));
    otherBasis = Math.min(
      net,
      careEarnedIncomeLimit(unit, input.workers, otherCount + 1, rule.params, net, undefined, 692),
    );
  }

  // Steps 3–4 use combined earnings for the newborn. The lower earner limits only the other expenses.
  let total = decimalSum(...earnings);
  let maxTotal = mayHaveDeemedPay ? Infinity : total;
  const newbornCap = children.length === 1 ? one : multiple;
  const needed = Math.min(newbornCap, Math.max(0, ceiling(maxCap) - otherBasis));
  if (children.length === 1 && mayHaveDeemedPay && total < needed && rule) {
    // Only request a spouse's missing monthly pay if the other spouse's earnings leave room on step 4.
    const individual = (i: number, limit: number) =>
      careEarnedIncomeLimit(unit, [input.workers[i]], otherCount + 1, rule.params, limit, undefined, 692);
    const lower = input.workers.map((_, i) => individual(i, 0));
    total = decimalSum(...lower);
    if (total < needed) total = decimalSum(...lower.map((n, i) => individual(i, needed - (total - n))));
    maxTotal = total;
  }
  const low = award(Math.min(ceiling(otherCount ? multiple : one), Math.min(total, one) + otherBasis));
  const high = award(Math.min(ceiling(maxCap), Math.min(maxTotal, newbornCap) + otherBasis));
  if (low === high) return { amount: low };
  throw gap;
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
  if (!care || unit.adults.length !== 2 || earnings >= limit) return { earnings };
  const uncertainMonths = care.deemedEarningsMonths
    ? care.deemedEarningsMonths.some(m => m.actualEarnedIncome === undefined)
    : unit.adults.some(
        a =>
          a.careFullTimeStudent ||
          care.persons.some(p => p.personId === a.id && p.incapableOfSelfCare && p.residenceTestMet !== false),
      );
  if (!uncertainMonths) return { earnings };
  if (!federalData)
    return {
      earnings,
      unresolvedEntitlement: {
        path: "federalData",
        reason: "WI-2441 needs the federal monthly earnings rules. https://github.com/yuorme/tax-visualizer/issues/692",
      },
    };
  const rule = program(federalData, "incomeTax", "us-federal-child-dependent-care-credit-v1", unit.filingStatus);
  const earnedLimit = (basis: number) =>
    careEarnedIncomeLimit(unit, input.workers, persons, rule.params, basis, undefined, 692);
  try {
    return { earnings: earnedLimit(limit) };
  } catch (error) {
    if (!(error instanceof CoverageError) || error.path !== "deemedEarningsMonths") throw error;
    // At a zero ceiling the federal worksheet returns its guaranteed earnings and still validates monthly pay.
    return { earnings: earnedLimit(0), unresolvedEntitlement: { path: error.path, reason: error.message } };
  }
}

export const careCredits: CreditRegistry = {
  "mn-dependent-care-v1": {
    order: 100,
    scope: "filing-unit",
    calculate: (environment, { params }) => {
      const { input, federalData } = environment;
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
      const award = (basis: number) => Math.max(0, roundProduct(basis, rate) - phaseout);
      if (!award(number(params, "expense-cap-multiple", "USD/year"))) return { amount: 0 };
      if (unit.mnClaimsLicensedDayCareExpenses) {
        const elected = operatorCredit(environment, params, award);
        if (elected) return elected;
      }
      const lines = careWorksheet(
        input,
        federalData,
        ["careQualifyingPersons", "careNetExpenses", "careExcludedBenefits", "careEarnedIncomeLimit"],
        692,
        true,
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
      return { amount: award(basis) };
    },
  },
  "wi-dependent-care-v1": {
    order: 15,
    scope: "filing-unit",
    calculate: (environment, { params }) => {
      const { input, federalData } = environment;
      const federal = federalLines(input);
      let lines: Record<string, number>;
      try {
        lines = careWorksheet(
          input,
          federalData,
          ["careQualifyingPersons", "careNetExpenses", "careEarnedIncomeLimit"],
          692,
          true,
        );
      } catch (error) {
        if (!(error instanceof CoverageError) || error.path !== "dependentCare") throw error;
        return { amount: 0, unresolvedEntitlement: { path: error.path, reason: error.message } };
      }
      const addition = input.base.returnLines.careWageAddition ?? 0;
      if (!lines.careQualifyingPersons) {
        if (addition)
          return {
            amount: 0,
            unresolvedEntitlement: {
              path: "dependentCare.persons",
              reason:
                "Identify the qualifying persons for the reimbursed expenses on WI-2441. https://github.com/yuorme/tax-visualizer/issues/692",
            },
          };
        return { amount: 0 };
      }
      const cap = number(
        params,
        lines.careQualifyingPersons === 1 ? "expense-cap-one" : "expense-cap-multiple",
        "USD/year",
      );
      // WI-2441 subtracts line 4 before applying its unreduced expense ceiling on line 6.
      const expenseLimit = Math.min(Math.round(lines.careNetExpenses) + addition, cap);
      const { earnings, unresolvedEntitlement } = wisconsinEarnings(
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
      const amount = roundProduct(basis, rate);
      return {
        amount,
        unresolvedEntitlement: amount < roundProduct(expenseLimit, rate) ? unresolvedEntitlement : undefined,
      };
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
      if (input.filingUnit.iaClaimsEarlyChildhoodDevelopment) {
        const minAge = number(params, "development-minimum-age", "years");
        const maxAge = number(params, "development-maximum-age", "years");
        // Age when paid controls. A six-year-old at year end may have qualifying receipts from age five.
        const eligible = input.filingUnit.dependents.filter(
          d => !d.providedOverHalfOwnSupport && d.age >= minAge && d.age - 1 <= maxAge,
        );
        if (!eligible.length) return { amount: 0 };
        const maximum =
          eligible.length *
          roundProduct(
            number(params, "development-expense-cap-per-child", "USD/year"),
            number(params, "development-rate", "fraction"),
          );
        throw new CoverageError(
          "iaClaimsEarlyChildhoodDevelopment",
          `The elected early childhood development credit allows up to $${maximum.toLocaleString("en-US")}. Identify each dependent's eligible expenses paid at the qualifying age. The election covers both spouses. https://github.com/yuorme/tax-visualizer/issues/692`,
        );
      }
      const lines = careWorksheet(input, federalData, ["careTentativeCredit"], 692, true);
      return { amount: roundProduct(lines.careTentativeCredit ?? 0, rate) };
    },
  },
};
