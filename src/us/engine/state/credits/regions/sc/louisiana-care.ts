import { type CarePerson, form2441, netCareExpense, section21Persons } from "../../../../federal/care.ts";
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

interface CareBasis {
  /** Largest credit the missing facts allow. */
  credit: number;
  /** Smallest credit they allow. Omitted when nothing establishes more than zero. */
  known?: number;
  unnamedRecipients?: number;
  missing?: string;
}

/** A person with no expenses can be left off Form 2441. The paid people are then the ones it counts. */
function listedPersons(persons: readonly CarePerson[], lines: Record<string, number>) {
  const paid = persons.filter(p => netCareExpense(p) > 0);
  const total = decimalSum(...persons.map(netCareExpense));
  return persons.length > lines.careQualifyingPersons &&
    paid.length === lines.careQualifyingPersons &&
    (lines.careNetExpenses ?? total) === total
    ? paid
    : persons;
}

/** Dependents under 13 whom the saved claim omits and who could be the filed form's unnamed recipients. */
function unnamedChildren({ input }: CreditEnvironment, worksheet: Fields, age: number) {
  const unit = input.filingUnit;
  const named = new Set(unit.dependentCare?.persons.map(p => p.personId));
  const persons = claimedDependents(input)
    .filter(child => child.age <= age && !named.has(child.id))
    .map(child => ({ personId: child.id, ageAtCare: Math.min(child.age, age - 1), netExpenses: 0 }));
  return section21Persons({ ...unit, dependentCare: { persons } }, worksheet) ?? [];
}

/** Child-only worksheet on a filed return. `others` holds the most that unnamed children could add. */
function filedChildShare(
  env: CreditEnvironment,
  worksheet: Fields,
  expenses: readonly number[],
  others: readonly number[] = [],
  boundExclusion = true,
): CareBasis {
  const { input, federalData } = env;
  const unit = input.filingUnit;
  const lines = federalLines(input).additionalLines;
  const [low, high] = filedCareBasisRange(input, federalData);
  // The children's share cannot exceed line 6, which covers every recipient.
  const ceiling = roundProduct(high, section21Rate(env, worksheet));
  // An exclusion can leave the full two-person basis intact while reducing the
  // child-only ceiling. Reprice the named share at both possible exclusions.
  const childCredit = (excludedDependentCareBenefits: number, amounts: readonly number[]) => {
    const dependentCare = { persons: [], ...unit.dependentCare, excludedDependentCareBenefits };
    const filingUnit = { ...unit, dependentCare };
    return Math.min(ceiling, computedTentative({ ...env, input: { ...input, filingUnit } }, amounts));
  };
  const excluded = lines.careExcludedBenefits ?? 0;
  const cap = number(worksheet, "expense-limit-two-or-more-persons", "USD/year");
  const maximum =
    lines.careExcludedBenefits === undefined && boundExclusion
      ? Math.min(lines.careEarnedIncomeLimit ?? Infinity, Math.max(0, cap - low))
      : excluded;
  const credit = childCredit(excluded, [...expenses, ...others]);
  const known = childCredit(maximum, expenses);
  // Only a child who received care can add a facility rating, even when the expense cap already binds.
  const unnamedRecipients =
    others.some(amount => amount > 0) || unit.dependentCare?.excludedDependentCareBenefits ? others.length : 0;
  if (known === credit && !unnamedRecipients) return { credit };
  const missing =
    !unnamedRecipients && childCredit(excluded, expenses) === credit
      ? "Enter the filed dependent-care exclusion."
      : "Identify expenses for dependent children under 13 at service.";
  return { credit, known, unnamedRecipients, missing };
}

/** Child share when Form 2441 counts more people than the claim names, if the named payments settle it. */
function partlyNamedShare(
  env: CreditEnvironment,
  worksheet: Fields,
  persons: readonly CarePerson[],
  expenses: readonly number[],
  unnamedRecipients: number,
  age: number,
) {
  const lines = federalLines(env.input).additionalLines;
  const named = decimalSum(...persons.map(netCareExpense));
  const rate = section21Rate(env, worksheet);
  const [, high] = filedCareBasisRange(env.input, env.federalData);
  // Without the filed total, only payments that already explain line 6 show that the claim is current.
  if (lines.careNetExpenses === undefined && roundProduct(named, rate) < roundProduct(high, rate)) return;
  const cap = number(worksheet, "expense-limit-two-or-more-persons", "USD/year");
  const remaining = lines.careNetExpenses === undefined ? cap : decimalSum(lines.careNetExpenses, -named);
  if (remaining < 0) return;
  const others = unnamedChildren(env, worksheet, age).slice(0, unnamedRecipients);
  return filedChildShare(
    env,
    worksheet,
    expenses,
    others.map((_, i) => (i ? 0 : remaining)),
  );
}

function refundableBasis(env: CreditEnvironment, params: Fields): CareBasis {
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
    const persons = listedPersons(
      (worksheet && section21Persons(unit, worksheet)) ?? unit.dependentCare.persons,
      lines,
    );
    const eligible = persons.filter(p => p.ageAtCare < age && children.some(child => child.id === p.personId));
    const expenses = eligible.map(netCareExpense);
    unnamedRecipients = Math.max(0, (lines.careQualifyingPersons ?? persons.length) - persons.length);
    if (unnamedRecipients) {
      const share = worksheet && partlyNamedShare(env, worksheet, persons, expenses, unnamedRecipients, age);
      if (share) return share;
    } else if (lines.careQualifyingPersons === undefined || lines.careQualifyingPersons === persons.length) {
      if (!eligible.length) return { credit: 0 };
      allChildren = eligible.length === persons.length;
      if (worksheet && !allChildren) {
        if (input.federalCareSource === "household" || !hasForm2441Lines(lines))
          return { credit: computedTentative(env, expenses) };
        if (lines.careNetExpenses !== undefined && lines.careNetExpenses !== decimalSum(...persons.map(netCareExpense)))
          throw new CoverageError(
            "dependentCare",
            "Reconcile the filed expenses for qualifying children. See https://github.com/yuorme/tax-visualizer/issues/669.",
          );
        return filedChildShare(env, worksheet, expenses, [], lines.careNetExpenses !== undefined);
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
    }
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

function claimedBasis(env: CreditEnvironment): CareBasis {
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
  const award = (federalCredit: number) => {
    const credit = roundProduct(federalCredit, percent);
    return income > number(params, "upper-agi-through", "USD/year")
      ? Math.min(credit, number(params, "highest-income-maximum", "USD/year"))
      : credit;
  };
  const amount = award(basis.credit);
  if (amount && basis.missing) {
    // Bound both credits together, including certificates whose rating is unknown.
    const set = env.input.data.incomeTax.credits;
    const rule = set.status === "available" && set.programs.find(p => p.program === "la-workforce-child-care-v1");
    const least = award(basis.known ?? 0);
    const maximum = rule ? ratings(env, rule.params, basis.unnamedRecipients).maximum : 0;
    const multiple = rule ? ratings(env, rule.params).multiple : 0;
    const room = refundable ? Infinity : env.input.schedule.taxBeforeCredits;
    const most = Math.min(room, amount + roundProduct(amount, maximum));
    if (
      most - Math.min(room, least + roundProduct(least, multiple)) >
      number(params, "missing-facts-tolerance", "USD/year")
    )
      throw new CoverageError(
        "dependentCare",
        `${basis.missing} See https://github.com/yuorme/tax-visualizer/issues/669.`,
      );
    return { amount: least };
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
