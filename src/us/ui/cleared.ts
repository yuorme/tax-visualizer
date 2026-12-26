import { savedComparisonBills, type UsScenario } from "../contracts/household.ts";
import { propertyAmounts } from "../contracts/property-amounts.ts";
import type { Roster } from "./people.ts";

const labels = new Map(
  Object.entries({
    ksPriorYearRefundAwarded: "KS prior-year refund award",
    ksPriorYearRefundReceived: "KS prior-year refund received",
    propertyReliefAlreadyIncluded: "property relief included in bill",
    annualMortgageInterest: "mortgage interest",
    ohPriorLumpSumRetirementCredit: "OH prior retirement credit",
    ohAnnualLumpSumCarryforward: "OH annual carryforward",
    ohPriorLumpSumDistributionCredit: "OH prior distribution credit",
    miPreviousMonthlyRent: "MI previous monthly rent",
    neForm7203ReservedAmount: "NE Form 7203 reservation",
    neForm7203CertifiedChildIds: "NE certified children",
    riPartialMonthMember: "RI partial-month dependent",
    claimantId: "PA-1000 claimant",
    claimantAge: "PA-1000 claimant age",
    coResidentSpouseAge: "PA-1000 spouse age",
    dependentCare: "dependent care expenses",
  }),
);

// Compare by question, including answers outside the visible card. A person's own row visibly leaves
// with them. Separate records keyed by person (care, pensions, etc.) can also lose just one entry.
function lost(old: unknown, next: unknown): boolean {
  if (old === undefined) return false;
  if (next === undefined) return true;
  if (Array.isArray(old)) return Array.isArray(next) && old.length > next.length;
  if (!old || typeof old !== "object") return false;
  return Object.entries(old).some(([key, value]) => lost(value, get(next, key)));
}
const get = (o: unknown, key: string) =>
  o && typeof o === "object" && Object.hasOwn(o, key) ? Reflect.get(o, key) : undefined;

function answers(s: UsScenario) {
  const { adults, dependents, ...unit } = s.filingUnit;
  const { pa1000, ksHomestead, vtHomestead, annualPropertyBill, ...home } = s.homeOverrides ?? {};
  const { filingUnit, household, homeOverrides, pa1000: claim, ...other } = s;
  return { ...other, ...household, ...home, ...ksHomestead, ...vtHomestead, ...(claim ?? pa1000), ...unit };
}

/** Name only saved answers that actually disappeared. A zero payment is an answer too. */
export function clearedAnswers(before: UsScenario, after: UsScenario) {
  const names = new Set<string>();
  if (
    before.homeOverrides?.annualPropertyBill !== undefined &&
    (before.home !== after.home || after.homeOverrides?.annualPropertyBill === undefined)
  )
    names.add(`${before.home.slice(3)} property tax bill`);
  const named = new Set<string>();
  for (const { state, key } of savedComparisonBills) {
    named.add(key);
    if (before[key] !== undefined && after[key] === undefined) names.add(`${state.slice(3)} comparison bill`);
  }
  const kept = new Set(propertyAmounts(after).map(a => a.key));
  for (const { key, name } of propertyAmounts(before)) {
    named.add(key);
    if (!kept.has(key)) names.add(name);
  }
  const remaining = answers(after);
  for (const [key, old] of Object.entries(answers(before))) {
    if (named.has(key) || !lost(old, get(remaining, key))) continue;
    if (key === "federalEitcReceived" && old === remaining.ksFederalEitcReceived) continue;
    names.add(labels.get(key) ?? key.replace(/([A-Z])/g, " $1").toLowerCase());
  }
  // A recipient can disappear from a continuing earner's row when the prior credit changes.
  for (const adult of before.filingUnit.adults) {
    const next = after.filingUnit.adults.find(a => a.id === adult.id);
    if (!next) continue;
    if (adult.ohPriorRetirementRecipient && !next.ohPriorRetirementRecipient)
      names.add("OH retirement credit recipient");
    if (adult.ohPriorDistributionRecipient && !next.ohPriorDistributionRecipient)
      names.add("OH distribution credit recipient");
  }
  return [...names];
}

