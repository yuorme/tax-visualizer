import dependentLimits from "../../../../data/us/2026/dependent-defaults.json" with { type: "json" };
import retirement from "../../../../data/us/2026/disability-retirement.json" with { type: "json" };
import { attainedAge, type FilingUnit, type UsScenario } from "../../contracts/household.ts";
import type { JurisdictionInputs, SharedHouseholdQuantities } from "../../contracts/stages.ts";

import type { JurisdictionData } from "../../data/schema.ts";
import type { OwnerScenario } from "../../data/senior-residences.ts";
import { assumptionInput } from "../defaults/resolve.ts";
import {
  annualCarePeople,
  assumedCareBirthday,
  careEarnings,
  careResidence,
  deemedCareAdults,
} from "../federal/care.ts";
import { number } from "../federal/parameters.ts";
import { benefitStatements } from "../federal/seniors.ts";
import type { HouseholdJurisdictionResult } from "../household.ts";
import { careDependent } from "../state/credits/dependent-care.ts";
import { byStatus, section24Dependent } from "../state/credits/shared.ts";
import { roundProduct } from "../state/federal-deduction/rounding.ts";
import { paRetirementCompensation } from "../state/local-income.ts";
import { missingNyDisability, missingNyPayments, riLandEquivalent } from "../state/northeast.ts";
import { ordinaryArkansasClaim } from "../state/schedules/arkansas.ts";
import { decimalSum, totalIncomeWages } from "../wage-arithmetic.ts";
import {
  alabamaSupport,
  assumeStateFilingStatus,
  dependentDescription,
  homeAnswers,
  ordinaryDependent,
} from "./dependent-answers.ts";
import {
  type AssumedAnswer,
  californiaSenior,
  disclosure,
  dollars,
  michiganAssessment,
  pensionTypes,
} from "./senior-answers.ts";

declare module "../../contracts/stages.ts" {
  interface JurisdictionInputs {
    visitorDefaults?: ReadonlySet<string>;
    visitorPropertyIncome?: number;
    mnRetirement?: { subtraction: number; cap: number };
    njPasWages?: number;
    // The forms can default a claim without a gap, including on a saved example.
    observedClaims?: Set<"538-S" | "538-H">;
  }
}

type Result = Omit<HouseholdJurisdictionResult, "healthCost">;
type Adult = FilingUnit["adults"][number];

// Local to one column. A personal return, link or publication cannot set these.
export const visitor = Symbol("visitor answers");
export type VisitorScenario = OwnerScenario & {
  [visitor]?: {
    inputs: Partial<JurisdictionInputs>;
    quantities: Partial<SharedHouseholdQuantities>;
    paths: Set<string>;
  };
};

function unavailable(label: string, effective: string): AssumedAnswer {
  return { control: "", label, effective, note: `${effective} assumed. Not covered: ${label}.` };
}

// The state return and the employee payroll caps can each need a W-2 split.
// A couple entirely below (or above) the caps often needs neither.
export function njCareAllocation(s: VisitorScenario, result: Result, answers: AssumedAnswer[]) {
  const unit = s.filingUnit;
  const excluded = (unit.dependentCare ?? unit.paScheduleDC)?.excludedDependentCareBenefits;
  if (!excluded || unit.adults.length !== 2 || unit.njFirstWorkerExcludedCareBenefits !== undefined) return;
  const income = result.incomeTax;
  const worksheet =
    income.status === "incomplete" && income.gaps.some(g => g.path === "njFirstWorkerExcludedCareBenefits");
  const payroll = result.tax.lines.some(
    l => l.category === "employee-payroll" && l.status === "missing" && l.id.startsWith("nj-"),
  );
  if (!worksheet && !payroll) return;
  const first = unit.adults[0].grossAnnualWages >= unit.adults[1].grossAnnualWages;
  answers.push(
    unavailable("New Jersey care benefit allocation", `Earner ${first ? 1 : 2} received all excluded benefits`),
  );
  return { ...s, filingUnit: { ...unit, njFirstWorkerExcludedCareBenefits: first ? excluded : 0 } };
}

function visitorCare(
  unit: FilingUnit,
  data: JurisdictionData,
  cityOverride: boolean,
  paths: Set<string>,
  answers: AssumedAnswer[],
) {
  const state = data.jurisdiction;
  const care = unit.dependentCare;
  const excluded = (care ?? unit.paScheduleDC)?.excludedDependentCareBenefits;
  // Resolve only a material allocation gap. A known amount or an already
  // determinate lower-earner credit must keep its original result.
  if (
    state === "US-SC" &&
    excluded &&
    unit.scFirstSpouseCareWageAddition === undefined &&
    paths.has("scFirstSpouseCareWageAddition")
  ) {
    const base = data.incomeTax.base;
    const rule = base.status === "available" && base.programs.find(p => p.id === "sc-agi-sciad-base");
    if (!rule) return;
    const addition = Math.max(0, excluded - byStatus(rule.params, "care-exclusion-limit", unit.filingStatus));
    const first = unit.adults[0].grossAnnualWages >= unit.adults[1].grossAnnualWages;
    unit.scFirstSpouseCareWageAddition = first ? addition : 0;
    answers.push(
      unavailable(
        "South Carolina care benefit allocation",
        `Earner ${first ? 1 : 2} received the entire ${dollars(addition)} taxable care addition`,
      ),
    );
  }
  // The state add-back is separate from the W-2 split.
  if (state === "US-NJ" && excluded && unit.njTaxableCareBenefits === undefined) {
    unit.njTaxableCareBenefits = excluded;
    answers.push(
      unavailable(
        "New Jersey employer-funded care exclusions",
        "All excluded care benefits are taxable salary reductions",
      ),
    );
  }
  if (!care?.persons.length && !unit.paScheduleDC) return;
  if (state === "US-HI" || (state === "US-NY" && !unit.nyCareWorksheet)) {
    const half = dependentLimits.monthsAtHomeOver;
    for (const [i, d] of unit.dependents.entries()) {
      if (
        d.relationship === "other" &&
        d.age === 0 &&
        !care?.persons.some(p => p.personId === d.id) &&
        careResidence(d, half) === undefined &&
        careDependent(d, half)
      )
        answers.push(unavailable(`Dependent ${i + 1} residence for state care`, "Lived with you since birth"));
    }
  }
  switch (state) {
    case "US-ME":
      if (!unit.meCareProviderExpenses) {
        paths.add("me-child-dependent-care");
        answers.push(disclosure("meStar5", "Maine Star 5 care (USD)", "$0", "Dependent care"));
      }
      break;
    case "US-AR":
      if (!unit.ar2441?.attendance) {
        // Only the ratio is used. No approved days means no refundable share.
        unit.ar2441 = { ...unit.ar2441, attendance: { approvedDays: 0, otherDays: 1 } };
        answers.push(unavailable("Arkansas certified care attendance", "No certificate"));
      }
      break;
    case "US-LA":
      if (unit.dependents.some(d => d.laCertifiedCareStars === undefined)) {
        unit.dependents = unit.dependents.map(d => ({ ...d, laCertifiedCareStars: d.laCertifiedCareStars ?? 0 }));
        answers.push(unavailable("Louisiana certified child care ratings", "No certificate"));
      }
      break;
    case "US-OR":
      for (const person of annualCarePeople(unit) ?? []) {
        if (care?.persons.some(p => p.personId === person.personId)) continue;
        const i = unit.dependents.findIndex(d => d.id === person.personId);
        const child = unit.dependents[i];
        if (child?.januaryFirstBirthday === undefined && child?.age && !assumedCareBirthday(unit, child.id))
          answers.push(unavailable(`Oregon child ${i + 1} January 1 age`, String(child.age - 1)));
      }
      if (care)
        unit.dependentCare = {
          ...care,
          persons: care.persons.map((p, i) => {
            if (p.orAgeOnJanuary1 !== undefined) return p;
            const member = [...unit.dependents, ...unit.adults].find(m => m.id === p.personId);
            const age = Math.max(0, (member?.age ?? p.ageAtCare) - Number(!member?.januaryFirstBirthday));
            if (
              age < p.ageAtCare &&
              member?.januaryFirstBirthday === undefined &&
              !assumedCareBirthday(unit, p.personId)
            )
              answers.push(unavailable(`Oregon care recipient ${i + 1} January 1 age`, String(age)));
            return { ...p, orAgeOnJanuary1: age };
          }),
        };
      break;
    case "US-MD":
      if (unit.adults.length === 2) {
        paths.add("mdDependentCarePayer");
        answers.push(unavailable("Maryland care expense allocation", "Higher earner pays all care expenses"));
      }
      break;
    case "US-NY":
      if (!unit.nycCareResidence) {
        unit.nycCareResidence = cityOverride ? "nonresident" : "full-year";
        if (!cityOverride) paths.add("nycCareResidence");
        answers.push(
          unavailable(
            "NYC child care residency",
            cityOverride
              ? "Outside NYC with a custom city rate"
              : "Full-year resident only in the population-weighted NYC calculation",
          ),
        );
      }
      break;
  }
}

