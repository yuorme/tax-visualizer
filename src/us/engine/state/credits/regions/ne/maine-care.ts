import materiality from "../../../../../../../data/us/materiality.json" with { type: "json" };
import type { FilingUnit } from "../../../../../contracts/household.ts";
import { netCareExpense, section21Persons } from "../../../../federal/care.ts";
import { type Fields, program } from "../../../../federal/parameters.ts";
import { decimalSum } from "../../../../wage-arithmetic.ts";
import { roundProduct, roundShare } from "../../../federal-deduction/rounding.ts";
import { hasForm2441Lines } from "../../form-2441-match.ts";
import { CoverageError, federalLines, itemizationCredit, number } from "../../shared.ts";
import type { CreditDefinition, CreditEnvironment, CreditRegistry } from "../../types.ts";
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

/** Worksheet line 1 uses qualifying Form 2441 payments before the federal expense ceiling. */
export function maineProviderLimits(unit: FilingUnit, federal: Fields, params: Fields) {
  const persons = section21Persons(unit, federal) ?? [];
  const total = Math.round(decimalSum(...(unit.paScheduleDC?.qualifyingExpenses ?? persons.map(netCareExpense))));
  const possibleQuality = unit.paScheduleDC
    ? total
    : Math.round(decimalSum(...persons.map(qualityPayment(unit, params))));
  return { total, possibleQuality };
}

function qualityPayment(unit: FilingUnit, params: Fields) {
  const age = number(params, "quality-care-age-under", "years");
  return (p: NonNullable<FilingUnit["dependentCare"]>["persons"][number]) => {
    if (p.ageAtCare >= age || unit.dependentCare?.caServiceLocation === "california") return 0;
    if (typeof p.netExpenses === "number") return p.netExpenses;
    return decimalSum(...p.netExpenses.filter(b => !b.qualifiedDcFacility).map(b => b.amountPaid));
  };
}

// Line 1b rounds each expense share to four places. Lines 2a and 3 round dollars
// in each column separately. An interior split can exceed either endpoint.
function childCareColumns(federal: number, total: number, params: Fields) {
  const scale = 10 ** number(params, "expense-share-decimals", "count");
  const rate = number(params, "federal-credit-percent", "percent");
  const qualityRate = rate * number(params, "quality-provider-multiplier", "multiplier");
  const column = (paid: number, percent: number) =>
    roundedPercentOf(roundShare(federal, roundShare(scale, paid, total), scale), percent);
  return (quality: number) => [column(total - quality, rate), column(quality, qualityRate)] as const;
}

export function childCareAward(federal: number, total: number, quality: number, params: Fields) {
  const [regular, star5] = childCareColumns(federal, total, params)(quality);
  return regular + star5;
}
/**
 * The largest childCareAward over Star 5 payments quality(0) <= quality(1) <= ... <= quality(last). Each column
 * rounds a nondecreasing function of its own payment, so over indexes i..j the award is at most the regular column
 * at quality(i) plus the Star 5 column at quality(j). Ranges whose bound cannot beat the maximum are skipped (#734);
 * the maximum is the same as inspecting every payment.
 */
function largestAward(
  federal: number,
  total: number,
  last: number,
  quality: (index: number) => number,
  maximum: number,
  params: Fields,
) {
  const scale = 10 ** number(params, "expense-share-decimals", "count");
  const rate = number(params, "federal-credit-percent", "percent");
  const qualityRate = rate * number(params, "quality-provider-multiplier", "multiplier");
  const column = (paid: number, percent: number) =>
    roundedPercentOf(roundShare(federal, roundShare(scale, paid, total), scale), percent);
  // Search the higher half first: the Star 5 column has the larger rate, so its maximum tends to sit there.
  const ranges: [number, number][] = [[0, last]];
  for (let range = ranges.pop(); range; range = ranges.pop()) {
    const [low, high] = range;
    const bound = column(total - quality(low), rate) + column(quality(high), qualityRate);
    if (bound <= maximum) continue;
    if (low === high) maximum = bound;
    else {
      const middle = Math.floor((low + high) / 2);
      ranges.push([low, middle], [middle + 1, high]);
    }
  }
  return maximum;
}

// A visitor gets the regular award directly. Keep the provider control hidden
// for tiny bills even after allowing both columns to round up independently.
export function smallMaineCareCredit(federal: number, params: Fields) {
  const rate = number(params, "federal-credit-percent", "percent");
  const qualityRate = rate * number(params, "quality-provider-multiplier", "multiplier");
  const scale = 10 ** number(params, "expense-share-decimals", "count");
  // Line 1b shares sum to at most 1 + 1/scale. Allow one dollar across
  // the two rounded federal columns and another across the two awards.
  const upper = ((federal * (1 + 1 / scale) + 1) * qualityRate) / 100 + 1;
  return upper - roundedPercentOf(federal, rate) <= materiality.annualTaxUsd;
}

