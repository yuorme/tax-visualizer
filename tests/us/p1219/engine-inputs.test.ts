import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import { z } from "zod";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { jurisdictionNames } from "../../../src/ui/country/jurisdiction-names.ts";
import { comparisonBills, scenarioSchema, type UsScenario } from "../../../src/us/contracts/household.ts";
import { regions } from "../../../src/us/data/load.ts";
import { familyLimits } from "../../../src/us/engine/household/blank-answers.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { topicNames, viewSchema } from "../../../src/us/ui/topics/view.ts";
import { startingDraft } from "../../../src/us/ui/wages/draft.ts";
import { wageComparison } from "../../../src/us/ui/wages/estimate.ts";

// Start at the engine boundary. Follow unions, arrays and per-person records, including
// fields that can't be entered on this page. A field inside a filed form still needs its
// own decision. The same key on a different person or subform isn't covered by accident.
type Schema = {
  properties?: Record<string, Schema>;
  items?: Schema;
  additionalProperties?: Schema | boolean;
  anyOf?: Schema[];
  oneOf?: Schema[];
  type?: string;
  enum?: string[];
};
const leaves = new Map<string, Schema>();
function fields(node: Schema, path = ""): string[] {
  const children = Object.entries(node.properties ?? {}).flatMap(([key, child]) =>
    fields(child, path ? `${path}.${key}` : key),
  );
  if (node.items) children.push(...fields(node.items, path));
  if (typeof node.additionalProperties === "object") children.push(...fields(node.additionalProperties, path));
  for (const variant of node.anyOf ?? node.oneOf ?? []) children.push(...fields(variant, path));
  if (!children.length && (!leaves.has(path) || node.enum || node.type === "boolean")) leaves.set(path, node);
  return children.length ? children : [path];
}

// States are the scope for the materiality probe below. A federal change can affect
// every column. A control defaults to the field name, before earner/child suffixes.
// A reason describes why there is no assumed answer to show (including filed-only inputs).
type Fact = { states: string; value: string; control?: string; entry?: string; reason?: string };
const facts = new Map<string, Fact>();
const all = "all";
const adult = "filingUnit.adults";
const dependent = "filingUnit.dependents";
const unit = "filingUnit";
const local = "homeOverrides";
function group(prefix: string, states: string) {
  function record(keys: string, value: string, control: boolean | string, entry?: string, reason?: string) {
    for (const key of keys.split(/\s+/)) {
      const path = [prefix, key].filter(Boolean).join(".");
      const id = control === true ? key.split(".").at(-1) : control || undefined;
      assert.ok(!facts.has(path), path);
      facts.set(path, { states, value, control: id, entry: entry ?? (reason ? undefined : id), reason });
    }
  }
  return {
    box: (keys: string, value: string, id?: string) => record(keys, value, id ?? true),
    limit: (keys: string, value: string, entry: string) => record(keys, value, false, entry),
    omit: (keys: string, value: string, why: string, control: boolean | string = false) =>
      record(keys, value, control, undefined, why),
  };
}
const statesWithParcel =
  "AK AL AR AZ CA CO CT DE FL GA HI IA ID IL IN KS KY LA MA MD ME MI MN MO MS MT NC NE NH NJ NM NY OH OK OR PA RI SC SD TN TX UT VA VT WA WI WV WY";
const scenario = group("", all);
scenario.omit(
  "country year residenceAndWork employment",
  "US, 2026, full-year private employment",
  "fixed launch scope",
);
scenario.omit("home", "selected home", "required location", true);
scenario.box("tenure", "own");
group("", statesWithParcel).limit("seniorResidence", "example parcel where eligible", "typical senior’s home");
group("", "NM").box("nmCoveredQuarters", "four covered quarters");
group("", "OR").box("orWbfHours", "full time");
group("", "MD VT").box("housingSubsidyStatus", "unsubsidized when required", "subsidy");
const h = group("household", all);
h.box("homeValue", "home state median or example parcel");
h.box("monthlyQualifyingRent", "home state gross rent benchmark");
h.box("qualifyingRentMonths", "12");
h.box("annualTaxableSpending", "home sales table by income and family size");
h.box("annualMiles", "home miles per driver times adults");
h.box("litresPer100Km", "national driving efficiency");
h.box("annualMortgageInterest annualCharitableGifts annualUnreimbursedMedical", "0");
const u = group(unit, all);
u.box("filingStatus", "single", "filing");
u.omit("eligibleForFilingStatus", "true", "required confirmation");
u.box("defaultPremiumPayerId", "higher earner", "payer");
u.omit("refundableAmericanOpportunityCredit nonrefundableEducationCredit", "0", "optional education claim");
u.omit(
  "excessBenefitRepayment.includedInPriorIncome excessBenefitRepayment.priorTaxDecrease",
  "none",
  "prior return repayment election",
);
const a = group(adult, all);
a.omit("id mixedPensions", "none", "identity or editor invalidation marker");
a.box("age", "35 on first visit", "age");
a.box("eligibleSsn", "yes", "ssn");
a.omit("grossAnnualWages", "example pay then required", "example is labelled on pay form", "wages");
a.box("annualHealthPremium", "benchmark on payer, zero otherwise", "premium");
a.box("healthPremiumTreatment", "before tax when wages permit", "treatment");
a.box("traditional401kAnnual roth401kAnnual", "0");
a.omit("annualQualifyingPension", "0", "additional income", true);
a.omit("unfiledSocialSecurity.gross socialSecurityBenefits.gross", "0", "additional income", "socialSecurityGross");
a.box(
  "unfiledSocialSecurity.nontaxable socialSecurityBenefits.nontaxable",
  "gross less taxable without repayment",
  "socialSecurityNontaxable",
);
a.box("socialSecurityBenefits.taxable", "federal worksheet", "socialSecurityTaxable");
a.omit(
  "railroadEquivalentBenefits.gross railroadEquivalentBenefits.taxable railroadEquivalentBenefits.nontaxable",
  "none",
  "separate railroad statement",
);
a.limit("legallyBlind", "no", "legal blindness");
a.limit("careFullTimeStudent", "no", "full-time student");
a.limit("januaryFirstBirthday", "no", "birthdays fall after January 1");
a.limit("claimableAsDependent", "no unless Ohio attests otherwise", "dependent claim by others");
a.box("disabilityLine1h", "disability pay before retirement age");
a.box("disabilityPayrollExempt", "yes after six months away");
const d = group(dependent, all);
d.omit("id", "none", "roster identity");
d.omit("age", "required", "age entered with child", "dependent-age");
d.limit("januaryFirstBirthday", "no", "birthdays fall after January 1");
d.box("eligibleSsn", "yes");
d.box("relationship", "child");
d.box("monthsInHome", "12", "months");
d.box("fullTimeStudent permanentlyDisabled", "no");
d.box(
  "eitcQualifyingChild childTaxCreditQualifyingChild otherDependentCreditEligible",
  "ordinary residence, age and support tests",
);
d.box("grossIncome", "below dependent limit or zero for Arkansas", "dependent-income");
d.limit("providedOverHalfOwnSupport", "no", "support");
const care = group("filingUnit.dependentCare", all);
care.omit("persons.personId", "none", "named care recipient", "care-person");
care.omit("persons.ageAtCare", "required", "age entered with care row", "care-age");
care.limit("persons.residenceTestMet", "months at home or since birth", "Care eligibility follows");
care.omit("persons.incapableOfSelfCare", "no", "explicit checkbox", "care-incapable");
care.omit("persons.netExpenses", "0", "optional care expense", "care-expenses");
care.omit("excludedDependentCareBenefits", "0", "optional benefit", "care-excluded");
care.limit(
  "deemedEarningsMonths.workerId deemedEarningsMonths.month deemedEarningsMonths.actualEarnedIncome deemedEarningsMonths.reason",
  "no deemed earnings unless needed for nonworking spouse",
  "monthly earnings",
);

for (const state of "AL AR AZ CA CT DE GA ID IN KS MA MD ME MI MN MS NC NE NM NY OR PA RI SC VA VT WI WV".split(" "))
  group(adult, state).box(state.toLowerCase() + "Pension", "ordinary private pension");
for (const state of "KY LA OK".split(" ")) group(adult, state).box(state.toLowerCase() + "ExemptPension", "0");
for (const state of ["KS", "NE"])
  group(adult, state).box(
    state.toLowerCase() + "ExemptPension",
    "0 unless classified",
    state.toLowerCase() + "Pension",
  );
