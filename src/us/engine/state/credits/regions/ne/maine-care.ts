import { netCareExpense, section21Expenses } from "../../../../federal/care.ts";
import { type Fields, program } from "../../../../federal/parameters.ts";
import { decimalSum } from "../../../../wage-arithmetic.ts";
import { roundProduct, roundShare } from "../../../federal-deduction/rounding.ts";
import { hasForm2441Lines } from "../../form-2441-match.ts";
import { CoverageError, federalLines, number } from "../../shared.ts";
import type { CreditEnvironment, CreditRegistry } from "../../types.ts";
import { northeastCareRange, section21Rate } from "./care.ts";
import { roundedPercentOf } from "./common.ts";

const facts = "https://github.com/yuorme/tax-visualizer/issues/700";
function federalParams({ input, federalData }: CreditEnvironment) {
  if (!federalData)
    throw new CoverageError(
      "federalData",
      `The Maine expense worksheet needs the federal care parameters. See ${facts}.`,
    );
  return program(federalData, "incomeTax", "us-federal-child-dependent-care-credit-v1", input.filingUnit.filingStatus)
    .params;
}

function qualifyingPayments(env: CreditEnvironment, params: Fields) {
  const unit = env.input.filingUnit;
  const care = unit.dependentCare;
  return (
    care?.persons.filter(
      person => section21Expenses({ ...unit, dependentCare: { ...care, persons: [person] } }, params).length,
    ) ?? []
  );
}

// Line 1b rounds each expense share to four places. Lines 2a and 3 round dollars
// in each column separately. An interior split can exceed either endpoint.
export function childCareAward(federal: number, total: number, quality: number, params: Fields) {
  const scale = 10 ** number(params, "expense-share-decimals", "count");
  const rate = number(params, "federal-credit-percent", "percent");
  const qualityRate = rate * number(params, "quality-provider-multiplier", "multiplier");
  const column = (paid: number, percent: number) =>
    roundedPercentOf(roundShare(federal, roundShare(scale, paid, total), scale), percent);
  return column(total - quality, rate) + column(quality, qualityRate);
}
function childCareRange(federal: number, total: number, possibleQuality: number, params: Fields) {
  const scale = 10 ** number(params, "expense-share-decimals", "count");
  const rate = number(params, "federal-credit-percent", "percent");
  const ordinary = roundedPercentOf(federal, rate);
  let maximum = ordinary;
  const inspect = (quality: number) => {
    const award = childCareAward(federal, total, quality, params);
    maximum = Math.max(maximum, award);
  };
  if (possibleQuality <= scale) {
    for (let q = 1; q <= possibleQuality; q++) inspect(q);
  } else {
    // The first whole-dollar payment at each rounded Star 5 share maximizes its regular column.
    for (let share = 0; share <= scale; share++) {
      const first = Math.max(0, Math.ceil(((share - 0.5) * total) / scale));
      if (first > possibleQuality) break;
      inspect(first);
    }
  }
  // Rounded federal columns sum to at least the federal award. On whole-dollar columns the
  // rounded 50% credit covers any loss from moving those dollars out of the 25% column.
  return { minimum: ordinary, maximum };
}