/** A choice can discard another answer even when the choice itself was only inferred. */
function clearedByChoice(before: UsScenario, after: UsScenario, control: string) {
  const old = before.homeOverrides?.dcScheduleH;
  const next = after.homeOverrides?.dcScheduleH;
  if (control === "dcEligible" && old?.rentShare && !next?.rentShare) return "DC monthly rent share";
  if (control === "subsidy" && old?.annualRentalSupplement !== undefined && next?.annualRentalSupplement === undefined)
    return "DC annual Title III supplement";
  const [question, n] = control.split("-");
  const unit = before.filingUnit;
  if (
    control === "nmCareClaim" &&
    Object.values(unit.nmPitRc?.qualifyingCare ?? {}).some(rows => rows.length) &&
    lost(unit.nmPitRc?.qualifyingCare, after.filingUnit.nmPitRc?.qualifyingCare)
  )
    return "NM signed days and daily fees";
  if (
    question === "neCertified" &&
    unit.neForm7203CertifiedChildIds?.length &&
    !after.filingUnit.neForm7203CertifiedChildIds
  )
    return "NE certified children";
  const adult = unit.adults[Number(n) - 1];
  if (!adult) return;
  const remaining = after.filingUnit.adults.find(a => a.id === adult.id);
  if (
    (question === "treatment" || question === "neRetiredPublicSafety") &&
    adult.neEligibleHealthPremium !== undefined &&
    remaining?.neEligibleHealthPremium === undefined
  )
    return "NE eligible health premium";
  if (question === "orWbfMethod") {
    const hours = before.orWbfHours?.[adult.id];
    const now = after.orWbfHours?.[adult.id];
    if ((typeof hours === "number" || Array.isArray(hours)) && (now === undefined || now === "untracked-flat"))
      return "OR assessable hours";
  }
}

/** The action decides when Undo is available. Its scope never depends on the wording of the notice. */
export function undoableChange<T extends { draft: { scenario: UsScenario }; work?: { roster: Roster } }>(
  snapshot: T,
  after: UsScenario,
  roster?: Roster,
  edited?: string,
) {
  const before = snapshot.draft.scenario;
  const old = before.filingUnit;
  const unit = after.filingUnit;
  // An unfinished person already has a row and can have pay, even before counting in the total.
  const rows = snapshot.work?.roster;
  const children = rows?.dependents ?? old.dependents.map(d => d.id);
  const child = children.findIndex(id => !(roster?.dependents.includes(id) ?? unit.dependents.some(p => p.id === id)));
  const bill = before.homeOverrides?.annualPropertyBill;
  const comparison = savedComparisonBills.find(({ key }) => before[key] !== undefined && before[key] !== after[key]);
  let action: string;
  if ((rows ?? old).adults.length > (roster ?? unit).adults.length) action = "Removed spouse";
  else if (child >= 0) action = `Removed child ${child + 1}`;
  else if (before.home !== after.home) action = "Changed home state";
  else if (before.tenure !== after.tenure)
    action = after.tenure === "owner" ? "Switched to owning" : "Switched to renting";
  else if (bill !== undefined && bill !== after.homeOverrides?.annualPropertyBill) action = "Changed property tax bill";
  else if (comparison) action = `Changed ${comparison.state.slice(3)} comparison bill`;
  else if (
    before.homeOverrides?.njEmbeddedRelief !== undefined &&
    after.homeOverrides?.njEmbeddedRelief === undefined &&
    after.homeOverrides?.propertyReliefAlreadyIncluded === false
  )
    action = "Changed NJ property relief";
  else if (
    old.ohPriorLumpSumRetirementCredit &&
    !unit.ohPriorLumpSumRetirementCredit &&
    (old.ohAnnualLumpSumCarryforward !== undefined || old.adults.some(a => a.ohPriorRetirementRecipient))
  )
    action = "Changed OH prior retirement credit";
  else if (
    old.ohPriorLumpSumDistributionCredit &&
    !unit.ohPriorLumpSumDistributionCredit &&
    old.adults.some(a => a.ohPriorDistributionRecipient)
  )
    action = "Changed OH prior distribution credit";
  else if (
    old.miPreviousMonthlyRent !== undefined &&
    unit.miPreviousMonthlyRent === undefined &&
    (unit.miNoMove !== old.miNoMove || edited === "us-topic-miNoMove")
  )
    action = "Changed MI rental history";
  else {
    const lost = edited && clearedByChoice(before, after, edited.replace(/^us-topic-/, ""));
    if (lost) return { snapshot, message: `Cleared ${lost}.` };
    return;
  }
  const names = clearedAnswers(before, after);
  return { snapshot, message: `${action}.${names.length ? ` Cleared ${names.join(", ")}.` : ""}` };
}
