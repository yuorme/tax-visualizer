import materiality from "../../../../../data/us/materiality.json" with { type: "json" };
import { type FilingUnit, outsideWorkingAgeCoverage } from "../../../contracts/household.ts";
import type { JurisdictionInputs } from "../../../contracts/stages.ts";
import type { CoverageGap, Covered } from "../../../contracts/values.ts";
import type { JurisdictionData } from "../../../data/schema.ts";
import { number } from "../../federal/parameters.ts";
import { westPensionType } from "../base/regions/w/retirement.ts";
import { oregonLocalGap } from "../credits/regions/w/oregon-local.ts";

const claims = new Set([
  "hiDisability",
  "caSeniorHead",
  "caRenterEligible",
  "orMedical",
  "orSevereDisability",
  "orPriorService",
  "orNetBenefits",
  "orRetirementHouseholdIncome",
]);

// Ordinary Oregon owners have no assessor exemption in the wage model. The working-age
// launch examples assume no CA homeowners claim. Personal CA owners can qualify at any age,
// and the Proposition 19 test applies independently of the income-tax age boxes.
export function westGrossBill(data: JurisdictionData, unit: FilingUnit, inputs: JurisdictionInputs) {
  const bill = inputs.annualOwnerTax;
  if (
    bill.status !== "available" ||
    bill.origin !== "User-entered" ||
    inputs.propertyReliefAlreadyIncluded ||
    bill.value <= 0
  )
    return;
  if (unit.adults.some(outsideWorkingAgeCoverage)) return bill;
  if (data.jurisdiction === "US-OR") return unit.adults.some(a => a.orSevereDisability) ? bill : undefined;
  if (!inputs.westLaunchClaims) return bill;
  if (data.jurisdiction === "US-HI") {
    // The ordinary wage examples assume no county claim. Stop using that assumption
    // at the first county age increase, even before an N-11 age box is available.
    const rule =
      data.housingCredits.status === "available" &&
      data.housingCredits.programs.find(p => p.program === "hi-low-income-renter-credit-v2");
    if (rule && unit.adults.some(a => a.hiDisability || a.age >= number(rule.params, "first-county-age", "years")))
      return bill;
    return;
  }
  const program =
    data.housingCredits.status === "available" && data.housingCredits.programs.find(p => p.params["transfer-age"]);
  if (program && unit.adults.some(a => a.age >= number(program.params, "transfer-age", "years"))) return bill;
}