function childCredit(env: CreditEnvironment, params: Fields, refundable: boolean) {
  const [leastFederal, mostFederal] = northeastCareRange(env);
  if (!mostFederal) return { amount: 0 };
  const cap = number(params, "maximum-refund", "USD/year");
  const component = (award: number) => (refundable ? Math.min(cap, award) : Math.max(0, award - cap));
  const unit = env.input.filingUnit;
  const columns = unit.meCareProviderExpenses;
  const care = unit.dependentCare;
  // For a standalone filed credit with no bills, include every possible rounded
  // fraction and half-step (the latter rounds both columns up on line 1b).
  const scale = 10 ** number(params, "expense-share-decimals", "count");
  let total = unit.paScheduleDC
    ? Math.round(decimalSum(...unit.paScheduleDC.qualifyingExpenses))
    : Math.round(federalLines(env.input).additionalLines.careNetExpenses ?? 2 * scale);
  let possibleQuality = total;
  if (care?.persons.length) {
    const age = number(params, "quality-care-age-under", "years");
    const possible = (p: (typeof care.persons)[number]) => {
      if (p.ageAtCare >= age || care.caServiceLocation === "california") return 0;
      if (typeof p.netExpenses === "number") return p.netExpenses;
      return decimalSum(...p.netExpenses.filter(b => !b.qualifiedDcFacility).map(b => b.amountPaid));
    };
    if (care.persons.every(p => !possible(p))) possibleQuality = 0;
    else if (env.federalData) {
      const persons = qualifyingPayments(env, federalParams(env));
      total = Math.round(decimalSum(...persons.map(netCareExpense)));
      possibleQuality = Math.round(decimalSum(...persons.map(possible)));
    }
  }
  const bounds = (federal: number) => {
    if (!federal) return { minimum: 0, maximum: 0 };
    if (!columns) return childCareRange(federal, total, possibleQuality, params);
    const paid = columns.regular + columns.star5;
    const filedNet = federalLines(env.input).additionalLines.careNetExpenses;
    if (
      !paid ||
      (filedNet !== undefined && Math.round(filedNet) !== paid) ||
      (columns.star5 > possibleQuality &&
        (possibleQuality === 0 || (care?.persons.length && env.federalData) || unit.paScheduleDC))
    )
      throw new CoverageError(
        "me-child-dependent-care",
        `Reconcile Maine provider expenses with federal Form 2441 line 2(d). See ${facts}.`,
      );
    const award = childCareAward(federal, paid, columns.star5, params);
    return { minimum: award, maximum: award };
  };
  const least = bounds(leastFederal);
  const most = leastFederal === mostFederal ? least : bounds(mostFederal);
  const lower = component(least.minimum);
  if (lower === component(most.maximum)) return { amount: lower };
  const missingFederal = leastFederal !== mostFederal;
  return {
    amount: lower,
    unresolvedEntitlement: {
      path: missingFederal ? "dependentCare" : "me-child-dependent-care",
      reason: missingFederal
        ? `Enter the allowed Form 2441 credit for the Maine worksheet. See ${facts}.`
        : `The Maine care credit before the tax limit is $${least.minimum} to $${most.maximum}. Enter the Star 5 provider expenses. See ${facts}.`,
    },
  };
}

