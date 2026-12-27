import { type FilingUnit, federallyClaimable } from "../../../../../contracts/household.ts";
import { annualCarePeople, netCareExpense } from "../../../../federal/care.ts";
import { hasForm2441Lines } from "../../form-2441-match.ts";
import { CoverageError, federalLines, number } from "../../shared.ts";
import type { CreditComponentDefinition, CreditEnvironment } from "../../types.ts";
import { claimed } from "./common.ts";

// Only the estimate needs to distinguish a missing person fact from home
// upkeep. Filed coverage keeps the Form 1 path and reason.
function missing(detail: string, person?: string, fact: "person" | "incapacity" = "person"): never {
  throw new CoverageError(
    person === undefined ? "ma-child-family" : `ma-child-family:${fact}:${person}`,
    `${detail} See https://github.com/yuorme/tax-visualizer/issues/707.`,
  );
}

type Dependent = FilingUnit["dependents"][number];
type CarePerson = NonNullable<FilingUnit["dependentCare"]>["persons"][number];
type PersonFacts = NonNullable<NonNullable<FilingUnit["maForm1"]>["people"]>[string];

interface AgeTests {
  young: number;
  senior: number;
  months: number;
  newborn: number;
}

function dependentQualifies(
  d: Dependent | undefined,
  care: CarePerson | undefined,
  facts: PersonFacts | undefined,
  filedRecipient: boolean,
  { young, senior, months, newborn }: AgeTests,
  visitorId?: string,
) {
  const status = facts?.dependency;
  if (d?.providedOverHalfOwnSupport || status === "released-to-other-parent" || status === "ineligible") return false;
  const age = d?.age ?? facts?.ageAtYearEnd;
  const youngest = age ?? care?.ageAtCare ?? 0;
  const oldest = age ?? (care ? care.ageAtCare + 1 : Infinity);
  const dependent = status ? status === "dependent" : d ? claimed(d) || d.ohDependentExemption === true : undefined;
  const residence =
    facts?.principalHomeOverHalfYear ??
    care?.residenceTestMet ??
    (d ? d.age === newborn || d.monthsInHome >= months : care ? true : undefined);
  const member = facts?.memberAtYearEnd ?? (d && (d.monthsInHome === 12 || d.age === newborn) ? true : undefined);
  const disabledDependent = facts?.permanentlyDisabled ?? d?.permanentlyDisabled;
  const possibleIncapacity =
    Boolean(care?.incapableOfSelfCare) ||
    Boolean(disabledDependent) ||
    (filedRecipient && (!care || (care.ageAtCare >= young && care.incapableOfSelfCare !== false))) ||
    (!d && !care && Boolean(facts));
  const incapable = facts?.incapableAtYearEnd ?? (possibleIncapacity ? undefined : false);
  const possibleRelease = d
    ? dependent && !d.eitcQualifyingChild && ["child", "stepchild", "foster-child"].includes(d.relationship)
    : true;
  const release = status ? status === "signed-release" : possibleRelease ? undefined : false;
  // Section 21 has a wider dependency test for an incapable person, but MA removes its custody exception.
  const section21 = status
    ? status === "section-21-only" || status === "dependent"
    : dependent || (dependent === undefined || care || filedRecipient || facts?.incapableAtYearEnd ? undefined : false);

  // Evaluate the two ends of each unresolved year-end test. An independent qualifying route fixes the count.
  function qualifies(possible: boolean) {
    const child = (possible ? youngest : oldest) < young;
    const elderly = (possible ? oldest : youngest) >= senior;
    const disabled = incapable ?? possible;
    return (
      ((release ?? possible) && (child || disabled)) ||
      ((dependent ?? possible) && child && (facts?.memberAtYearEnd ?? residence ?? possible)) ||
      ((dependent ?? possible) && (elderly || ((disabledDependent ?? possible) && disabled)) && (member ?? possible)) ||
      ((section21 ?? possible) && disabled && (residence ?? possible) && (member ?? possible))
    );
  }
  if (qualifies(false)) return true;
  if (!qualifies(true)) return false;
  if (!d)
    missing(
      "Identify the unlisted recipient's year-end age, dependency, residence, household membership and release status.",
      visitorId,
    );
  if (
    member === undefined &&
    (youngest >= senior || (incapable && ((dependent && disabledDependent !== false) || residence !== false)))
  )
    missing(
      youngest >= senior
        ? "Confirm year-end household membership for the senior dependent."
        : "Confirm year-end household membership for the dependent.",
      visitorId,
    );
  if (incapable === undefined)
    missing("Confirm year-end inability to provide self-care for the dependent.", visitorId, "incapacity");
  if (release === undefined && (youngest < young || incapable))
    missing("Confirm the signed dependency release.", visitorId);
  missing("Confirm dependency without the federal custodial-parent exception and household residence.", visitorId);
}

