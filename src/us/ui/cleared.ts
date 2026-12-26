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
    neEligibleHealthPremium: "NE eligible health premium",
    ohPriorRetirementRecipient: "OH retirement credit recipient",
    ohPriorDistributionRecipient: "OH distribution credit recipient",
    dcRentShare: "DC monthly rent share",
    eligibleClaimantIds: "DC qualifying payers",
    annualRentalSupplement: "DC annual Title III supplement",
    qualifyingCare: "NM signed days and daily fees",
    orWbfHours: "OR assessable hours",
    meCareProviderExpenses: "ME regular and Star 5 care expenses",
    caRenterEligible: "CA renter eligibility",
    assessedSpouseCount: "MA assessed spouse count",
    dcClaimant: "DC Schedule H claimant",
    dcClaimantAge: "DC Schedule H claimant age",
    paCityIncomeTaxPercentOfGross: "PA city income tax percent of gross",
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
  const { adults, dependents, nmPitRc, maForm1, ...unit } = s.filingUnit;
  const { dcScheduleH, pa1000, ksHomestead, vtHomestead, annualPropertyBill, ...home } = s.homeOverrides ?? {};
  const { filingUnit, household, homeOverrides, pa1000: claim, orWbfHours, ...other } = s;
  const { rentShare, claimantId: dcClaimant, claimantAge: dcClaimantAge, ...housing } = dcScheduleH ?? {};
  return {
    ...other,
    ...household,
    ...home,
    ...ksHomestead,
    ...vtHomestead,
    ...(claim ?? pa1000),
    ...housing,
    dcRentShare: rentShare,
    dcClaimant,
    dcClaimantAge,
    ...nmPitRc,
    ...maForm1,
    ...unit,
  };
}

// Use the saved question's name even when its control is on another card or no longer visible.
function nameOf(key: string) {
  return (
    labels.get(key) ??
    key
      .replace(/([A-Z])/g, " $1")
      .toLowerCase()
      .replace(/^[a-z]{2} /, state => state.toUpperCase())
  );
}

// Some controls store their own answer under a different name. Clearing that answer alone is a direct edit.
const storedAs = new Map(
  Object.entries({
    relief: "propertyReliefAlreadyIncluded",
    subsidy: "housingSubsidyStatus",
    payer: "defaultPremiumPayerId",
    premium: "annualHealthPremium",
    treatment: "healthPremiumTreatment",
    dcEligible: "eligibleClaimantIds",
    dcTaxableRental: "taxablePrivateRental",
    meStar5: "meCareProviderExpenses",
    neReservation: "neForm7203ReservedAmount",
    hiAdultPresenceMonths: "hiPresenceMonths",
    inElderly: "inElderlyClaim",
    okReceived: "okEitcReceived",
    nmPitRcIncome: "additionalHouseholdIncome",
    nmPensionBasis: "pensionBasis",
    nmAge: "custodialYearEndAges",
    nmDays: "qualifyingCare",
    nmFee: "qualifyingCare",
    neParent: "neParentOrLegalGuardian",
    neEnrolled: "neQualifyingCareProgram",
    dcSurvivor: "dcGovernmentSurvivorBenefits",
    ndPension: "ndPensionExclusions",
  }),
);

/** Name only saved answers that actually disappeared. A zero payment is an answer too. */
export function clearedAnswers(before: UsScenario, after: UsScenario, edited = "") {
  const [control, part] = edited.replace(/^us-(topic-)?/, "").split("-");
  const own = storedAs.get(control) ?? control;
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
    if (own !== key && !kept.has(key)) names.add(name);
  }
  const remaining = answers(after);
  for (const [key, old] of Object.entries(answers(before))) {
    if (key === own || named.has(key) || !lost(old, get(remaining, key))) continue;
    // A shorter certificate still answers every child's question. Losing even an empty list resets them all.
    if (key === "neForm7203CertifiedChildIds" && remaining[key] !== undefined) continue;
    if (key === "qualifyingCare" && control === "nmCareClaim" && !Object.keys(old ?? {}).length) continue;
    if (key === "federalEitcReceived" && old === remaining.ksFederalEitcReceived) continue;
    names.add(nameOf(key));
  }
  // The hours and reporting method share one slot, so a method can replace an amount without deleting a key.
  for (const [i, adult] of before.filingUnit.adults.entries()) {
    const earner = `Earner ${i + 1}`;
    const hours = before.orWbfHours?.[adult.id];
    const now = after.orWbfHours?.[adult.id];
    if (
      (typeof hours === "number" || Array.isArray(hours)) &&
      (now === undefined || now === "untracked-flat") &&
      own !== "orWbfHours"
    )
      names.add(`${earner} ${nameOf("orWbfHours")}`);
  }
  for (const list of ["adults", "dependents"] as const) {
    for (const [i, person] of before.filingUnit[list].entries()) {
      const next = after.filingUnit[list].find(p => p.id === person.id);
      if (!next) continue;
      const who = `${list === "adults" ? "Earner" : "Child"} ${i + 1}`;
      for (const [key, value] of Object.entries(person)) {
        const current = get(next, key);
        // Mixed is the classification itself. The Social Security boxes share one group reset.
        if (key === "mixedPensions" || (control.startsWith("socialSecurity") && /socialSecurity/i.test(key))) continue;
        if (!lost(value, current) && (current !== "unclassified" || value === current)) continue;
        // A classification can itself hold several independent amounts, including explicit zeros.
        const parts = value && typeof value === "object" && !Array.isArray(value) ? Object.entries(value) : [];
        if (parts.length) {
          for (const [id, amount] of parts)
            if (lost(amount, get(current, id)) && !(own === key && part === id))
              names.add(`${who} ${nameOf(key)} ${nameOf(id)}`);
        } else if (key !== own) names.add(`${who} ${nameOf(key)}`);
      }
    }
  }
  return [...names];
}

/** Household and bill changes always offer Undo. Any other edit must have discarded a separate answer. */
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
  let action: string | undefined;
  if ((rows ?? old).adults.length > (roster ?? unit).adults.length) action = "Removed spouse";
  else if (child >= 0) action = `Removed child ${child + 1}`;
  else if (before.home !== after.home) action = "Changed home state";
  else if (before.tenure !== after.tenure)
    action = after.tenure === "owner" ? "Switched to owning" : "Switched to renting";
  else if (bill !== undefined && bill !== after.homeOverrides?.annualPropertyBill) action = "Changed property tax bill";
  else if (comparison) action = `Changed ${comparison.state.slice(3)} comparison bill`;
  const names = clearedAnswers(before, after, edited);
  if (!action && !names.length) return;
  const message = [action && `${action}.`, names.length && `Cleared ${names.join(", ")}.`].filter(Boolean).join(" ");
  return { snapshot, message };
}
