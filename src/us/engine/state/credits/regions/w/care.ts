import type { FilingUnit } from "../../../../../contracts/household.ts";
import { careEarnedIncomeLimit, careRoster, section21Persons } from "../../../../federal/care.ts";
import { type Fields, program } from "../../../../federal/parameters.ts";
import { decimalSum } from "../../../../wage-arithmetic.ts";
import { careWorksheet } from "../../../base/care-coverage.ts";
import { roundProduct } from "../../../federal-deduction/rounding.ts";
import { careMatch, hasForm2441Lines } from "../../form-2441-match.ts";
import {
  amount,
  CoverageError,
  federalLines,
  number,
  regularLiability,
  rows,
  section24Dependent,
} from "../../shared.ts";
import type { CreditEnvironment, CreditRegistry } from "../../types.ts";
import { arrayNumber, datumArray, federalAgi, payrollEvidence } from "./common.ts";

// One collection per Oregon calculation. A visitor retry gets a new collection.
declare module "../../../../../contracts/stages.ts" {
  interface JurisdictionInputs {
    orCareMembers?: Map<string, "ask" | "saved">;
  }
}

function careGap(path: string, reason: string): never {
  throw new CoverageError(path, `${reason} See https://github.com/yuorme/tax-visualizer/issues/669.`);
}

function california(env: CreditEnvironment, params: Fields) {
  const { input } = env;
  const agi = federalAgi(input);
  const tier = datumArray(params, "california-agi-upper").findIndex(
    (_, i) => agi <= arrayNumber(params, "california-agi-upper", i, "USD/year"),
  );
  if (tier < 0) return 0;
  const care = input.filingUnit.dependentCare;
  if (care?.caServiceLocation === "outside-california") return 0;
  const lines = federalLines(input).additionalLines;
  if (!hasForm2441Lines(lines)) {
    careWorksheet(input, env.federalData, ["careTentativeCredit"]);
    return 0;
  }
  // For ordinary in-state care, Form 3506 Part IV line 32 (Form 2441 line 31)
  // is no larger than lines 30 and 31. The federal tentative credit below
  // therefore uses the same basis. Never apply this estimate to filed lines.
  if (
    input.base.returnLines.dependentCareWageAddback &&
    (lines.careQualifyingPersons ?? 2) > 1 &&
    (input.federalCareSource !== "household" || !input.jurisdictionInputs.visitorDefaults?.has("ca-dependent-care"))
  )
    careGap("ca-dependent-care", "Reconcile the federal and California benefit and expense lines on Form 3506.");
  const award = careMatch(
    env,
    "careTentativeCredit",
    arrayNumber(params, "fraction-of-notional-federal-credit", tier, "fraction"),
    669,
    regularLiability(input),
  );
  if (!award) return 0;
  if (care?.caServiceLocation === "mixed")
    careGap("ca-dependent-care", "Identify the care provided in California for Form 3506.");
  return award;
}

type CarePerson = NonNullable<FilingUnit["dependentCare"]>["persons"][number];

// A birthday on January 1 is the exception to December age minus one. Age at service can narrow the range.
function januaryAges(unit: FilingUnit, person: CarePerson, visitor: boolean) {
  const adult = unit.adults.find(a => a.id === person.personId);
  const member = adult ?? unit.dependents.find(d => d.id === person.personId);
  const lower = Math.max(0, (member?.age ?? person.ageAtCare) - 1);
  const upper = person.ageAtCare;
  const known =
    member && (member.januaryFirstBirthday !== undefined || visitor)
      ? Math.max(0, member.age - Number(!member.januaryFirstBirthday))
      : undefined;
  const age = person.orAgeOnJanuary1 ?? known;
  if (
    age !== undefined &&
    (age < lower || age > upper || (adult && adult.januaryFirstBirthday !== undefined && known !== age))
  )
    careGap("orAgeOnJanuary1", "January age must agree with age at service and year end.");
  return [age ?? lower, age ?? upper];
}

