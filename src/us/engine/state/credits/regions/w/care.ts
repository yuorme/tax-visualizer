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
function januaryAges(unit: FilingUnit, person: CarePerson) {
  const member = [...unit.adults, ...unit.dependents].find(member => member.id === person.personId);
  const lower = Math.max(0, (member?.age ?? person.ageAtCare) - 1);
  const upper = person.ageAtCare;
  const adult = unit.adults.find(a => a.id === person.personId);
  const knownAge =
    adult?.januaryFirstBirthday === undefined
      ? undefined
      : Math.max(0, adult.age - (adult.januaryFirstBirthday ? 0 : 1));
  const age = person.orAgeOnJanuary1 ?? knownAge;
  if (age !== undefined && (age < lower || age > upper || (knownAge !== undefined && knownAge !== age)))
    careGap("orAgeOnJanuary1", "January age must agree with age at service and year end.");
  return [age ?? lower, age ?? upper];
}

type Trial = { missing: Set<string>; members?: Set<string> };

function oregon({ input, federalData }: CreditEnvironment, params: Fields, trial?: Trial) {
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
  const members = new Set(unit.adults.map(a => a.id));
  if (trial) trial.members = members;
  for (const p of persons) {
    if (p.incapableOfSelfCare || !unit.dependents.some(d => d.id === p.personId)) members.add(p.personId);
  }
  for (const dependent of unit.dependents) {
    if (dependent.orWfhdcHouseholdMember !== undefined) {
      if (dependent.orWfhdcHouseholdMember) members.add(dependent.id);
      else members.delete(dependent.id);
      continue;
    }
    const record = care.persons.find(p => p.personId === dependent.id);
    // Lines 12 and 14 follow custody in either direction, independently of
    // the care age. A signed release attached here belongs to the other home.
    const isChild = dependent.relationship === "child" || dependent.relationship === "stepchild";
    if (isChild) {
      const release = unit.maForm1?.people?.[dependent.id]?.dependency;
      if (release === "signed-release") {
        members.delete(dependent.id);
        continue;
      }
      // Only the visitor estimate can use an omitted qualifying person for membership.
      if (
        release === "released-to-other-parent" ||
        ((record || visitor) && persons.some(p => p.personId === dependent.id))
      ) {
        if (record?.residenceTestMet ?? (dependent.age === 0 || dependent.monthsInHome > halfYear))
          members.add(dependent.id);
        continue;
      }
    }
    if (members.has(dependent.id)) continue;
    // Line 14 uses at least half a year. Section 21 separately requires more than half.
    // The relative and foster assumptions cannot settle an unclaimed child's custody.
    if (visitor?.has("orWfhdcHouseholdMember") && (!isChild || section24Dependent(dependent))) {
      const resident = record?.residenceTestMet ?? (dependent.age === 0 || dependent.monthsInHome >= halfYear);
      if (resident && section24Dependent(dependent) && dependent.relationship !== "foster-child")
        members.add(dependent.id);
      continue;
    }
    if (record?.residenceTestMet === undefined && dependent.age > 0 && dependent.monthsInHome === halfYear) {
      if (trial) {
        trial.missing.add(dependent.id);
        continue;
      }
      careGap("orWfhdcHouseholdMember", "Confirm Oregon household membership for a dependent present for six months.");
    }
    if (!(record?.residenceTestMet ?? (dependent.age === 0 || dependent.monthsInHome > halfYear))) continue;
    if (
      !section24Dependent(dependent) ||
      dependent.relationship === "other" ||
      dependent.relationship === "foster-child"
    ) {
      if (trial) {
        trial.missing.add(dependent.id);
        continue;
      }
      careGap(
        "orWfhdcHouseholdMember",
        "Confirm household membership under the Oregon custody and relationship rules.",
      );
    }
    members.add(dependent.id);
  }
  const size = Math.min(members.size, number(params, "maximum-household-size", "count"));
  if (size < 2) return 0; // No qualifying household on lines 11–15. The table starts at two.
  const poverty = arrayNumber(params, "poverty-guidelines-household-two-through-eight", size - 2, "USD/year");
  const agi = Math.max(federalAgi(input), input.base.adjustedGrossIncome);
  const thresholds = datumArray(params, "fpl-ratio-upper-a-through-x");
  const band = thresholds.findIndex(limit => agi <= roundProduct(poverty, number({ limit }, "limit", "multiplier")));
  if (band < 0) return 0;
  const table = rows(params["percentage-matrix-a-through-y"], "percentage-matrix-a-through-y");
  const row = table[band];
  if (!row) throw new CoverageError("percentage-matrix-a-through-y", "Missing Oregon income row");
  const ages = persons.map(person => {
    const entered = care.persons.find(p => p.personId === person.personId);
    if (entered) return januaryAges(unit, entered);
    const child = unit.dependents.find(d => d.id === person.personId);
    if (child && (visitor || child.januaryFirstBirthday !== undefined)) {
      const age = Math.max(0, child.age - Number(!child.januaryFirstBirthday));
      return [age, age];
    }
    return januaryAges(unit, person);
  });
  const limits = datumArray(params, "age-group-upper-exclusive");
  function rateFor(age: number) {
    const index = limits.findIndex(limit => age < number({ limit }, "limit", "years"));
    return arrayNumber(row, "rates", index === -1 ? limits.length : index, "fraction");
  }
  const rate = rateFor(Math.min(...ages.map(([low]) => low)));
  if (rate !== rateFor(Math.min(...ages.map(([, high]) => high))))
    careGap("orAgeOnJanuary1", "Enter January 1 age to select the Oregon percentage.");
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
    const special = input.base.returnLines.specialMedical > 0 && adult.age >= input.base.returnLines.medicalMinimumAge;
    return (itemized || special) && (adult.orMedical ?? unassigned) > 0;
  });
  if (basis > 0 && other > 0 && overlap && care.orCareAlsoClaimedAsMedical !== false)
    careGap(
      visitor ? "orCareAlsoClaimedAsMedical" : "or-working-family-dependent-care",
      "Confirm whether care was also claimed as an Oregon medical deduction; overlapping expenses need the OR-17 worksheet.",
    );
  return roundProduct(basis, rate);
}