function spouseCount(unit: FilingUnit, filedIds: readonly string[], visitor: boolean) {
  if (unit.maForm1?.assessedSpouseCount !== undefined) return unit.maForm1.assessedSpouseCount;
  let count = 0;
  for (const adult of unit.adults) {
    const facts = unit.maForm1?.people?.[adult.id];
    const p = unit.dependentCare?.persons.find(p => p.personId === adult.id);
    const possibleIncapacity =
      filedIds.includes(adult.id) ||
      Boolean(p?.incapableOfSelfCare) ||
      Boolean(unit.dependentCare?.deemedEarningsMonths?.some(m => m.workerId === adult.id));
    const incapable = facts?.incapableAtYearEnd ?? (possibleIncapacity || facts ? undefined : false);
    const resident = facts?.principalHomeOverHalfYear ?? p?.residenceTestMet ?? (p ? true : undefined);
    if (incapable === false || resident === false || facts?.memberAtYearEnd === false) continue;
    if (incapable === undefined || resident === undefined)
      missing("Confirm year-end incapacity and residence for the spouse.", visitor ? adult.id : undefined);
    count++;
  }
  if (count > 1) missing("Confirm DOR's treatment of both filers on the single spouse oval.");
  return count;
}

function checkFiledRecipients(env: CreditEnvironment, namedRecipients: number) {
  const unit = env.input.filingUnit;
  const lines = federalLines(env.input).additionalLines;
  const legacy = unit.paScheduleDC;
  const positiveLine = [
    lines.careNetExpenses,
    lines.careExcludedBenefits,
    lines.careExpenseBasis,
    lines.careTentativeCredit,
    lines.dependentCareCredit,
    unit.dependentCare?.excludedDependentCareBenefits,
    legacy?.excludedDependentCareBenefits,
  ].some(n => (n ?? 0) > 0);
  // Older saves have one entry per qualifying federal person, including people with zero net expenses.
  const minimum = Math.max(
    legacy?.qualifyingExpenses.length ?? 0,
    lines.careQualifyingPersons ?? 0,
    Number(positiveLine),
  );
  if (!minimum) return;
  const filedIds = unit.maForm1?.filedCarePersonIds;
  // A household worksheet also identifies unpaid children. They can add to
  // the list, but never supply missing identities for a payment or override
  // an explicitly empty list. Standalone filed lines need their own IDs.
  const annual = env.input.federalCareSource === "household" ? annualCarePeople(unit) : undefined;
  const extra = filedIds?.length
    ? annual?.filter(p => !filedIds.includes(p.personId) && netCareExpense(p) === 0).length
    : 0;
  const knownRecipients =
    filedIds !== undefined
      ? filedIds.length + (extra ?? 0)
      : !hasForm2441Lines(lines) || (Boolean(env.selectedUnits) && Boolean(unit.dependentCare))
        ? (annual?.length ?? namedRecipients)
        : 0;
  if (minimum > knownRecipients) missing("Identify the persons on the saved Form 2441 to determine the Form 1 count.");
}

/** Form 1 line 46 counts distinct people, including a qualifying spouse outside Schedule DI. */
export const massachusettsFamily: CreditComponentDefinition = {
  order: 110,
  scope: "filing-unit",
  calculate: (env, { params }) => {
    const { input } = env;
    const unit = input.filingUnit;
    const claim = unit.maForm1;
    if (claim?.paidOverHalfHomeUpkeep === false) return { amount: 0 };
    const tests = {
      young: number(params, "child-age-under", "years"),
      senior: number(params, "dependent-minimum-age", "years"),
      months: number(params, "child-residence-minimum-months", "months"),
      newborn: number(params, "birth-year-age", "years"),
    };
    const people = unit.dependentCare?.persons ?? [];
    const eligibleCare = people.filter(p => {
      const d = unit.dependents.find(d => d.id === p.personId);
      const resident = p.residenceTestMet ?? (!d || d.age === tests.newborn || d.monthsInHome >= tests.months);
      if (!resident || d?.providedOverHalfOwnSupport) return false;
      return unit.adults.some(a => a.id === p.personId)
        ? unit.filingStatus === "married-filing-jointly" && p.incapableOfSelfCare
        : p.incapableOfSelfCare || p.ageAtCare < tests.young;
    });
    if (!claim?.allQualifyingPeopleIdentified) checkFiledRecipients(env, eligibleCare.length);

    const filedIds = claim?.allQualifyingPeopleIdentified ? [] : (claim?.filedCarePersonIds ?? []);
    const visitor = input.federalCareSource === "household" && !!input.jurisdictionInputs.visitorDefaults;
    let count = input.base.filingStatus === "married-filing-jointly" ? spouseCount(unit, filedIds, visitor) : 0;
    const ids = new Set([
      ...unit.dependents.map(d => d.id),
      ...Object.keys(claim?.people ?? {}),
      ...(claim?.allQualifyingPeopleIdentified ? [] : [...people.map(p => p.personId), ...filedIds]),
    ]);
    for (const id of ids) {
      if (unit.adults.some(a => a.id === id)) continue;
      if (
        dependentQualifies(
          unit.dependents.find(d => d.id === id),
          people.find(p => p.personId === id),
          claim?.people?.[id],
          filedIds.includes(id),
          tests,
          visitor ? id : undefined,
        )
      )
        count++;
    }
    if (
      count &&
      claim?.paidOverHalfHomeUpkeep === undefined &&
      input.base.filingStatus !== "head-of-household" &&
      (input.quantities.housingSubsidyStatus === "subsidized" || unit.adults.some(federallyClaimable))
    )
      missing("Confirm that the filer and spouse paid over half the cost of maintaining the home.");
    return { amount: count * number(params, "per-qualifying-person", "USD/year") };
  },
};
