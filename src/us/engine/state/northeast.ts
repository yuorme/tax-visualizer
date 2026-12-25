import materiality from "../../../../data/us/materiality.json" with { type: "json" };
import { type FilingUnit, outsideWorkingAgeCoverage, type UsScenario } from "../../contracts/household.ts";
import type { JurisdictionInputs, StateContext, StateTaxBase } from "../../contracts/stages.ts";
import type { CoverageGap, Covered, Jurisdiction } from "../../contracts/values.ts";
import type { JurisdictionData } from "../../data/schema.ts";
import { covered, type Fields, number, rows } from "../federal/parameters.ts";
import { benefitStatements } from "../federal/seniors.ts";
import { decimalSum } from "../wage-arithmetic.ts";
import { netBenefits } from "./base/regions/ne/retirement.ts";
import { roundShare } from "./federal-deduction/rounding.ts";
import { missingPaLocalPension, paPensionTrials } from "./local-income.ts";
import { maxNyInteriorSteps, nyInteriorWithin } from "./ny-tables.ts";

export type PensionKey =
  | "ctPension"
  | "riPension"
  | "mePension"
  | "maPension"
  | "vtPension"
  | "nyPension"
  | "paPension";
const pensionKeys: Partial<Record<Jurisdiction, PensionKey>> = {
  "US-CT": "ctPension",
  "US-RI": "riPension",
  "US-ME": "mePension",
  "US-MA": "maPension",
  "US-VT": "vtPension",
  "US-NY": "nyPension",
  "US-PA": "paPension",
};
// Age is December 31 age. A January 1 birthday at the upper endpoint puts
// the half birthday in the previous year, otherwise we may need actual payments.
export function nyPaymentWindow(a: FilingUnit["adults"][number], age: number) {
  if (a.age < Math.floor(age)) return "none";
  if (a.age > Math.ceil(age) || (a.age === Math.ceil(age) && a.januaryFirstBirthday)) return "all";
  return "partial";
}
function nyPrivatePay(a: FilingUnit["adults"][number]) {
  return decimalSum(a.annualQualifyingPension ?? 0, -(a.nyExemptPension ?? 0), -(a.nyIneligiblePension ?? 0));
}

export function missingNyPayments(u: FilingUnit, inputs: JurisdictionInputs, age?: number, strict = true) {
  return (
    age !== undefined &&
    u.adults.some(
      a =>
        a.annualQualifyingPension &&
        a.nyAfterBirthday === undefined &&
        (a.nyPension === "ordinary" || (!a.nyPension && inputs.ordinaryPrivatePension)) &&
        nyPaymentWindow(a, age) === "partial" &&
        (!strict || nyPrivatePay(a) > 0),
    )
  );
}

function possibleDisability(a: FilingUnit["adults"][number], age?: number) {
  if (
    age === undefined ||
    a.age >= age ||
    (a.nyPension && !["ordinary", "ineligible", "unclassified"].includes(a.nyPension)) ||
    a.nyDisabilityPay === 0 ||
    a.nyDisabilityLine5 !== undefined
  )
    return 0;
  return a.nyDisabilityPay ?? decimalSum(a.annualQualifyingPension ?? 0, -(a.nyExemptPension ?? 0));
}

export function missingNyDisability(u: FilingUnit, age?: number) {
  return u.adults.some(a => possibleDisability(a, age) > 0);
}

export function missingNyOverlap(unit: FilingUnit, age?: number, pensionAge?: number, strict = true) {
  return (
    age !== undefined &&
    unit.adults.some(a => {
      if (!(a.age < age && a.nyPension === "ordinary" && a.nyDisabilityLine5 && a.nyDisabilityOverlap === undefined))
        return false;
      if (!strict) return true;
      const window = pensionAge === undefined ? undefined : nyPaymentWindow(a, pensionAge);
      return window !== "none" && !(window === "partial" && a.nyAfterBirthday === 0) && nyPrivatePay(a) > 0;
    })
  );
}