const person = (state: string) => group(adult, state);
const family = (state: string) => group(unit, state);
const child = (state: string) => group(dependent, state);
const home = (state: string) => group(local, state);
person("CA").box("caSeniorHead", "no");
person("DE").box("deDisabled", "no");
person("GA").box("gaRetirementDisability", "no");
person("HI").box("hiDisability", "no");
person("HI").box("hiPresenceMonths", "12", "hiAdultPresenceMonths");
person("HI").box("hiExemptPension", "entire federal pension");
person("IA").omit(
  "iaSurvivorPensions.amount iaSurvivorPensions.beneficiary iaSurvivorPensions.inheritedIra iaSurvivorPensions.decedentWouldQualifyByAgeOrDisability iaSurvivorPensions.coveredPublicSafetyPlan",
  "none",
  "survivor statement only",
);
person("IA").limit("iaDisabledForPensionExclusion", "no", "disability exclusion");
person("ID").box("idFoodMonths", "full year");
person("ID").omit("idRailroadNet idRailroadDisabilityWages", "0", "additional railroad statement", true);
person("IN").box(
  "inPension.military inPension.railroad inPension.railroadExtra inPension.civil inPension.survivor inPension.disability",
  "0",
  "inPension",
);
person("IN").box("inElderlyClaim.residentMonths", "12", "inElderly-residentMonths");
person("IN").box("inElderlyClaim.prisonDays", "0", "inElderly-prisonDays");
person("LA").omit("laHomeAdaptations", "0", "optional expense", true);
person("MD").omit("mdReaderExpenses", "0", "optional expense", true);
person("MI").box("miSpecialExemption", "no");
person("MI").box("miCityQualifiedPension", "ordinary employer benefit");
person("MN").box("mnDisabilityIncome", "0");
person("ND").box(
  "ndPensionExclusions.railroad ndPensionExclusions.peaceOfficer ndPensionExclusions.military",
  "0",
  "ndPensionExclusions",
);
person("NE").box("neRetiredPublicSafety", "no");
person("NE").box("neEligibleHealthPremium", "eligible premium share");
person("NE").omit("neApprovedStaffLevel neCertifiedStaffCredit", "none", "optional certified staff credit");
person("NJ").box("njDisabled njPensionDisability", "no");
person("NJ").box("njPriorDisability", "no unless prior benefit evidence");
person("NJ").box("njTaxablePension", "federal taxable pension");
person("NJ").box("njGrossPension", "federal pension when state amount unknown", "njTaxablePension");
person("NY").box("nyAfterBirthday", "half in qualifying year, otherwise none or all");
person("NY").box("nyExemptPension nyIneligiblePension", "ordinary private pension", "nyPension");
person("NY").box("nyDisabilityLine5 nyDisabilityPay", "0");
person("NY").omit("nyDisabilityOverlap", "bounded", "only with a filed disability exclusion", true);
person("OH").box("ohPriorRetirementRecipient ohPriorDistributionRecipient", "older spouse with prior election");
person("OH").omit("ohLumpSum", "none", "optional lump sum election", true);
person("OH").limit("ohExemptionAllowableToAnother", "no", "dependent claim by others");
person("OH").box("ohRetirementIncome", "entire taxable pension");
person("OH").limit("ohAdultMunicipalWages", "half in birthday year", "municipal birthday wages");
person("OR").box("orPriorService", "0");
person("OR").omit("orTotalService", "none", "needs pre-1991 federal service", true);
person("OR").box("orMedical", "equal share of unassigned expenses");
person("OR").box("orSevereDisability", "no");
person("PA").box("paLocalTaxablePension", "state taxable compensation");
person("PA").box("paTaxablePension", "0 for ordinary pension", "paPension");
person("SC").box("scMilitaryPortion", "ordinary private pension", "scPension");
person("VA").box("vaDisabilityIncome", "0");
person("VA").omit("vaFuneralPremium", "0", "optional expense", true);
person("VT").box("vtVeteran", "no");
person("WI").box("wiBlindTransport", "0");
person("WV").box("wvDisabled wvSurvivor", "none");

child("HI").box("hiPresenceMonths", "months at home");
child("HI").box("hiGestationPresence", "yes");
child("ID").box("idFoodMonths", "months at home");
child("LA").limit("laCertifiedCareStars", "0", "certified child care ratings");
child("MI").limit("miDisabilityExemptionClaimed", "no", "child disability exemption");
child("IN NE").limit(
  "inLegalGuardianship",
  "no Indiana guardianship, Nebraska uses relationship or parent answer",
  "legal guardian",
);
child("NE").box("neQualifyingCareProgram", "no", "neEnrolled");
child("NE").box("neParentOrLegalGuardian", "from relationship", "neParent");
child("OH").limit("ohDependentExemption", "federal dependent credit eligibility", "dependent exemption");
child("OK").box("okSalesResident", "yes");
child("OR").limit("orWfhdcHouseholdMember", "residence and custody", "care household");

family("AR").limit("ar2441.firstSpouseWageAddition", "higher earner receives excess", "care benefit allocation");
family("AR").limit(
  "ar2441.attendance.approvedDays ar2441.attendance.otherDays",
  "no approved days",
  "certified care attendance",
);
family("AZ").box("azSharedHome azTitleXvi", "no");
family("AZ").box("azPtcHouseholdIncome", "wages and non-railroad pensions");
family("AZ").box("azForm201 azLotForm201", "0");
family("CA").box("caRenterEligible", "yes");
family("CA").limit("dependentCare.caServiceLocation", "California", "care in California");
family("CT").box("ctRenterGrant", "0 or estimated grant");
family("CT").omit("ctRailroadRemainder", "bounded", "mixed railroad and Social Security statement", true);
family("IA").omit("iaClaimsEarlyChildhoodDevelopment", "no", "alternative credit election");
family("KS").box("ksFederalEitcReceived", "0");
family("LA").box("laOtherFamilyIncome", "0");
family("MA").box("maEligiblePropertyTax", "full bill");
family("MA").box("maTaxableRental", "yes");
family("MA").box("maAssessedValue", "home value or parcel assessment");
family("MA").box("maAdditionalIncome maWaterSewer", "0 or parcel amount");
const form = group("filingUnit.maForm1", "MA");
form.limit("paidOverHalfHomeUpkeep", "yes", "over half the home upkeep");
form.limit("allQualifyingPeopleIdentified", "yes", "unlisted care recipients");
form.limit(
  "people.dependency people.ageAtYearEnd people.permanentlyDisabled people.incapableAtYearEnd people.memberAtYearEnd people.principalHomeOverHalfYear",
  "from federal claims, age, care needs and months at home",
  "child and family credit",
);
form.omit(
  "assessedSpouseCount exclusionSource filedCarePersonIds",
  "none",
  "assessment or filed care reconciliation only",
);
family("MD").box("mdRtcEligible", "age test");
family("MD").box("mdRtcIncome", "current wages, pensions and benefits");
family("MD").box("mdPensionDisability", "no");
family("ME").limit("meEligiblePropertyTax", "full bill", "payment toward the property tax credit");
family("ME").box("meDeferredTax", "0");
family("ME").box("meDisabledVeteran", "no");
family("ME").box("meCareProviderExpenses.star5", "0", "meStar5");
family("ME").box("meCareProviderExpenses.regular", "remainder", "meStar5");
family("ME").limit("meAdultCareExpenses", "none outside federal care", "adult day care");
family("IL").limit("ilEligiblePropertyTax", "full bill", "property tax toward the credit");
family("MI").omit("miCityOtherIncome", "none", "additional city income", true);
family("MI").box("miNoMove", "yes");
family("MI").box("miPreviousMonthlyRent", "current rent after a move");
family("MI").box("miOtherReceipts miAdditionalPremiums miPublicAssistance", "0");
family("MN").omit("mnClaimsLicensedDayCareExpenses", "no", "separate licensed provider claim");
family("MN").box("mnRenterDisabled", "no");
family("NE").box("neForm7203ReservedAmount", "0", "neReservation");
family("NE").box("neForm7203CertifiedChildIds", "eligible children when funds reserved", "neCertified");
family("NJ").limit("njFirstWorkerExcludedCareBenefits", "higher earner received all", "care benefit allocation");
family("NJ").limit("njTaxableCareBenefits", "all excluded benefits", "employer-funded care exclusions");
family("NJ").box("njSpecialExclusion", "no");
family("NJ").box("njTaxableRental", "yes");
family("NJ").box("njTaxableRecovery", "0");
family("NJ").box("njPropertyPayments", "estimated prior relief");
family("NJ").box("njWorksheetH", "uncapped eligible bill");
family("NM").box("nmLotRent", "0");
family("NM").box("nmMedical", "eligible expenses");
family("NM").box("nmPitRcRent", "full rent");
family("NM").box("nmRebateCounty", "population weighted average");
family("NM").box("nmPitRc.pensionBasis", "0", "nmPensionBasis");
family("NM").box("nmPitRc.additionalHouseholdIncome", "0", "nmPitRcIncome");
family("NM").box("nmPitRc.qualifyingCare.days nmPitRc.qualifyingCare.dailyFee", "no qualifying days", "nmCareClaim");
family("NM").omit(
  "nmPitRc.allPaymentsInCareClaim nmPitRc.custodialYearEndAges",
  "none",
  "additional care statement only",
);
family("NY").box("nyTaxableRental", "yes");
family("NY").box("nyResidenceMonths", "12");
family("NY").box("nyRealPropertyValue", "home value");
family("NY").limit("nycCareResidence", "full year unless city override", "NYC child care residency");
family("NY").omit(
  "nycCareResidence.status nycCareResidence.cityTax nycCareResidence.residentIncomeShare",
  "none",
  "part-year return",
);
family("NY").limit("dependentCare.persons.nyAgeAtYearEnd", "December age", "care recipient");
family("NY").limit(
  "nyCareWorksheet.qualifyingPersons nyCareWorksheet.netExpenses nyCareWorksheet.underFourDependentExpenses",
  "computed from care roster",
  "listed recipients and expenses",
);
family("OH").box("ohPriorLumpSumRetirementCredit ohPriorLumpSumDistributionCredit", "no");
family("OH").box("ohAnnualLumpSumCarryforward", "0");
family("OH").limit(
  "ohMedicalPremiums.withoutMedicareOrEmployerPlan ohMedicalPremiums.longTermCare ohMedicalPremiums.includedInOtherMedical",
  "0",
  "medical premiums",
);
family("OH").omit(
  "ohMedicalPremiums.federalEligibleLine1 ohMedicalPremiums.federalEligibleLongTermCare ohMedicalPremiums.longTermCareInsuredId ohMedicalPremiums.line3IncludedInOtherMedical",
  "none",
  "only with classified premiums",
);
family("OK").box("okOtherReceipts", "0");
family("OK").box("okSalesClaim", "ordinary");
family("OK").box("okPropertyClaim", "age test");
for (const key of ["federal", "oklahoma"]) family("OK").box("okEitcReceived." + key, "0", "okReceived-" + key);
family("OK").omit("okPriorYearEic.earnedIncome okPriorYearEic.agi", "none", "prior year election");
family("OR").box("orRetirementHouseholdIncome", "federal income excluding taxable benefits");
family("OR").limit(
  "dependentCare.persons.orAgeOnJanuary1",
  "year-end age less one unless born January 1",
  "January 1 age",
);
family("OR").limit("dependentCare.orCareAlsoClaimedAsMedical", "no", "medical and care expense overlap");
family("OR").omit("dependentCare.orStudentCare", "none", "separate student care claim");
family("PA").limit("paDescendantRelationships", "grandchild", "Schedule SP");
family("PA").limit(
  "paScheduleDC.qualifyingExpenses paScheduleDC.receivedFederalCredit paScheduleDC.excludedDependentCareBenefits paScheduleDC.earnedIncomeLimit",
  "federal care worksheet",
  "federal care claim",
);
family("RI").box("riPropertyClaim", "age only");
family("RI").box("riAdditionalMember riPartialMonthMember", "no");
family("RI").box("riLandRent riAdditionalIncome", "0");
family("RI").box("riEligibleTax", "bill plus land rent equivalent");
family("RI").box("riEligibleRent", "full rent");
family("SC").limit("scFirstSpouseCareWageAddition", "higher earner receives excess", "care benefit allocation");
family("VT").box("vtVeteran", "no", "vtVeteran");
family("WI").box("wiAdditionalHomesteadIncome", "0");
family("WI").box("wiRentIncludesHeat", "yes");
family("WI").box("wiHomesteadDisabled", "no");
family("WI").limit("wiPriorHomesteadRepayment", "0", "prior homestead claims");
family("WI").limit("wiFirstSpouseCareWageAddition", "higher earner receives excess", "care benefit allocation");
family("WV").box("wvHeptcOtherIncome", "0");

