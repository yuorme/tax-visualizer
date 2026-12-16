import type { FilingUnit } from "../../../../../contracts/household.ts";
import type { JurisdictionInputs } from "../../../../../contracts/stages.ts";
import type { Jurisdiction } from "../../../../../contracts/values.ts";
import type { JurisdictionData } from "../../../../../data/schema.ts";
import type { Fields } from "../../../../federal/parameters.ts";
import { hasBenefitStatements, taxableBenefitTotal } from "../../../../federal/seniors.ts";
import { excess, number } from "../../shared.ts";
import type { BaseRuleContext } from "../../types.ts";

type Adult = FilingUnit["adults"][number];

export const retirementBases = new Set([
  "va-resident-base-v2",
  "wv-resident-base-v2",
  "de-resident-base-v2",
  "md-resident-base-v2",
  "ga-resident-base-v2",
  "nc-resident-base-v2",
  "sc-agi-sciad-base-v3",
]);

function pensionType(a: Adult, state: Jurisdiction) {
  if (state === "US-VA") return a.vaPension;
  if (state === "US-WV") return a.wvPension;
  if (state === "US-DE") return a.dePension;
  if (state === "US-MD") return a.mdPension;
  if (state === "US-GA") return a.gaPension;
  if (state === "US-NC") return a.ncPension;
  if (state === "US-SC") return a.scPension;
}

export function uncertainPension(a: Adult, state: Jurisdiction, facts: JurisdictionInputs) {
  const type = pensionType(a, state);
  return a.annualQualifyingPension && (type === "unclassified" || (!type && !facts.ordinaryPrivatePension));
}

function missingDisability(a: Adult, minimumAge: number) {
  return (
    a.age < minimumAge && a.gaRetirementDisability === undefined && (a.grossAnnualWages || a.annualQualifyingPension)
  );
}

// §11-6B-2(7): June 30 of the tax year following assessment. A receipt
// can establish enrollment for a claimant turning 65 during that year.
export function wvHomestead(unit: FilingUnit, params: Fields, facts: JurisdictionInputs) {
  const age = number(params, "homestead-age", "years");
  if (unit.adults.some(a => a.wvDisabled || a.age > age || (a.age === age && a.januaryFirstBirthday))) return true;
  if (unit.adults.some(a => a.age === age || (a.wvDisabled === undefined && !facts.wvLaunchClaims))) return undefined;
  return false;
}

// A confirmed SCTC-A payment is part of the actual net bill. An owner
// outside both statutory classes has no reduction to price.
export function wvBillFloor(data: JurisdictionData, unit: FilingUnit, facts: JurisdictionInputs, gross: number) {
  const housing = data.housingCredits;
  if (housing.status !== "available") return 0;
  const program = housing.programs.find(p => p.program === "wv-senior-citizens-property-tax-credit-v2");
  if (!program) return 0;
  // Zero explicitly means no enrollment. An omitted answer leaves relief unresolved.
  if (facts.wvSctcTax === 0 || wvHomestead(unit, program.params, facts) === false) return gross;
  return Math.min(gross, facts.wvSctcTax ?? 0);
}