// Keep IT-201 table pricing independent of narrowed prompt guards so households completed by main never shift.
export function nyUsesTables(u: FilingUnit, inputs: JurisdictionInputs, pensionAge?: number, disabilityAge?: number) {
  return (
    unresolvedPension(u, inputs, "nyPension") ||
    missingNyPayments(u, inputs, pensionAge, false) ||
    missingNyDisability(u, disabilityAge) ||
    missingNyOverlap(u, disabilityAge, pensionAge, false)
  );
}

export function nyBoundedTiming(data: JurisdictionData, unit: FilingUnit, fagi: number) {
  const set = data.incomeTax.base;
  const rule = set.status === "available" && set.programs.find(p => p.program === "ny-resident-base-v2");
  if (!rule) return false;
  const age = number(rule.params, "pension-age", "years");
  const dis = number(rule.params, "disability-age-under", "years");
  const excess = Math.max(0, Math.round(fagi) - number(rule.params, "disability-phaseout", "USD/year"));
  const pay = unit.adults.map(a =>
    a.age < dis && a.nyDisabilityLine5
      ? (a.nyDisabilityPay ?? decimalSum(a.annualQualifyingPension ?? 0, -(a.nyExemptPension ?? 0)))
      : 0,
  );
  const totalPay = decimalSum(...pay);
  const allowed = Math.max(
    0,
    decimalSum(...unit.adults.map(a => (a.age < dis ? Math.round(a.nyDisabilityLine5 ?? 0) : 0)), -excess),
  );
  return unit.adults.some(
    (a, i) =>
      a.annualQualifyingPension &&
      a.nyAfterBirthday === undefined &&
      a.nyDisabilityOverlap !== undefined &&
      (!a.nyPension || a.nyPension === "ordinary") &&
      nyPaymentWindow(a, age) === "partial" &&
      nyPrivatePay(a) > 0 &&
      (a.nyDisabilityOverlap > 0 ||
        (totalPay ? Math.round((allowed * pay[i]) / totalPay) : 0) > (a.nyIneligiblePension ?? 0)),
  );
}

export function unresolvedPension(u: FilingUnit, inputs: JurisdictionInputs, key: PensionKey) {
  return u.adults.some(
    a => a.annualQualifyingPension && (a[key] === "unclassified" || (!a[key] && !inputs.ordinaryPrivatePension)),
  );
}

// A joint "yes" from an older save establishes one eligible person, without identifying which spouse.
export function vermontVeterans(u: FilingUnit) {
  const confirmed = u.adults.filter(a => a.vtVeteran === true).length;
  const unanswered = u.adults.filter(a => a.vtVeteran === undefined).length;
  const minimum = confirmed || Number(!!u.vtVeteran && unanswered > 0);
  return { minimum, maximum: u.vtVeteran === false ? confirmed : confirmed + unanswered };
}

const reasons: Record<string, string> = {
  mePension: "Identify the pension class (#696)",
  "jurisdictionInputs.annualOwnerTax": "Enter the owner’s property tax payment for Schedule PTFC",
  annualPropertyBill: "Enter the final property bill after relief (#794)",
  ctRailroadRemainder: "Enter taxable railroad benefits remaining after CT line 41 (#696)",
  riPartialMonthMember: "Confirm whether a listed dependent shared your home for part of a month (#794)",
  paLocalTaxablePension: "Enter locally taxable retirement pay after Philadelphia exclusions (#696)",
  nyDisabilityOverlap: "Enter the IT-221 exclusion also eligible for line 29 (#696)",
  nyDisabilityLine5: "Enter IT-221 line 5 or zero if ineligible and identify federal disability pay (#696)",
  nyAfterBirthday: "Enter qualifying payments received after the NY half birthday (#696)",
};

export function riMultipleResidents(u: FilingUnit, launch = false) {
  if (u.adults.length > 1 || u.riAdditionalMember || u.dependents.some(d => d.monthsInHome > 0)) return true;
  // Zero whole months can mean either no residence or a stay of a few weeks.
  if (u.dependents.length && u.riPartialMonthMember !== false) return u.riPartialMonthMember;
  return u.riAdditionalMember ?? (launch ? false : undefined);
}

export function riLandEquivalent(u: FilingUnit, p: Fields) {
  return u.riLandRent ? roundShare(u.riLandRent, number(p, "rent-tax-equivalent", "percent"), 100) : 0;
}