home(all).omit("home year", "same as scenario", "override identity");
home(all).box("annualPropertyBill", "typical bill or senior example");
home(all).box("propertyReliefAlreadyIncluded", "assessor relief included when applicable", "relief");
// Only rates with a nonzero launch charge produce a row.
home(
  "AK AL AR AZ CA CO CT FL GA HI IA ID IL IN KS KY LA MA MD ME MI MN MO MS NC ND NE NJ NM NV NY OH OK PA RI SC SD TN TX UT VA VT WA WI WV WY",
).box("combinedSalesPercent", "local estimate");
home("IA IN KY MD OH").box("countyEffectivePercentOfGross", "local estimate");
home("AL CO DE IA KY MD MI MO NY OH OR PA WV").box("cityEffectivePercentOfGross", "local estimate");
// The editor cannot collect these two comparison bills yet (#1113).
for (const state of ["IL", "ME"])
  group("", state).limit(
    state.toLowerCase() + "ComparisonPropertyBill",
    "typical bill",
    "Property tax bill (home only)",
  );
for (const state of "PA OK NM AL AR CA DE FL GA ID KY MS NC SC TX VA WA MA RI".split(" "))
  group("", state).box(state.toLowerCase() + "ComparisonPropertyBill", "typical bill or senior example");
for (const prefix of ["", local + "."]) {
  const pa = group(prefix + "pa1000", "PA");
  pa.limit("claimantId claimantAge coResidentSpouseAge", "older spouse applies at actual age", "PA-1000 claimant");
  pa.box("widowedDuringYear permanentlyDisabledUnableToWork supplementalCityResident", "no");
  pa.omit("widowedDays", "none", "only with bereavement");
  pa.box("householdIncomeLine13", "wages, pensions and half net benefits");
  pa.box("landlordPaidTaxOrPilt", "yes");
  pa.box("qualifyingPropertyTaxPaid", "full bill");
  pa.box("qualifyingRentPaid", "full rent");
  const nh = group(prefix + "nhHomesteadRelief", "NH");
  nh.box("assessedValueAfterExemptions", "parcel assessment", "nhDp8Assessment");
  nh.box("qualifyingHomesteadPercent", "parcel share", "nhDp8Share");
  nh.box("equalizationRatio stateEducationTaxPerThousand", "town rates", "nhDp8Town");
}
group("nhHomesteadRelief", "NH").box("town", "Manchester on example", "nhDp8Town");
home("CT").omit("ctVehiclePropertyTaxPaid", "0", "optional vehicle tax");
home("IA").limit(
  "iaRentReceipts.baseYear iaRentReceipts.householdIncome iaRentReceipts.qualifyingRent iaRentReceipts.ageAtBaseYearEnd iaRentReceipts.totallyDisabledAtBaseYearEnd",
  "no receipts or example history",
  "rent reimbursement",
);
home("IN").box("inLakeResidentialCreditClaimed", "no");
home("IN").limit("inCountyFips", "weighted counties", "county income tax");
home("KS").box("ksRefundAdvance", "0");
home("KS").box("ksPriorYearRefundAwarded", "no advance assumed", "ksRefundAdvance");
home("KS").omit("ksPriorYearRefundReceived", "unknown", "legacy receipt replaced by award history");
const ks = group("homeOverrides.ksHomestead", "KS");
ks.box("federalEitcReceived", "0", "ksFederalEitcReceived");
ks.box("eligibleGeneralPropertyTax", "bill before advances");
ks.box("deductiblePropertyTaxPaid", "deductible bill after advances");
ks.box("priorYearRefundAwarded", "no advance assumed", "ksRefundAdvance");
ks.omit("priorYearRefundReceived", "unknown", "legacy receipt replaced by award history");
ks.box("refundAdvance", "0", "ksRefundAdvance");
ks.limit("eligibleSocialSecurityAndSsi", "full benefits", "disability and SSI adjustments");
ks.limit("svrBaseYear svrBaseYear.value svrBaseYear.tax", "example or none", "earlier appraisal and bill");
ks.omit("svrQualification", "unknown", "only with special eligibility", true);
ks.omit(
  "wagesOrKansasAgi otherTaxableIncome additionalPensionsAndRailroad assistance otherHouseholdIncome disabilityVeteranOrSurvivorQualification timelyPaidTax svrOtherKansasAgi otherClaimFiled",
  "no separate adjustments",
  "filed claim or other income",
);
home("MD").limit("marylandLocality", "weighted local tax", "county income tax");
home("MI").box("miHomesteadTaxableValueExcludingFarmland", "estimated share of market value");
home("MI").omit("miFarmland.agreementTax miFarmland.otherEligibleTax", "none", "farm agreement only");
home("MI").limit(
  "miHomeHeating.billing miHomeHeating.exemptions miHomeHeating.billedCosts",
  "no heating claim",
  "home heating",
);
home("MN").limit(
  "mnHomesteadRefundReceived.specialOnly mnHomesteadRefundReceived.priorYearHouseholdIncome mnHomesteadRefundReceived.qualifyingLotRent mnHomesteadRefundReceived.specialRefund.adjustedPriorPropertyTax mnHomesteadRefundReceived.specialRefund.improvementsAndExclusionsPercent",
  "example prior income and regular refund only",
  "property tax refund",
);
home("MN").omit(
  "mnPriorYearPropertyTaxRefund.amountReceived mnPriorYearPropertyTaxRefund.federallyTaxableAmount",
  "none",
  "filed refund statement",
);
home("MN").limit("mnPaidLeaveWithheld", "maximum employee share", "paid leave");
home("MN").omit("mnPaidLeaveEmployerPickup", "0", "additional W-2 amount requires actual withholding");
home("MO").limit("moPtcEligible", "no special qualification", "disability, veteran or survivor");
home("MO").limit("moPensions.public moPensions.military moPensions.railroad", "0", "special pension types");
const nd = group("homeOverrides.ndPropertyRelief", "ND");
nd.limit("tenure primaryResidenceApproved paidInFullByDiscountDeadline", "typical parcel", "property tax bill");
for (const prefix of ["", "homestead.", "mobileHomeLotRefund."])
  nd.omit(
    [
      "applicantAge",
      "permanentlyTotallyDisabled",
      "adjustedHouseholdIncome",
      ...(prefix === "homestead." ? ["taxableAssessedValue", "millRate"] : ["annualEligibleRent"]),
    ]
      .map(key => prefix + key)
      .join(" "),
    "none",
    "separate relief application",
  );
home("NE").box("nePtcQualifiedPaid", "0 or estimated community college share");
home("NJ").box("njEmbeddedRelief", "0");
home("OH").limit(
  "ohSchoolDistrict.base ohSchoolDistrict.ratePercent ohMunicipalRatePercent ohMunicipalBase.kind ohMunicipalBase.municipality ohMunicipalBase.exemptIncome ohMunicipalBase.deductionAddbacks",
  "local estimate",
  "city income tax",
);
home("PA").box("paCityIncomeTaxPercentOfGross", "local estimate", "cityEffectivePercentOfGross");
home("VT").limit("vtAnnualUnitNetRent", "whole rent after subsidy", "rent paid by other occupants");
home("VT").limit(
  "vtHomestead.listedHousesiteValue vtHomestead.educationRatePercent vtHomestead.municipalRatePercent vtHomestead.commonLevelOfAppraisal vtHomestead.incomeSpendingAdjustment vtHomestead.householdIncomeLineZ",
  "example parcel history",
  "housesite history",
);
home("WI").box("wiPropertyTaxPaid", "full bill");
home("WV").box("wvSctcTax", "0 or senior parcel amount");