// Both household elections and returns with fixed federal lines compare the same missing facts.
export function retirementGap(unit: FilingUnit, data: JurisdictionData, facts: JurisdictionInputs) {
  if (facts.saRetirementBound !== undefined) return;
  if (unit.adults.some(a => uncertainPension(a, data.jurisdiction, facts)))
    return { path: "annualQualifyingPension", reason: "Classify each recipient's pension (#696)" };
  const base = data.incomeTax.base;
  if (base.status !== "available") return;
  if (
    data.jurisdiction === "US-VA" &&
    !facts.vaLaunchClaims &&
    unit.adults.some(
      a =>
        a.vaDisabilityIncome === undefined &&
        (a.grossAnnualWages || (a.vaPension === "ordinary" && a.annualQualifyingPension)),
    )
  )
    return {
      path: "vaDisabilityIncome",
      reason: "Enter qualifying disability pay for Schedule ADJ line 5 or zero (#696)",
    };
  const wv = base.programs.find(p => p.program === "wv-resident-base-v2");
  if (wv && !facts.wvLaunchClaims) {
    const age = number(wv.params, "senior-age", "years");
    if (unit.adults.length === 1 && unit.adults[0].wvSurvivor === undefined)
      return { path: "wvSurvivor", reason: "Confirm surviving spouse eligibility for West Virginia (#696)" };
    if (unit.adults.some(a => a.age < age && a.wvDisabled === undefined))
      return { path: "wvDisabled", reason: "Confirm permanent and total disability for Schedule M (#696)" };
  }
  const md = base.programs.find(p => p.program === "md-resident-base-v2");
  if (
    md &&
    unit.mdPensionDisability === undefined &&
    !facts.ordinaryPrivatePension &&
    unit.adults.some(
      a =>
        a.age < number(md.params, "filing-threshold-age", "years") &&
        a.annualQualifyingPension &&
        a.mdPension !== "railroad" &&
        a.mdPension !== "ineligible",
    )
  )
    return {
      path: "mdPensionDisability",
      reason: "Confirm whether either spouse is totally disabled for Worksheet 13A (#696)",
    };
  const de = base.programs.find(p => p.program === "de-resident-base-v2");
  if (
    de &&
    unit.adults.some(a => a.annualQualifyingPension || a.legallyBlind) &&
    unit.adults.some(a => a.age < number(de.params, "retirement-age", "years") && a.deDisabled === undefined)
  )
    return { path: "deDisabled", reason: "Confirm total and permanent disability for Delaware line 11 (#696)" };
  if (data.jurisdiction !== "US-GA") return;
  const earned = base.programs.find(p => p.program === "ga-retirement-earned-income-exclusion-v1");
  if (!earned) return;
  const minimumAge = number(earned.params, "minimum-age", "years");
  // Keep the ordinary working-age wage model. On a retirement return, either
  // spouse can qualify independently, even with wages and no pension of their own.
  const retirementReturn =
    hasBenefitStatements(unit) ||
    unit.adults.some(
      a => a.age >= minimumAge || a.legallyBlind || a.annualQualifyingPension || a.gaRetirementDisability,
    );
  if (retirementReturn && unit.adults.some(a => missingDisability(a, minimumAge)))
    return {
      path: "gaRetirementDisability",
      reason: "Confirm permanent and total disability for the Georgia retirement exclusion (#696)",
    };
}

// State age tests use the year the birthday occurs. The federal January 1 convention
// affects federal deductions, none of which flow through these AGI starting points.
export function retirement({ input, program }: BaseRuleContext, wages?: { minimumAge: number; cap: number }) {
  const state = input.data.jurisdiction;
  const p = program.params;
  const facts = input.jurisdictionInputs;
  const benefits = Math.round(taxableBenefitTotal(input.filingUnit));
  const lines: Record<string, number> = { taxableBenefitsExcluded: benefits };
  let total = benefits;
  for (const adult of input.filingUnit.adults) {
    const pension = Math.round(adult.annualQualifyingPension ?? 0);
    const maximum = facts.saRetirementBound === "maximum";
    const type = maximum && uncertainPension(adult, state, facts) ? "railroad" : pensionType(adult, state);
    const exempt = type === "railroad" || type === "exempt" || type === "veteran-survivor";
    const own = exempt ? 0 : pension;
    const add = (name: string, value: number) => {
      lines[`${name}:${adult.id}`] = value;
      total += value;
    };
    if (exempt) add("exemptPension", pension);
    if (state === "US-NC") {
      if (type === "bailey" || type === "military") add("exemptPension", own);
      continue;
    }
    const senior = adult.age >= number(p, "senior-age", "years");
    const limit = number(p, senior ? "senior-retirement-limit" : "retirement-limit", "USD/year");
    if (wages) {
      const wage = Math.round(input.workers.find(w => w.workerId === adult.id)?.federalIncomeWages ?? 0);
      const disabled = adult.gaRetirementDisability ?? (maximum && missingDisability(adult, wages.minimumAge));
      if (adult.age >= wages.minimumAge || disabled) {
        const earned = Math.min(wage, wages.cap);
        lines.retirementEarnedIncomeExclusion = (lines.retirementEarnedIncomeExclusion ?? 0) + earned;
        add("retirementExclusion", Math.min(limit, earned + own));
      } else if (type === "military") {
        const basic = number(p, "military-exclusion", "USD/year");
        add("militaryRetirement", Math.min(own, basic + (wage > basic ? basic : 0)));
      }
      continue;
    }
    // SC Schedule ADJ g-3/h-3 do not offset the recipient's own age deduction.
    const survivor = type === "survivor" || type === "survivor-senior";
    if (survivor) {
      const cap = number(p, type === "survivor-senior" ? "senior-retirement-limit" : "retirement-limit", "USD/year");
      add("survivorRetirement", Math.min(pension, cap));
    }
    const military =
      type === "military" ? own : type === "ordinary" && own ? Math.round(adult.scMilitaryPortion ?? 0) : 0;
    const general = survivor ? 0 : Math.min(own - military, excess(limit, military));
    add("militaryRetirement", military);
    add("generalRetirement", general);
    add("ageDeduction", senior ? excess(number(p, "age-deduction", "USD/year"), general + military) : 0);
  }
  if (typeof facts.saRetirementBound === "number") total += facts.saRetirementBound;
  return { total, lines };
}