// Resolve the ordinary pension once, before any property, local or election
// trials. Re-running classification bounds for each newly exposed gap is costly.
export function visitorColumn(
  s: VisitorScenario,
  data: JurisdictionData,
  answers: AssumedAnswer[],
  q: SharedHouseholdQuantities,
): VisitorScenario {
  const state = data.jurisdiction;
  const unit = s.filingUnit;
  const inputs: Partial<JurisdictionInputs> = {};
  const paths = new Set<string>();
  const defaults = { inputs, quantities: {}, paths };
  const key = state === "US-KS" ? "ksPension" : state === "US-NE" ? "nePension" : pensionTypes[state];
  const ny = state === "US-NY";
  const base = data.incomeTax.base;
  const ohio =
    state === "US-OH" && base.status === "available" && base.programs.find(p => p.program === "oh-resident-income-v4");
  const home = s.home === state ? s.homeOverrides : undefined;
  const adults = unit.adults.map((person, i) => {
    let a = person;
    const n = i + 1;
    const assume = (
      field: keyof Adult,
      value: Adult[keyof Adult],
      label: string,
      effective = "Ordinary private pension",
    ) => {
      if (a[field] !== undefined) return;
      a = { ...a, [field]: value };
      answers.push(disclosure(`${field}-${n}`, `Earner ${n} ${label}`, effective, "Retirement"));
    };
    if (
      ohio &&
      a.age === number(ohio.params, "municipal-minimum-age", "years") &&
      !a.januaryFirstBirthday &&
      a.ohAdultMunicipalWages === undefined &&
      home?.cityEffectivePercentOfGross === undefined &&
      q.workers.status === "complete"
    ) {
      const wages = q.workers.value.find(w => w.workerId === a.id)?.medicareWages;
      if (wages) {
        a = { ...a, ohAdultMunicipalWages: wages / 2 };
        answers.push(
          unavailable(
            `Earner ${n} Ohio municipal birthday wages`,
            "Half the year's qualifying wages after the birthday",
          ),
        );
      }
    }
    if (state === "US-WI" && a.legallyBlind && a.grossAnnualWages)
      assume("wiBlindTransport", 0, "Wisconsin blind worker transportation (USD)", "$0");
    const pension = a.annualQualifyingPension ?? 0;
    if (!pension && !(state === "US-NJ" && a.njGrossPension)) return a;
    const classification = state === "US-NJ" ? "njTaxablePension" : key;
    if (
      s.seniorResidence &&
      classification &&
      a[classification] === "unclassified" &&
      !a.mixedPensions?.includes(state)
    ) {
      a = { ...a };
      delete a[classification];
    }
    if (state === "US-NJ") assume("njTaxablePension", pension, "NJ taxable pension (USD)", "Federal taxable amount");
    else if (state === "US-HI")
      assume("hiExemptPension", pension, "Hawaii exempt pension (USD)", "Fully employer-funded and exempt");
    else if (state === "US-ND") assume("ndPensionExclusions", {}, "ND pension exclusions", "No qualifying exclusions");
    else if (state === "US-IN") assume("inPension", {}, "Indiana pension");
    else if (key) {
      if (
        (state === "US-NE" && a.neExemptPension !== undefined) ||
        (state === "US-KS" && a.ksExemptPension !== undefined)
      )
        return a;
      if (!ny) assume(key, "ordinary", state === "US-MI" ? "Michigan state pension" : `${state.slice(3)} pension type`);
    } else if (["US-CO", "US-MO", "US-MT", "US-UT"].includes(state)) {
      if (!(state === "US-MO" && home?.moPensions?.[a.id])) {
        inputs.ordinaryPrivatePension = true;
        answers.push(
          unavailable(
            `Earner ${n} ${state === "US-MO" ? "Missouri" : state.slice(3)} special pension types`,
            "Ordinary private pension",
          ),
        );
      }
    } else {
      const exempt =
        state === "US-LA"
          ? "laExemptPension"
          : state === "US-OK"
            ? "okExemptPension"
            : state === "US-KY"
              ? "kyExemptPension"
              : undefined;
      if (exempt) assume(exempt, 0, `${state.slice(3)} fully exempt pension (USD)`, "$0");
    }
    return a;
  });
  const filingUnit = { ...unit, adults };
  // An entered amount can turn off federal ODC without changing who provides support.
  // Leave the original claim attestations on filed returns and older, unpriced claims.
  if (state === "US-AL") {
    filingUnit.dependents = unit.dependents.map((d, i) => {
      if (d.relationship === "foster-child" || d.grossIncome === undefined) return d;
      if (d.providedOverHalfOwnSupport === undefined && !section24Dependent(d))
        answers.push(unavailable(`Alabama support exceptions for dependent ${i + 1}`, ordinaryDependent(d).residence));
      return { ...d, [alabamaSupport]: !d.providedOverHalfOwnSupport };
    });
  }
  // Schedule SP and the Philadelphia refund both need the same kinship.
  if (state === "US-PA") {
    for (const [i, d] of unit.dependents.entries()) {
      if (
        d.relationship !== "descendant" ||
        !section24Dependent(d) ||
        Object.hasOwn(unit.paDescendantRelationships ?? {}, d.id)
      )
        continue;
      filingUnit.paDescendantRelationships = { ...filingUnit.paDescendantRelationships, [d.id]: "grandchild" };
      answers.push(unavailable(`Pennsylvania Schedule SP for dependent ${i + 1} · other descendants`, "Grandchild"));
    }
  }
  // The same unresolved 7B claim can stop either the schedule or a later credit.
  // Keep federal identification and residence intact even on this state's copy.
  if (state === "US-AR") {
    filingUnit.dependents = unit.dependents.map((d, i) => {
      const claim = ordinaryArkansasClaim(d);
      if (claim.assumeIncome)
        answers.push(
          disclosure(`dependent-income-${i + 1}`, `Arkansas gross income for dependent ${i + 1}`, "$0", "Household"),
        );
      if (claim.documentation) {
        const id = d.eligibleSsn ? "" : " with a timely ITIN accepted for a US resident";
        answers.push(
          unavailable(
            `Arkansas line 7B exceptions for dependent ${i + 1}`,
            `Claimed${id}. ${ordinaryDependent(d).description}`,
          ),
        );
      }
      return claim.person;
    });
  }
  if (
    state === "US-MN" &&
    s.tenure === "owner" &&
    !home?.mnHomesteadRefundReceived &&
    data.housingCredits.status === "available" &&
    q.workers.status === "complete"
  ) {
    // Current M1PR lines 8 and 9 use the same senior amount and dependent
    // table as M1RENT. Keep the parcel income unless it would invent eligibility.
    const rules = data.housingCredits.programs;
    const refund = rules.find(p => p.program === "mn-homestead-refund-v2");
    const p = rules.find(p => p.program === "mn-renter-income-copay-v2")?.params;
    const table = p?.["dependent-subtractions"];
    if (refund && p && Array.isArray(table)) {
      const count = filingUnit.dependents.filter(
        d => d.childTaxCreditQualifyingChild || d.otherDependentCreditEligible,
      ).length;
      const dependent = number({ value: table[Math.min(count, table.length - 1)] }, "value", "USD/year");
      // M1PR line 6 adds back elective deferrals. Line 10 separately
      // subtracts contributions, including Roth, up to the return limit.
      const wages = totalIncomeWages(q.workers.value);
      const traditional = decimalSum(...q.workers.value.map(w => w.traditional401kReduction));
      const contributions = decimalSum(traditional, ...q.workers.value.map(w => w.roth401kPayment));
      const cap = number(
        p,
        filingUnit.filingStatus === "married-filing-jointly" ? "retirement-joint" : "retirement-single",
        "USD/year",
      );
      const subtraction = Math.round(Math.min(wages, contributions, cap));
      inputs.mnRetirement = { subtraction, cap };
      const income =
        Math.round(
          decimalSum(
            wages,
            traditional,
            ...adults.flatMap(a => [
              a.annualQualifyingPension ?? 0,
              a.socialSecurityBenefits?.gross ?? 0,
              a.railroadEquivalentBenefits?.gross ?? 0,
            ]),
          ),
        ) -
        subtraction -
        number(p, "senior-subtraction", "USD/year") -
        dependent;
      if (income >= number(refund.params, "income-maximum-exclusive", "USD/year"))
        inputs.visitorPropertyIncome = income;
    }
  }
  if (state === "US-NJ" && q.workers.status === "complete")
    inputs.njPasWages = decimalSum(...q.workers.value.flatMap(w => [w.grossAnnualWages, -w.traditional401kReduction]));
  visitorCare(filingUnit, data, home?.cityEffectivePercentOfGross !== undefined, paths, answers);
  if (
    state === "US-NJ" &&
    home?.annualPropertyBill !== undefined &&
    home.propertyReliefAlreadyIncluded !== false &&
    home.njEmbeddedRelief === undefined &&
    unit.njPropertyPayments !== 0
  ) {
    inputs.njEmbeddedRelief = 0;
    answers.push(disclosure("njEmbeddedRelief", "ANCHOR and Stay NJ included in bill (USD)", "$0", "Home"));
  }
  if (ny && adults.some(a => a.annualQualifyingPension))
    nyPensions(filingUnit, data, inputs, answers, !!s.seniorResidence);
  return { ...s, filingUnit, [visitor]: defaults };
}