const dc = "DC has no launch total";
person("DC").omit("dcGovernmentSurvivorBenefits", "none", dc);
family("DC").omit(
  "dcRental.housing dcRental.eligibleClaimantIds dcRental.rentShare.id dcRental.rentShare.monthly dcRental.annualRentalSupplement dcScheduleN.claimantId dcScheduleN.minorChildrenLivingApartUnderOrder dcScheduleN.courtOrderDays dcScheduleN.governmentCollection dcScheduleN.currentSupportDue dcScheduleN.supportPaidByYearEnd dependentCare.persons.netExpenses.qualifiedDcFacility dependentCare.persons.netExpenses.serviceMonth dependentCare.persons.netExpenses.amountPaid",
  "none",
  dc,
);
child("DC").omit(
  "dcChildCare.birthMonth dcChildCare.receivedDistrictSubsidy dcChildCare.claimedByAnotherTaxpayer dcChildCare.payments.qualifiedDcFacility dcChildCare.payments.serviceMonth dcChildCare.payments.amountPaid",
  "none",
  dc,
);
home("DC").omit(
  "dcIncomeTaxPaid dcDisabledOwner dcPropertyTaxPaid dcDisabilityClaimants dcScheduleH.claimantId dcScheduleH.claimantAge dcScheduleH.eligibleClaimantIds dcScheduleH.priorDcOwnerMonths dcScheduleH.finalDcRentalMonths dcScheduleH.priorDcRentalMonths dcScheduleH.taxablePrivateRental dcScheduleH.annualRentalSupplement dcScheduleH.rentShare.id dcScheduleH.rentShare.monthly",
  "none",
  dc,
);

const actual = new Set(fields(z.toJSONSchema(scenarioSchema, { io: "input", unrepresentable: "any" }) as Schema));
test("every engine input names its assumed answer or explains its absence", () => {
  const missing = [...actual].filter(key => {
    const f = facts.get(key);
    return !f?.value || !f.states || !(f.entry || f.reason);
  });
  assert.deepEqual(missing, [], "Missing entry or reason: " + missing.join(", "));
  assert.deepEqual(
    [...facts.keys()].filter(path => !path.startsWith("engine.") && !actual.has(path)),
    [],
  );
});

// Not all defaults have a saved key. Record the visitor's other gap resolutions
// separately, e.g. prior-year receipts and assumed custody. Do not allow a new
// switch case to inherit a catch-all "filed only" classification.
const engine = (states: string) => group("engine", states);
engine("DC").omit("dcLaunchLease", "example lease", dc);
engine("HI").box("hiAdultPresenceMonths", "12");
engine("ME").box("me-child-dependent-care", "no Star 5 payments", "meStar5");
engine("WI").limit("dependentCare.persons", "confirmed recipients only", "additional care recipients");
engine("NE").box("ne-childcare-parent", "no reservation", "neReservation");
engine("MA").box("housingSubsidyStatus", "taxable rental without subsidies", "maTaxableRental");
engine("MA").limit("ma-child-family", "listed people only, upkeep over half", "family credit");
engine("HI").limit("hiCareBirthday", "after January 1", "care limit");
engine("OR").limit("orOnlyChild orCareReimbursements", "qualifying recipients only", "care account");
engine("CA").limit("ca-dependent-care", "current year, in state", "care in California");
engine("NY").limit(
  "nyc-dependent-care-inventory ny-dependent-care-2026",
  "listed people at December ages",
  "care recipient",
);
engine("AL").limit(
  "filingUnit.alabamaHeadOfFamilyEligibility filingUnit.alabamaHeadOfFamilyResidence filingUnit.alabamaHeadOfFamilyQualifyingPerson",
  "federal status and roster",
  "Head of Family",
);
engine("AR").limit(
  "filingUnit.arkansasNewbornResidence filingUnit.arkansasQualifyingPerson filingUnit.arkansasHomeMaintenance",
  "federal status and roster",
  "home upkeep and kinship",
);
engine("MS").limit(
  "filingUnit.headOfFamilyMaintenance filingUnit.mississippiHeadOfFamilyResidence",
  "federal status, home since birth",
  "Mississippi home",
);
engine("ME").limit("me-adult-dependent-care", "none beyond federal claim", "adult day care");
engine("MD").limit("mdDependentCarePayer", "higher earner", "care expense allocation");
engine("MO").limit("moFullYearSsdi", "no", "full-year Social Security disability");
engine("WA").limit(
  "wa-senior-property-exemption",
  "current taxable wages, pensions and net benefits",
  "prior income for property relief",
);
engine("MT").limit(
  "mt-property-tax-assistance",
  "current taxable wages, pensions and taxable benefits",
  "prior income for property relief",
);
engine("KS").limit("ksPropertyClaim", "example or no qualifying year", "property tax freeze history");
engine("NH").box("nh-low-moderate-property-relief", "example or no relief", "nhDp8Town");
engine("NM").box("nm-child-day-care", "no qualifying days", "nmCareClaim");
engine("UT").limit("utRenterRefund", "example or no prior qualifying rent", "renter’s refund for last year");
engine("MT").limit("mtRefundsReceived", "0", "refundable credit receipts");
engine("CO").limit("coDisabilityAssistance coPropertyRentHeat", "none", "property, rent and heat");
engine("SD").limit("sdSeniorSalesTaxRefund", "none", "sales and property refunds");
engine("AK").limit("akSeniorSalesTax", "none", "senior sales");
engine("CO MO MT UT").limit("ordinaryPrivatePension", "ordinary private pension", "special pension types");
engine("ME").limit("rentUtilities", "15%", "Utilities included in rent");
engine(all).box("annualOwnerTax", "typical bill or parcel", "annualPropertyBill");
engine(all).box("annualQualifyingRent", "monthly rent times months or no prior rental", "monthlyQualifyingRent");
engine(all).box("premiumPayer", "higher earner", "payer");
engine(all).box("healthPremium", "benchmark", "premium");
engine(all).box("traditional401k", "0", "traditional401kAnnual");
engine(all).box("roth401k", "0", "roth401kAnnual");

