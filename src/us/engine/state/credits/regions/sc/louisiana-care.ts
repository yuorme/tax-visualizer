import {
  careEarningsBounds,
  form2441,
  netCareExpense,
  section21Expenses,
  section21Persons,
} from "../../../../federal/care.ts";
import { type Fields, program } from "../../../../federal/parameters.ts";
import { decimalSum } from "../../../../wage-arithmetic.ts";
import { roundProduct } from "../../../federal-deduction/rounding.ts";
import {
  federalCareLine,
  filedCareBasisRange,
  filedCareUpperBound,
  hasForm2441Lines,
  reportedCareCredit,
} from "../../form-2441-match.ts";
import {
  CoverageError,
  claimedDependents,
  federalLines,
  group,
  number,
  percentage,
  requiredCredit,
} from "../../shared.ts";
import type { CreditComponentDefinition, CreditDefinition, CreditEnvironment } from "../../types.ts";
import { section21Rate } from "../ne/care.ts";

function computedForm({ input, federalData }: CreditEnvironment, expenses?: readonly number[]) {
  const federal = federalLines(input);
  return (
    federalData &&
    form2441(
      input.filingUnit,
      input.workers,
      federal.adjustedGrossIncome,
      federal.taxBeforeCredits,
      federalData,
      expenses,
    )
  );
}

function computedTentative(env: CreditEnvironment, expenses?: readonly number[]) {
  const form = computedForm(env, expenses);
  if (!form) return 0;
  if (form.careTentativeCredit === undefined)
    throw new CoverageError(
      "careTentativeCredit",
      "Louisiana needs the unreduced credit for qualifying children. See https://github.com/yuorme/tax-visualizer/issues/669.",
    );
  return form.careTentativeCredit;
}

function refundableBasis(env: CreditEnvironment, params: Fields) {
  const { input, federalData } = env;
  const unit = input.filingUnit;
  const children = claimedDependents(input);
  const age = number(params, "refundable-child-age-exclusive", "years");
  // A child who turned 13 this year may have received care at 12.
  if (!children.some(child => child.age <= age)) return { credit: 0 };
  const lines = federalLines(input).additionalLines;
  // Federal care can include an incapable relative outside the tax-dependent roster.
  let allChildren = false;
  let unnamedRecipients = 0;
  const [low, high] = filedCareBasisRange(input, federalData);
  const basis = low === high ? low : undefined;
  const worksheet =
    federalData &&
    program(federalData, "incomeTax", "us-federal-child-dependent-care-credit-v1", unit.filingStatus).params;
  if (unit.dependentCare) {
    const persons = (worksheet && section21Persons(unit, worksheet)) ?? unit.dependentCare.persons;
    if (lines.careQualifyingPersons === undefined || lines.careQualifyingPersons === persons.length) {
      const eligible = persons.filter(p => p.ageAtCare < age && children.some(child => child.id === p.personId));
      if (!eligible.length) return { credit: 0 };
      allChildren = eligible.length === persons.length;
      const expenses = eligible.map(netCareExpense);
      if (worksheet && !allChildren) {
        const care = unit.dependentCare;
        if (input.federalCareSource === "household" || !hasForm2441Lines(lines))
          return { credit: computedTentative(env, expenses) };
        if (lines.careNetExpenses !== undefined && lines.careNetExpenses !== decimalSum(...persons.map(netCareExpense)))
          throw new CoverageError(
            "dependentCare",
            "Reconcile the filed expenses for qualifying children. See https://github.com/yuorme/tax-visualizer/issues/669.",
          );
        // An exclusion can leave the full two-person basis intact while reducing the
        // child-only ceiling. Reprice the named share at both possible exclusions.
        const childCredit = (excludedDependentCareBenefits: number) => {
          const filingUnit = { ...unit, dependentCare: { ...care, excludedDependentCareBenefits } };
          return computedTentative({ ...env, input: { ...input, filingUnit } }, expenses);
        };
        const credit = childCredit(lines.careExcludedBenefits ?? 0);
        if (lines.careExcludedBenefits === undefined && lines.careNetExpenses !== undefined) {
          const cap = number(worksheet, "expense-limit-two-or-more-persons", "USD/year");
          const maximum = Math.min(lines.careEarnedIncomeLimit ?? Infinity, Math.max(0, cap - low));
          if (childCredit(maximum) !== credit) return { credit, missing: "Enter the filed dependent-care exclusion." };
        }
        return { credit };
      }
      // A filed credit worksheet identifies paid care even when liability reduced line 11
      // to zero. A count and aggregate basis alone leave the explicit unpaid roster intact.
      if (
        lines.careNetExpenses === undefined &&
        lines.careTentativeCredit === undefined &&
        lines.dependentCareCredit === undefined &&
        !expenses.some(amount => amount > 0)
      )
        return { credit: 0 };
      if (
        allChildren &&
        input.federalCareSource === "household" &&
        basis === undefined &&
        lines.careTentativeCredit === undefined
      )
        return { credit: computedTentative(env, expenses) };
    } else unnamedRecipients = Math.max(0, lines.careQualifyingPersons - persons.length);
  }
  let credit = lines.careTentativeCredit;
  if (credit === undefined) {
    if (unit.paScheduleDC && federalData && !hasForm2441Lines(lines)) credit = computedTentative(env);
    else if (basis === 0 || lines.careNetExpenses === 0) credit = 0;
    else if (worksheet && basis !== undefined) credit = roundProduct(basis, section21Rate(env, worksheet));
    else if (lines.dependentCareCredit === 0)
      throw new CoverageError(
        "dependentCare",
        "Enter the unreduced child-care worksheet. See https://github.com/yuorme/tax-visualizer/issues/669.",
      );
    else credit = federalCareLine(env, "careTentativeCredit", 669);
  }
  return {
    credit,
    unnamedRecipients,
    missing: allChildren ? undefined : "Identify expenses for dependent children under 13 at service.",
  };
}