// A filed election holds federal lines fixed. Household pricing also recomputes preliminary
// withholding, Schedule A and the winning deduction. Both must compare signed results after credits.
export function priceWestReturn<T>(
  data: JurisdictionData,
  unit: FilingUnit,
  inputs: JurisdictionInputs,
  price: (v: JurisdictionInputs) => Covered<T>,
  score: (value: T) => number,
  stage: "filed-base" | "filed-credit" | ((value: T) => { federalTax: number; subtractions: number }),
): Covered<T> {
  const household = typeof stage === "function" ? stage : undefined;
  const { jurisdiction } = data;
  const { adults } = unit;
  const pension =
    !inputs.ordinaryPrivatePension && adults.some(a => a.annualQualifyingPension && !westPensionType(a, jurisdiction));
  const service =
    jurisdiction === "US-OR" &&
    adults.some(
      a =>
        a.orPension === "federal" &&
        a.annualQualifyingPension &&
        a.orPriorService !== 0 &&
        (a.orPriorService === undefined || !a.orTotalService),
    );
  const bill = westGrossBill(data, unit, inputs);
  // An ordinary pension can be Oregon PERS, which Metro, Multnomah County and Portland exempt.
  // The launch examples state a private pension.
  const local =
    jurisdiction === "US-OR" &&
    !inputs.orLocalPension &&
    !inputs.ordinaryPrivatePension &&
    adults.some(a => a.annualQualifyingPension && (a.orPension ?? "ordinary") === "ordinary");
  const common: JurisdictionInputs = {
    ...inputs,
    westPricing: true,
    ...(jurisdiction === "US-OR" && { orLocalPension: inputs.orLocalPension ?? "private" }),
    ...(pension && { ordinaryPrivatePension: true }),
    ...(bill && { propertyReliefAlreadyIncluded: true }),
  };
  const strict = price(common);
  const gap = strict.status === "incomplete" ? strict.gaps.find(g => claims.has(g.path)) : undefined;
  if (!gap && !pension && !service && !bill && !local) return strict;
  if (strict.status === "incomplete" && !gap) return strict;
  const minimum: JurisdictionInputs = { ...common, westRetirementBound: "minimum" };
  // A standalone credit caller may have supplied either endpoint of an unresolved pension.
  const baseline = gap || (stage === "filed-credit" && (pension || service)) ? price(minimum) : strict;
  if (baseline.status === "incomplete") return baseline;
  let low = score(baseline.value) + (bill?.value ?? 0);
  let high = low;
  const variants = [minimum];
  const gaps: CoverageGap[] = [];
  function compare(v: JurisdictionInputs, reason: CoverageGap, r = price(v)): Covered<T> | undefined {
    if (r.status === "incomplete") return r;
    const total = score(r.value) + (bill && v.annualOwnerTax.status === "available" ? v.annualOwnerTax.value : 0);
    if ((total < low || total > high) && !gaps.includes(reason)) gaps.push(reason);
    low = Math.min(low, total);
    high = Math.max(high, total);
    if (high - low > materiality.annualTaxUsd + 1e-8) return { status: "incomplete", gaps };
  }
  const classification = { path: "annualQualifyingPension", reason: "Identify the pension classification (#696)" };
  const prior = { path: "orPriorService", reason: "Enter pre-October 1991 and total service for Oregon (#696)" };
  if (pension) variants.push({ ...minimum, pensionFullyExempt: true });
  if (gap || pension || service)
    variants.push(...variants.map(v => ({ ...v, westRetirementBound: "maximum" as const })));
  if (jurisdiction === "US-OR" && (pension || service)) {
    // A taxable younger spouse earns no 811 credit. A partially taxable pension can
    // minimize the elder's tax where the credit stops increasing.
    variants.push(
      { ...minimum, orPensionCase: "younger-only" },
      { ...minimum, westRetirementBound: "maximum", orPensionCase: "credit-limit" },
    );
  }
  const interiorCases = [minimum];
  if (local) {
    const exempt = variants.map(v => ({ ...v, orLocalPension: "exempt" as const }));
    const first = price(exempt[0]);
    if (first.status === "incomplete") return first;
    // A local gap that already blocks the filed credit stage alone needn't suppress a usable base.
    // Smaller local spreads must still be combined with the other missing facts at both stages.
    if (stage !== "filed-base" || Math.abs(score(first.value) - score(baseline.value)) <= materiality.annualTaxUsd) {
      const result = compare(exempt[0], oregonLocalGap, first);
      if (result) return result;
      // Other deductions can move income across a local threshold even if the first totals agree.
      if (pension || service || gap || bill) {
        variants.push(...exempt);
        interiorCases.push(exempt[0]);
      }
    }
  }
  // A lower preliminary Oregon payment can push federal taxable income into the
  // next table row. With federal tax fixed, the state chart is monotone between
  // retirement-credit limits. Split only intervals that cross a federal step.
  function interior(v: JurisdictionInputs, reason: CoverageGap) {
    if (!household) return;
    if (jurisdiction === "US-HI" && pension) {
      // Within one federal tax row the state liability falls with the exempt share.
      // Check both sides of federal table steps for each disability election.
      const inspect = household;
      for (const bound of ["minimum", "maximum"] as const) {
        const probe = (hiPensionFraction: number) => price({ ...v, westRetirementBound: bound, hiPensionFraction });
        const a = probe(0),
          b = probe(1);
        if (a.status === "incomplete") return a;
        if (b.status === "incomplete") return b;
        function split(left: T, right: T, lo: number, hi: number): Covered<T> | undefined {
          const l = inspect(left),
            r = inspect(right);
          if (l.federalTax === r.federalTax || Math.abs(l.subtractions - r.subtractions) <= 1) return;
          const mid = (lo + hi) / 2;
          if (mid === lo || mid === hi) return;
          const result = probe(mid);
          if (result.status === "incomplete") return result;
          return (
            compare(v, reason, result) ?? split(left, result.value, lo, mid) ?? split(result.value, right, mid, hi)
          );
        }
        const result = split(a.value, b.value, 0, 1);
        if (result) return result;
        if (!gap) break;
      }
      return;
    }
    if (jurisdiction !== "US-OR" || (!pension && !service && gap?.path !== "orMedical")) return;
    const inspect = household;
    function split(
      key: "orServiceFraction" | "orMedicalFraction",
      left: T,
      right: T,
      start = 0,
      end = 1,
    ): Covered<T> | undefined {
      const a = inspect(left);
      const b = inspect(right);
      if (a.federalTax === b.federalTax || Math.abs(a.subtractions - b.subtractions) <= 1) return;
      const middle = (start + end) / 2;
      if (middle === start || middle === end) return;
      const probe = {
        ...v,
        orMedicalFraction: key === "orMedicalFraction" ? middle : 0,
        orServiceFraction: key === "orServiceFraction" ? middle : 1,
      };
      const r = price(probe);
      if (r.status === "incomplete") return r;
      return (
        compare(probe, reason, r) ?? split(key, left, r.value, start, middle) ?? split(key, r.value, right, middle, end)
      );
    }
    const start = { ...v, orServiceFraction: 0, orMedicalFraction: 0 };
    const pivot = { ...start, orServiceFraction: 1 };
    const end = { ...pivot, orMedicalFraction: 1 };
    const first = price(start);
    if (first.status === "incomplete") return first;
    const last = price(end);
    if (last.status === "incomplete") return last;
    if (inspect(first.value).federalTax === inspect(last.value).federalTax) return;
    const middle = price(pivot);
    if (middle.status === "incomplete") return middle;
    return (
      compare(pivot, reason, middle) ??
      split("orServiceFraction", first.value, middle.value) ??
      split("orMedicalFraction", middle.value, last.value)
    );
  }
  const uncertainty = pension ? classification : service ? prior : gap;
  for (const v of variants.slice(1)) {
    const result = compare(
      v,
      v.orLocalPension === "exempt"
        ? oregonLocalGap
        : v.pensionFullyExempt || v.orPensionCase
          ? pension
            ? classification
            : prior
          : (gap ?? prior),
    );
    if (result) return result;
  }
  if (uncertainty)
    for (const v of interiorCases) {
      const result = interior(v, uncertainty);
      if (result) return result;
    }
  if (bill) {
    const reason = { path: "annualPropertyBill", reason: "Enter the final property bill after relief (#794)" };
    // Check zero first so large bills stop immediately. Interior dollar amounts can
    // straddle tax-table steps or change which deduction wins.
    for (let value = 0; value < bill.value; value++) {
      for (const v of variants) {
        const result = compare({ ...v, annualOwnerTax: { ...bill, value } }, reason);
        if (result) return result;
      }
      for (const v of interiorCases) {
        const result = interior({ ...v, annualOwnerTax: { ...bill, value } }, reason);
        if (result) return result;
      }
    }
  }
  return baseline;
}