// This samples named visitor cases, question calls and resolved inputs. It cannot
// discover arbitrary inline defaults (such as ?? in a formula), computed keys or
// prove that every household taking a branch sees the right value.
test("engine default paths without saved fields need an entry too", () => {
  const source = (name: string) => readFileSync(new URL("../../../src/us/" + name + ".ts", import.meta.url), "utf8");
  const paths = new Set<string>();
  const visitor = source("engine/household/visitor-answers");
  for (const [, key] of visitor.matchAll(/(?:case |paths\.add\()"([^"]+)"/g))
    if (!key.startsWith("US-")) paths.add(key);
  for (const [, key] of source("engine/household/dependent-answers").matchAll(/question\(\s*"US-\w+",\s*"([^"]+)"/g))
    paths.add(key);
  const stages = source("contracts/stages").split("export type FederalElection")[0];
  for (const [, key] of stages.matchAll(/^ {2}(\w+)\??: ResolvedInput</gm)) paths.add(key);
  const declared = new Set<string>();
  for (const [path, fact] of facts) {
    assert.ok(fact.value && fact.states && (fact.reason || fact.entry), path);
    const parts = path.split(".");
    for (let i = 0; i < parts.length; i++) declared.add(parts.slice(i).join("."));
    if (!path.startsWith("engine."))
      for (let i = 1; i < parts.length; i++) {
        declared.add(parts.slice(0, i).join("."));
        declared.add(parts[i]);
      }
  }
  const missing = [...paths].filter(key => !declared.has(key.replace(/^(jurisdictionInputs|quantities)\./, "")));
  assert.deepEqual(missing, [], "Unclassified engine defaults: " + missing.join(", "));
});

function renter(age: number, pay: number, kids = 0, joint = false) {
  const s = startingDraft().scenario;
  s.tenure = "renter";
  s.household = { monthlyQualifyingRent: 1200 };
  const u = s.filingUnit;
  u.filingStatus = joint ? "married-filing-jointly" : kids ? "head-of-household" : "single";
  Object.assign(u.adults[0], { age, annualHealthPremium: 0, grossAnnualWages: joint ? pay * 0.6 : pay });
  if (joint) u.adults.push({ ...u.adults[0], id: "adult-2", age: age - 3, grossAnnualWages: pay * 0.4 });
  for (let i = 0; i < kids; i++) {
    const id = `dependent-${i + 1}`,
      age = i ? 8 : 3;
    u.dependents.push({
      id,
      age,
      relationship: "child",
      monthsInHome: 12,
      eligibleSsn: true,
      fullTimeStudent: false,
      permanentlyDisabled: false,
      childTaxCreditQualifyingChild: true,
      otherDependentCreditEligible: false,
      eitcQualifyingChild: true,
    });
    u.dependentCare ??= { persons: [] };
    u.dependentCare.persons.push({ personId: id, ageAtCare: age, netExpenses: 4800 });
  }
  return s;
}
function saver() {
  const s = renter(24, 24500);
  s.filingUnit.adults[0].roth401kAnnual = 2000;
  return s;
}
const data = productionYear(2026);
const states = data.jurisdictions.map(j => j.jurisdiction).filter(s => s !== "US-DC");
// An excuse must independently match both the field (or filed form) and its scope.
// A new input cannot borrow a DC excuse just by declaring its state to be DC.
const excuses = new Map<string, { scope: string; roots: string[] }>();
function excuse(scope: string, prefix: string, fields: string, reason: string) {
  const roots = fields.split(" ").map(key => [prefix, key].filter(Boolean).join("."));
  excuses.set(reason, { scope, roots });
}
excuse(all, "", "country year residenceAndWork employment", "fixed launch scope");
excuse(all, "", "home", "required location");
excuse(all, unit, "eligibleForFilingStatus", "required confirmation");
excuse(all, unit, "refundableAmericanOpportunityCredit nonrefundableEducationCredit", "optional education claim");
excuse(all, unit, "excessBenefitRepayment", "prior return repayment election");
excuse(all, adult, "id mixedPensions", "identity or editor invalidation marker");
excuse(all, adult, "grossAnnualWages", "example is labelled on pay form");
excuse(
  all,
  adult,
  "annualQualifyingPension unfiledSocialSecurity.gross socialSecurityBenefits.gross",
  "additional income",
);
excuse(all, adult, "railroadEquivalentBenefits", "separate railroad statement");
excuse(all, dependent, "id", "roster identity");
excuse(all, dependent, "age", "age entered with child");
const recipients = "filingUnit.dependentCare.persons";
excuse(all, recipients, "personId", "named care recipient");
excuse(all, recipients, "ageAtCare", "age entered with care row");
excuse(all, recipients, "incapableOfSelfCare", "explicit checkbox");
excuse(all, recipients, "netExpenses", "optional care expense");
excuse(all, unit, "dependentCare.excludedDependentCareBenefits", "optional benefit");
excuse(all, local, "home year", "override identity");
excuse("IA", adult, "iaSurvivorPensions", "survivor statement only");
excuse("ID", adult, "idRailroadNet idRailroadDisabilityWages", "additional railroad statement");
excuse("LA MD VA", adult, "laHomeAdaptations mdReaderExpenses vaFuneralPremium", "optional expense");
excuse("NE", adult, "neApprovedStaffLevel neCertifiedStaffCredit", "optional certified staff credit");
excuse("NY", adult, "nyDisabilityOverlap", "only with a filed disability exclusion");
excuse("OH", adult, "ohLumpSum", "optional lump sum election");
excuse("OR", adult, "orTotalService", "needs pre-1991 federal service");
excuse("CT", unit, "ctRailroadRemainder", "mixed railroad and Social Security statement");
excuse("IA", unit, "iaClaimsEarlyChildhoodDevelopment", "alternative credit election");
excuse(
  "MA",
  unit,
  "maForm1.assessedSpouseCount maForm1.exclusionSource maForm1.filedCarePersonIds",
  "assessment or filed care reconciliation only",
);
excuse("MI", unit, "miCityOtherIncome", "additional city income");
excuse("MN", unit, "mnClaimsLicensedDayCareExpenses", "separate licensed provider claim");
excuse("NM", unit, "nmPitRc.allPaymentsInCareClaim nmPitRc.custodialYearEndAges", "additional care statement only");
excuse("NY", unit, "nycCareResidence", "part-year return");
excuse("OH", unit, "ohMedicalPremiums", "only with classified premiums");
excuse("OK", unit, "okPriorYearEic", "prior year election");
excuse("OR", unit, "dependentCare.orStudentCare", "separate student care claim");
excuse("PA", "", "pa1000.widowedDays homeOverrides.pa1000.widowedDays", "only with bereavement");
excuse("CT", local, "ctVehiclePropertyTaxPaid", "optional vehicle tax");
excuse(
  "KS",
  local,
  "ksPriorYearRefundReceived ksHomestead.priorYearRefundReceived",
  "legacy receipt replaced by award history",
);
excuse("KS", local, "ksHomestead.svrQualification", "only with special eligibility");
excuse("KS", local, "ksHomestead", "filed claim or other income");
excuse("MI", local, "miFarmland", "farm agreement only");
excuse("MN", local, "mnPriorYearPropertyTaxRefund", "filed refund statement");
excuse("MN", local, "mnPaidLeaveEmployerPickup", "additional W-2 amount requires actual withholding");
excuse("ND", local, "ndPropertyRelief", "separate relief application");
excuse(
  "DC",
  "",
  "filingUnit.adults.dcGovernmentSurvivorBenefits filingUnit.dcRental filingUnit.dcScheduleN filingUnit.dependents.dcChildCare filingUnit.dependentCare.persons.netExpenses.qualifiedDcFacility filingUnit.dependentCare.persons.netExpenses.serviceMonth filingUnit.dependentCare.persons.netExpenses.amountPaid homeOverrides.dcIncomeTaxPaid homeOverrides.dcDisabledOwner homeOverrides.dcPropertyTaxPaid homeOverrides.dcDisabilityClaimants homeOverrides.dcScheduleH engine.dcLaunchLease",
  dc,
);

test("declarations use published states and omissions stay with their fields", () => {
  const published = new Set(states.map(state => state.slice(3)));
  assert.equal(published.size, 50);
  assert.equal(facts.get("filingUnit.dependents.inLegalGuardianship")?.states, "IN NE");
  for (const [path, fact] of facts) {
    if (fact.entry) {
      if (fact.states !== all) for (const code of fact.states.split(" ")) assert.ok(published.has(code), path);
      continue;
    }
    const allowed = fact.reason && excuses.get(fact.reason);
    assert.ok(allowed, path);
    const index = allowed.roots.findIndex(root => path === root || path.startsWith(root + "."));
    assert.ok(index >= 0, path);
    const codes = allowed.scope.split(" ");
    assert.equal(fact.states, codes.length === 1 ? codes[0] : codes[index], path);
  }
});

function material(s: UsScenario, delta: number) {
  const income = s.filingUnit.adults.reduce(
    (sum, a) =>
      sum +
      a.grossAnnualWages +
      (a.annualQualifyingPension ?? 0) +
      (a.unfiledSocialSecurity?.gross ?? a.socialSecurityBenefits?.gross ?? 0),
    0,
  );
  return Math.abs(delta) > Math.max(15, income / 1000);
}
type Unit = UsScenario["filingUnit"];
// Review witnesses. Check both directions, including explicit answers in old links.
// The federal saver's credit changes by 20% of the $2,000 contribution.
for (const [state, make, path, set, change] of [
  [
    "US-MA",
    () => renter(37, 81000, 2, true),
    "maForm1.paidOverHalfHomeUpkeep",
    (u, v) => {
      u.maForm1 = { paidOverHalfHomeUpkeep: !v };
    },
    880,
  ],
  [
    "US-OR",
    () => renter(37, 81000, 2, true),
    "dependents.orWfhdcHouseholdMember",
    (u, v) => {
      u.dependents[0].orWfhdcHouseholdMember = !v;
    },
    1536,
  ],
  [
    "US-OH",
    () => renter(37, 81000, 2, true),
    "dependents.ohDependentExemption",
    (u, v) => {
      u.dependents[0].ohDependentExemption = !v;
    },
    133.29,
  ],
  [
    "US-NJ",
    saver,
    "adults.careFullTimeStudent",
    (u, v) => {
      u.adults[0].careFullTimeStudent = v;
    },
    400,
  ],
  [
    "US-KY",
    saver,
    "adults.careFullTimeStudent",
    (u, v) => {
      u.adults[0].careFullTimeStudent = v;
    },
    400,
  ],
  [
    "US-NJ",
    saver,
    "adults.legallyBlind",
    (u, v) => {
      u.adults[0].legallyBlind = v;
    },
    227,
  ],
  [
    "US-NJ",
    () => renter(64, 48000),
    "adults.januaryFirstBirthday",
    (u, v) => {
      u.adults[0].januaryFirstBirthday = v;
    },
    -516,
  ],
  [
    "US-CA",
    () => renter(39, 92000, 1),
    "dependentCare.caServiceLocation",
    (u, v) => {
      if (u.dependentCare) u.dependentCare.caServiceLocation = v ? "outside-california" : "california";
    },
    265,
  ],
] satisfies [UsScenario["home"], () => UsScenario, string, (u: Unit, exception: boolean) => void, number][])
  test(`${state} · ${path} needs a limit even without a box`, () => {
    const s = make();
    s.home = state;
    const u = s.filingUnit;
    const entry = facts.get("filingUnit." + path)?.entry;
    assert.ok(entry);
    const lines = () => familyLimits(u, [s.home]);
    assert.ok(
      lines().some(text => text.includes(entry)),
      entry,
    );
    for (const line of lines()) assert.ok(line.split(/\s+/).length < 15, line);
    const total = () => {
      const t = wageComparison({ scenario: s }, data, []).states[0].netTax;
      assert.equal(typeof t, "number");
      return Number(t);
    };
    const blank = total();
    set(u, false);
    assert.equal(total(), blank);
    set(u, true);
    const delta = total() - blank;
    assert.ok(material(s, delta));
    assert.equal(delta.toFixed(2), change.toFixed(2));
    // A sibling may still need the same assumption.
    if (u.dependents.length > 1) u.dependents.pop();
    assert.ok(!lines().some(text => text.includes(entry)));
  });

// US_INPUT_REPORT=1 fnm exec --using=26 node --import tsx --test tests/us/p1219/engine-inputs.test.ts
// Print one line per input, never a grid of tax amounts. "Observed" is a lower bound,
// not a proof that no other return can cross the threshold. Distinguish missing pairs
// (e.g. a filed worksheet cannot be constructed by changing one leaf) from small deltas.
function alternatives(path: string, schema: Schema) {
  const key = path.split(".").at(-1);
  if (key === "nyAfterBirthday") return [0, 31000];
  if (key === "miOtherReceipts" || key === "miAdditionalPremiums") return [2200];
  if (key === "nmCoveredQuarters") return [{ "adult-1": 0 }];
  if (key === "orWbfHours") return [{ "adult-1": 800 }];
  if (key === "defaultPremiumPayerId") return ["adult-2"];
  if (schema.enum) return schema.enum.filter(x => x !== "unclassified" && x !== "mixed");
  if (schema.type === "boolean") return [true, false];
  if (schema.type === "integer" || schema.type === "number") {
    if (/Percent|Rate|Ratio/.test(path)) return [0, 2];
    if (/months|Months/.test(path)) return [5, 12];
    if (key === "age") return path.includes("adults") ? [64, 70] : [4, 17];
    if (key === "litresPer100Km") return [5];
    if (key === "homeValue") return [180000];
    return [0, 2000];
  }
  return [];
}

function change(s: UsScenario, path: string, value: unknown) {
  const draft = structuredClone(s);
  const parts = path.split(".");
  const key = parts.pop();
  if (!key) return;
  let parent: unknown = draft;
  for (const part of parts) {
    if (!parent || typeof parent !== "object") return;
    const record = parent as Record<string, unknown>;
    record[part] ??= {};
    const next = record[part];
    parent = Array.isArray(next) ? next[0] : next;
  }
  if (!parent || typeof parent !== "object" || Reflect.get(parent, key) === value) return;
  Reflect.set(parent, key, value);
  const changed = scenarioSchema.safeParse(draft);
  return changed.success ? changed.data : undefined;
}

if (process.env.US_INPUT_REPORT)
  test("ordinary-household materiality by engine input", () => {
    const owners = renter(69, 38000, 0, true);
    owners.tenure = "owner";
    owners.household = {};
    for (const a of owners.filingUnit.adults) {
      a.annualQualifyingPension = 16000;
      a.unfiledSocialSecurity = { gross: 18000 };
    }
    const pension = renter(60, 22000);
    pension.filingUnit.adults[0].annualQualifyingPension = 31000;
    const michigan = renter(32, 22500);
    michigan.household.monthlyQualifyingRent = 1275;
    delete michigan.filingUnit.adults[0].annualHealthPremium;
    const samples = [
      saver(),
      renter(64, 48000),
      renter(37, 81000, 2, true),
      renter(39, 92000, 1),
      michigan,
      pension,
      owners,
    ];
    const prices = new Map<string, Map<string, number | null>>();
    function price(scenario: UsScenario, chartMembers: UsScenario["home"][]) {
      const key = JSON.stringify([scenario, chartMembers]);
      let result = prices.get(key);
      if (!result) {
        result = new Map(
          wageComparison({ scenario, chartMembers }, data, []).states.map(r => [r.jurisdiction, r.netTax]),
        );
        prices.set(key, result);
      }
      return result;
    }
    for (const [path, fact] of facts) {
      const observed = new Set<string>();
      const comparable = new Set<string>();
      const schema = leaves.get(path);
      const members = states.filter(state => fact.states === all || fact.states.split(" ").includes(state.slice(3)));
      if (schema && members.length) {
        for (const sample of samples) {
          const s = structuredClone(sample);
          s.home = path.endsWith("ComparisonPropertyBill") ? "US-KY" : members[0];
          s.homeOverrides = { year: s.year, home: s.home };
          if (s.tenure === "owner" && path !== "homeOverrides.annualPropertyBill")
            s.homeOverrides.annualPropertyBill = 5000;
          if (path.endsWith("nyAfterBirthday") && s.filingUnit.adults[0].annualQualifyingPension)
            s.filingUnit.adults[0].nyPension = "ordinary";
          for (const value of alternatives(path, schema)) {
            const other = change(s, path, value);
            if (!other) continue;
            const before = price(s, members),
              after = price(other, members);
            for (const state of members) {
              const x = before.get(state);
              const y = after.get(state);
              if (x == null || y == null) continue;
              comparable.add(state);
              if (material(s, y - x)) observed.add(state);
            }
          }
        }
      }
      const measured =
        observed.size === 50
          ? "all"
          : Array.from(observed)
              .map(s => s.slice(3))
              .sort()
              .join(" ");
      console.log(
        JSON.stringify({
          path,
          ...fact,
          control: fact.control ?? "none",
          compared: comparable.size,
          observed: measured || (comparable.size ? "none observed" : "no independent pair"),
        }),
      );
    }
  });
function careOf(s: UsScenario) {
  assert.ok(s.filingUnit.dependentCare);
  return s.filingUnit.dependentCare;
}

function reviewedFamily(state: UsScenario["home"], age = 38, wages = 45700, kids = [4, 7]) {
  const s = renter(age, wages, kids.length, kids.length === 2);
  s.home = state;
  s.household.monthlyQualifyingRent = 1310;
  const u = s.filingUnit;
  u.adults[0].grossAnnualWages = wages;
  if (u.adults[1]) Object.assign(u.adults[1], { age: 36, grossAnnualWages: 29200 });
  for (const [i, child] of u.dependents.entries()) {
    child.age = kids[i];
    Object.assign(careOf(s).persons[i], { ageAtCare: child.age, netExpenses: 4600 });
  }
  return s;
}

function reviewedColumn(s: UsScenario, state = s.home) {
  const away = s.home !== state;
  const result = wageComparison({ scenario: scenarioSchema.parse(s), destination: away ? state : undefined }, data, []);
  const column = away ? result.destination : result.home;
  assert.equal(column.status, "available");
  assert.equal(column.tax.status, "complete");
  return { total: column.tax.netYearlyTax.toFixed(2), answers: column.assumedAnswers };
}

test("Minnesota names the maximum employee share at home and away until withholding is entered", () => {
  const s = reviewedFamily("US-MN", 39, 52000, [7]);
  for (const home of ["US-KY", "US-MN"] as const) {
    s.home = home;
    const { total, answers } = reviewedColumn(s, "US-MN");
    assert.equal(total, home === "US-MN" ? "4563.13" : "4794.58");
    const leave = answers.filter(a => /paid leave/i.test(a.label));
    assert.equal(leave.length, 1);
    assert.match(leave[0].effective, /\$228\.8/); // $52,000 × 0.44%
    assert.match(leave[0].label, /maximum employee share/i);
    assert.match(leave[0].note, /Not covered/);
  }
  for (const mnPaidLeaveWithheld of [228.8, 0]) {
    s.homeOverrides = { year: s.year, home: s.home, mnPaidLeaveWithheld };
    const { total, answers } = reviewedColumn(s);
    assert.equal(total, mnPaidLeaveWithheld ? "4563.13" : "4334.33");
    assert.ok(!answers.some(a => /paid leave/i.test(a.label)));
  }
});

test("Michigan heating follows both 2026 resource tables at home and away", () => {
  // MI-1040CR-7 lines 35–45, estimated 2026 Tables A/B. Zero premiums, so resources = wages.
  // At A−1, 3.5% rounds to $614/$1,052, leaving $1 of $615/$1,053. At A+1 only B pays.
  // At B, 11% rounds to $2,112/$3,573. Of the $4,005 cap, $1,893/$432 remains,
  // paying $795/$181 after rounding at 70% then 60%. At B+1 neither method pays.
  for (const home of ["US-MI", "US-WA"] as const) {
    for (const [kids, standard, alternative] of [
      [0, 17557, 19201],
      [2, 30071, 32479],
    ] as const) {
      for (const pay of [standard - 1, standard + 1, alternative - 1, alternative, alternative + 1, 145000]) {
        const s = renter(31, pay, kids);
        s.home = home;
        s.household.monthlyQualifyingRent = 1137;
        const heating = () => reviewedColumn(s, "US-MI").answers.some(a => /home heating/.test(a.label));
        assert.equal(heating(), pay <= alternative, `${home} · ${kids} children · $${pay}`);
        if (pay === alternative) {
          s.filingUnit.miOtherReceipts = 1;
          assert.equal(heating(), false);
        }
      }
    }
    // One adult plus one special exemption. $21,000 is above $19,201 but below $25,837.
    const special = renter(31, 21000);
    special.home = home;
    special.filingUnit.adults[0].miSpecialExemption = true;
    assert.ok(reviewedColumn(special, "US-MI").answers.some(a => /home heating/.test(a.label)));
    // Four exemptions reverse the order. $36,000 exceeds B ($35,348), but A
    // still pays round(($1,272 − $1,260) × 60%) = $7 for separately billed heat.
    const joint = renter(31, 36000, 2, true);
    joint.home = home;
    assert.ok(reviewedColumn(joint, "US-MI").answers.some(a => /home heating/.test(a.label)));
    const s = renter(31, 10900);
    s.home = home;
    s.household.monthlyQualifyingRent = 1137;
    const before = reviewedColumn(s, "US-MI");
    assert.ok(before.answers.some(a => /home heating/.test(a.label)));
    if (home === "US-MI") {
      s.homeOverrides = { year: s.year, home, miHomeHeating: { billing: "included-in-rent", exemptions: 1 } };
      const after = reviewedColumn(s);
      // $615 − round($381.50) = $233, half rounds to $117, then 60% rounds to $70.
      assert.equal((Number(before.total) - Number(after.total)).toFixed(2), "70.00");
      assert.ok(!after.answers.some(a => /home heating/.test(a.label)));
    }
  }
});

test("Michigan heating claims are a limit even for a working-age renter", () => {
  const s = renter(35, 12500);
  s.home = "US-MI";
  s.household.monthlyQualifyingRent = 850;
  const before = reviewedColumn(s);
  assert.equal(before.total, "68.79");
  assert.ok(before.answers.some(a => /home heating/.test(a.label) && /No heating credit/.test(a.effective)));
  s.homeOverrides = { year: s.year, home: s.home, miHomeHeating: { billing: "included-in-rent", exemptions: 1 } };
  const after = reviewedColumn(s);
  assert.equal(after.total, "15.79");
  assert.ok(!after.answers.some(a => /home heating/.test(a.label)));
});

for (const [state, key, entry] of [
  ["US-OR", "orWfhdcHouseholdMember", "care household"],
  ["US-OH", "ohDependentExemption", "dependent exemption"],
  ["US-MI", "miDisabilityExemptionClaimed", "child disability exemption"],
  ["US-KY", "providedOverHalfOwnSupport", "support"],
] as const)
  test(`${state} · ${entry} names exactly the unanswered children`, () => {
    const s = reviewedFamily(state);
    const u = s.filingUnit;
    if (state === "US-MI") for (const d of u.dependents) d.permanentlyDisabled = true;
    const lines = () => familyLimits(u, [state]).filter(text => text.includes(entry));
    for (const first of [false, true, undefined]) {
      for (const second of [undefined, false, true]) {
        u.dependents[0][key] = first;
        u.dependents[1][key] = second;
        if (state === "US-OR" && second === undefined && first !== undefined)
          assert.equal(reviewedColumn(s).total, first ? "6216.41" : "8700.41");
        const expected = [first, second].flatMap((v, i) => (v === undefined ? [`Child ${i + 1}`] : []));
        assert.deepEqual(
          lines()
            .join(" ")
            .match(/Child \d+/g) ?? [],
          expected,
        );
        if (!expected.length) assert.deepEqual(lines(), []);
      }
    }
  });

test("Alabama support exceptions skip an explicit No", () => {
  const al = reviewedFamily("US-AL");
  delete al.filingUnit.dependentCare;
  for (const d of al.filingUnit.dependents)
    Object.assign(d, {
      age: 24,
      relationship: "sibling",
      grossIncome: 6000,
      childTaxCreditQualifyingChild: false,
      eitcQualifyingChild: false,
    });
  al.filingUnit.dependents[0].providedOverHalfOwnSupport = false;
  assert.deepEqual(
    reviewedColumn(al)
      .answers.filter(a => a.label.includes("Alabama support"))
      .map(a => a.label),
    ["Alabama support exceptions for dependent 2"],
  );
});

test("Oregon scopes the relative fallback to unanswered children", () => {
  const or = renter(40, 21640, 2);
  or.home = "US-OR";
  or.filingUnit.dependents[0].orWfhdcHouseholdMember = false;
  Object.assign(or.filingUnit.dependents[1], {
    age: 14,
    relationship: "sibling",
    childTaxCreditQualifyingChild: false,
  });
  careOf(or).persons.pop();
  const fallback = reviewedColumn(or).answers.find(a => a.label.includes("Oregon care household membership"));
  assert.ok(fallback);
  assert.match(fallback.effective, /^Child 2 · /);
  assert.doesNotMatch(fallback.effective, /Child 1/);
});

test("Iowa pension disability names only the filer with no answer", () => {
  const u = renter(49, 42000, 0, true).filingUnit;
  for (const a of u.adults) a.annualQualifyingPension = 12000;
  u.adults[0].iaDisabledForPensionExclusion = true;
  const lines = () => familyLimits(u, ["US-IA"]).filter(line => line.includes("Iowa"));
  assert.deepEqual(lines(), ["Your spouse · Iowa assumes no disability exclusion for pensions"]);
  u.adults[1].iaDisabledForPensionExclusion = false;
  assert.deepEqual(lines(), []);
});

test("care worksheets name the source of a computed claim only when missing", () => {
  const u = reviewedFamily("US-NY").filingUnit;
  const notes = () => familyLimits(u, ["US-NY", "US-PA"]).join(" ");
  assert.match(notes(), /New York uses listed recipients and expenses/);
  assert.match(notes(), /Pennsylvania bases its care credit on your federal care claim/);
  u.nyCareWorksheet = { qualifyingPersons: 1, netExpenses: 0 };
  assert.doesNotMatch(notes(), /New York/);
  delete u.dependentCare;
  u.paScheduleDC = { qualifyingExpenses: [4600], receivedFederalCredit: false };
  assert.doesNotMatch(notes(), /Pennsylvania/);
});

test("Indiana assumes no legal guardianship for a dependent descendant", () => {
  const s = reviewedFamily("US-IN", 42, 41500, [8]);
  const child = s.filingUnit.dependents[0];
  child.relationship = "descendant";
  const lines = () => familyLimits(s.filingUnit, [s.home]).join(" ");
  assert.equal(reviewedColumn(s).total, "2604.71");
  assert.match(lines(), /Child 1.*no legal guardianship/i);
  child.inLegalGuardianship = "first-eligible-year";
  assert.equal(reviewedColumn(s).total, "2463.26");
  assert.doesNotMatch(lines(), /guardianship/);
});

// Exercise the page's actual list, including the rows it folds into another answer.
// The chart's region table and CSS normally come from the browser build.
async function listRenderer() {
  const hooks = registerHooks({
    resolve(name, context, next) {
      if (name === "virtual:us/regions") return { shortCircuit: true, url: name };
      return next(name, context);
    },
    load(url, context, next) {
      if (url === "virtual:us/regions" || url.endsWith(".css"))
        return {
          shortCircuit: true,
          format: "module",
          source: "export default " + JSON.stringify(url.endsWith(".css") ? "" : regions),
        };
      return next(url, context);
    },
  });
  try {
    return (await import("../../../src/us/ui/wages/result.ts")).showAssumed;
  } finally {
    hooks.deregister();
  }
}

class Row {
  dataset: Record<string, string> = {};
  textContent = "";
  selectedOptions = [{ text: "Single" }];
  children: (Row | string)[] = [];
  append(...children: (Row | string)[]) {
    this.children.push(...children);
  }
  replaceChildren() {
    this.children = [];
  }
  querySelectorAll() {
    return [];
  }
  querySelector() {
    return null;
  }
  closest() {
    return null;
  }
  setAttribute() {}
  collect(controls: Set<string>, text: Set<string>) {
    const id = this.dataset.control;
    if (id) controls.add(id.replace(/^us-(topic-)?/, "").replace(/-\d+$/, ""));
    if (this.textContent) text.add(this.textContent.toLowerCase());
    for (const child of this.children) if (child instanceof Row) child.collect(controls, text);
  }
}

// The existing couple has $35,000 before benefits. See p1276.md for the
// worksheet calculations and why each single owner can change the result.
const ownerClaims: Partial<Record<UsScenario["home"], { control: string; wages: number }>> = {
  "US-AZ": { control: "azLotForm201", wages: 1500 },
  "US-IN": { control: "inLakeResidentialCreditClaimed", wages: 12000 },
  "US-MA": { control: "maEligiblePropertyTax", wages: 39000 },
  "US-PA": { control: "supplementalCityResident", wages: 26000 },
};

function examples(state: UsScenario["home"]) {
  const plain = startingDraft().scenario;
  const family = renter(37, 43000, 2, true);
  for (const a of family.filingUnit.adults) delete a.annualHealthPremium;
  delete family.household.monthlyQualifyingRent;
  const senior = renter(72, 15000);
  const owner = renter(69, 11000, 0, true);
  owner.tenure = "owner";
  owner.household = {};
  for (const a of owner.filingUnit.adults) {
    a.annualQualifyingPension = 12000;
    a.unfiledSocialSecurity = { gross: 13000 };
  }
  const paid = structuredClone(owner);
  paid.homeOverrides = { year: paid.year, home: state, annualPropertyBill: 5000 };
  const disability = renter(48, 27000);
  Object.assign(disability.filingUnit.adults[0], {
    annualQualifyingPension: 12000,
    nyPension: "ordinary",
    nyDisabilityPay: 6000,
  });
  const student = renter(32, 80000, 1, true);
  student.filingUnit.adults[0].grossAnnualWages = 80000;
  Object.assign(student.filingUnit.adults[1], { grossAnnualWages: 0, careFullTimeStudent: true });
  careOf(student).persons[0].netExpenses = 7000;
  const relative = renter(50, 45000, 1);
  delete relative.filingUnit.dependentCare;
  Object.assign(relative.filingUnit.dependents[0], {
    relationship: "other",
    age: 66,
    childTaxCreditQualifyingChild: false,
    eitcQualifyingChild: false,
    otherDependentCreditEligible: true,
  });
  const samples = [plain, family, senior, owner, paid, disability, student, relative];
  if (state === "US-KS") {
    const bill = startingDraft().scenario;
    bill.filingUnit.adults[0].grossAnnualWages = 25000;
    bill.homeOverrides = { year: bill.year, home: state, annualPropertyBill: 2000 };
    samples.push(bill);
  }
  // A few states need a second question or a prior claim to expose the blank.
  function sample(age: number, pay: number, kids = 0, joint = false) {
    const s = renter(age, pay, kids, joint);
    samples.push(s);
    return s;
  }
  if (["US-AZ", "US-IN", "US-MI"].includes(state)) {
    const low = sample(73, 4300);
    if (state === "US-MI") low.filingUnit.miOtherReceipts = 2000;
  }
  if (["US-AZ", "US-MD", "US-NM"].includes(state)) sample(34, 3600, 1).household.monthlyQualifyingRent = 1500;
  if (["US-RI", "US-OK", "US-NM"].includes(state)) {
    const low = sample(73, 6500);
    low.tenure = "owner";
    low.household = {};
  }
  if (["US-HI", "US-MS", "US-AR"].includes(state)) {
    const newborn = sample(29, state === "US-MS" ? 50000 : 16700, 1);
    Object.assign(newborn.filingUnit.dependents[0], { age: 0, monthsInHome: 2 });
    careOf(newborn).persons[0].ageAtCare = 0;
  }
  if (["US-MI", "US-WI"].includes(state)) sample(73, 4500).seniorResidence = "launch-2026";
  if (["US-AR", "US-NJ", "US-SC"].includes(state))
    careOf(sample(41, 74000, 2, true)).excludedDependentCareBenefits = 7500;
  if (["US-OR", "US-NM"].includes(state)) sample(70, 31000, 1, true).household.annualUnreimbursedMedical = 10000;
  if (state === "US-MO") sample(38, 24000).filingUnit.adults[0].unfiledSocialSecurity = { gross: 7000 };
  if (state === "US-MI") {
    family.filingUnit.dependents[0].permanentlyDisabled = true;
    const move = sample(70, 40000);
    move.household.monthlyQualifyingRent = 1500;
    move.filingUnit.miNoMove = false;
  }
  if (state === "US-NE") {
    const child = sample(39, 34000, 1).filingUnit;
    child.dependents[0].relationship = "descendant";
    child.neForm7203ReservedAmount = 1000;
    for (const neRetiredPublicSafety of [undefined, true])
      Object.assign(sample(66, 65000).filingUnit.adults[0], {
        annualHealthPremium: 3000,
        healthPremiumTreatment: "after-tax",
        neRetiredPublicSafety,
      });
  }
  if (state === "US-RI") {
    const one = sample(69, 13000, 1);
    one.filingUnit.dependents[0].monthsInHome = 0;
    delete one.filingUnit.dependentCare;
  }
  if (state === "US-MA") {
    const s = sample(32, 21640, 1);
    Object.assign(s.filingUnit.dependents[0], {
      age: 17,
      childTaxCreditQualifyingChild: false,
      otherDependentCreditEligible: true,
    });
    careOf(s).persons[0].ageAtCare = 17;
    careOf(s).excludedDependentCareBenefits = 4000;
  }
  if (state === "US-OR") {
    Object.assign(sample(60, 22000).filingUnit.adults[0], { orPension: "federal", annualQualifyingPension: 31000 });
    const overlap = sample(35, 21640, 1);
    overlap.household.annualUnreimbursedMedical = 16000;
    careOf(overlap).persons[0].incapableOfSelfCare = true;
    sample(39, 48000, 1).filingUnit.dependentCare = { persons: [], excludedDependentCareBenefits: 2500 };
    const u = sample(40, 21640, 0, true).filingUnit;
    u.adults[0].grossAnnualWages = 21640;
    u.adults[1].grossAnnualWages = 0;
    u.dependentCare = {
      persons: [{ personId: "adult-2", ageAtCare: 37, incapableOfSelfCare: true, netExpenses: 0 }],
      excludedDependentCareBenefits: 3000,
    };
  }
  if (state === "US-WI") {
    sample(35, 0);
    sample(39, 34000).filingUnit.adults[0].legallyBlind = true;
    const w = sample(40, 107000, 1, true);
    w.filingUnit.adults[0].grossAnnualWages = 100000;
    w.filingUnit.adults[1].grossAnnualWages = 7000;
    careOf(w).excludedDependentCareBenefits = 7500;
    careOf(w).persons[0].netExpenses = 0;
    const q = sample(40, 110000, 2);
    Object.assign(q.filingUnit.dependents[1], { age: 15, permanentlyDisabled: true });
    careOf(q).persons.pop();
    careOf(q).persons[0].netExpenses = 22000;
    const repay = sample(67, 18000);
    repay.household.monthlyQualifyingRent = 1250;
    repay.filingUnit.adults[0].socialSecurityBenefits = { gross: 1000, taxable: 0, nontaxable: 869.49 };
  }
  if (state === "US-NY") {
    senior.household.monthlyQualifyingRent = 400;
    Object.assign(sample(60, 22000).filingUnit.adults[0], { annualQualifyingPension: 31000, nyPension: "ordinary" });
    const ny = sample(32, 3000, 1);
    ny.filingUnit.nycCareResidence = "full-year";
    careOf(ny).persons.push({ personId: "other", ageAtCare: 12, netExpenses: 4000 });
  }
  if (state === "US-OH") {
    sample(18, 22000);
    sample(70, 70000).household.annualUnreimbursedMedical = 8000;
    const claim = sample(70, 40000, 0, true).filingUnit;
    claim.ohPriorLumpSumRetirementCredit = true;
    claim.ohPriorLumpSumDistributionCredit = true;
    for (const a of claim.adults) a.annualQualifyingPension = 12000;
    const u = sample(65, 60000, 0, true).filingUnit;
    for (const [i, a] of u.adults.entries())
      Object.assign(a, {
        age: 65 + i,
        grossAnnualWages: i ? 0 : 60000,
        annualQualifyingPension: 15000,
        ohRetirementIncome: 15000,
      });
    u.adults[1].ohLumpSum = "both";
    u.ohPriorLumpSumRetirementCredit = true;
    u.ohPriorLumpSumDistributionCredit = true;
    u.ohAnnualLumpSumCarryforward = 0;
  }
  if (state === "US-MT" || state === "US-WA") {
    const wa = state === "US-WA";
    const s = sample(63, wa ? 27386 : 5000);
    s.tenure = "owner";
    s.household = {};
    const a = s.filingUnit.adults[0];
    delete a.annualHealthPremium;
    Object.assign(a, { annualQualifyingPension: wa ? 74156 : 2000, unfiledSocialSecurity: { gross: 17362 } });
  }
  if (state === "US-DE")
    Object.assign(sample(59, 0).filingUnit.adults[0], { annualQualifyingPension: 10000, dePension: "ineligible" });
  if (state === "US-LA")
    Object.assign(sample(42, 50000, 0, true).filingUnit.adults[0], { legallyBlind: true, laHomeAdaptations: 5000 });
  if (state === "US-VT") {
    const shared = sample(39, 34000, 1);
    shared.housingSubsidyStatus = "subsidized";
    shared.filingUnit.dependents[0].childTaxCreditQualifyingChild = false;
  }
  if (state === "US-PA") {
    const pa = sample(40, 0, 0, true);
    pa.filingUnit.adults[0].age = 17;
    pa.pa1000 = { permanentlyDisabledUnableToWork: true };
    Object.assign(sample(60, 22000).filingUnit.adults[0], { annualQualifyingPension: 31000, paPension: "taxable" });
    sample(39, 34000, 1).filingUnit.dependents[0].relationship = "descendant";
  }
  if (state === "US-HI" || state === "US-ME") {
    const me = state === "US-ME";
    const dependent = sample(40, 50000, 1);
    Object.assign(dependent.filingUnit.dependents[0], {
      relationship: "other",
      age: me ? 21 : 13,
      childTaxCreditQualifyingChild: false,
      otherDependentCreditEligible: true,
      eitcQualifyingChild: false,
    });
    Object.assign(careOf(dependent).persons[0], {
      ageAtCare: me ? 20 : 13,
      netExpenses: 4000,
      incapableOfSelfCare: me,
    });
  }
  const claim = ownerClaims[state];
  const qualifying = claim && sample(70, claim.wages);
  if (qualifying) {
    qualifying.tenure = "owner";
    qualifying.household = state === "US-AZ" ? { homeValue: 25000 } : {};
  }
  return samples.map(s => ({
    scenario: s,
    firstVisit: s === plain,
    defaultChild: s === family || s === relative,
    ownerClaim:
      claim && (s === owner || s === paid || s === qualifying)
        ? { control: claim.control, expected: s === qualifying }
        : undefined,
  }));
}

test("each declared entry renders in every state it names", async t => {
  const render = await listRenderer();
  const list = new Row();
  const roots = new Map(["us-assumed", "us-assumed-title", "us-filing"].map(key => [key, new Row()]));
  roots.set("us-assumed-list", list);
  const original = Object.getOwnPropertyDescriptor(globalThis, "document");
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "document", original);
    else Reflect.deleteProperty(globalThis, "document");
  });
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: {
      getElementById: (id: string) => roots.get(id),
      createElement: () => new Row(),
    },
  });
  const missing: string[] = [];
  const childDefaults = [
    "relationship",
    "months",
    "eligibleSsn",
    "fullTimeStudent",
    "permanentlyDisabled",
    "childTaxCreditQualifyingChild",
    "otherDependentCreditEligible",
    "eitcQualifyingChild",
  ].map(k => k + "-1");
  for (const state of states) {
    const text = new Set<string>(),
      controls = new Set<string>();
    for (const { scenario: s, firstVisit, defaultChild, ownerClaim } of examples(state)) {
      s.home = state;
      const scenario = scenarioSchema.parse(s);
      const estimate = wageComparison({ scenario }, data, []);
      const defaults = new Set(firstVisit ? startingDraft().defaults : defaultChild ? childDefaults : []);
      const view = viewSchema.parse({ advanced: [...topicNames] });
      const names = new Map<string, string>(
        topicNames.flatMap(topic =>
          fieldsFor(topic, scenario, view, estimate).map(f => ["us-topic-" + f.id, f.label] as const),
        ),
      );
      if (scenario.filingUnit.dependents.length) names.set("us-dependent-income-1", "Dependent income");
      render(
        { scenario, estimate, defaults },
        names,
        () => "us-topic-annualPropertyBill",
        () => {},
      );
      const current = new Set<string>();
      list.collect(current, text);
      for (const id of current) controls.add(id);
      if (ownerClaim) {
        assert.equal(current.has(ownerClaim.control), ownerClaim.expected, ownerClaim.control);
        if (state === "US-AZ" && ownerClaim.expected) {
          // A.R.S. § 43-1072. Pay of $1,500 permits $502. Both the $94 rounded
          // bill and $194 with lot tax fit. $868.513645 less $25 excise and $94.
          assert.equal(estimate.home.status, "available");
          assert.equal(estimate.home.tax.status, "complete");
          assert.equal(estimate.home.tax.netYearlyTax.toFixed(2), "749.51");
          const entered = structuredClone(scenario);
          entered.filingUnit.azLotForm201 = 100;
          assert.equal(reviewedColumn(entered).total, "649.51");
        }
      }
      const bill = comparisonBills.find(b => b.state === state);
      if (firstVisit && (bill || state === "US-ME" || state === "US-IL")) {
        const other: UsScenario = { ...scenario, home: state === "US-KY" ? "US-FL" : "US-KY" };
        const estimate = wageComparison({ scenario: other, destination: state }, data, []);
        render(
          { scenario: other, estimate, defaults, away: state },
          names,
          (_, code) => (code === state ? bill && "us-topic-" + bill.key : "us-topic-annualPropertyBill"),
          () => {},
        );
        const section = list.children.find(row => row instanceof Row && row.dataset.state === jurisdictionNames[state]);
        const awayText = new Set<string>();
        if (section instanceof Row) section.collect(controls, awayText);
        for (const line of awayText) if (line.endsWith("(home only)")) text.add(line);
      }
    }
    for (const [path, { states: scope, control, entry }] of facts) {
      if (!entry || !(scope === all || scope.split(" ").includes(state.slice(3)))) continue;
      if (control ? controls.has(entry) : [...text].some(line => line.includes(entry.toLowerCase()))) continue;
      missing.push(`${state} ${path} → ${entry}`);
    }
  }
  assert.deepEqual(missing, []);
});
