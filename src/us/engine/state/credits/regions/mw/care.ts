import type { FilingUnit } from "../../../../../contracts/household.ts";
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

type Dependent = FilingUnit["dependents"][number];

function careResidence(child: Dependent, halfYear: number, attested?: boolean) {
  if (attested !== undefined) return attested;
  if (child.monthsInHome > halfYear) return true;
  if (child.age !== 0) return child.monthsInHome === halfYear ? undefined : false;
  const birthMonth = child.dcChildCare?.birthMonth;
  if (birthMonth === undefined) return undefined;
  const monthsAlive = halfYear * 2 - birthMonth + 1;
  // Home time is in completed months. Life can include a partial birth month, and home time a partial last month.
  if (child.monthsInHome * 2 > monthsAlive) return true;
  if ((child.monthsInHome + 1) * 2 < monthsAlive - 1) return false;
  return undefined;
}

/** Count roster children absent from the named payments. A birthday or disability can make the upper count larger. */
export function unlistedCarePeople(unit: FilingUnit, params: Fields, assumeBirthday = false) {
  const age = number(params, "qualifying-child-age-exclusive", "years");
  const half = number(params, "ordinary-half-year-months", "months");
  const unlisted = unit.dependents.filter(
    d =>
      !unit.dependentCare?.persons.some(p => p.personId === d.id) &&
      !d.providedOverHalfOwnSupport &&
      careResidence(d, half) !== false,
  );
  const possible = unlisted.filter(d => d.age <= age || d.permanentlyDisabled);
  const known = possible.filter(
    d =>
      (d.age < age || (assumeBirthday && d.age === age && !d.januaryFirstBirthday)) &&
      careResidence(d, half) === true &&
      d.relationship !== "other" &&
      (d.childTaxCreditQualifyingChild || d.otherDependentCreditEligible || d.eitcQualifyingChild),
  );
  return { known, possible };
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

  const unlisted = unlistedCarePeople(unit, params);
  const halfYear = number(params, "ordinary-half-year-months", "months");
  const young = number(params, "qualifying-child-age-exclusive", "years");
  const named = people.filter(p => p.residenceTestMet !== false && (p.ageAtCare < young || p.incapableOfSelfCare));
  const possibleCount = unlisted.possible.length + named.length + anonymous;
  const one = number(params, "expense-cap-one", "USD/year");
  const multiple = number(params, "expense-cap-multiple", "USD/year");
  const maxCap = Math.max(possibleCount, filed.careQualifyingPersons ?? 0) > 1 ? multiple : one;
  const excluded = filed.careExcludedBenefits ?? (care ?? unit.paScheduleDC)?.excludedDependentCareBenefits ?? 0;
  const ceiling = (cap: number) => Math.max(0, cap - excluded);
  if (!award(ceiling(maxCap))) return { amount: 0 };

  // The election identifies at least one enrolled child, but does not say which of several children attended.
  const newborn = number(params, "birth-year-age", "years");
  const filedEarnings = filed.careEarnedIncomeLimit ?? unit.paScheduleDC?.earnedIncomeLimit ?? 0;
  const wages = input.workers.map(w => Math.round(w.federalIncomeWages));
  const earnings = wages.map(w => Math.max(w, filedEarnings));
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

  const rule =
    federalData && program(federalData, "incomeTax", "us-federal-child-dependent-care-credit-v1", unit.filingStatus);
  for (const child of children) {
    const resident = careResidence(child, halfYear, people.find(p => p.personId === child.id)?.residenceTestMet);
    if (resident === undefined)
      throw new CoverageError(
        "residenceTestMet",
        "Confirm residence for more than half the newborn's life on M1CD. https://github.com/yuorme/tax-visualizer/issues/692",
      );
    if (!resident) {
      if (children.length !== 1 || anonymous) throw gap;
      const others = people.filter(p => p.personId !== child.id);
      if (!others.some(p => netCareExpense(p) > 0)) return { amount: 0 };
      if (others.length === people.length) return; // Filed ordinary lines already exclude this newborn.
      // A named newborn may also have increased the federal expense cap and monthly earnings floor.
      const remaining = { ...unit, dependentCare: { ...care, persons: others } };
      const expenses = section21Expenses(remaining, params);
      const limit = Math.min(ceiling(expenses.length > 1 ? multiple : one), Math.round(decimalSum(...expenses)));
      const wagesOnly = Math.min(...wages);
      if (wagesOnly >= limit) return { amount: award(limit) };
      if (mayHaveDeemedPay && rule)
        return {
          amount: award(
            Math.min(
              limit,
              careEarnedIncomeLimit(remaining, input.workers, expenses.length, rule.params, limit, undefined, 692),
            ),
          ),
        };
      if (mayHaveDeemedPay || filedEarnings > wagesOnly) throw gap;
      return { amount: award(wagesOnly) };
    }
  }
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
  let otherCount = unlisted.known.filter(d => !children.includes(d)).length;
  let otherBasis = 0;
  let otherNet = 0;
  if (care && others.length) {
    if (!rule) throw gap;
    const expenses = section21Expenses({ ...unit, dependentCare: { ...care, persons: others } }, rule.params);
    otherCount += expenses.length;
    otherNet = decimalSum(...expenses);
    const newbornMinimum = Math.min(one, decimalSum(...earnings));
    const net = Math.min(Math.round(otherNet), Math.max(0, ceiling(maxCap) - newbornMinimum));
    otherBasis = Math.min(
      net,
      net <= filedEarnings
        ? filedEarnings
        : Math.max(
            filedEarnings,
            careEarnedIncomeLimit(unit, input.workers, otherCount + 1, rule.params, net, undefined, 692),
          ),
    );
  }

  // Steps 3–4 use combined earnings for the newborn. The lower earner limits only the other expenses.
  let total = decimalSum(...earnings);
  let maxTotal = mayHaveDeemedPay || filedEarnings > Math.min(...wages) ? Infinity : total;
  const newbornCap = children.length === 1 ? one : multiple;
  const needed = Math.min(newbornCap, Math.max(0, ceiling(maxCap) - otherBasis));
  if (children.length === 1 && mayHaveDeemedPay && total < needed && rule) {
    // Only request a spouse's missing monthly pay if the other spouse's earnings leave room on step 4.
    const combined = (count: number) => {
      const individual = (i: number, limit: number) =>
        Math.max(
          filedEarnings,
          careEarnedIncomeLimit(unit, [input.workers[i]], count, rule.params, limit, undefined, 692),
        );
      const lower = input.workers.map((_, i) => individual(i, 0));
      const sum = decimalSum(...lower);
      return sum >= needed ? sum : decimalSum(...lower.map((n, i) => individual(i, needed - (sum - n))));
    };
    total = combined(otherCount + 1);
    maxTotal = !otherCount && maxCap === multiple && total < needed ? combined(2) : total;
  }
  // The draft directs filers with sufficient actual newborn expenses and earnings to the ordinary lines.
  // The statute also permits an elected deemed amount in lieu of those expenses (subd. 2c(b)).
  const baby = children.length === 1 && people.find(p => p.personId === children[0].id);
  let ordinary = 0;
  if (baby && netCareExpense(baby) >= one && Math.min(...earnings) >= one) {
    const actual = Math.min(ceiling(maxCap), Math.round(decimalSum(netCareExpense(baby), otherNet)));
    const lesserEarnings =
      filed.careEarnedIncomeLimit ??
      (mayHaveDeemedPay && rule
        ? careEarnedIncomeLimit(unit, input.workers, otherCount + 1, rule.params, actual, undefined, 692)
        : Math.min(...earnings));
    ordinary = Math.min(actual, lesserEarnings);
  }
  const low = award(
    Math.min(ceiling(otherCount ? multiple : one), Math.max(ordinary, Math.min(total, one) + otherBasis)),
  );
  const high = award(Math.min(ceiling(maxCap), Math.max(ordinary, Math.min(maxTotal, newbornCap) + otherBasis)));
  if (low === high) return { amount: low };
  if (unlisted.possible.some(d => careResidence(d, halfYear) === undefined))
    throw new CoverageError(
      "residenceTestMet",
      "Confirm the other child's residence to determine the M1CD qualifying-person count. https://github.com/yuorme/tax-visualizer/issues/692",
    );
  throw gap;
}