export function childCareRange(federal: number, total: number, possibleQuality: number, params: Fields) {
  const scale = 10 ** number(params, "expense-share-decimals", "count");
  const rate = number(params, "federal-credit-percent", "percent");
  const ordinary = roundedPercentOf(federal, rate);
  let maximum = ordinary;
  const inspect = (quality: number) => {
    const award = childCareAward(federal, total, quality, params);
    maximum = Math.max(maximum, award);
  };
  // Every column below is defined for these payments, so skipping one cannot skip a coverage error.
  const bounded = Number.isSafeInteger(total) && total > 0 && federal > 0 && Number.isFinite(federal);
  if (possibleQuality <= scale) {
    if (bounded && Number.isSafeInteger(possibleQuality) && possibleQuality >= 1 && possibleQuality <= total)
      maximum = largestAward(federal, total, possibleQuality - 1, i => i + 1, maximum, params);
    else for (let q = 1; q <= possibleQuality; q++) inspect(q);
  } else {
    // The first whole-dollar payment at each rounded Star 5 share maximizes its regular column.
    const first = (share: number) => Math.max(0, Math.ceil(((share - 0.5) * total) / scale));
    if (bounded) {
      // first() never decreases, so the shares inspected are 0 through the last one within possibleQuality.
      let last = scale;
      while (last >= 0 && first(last) > possibleQuality) last--;
      if (last >= 0) maximum = largestAward(federal, total, last, first, maximum, params);
    } else
      for (let share = 0; share <= scale; share++) {
        if (first(share) > possibleQuality) break;
        inspect(first(share));
      }
  }
  // Rounded federal columns sum to at least the federal award. On whole-dollar columns the
  // rounded 50% credit covers any loss from moving those dollars out of the 25% column.
  return { minimum: ordinary, maximum };
}

interface ProviderTrial {
  star5: number;
  through: number;
  maximum: number;
}