type NortheastInputs = JurisdictionInputs & { paWorkers?: StateContext["workers"] };

// Schedule 1S applies separately to each recipient. Military and railroad both
// give the full deduction. Keep the common (ordinary) answer first.
function mainePensionVariants(common: JurisdictionInputs, u: FilingUnit) {
  const variants = [common];
  for (const [i, adult] of u.adults.entries()) {
    if (!adult.annualQualifyingPension || adult.mePension) continue;
    for (const v of variants.slice()) {
      for (const kind of ["ineligible", "military"] as const) {
        const mainePensions = u.adults.map((_, n) => (n === i ? kind : (v.mainePensions?.[n] ?? "ordinary")));
        variants.push({ ...v, mainePensions });
      }
    }
  }
  return variants;
}

type MaineTrial = NonNullable<JurisdictionInputs["maineTrial"]>;

// Federal standard and sales-tax elections ignore the Maine payment. On the income-tax
// route, repaying more benefits can only reduce preliminary Maine tax. Within one federal
// row and one Schedule 2 deduction, each final total (and their minimum) is monotone.
// Include every route and provider trial, even ones that lose at both ends.
function* maineRepayments(j: JurisdictionInputs, limit: number, split: boolean) {
  if (!limit) {
    yield j;
    return;
  }
  const providers: MaineTrial["providers"] = new Map();
  function* price(cents: number, minimum: boolean, pension?: number) {
    const trial: MaineTrial = { cents, minimum, pension, rows: [], providers };
    yield { ...j, maineTrial: trial };
    return trial;
  }
  const first = yield* price(0, true);
  const last = yield* price(limit, false);
  const ranges = [{ left: first, right: last }];
  for (let range = ranges.pop(); range; range = ranges.pop()) {
    const { left, right } = range;
    if (left.rows.join() === right.rows.join()) continue;
    if (split && (left.cents === right.cents || left.fairness === right.fairness)) {
      // With both fairness credits fixed only the combined P8 matters. Moving
      // one cent between recipients or adding one changes it by at most $1.
      // All intermediate dollars are attainable, even at the shared Box 5 floor.
      if (left.pension === undefined || right.pension === undefined || right.pension - left.pension <= 1) continue;
      const middle = yield* price(left.cents, false, Math.floor((left.pension + right.pension) / 2));
      ranges.push({ left, right: middle }, { left: middle, right });
      continue;
    }
    if (!split && right.cents - left.cents <= 1) continue;
    // Each interval needs the smallest deduction at its start and the largest
    // at its end. Only a single recipient can reuse the same midpoint for both.
    const mid = Math.floor((left.cents + right.cents) / 2);
    const end = yield* price(mid, false);
    const start = split ? yield* price(mid + 1, true) : end;
    ranges.push({ left, right: end }, { left: start, right });
  }
}

function priceMaine<T>(
  variants: JurisdictionInputs[],
  benefits: ReturnType<typeof netBenefits> | undefined,
  claims: string[],
  gross: boolean,
  price: (j: JurisdictionInputs) => Covered<T>,
  score: (v: T) => number,
): Covered<T> {
  let baseline: Covered<T> | undefined;
  let low = Infinity;
  let high = -Infinity;
  let providerGap: CoverageGap | undefined;
  const split = benefits?.recipients.filter(r => r.room > 0).length === 2;
  for (const variant of variants) {
    for (const j of maineRepayments(variant, benefits?.repayment ?? 0, split)) {
      let minimumChange = 0;
      let maximumChange = 0;
      // The filed refund and offset may both report the same net change. Household
      // trials include Schedule A, so even an intermediate split can raise tax.
      function observeMaineCare(minimum: number, maximum: number, gap: CoverageGap) {
        minimumChange = Math.min(minimumChange, minimum);
        maximumChange = Math.max(maximumChange, maximum);
        providerGap = gap;
      }
      const result = price({ ...j, observeMaineCare });
      if (result.status === "incomplete") return result;
      baseline ??= result;
      const total =
        score(result.value) + (gross && j.annualOwnerTax.status === "available" ? j.annualOwnerTax.value : 0);
      low = Math.min(low, decimalSum(total, minimumChange));
      high = Math.max(high, decimalSum(total, maximumChange));
      if (decimalSum(high, -low) <= materiality.annualTaxUsd) continue;
      const gaps = claims.map(path => ({
        path,
        reason: reasons[path] ?? `Confirm ${path} for the state return (#794)`,
      }));
      if (providerGap) gaps.push(providerGap);
      return { status: "incomplete", gaps };
    }
  }
  return baseline ?? price(variants[0]);
}