function claimedBasis(env: CreditEnvironment) {
  const { input, federalData } = env;
  const unit = input.filingUnit;
  const federal = federalLines(input);
  const lines = federal.additionalLines;
  const claimed = reportedCareCredit(input);
  if (claimed !== undefined) return { credit: claimed };
  let maximum = filedCareUpperBound(env);
  if (maximum && federalData && !hasForm2441Lines(lines)) {
    maximum = computedForm(env)?.dependentCareCredit ?? 0;
    if (unit.paScheduleDC?.receivedFederalCredit) return { credit: maximum };
  }
  return {
    credit: maximum,
    missing: "Enter the dependent-care credit actually claimed on federal Schedule 3.",
  };
}

function ordinary(env: CreditEnvironment, params: Fields, refundable: boolean) {
  const basis = refundable ? refundableBasis(env, params) : claimedBasis(env);
  const income = Math.round(federalLines(env.input).adjustedGrossIncome);
  const percent = percentage(
    params,
    refundable
      ? "refundable-percent"
      : income <= number(params, "middle-agi-through", "USD/year")
        ? "middle-percent"
        : "upper-percent",
  );
  const credit = roundProduct(basis.credit, percent);
  const amount =
    income > number(params, "upper-agi-through", "USD/year")
      ? Math.min(credit, number(params, "highest-income-maximum", "USD/year"))
      : credit;
  if (amount && basis.missing) {
    // Bound both credits together, including certificates whose rating is unknown.
    const set = env.input.data.incomeTax.credits;
    const rule = set.status === "available" && set.programs.find(p => p.program === "la-workforce-child-care-v1");
    const unnamed = "unnamedRecipients" in basis ? basis.unnamedRecipients : 0;
    const rating = rule && ratings(env, rule.params, unnamed);
    const maximum = rating ? rating.maximum + rating.reimbursed : 0;
    const room = refundable ? Infinity : env.input.schedule.taxBeforeCredits;
    if (Math.min(room, amount + roundProduct(amount, maximum)) > number(params, "missing-facts-tolerance", "USD/year"))
      throw new CoverageError(
        "dependentCare",
        `${basis.missing} See https://github.com/yuorme/tax-visualizer/issues/669.`,
      );
    return { amount: 0 };
  }
  return { amount };
}

/**
 * An exclusion on the filed return that the saved claim does not record. When the line is omitted, line 6
 * (or the credit computed from it) still shows one if the total, full ceiling and earnings allow more.
 */
function hasUnrecordedExclusion({ input, federalData }: CreditEnvironment, persons: number, worksheet?: Fields) {
  const unit = input.filingUnit;
  const lines = federalLines(input).additionalLines;
  if (!unit.dependentCare || unit.dependentCare.excludedDependentCareBenefits) return false;
  if (input.federalCareSource === "household" || !hasForm2441Lines(lines)) return false;
  if (lines.careExcludedBenefits !== undefined) return lines.careExcludedBenefits > 0;
  if (!worksheet) return false;
  const count = lines.careQualifyingPersons ?? persons;
  const category = count === 1 ? "one-person" : "two-or-more-persons";
  const withoutExclusion = Math.min(
    Math.round(lines.careNetExpenses ?? decimalSum(...section21Expenses(unit, worksheet))),
    number(worksheet, `expense-limit-${category}`, "USD/year"),
    lines.careEarnedIncomeLimit ?? careEarningsBounds(unit, input.workers, count, worksheet).lower,
  );
  return filedCareBasisRange(input, federalData)[1] < withoutExclusion;
}

/**
 * Readiness multiples for young children with no recorded fees whose care an employer plan may have paid.
 * The filed lines give the exclusion without saying whose care it covered.
 */
