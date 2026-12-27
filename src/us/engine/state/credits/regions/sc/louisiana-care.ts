import { careEarningsBounds, careRoster, form2441, netCareExpense } from "../../../../federal/care.ts";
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

function careFacts({ input, federalData }: CreditEnvironment) {
  const unit = input.filingUnit;
  const [low, high] = filedCareBasisRange(input, federalData);
  const worksheet =
    federalData &&
    program(federalData, "incomeTax", "us-federal-child-dependent-care-credit-v1", unit.filingStatus).params;
  const saved = unit.dependentCare?.persons ?? [];
  const eligible = worksheet ? careRoster(unit, worksheet).persons : saved;
  // A filed count can identify an unpaid sibling, but cannot allocate a
  // positive balance to a child on the strength of that count alone.
  const lines = federalLines(input).additionalLines;
  const matched = lines.careQualifyingPersons === eligible.length && saved.some(p => netCareExpense(p) > 0);
  const persons =
    input.federalCareSource === "household" || matched
      ? eligible
      : eligible.filter(p => saved.some(row => row.personId === p.personId));
  return { low, high, worksheet, persons, eligible };
}

type CareFacts = ReturnType<typeof careFacts>;

function refundableBasis(env: CreditEnvironment, params: Fields, facts: CareFacts) {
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
  const { low, high, worksheet, persons } = facts;
  const basis = low === high ? low : undefined;
  if (unit.dependentCare) {
    if (lines.careQualifyingPersons === undefined || lines.careQualifyingPersons === persons.length) {
      const eligible = persons.filter(p =>
        children.some(
          child =>
            child.id === p.personId &&
            (p.ageAtCare < age || (child.age === age && !child.januaryFirstBirthday && !p.incapableOfSelfCare)),
        ),
      );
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
  const facts = careFacts(env);
  const basis = refundable ? refundableBasis(env, params, facts) : claimedBasis(env);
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
  if (amount && (basis.missing || env.input.federalCareSource !== "household")) {
    // Bound both credits together, including certificates whose rating is unknown.
    const set = env.input.data.incomeTax.credits;
    const rule = set.status === "available" && set.programs.find(p => p.program === "la-workforce-child-care-v1");
    const unnamed = "unnamedRecipients" in basis ? basis.unnamedRecipients : 0;
    const rating = rule ? ratings(env, rule.params, unnamed, facts) : undefined;
    const maximum = rating?.maximum ?? 0;
    const room = refundable ? Infinity : env.input.schedule.taxBeforeCredits;
    const tolerance = number(params, "missing-facts-tolerance", "USD/year");
    if (basis.missing && Math.min(room, amount + roundProduct(amount, maximum)) > tolerance)
      throw new CoverageError(
        "dependentCare",
        `${basis.missing} See https://github.com/yuorme/tax-visualizer/issues/669.`,
      );
    if (rating?.reimbursed) {
      // Limit the new exposure to the filed basis. Keep the original award and guard above intact.
      const federal = facts.worksheet ? roundProduct(facts.high, section21Rate(env, facts.worksheet)) : basis.credit;
      const upper = Math.min(amount, roundProduct(federal, percent));
      const total = (rate: number) => Math.min(room, upper + roundProduct(upper, rate));
      const known = basis.missing ? 0 : total(rating.multiple);
      if (total(maximum + rating.reimbursed) - known > tolerance)
        throw new CoverageError(
          "dependentCare",
          "The filed return excludes employer dependent-care benefits that the care claim does not record. Did the plan pay for care of a child under six with no recorded fees? See https://github.com/yuorme/tax-visualizer/issues/669.",
        );
    }
    if (basis.missing) return { amount: 0 };
  }
  return { amount };
}

function reimbursementPlaces({ input }: CreditEnvironment, { persons, worksheet, low, high }: CareFacts) {
  const unit = input.filingUnit;
  const lines = federalLines(input).additionalLines;
  if (!unit.dependentCare || unit.dependentCare.excludedDependentCareBenefits || !hasForm2441Lines(lines)) return 0;
  if (lines.careExcludedBenefits === undefined) {
    if (!worksheet) return 0;
    // Even without a count, line 6 (or its rounded credit) can rule out a one-person return.
    const one = number(worksheet, "expense-limit-one-person", "USD/year");
    const count = lines.careQualifyingPersons ?? (low > one ? 2 : Math.max(1, persons.length));
    const cap = count === 1 ? one : number(worksheet, "expense-limit-two-or-more-persons", "USD/year");
    const fees = lines.careNetExpenses ?? decimalSum(...persons.map(netCareExpense));
    const earned = lines.careEarnedIncomeLimit ?? careEarningsBounds(unit, input.workers, count, worksheet).lower;
    if (high >= Math.min(Math.round(fees), cap, earned)) return 0;
  } else if (!lines.careExcludedBenefits) return 0;
  return Math.max(0, (lines.careQualifyingPersons ?? Infinity) - persons.filter(p => netCareExpense(p)).length);
}

function ratings(env: CreditEnvironment, params: Fields, unnamedRecipients = 0, facts?: CareFacts) {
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
  const unpaid: number[] = [];
  for (const child of claimedDependents(env.input)) {
    const person = care?.persons.find(p => p.personId === child.id);
    // At most six at year end. A six-year-old can have been five during this calendar year.
    const ageLimit = number(params, "child-age-maximum-exclusive", "count");
    if (child.age > ageLimit || (person?.orAgeOnJanuary1 ?? 0) >= ageLimit) continue;
    if (person?.residenceTestMet === false) continue;
    const stars = child.laCertifiedCareStars;
    const rate = Object.hasOwn(rates, `stars-${stars}`) ? number(rates, `stars-${stars}`, "multiplier") : 0;
    const possible = stars === undefined ? maximumRate : rate;
    if (care && !person && unnamedRecipients) unnamedRates.push(possible);
    else if (care && (!person || (!soleRecipient && !netCareExpense(person) && !care.excludedDependentCareBenefits))) {
      if (child.age === ageLimit && child.januaryFirstBirthday) continue;
      if (facts?.eligible.some(p => p.personId === child.id)) unpaid.push(possible);
    } else {
      multiple += rate;
      maximum += possible;
    }
  }
  // Only as many unlisted children as there are open slots on the filed form could have received care.
  const highest = unnamedRates.sort((a, b) => b - a).slice(0, unnamedRecipients);
  const places = facts && unpaid.length ? reimbursementPlaces(env, facts) : 0;
  const reimbursed = decimalSum(...unpaid.sort((a, b) => b - a).slice(0, places));
  return { multiple, maximum: maximum + decimalSum(...highest), reimbursed };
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