const membership = "orWfhdcHouseholdMember";

function membershipTrials(env: CreditEnvironment, params: Fields, reset: boolean) {
  const { input } = env;
  const { filingUnit, jurisdictionInputs } = input;
  const dependents = filingUnit.dependents.map(d => (reset ? { ...d, [membership]: undefined } : { ...d }));
  const visitor = jurisdictionInputs.visitorDefaults;
  // A hypothetical Reset uses the same usual answers as the visitor retry.
  const trialEnv = {
    ...env,
    input: {
      ...input,
      filingUnit: { ...filingUnit, dependents },
      jurisdictionInputs:
        reset && visitor
          ? { ...jurisdictionInputs, visitorDefaults: new Set(visitor).add(membership) }
          : jurisdictionInputs,
    },
  };
  function price(collect?: Trial) {
    try {
      return oregon(trialEnv, params, collect);
    } catch (error) {
      // A different missing fact can stop a hypothetical Reset after membership is known.
      // Keep those controls unless we can prove that every size pays the same credit.
      if (!reset || !(error instanceof CoverageError)) throw error;
      return undefined;
    }
  }
  // At either membership stop, collect the child and continue as No.
  const trial: Trial = { missing: new Set() };
  const first = price(trial);
  const movable = [];
  const questions = new Map<string, "ask" | "saved">();
  for (const [i, child] of dependents.entries()) {
    const saved = filingUnit.dependents[i][membership];
    const open = trial.missing.has(child.id);
    const conflict = reset && saved !== undefined && trial.members && trial.members.has(child.id) !== saved;
    if (!open && !conflict) continue;
    movable.push(child);
    if (reset === (saved !== undefined)) questions.set(child.id, open ? "ask" : "saved");
  }

  // Only the count matters. The first run already priced one of the n + 1
  // sizes, including any children restored by resetting a saved No.
  const priced = movable.filter(d => trial.members?.has(d.id)).length;
  for (const child of movable) child[membership] = false;
  const awards = new Set([first]);
  for (let yes = 0; yes <= movable.length; yes++) {
    if (awards.has(undefined)) break;
    if (yes) movable[yes - 1][membership] = true;
    if (yes !== priced) awards.add(price());
  }
  if (awards.size === 1 && first !== undefined) return first;
  for (const [id, mode] of questions) jurisdictionInputs.orCareMembers?.set(id, mode);
}

function oregonCredit(env: CreditEnvironment, params: Fields) {
  const { jurisdictionInputs, filingUnit } = env.input;
  let result: number | CoverageError;
  try {
    result = oregon(env, params);
  } catch (error) {
    if (!(error instanceof CoverageError) || error.path !== membership) throw error;
    // Let the ordinary visitor retry disclose and apply the relative and foster defaults first.
    const visitor = jurisdictionInputs.visitorDefaults;
    if (visitor && !visitor.has(membership)) throw error;
    result = membershipTrials(env, params, false) ?? error;
  }

  if (jurisdictionInputs.orCareMembers && filingUnit.dependents.some(d => d[membership] !== undefined))
    membershipTrials(env, params, true);
  if (result instanceof CoverageError) throw result;
  return result;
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
      amount: oregonCredit(environment, params),
      evidence: payrollEvidence(environment.input),
    }),
  },
};