function reimbursedMultiple(env: CreditEnvironment, candidates: readonly { id: string; rate: number }[]) {
  if (!candidates.length) return 0;
  const { input, federalData } = env;
  const unit = input.filingUnit;
  const worksheet =
    federalData &&
    program(federalData, "incomeTax", "us-federal-child-dependent-care-credit-v1", unit.filingStatus).params;
  const claimed = unit.dependentCare?.persons ?? [];
  const qualifying = (persons: typeof claimed) =>
    (worksheet && section21Persons({ ...unit, dependentCare: { persons } }, worksheet)) ?? persons;
  const listed = qualifying(claimed);
  if (!hasUnrecordedExclusion(env, listed.length, worksheet)) return 0;
  const count = federalLines(input).additionalLines.careQualifyingPersons ?? Infinity;
  const possible = candidates.filter(({ id }) => {
    if (claimed.some(p => p.personId === id)) return listed.some(p => p.personId === id);
    // A child missing from the claim needs a place on the form that the claim does not fill.
    return count > listed.length && qualifying([{ personId: id, ageAtCare: 0, netExpenses: 0 }]).length > 0;
  });
  const places = Math.max(0, count - listed.filter(p => netCareExpense(p)).length);
  const highest = possible.map(({ rate }) => rate).sort((a, b) => b - a);
  return decimalSum(...highest.slice(0, places));
}

function ratings(env: CreditEnvironment, params: Fields, unnamedRecipients = 0) {
  const rates = group(params["stars-to-multiplier"], "stars-to-multiplier");
  const maximumRate = Math.max(...Object.keys(rates).map(key => number(rates, key, "multiplier")));
  const care = env.input.filingUnit.dependentCare;
  // A positive ordinary credit for one identified recipient also establishes payment
  // for the workforce worksheet. A multi-person total cannot allocate fees by child.
  const lines = federalLines(env.input).additionalLines;
  const soleRecipient =
    care?.persons.length === 1 && (lines.careQualifyingPersons ?? 1) === 1 && hasForm2441Lines(lines);
  let multiple = 0;
  let maximum = 0;
  const unnamedRates: number[] = [];
  const unpaid: { id: string; rate: number }[] = [];
  for (const child of claimedDependents(env.input)) {
    const person = care?.persons.find(p => p.personId === child.id);
    // At most six at year end. A six-year-old can have been five during this calendar year.
    const ageLimit = number(params, "child-age-maximum-exclusive", "count");
    if (child.age > ageLimit || (person?.orAgeOnJanuary1 ?? 0) >= ageLimit) continue;
    if (person?.residenceTestMet === false) continue;
    const stars = child.laCertifiedCareStars;
    const rate = Object.hasOwn(rates, `stars-${stars}`) ? number(rates, `stars-${stars}`, "multiplier") : 0;
    const possible = stars === undefined ? maximumRate : rate;
    if (care && !person) {
      if (unnamedRecipients) unnamedRates.push(possible);
      else unpaid.push({ id: child.id, rate: possible });
    } else if (person && !soleRecipient && !netCareExpense(person) && !care?.excludedDependentCareBenefits) {
      unpaid.push({ id: child.id, rate: possible });
    } else {
      multiple += rate;
      maximum += possible;
    }
  }
  // Only as many unlisted children as there are open slots on the filed form could have received care.
  const highest = unnamedRates.sort((a, b) => b - a).slice(0, unnamedRecipients);
  return { multiple, maximum: maximum + decimalSum(...highest), reimbursed: reimbursedMultiple(env, unpaid) };
}

function workforce(env: CreditEnvironment, params: Fields, refundable: boolean) {
  const base = requiredCredit(env.entitlements, "la-dependent-care-v1");
  if (!base) return { amount: 0 };
  const rating = ratings(env, params);
  const amount = roundProduct(base, rating.multiple);
  if (rating.maximum + rating.reimbursed > rating.multiple) {
    const room = refundable
      ? Infinity
      : Math.max(0, env.input.schedule.taxBeforeCredits - requiredCredit(env.applied, "la-dependent-care-v1"));
    const material = (multiple: number) =>
      Math.min(room, roundProduct(base, multiple)) - Math.min(room, amount) >
      number(params, "missing-facts-tolerance", "USD/year");
    if (material(rating.maximum))
      throw new CoverageError(
        "laCertifiedCareStars",
        "The Louisiana parent credit needs each eligible child's highest R-10614 rating or confirmation of no certificate. See https://github.com/yuorme/tax-visualizer/issues/669.",
      );
    if (material(rating.maximum + rating.reimbursed))
      throw new CoverageError(
        "dependentCare",
        "The filed return excludes employer dependent-care benefits that the care claim does not record. Did the plan pay for care of a child under six with no recorded fees? See https://github.com/yuorme/tax-visualizer/issues/669.",
      );
  }
  return { amount };
}

function byRefundability(order: number, award: typeof ordinary): CreditDefinition {
  const component = (refundable: boolean): CreditComponentDefinition & { id: string } => ({
    id: refundable ? "refundable" : "nonrefundable",
    order,
    scope: "filing-unit",
    refundability: () => refundable,
    calculate: (env, { params }) => {
      const low =
        Math.round(federalLines(env.input).adjustedGrossIncome) <= number(params, "refundable-agi-maximum", "USD/year");
      return low === refundable ? award(env, params, refundable) : { amount: 0 };
    },
  });
  return { components: [component(false), component(true)] };
}
export const louisianaCare = byRefundability(30, ordinary);
export const louisianaWorkforce = byRefundability(40, workforce);