function nyPensions(
  unit: FilingUnit,
  data: JurisdictionData,
  inputs: Partial<JurisdictionInputs>,
  answers: AssumedAnswer[],
  seniorResidence: boolean,
) {
  const base = data.incomeTax.base;
  const adults = unit.adults;
  const rule = base.status === "available" && base.programs.find(p => p.program === "ny-resident-base-v2");
  if (!rule) return;
  const adjusted = adults.map((a, i) => {
    if (
      !a.annualQualifyingPension ||
      a.nyDisabilityPay ||
      a.nyDisabilityLine5 ||
      a.disabilityLine1h ||
      (a.nyPension && a.nyPension !== "ordinary")
    )
      return a;
    const person = { ...unit, adults: [{ ...a, nyPension: "ordinary" as const }] };
    const topic = a.nyPension ? "Retirement" : "Retirement after choosing an ordinary NY pension";
    let next = a;
    if (
      missingNyDisability(person, number(rule.params, "disability-age-under", "years")) &&
      a.nyDisabilityPay === undefined
    ) {
      next = { ...next, nyDisabilityPay: 0 };
      answers.push(
        disclosure(`nyDisabilityPay-${i + 1}`, `Earner ${i + 1} NY disability pay, IT-221 line 1 (USD)`, "$0", topic),
      );
    }
    const age = number(rule.params, "pension-age", "years");
    if (missingNyPayments(person, {}, age)) {
      const pay = decimalSum(a.annualQualifyingPension, -(a.nyExemptPension ?? 0), -(a.nyIneligiblePension ?? 0));
      const amount = attainedAge(a) >= Math.ceil(age) ? pay / 2 : 0;
      next = { ...next, nyAfterBirthday: amount };
      answers.push(
        disclosure(
          `nyAfterBirthday-${i + 1}`,
          `Earner ${i + 1} NY payments after qualifying age (USD)`,
          dollars(amount) + (amount ? " (six monthly payments)" : " (no qualifying monthly payments)"),
          topic,
        ),
      );
    }
    return next === a ? a : { ...next, nyPension: "ordinary" as const };
  });
  if (adjusted.some((a, i) => a !== adults[i])) inputs.nyPensionTrial = true;
  unit.adults = adjusted.map((a, i) => {
    if (!adults[i].annualQualifyingPension || adults[i].nyPension) return a;
    answers.push(
      disclosure(`nyPension-${i + 1}`, `Earner ${i + 1} NY pension type`, "Ordinary private pension", "Retirement"),
    );
    if (!seniorResidence) inputs.nyPensionTrial = true;
    return { ...a, nyPension: "ordinary" };
  });
}

