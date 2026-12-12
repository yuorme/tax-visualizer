import { form2441, netCareExpense, section21Persons } from "../../../../federal/care.ts";
import { type Fields, program } from "../../../../federal/parameters.ts";
import { roundProduct } from "../../../federal-deduction/rounding.ts";
import { federalCareLine } from "../../form-2441-match.ts";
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

function unreducedChildCredit(env: CreditEnvironment) {
  const { input, federalData } = env;
  const unit = input.filingUnit;
  if (federalData && unit.dependentCare) {
    const federal = federalLines(input);
    const params = program(
      federalData,
      "incomeTax",
      "us-federal-child-dependent-care-credit-v1",
      unit.filingStatus,
    ).params;
    const persons = section21Persons(unit, params) ?? [];
    const children = claimedDependents(input);
    const eligible = persons.filter(
      p =>
        p.ageAtCare < number(params, "qualifying-child-age-exclusive", "years") &&
        children.some(child => child.id === p.personId),
    );
    if (eligible.length !== persons.length)
      return (
        form2441(
          unit,
          input.workers,
          federal.adjustedGrossIncome,
          federal.taxBeforeCredits,
          federalData,
          eligible.map(netCareExpense),
        )?.careTentativeCredit ?? 0
      );
  }
  return federalCareLine(env, "careTentativeCredit", 669);
}

function ordinary(env: CreditEnvironment, params: Fields, refundable: boolean) {
  if (refundable) return { amount: roundProduct(unreducedChildCredit(env), percentage(params, "refundable-percent")) };
  if (env.input.filingUnit.paScheduleDC?.receivedFederalCredit === false) return { amount: 0 };
  const income = Math.round(federalLines(env.input).adjustedGrossIncome);
  const percent = percentage(
    params,
    income <= number(params, "middle-agi-through", "USD/year") ? "middle-percent" : "upper-percent",
  );
  const credit = roundProduct(federalCareLine(env, "dependentCareCredit", 669), percent);
  return {
    amount:
      income > number(params, "upper-agi-through", "USD/year")
        ? Math.min(credit, number(params, "highest-income-maximum", "USD/year"))
        : credit,
  };
}

function workforce(env: CreditEnvironment, params: Fields, refundable: boolean) {
  const base = requiredCredit(env.entitlements, "la-dependent-care-v1");
  if (!base) return { amount: 0 };
  const rates = group(params["stars-to-multiplier"], "stars-to-multiplier");
  const maximumRate = Math.max(...Object.keys(rates).map(key => number(rates, key, "multiplier")));
  const care = env.input.filingUnit.dependentCare;
  let multiple = 0;
  let unknown = 0;
  for (const child of claimedDependents(env.input)) {
    const person = care?.persons.find(p => p.personId === child.id);
    // At most six at year end. A six-year-old can have been five during this calendar year.
    const ageLimit = number(params, "child-age-maximum-exclusive", "count");
    if (child.age > ageLimit || (person?.orAgeOnJanuary1 ?? 0) >= ageLimit) continue;
    if (
      care &&
      (!person || person.residenceTestMet === false || (!netCareExpense(person) && !care.excludedDependentCareBenefits))
    )
      continue;
    const stars = child.laCertifiedCareStars;
    if (stars === undefined) unknown++;
    else if (Object.hasOwn(rates, `stars-${stars}`)) multiple += number(rates, `stars-${stars}`, "multiplier");
  }
  const amount = roundProduct(base, multiple);
  if (unknown) {
    const room = refundable
      ? Infinity
      : Math.max(0, env.input.schedule.taxBeforeCredits - requiredCredit(env.applied, "la-dependent-care-v1"));
    const maximum = roundProduct(base, multiple + unknown * maximumRate);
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