function oregon({ input, federalData }: CreditEnvironment, params: Fields) {
  const unit = input.filingUnit;
  let care = unit.dependentCare;
  const filed = input.federalCareSource !== "household" ? federalLines(input).additionalLines : undefined;
  if (filed?.careQualifyingPersons === 0) return 0;
  const excluded = filed?.careExcludedBenefits ?? (care ?? unit.paScheduleDC)?.excludedDependentCareBenefits ?? 0;
  const months = care?.deemedEarningsMonths ?? [];
  const student = months.some(m => m.reason === "student") || unit.adults.some(a => a.careFullTimeStudent);
  if (care?.orStudentCare || (student && care?.orStudentCare === undefined))
    careGap(
      "or-working-family-dependent-care",
      "Confirm school-related care and complete Oregon's student worksheet if applicable.",
    );
  // Oregon recomputes the earnings limit below, excluding student supplements.
  const lines = careWorksheet(input, federalData, ["careNetExpenses"]);
  if (!lines.careNetExpenses && !excluded) return 0;
  const visitor = input.federalCareSource === "household" ? input.jurisdictionInputs.visitorDefaults : undefined;
  const child = unit.dependents.length === 1 ? unit.dependents[0] : undefined;
  if (visitor && excluded && care && !care.persons.length && child?.relationship === "child") {
    if (!visitor.has("orOnlyChild")) careGap("orOnlyChild", "Identify the recipient of excluded care benefits.");
    const age = Math.max(0, child.age - Number(!child.januaryFirstBirthday));
    care = { ...care, persons: [{ personId: child.id, ageAtCare: age, orAgeOnJanuary1: age, netExpenses: 0 }] };
  }
  if (!care?.persons.length || !federalData)
    careGap("or-working-family-dependent-care", "Identify the qualifying people and expenses for Schedule OR-WFHDC.");
  const rule = program(federalData, "incomeTax", "us-federal-child-dependent-care-credit-v1", unit.filingStatus);
  const current = { ...unit, dependentCare: care };
  const named = section21Persons(current, rule.params) ?? [];
  const count = filed?.careQualifyingPersons ?? named.length;
  // On a standalone return the filed count decides the cap. Restore matching
  // unpaid identities for the January age column without replacing filed amounts.
  const roster = count > named.length ? careRoster(current, rule.params).persons : named;
  const persons = roster.length === count ? roster : named;
  const unidentified = care.persons.some(row => !persons.some(p => p.personId === row.personId));
  if ((!persons.length || (excluded && unidentified)) && !visitor?.has("orCareReimbursements"))
    careGap(
      visitor ? "orCareReimbursements" : "or-working-family-dependent-care",
      "Identify the people whose care the excluded benefits paid for.",
    );
  if (!persons.length) return 0;
  const halfYear = number(rule.params, "ordinary-half-year-months", "months");
  // Lines 11–15 test household membership separately, including custody and foster placements.
  const recipients = new Map(persons.map(p => [p.personId, p]));
  const careRows = new Map(care.persons.map(p => [p.personId, p]));
  let assumed = false;
  function membership(dependent: FilingUnit["dependents"][number]) {
    const record = careRows.get(dependent.id);
    const recipient = recipients.get(dependent.id);
    const resident = record?.residenceTestMet ?? (dependent.age === 0 || dependent.monthsInHome > halfYear);
    // Lines 12 and 14 follow custody in either direction, independently of the care age.
    const isChild = dependent.relationship === "child" || dependent.relationship === "stepchild";
    if (isChild) {
      const release = unit.maForm1?.people?.[dependent.id]?.dependency;
      if (release === "signed-release") return false;
      if (release === "released-to-other-parent" || ((record || visitor) && recipient))
        return resident || !!recipient?.incapableOfSelfCare;
    }
    if (recipient?.incapableOfSelfCare) return true;
    // Line 14 uses at least half a year. Section 21 separately requires more than half.
    const half = record?.residenceTestMet === undefined && dependent.age > 0 && dependent.monthsInHome === halfYear;
    if (!resident && !half) return false;
    const claimed = section24Dependent(dependent);
    const foster = dependent.relationship === "foster-child";
    if (!half && claimed && !foster && dependent.relationship !== "other") return true;
    if (!visitor) return !isChild && !claimed ? false : undefined;
    if (isChild && !claimed) return undefined;
    // Use the same visitor facts for every column, including after a reset.
    if (dependent.orWfhdcHouseholdMember === undefined) assumed = true;
    return claimed && !foster;
  }

  let fixed = unit.adults.length;
  const listed = new Set([...unit.adults, ...unit.dependents].map(m => m.id));
  for (const id of recipients.keys()) if (!listed.has(id)) fixed++;
  const missing: string[] = [];
  const saved = new Map<string, "ask" | "saved">();
  let savedYes = 0;
  for (const dependent of unit.dependents) {
    const { id, orWfhdcHouseholdMember: entered } = dependent;
    const inferred = membership(dependent);
    if (entered !== undefined && entered !== inferred) {
      saved.set(id, inferred === undefined ? "ask" : "saved");
      if (entered) savedYes++;
    } else if (inferred === undefined) missing.push(id);
    else if (inferred) fixed++;
  }

  // Lines 16–29. This refundable credit has no tax-liability ceiling.
  function credit(size: number, age: number) {
    if (size < 2) return 0; // The table starts at two.
    const poverty = arrayNumber(params, "poverty-guidelines-household-two-through-eight", size - 2, "USD/year");
    const agi = Math.max(federalAgi(input), input.base.adjustedGrossIncome);
    const thresholds = datumArray(params, "fpl-ratio-upper-a-through-x");
    const band = thresholds.findIndex(limit => agi <= roundProduct(poverty, number({ limit }, "limit", "multiplier")));
    if (band < 0) return 0;
    const table = rows(params["percentage-matrix-a-through-y"], "percentage-matrix-a-through-y");
    const row = table[band];
    if (!row) throw new CoverageError("percentage-matrix-a-through-y", "Missing Oregon income row");
    const limits = datumArray(params, "age-group-upper-exclusive");
    const index = limits.findIndex(limit => age < number({ limit }, "limit", "years"));
    const rate = arrayNumber(row, "rates", index === -1 ? limits.length : index, "fraction");
    const expenses = Math.round(decimalSum(lines.careNetExpenses ?? 0, excluded));
    const cap = number(params, count === 1 ? "expense-cap-one" : "expense-cap-two-or-more", "USD/year");
    if (!rate) return 0;
    const expenseLimit = Math.min(expenses, Math.max(0, cap - excluded));
    const earnings = careEarnedIncomeLimit(unit, input.workers, count, rule.params, expenseLimit, "incapable");
    const basis = Math.min(expenseLimit, earnings);
    // Code 351 excludes dependents. OR-A can cover their expenses only when
    // some medical spending remains outside the adults' reported shares.
    const other = amount(input.quantities.annualUnreimbursedMedical, "annualUnreimbursedMedical");
    const premiums = input.workers.reduce(
      (sum, w) => sum + (w.healthPremiumTreatment === "after-tax" ? amount(w.healthPremium, "premium") : 0),
      0,
    );
    const unassigned = other + premiums - unit.adults.reduce((sum, a) => sum + (a.orMedical ?? 0), 0);
    const itemized = input.elections.state === "itemized" && input.base.returnLines.orMedicalDeduction > 0;
    const overlap = persons.some(p => {
      // Pub. 502 excludes ordinary child care, even if the child has separate medical bills.
      if (!p.incapableOfSelfCare || (!p.netExpenses && !excluded)) return false;
      const adult = unit.adults.find(a => a.id === p.personId);
      if (!adult) return itemized && unassigned > 0;
      const special =
        input.base.returnLines.specialMedical > 0 && adult.age >= input.base.returnLines.medicalMinimumAge;
      return (itemized || special) && (adult.orMedical ?? unassigned) > 0;
    });
    if (basis > 0 && other > 0 && overlap && care?.orCareAlsoClaimedAsMedical !== false)
      careGap(
        visitor ? "orCareAlsoClaimedAsMedical" : "or-working-family-dependent-care",
        "Confirm whether care was also claimed as an Oregon medical deduction; overlapping expenses need the OR-17 worksheet.",
      );
    return roundProduct(basis, rate);
  }

  // Only the youngest January age matters. Each person's range spans at most one birthday.
  const ranges = persons.map(p => januaryAges(unit, careRows.get(p.personId) ?? p, !!visitor));
  const ages = new Set([Math.min(...ranges.map(r => r[0])), Math.min(...ranges.map(r => r[1]))]);
  const max = number(params, "maximum-household-size", "count");
  const low = Math.min(fixed, max);
  const high = Math.min(fixed + missing.length + saved.size, max);
  const start = Math.min(fixed + savedYes, max) - low;
  const end = start + missing.length + 1;
  const awards = Array.from(ages, age =>
    Array.from({ length: high - low + 1 }, (_, i) => {
      try {
        return credit(low + i, age);
      } catch (error) {
        if (!(error instanceof CoverageError)) throw error;
        return error;
      }
    }),
  );

  // Each movable member can cross any adjacent size step with the right peers.
  // Compare within an age row so an age change alone never asks about custody.
  const varies = (row: (number | CoverageError)[]) => row.some(value => value !== row[0]);
  const questions = input.jurisdictionInputs.orCareMembers;
  if (awards.some(varies)) for (const [id, mode] of saved) questions?.set(id, mode);
  // A missing worksheet after a hypothetical Reset cannot invalidate an entered return.
  const active = awards.map(row =>
    row.slice(start, end).map(value => {
      if (value instanceof CoverageError) throw value;
      return value;
    }),
  );
  const custody = active.some(varies);
  if (custody) for (const id of missing) questions?.set(id, "ask");
  if (custody || (assumed && !visitor?.has("orWfhdcHouseholdMember")))
    careGap("orWfhdcHouseholdMember", "Confirm household membership under the Oregon custody and relationship rules.");
  if (active.some(row => row[0] !== active[0][0]))
    careGap("orAgeOnJanuary1", "Enter January 1 age to determine the Oregon credit.");
  return active[0][0];
}

export const careCredits: CreditRegistry = {
  "ca-dependent-care-v1": {
    order: 15,
    scope: "filing-unit",
    calculate: (environment, { params }) => ({
      amount: california(environment, params),
      liabilityLimit: regularLiability(environment.input),
      evidence: payrollEvidence(environment.input),
    }),
  },
  "co-dependent-care-v1": {
    order: 120,
    scope: "filing-unit",
    calculate: (env, { params }) => ({
      amount:
        federalAgi(env.input) <= number(params, "agi-maximum", "USD/year")
          ? careMatch(
              env,
              "careTentativeCredit",
              number(params, "fraction-of-federal-eligible-credit", "fraction"),
              669,
            )
          : 0,
      evidence: payrollEvidence(env.input),
    }),
  },
  "or-working-family-dependent-care-v1": {
    order: 120,
    scope: "filing-unit",
    calculate: (environment, { params }) => ({
      amount: oregon(environment, params),
      evidence: payrollEvidence(environment.input),
    }),
  },
};
