import {
  careEarnings,
  careExpenseLimit,
  form2441,
  netCareExpense,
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

type CarePerson = NonNullable<CreditEnvironment["input"]["filingUnit"]["dependentCare"]>["persons"][number];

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

function workforceRule({ input }: CreditEnvironment) {
  const set = input.data.incomeTax.credits;
  return set.status === "available" ? set.programs.find(p => p.program === "la-workforce-child-care-v1") : undefined;
}

/** Whether the readiness worksheet could count this child at a rated facility. */
function mayBeRated(env: CreditEnvironment, child: CreditEnvironment["input"]["filingUnit"]["dependents"][number]) {
  const params = workforceRule(env)?.params;
  if (!params || child.age > number(params, "child-age-maximum-exclusive", "count")) return false;
  if (child.laCertifiedCareStars === undefined) return true;
  const rates = group(params["stars-to-multiplier"], "stars-to-multiplier");
  const key = `stars-${child.laCertifiedCareStars}`;
  return Object.hasOwn(rates, key) && number(rates, key, "multiplier") > 0;
}

/**
 * Form 2441 line 6 is the smallest of the total, the ceiling less the exclusion, and earned income.
 * When it is below two of them, it equals the third.
 */
function filedTotalAndExclusion(lines: Record<string, number>, filed: number, worksheet: Fields) {
  const { careExpenseBasis: basis, careEarnedIncomeLimit: earned } = lines;
  let { careNetExpenses: total, careExcludedBenefits: excluded } = lines;
  if (basis !== undefined && earned !== undefined && basis < earned) {
    const category = filed === 1 ? "one-person" : "two-or-more-persons";
    const cap = number(worksheet, `expense-limit-${category}`, "USD/year");
    if (total === undefined && excluded !== undefined && basis < cap - excluded) total = basis;
    else if (excluded === undefined && total !== undefined && basis < Math.round(total)) excluded = cap - basis;
  }
  return { total, excluded };
}

/**
 * IT-540 line 2 lists each child's own expenses, while Form 2441 line 2 can name more or fewer people
 * than the saved claim. The children's expenses stay known when that difference cannot move them.
 */
function childExpensesKnown(
  env: CreditEnvironment,
  age: number,
  persons: readonly CarePerson[],
  eligible: readonly CarePerson[],
  worksheet: Fields,
  form: { filed: number; total?: number; excluded?: number; high: number },
) {
  const { input } = env;
  const { filed, total, excluded, high } = form;
  const named = decimalSum(...persons.map(netCareExpense));
  const own = decimalSum(...eligible.map(netCareExpense));
  // Line 6 above the filed total contradicts itself.
  if (total !== undefined && high > Math.round(total)) return false;
  // Student or disability months and the monthly minimum are not checked against the filed lines.
  // Each spouse's actual pay must cover the children's share, so earned income cannot limit it.
  if (input.workers.some(w => careEarnings(input.filingUnit, w) < Math.min(own, high))) return false;
  // Readiness follows the facility attended, so a young child with no recorded fees can still count.
  const paid = new Set(eligible.filter(p => netCareExpense(p)).map(p => p.personId));
  if (own && claimedDependents(input).some(child => !paid.has(child.id) && mayBeRated(env, child))) return false;
  // Without a filed total, the records must record a child's expenses or account for all of line 6.
  const accounted = high > 0 && named >= high;
  if (filed < persons.length) {
    // The form can leave out only people with no expenses, so nobody else can hold the rest.
    const reconciled = total === undefined ? accounted : total === named;
    // A listed child with no fees may be the one left out, lowering the children's ceiling.
    const childrenKnown = eligible.length <= 1 || paid.size > 1;
    return reconciled && childrenKnown && persons.filter(p => netCareExpense(p)).length <= filed;
  }
  if (total === undefined ? !own && !accounted : total < named) return false;
  const records = input.filingUnit.dependentCare?.persons ?? [];
  // A record that failed the residence or support test cannot rule its child out of the unlisted places.
  const settled = (id: string) => records.some(p => p.personId === id && (p.ageAtCare >= age || persons.includes(p)));
  // A January 1 birthday at the cutoff age leaves no day under it in the tax year.
  const tooOld = (child: { age: number; januaryFirstBirthday?: boolean }) =>
    child.age > age || (child.age === age && child.januaryFirstBirthday === true);
  if (claimedDependents(input).every(child => tooOld(child) || settled(child.id))) return true;
  // An unlisted child must have had no expenses, and must not decide a one- or two-child ceiling.
  const oneChild = number(worksheet, "expense-limit-one-person", "USD/year") - (excluded ?? 0);
  return total === named && (eligible.length > 1 || Math.min(own, high) <= oneChild);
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
    const eligible = persons.filter(p => p.ageAtCare < age && children.some(child => child.id === p.personId));
    const filed = lines.careQualifyingPersons ?? persons.length;
    const matched = filed === persons.length;
    const { total, excluded } =
      matched || !worksheet
        ? { total: lines.careNetExpenses, excluded: lines.careExcludedBenefits }
        : filedTotalAndExclusion(lines, filed, worksheet);
    const form = { filed, total, excluded, high };
    if (matched || (worksheet && childExpensesKnown(env, age, persons, eligible, worksheet, form))) {
      if (!eligible.length) return { credit: 0 };
      // An unlisted recipient can hold part of the filed basis even when every saved person is a child.
      allChildren = filed <= persons.length && eligible.length === persons.length;
      const expenses = eligible.map(netCareExpense);
      if (worksheet && !allChildren) {
        const care = unit.dependentCare;
        if (input.federalCareSource === "household" || !hasForm2441Lines(lines))
          return { credit: computedTentative(env, expenses) };
        if (
          matched &&
          lines.careNetExpenses !== undefined &&
          lines.careNetExpenses !== decimalSum(...persons.map(netCareExpense))
        )
          throw new CoverageError(
            "dependentCare",
            "Reconcile the filed expenses for qualifying children. See https://github.com/yuorme/tax-visualizer/issues/669.",
          );
        // The children's share cannot exceed the most the filed lines allow for the whole claim.
        const rate = section21Rate(env, worksheet);
        const ceiling = roundProduct(high, rate);
        // An exclusion can leave the full two-person basis intact while reducing the
        // child-only ceiling. Reprice the named share at both possible exclusions.
        const childCredit = (excludedDependentCareBenefits: number) => {
          const filingUnit = { ...unit, dependentCare: { ...care, excludedDependentCareBenefits } };
          // On a different count childExpensesKnown has ruled out an earned income limit,
          // so missing student or disability months cannot matter.
          return Math.min(
            ceiling,
            matched
              ? computedTentative({ ...env, input: { ...input, filingUnit } }, expenses)
              : roundProduct(careExpenseLimit(filingUnit, expenses, worksheet).expenseLimit, rate),
          );
        };
        const credit = childCredit(excluded ?? 0);
        // A different recipient count needs the bound even without a filed total.
        if (excluded === undefined && (total !== undefined || !matched)) {
          const category = filed === 1 ? "one-person" : "two-or-more-persons";
          const cap = number(worksheet, `expense-limit-${category}`, "USD/year");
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
    } else unnamedRecipients = Math.max(0, filed - persons.length);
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
    const rule = workforceRule(env);
    const unnamed = "unnamedRecipients" in basis ? basis.unnamedRecipients : 0;
    const maximum = rule ? ratings(env, rule.params, unnamed).maximum : 0;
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
  for (const child of claimedDependents(env.input)) {
    const person = care?.persons.find(p => p.personId === child.id);
    // At most six at year end. A six-year-old can have been five during this calendar year.
    const ageLimit = number(params, "child-age-maximum-exclusive", "count");
    if (child.age > ageLimit || (person?.orAgeOnJanuary1 ?? 0) >= ageLimit) continue;
    if (
      person &&
      (person.residenceTestMet === false ||
        (!soleRecipient && !netCareExpense(person) && !care?.excludedDependentCareBenefits))
    )
      continue;
    const stars = child.laCertifiedCareStars;
    const rate = Object.hasOwn(rates, `stars-${stars}`) ? number(rates, `stars-${stars}`, "multiplier") : 0;
    const possible = stars === undefined ? maximumRate : rate;
    if (care && !person) {
      if (unnamedRecipients) unnamedRates.push(possible);
    } else {
      multiple += rate;
      maximum += possible;
    }
  }
  // Only as many unlisted children as there are open slots on the filed form could have received care.
  const highest = unnamedRates.sort((a, b) => b - a).slice(0, unnamedRecipients);
  return { multiple, maximum: maximum + decimalSum(...highest) };
}

function workforce(env: CreditEnvironment, params: Fields, refundable: boolean) {
  const base = requiredCredit(env.entitlements, "la-dependent-care-v1");
  if (!base) return { amount: 0 };
  const rating = ratings(env, params);
  const amount = roundProduct(base, rating.multiple);
  if (rating.maximum > rating.multiple) {
    const room = refundable
      ? Infinity
      : Math.max(0, env.input.schedule.taxBeforeCredits - requiredCredit(env.applied, "la-dependent-care-v1"));
    const maximum = roundProduct(base, rating.maximum);
    if (Math.min(room, maximum) - Math.min(room, amount) > number(params, "missing-facts-tolerance", "USD/year"))
      throw new CoverageError(
        "laCertifiedCareStars",
        "The Louisiana parent credit needs each eligible child's highest R-10614 rating or confirmation of no certificate. See https://github.com/yuorme/tax-visualizer/issues/669.",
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