function childCredit(env: CreditEnvironment, params: Fields, refundable: boolean, trial?: ProviderTrial) {
  const [leastFederal, mostFederal] = northeastCareRange(env);
  if (!mostFederal) return { amount: 0 };
  const cap = number(params, "maximum-refund", "USD/year");
  const component = (award: number) => (refundable ? Math.min(cap, award) : Math.max(0, award - cap));
  const unit = env.input.filingUnit;
  let columns = unit.meCareProviderExpenses;
  const care = unit.dependentCare;
  // For a standalone filed credit with no bills, include every possible rounded
  // fraction and half-step (the latter rounds both columns up on line 1b).
  const scale = 10 ** number(params, "expense-share-decimals", "count");
  let total = unit.paScheduleDC
    ? Math.round(decimalSum(...unit.paScheduleDC.qualifyingExpenses))
    : Math.round(federalLines(env.input).additionalLines.careNetExpenses ?? 2 * scale);
  let possibleQuality = total;
  if (care?.persons.length) {
    if (env.federalData) ({ total, possibleQuality } = maineProviderLimits(unit, federalParams(env), params));
    else if (!care.persons.some(qualityPayment(unit, params))) possibleQuality = 0;
  }
  if (!columns && env.input.jurisdictionInputs.visitorDefaults?.has("me-child-dependent-care"))
    columns = { regular: total, star5: 0 };
  if (trial && !columns && leastFederal === mostFederal && Number.isSafeInteger(possibleQuality) && total > 0) {
    const columnsAt = childCareColumns(leastFederal, total, params);
    const [regular, quality] = columnsAt(trial.star5);
    trial.maximum = possibleQuality;
    // Across all candidates and both passes, skip only payments with identical
    // rounded columns. Regular decreases and Star 5 increases, so equality
    // at both ends proves equality throughout this interval.
    let low = trial.star5;
    let high = Math.min(trial.through, possibleQuality);
    while (low < high) {
      const mid = low + Math.ceil((high - low) / 2);
      const [a, b] = columnsAt(mid);
      if (a === regular && b === quality) low = mid;
      else high = mid - 1;
    }
    trial.through = low;
    return {
      amount: component(regular + quality),
      assumption: "Maine assumes regular care when the provider split cannot materially change yearly tax.",
    };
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
  const unresolvedEntitlement = {
    path: missingFederal ? "dependentCare" : "me-child-dependent-care",
    reason: missingFederal
      ? `Enter the allowed Form 2441 credit for the Maine worksheet. See ${facts}.`
      : `The Maine care credit before the tax limit is $${least.minimum} to $${most.maximum}. Enter the Star 5 provider expenses. See ${facts}.`,
  };
  // With filed line 2(d) and a fixed federal award, only the provider split
  // varies. Measure the refund and usable offset together. Household returns
  // instead replay both deduction passes, including the federal SALT effect.
  if (
    !missingFederal &&
    env.input.federalCareSource !== "household" &&
    federalLines(env.input).additionalLines.careNetExpenses !== undefined
  ) {
    // The adult refund is fixed. Once both offsets exhaust the tax, any further
    // child offset just displaces the adult offset without changing net tax.
    const adult =
      unit.meAdultCareExpenses &&
      itemizationCredit(env.input.data.incomeTax.credits, "me-adult-dependent-care", env.input.base.filingStatus);
    const adultOffset = adult ? adultCredit(env, adult.params, false).amount : 0;
    const available = Math.max(0, decimalSum(env.input.schedule.taxBeforeCredits, -adultOffset));
    const limit = decimalSum(cap, available);
    const spread = decimalSum(Math.min(most.maximum, limit), -Math.min(least.minimum, limit));
    if (spread <= materiality.annualTaxUsd) {
      if (spread) env.input.jurisdictionInputs.observeMaineCare?.(-spread, 0, unresolvedEntitlement);
      return {
        amount: lower,
        assumption: "Maine assumes regular care when the provider split cannot materially change yearly tax.",
      };
    }
  }
  return { amount: lower, unresolvedEntitlement };
}

function unusedAdultExpenses(env: CreditEnvironment, params: Fields) {
  const unit = env.input.filingUnit;
  const lines = federalLines(env.input).additionalLines;
  const columns = unit.meCareProviderExpenses;
  if (unit.dependentCare?.persons.length) {
    // Section 5218-A includes services outside the federal claim even when every federal bill was used.
    const minimumAge = number(params, "minimum-age", "years");
    const couldQualify = (p: NonNullable<typeof unit.dependentCare>["persons"][number]) => {
      const recipient = [...unit.dependents, ...unit.adults].find(member => member.id === p.personId);
      return p.incapableOfSelfCare && p.residenceTestMet !== false && (recipient?.age ?? p.ageAtCare + 1) >= minimumAge;
    };
    if (!unit.dependentCare.persons.some(couldQualify)) return 0;
    if (!env.federalData)
      throw new CoverageError(
        "me-adult-dependent-care",
        `Confirm the eligible adults and separate Maine expenses. See ${facts}.`,
      );
    const qualified = section21Persons(unit, federalParams(env))?.filter(couldQualify);
    return qualified?.length
      ? number(params, qualified.length === 1 ? "expense-cap-one" : "expense-cap-two-plus", "USD/year")
      : 0;
  }
  // A recipient with certified Star 5 expenses is a child; adult services can only be in the regular column.
  const count = lines.careQualifyingPersons ?? unit.paScheduleDC?.qualifyingExpenses.length;
  if (columns && (!columns.regular || (columns.star5 > 0 && count === 1))) return 0;
  if (!unit.paScheduleDC) {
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
  const legacy = unit.paScheduleDC;
  const net = Math.round(decimalSum(...legacy.qualifyingExpenses));
  if (legacy.receivedFederalCredit && lines.careExpenseBasis >= net) return 0;
  const excluded = lines.careExcludedBenefits ?? legacy.excludedDependentCareBenefits ?? 0;
  const fedCap = number(
    federalParams(env),
    count === 1 ? "expense-limit-one-person" : "expense-limit-two-or-more-persons",
    "USD/year",
  );
  const line3 = legacy.receivedFederalCredit ? Math.min(net, Math.max(0, fedCap - excluded)) : 0;
  return Math.min(
    net - line3,
    columns?.regular ?? Infinity,
    number(params, legacy.qualifyingExpenses.length === 1 ? "expense-cap-one" : "expense-cap-two-plus", "USD/year"),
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

function maineChildCare(trial?: ProviderTrial): CreditDefinition {
  return {
    components: [
      {
        id: "nonrefundable",
        scope: "filing-unit",
        order: 20,
        refundability: () => false,
        calculate: (env, { params }) => childCredit(env, params, false, trial),
      },
      {
        id: "refundable",
        scope: "filing-unit",
        order: 105,
        refundability: () => true,
        calculate: (env, { params }) => childCredit(env, params, true, trial),
      },
    ],
  };
}

/** Try the two extreme payments first. Stop as soon as the caller observes a material spread. */
export function* maineProviderTrials() {
  const trial: ProviderTrial = { star5: 0, through: Infinity, maximum: 0 };
  yield maineChildCare(trial);
  const last = trial.maximum;
  const next = trial.through + 1;
  if (next > last) return;
  yield maineChildCare({ star5: last, through: last, maximum: last });
  for (let star5 = next; star5 < last; star5 = trial.through + 1) {
    trial.star5 = star5;
    trial.through = last - 1;
    yield maineChildCare(trial);
  }
}

export const maineCare: CreditRegistry = {
  "me-child-dependent-care": maineChildCare(),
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
