import { comparisonBills, type UsScenario } from "../../contracts/household.ts";
import type { Jurisdiction } from "../../contracts/values.ts";
import { at, type Field, holdsRows, keysOf } from "./paths.ts";

/** `person/<id>`, `row/<field>`, `bill/<state>/<version>` or `answer/<field>`. Its boxes count together. */
export type GroupId = string;

export const care = "filingUnit/dependentCare/persons";
export const homeBill = "homeOverrides/annualPropertyBill";
/** Whether a field is this one or lies inside it. */
export const within = (field: Field, start: Field) => field === start || field.startsWith(`${start}/`);

const fields = (text: string): Field[] => text.trim().split(/\s+/);
const atHome = (text: string) => fields(text).map(key => `homeOverrides/${key}`);

/** Where the household keeps answers under a person's id. */
export const people = fields(`
  filingUnit/adults filingUnit/dependents ${care} nmCoveredQuarters orWbfHours filingUnit/paDescendantRelationships
  filingUnit/maForm1/people filingUnit/nmPitRc/custodialYearEndAges filingUnit/nmPitRc/qualifyingCare
  homeOverrides/moPensions
`);
/** Lists of people copied from a filed form. The form still names somebody who has left. */
const filed = fields("filingUnit/neForm7203CertifiedChildIds filingUnit/maForm1/filedCarePersonIds");
/** Lists of people that end with the person. */
export const chosen = atHome("dcDisabilityClaimants dcScheduleH/eligibleClaimantIds");

/** Answers that name one person. */
export const choices = fields(`
  filingUnit/defaultPremiumPayerId filingUnit/ohMedicalPremiums/longTermCareInsuredId
  homeOverrides/dcScheduleH/claimantId
`);

export function personOf(field: Field) {
  const place = [...people, ...filed, ...chosen].find(start => field.startsWith(`${start}/`));
  return place && keysOf(field)[keysOf(place).length];
}

/** Amounts that describe one state's property bill. A new bill needs new ones. */
export const billAmounts: Record<Field, Jurisdiction> = {
  "filingUnit/maEligiblePropertyTax": "US-MA",
  "filingUnit/riEligibleTax": "US-RI",
  "filingUnit/meDeferredTax": "US-ME",
  "filingUnit/meEligiblePropertyTax": "US-ME",
  "filingUnit/ilEligiblePropertyTax": "US-IL",
};
export const homeBillAmounts = atHome(`
  njEmbeddedRelief wvSctcTax inLakeResidentialCreditClaimed ksHomestead/eligibleGeneralPropertyTax
  ksHomestead/deductiblePropertyTaxPaid ksHomestead/timelyPaidTax
`);
/** These describe the home rather than the amount, so they last until the bill is cleared. */
export const homeBillFacts = atHome(`
  propertyReliefAlreadyIncluded ksPriorYearRefundReceived ksPriorYearRefundAwarded ksRefundAdvance ksHomestead
`);
const paHousing = "qualifyingRentPaid qualifyingPropertyTaxPaid landlordPaidTaxOrPilt supplementalCityResident";
/** Answers about the housing payment that end with it. */
export const housingAnswers = [
  homeBill,
  ...comparisonBills.map(({ key }) => key),
  ...Object.keys(billAmounts),
  ...homeBillAmounts,
  ...homeBillFacts,
  ...fields(`
    household/annualMortgageInterest filingUnit/nyTaxableRental filingUnit/nyResidenceMonths
    filingUnit/nyRealPropertyValue filingUnit/okPropertyClaim nhHomesteadRelief
  `),
  ...fields(paHousing).flatMap(key => [`pa1000/${key}`, `homeOverrides/pa1000/${key}`]),
  ...atHome(`
    dcDisabledOwner wiPropertyTaxPaid miHomesteadTaxableValueExcludingFarmland miHomeHeating mnHomesteadRefundReceived
    nhHomesteadRelief ndPropertyRelief dcScheduleH/eligibleClaimantIds dcScheduleH/rentShare
    dcScheduleH/priorDcOwnerMonths dcScheduleH/finalDcRentalMonths dcScheduleH/priorDcRentalMonths
    dcScheduleH/taxablePrivateRental dcScheduleH/annualRentalSupplement
  `),
];

const comparisonBill = /^(..)ComparisonPropertyBill$/;
export function billState(field: Field, homeState: Jurisdiction) {
  const compared = comparisonBill.exec(field)?.[1];
  if (compared) return `US-${compared.toUpperCase()}`;
  if ([homeBill, ...homeBillAmounts, ...homeBillFacts].some(start => within(field, start))) return homeState;
  return billAmounts[field];
}

/** The group a box belongs to. Undefined for the choices that have an action of their own. */
export function groupOf(
  { household, bills }: { household: UsScenario; bills: Record<string, number> },
  field: Field,
): GroupId | undefined {
  const keys = keysOf(field);
  // Who pays the DC rent is one question about two people.
  const split = "homeOverrides/dcScheduleH";
  if (within(field, split)) return `answer/${split}@${household.home}`;
  const row = keys.findIndex(key => /^row-\d+$/.test(key));
  if (row > 0 && holdsRows(keys.slice(0, row))) return `row/${at(...keys.slice(0, row + 1))}`;
  const person = personOf(field);
  if (person !== undefined) return keys.at(-1) === "id" || keys.at(-1) === "personId" ? undefined : `person/${person}`;
  const state = billState(field, household.home);
  if (state) return `bill/${state}/${bills[state] ?? 0}`;
  if (["country", "year", "home", "tenure", "filingUnit/filingStatus"].includes(field)) return undefined;
  const answer = at(...keys.slice(0, 2));
  return `answer/${answer}${keys[0] === "homeOverrides" ? `@${household.home}` : ""}`;
}