// Only answer a question the preceding calculation actually asked. Repricing
// can expose a different question. Never try a second value for the same fact.
export function answerVisitorGaps(
  original: VisitorScenario,
  result: Result,
  q: SharedHouseholdQuantities,
  answers: AssumedAnswer[],
  data: JurisdictionData,
) {
  const { jurisdiction: state, inputs: j } = result;
  if (result.incomeTax.status !== "incomplete") return;
  const before = answers.length;
  const u = { ...original.filingUnit };
  const defaults = original[visitor] ?? { inputs: {}, quantities: {}, paths: new Set<string>() };
  const s: VisitorScenario = { ...original, filingUnit: u, [visitor]: defaults };
  const { inputs, quantities, paths } = defaults;
  const owner = s.tenure === "owner";
  const home = s.home === state;
  const rent = j.annualQualifyingRent.status === "available" ? j.annualQualifyingRent.value : undefined;
  const bill = j.annualOwnerTax.status === "available" ? j.annualOwnerTax.value : undefined;
  const value = q.homeValue.status === "available" ? q.homeValue.value : undefined;
  let currentPath: string;
  const add = (control: string, label: string, effective: string, topic = "Home") => {
    paths.add(currentPath);
    answers.push(control ? disclosure(control, label, effective, topic) : unavailable(label, effective));
  };
  const local = (id: string, label: string, effective: string) =>
    add(home ? id : "", home ? label : `${label} in a comparison`, effective);
  function unit<K extends keyof FilingUnit>(key: K, v: FilingUnit[K], label: string, effective = "$0", topic = "Home") {
    if (u[key] !== undefined || v === undefined) return;
    u[key] = v;
    add(key, label, effective, topic);
  }
  function adult<K extends keyof Adult>(
    key: K,
    v: Adult[K],
    label: string,
    effective: string,
    topic = "Retirement",
    applies: (a: Adult) => boolean = () => true,
    control: string = key,
  ) {
    u.adults = u.adults.map((a, i) => {
      if (a[key] !== undefined || !applies(a)) return a;
      add(`${control}-${i + 1}`, `Earner ${i + 1} ${label}`, effective, topic);
      return { ...a, [key]: v };
    });
  }
  function pa<K extends keyof NonNullable<UsScenario["pa1000"]>>(
    key: K,
    v: NonNullable<UsScenario["pa1000"]>[K],
    label: string,
    effective: string,
  ) {
    const claim = s.pa1000 ?? j.pa1000;
    if (claim?.[key] !== undefined || v === undefined) return;
    s.pa1000 = { ...claim, [key]: v };
    add(key, label, effective);
  }
  for (const gap of result.incomeTax.gaps) {
    const line = result.tax.lines.find(l => l.id === gap.path);
    const path =
      state === "US-IN" && gap.path.endsWith(".inPension")
        ? "inPension"
        : ((line?.status === "missing" ? line.gaps?.[0]?.path : undefined) ?? gap.path);
    if (paths.has(path)) continue;
    currentPath = path;
    const pension = pensionTypes[state];
    if (
      pension &&
      (path === pension || path === "annualQualifyingPension") &&
      u.adults.some(a => a[pension] === "unclassified" && a.mixedPensions?.includes(state))
    ) {
      // The NYC line 69 IRA question can surface before the state classification.
      // Leave its path open until repricing asks for it on the classified return.
      if (state === "US-NY") currentPath = pension;
      u.adults = u.adults.map((a, i) => {
        if (a[pension] !== "unclassified" || !a.mixedPensions?.includes(state)) return a;
        add(
          "",
          `Earner ${i + 1} ${state.slice(3)} mixed pension breakdown`,
          "Ordinary private treatment for the unallocated pension",
        );
        return { ...a, [pension]: state === "US-IN" ? {} : "ordinary" };
      });
      if (state === "US-NY") nyPensions(u, data, inputs, answers, !!s.seniorResidence);
      continue;
    }
    if (state === "US-NY" && path === "annualQualifyingPension") {
      add("", "New York City school credit for individual retirement accounts", "No IRA distributions");
      continue;
    }
    if (state === "US-IN" && path.endsWith(".inElderlyClaim")) {
      u.adults = u.adults.map((a, i) => {
        if (path !== `${a.id}.inElderlyClaim`) return a;
        const claim = { ...a.inElderlyClaim };
        if (claim.residentMonths === undefined) {
          claim.residentMonths = 12;
          add(
            `inElderly-residentMonths-${i + 1}`,
            `Earner ${i + 1} Indiana months resident`,
            "Full year",
            "Retirement",
          );
        }
        if (claim.prisonDays === undefined) {
          claim.prisonDays = 0;
          add(`inElderly-prisonDays-${i + 1}`, `Earner ${i + 1} Indiana days in prison`, "0 days", "Retirement");
        }
        return { ...a, inElderlyClaim: claim };
      });
      continue;
    }
    if (path.startsWith("ma-child-family:")) {
      const people = { ...u.maForm1?.people };
      const care = u.dependentCare?.persons ?? [];
      const incapacityOnly = path.startsWith("ma-child-family:incapacity:");
      const id = path.slice(incapacityOnly ? "ma-child-family:incapacity:".length : "ma-child-family:person:".length);
      const d = u.dependents.find(d => d.id === id);
      const p = care.find(p => p.personId === id);
      const spouse = u.adults.some(a => a.id === id);
      const facts = { ...people[id] };
      const home = d && ordinaryDependent(d);
      const assumed: string[] = [];
      if (!incapacityOnly && !spouse && !facts.dependency) {
        facts.dependency = !d || section24Dependent(d) || d.ohDependentExemption ? "dependent" : "section-21-only";
        assumed.push(
          facts.dependency === "dependent" ? "dependent without a custody release" : "care only, no dependency release",
        );
      }
      if (!d && !spouse && p && facts.ageAtYearEnd === undefined) {
        facts.ageAtYearEnd = u.nmPitRc?.custodialYearEndAges?.[id] ?? p.nyAgeAtYearEnd ?? p.ageAtCare;
        assumed.push(`December age ${facts.ageAtYearEnd}`);
      }
      if (!incapacityOnly && facts.memberAtYearEnd === undefined) {
        facts.memberAtYearEnd = home?.member ?? p?.residenceTestMet ?? true;
        assumed.push(facts.memberAtYearEnd ? "at home at year end" : "away at year end");
      }
      if (facts.incapableAtYearEnd === undefined) {
        facts.incapableAtYearEnd = p?.incapableOfSelfCare ?? false;
        assumed.push(facts.incapableAtYearEnd ? "still needs care" : "no year-end incapacity");
      }
      if (!assumed.length) continue;
      people[id] = facts;
      const who = d
        ? `dependent ${u.dependents.indexOf(d) + 1}`
        : `care person ${care.findIndex(person => person.personId === id) + 1}`;
      add("", `Massachusetts child and family credit for ${who}`, assumed.join(", "));
      u.maForm1 = { ...u.maForm1, people };
      continue;
    }
    const previous = answers.length;
    switch (path) {
      case "annualPropertyBill":
        if (
          state === "US-NJ" &&
          home &&
          s.homeOverrides?.annualPropertyBill !== undefined &&
          s.homeOverrides.propertyReliefAlreadyIncluded === undefined
        ) {
          inputs.propertyReliefAlreadyIncluded = true;
          // billDefaults already disclosed this treatment for a working-age owner.
          if (!answers.some(a => a.control === "relief"))
            add("relief", "Property relief included in bill", "On the bill only");
          paths.add(path);
          return s;
        }
        break;
      case "ne-childcare-parent": {
        const certified = u.neForm7203CertifiedChildIds;
        const credits = data.incomeTax.credits;
        const rule = credits.status === "available" && credits.programs.find(p => p.id === path);
        if (!rule || !(certified?.length || u.neForm7203ReservedAmount)) break;
        const topic = "Dependent care → Advanced";
        if (u.neForm7203ReservedAmount === undefined)
          add("neReservation", "Nebraska Form 7203 reservation (USD)", "Full eligible award", topic);
        const age = number(rule.params, "child-age-through", "years");
        for (const [i, child] of u.dependents.entries()) {
          if (!section24Dependent(child) || child.age > age || child.neParentOrLegalGuardian === false) continue;
          if (certified && !certified.includes(child.id)) continue;
          const yes = (key: string, label: string) =>
            add(`${key}-${i + 1}`, `Dependent ${i + 1} · ${label}`, "Yes", topic);
          if (!certified) yes("neCertified", "On DOR certificate");
          const parent =
            child.relationship === "child" || child.relationship === "foster-child" || child.inLegalGuardianship;
          if (child.neParentOrLegalGuardian === undefined && !parent) yes("neParent", "Parent or legal guardian");
          if (child.neQualifyingCareProgram === undefined) yes("neEnrolled", "Qualifying enrollment");
        }
        add(
          "",
          "Nebraska certificate allocation",
          "Eligible children receive reserved funds first, up to their statutory limits",
        );
        break;
      }
      case "ma-child-family":
        if (
          u.dependentCare?.excludedDependentCareBenefits &&
          u.maForm1?.allQualifyingPeopleIdentified === undefined &&
          !u.maForm1?.filedCarePersonIds
        ) {
          u.maForm1 = { ...u.maForm1, allQualifyingPeopleIdentified: true };
          add("", "Massachusetts unlisted care recipients", "No additional qualifying people");
        }
        break;
      case "hiCareBirthday":
        add("", "Hawaii care limit for supported relatives", "Thirteenth birthday after January 1 unless entered");
        break;
      case "orWfhdcHouseholdMember": {
        const missing = u.dependents.flatMap((d, i) =>
          d.orWfhdcHouseholdMember === undefined ? [`Child ${i + 1}`] : [],
        );
        const scope = missing.length === u.dependents.length ? "" : `${missing.join(", ")} · `;
        add(
          "",
          "Oregon care household membership",
          `${scope}Other claimed relatives count from six months at home. No related foster placements`,
        );
        break;
      }
      case "orOnlyChild":
        add(
          "",
          "Oregon care account recipient",
          "Reimbursements for the only child at January 1 age, birthday later in the year unless entered",
        );
        break;
      case "orCareReimbursements":
        if (u.dependentCare?.excludedDependentCareBenefits)
          add("", "Oregon care account allocation", "Count reimbursements only when a listed recipient qualifies");
        break;
      case "orCareAlsoClaimedAsMedical":
        if (u.dependentCare && u.dependentCare.orCareAlsoClaimedAsMedical === undefined) {
          u.dependentCare = { ...u.dependentCare, orCareAlsoClaimedAsMedical: false };
          add("", "Oregon medical and care expense overlap", "No care expenses deducted as medical costs");
        }
        break;
      case "ar2441.firstSpouseWageAddition":
      case "wiFirstSpouseCareWageAddition": {
        const ar = state === "US-AR";
        const base = data.incomeTax.base;
        const rule = base.status === "available" && base.programs.find(p => p.id === (ar ? "ar-base" : "wi-base"));
        const excluded = (u.dependentCare ?? u.paScheduleDC)?.excludedDependentCareBenefits;
        if (
          !rule ||
          !excluded ||
          u.adults.length !== 2 ||
          (ar ? u.ar2441?.firstSpouseWageAddition : u.wiFirstSpouseCareWageAddition) !== undefined
        )
          break;
        const excess = Math.max(0, excluded - number(rule.params, "care-exclusion-limit", "USD/year"));
        const first = u.adults[0].grossAnnualWages >= u.adults[1].grossAnnualWages;
        if (ar) u.ar2441 = { ...u.ar2441, firstSpouseWageAddition: first ? excess : 0 };
        else u.wiFirstSpouseCareWageAddition = first ? excess : 0;
        add(
          "",
          `${ar ? "Arkansas" : "Wisconsin"} care benefit allocation`,
          `Earner ${first ? 1 : 2} received the entire ${dollars(excess)} taxable care addition`,
        );
        break;
      }
      case "excludedDependentCareBenefits":
        if (state === "US-PA") add("", "Pennsylvania care account funding", "Employee payroll contributions only");
        break;
      case "dependentCare.persons":
        if (state === "US-WI" && u.dependentCare) {
          add("", "Wisconsin additional care recipients", "Only confirmed qualifying people");
          return s;
        }
        break;
      case "wiPriorHomesteadRepayment":
        if (u.wiPriorHomesteadRepayment === undefined) {
          u.wiPriorHomesteadRepayment = 0;
          add("", "Wisconsin repayments on prior homestead claims", "$0 previously claimed");
        }
        break;
      case "dependentCare":
      case "deemedEarningsMonths": {
        // State worksheets can reopen an earnings limit that was immaterial federally.
        if (!u.dependentCare || u.dependentCare.deemedEarningsMonths) break;
        const adult = deemedCareAdults(u).eligible;
        // SC can still need line 6 when the federal credit is already settled.
        if (!adult.length && state === "US-SC") {
          u.dependentCare = { ...u.dependentCare, deemedEarningsMonths: [] };
          add("", "South Carolina student or incapacity months for care", "No deemed earnings for either spouse");
          continue;
        }
        if (q.workers.status !== "complete") break;
        // Only one spouse can claim a given month (IRC §21(d)(2)).
        const [pay] = q.workers.value
          .filter(w => adult.some(a => a.id === w.workerId))
          .sort((a, b) => careEarnings(u, a) - careEarnings(u, b));
        if (!pay) break;
        const { workerId } = pay;
        const earnings = careEarnings(u, pay);
        const student = adult.find(a => a.id === workerId)?.careFullTimeStudent;
        const through = (month: number) => (month === 12 ? earnings : Math.floor((earnings * month) / 12));
        u.dependentCare = {
          ...u.dependentCare,
          deemedEarningsMonths: Array.from({ length: 12 }, (_, i) => ({
            workerId,
            month: i + 1,
            reason: student ? "student" : "incapable",
            actualEarnedIncome: decimalSum(through(i + 1), -through(i)),
          })),
        };
        add(
          "",
          student ? "Student months and monthly earnings" : "Spouse care period and monthly earnings",
          `Full year for earner ${u.adults.findIndex(a => a.id === workerId) + 1}, with wages spread evenly`,
        );
        break;
      }
      case "nyDisabilityPay":
        // Ineligible for IT-201 line 29 does not establish an IT-221 claim.
        adult(
          "nyDisabilityPay",
          0,
          "NY disability pay, IT-221 line 1 (USD)",
          "$0",
          "Retirement",
          a =>
            a.nyPension === "ineligible" && !!a.annualQualifyingPension && !a.nyDisabilityLine5 && !a.disabilityLine1h,
        );
        break;
      case "nyDisabilityLine5":
        adult(
          "nyDisabilityLine5",
          0,
          "NY excludable disability pay, IT-221 line 5 (USD)",
          "$0",
          "Retirement",
          a =>
            !!(a.nyDisabilityPay || a.disabilityLine1h) && (a.nyPension === "ordinary" || a.nyPension === "ineligible"),
        );
        break;
      case "disabilityLine1h":
        u.adults = u.adults.map((a, i) => {
          if (a.disabilityLine1h !== undefined || !(a.nyDisabilityPay || a.nyDisabilityLine5)) return a;
          // IT-221 line 5 is capped. A blank line 1 uses the nonexempt pension.
          const pay = a.nyDisabilityPay ?? decimalSum(a.annualQualifyingPension ?? 0, -(a.nyExemptPension ?? 0));
          if (a.nyDisabilityPay === undefined)
            add(
              `nyDisabilityPay-${i + 1}`,
              `Earner ${i + 1} NY disability pay, IT-221 line 1 (USD)`,
              dollars(pay),
              "Retirement",
            );
          const age = retirement.usualMinimumAge;
          const birthdayYear = a.age === age && !a.januaryFirstBirthday;
          const earned = a.age < age ? pay : birthdayYear ? pay / 2 : 0;
          add(
            `disabilityLine1h-${i + 1}`,
            `Earner ${i + 1} Federal disability pay on Form 1040 line 1h (USD)`,
            `${dollars(earned)} earned (minimum retirement age ${age}${birthdayYear ? ", six monthly payments before retirement" : ""})`,
            "Retirement",
          );
          return { ...a, disabilityLine1h: earned };
        });
        break;
      case "disabilityPayrollExempt":
        adult(
          "disabilityPayrollExempt",
          true,
          "Disability pay exempt from payroll taxes",
          "Yes (after six full months away from work)",
          "Retirement",
          a => !!a.disabilityLine1h,
        );
        break;
    }
    if (answers.length > previous) continue;
    switch (path) {
      case "ca-dependent-care":
        if (u.dependentCare?.caServiceLocation !== "mixed")
          add(
            "",
            "California care benefit adjustments for prior years or mixed locations",
            "Current-year California care with Form 3506 Part IV expenses capped at federal Form 2441 line 31",
          );
        break;
      case "nyc-dependent-care-inventory":
      case "ny-dependent-care-2026":
        if (u.dependentCare) {
          const persons = u.dependentCare.persons.map((p, i) => {
            if (p.nyAgeAtYearEnd !== undefined || [...u.dependents, ...u.adults].some(d => d.id === p.personId))
              return p;
            const age =
              u.nmPitRc?.custodialYearEndAges?.[p.personId] ??
              u.maForm1?.people?.[p.personId]?.ageAtYearEnd ??
              p.ageAtCare;
            add("", `New York care recipient ${i + 1} December age`, String(age));
            return { ...p, nyAgeAtYearEnd: age };
          });
          u.dependentCare = { ...u.dependentCare, persons };
        }
        break;
      case "scFirstSpouseCareWageAddition":
        paths.add(path);
        visitorCare(u, data, false, paths, answers);
        break;
      case "filingUnit.alabamaHeadOfFamilyEligibility":
      case "filingUnit.alabamaHeadOfFamilyResidence":
      case "filingUnit.alabamaHeadOfFamilyQualifyingPerson":
      case "filingUnit.arkansasNewbornResidence":
      case "filingUnit.arkansasQualifyingPerson":
      case "filingUnit.arkansasHomeMaintenance": {
        Object.assign(u, { [assumeStateFilingStatus]: true });
        const upkeep =
          u.filingStatus === "single"
            ? "Single, paying at most half the cost of the home"
            : u.filingStatus === "head-of-household"
              ? "Paying over half the cost of the home"
              : "Joint return";
        add(
          "",
          state === "US-AL"
            ? "Alabama special Head of Family eligibility and kinship"
            : "Arkansas home upkeep and kinship",
          `${upkeep}. ${dependentDescription(u)}`,
        );
        break;
      }
      case "me-adult-dependent-care":
        if (u.meAdultCareExpenses === undefined) {
          u.meAdultCareExpenses = [];
          add("", "Maine adult day care, hospice or respite", "No separate qualifying expenses outside Form 2441");
        }
        break;
      case "filingUnit.adults":
        if (state === "US-WY" && u.adults.some(a => a.eligibleSsn) && u.adults.some(a => !a.eligibleSsn))
          add("", "Wyoming property refund applicant selection", "The spouse with an eligible SSN applies");
        break;
      case "ohDependentExemption":
        u.dependents = u.dependents.map((d, i) => {
          if (d.ohDependentExemption !== undefined || section24Dependent(d)) return d;
          add(
            "",
            `Ohio exemption for dependent ${i + 1} outside the federal child and other dependent credits`,
            "No exemption",
          );
          return { ...d, ohDependentExemption: false };
        });
        break;
      case "ohMedicalPremiums":
        if (state === "US-OH" && u.ohMedicalPremiums === undefined) {
          // Lines 3 and 4 already include payroll and other expenses. Only
          // separately classified amounts bypass the AGI floor on lines 1–2.
          u.ohMedicalPremiums = { withoutMedicareOrEmployerPlan: 0, longTermCare: 0, includedInOtherMedical: 0 };
          add(
            "",
            "Ohio medical premiums eligible for a full deduction",
            "Ordinary expenses and after-tax premiums subject to the income floor",
          );
        }
        break;
      case "nmMedical":
        if (q.annualUnreimbursedMedical.status === "available") {
          const expenses = q.annualUnreimbursedMedical.value;
          unit("nmMedical", expenses, "New Mexico qualifying medical expenses (USD)", dollars(expenses), "Household");
        }
        break;
      case "orPriorService":
        adult(
          "orPriorService",
          0,
          "Oregon service before October 1991",
          "No service before October 1991",
          "Retirement",
          a => a.orPension === "federal" && !!a.annualQualifyingPension,
        );
        break;
      case "orMedical": {
        const base = data.incomeTax.base;
        const rule = base.status === "available" && base.programs.find(p => p.program === "or-resident-base-v2");
        if (!rule || q.workers.status !== "complete" || q.annualUnreimbursedMedical.status !== "available") break;
        const minimum = number(rule.params, "medical-age", "years");
        // OR-ASC 351 allocates whole dollars. Reserve explicit shares before
        // splitting the balance among everyone else, including dependents.
        const total = Math.round(
          decimalSum(
            q.annualUnreimbursedMedical.value,
            ...q.workers.value.map(w =>
              w.healthPremiumTreatment === "after-tax" && w.healthPremium.status === "available"
                ? w.healthPremium.value
                : 0,
            ),
          ),
        );
        let remaining = total - u.adults.reduce((n, a) => n + Math.round(a.orMedical ?? 0), 0);
        if (remaining <= 0) break;
        let people = u.dependents.length + u.adults.filter(a => a.orMedical === undefined).length;
        u.adults = u.adults.map((a, i) => {
          if (a.orMedical !== undefined || a.age < minimum) return a;
          const share = Math.round(remaining / people);
          remaining -= share;
          people--;
          add(
            `orMedical-${i + 1}`,
            `Earner ${i + 1} Oregon medical expenses (USD)`,
            `${dollars(share)} (equal share of unassigned costs including after-tax premiums)`,
            "Household",
          );
          return { ...a, orMedical: share };
        });
        break;
      }
      case "neRetiredPublicSafety":
      case "neEligibleHealthPremium": {
        const base = data.incomeTax.base;
        const rule = base.status === "available" && base.programs.find(p => p.program === "ne-resident-income-v2");
        if (!rule || q.workers.status !== "complete") break;
        const age = number(rule.params, "retired-public-safety-age", "years");
        const workers = q.workers.value;
        // Try Schedule I first. A younger retiree's share might still matter
        // for federal medical expenses, but only answer it if a gap remains.
        const start = answers.length;
        const resolve = (a: Adult, i: number, medical: boolean) => {
          const w = workers.find(w => w.workerId === a.id);
          if (
            (medical ? a.age >= age || !a.neRetiredPublicSafety : a.age < age) ||
            w?.healthPremiumTreatment !== "after-tax" ||
            w.healthPremium.status !== "available"
          )
            return a;
          const paid = a.annualHealthPremium ?? w.healthPremium.value;
          if (!paid) return a;
          if (a.neRetiredPublicSafety === undefined) {
            add(
              `neRetiredPublicSafety-${i + 1}`,
              `Earner ${i + 1} retired Nebraska public safety eligibility`,
              "No",
              "Retirement",
            );
            return { ...a, neRetiredPublicSafety: false };
          }
          if (!a.neRetiredPublicSafety || a.neEligibleHealthPremium !== undefined) return a;
          add(
            `neEligibleHealthPremium-${i + 1}`,
            `Earner ${i + 1} Nebraska ${a.age < age ? "medical" : "Schedule I line 39"} premiums (USD)`,
            `${dollars(paid)} (full after-tax premium)`,
            "Retirement",
          );
          return { ...a, neEligibleHealthPremium: paid };
        };
        u.adults = u.adults.map((a, i) => resolve(a, i, false));
        if (answers.length === start) u.adults = u.adults.map((a, i) => resolve(a, i, true));
        else paths.delete(path);
        break;
      }
      case "moFullYearSsdi":
        inputs.moFullYearSsdi = Object.fromEntries(u.adults.map(a => [a.id, j.moFullYearSsdi?.[a.id] ?? false]));
        add("", "Missouri full-year Social Security disability", "No");
        break;
      case "wa-senior-property-exemption":
      case "mt-property-tax-assistance": {
        if (q.workers.status !== "complete") break;
        const wa = state === "US-WA";
        // Use the same prior-income proxy for the Schedule A bill and the
        // credit. WA adds back benefits excluded from federal AGI.
        inputs.visitorPropertyIncome = decimalSum(
          totalIncomeWages(q.workers.value),
          ...u.adults.map(a => a.annualQualifyingPension ?? 0),
          ...benefitStatements(u).map(b =>
            wa ? decimalSum(b.taxable, b.nontaxable ?? decimalSum(b.gross, -b.taxable)) : b.taxable,
          ),
        );
        add(
          "",
          `${wa ? "Washington" : "Montana"} prior income for property relief`,
          `${dollars(inputs.visitorPropertyIncome)} from current taxable wages, pensions and ${wa ? "net" : "taxable"} benefits`,
        );
        break;
      }
      case "inLakeResidentialCreditClaimed":
        if (home && s.homeOverrides && s.homeOverrides.inLakeResidentialCreditClaimed === undefined) {
          s.homeOverrides = { ...s.homeOverrides, inLakeResidentialCreditClaimed: false };
          add("inLakeResidentialCreditClaimed", "Indiana tax paid on a Lake County home", "No");
        }
        break;
      case "gaRetirementDisability":
        adult(
          "gaRetirementDisability",
          false,
          "Georgia retirement disability",
          "No",
          "Retirement",
          a => !!(a.grossAnnualWages || a.annualQualifyingPension),
        );
        break;
      case "deDisabled":
        adult("deDisabled", false, "Delaware disability", "No");
        break;
      case "mdPensionDisability":
        unit("mdPensionDisability", false, "Maryland pension disability", "No", "Retirement");
        break;
      case "laOtherFamilyIncome":
        unit("laOtherFamilyIncome", 0, "Louisiana other gross family income (USD)", "$0", "Retirement");
        break;
      case "ohPriorDistributionRecipient":
      case "ohPriorRetirementRecipient": {
        const retirement = path === "ohPriorRetirementRecipient";
        const claim = retirement ? "ohPriorLumpSumRetirementCredit" : "ohPriorLumpSumDistributionCredit";
        const kind = retirement ? "retirement" : "distribution";
        if (u[claim] === undefined)
          unit(claim, false, `Prior Ohio lump sum ${kind} credit`, "No past claim", "Retirement");
        else if (u[claim] && u.adults.length === 2 && !u.adults.some(a => a[path])) {
          const older = u.adults[1].age > u.adults[0].age ? 1 : 0;
          u.adults = u.adults.map((a, i) => (i === older ? { ...a, [path]: true } : a));
          add(path, `Prior Ohio ${kind} credit recipient`, `Earner ${older + 1}`, "Retirement");
        }
        break;
      }
      case "ohPriorLumpSumDistributionCredit":
        unit(
          "ohPriorLumpSumDistributionCredit",
          false,
          "Prior Ohio lump sum distribution credit",
          "No past claim",
          "Retirement",
        );
        break;
      case "ohAnnualLumpSumCarryforward":
        if (u.ohPriorLumpSumRetirementCredit)
          unit("ohAnnualLumpSumCarryforward", 0, "Ohio annual retirement carryforward (USD)", "$0", "Retirement");
        break;
      case "ohRetirementIncome":
        u.adults = u.adults.map((a, i) => {
          if (!a.annualQualifyingPension || a.ohRetirementIncome !== undefined || a.iaSurvivorPensions?.length)
            return a;
          add(
            `ohRetirementIncome-${i + 1}`,
            `Earner ${i + 1} Ohio retirement credit income (USD)`,
            "Full taxable pension",
            "Retirement",
          );
          return { ...a, ohRetirementIncome: a.annualQualifyingPension };
        });
        break;
      case "miHomesteadTaxableValueExcludingFarmland":
        if (value !== undefined && j.miHomesteadTaxableValueExcludingFarmland === undefined) {
          const proxy = michiganAssessment(data, value);
          if (!proxy) break;
          inputs.miHomesteadTaxableValueExcludingFarmland = proxy.assessment;
          local(path, "Michigan homestead taxable value (USD)", proxy.effective);
        }
        break;
      case "wiPropertyTaxPaid":
        if (bill !== undefined && j.wiPropertyTaxPaid === undefined) {
          inputs.wiPropertyTaxPaid = bill;
          local(path, "Wisconsin property tax paid during the year (USD)", "Full property bill");
        }
        break;
      case "ksHomestead.eligibleSocialSecurityAndSsi":
      case "ksHomestead.refundAdvance":
      case "ksHomestead.eligibleGeneralPropertyTax":
      case "ksHomestead.svrBaseYear":
      case "ksPropertyClaim":
      case "ksHomestead.federalEitcReceived": {
        const k = { ...j.ksHomestead, ...inputs.ksHomestead };
        if (k.otherClaimFiled || bill === undefined) break;
        if (k.eligibleSocialSecurityAndSsi === undefined && u.adults.some(a => a.socialSecurityBenefits?.gross)) {
          k.eligibleSocialSecurityAndSsi = decimalSum(...u.adults.map(a => a.socialSecurityBenefits?.gross ?? 0));
          add("", "Kansas disability and SSI adjustments", "Full Social Security benefits");
        }
        if (j.propertyReliefAlreadyIncluded && k.refundAdvance === undefined) {
          k.refundAdvance = 0;
          local("ksRefundAdvance", "Kansas refund advance (USD)", "$0");
        }
        if (k.svrBaseYear === undefined && !j.seniorLaunchParcel) {
          k.svrBaseYear = false;
          add("", "Kansas property tax freeze history", "No qualifying base year");
        }
        if (!j.seniorLaunchParcel) {
          const gross = decimalSum(bill, j.propertyReliefAlreadyIncluded ? (k.refundAdvance ?? 0) : 0);
          if (k.eligibleGeneralPropertyTax === undefined) {
            k.eligibleGeneralPropertyTax = gross;
            local("eligibleGeneralPropertyTax", "Kansas general property tax (USD)", "Full bill before advances");
          }
          if (k.timelyPaidTax === undefined) {
            k.timelyPaidTax = Math.min(gross, k.eligibleGeneralPropertyTax);
            add(
              "",
              "Kansas late property tax payments",
              k.timelyPaidTax === k.eligibleGeneralPropertyTax ? "Paid on time" : `${dollars(gross)} paid on time`,
            );
          }
        }
        if (k.federalEitcReceived === undefined) unit(...homeAnswers.ksFederalEitcReceived);
        if (!j.seniorLaunchParcel) inputs.ksHomestead = k;
        break;
      }
      case "miPublicAssistance":
        unit("miPublicAssistance", 0, "Michigan public assistance included in receipts (USD)", "$0", "Retirement");
        break;
      case "miCityQualifiedPension":
        adult(
          "miCityQualifiedPension",
          true,
          "Michigan city pension classification",
          "Ordinary employer retirement benefit",
          "Retirement",
          a => !!a.annualQualifyingPension,
        );
        break;
      case "caSeniorHead":
        adult("caSeniorHead", false, "California senior head credit history", "No", "Household", a =>
          californiaSenior(data, a),
        );
        break;
      case "vtVeteran":
        if (!u.vtVeteran) adult("vtVeteran", false, "Vermont veteran with proof of service", "No", "Home");
        break;
      case "njSpecialExclusion":
        unit("njSpecialExclusion", false, "New Jersey special exclusion", "No", "Retirement");
        break;
      case "njPropertyPayments": {
        const known = Math.max(u.njTaxableRecovery ?? 0, j.njEmbeddedRelief ?? 0);
        unit("njPropertyPayments", known, "New Jersey prior property payments (USD)", dollars(known));
        break;
      }
      case "njTaxableRecovery":
        unit("njTaxableRecovery", 0, "Federally taxable NJ property recovery (USD)");
        break;
      case "njWorksheetH":
        unit("njWorksheetH", bill, "New Jersey Worksheet H line 1 (USD)", "Home bill");
        break;
      case "ctRenterGrant":
        unit("ctRenterGrant", 0, "Connecticut renter grant received (USD)");
        break;
      case "meDisabledVeteran":
        unit("meDisabledVeteran", false, "Maine permanent and total VA disability rating", "No");
        break;
      case "maAdditionalIncome":
        unit("maAdditionalIncome", 0, "Other Massachusetts Schedule CB income (USD)");
        break;
      case "maWaterSewer":
        unit("maWaterSewer", 0, "Massachusetts water and sewer charges (USD)");
        break;
      case "maAssessedValue":
        unit("maAssessedValue", value, "Massachusetts qualifying assessed value (USD)", "Shared home value");
        break;
      case "maTaxableRental":
        unit(
          "maTaxableRental",
          s.housingSubsidyStatus !== "subsidized",
          "Massachusetts private taxable rental without subsidies",
          s.housingSubsidyStatus === "subsidized" ? "No, subsidized" : "Yes",
        );
        break;
      case "nyResidenceMonths":
        unit("nyResidenceMonths", 12, "NY months in one residence", "Full year");
        break;
      case "nyTaxableRental":
        unit("nyTaxableRental", true, "NY taxable private rental", "Yes");
        break;
      case "nyRealPropertyValue":
        unit(
          "nyRealPropertyValue",
          owner ? value : 0,
          "NY claim, total real property value (USD)",
          owner ? "Shared home value" : "$0",
        );
        break;
      case "riPropertyClaim":
        unit("riPropertyClaim", "eligible", "Rhode Island property relief", "Eligible home, use age test");
        break;
      case "riAdditionalIncome":
        unit("riAdditionalIncome", 0, "Other RI-1040H household income (USD)");
        break;
      case "riPartialMonthMember":
        unit("riPartialMonthMember", false, "RI-1040H dependent at home for less than a month", "No");
        break;
      case "riEligibleTax": {
        const tax = j.annualOwnerTax;
        const rules = data.housingCredits;
        const rule = rules.status === "available" && rules.programs.find(p => p.id === "ri-elderly-disabled-property");
        if (!rule || !owner || !u.riEligibleTax || tax.status !== "available" || tax.origin !== "Default") break;
        // An entered line 2 sets a minimum for the bill, excluding the rented-land equivalent.
        const minimum = decimalSum(u.riEligibleTax, -riLandEquivalent(u, rule.params));
        if (minimum <= tax.value) break;
        const effective = `${dollars(minimum)} from RI-1040H line 2 less the land rent equivalent`;
        inputs.annualOwnerTax = {
          ...tax,
          value: minimum,
          evidence: { ...tax.evidence, estimated: true, derivation: effective },
        };
        inputs.propertyReliefAlreadyIncluded = true;
        local("annualPropertyBill", "Actual annual property tax bill (USD)", effective);
        break;
      }
      case "riAdditionalMember":
        unit("riAdditionalMember", false, "Other RI-1040H household members", "No");
        break;
      case "riEligibleRent":
        unit("riEligibleRent", rent, "RI-1040H eligible annual rent (USD)", "Full qualifying rent");
        break;
      case "paLocalTaxablePension":
        u.adults = u.adults.map((a, i) => {
          const pay = paRetirementCompensation(a, j);
          if (!pay || a.paLocalTaxablePension !== undefined) return a;
          add(
            `paLocalTaxablePension-${i + 1}`,
            `Earner ${i + 1} PA locally taxable retirement pay (USD)`,
            dollars(pay),
            "Retirement",
          );
          return { ...a, paLocalTaxablePension: pay };
        });
        break;
      case "pa1000.permanentlyDisabledUnableToWork":
        pa("permanentlyDisabledUnableToWork", false, "PA-1000 qualifying disability", "No");
        break;
      case "pa1000.claimantAge":
        if ((s.pa1000 ?? j.pa1000)?.claimantAge === undefined) {
          s.pa1000 = { ...(s.pa1000 ?? j.pa1000), claimantAge: Math.max(...u.adults.map(a => a.age)) };
          add("", "PA-1000 claimant", "Older spouse applies");
        }
        break;
      case "pa1000.widowedDuringYear":
        if (!j.pa1000?.widowedDays) pa("widowedDuringYear", false, "PA-1000 widow or widower", "No");
        break;
      case "pa1000.landlordPaidTaxOrPilt":
        pa("landlordPaidTaxOrPilt", true, "PA landlord paid property tax or PILT", "Yes");
        break;
      case "pa1000.supplementalCityResident":
        pa("supplementalCityResident", false, "PA supplemental rebate city", "No");
        break;
      case "pa1000.qualifyingRentPaid":
        pa(
          "qualifyingRentPaid",
          rent === undefined ? undefined : roundProduct(rent, 100) / 100,
          "PA-1000 eligible rent, line 16 (USD)",
          "Full qualifying rent",
        );
        break;
      case "pa1000.qualifyingPropertyTaxPaid":
        pa(
          "qualifyingPropertyTaxPaid",
          bill === undefined ? undefined : roundProduct(bill, 100) / 100,
          "PA-1000 eligible tax, line 14 (USD)",
          "Full property bill",
        );
        break;
      case "pa1000.householdIncomeLine13":
        add(
          "householdIncomeLine13",
          "PA-1000 household income, line 13 (USD)",
          "Wages, pensions and half of net benefits",
        );
        break;
      case "nh-low-moderate-property-relief": {
        const parcel = j.nhHomesteadRelief;
        if (!parcel?.town && parcel?.equalizationRatio === undefined)
          add("nhDp8Town", "New Hampshire DP-8 town", "No relief without a town");
        if (parcel?.assessedValueAfterExemptions === undefined)
          add("nhDp8Assessment", "NH DP-8 net assessed value (USD)", "No relief without an assessment");
        if (parcel?.qualifyingHomesteadPercent === undefined)
          add("nhDp8Share", "NH DP-8 qualifying ownership share (%)", "No relief without an ownership share");
        break;
      }
      case "quantities.housingSubsidyStatus":
      case "housingSubsidyStatus":
      case "jurisdictionInputs.vtAnnualUnitNetRent":
      case "jurisdictionInputs.annualQualifyingRent":
        if (
          ["US-WI", "US-MN", "US-MI", "US-MO"].includes(state) &&
          q.housingSubsidyStatus === "subsidized" &&
          q.rentBasis !== "actual-qualifying-rent"
        ) {
          quantities.rentBasis = "actual-qualifying-rent";
          add(
            "monthlyQualifyingRent",
            "Monthly qualifying rent (USD)",
            "Typical monthly rent as tenant payment after subsidy",
          );
        } else if (state === "US-MD" && q.housingSubsidyStatus === "subsidized") {
          if (u.mdRtcEligible === undefined)
            unit(
              "mdRtcEligible",
              true,
              "Maryland RTC-1 senior or disability eligibility",
              "Eligible taxable lease, rent after subsidy",
            );
          if (u.mdRtcIncome === undefined && !paths.has("mdRtcIncome")) {
            paths.add("mdRtcIncome");
            add("mdRtcIncome", "Maryland RTC-1 prior household income (USD)", "Current wages, pensions and benefits");
          }
          if (q.rentBasis !== "actual-qualifying-rent") {
            quantities.rentBasis = "actual-qualifying-rent";
            add("monthlyQualifyingRent", "Monthly qualifying rent (USD)", "Typical rent after subsidy");
          }
        } else if (state === "US-VT" && q.housingSubsidyStatus !== "subsidized") {
          s.housingSubsidyStatus = quantities.housingSubsidyStatus = "unsubsidized";
          add("subsidy", "Housing subsidy", "Unsubsidized");
        } else if (state === "US-VT" && j.vtAnnualUnitNetRent === undefined && rent !== undefined) {
          inputs.vtAnnualUnitNetRent = rent;
          if (s.household.monthlyQualifyingRent === undefined)
            add("monthlyQualifyingRent", "Monthly qualifying rent (USD)", "Full rent after subsidy");
          else add("", "Vermont rent paid by other occupants", "Entered rent covers the whole apartment after subsidy");
        }
        break;
      case "filingUnit.dependents.eligibleSsn":
        if (state === "US-MD")
          add("", "Maryland RTC-1 child documentation exceptions", "Proof of a dependent child accepted with an ITIN");
        break;
      case "mdRtcIncome":
        add("mdRtcIncome", "Maryland RTC-1 prior household income (USD)", "Current wages, pensions and benefits");
        break;
      case "mdRtcEligible":
        add("mdRtcEligible", "Maryland RTC-1 senior or disability eligibility", "Ordinary lease, use age test");
        break;
      case "wvDisabled": {
        // Positive SCTC-A tax implies enrollment. This gap remains only if
        // neither age nor an entered certification accounts for the receipt.
        if (!home || !owner || !s.homeOverrides?.wvSctcTax) break;
        const [claimant] = u.adults
          .filter(a => a.wvDisabled === undefined)
          .sort((a, b) => a.grossAnnualWages - b.grossAnnualWages || b.age - a.age);
        if (claimant)
          adult(
            "wvDisabled",
            true,
            "West Virginia disability",
            "Yes, for SCTC-A enrollment",
            "Retirement",
            a => a === claimant,
          );
        break;
      }
      case "wvHeptcOtherIncome":
        unit("wvHeptcOtherIncome", 0, "West Virginia other household receipts (USD)", "$0", "Retirement");
        break;
      case "wvSctcTax":
        if (j.wvSctcTax === undefined) {
          inputs.wvSctcTax = 0;
          local("wvSctcTax", "West Virginia SCTC-A tax (USD)", "$0");
          if (home && s.homeOverrides?.annualPropertyBill === undefined)
            answers[answers.length - 1].note += " Enter your annual bill first.";
        }
        break;
      case "nePtcQualifiedPaid":
        inputs.nePtcQualifiedPaid = assumptionInput(
          0,
          "USD/year",
          s,
          "No qualifying community college tax payments reported.",
        );
        local("nePtcQualifiedPaid", "Qualifying community college property tax paid (USD)", "$0");
        break;
      case "wiAdditionalHomesteadIncome":
        unit(...homeAnswers.wiAdditionalHomesteadIncome);
        break;
      case "wiRentIncludesHeat":
        unit(...homeAnswers.wiRentIncludesHeat);
        break;
      case "wiHomesteadDisabled":
        unit("wiHomesteadDisabled", false, "Wisconsin Schedule H disability", "No");
        break;
      case "miPreviousMonthlyRent":
        if (u.miNoMove === false && rent !== undefined) {
          const monthly = rent / 12;
          unit(
            "miPreviousMonthlyRent",
            monthly,
            "Michigan former monthly rent (USD)",
            `${dollars(monthly)} (same as current rent)`,
            "Retirement",
          );
        } else unit("miNoMove", true, "Michigan rental history", "No move", "Retirement");
        break;
      case "okEitcReceived":
        for (const key of ["federal", "oklahoma"] as const)
          if (u.okEitcReceived?.[key] === undefined) {
            u.okEitcReceived = { ...u.okEitcReceived, [key]: 0 };
            add(
              `okReceived-${key}`,
              `${key === "federal" ? "Federal" : "Oklahoma"} EITC received (USD)`,
              "$0",
              "Household",
            );
          }
        break;
      case "okSalesClaim":
        unit("okSalesClaim", "ordinary", "Oklahoma 538-S eligibility", "Ordinary claim", "Household");
        break;
      case "okOtherReceipts":
        unit("okOtherReceipts", 0, "Oklahoma other receipts (USD)", "$0", "Household");
        break;
      case "okPropertyClaim":
        add("okPropertyClaim", "Oklahoma 538-H eligibility", "Use age test, no disability", "Household");
        break;
      case "nmPitRc.pensionBasis":
        u.nmPitRc = { ...u.nmPitRc, pensionBasis: 0 };
        add("nmPensionBasis", "New Mexico untaxed pension receipts (USD)", "$0");
        break;
      case "nmPitRc.additionalHouseholdIncome":
        u.nmPitRc = { ...u.nmPitRc, additionalHouseholdIncome: 0 };
        add("nmPitRcIncome", "Other New Mexico PIT-RC household income (USD)", "$0", owner ? "Home" : "Dependent care");
        break;
      case "nm-child-day-care":
        if (!u.nmPitRc?.qualifyingCare) {
          u.nmPitRc = { ...u.nmPitRc, qualifyingCare: {} };
          add("nmCareClaim", "New Mexico PIT-CG statements", "No qualifying days", "Dependent care");
        }
        break;
      case "azTitleXvi":
        unit("azTitleXvi", false, "Arizona household received Title XVI SSI", "No");
        break;
      case "azForm201":
        unit("azForm201", 0, "Arizona Form 201 property tax (USD)");
        break;
      case "azSharedHome":
        unit("azSharedHome", false, "Arizona home shared with another resident", "No");
        break;
      case "azPtcHouseholdIncome":
        add(
          "azPtcHouseholdIncome",
          "Arizona 140PTC household income (USD)",
          "Taxable wages and non-railroad pensions only",
        );
        break;
      case "orRetirementHouseholdIncome":
        add(
          "orRetirementHouseholdIncome",
          "Oregon retirement credit household income (USD)",
          "Federal adjusted gross income less taxable benefits",
          "Retirement",
        );
        break;
      case "hiAdultPresenceMonths":
        adult(
          "hiPresenceMonths",
          12,
          "months in Hawaii",
          "Full year",
          "Household",
          () => true,
          "hiAdultPresenceMonths",
        );
        break;
      case "hiPresenceMonths":
      case "hiGestationPresence":
        u.dependents = u.dependents.map((d, i) => {
          if (!section24Dependent(d)) return d;
          if (path === "hiPresenceMonths" && d.hiPresenceMonths === undefined) {
            add(`${path}-${i + 1}`, `Dependent ${i + 1} months in Hawaii`, `${d.monthsInHome} months`, "Household");
            return { ...d, hiPresenceMonths: d.monthsInHome };
          }
          if (path === "hiGestationPresence" && d.age === 0 && d.hiGestationPresence === undefined) {
            add(`${path}-${i + 1}`, `Dependent ${i + 1} Hawaii pregnancy and newborn presence`, "Yes", "Household");
            return { ...d, hiGestationPresence: true };
          }
          return d;
        });
        break;
      case "idFoodMonths": {
        const credits = data.incomeTax.credits;
        const rule = credits.status === "available" && credits.programs.find(p => p.id === "id-food-credit");
        if (!rule) break;
        const months = number(rule.params, "eligible-months-assumed", "months");
        adult("idFoodMonths", months, "Idaho food credit months", `${months} months`, "Household");
        u.dependents = u.dependents.map((d, i) => {
          if (!section24Dependent(d) || d.idFoodMonths !== undefined) return d;
          add(
            `idFoodMonths-${u.adults.length + i + 1}`,
            `Dependent ${i + 1} Idaho food credit months`,
            `${months} months`,
            "Household",
          );
          return { ...d, idFoodMonths: months };
        });
        break;
      }
      case "nmPitRcRent":
      case "monthlyQualifyingRent":
        if (state === "US-NM") {
          unit("nmPitRcRent", rent, "New Mexico PIT-RC annual rent (USD)", "Full qualifying rent");
          break;
        }
        if (s.household.monthlyQualifyingRent === undefined) {
          quantities.rentBasis = "actual-qualifying-rent";
          if (owner)
            inputs.annualQualifyingRent = assumptionInput(0, "USD/year", s, "No rent reported before purchase.");
          add(
            "monthlyQualifyingRent",
            owner ? "Monthly qualifying rent before purchase (USD)" : "Monthly qualifying rent (USD)",
            owner ? "No prior rent" : "Typical monthly rent in a taxed building",
          );
        }
        break;
      case "iaRentReceipts":
        if (!j.iaRentReceipts) {
          inputs.iaRentReceipts = [];
          add("", "Iowa rent reimbursements", "No receipts");
        }
        break;
      case "utRenterRefund":
        inputs.utRenterClaim = { priorIncome: 0, priorQualifyingRent: 0, survivingSpouse: false };
        add("", "Utah prior rental refund", "No prior qualifying rent");
        break;
      case "mtRefundsReceived":
        inputs.mtRefundsReceived = 0;
        add("", "Montana refundable credit receipts", "$0");
        break;
      case "moPtcEligible":
        inputs.moPtcEligible = false;
        add("", "Missouri disability, veteran or survivor property claims", "None");
        break;
      case "coDisabilityAssistance":
        inputs.coDisabilityBenefitsRuledOut = true;
        add("", "Colorado disability assistance", "None");
        break;
      case "coPropertyRentHeat":
        add("", "Colorado prior property, rent and heat rebate", "No payment");
        break;
      case "sdSeniorSalesTaxRefund":
        add("", "South Dakota prior sales and property refunds", "No payment");
        break;
      case "akSeniorSalesTax":
        add("", "Alaska municipal senior sales relief", "No card or rebate");
        break;
    }
  }
  if (answers.length > before) return s;
}