// Keep the actual wage bases for Schedule SP trials, including standalone filed returns.
export function withPaWorkers(inputs: JurisdictionInputs, workers: StateContext["workers"]): NortheastInputs {
  return { ...inputs, paWorkers: workers };
}

// Higher net benefits reduce all three refundable claims and Maine's pension deduction.
// Reprice the complete election at both ends, including the cash property bill outside its score.
// A filed credit calculation holds its supplied AGI, schedule and any net bill fixed.
export function priceNortheast<T>(
  data: JurisdictionData,
  u: FilingUnit,
  tenure: UsScenario["tenure"],
  subsidy: UsScenario["housingSubsidyStatus"],
  inputs: NortheastInputs,
  price: (j: JurisdictionInputs) => Covered<T>,
  score: (v: T) => number,
  household?: UsScenario,
  nyAge?: number,
  disabilityAge?: number,
  nyBase?: (v: T) => StateTaxBase,
): Covered<T> {
  const code = data.jurisdiction;
  const key = pensionKeys[code];
  if (!key || inputs.northeastClaimBound) return price(inputs);
  const pension = unresolvedPension(u, inputs, key);
  const payments = missingNyPayments(u, inputs, nyAge);
  const disability = missingNyDisability(u, disabilityAge);
  const overlap = missingNyOverlap(u, disabilityAge, nyAge);
  const local = code === "US-PA" && missingPaLocalPension(u, inputs);
  const bill = inputs.annualOwnerTax;
  const ctRi = code === "US-CT" || code === "US-RI";
  const gross =
    tenure === "owner" &&
    (household
      ? household.home === code &&
        household.homeOverrides?.propertyReliefAlreadyIncluded === false &&
        inputs.propertyReliefAlreadyIncluded
      : ctRi && !inputs.propertyReliefAlreadyIncluded) &&
    bill.status === "available" &&
    bill.origin === "User-entered" &&
    bill.value > 0;
  const claims: string[] = [];
  const personal = !inputs.northeastLaunchClaims;
  if (code !== "US-PA" && code !== "US-NY" && benefitStatements(u).some(b => b.nontaxable === undefined))
    claims.push("nontaxable");

  const benefitBounds = (code === "US-CT" || code === "US-RI") && claims.includes("nontaxable");
  if (
    code === "US-CT" &&
    u.ctRailroadRemainder === undefined &&
    u.adults.some(a => a.railroadEquivalentBenefits?.taxable) &&
    u.adults.some(a => a.socialSecurityBenefits?.taxable)
  )
    claims.push("ctRailroadRemainder");
  if (
    code === "US-RI" &&
    u.riPropertyClaim !== "ineligible" &&
    (u.riPropertyClaim || u.adults.some(a => outsideWorkingAgeCoverage(a) || a.socialSecurityBenefits?.gross))
  ) {
    if (personal && !u.riPropertyClaim) claims.push("riPropertyClaim");
    if (personal && u.riAdditionalIncome === undefined) claims.push("riAdditionalIncome");
    if (riMultipleResidents(u, inputs.northeastLaunchClaims) === undefined) {
      if (personal && u.riAdditionalMember === undefined) claims.push("riAdditionalMember");
      if (u.dependents.length && u.riPartialMonthMember === undefined) claims.push("riPartialMonthMember");
    }
    if (personal && tenure === "renter" && u.riEligibleRent === undefined) claims.push("riEligibleRent");
  }
  if (code === "US-ME") {
    // Vary the cash payment together with veteran status and taxable benefits on filed lines.
    if (!household && tenure === "owner" && bill.status === "missing" && u.meEligiblePropertyTax !== 0)
      claims.push("jurisdictionInputs.annualOwnerTax");
    const noOwnerPayment =
      tenure === "owner" &&
      !u.meDeferredTax &&
      (u.meEligiblePropertyTax === 0 || (bill.status === "available" && bill.value === 0));
    if (personal && !noOwnerPayment && u.meDisabledVeteran === undefined) claims.push("meDisabledVeteran");
  }
  if (code === "US-VT") {
    if (tenure === "renter" && personal && subsidy !== "subsidized" && subsidy !== "unsubsidized")
      claims.push("housingSubsidyStatus");
    const veterans = vermontVeterans(u);
    if (personal && veterans.minimum !== veterans.maximum) claims.push("vtVeteran");
  }
  if (code === "US-MA") {
    if (tenure === "owner" && !inputs.seniorLaunchParcel) {
      if (u.maWaterSewer === undefined) claims.push("maWaterSewer");
      if (u.maAssessedValue === undefined) claims.push("maAssessedValue");
    }
    if (tenure === "renter" && personal && u.maTaxableRental === undefined) claims.push("maTaxableRental");
    if (personal && u.maAdditionalIncome === undefined) claims.push("maAdditionalIncome");
  }
  const nyTrial = code === "US-NY" && (pension || payments || disability || overlap);
  const nyTables = code === "US-NY" && nyUsesTables(u, inputs, nyAge, disabilityAge);
  const common: JurisdictionInputs = {
    ...inputs,
    ...((nyTrial || nyTables) && { nyPensionTrial: true as const }),
    northeastClaimBound: "common",
    ...(pension && { ordinaryPrivatePension: true }),
  };
  if (code === "US-ME") {
    // A standalone credit already has a filed liability, including the pension worksheet.
    if (pension && household) claims.unshift(key);
    if (gross) claims.push("annualPropertyBill");
    if (!claims.length) return price(common);
    const benefits = household && claims.includes("nontaxable") ? netBenefits({ data, filingUnit: u }) : undefined;
    const variants = household && pension ? mainePensionVariants(common, u) : [common];
    if (!household || claims.includes("meDisabledVeteran"))
      variants.push(...variants.map(v => ({ ...v, northeastClaimBound: "maximum" as const })));
    if (gross && bill.status === "available") {
      const zero = { ...bill, value: 0 };
      variants.push(...variants.map(v => ({ ...v, annualOwnerTax: zero })));
    }
    return priceMaine(variants, benefits, claims, gross, price, score);
  }
  const baseline = price(common);
  if (
    baseline.status === "incomplete" ||
    (!pension && !payments && !disability && !overlap && !local && !gross && !claims.length)
  )
    return baseline;
  const variants: JurisdictionInputs[] = [common];
  if (pension || payments || disability || overlap) {
    const bounds = nyTrial ? { ...inputs, nyPensionTrial: true as const } : inputs;
    variants.push({ ...bounds, northeastPensionBound: "exempt", northeastClaimBound: "common" });
    if (code === "US-CT" || code === "US-RI" || code === "US-NY" || code === "US-PA")
      variants.push({ ...bounds, northeastPensionBound: "taxable", northeastClaimBound: "common" });
  }
  if (code === "US-PA" && pension && inputs.paWorkers) {
    const workers = inputs.paWorkers;
    const trials = covered(() => paPensionTrials({ data, filingUnit: u, workers, jurisdictionInputs: inputs }));
    if (trials.status === "incomplete") return trials;
    variants.push(...trials.value);
  }
  if (local) variants.push(...variants.map(v => ({ ...v, paExcludeLocalPension: true })));
  // A small PA-1000 range can combine with a pension or bill difference.
  if (claims.length || (code === "US-PA" && (pension || local || gross)))
    variants.push(
      ...variants.flatMap(v => [
        { ...v, northeastClaimBound: "minimum" as const },
        { ...v, northeastClaimBound: "maximum" as const },
      ]),
    );
  // Net-benefit allocation can change Schedule M in the opposite direction to RI-1040H.
  if (benefitBounds)
    variants.push(
      ...variants.flatMap(v => [
        { ...v, northeastBenefitBound: "low" as const },
        { ...v, northeastBenefitBound: "high" as const },
      ]),
    );
  const total = (v: T, j: JurisdictionInputs) =>
    score(v) + (gross && j.annualOwnerTax.status === "available" ? j.annualOwnerTax.value : 0);
  let low = total(baseline.value, common),
    high = low;
  const endpoints: StateTaxBase[] = [];
  let stepOverflow = false;
  const incomplete = (): Covered<T> => {
    const paths = [
      ...(pension ? [key] : []),
      ...(payments ? ["nyAfterBirthday"] : []),
      ...(disability ? ["nyDisabilityLine5"] : []),
      ...(overlap ? ["nyDisabilityOverlap"] : []),
      ...(local ? ["paLocalTaxablePension"] : []),
      ...(gross ? ["annualPropertyBill"] : []),
      ...claims,
    ];
    return {
      status: "incomplete",
      gaps: paths.map(path => ({
        path,
        reason:
          reasons[path] ??
          (path === key ? "Identify the pension class (#696)" : `Confirm ${path} for the state return (#794)`),
      })),
    };
  };
  function* alternatives(): Generator<JurisdictionInputs> {
    yield* variants.slice(1);
    if (nyTrial && endpoints.length === 2) {
      const fagi = decimalSum(endpoints[0].adjustedGrossIncome, endpoints[0].subtractions);
      const limit = nyBoundedTiming(data, u, fagi) ? maxNyInteriorSteps : Infinity;
      const steps = nyInteriorWithin(data, endpoints[0], endpoints[1], !!u.dependentCare, limit);
      if (!steps) {
        stepOverflow = true;
        return;
      }
      for (const nyTrialSubtraction of steps) yield { ...common, nyTrialSubtraction };
    }
    if (!gross || bill.status !== "available") return;
    // Line 2 fixes a minimum direct payment. Test the endpoints first, then
    // intermediate dollars where a credit cap or a federal table row can turn.
    let floor = 0;
    if (
      code === "US-RI" &&
      u.riEligibleTax &&
      u.riPropertyClaim !== "ineligible" &&
      data.housingCredits.status === "available"
    ) {
      const rule = data.housingCredits.programs.find(p => p.program === "ri-1040h-v1");
      if (rule) floor = Math.max(0, decimalSum(u.riEligibleTax, -riLandEquivalent(u, rule.params)));
    }
    for (let value = floor; value < bill.value; value++) {
      for (const v of variants) yield { ...v, annualOwnerTax: { ...bill, value } };
      if (!ctRi || !household) break;
    }
  }
  for (const j of alternatives()) {
    const result = price(j);
    if (result.status === "incomplete") return result;
    if (nyTrial && nyBase && j.northeastPensionBound) endpoints.push(nyBase(result.value));
    const value = total(result.value, j);
    low = Math.min(low, value);
    high = Math.max(high, value);
    if (decimalSum(high, -low) > materiality.annualTaxUsd) return incomplete();
  }
  if (stepOverflow) return incomplete();
  return baseline;
}

// New applications filed this year. Owners receive a reduction on the bill;
// renters receive a separate payment based on the preceding year's expenses.
export function ctRelief(p: Fields, unit: FilingUnit, income: number, bill?: number) {
  if (!unit.adults.some(a => a.age - 1 >= number(p, "minimum-age", "years"))) return 0;
  const band = rows(p["bands-through"], "bands-through").find(r => income <= number(r, "income-through", "USD/year"));
  if (!band) return 0;
  const prefix = unit.adults.length > 1 ? "married" : "unmarried";
  const award =
    bill === undefined
      ? (number(p, "launch-rent", "USD/year") * number(p, "qualifying-rent-utilities-percent", "percent") -
          income * number(p, "income-share", "percent")) /
        100
      : (bill * number(band, `${prefix}-tax-percent`, "percent")) / 100;
  return Math.min(
    bill ?? Infinity,
    number(band, `${prefix}-maximum`, "USD/year"),
    Math.max(award, number(band, `${prefix}-minimum`, "USD/year")),
  );
}