function unusedAdultExpenses(env: CreditEnvironment, params: Fields) {
  const unit = env.input.filingUnit;
  const lines = federalLines(env.input).additionalLines;
  const columns = unit.meCareProviderExpenses;
  // A recipient with certified Star 5 expenses is a child; adult services can only be in the regular column.
  const count = lines.careQualifyingPersons ?? unit.paScheduleDC?.qualifyingExpenses.length;
  if (columns && (!columns.regular || (columns.star5 > 0 && count === 1))) return 0;
  if (!unit.paScheduleDC && !unit.dependentCare?.persons.length) {
    const basis = lines.careExpenseBasis;
    const net = lines.careNetExpenses ?? (columns && columns.regular + columns.star5);
    if (count === 0 || net === 0) return 0;
    if (net === undefined) {
      if (!hasForm2441Lines(lines)) return 0;
      throw new CoverageError(
        "me-adult-dependent-care",
        `Identify recipients and unused Form 2441 expenses. See ${facts}.`,
      );
    }
    // Filed line 6 is a lower bound on expenses already used on line 3. With the exclusion
    // and person count we can reconstruct line 3 even when earnings reduced the filed basis.
    if (basis >= Math.round(net)) return 0;
    let used = basis ?? 0;
    if (lines.careExcludedBenefits !== undefined && env.federalData) {
      const cap = number(
        federalParams(env),
        count === undefined || count === 1 ? "expense-limit-one-person" : "expense-limit-two-or-more-persons",
        "USD/year",
      );
      used = Math.max(used, cap - lines.careExcludedBenefits);
    }
    return Math.min(
      Math.max(0, Math.round(net) - used),
      columns?.regular ?? Infinity,
      number(
        params,
        count === 1 || (count === 2 && columns?.star5) ? "expense-cap-one" : "expense-cap-two-plus",
        "USD/year",
      ),
    );
  }
  const age = number(params, "minimum-age", "years");
  const couldBeAdult = (p: NonNullable<typeof unit.dependentCare>["persons"][number]) =>
    p.incapableOfSelfCare &&
    (unit.dependents.find(d => d.id === p.personId)?.age ??
      unit.adults.find(a => a.id === p.personId)?.age ??
      p.ageAtCare + 1) >= age;
  if (!unit.paScheduleDC && !unit.dependentCare?.persons.some(p => couldBeAdult(p) && netCareExpense(p) > 0)) return 0;
  const reported = unit.paScheduleDC?.qualifyingExpenses ?? unit.dependentCare?.persons.map(netCareExpense) ?? [];
  const filedBasis = lines.careExpenseBasis;
  // Line 6 cannot exceed line 3. If it already covers every bill, the adult worksheet has no expenses.
  if (unit.paScheduleDC?.receivedFederalCredit !== false && filedBasis >= Math.round(decimalSum(...reported))) return 0;
  const federal = federalParams(env);
  const persons = qualifyingPayments(env, federal);
  const adults = persons.filter(couldBeAdult);
  const legacy = unit.paScheduleDC?.qualifyingExpenses;
  const payments = legacy ?? persons.map(netCareExpense);
  const adultPayments = legacy ?? adults.map(netCareExpense);
  const net = Math.round(decimalSum(...payments));
  const excluded =
    lines.careExcludedBenefits ?? (unit.dependentCare ?? unit.paScheduleDC)?.excludedDependentCareBenefits ?? 0;
  const fedCap = number(
    federal,
    (count ?? payments.length) === 1 ? "expense-limit-one-person" : "expense-limit-two-or-more-persons",
    "USD/year",
  );
  const line3 = unit.paScheduleDC?.receivedFederalCredit === false ? 0 : Math.min(net, Math.max(0, fedCap - excluded));
  return Math.min(
    net - line3,
    columns?.regular ?? Infinity,
    Math.round(decimalSum(...adultPayments)),
    number(params, adultPayments.length === 1 ? "expense-cap-one" : "expense-cap-two-plus", "USD/year"),
  );
}

function adultCredit(env: CreditEnvironment, params: Fields, refundable: boolean) {
  const bills = env.input.filingUnit.meAdultCareExpenses;
  const remaining = bills
    ? Math.min(
        Math.round(decimalSum(...bills)),
        number(params, bills.length === 1 ? "expense-cap-one" : "expense-cap-two-plus", "USD/year"),
      )
    : unusedAdultExpenses(env, params);
  if (!remaining) return { amount: 0 };
  const award = roundedPercentOf(
    roundProduct(remaining, section21Rate(env, federalParams(env))),
    number(params, "federal-applicable-percent-multiplier", "percent"),
  );
  const cap = number(params, "maximum-refund", "USD/year");
  const component = refundable ? Math.min(award, cap) : Math.max(0, award - cap);
  if (bills || !component) return { amount: component };
  return {
    amount: 0,
    unresolvedEntitlement: {
      path: "me-adult-dependent-care",
      reason: `Identify eligible adults and their day-care, hospice or respite bills outside federal Form 2441 line 3 for a Maine credit up to $${award}. See ${facts}.`,
    },
  };
}

export const maineCare: CreditRegistry = {
  "me-child-dependent-care": {
    components: [
      {
        id: "nonrefundable",
        scope: "filing-unit",
        order: 20,
        refundability: () => false,
        calculate: (env, { params }) => childCredit(env, params, false),
      },
      {
        id: "refundable",
        scope: "filing-unit",
        order: 105,
        refundability: () => true,
        calculate: (env, { params }) => childCredit(env, params, true),
      },
    ],
  },
  "me-adult-dependent-care": {
    components: [
      {
        id: "nonrefundable",
        scope: "filing-unit",
        order: 21,
        refundability: () => false,
        calculate: (env, { params }) => adultCredit(env, params, false),
      },
      {
        id: "refundable",
        scope: "filing-unit",
        order: 106,
        refundability: () => true,
        calculate: (env, { params }) => adultCredit(env, params, true),
      },
    ],
  },
};