// Federal line 3 can bind before Wisconsin line 6. Recheck uncertain months at the WI ceiling.
function wisconsinEarnings(
  { input, federalData }: CreditEnvironment,
  persons: number,
  earnings: number,
  limit: number,
  recount: boolean,
) {
  const unit = input.filingUnit;
  const care = unit.dependentCare;
  if (!care || unit.adults.length !== 2 || earnings >= limit) return { lower: earnings, upper: earnings };
  const months = care.deemedEarningsMonths;
  const recheck = months
    ? months.some(m => recount || m.actualEarnedIncome === undefined)
    : unit.adults.some(
        a =>
          a.careFullTimeStudent ||
          care.persons.some(p => p.personId === a.id && p.incapableOfSelfCare && p.residenceTestMet !== false),
      );
  if (!recheck) return { lower: earnings, upper: earnings };
  if (!federalData)
    return {
      lower: earnings,
      upper: limit,
      gap: {
        path: "federalData",
        reason: "WI-2441 needs the federal monthly earnings rules. https://github.com/yuorme/tax-visualizer/issues/692",
      },
    };
  const rule = program(federalData, "incomeTax", "us-federal-child-dependent-care-credit-v1", unit.filingStatus);
  const earnedLimit = (filingUnit: FilingUnit, basis: number) =>
    careEarnedIncomeLimit(filingUnit, input.workers, persons, rule.params, basis, undefined, 692);
  try {
    const exact = Math.max(earnings, earnedLimit(unit, limit));
    return { lower: exact, upper: exact };
  } catch (error) {
    if (!(error instanceof CoverageError) || error.path !== "deemedEarningsMonths") throw error;
    const lower = Math.max(earnings, earnedLimit(unit, 0)); // Still validates recorded pay against annual wages.
    let upper = limit;
    if (months) {
      // Maximize the deemed supplement by placing the remaining wages outside the claimed months.
      // If every month qualifies, concentrating those wages in one unknown month gives the maximum.
      const completion = months.map(m => ({ ...m }));
      for (const worker of input.workers) {
        const entries = completion.filter(m => m.workerId === worker.workerId);
        const unknown = entries.filter(m => m.actualEarnedIncome === undefined);
        const remaining = decimalSum(worker.federalIncomeWages, ...entries.map(m => -(m.actualEarnedIncome ?? 0)));
        for (const m of unknown) m.actualEarnedIncome = 0;
        if (entries.length === 12 && unknown.length) unknown[0].actualEarnedIncome = remaining;
      }
      upper = Math.max(
        lower,
        earnedLimit({ ...unit, dependentCare: { ...care, deemedEarningsMonths: completion } }, limit),
      );
    }
    return { lower, upper, gap: { path: error.path, reason: error.message } };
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
      const filed = federal.additionalLines;
      const capBound = number(
        params,
        filed.careQualifyingPersons === 1 ? "expense-cap-one" : "expense-cap-multiple",
        "USD/year",
      );
      if (
        filed.careQualifyingPersons === 0 ||
        !award(
          Math.min(
            Math.max(0, capBound - (filed.careExcludedBenefits ?? 0)),
            Math.round(filed.careNetExpenses ?? Infinity),
            filed.careEarnedIncomeLimit ?? Infinity,
          ),
        )
      )
        return { amount: 0 };
      const lines = careWorksheet(
        input,
        federalData,
        [
          "careQualifyingPersons",
          "careNetExpenses",
          "careExcludedBenefits",
          ...(input.federalCareSource === "household" ? [] : ["careEarnedIncomeLimit"]),
        ],
        692,
        true,
      );
      if (!lines.careQualifyingPersons) return { amount: 0 };
      const cap = number(
        params,
        lines.careQualifyingPersons === 1 ? "expense-cap-one" : "expense-cap-multiple",
        "USD/year",
      );
      const limit = Math.min(Math.round(lines.careNetExpenses), Math.max(0, cap - lines.careExcludedBenefits));
      let earnings = lines.careEarnedIncomeLimit;
      if (earnings === undefined) {
        if (!federalData) throw new CoverageError("federalData", "M1CD needs the Form 2441 earnings rules (#669).");
        const rule = program(federalData, "incomeTax", "us-federal-child-dependent-care-credit-v1", unit.filingStatus);
        earnings = careEarnedIncomeLimit(unit, input.workers, lines.careQualifyingPersons, rule.params, limit);
      }
      return { amount: award(Math.min(limit, earnings)) };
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
          [
            "careQualifyingPersons",
            "careNetExpenses",
            ...(input.federalCareSource === "household" ? [] : ["careEarnedIncomeLimit"]),
          ],
          692,
          true,
        );
      } catch (error) {
        if (!(error instanceof CoverageError) || error.path !== "dependentCare") throw error;
        return { amount: 0, unresolvedEntitlement: { path: error.path, reason: error.message } };
      }
      const addition = input.base.returnLines.careWageAddition ?? 0;
      const unit = input.filingUnit;
      const filedCount = lines.careQualifyingPersons ?? 0;
      // WI-2441 line 2 counts qualifying children even when all their care was reimbursed.
      const excluded = lines.careExcludedBenefits ?? unit.dependentCare?.excludedDependentCareBenefits ?? 0;
      const unlisted = unit.dependentCare ? unlistedCarePeople(unit, params) : { known: [], possible: [] };
      const namedCount = unit.dependentCare ? section21Expenses(unit, params).length : 0;
      // A filed section 129 exclusion attests to employment-related care for at least one qualifying person.
      const lowCount = Math.max(filedCount, namedCount + unlisted.known.length, excluded > 0 ? 1 : 0);
      const care = unit.dependentCare;
      // A month records incapacity. The spouse's qualifying-person row also establishes residence.
      const unlistedSpouses = unit.adults.filter(
        a =>
          care?.deemedEarningsMonths?.some(m => m.workerId === a.id && m.reason === "incapable") &&
          !care.persons.some(p => p.personId === a.id),
      );
      const highCount = Math.max(lowCount, namedCount + unlisted.possible.length + unlistedSpouses.length);
      const personGap = {
        path: "dependentCare.persons",
        reason:
          "Confirm who meets the WI-2441 qualifying-person and residence tests, including anyone with no net payment. https://github.com/yuorme/tax-visualizer/issues/692",
      };
      const net = Math.round(lines.careNetExpenses ?? 0) + addition;
      if (!net) return { amount: 0 };
      if (!lowCount) return { amount: 0, unresolvedEntitlement: personGap };
      // Without filed earnings or a month allocation, a filed §129 exclusion already establishes
      // that each spouse met its earned-income limit, including any §21(d)(2) deemed earnings.
      const earnings =
        lines.careEarnedIncomeLimit ??
        Math.max(
          Math.min(...input.workers.map(w => Math.round(w.federalIncomeWages))),
          care?.deemedEarningsMonths || (input.federalCareSource === "household" && filedCount) ? 0 : excluded,
        );
      const basis = (count: number) => {
        const cap = number(params, count === 1 ? "expense-cap-one" : "expense-cap-multiple", "USD/year");
        const limit = Math.min(net, cap);
        const bounds = wisconsinEarnings(environment, count, earnings, limit, count !== filedCount);
        return { lower: Math.min(limit, bounds.lower), upper: Math.min(limit, bounds.upper), gap: bounds.gap };
      };
      const low = basis(lowCount);
      const confirmedOnly =
        input.federalCareSource === "household" &&
        input.jurisdictionInputs.visitorDefaults?.has("dependentCare.persons");
      const high = !confirmedOnly && lowCount === 1 && highCount > 1 ? basis(highCount) : low;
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
      const amount = roundProduct(low.lower, rate);
      return {
        amount,
        unresolvedEntitlement: amount < roundProduct(high.upper, rate) ? (low.gap ?? high.gap ?? personGap) : undefined,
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
      const filed = federalLines(input).additionalLines;
      if (
        [
          filed.careExpenseBasis,
          filed.careNetExpenses,
          filed.careQualifyingPersons,
          filed.careEarnedIncomeLimit,
        ].includes(0)
      )
        return { amount: 0 };
      const lines = careWorksheet(input, federalData, ["careTentativeCredit"], 692, true);
      return { amount: roundProduct(lines.careTentativeCredit ?? 0, rate) };
    },
  },
};
