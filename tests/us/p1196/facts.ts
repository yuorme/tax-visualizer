/**
 * What each saved answer is about, read from today's page (src/us/ui/topics/fields.ts, wages/fields.ts) and from
 * docs/us-ui-plan.md where the page keeps a stale answer. Written by hand for the random test, so that a mistake in the
 * store's own table shows as a difference. Nothing here may be imported from the store or copied from its table.
 *
 * In a name, `<a>` is an adult, `<c>` a child and `<p>` anybody with care. `<r>` is a row. `<x>` is somebody a filed form
 * names, who stays on it after leaving the household. A person's answers always leave with them, and everything under
 * `homeOverrides` is about the home, so neither is repeated below.
 *
 * Beside each name is what makes the answer about something else:
 * - `tenure`, `status`; `couple` when an adult joins or leaves; `newcomer` when one joins; `children` when one of them
 *   joins or leaves; `grownup` when anybody of 18 or over leaves; `statement` when a care statement is removed; `leaver`
 *   when the person it names leaves.
 * - `bill:MA` when that state's bill is another one or gone, `nobill:MA` when it's gone. `home` stands for the home state.
 * - `moved:MA` when the household moves to or from that state.
 * - `payment` when this adult's pension is another amount, and `pension` when there is none.
 * - `payers` when other people pay the DC rent, `federalclaim` when a federal care claim replaces the older one, and
 *   `relief` when Wisconsin's answer about its credits is cleared after a No.
 * - `x!` when answer x changes, `x?` when it's blank, `x0` when it's blank or zero, and `x=a|b` when it says anything
 *   else. A blank only counts as allowed after `|`. `x^` when x is answered or cleared at all, because this is the same
 *   answer in an older format, and the page drops it on any edit of the new box. A name starting with `/` is a full one.
 *
 * What a care change ends, one by one:
 * - Maine's Star 5 split divides the bills on federal Form 2441 (topics/fields.ts, `meStar5`). topics/care.ts drops it
 *   when a statement goes, and when statements replace the older claim or somebody clears that.
 * - Maine's column C (`meAdultCareExpenses`) excludes every bill on the federal form (contracts/household.ts), so no
 *   statement matters to it. It has one amount for each adult in care and doesn't say whose, so it ends when any of them
 *   may have left the household.
 * - New York's worksheet and Arkansas's attendance count people, dollars and days over the whole claim. New Mexico's
 *   answer says that this claim holds every payment. Each is about the statements together.
 * - The months in which a spouse studied or couldn't work are about the spouse. topics/care.ts keeps them, the service
 *   location, Oregon's two answers and the excluded benefits when the last statement goes.
 * - Pennsylvania's older claim ends when statements with expenses replace it. $0 doesn't replace expenses: topics/care.ts
 *   refuses it until somebody clears the older claim.
 */
export interface Card {
  /** Where the page asks. Nevada, which asks nothing of its own, if it's left out. */
  home?: string;
  rents?: true;
  couple?: true;
  child?: true;
  /** What the household has already said. An `<a>` stands for every adult in it. */
  given?: Record<string, string | number | boolean | object>;
  /** The section, and its answers. */
  at?: string;
  asks: Record<string, string>;
  /** Something to type where the contract alone doesn't say what would fit. */
  texts?: Record<string, string[]>;
  /** Links can't hold these answers until the page asks for them, so none of them may count. */
  refused?: true;
  /** Not asked by any box: the structure of the household, and answers that only older links have. */
  unasked?: true;
}

const pension = { "filingUnit/adults/<a>/annualQualifyingPension": 9000 };
const statement = {
  "filingUnit/dependentCare/persons/c1/ageAtCare": 5,
  "filingUnit/dependentCare/persons/c1/netExpenses": 3000,
};
const homeBill = { "homeOverrides/annualPropertyBill": 3300 };
const adult = "filingUnit/adults/<a>/";
const child = "filingUnit/dependents/<c>/";
const claim = "filingUnit/dependentCare/persons/<p>/";
const everyone = (names: string, why = "") => Object.fromEntries(names.split(/\s+/).map(name => [name, why]));
const portions = ["500", "1500", "2300", "12000"];

/** One card for a pension's class in each state, which stands for this payment or for as long as there is one. */
const classes = (why: string, homes: Record<string, string>) =>
  Object.entries(homes).map(
    ([home, name]): Card => ({ home: `US-${home}`, couple: true, given: pension, at: adult, asks: { [name]: why } }),
  );
/** The state's bill in its own column of the comparison, while the household lives elsewhere. */
const compared = (state: string, asks: Record<string, string> = {}, refused?: true): Card => ({
  refused,
  asks: { [`${state.toLowerCase()}ComparisonPropertyBill`]: `tenure moved:${state}`, ...asks },
});
const rebate = {
  // The rebate asks about the claimant and the spouse living there.
  claimantAge: "couple",
  coResidentSpouseAge: "couple",
  widowedDuringYear: "couple",
  widowedDays: "couple widowedDuringYear=yes|",
  permanentlyDisabledUnableToWork: "couple",
  householdIncomeLine13: "couple",
  landlordPaidTaxOrPilt: "tenure",
  supplementalCityResident: "tenure",
  qualifyingRentPaid: "tenure",
  qualifyingPropertyTaxPaid: "bill:PA",
};

export const cards: Card[] = [
  {
    unasked: true,
    asks: everyone(`country year home residenceAndWork employment tenure seniorResidence filingUnit/filingStatus
      filingUnit/eligibleForFilingStatus homeOverrides/home homeOverrides/year filingUnit/adults/<a>/id
      filingUnit/dependents/<c>/id filingUnit/dependentCare/persons/<p>/personId`),
  },
  // ---- Everybody
  {
    couple: true,
    child: true,
    asks: {
      ...everyone(
        `grossAnnualWages age eligibleSsn januaryFirstBirthday traditional401kAnnual roth401kAnnual annualHealthPremium
        healthPremiumTreatment annualQualifyingPension`.replace(/\S+/g, `${adult}$&`),
      ),
      "filingUnit/defaultPremiumPayerId": "leaver",
      ...everyone(
        `household/annualTaxableSpending household/homeValue household/monthlyQualifyingRent household/annualMiles
        household/qualifyingRentMonths household/litresPer100Km household/annualCharitableGifts
        household/annualUnreimbursedMedical housingSubsidyStatus`,
      ),
      "household/annualMortgageInterest": "tenure",
    },
  },
  {
    couple: true,
    at: adult,
    asks: everyone(`socialSecurityBenefits/gross socialSecurityBenefits/taxable socialSecurityBenefits/nontaxable
      railroadEquivalentBenefits/gross railroadEquivalentBenefits/taxable railroadEquivalentBenefits/nontaxable
      legallyBlind claimableAsDependent careFullTimeStudent`),
    texts: { gross: ["9000", "20000"], taxable: ["0", "500", "1500.50"], nontaxable: ["0", "500"] },
  },
  {
    child: true,
    at: child,
    asks: everyone(`age eligibleSsn januaryFirstBirthday monthsInHome relationship fullTimeStudent permanentlyDisabled
      providedOverHalfOwnSupport eitcQualifyingChild childTaxCreditQualifyingChild otherDependentCreditEligible
      inLegalGuardianship`),
  },
  {
    asks: everyone(`filingUnit/refundableAmericanOpportunityCredit filingUnit/nonrefundableEducationCredit
      filingUnit/excessBenefitRepayment/includedInPriorIncome filingUnit/excessBenefitRepayment/priorTaxDecrease`),
  },
  // ---- Care
  {
    child: true,
    given: statement,
    asks: {
      ...everyone("ageAtCare netExpenses incapableOfSelfCare residenceTestMet".replace(/\S+/g, `${claim}$&`)),
      "filingUnit/dependentCare/excludedDependentCareBenefits": "",
    },
  },
  {
    // Schedule ELC's payments, one by one.
    home: "US-DC",
    child: true,
    asks: {
      ...everyone(
        "netExpenses/<r>/qualifiedDcFacility netExpenses/<r>/serviceMonth netExpenses/<r>/amountPaid".replace(
          /\S+/g,
          `${claim}$&`,
        ),
      ),
      [`${claim}ageAtCare`]: "",
    },
  },
  {
    couple: true,
    child: true,
    given: statement,
    at: "filingUnit/dependentCare/",
    // The months in which either spouse studied or couldn't work.
    asks: everyone(
      `deemedEarningsMonths/<r>/workerId deemedEarningsMonths/<r>/month deemedEarningsMonths/<r>/actualEarnedIncome
      deemedEarningsMonths/<r>/reason`,
      "couple",
    ),
    texts: { month: ["1", "2", "3", "4", "5", "6"] },
  },
  {
    home: "US-OR",
    child: true,
    given: statement,
    asks: everyone(`${claim}orAgeOnJanuary1 filingUnit/dependentCare/orStudentCare
      filingUnit/dependentCare/orCareAlsoClaimedAsMedical ${child}orWfhdcHouseholdMember`),
  },
  {
    home: "US-CA",
    couple: true,
    child: true,
    given: statement,
    asks: { "filingUnit/dependentCare/caServiceLocation": "", [`${adult}caSeniorHead`]: "" },
  },
  {
    home: "US-NY",
    couple: true,
    child: true,
    given: statement,
    asks: {
      [`${claim}nyAgeAtYearEnd`]: "",
      // Totals over all the statements.
      "filingUnit/nyCareWorksheet/qualifyingPersons": "statement",
      "filingUnit/nyCareWorksheet/netExpenses": "statement",
      "filingUnit/nyCareWorksheet/underFourDependentExpenses": "statement",
      "filingUnit/nycCareResidence": "couple",
      "filingUnit/nycCareResidence/status": "couple",
      "filingUnit/nycCareResidence/cityTax": "couple",
      "filingUnit/nycCareResidence/residentIncomeShare": "couple",
    },
    texts: { status: ["part-year"], residentIncomeShare: ["0.5", "1"], qualifyingPersons: ["1", "2"] },
  },
  {
    home: "US-NM",
    child: true,
    given: statement,
    at: "filingUnit/nmPitRc/",
    asks: {
      ...everyone(`additionalHouseholdIncome custodialYearEndAges/<p> qualifyingCare/<p>/<r>/days
        qualifyingCare/<p>/<r>/dailyFee`),
      allPaymentsInCareClaim: "statement",
      pensionBasis: "couple",
    },
  },
  {
    home: "US-AR",
    couple: true,
    child: true,
    given: statement,
    at: "filingUnit/ar2441/",
    asks: {
      "attendance/approvedDays": "statement",
      "attendance/otherDays": "statement",
      firstSpouseWageAddition: "couple",
    },
  },
  {
    home: "US-ME",
    couple: true,
    child: true,
    given: { ...statement, "filingUnit/meAdultCareExpenses": [500] },
    asks: {
      "filingUnit/meCareProviderExpenses/star5": "statement",
      "filingUnit/meCareProviderExpenses/regular": "statement",
      "filingUnit/meAdultCareExpenses/<r>": "grownup",
      "filingUnit/meDisabledVeteran": "couple",
    },
    // The rest of the care bills, which nobody types.
    texts: { regular: [] },
  },
  {
    // The same split of an older claim's bills.
    home: "US-ME",
    child: true,
    given: {
      "filingUnit/paScheduleDC/qualifyingExpenses": [3000],
      "filingUnit/paScheduleDC/receivedFederalCredit": true,
      "filingUnit/meCareProviderExpenses/regular": 1000,
      "filingUnit/meCareProviderExpenses/star5": 2000,
    },
    asks: everyone(
      "filingUnit/meCareProviderExpenses/star5 filingUnit/meCareProviderExpenses/regular",
      "/filingUnit/paScheduleDC/qualifyingExpenses?",
    ),
    texts: { regular: [] },
  },
  {
    home: "US-NJ",
    couple: true,
    at: "filingUnit/",
    asks: { njTaxableCareBenefits: "", njFirstWorkerExcludedCareBenefits: "couple", njSpecialExclusion: "couple" },
  },
  {
    home: "US-MA",
    couple: true,
    child: true,
    at: "filingUnit/maForm1/",
    asks: {
      ...everyone("paidOverHalfHomeUpkeep assessedSpouseCount exclusionSource", "couple"),
      // Everybody has been counted, until there is somebody else.
      allQualifyingPeopleIdentified: "couple children",
      "filedCarePersonIds/<x>": "",
      ...everyone(`people/<p>/dependency people/<p>/ageAtYearEnd people/<p>/permanentlyDisabled
        people/<p>/incapableAtYearEnd people/<p>/memberAtYearEnd people/<p>/principalHomeOverHalfYear`),
    },
  },
  {
    home: "US-PA",
    child: true,
    asks: { "filingUnit/paDescendantRelationships/<p>": "" },
  },
  {
    // Pennsylvania's own schedule is for a household without a federal claim.
    home: "US-PA",
    child: true,
    given: {
      "filingUnit/paScheduleDC/qualifyingExpenses": [500],
      "filingUnit/paScheduleDC/receivedFederalCredit": false,
    },
    at: "filingUnit/paScheduleDC/",
    asks: everyone(
      "qualifyingExpenses/<r> receivedFederalCredit excludedDependentCareBenefits earnedIncomeLimit",
      "federalclaim",
    ),
  },
  {
    home: "US-MN",
    couple: true,
    asks: { "filingUnit/mnClaimsLicensedDayCareExpenses": "", [`${adult}mnDisabilityIncome`]: "" },
  },
  { home: "US-IA", asks: { "filingUnit/iaClaimsEarlyChildhoodDevelopment": "" } },
  {
    home: "US-DC",
    child: true,
    at: `${child}dcChildCare/`,
    asks: everyone(`birthMonth receivedDistrictSubsidy claimedByAnotherTaxpayer payments/<r>/qualifiedDcFacility
      payments/<r>/serviceMonth payments/<r>/amountPaid`),
  },
  // ---- Pensions
  ...classes("payment", { VA: "vaPension", WV: "wvPension", DE: "dePension", MD: "mdPension", GA: "gaPension" }),
  ...classes("payment", { NC: "ncPension", CT: "ctPension", RI: "riPension", MI: "miPension", OH: "ohLumpSum" }),
  ...classes("pension", { ME: "mePension", MA: "maPension", VT: "vtPension", CA: "caPension", AL: "alPension" }),
  ...classes("pension", { AR: "arPension", MS: "msPension", AZ: "azPension", NM: "nmPension", MN: "mnPension" }),
  ...classes("pension", { WI: "wiPension", HI: "hiExemptPension", DC: "dcGovernmentSurvivorBenefits" }),
  ...classes("pension", { KY: "kyExemptPension", LA: "laExemptPension", OK: "okExemptPension" }),
  {
    home: "US-IN",
    couple: true,
    given: pension,
    at: `${adult}inPension`,
    asks: everyone("  /military /railroad /railroadExtra /civil /survivor /disability", "payment"),
    texts: {
      inPension: ["none", "unclassified"],
      ...Object.fromEntries(
        ["military", "railroad", "railroadExtra", "civil", "survivor", "disability"].map(name => [name, portions]),
      ),
    },
  },
  {
    home: "US-NJ",
    couple: true,
    given: pension,
    at: adult,
    asks: everyone("njGrossPension njTaxablePension", "payment"),
  },
  {
    home: "US-NY",
    couple: true,
    given: { ...pension, "filingUnit/adults/<a>/nyPension": "ordinary" },
    at: adult,
    asks: {
      nyPension: "payment",
      nyAfterBirthday: "payment nyPension!",
      nyExemptPension: "payment nyPension! nyPension=ordinary",
      nyIneligiblePension: "payment nyPension! nyPension=ordinary",
      nyDisabilityPay: "payment nyPension! nyPension=ordinary|ineligible",
      nyDisabilityLine5: "payment nyPension! nyPension=ordinary|ineligible",
      nyDisabilityOverlap: "payment nyPension! nyPension=ordinary nyDisabilityPay! nyDisabilityLine5!",
    },
    texts: { nyPension: ["ordinary", "ordinary", "ineligible", "military"] },
  },
  {
    home: "US-PA",
    couple: true,
    given: { ...pension, "filingUnit/adults/<a>/paPension": "ordinary" },
    at: adult,
    asks: {
      paPension: "payment",
      paTaxablePension: "payment paPension! paPension=ordinary",
      paLocalTaxablePension: "payment paPension! paPension=ordinary|taxable paTaxablePension!",
      disabilityLine1h: "payment",
      disabilityPayrollExempt: "payment disabilityLine1h!",
    },
    texts: { paPension: ["ordinary", "ordinary", "taxable", "military"] },
  },
  {
    home: "US-SC",
    couple: true,
    given: { ...pension, "filingUnit/adults/<a>/scPension": "ordinary" },
    at: adult,
    asks: { scPension: "payment", scMilitaryPortion: "payment scPension=ordinary" },
  },
  {
    home: "US-KS",
    couple: true,
    given: pension,
    at: adult,
    asks: { ksPension: "payment", ksExemptPension: "payment ksPension=" },
  },
  {
    home: "US-NE",
    couple: true,
    given: pension,
    at: adult,
    asks: { nePension: "payment", neExemptPension: "payment nePension=" },
  },
  {
    home: "US-OR",
    couple: true,
    given: { ...pension, "filingUnit/adults/<a>/orPension": "federal" },
    asks: {
      [`${adult}orPension`]: "pension",
      [`${adult}orPriorService`]: "pension orPension=federal",
      [`${adult}orTotalService`]: "pension orPension=federal",
      "filingUnit/orRetirementHouseholdIncome": "couple pension",
      [`${adult}orMedical`]: "",
      [`${adult}orSevereDisability`]: "",
    },
  },
  {
    home: "US-ID",
    couple: true,
    child: true,
    given: { ...pension, "filingUnit/adults/<a>/idPension": "railroad" },
    asks: {
      [`${adult}idPension`]: "pension",
      [`${adult}idRailroadNet`]: "pension idPension=railroad",
      [`${adult}idRailroadDisabilityWages`]: "pension idPension=railroad",
      [`${adult}idFoodMonths`]: "",
      [`${child}idFoodMonths`]: "",
    },
    texts: { idPension: ["railroad", "railroad", "public"] },
  },
  {
    home: "US-ND",
    couple: true,
    given: pension,
    at: `${adult}ndPensionExclusions/`,
    asks: everyone("railroad peaceOfficer military", "pension"),
  },
  {
    home: "US-MO",
    couple: true,
    given: pension,
    at: "homeOverrides/",
    asks: {
      ...everyone("moPensions/<a>/public moPensions/<a>/military moPensions/<a>/railroad", "payment"),
      // Somebody on the return is disabled or a veteran.
      moPtcEligible: "couple",
    },
  },
  {
    home: "US-IA",
    couple: true,
    given: pension,
    at: adult,
    asks: {
      iaDisabledForPensionExclusion: "",
      ...everyone(
        `iaSurvivorPensions/<r>/amount iaSurvivorPensions/<r>/beneficiary iaSurvivorPensions/<r>/inheritedIra
        iaSurvivorPensions/<r>/decedentWouldQualifyByAgeOrDisability iaSurvivorPensions/<r>/coveredPublicSafetyPlan`,
        "payment",
      ),
    },
  },
  {
    home: "US-OH",
    couple: true,
    given: pension,
    asks: {
      [`${adult}ohRetirementIncome`]: "pension",
      "filingUnit/ohPriorLumpSumRetirementCredit": "couple",
      "filingUnit/ohAnnualLumpSumCarryforward": "couple ohPriorLumpSumRetirementCredit=yes",
      "filingUnit/ohPriorLumpSumDistributionCredit": "couple",
      [`${adult}ohPriorRetirementRecipient`]: "/filingUnit/ohPriorLumpSumRetirementCredit=yes",
      [`${adult}ohPriorDistributionRecipient`]: "/filingUnit/ohPriorLumpSumDistributionCredit=yes",
      [`${adult}claimableAsDependent`]: "",
      [`${adult}ohExemptionAllowableToAnother`]: "claimableAsDependent=yes|",
    },
    texts: { ohPriorRetirementRecipient: ["yes"], ohPriorDistributionRecipient: ["yes"] },
  },
  {
    home: "US-MI",
    couple: true,
    given: pension,
    asks: {
      [`${adult}miCityQualifiedPension`]: "pension",
      [`${adult}miSpecialExemption`]: "",
      "filingUnit/miCityOtherIncome": "",
    },
    texts: { miCityQualifiedPension: ["yes"] },
  },
  // ---- Other facts about one person
  {
    home: "US-MD",
    couple: true,
    asks: {
      [`${adult}legallyBlind`]: "",
      [`${adult}mdReaderExpenses`]: "legallyBlind=yes",
      "filingUnit/mdPensionDisability": "couple",
      "filingUnit/mdRtcEligible": "couple",
      "filingUnit/mdRtcIncome": "couple",
    },
  },
  {
    home: "US-NE",
    couple: true,
    child: true,
    given: { "filingUnit/adults/<a>/annualHealthPremium": 3300, "filingUnit/adults/<a>/neRetiredPublicSafety": true },
    asks: {
      [`${adult}neRetiredPublicSafety`]: "",
      [`${adult}annualHealthPremium`]: "",
      [`${adult}healthPremiumTreatment`]: "",
      [`${adult}neEligibleHealthPremium`]: "annualHealthPremium! healthPremiumTreatment! neRetiredPublicSafety=yes",
      [`${adult}neApprovedStaffLevel`]: "",
      [`${adult}neCertifiedStaffCredit`]: "",
      [`${child}neQualifyingCareProgram`]: "",
      [`${child}neParentOrLegalGuardian`]: "",
      "filingUnit/neForm7203ReservedAmount": "",
      "filingUnit/neForm7203CertifiedChildIds/<x>": "",
      "homeOverrides/nePtcQualifiedPaid": "",
    },
  },
  {
    home: "US-IN",
    couple: true,
    at: `${adult}inElderlyClaim/`,
    asks: everyone("residentMonths prisonDays"),
  },
  { home: "US-VA", couple: true, at: adult, asks: everyone("vaDisabilityIncome vaFuneralPremium") },
  {
    home: "US-WV",
    couple: true,
    asks: { [`${adult}wvDisabled`]: "", [`${adult}wvSurvivor`]: "", "filingUnit/wvHeptcOtherIncome": "" },
  },
  {
    home: "US-NJ",
    couple: true,
    at: adult,
    asks: everyone("njDisabled njPensionDisability njPriorDisability"),
  },
  {
    home: "US-HI",
    couple: true,
    child: true,
    asks: everyone(
      `${adult}hiDisability ${adult}hiPresenceMonths ${child}hiPresenceMonths ${child}hiGestationPresence`,
    ),
  },
  {
    home: "US-GA",
    couple: true,
    asks: { [`${adult}gaRetirementDisability`]: "" },
  },
  { home: "US-DE", couple: true, asks: { [`${adult}deDisabled`]: "" } },
  {
    home: "US-LA",
    couple: true,
    child: true,
    asks: {
      [`${adult}laHomeAdaptations`]: "",
      [`${child}laCertifiedCareStars`]: "",
      "filingUnit/laOtherFamilyIncome": "",
    },
  },
  { home: "US-VT", couple: true, given: { "filingUnit/vtVeteran": true }, asks: { [`${adult}vtVeteran`]: "" } },
  {
    home: "US-NM",
    couple: true,
    asks: { "nmCoveredQuarters/<a>": "", "filingUnit/nmRebateCounty": "", "filingUnit/nmMedical": "" },
    texts: { nmRebateCounty: ["los-alamos", "yes", "no"] },
  },
  {
    home: "US-OR",
    couple: true,
    asks: { "orWbfHours/<a>": "" },
    texts: { orWbfHours: ["500", "untracked-flat"] },
  },
  { home: "US-OR", couple: true, given: { "orWbfHours/<a>": [80, 80] }, asks: { "orWbfHours/<a>/<r>": "" } },
  {
    home: "US-DC",
    couple: true,
    at: "homeOverrides/",
    asks: {
      dcDisabilityClaimants: "newcomer",
      // Nobody has asked the new spouse.
      "dcDisabilityClaimants/<a>": "newcomer",
      dcIncomeTaxPaid: "",
      dcPropertyTaxPaid: "",
    },
    texts: { dcDisabilityClaimants: ["none", "unconfirmed"] },
  },
  {
    home: "US-DC",
    couple: true,
    at: "filingUnit/dcScheduleN/",
    asks: {
      claimantId: "leaver",
      ...everyone(
        `minorChildrenLivingApartUnderOrder courtOrderDays governmentCollection currentSupportDue
        supportPaidByYearEnd`,
        "claimantId?",
      ),
    },
    texts: { courtOrderDays: ["100", "366"] },
  },
  // ---- Household receipts
  {
    home: "US-OK",
    couple: true,
    child: true,
    asks: {
      ...everyone(`filingUnit/okPriorYearEic/earnedIncome filingUnit/okPriorYearEic/agi filingUnit/okOtherReceipts
        filingUnit/okEitcReceived/federal filingUnit/okEitcReceived/oklahoma ${child}okSalesResident`),
      "filingUnit/okSalesClaim": "couple",
      "filingUnit/okPropertyClaim": "tenure",
    },
  },
  {
    home: "US-OH",
    couple: true,
    child: true,
    asks: {
      ...everyone(
        `withoutMedicareOrEmployerPlan federalEligibleLine1 longTermCare federalEligibleLongTermCare
        includedInOtherMedical line3IncludedInOtherMedical`.replace(/\S+/g, "filingUnit/ohMedicalPremiums/$&"),
      ),
      "filingUnit/ohMedicalPremiums/longTermCareInsuredId": "leaver",
      [`${adult}ohAdultMunicipalWages`]: "",
      [`${child}ohDependentExemption`]: "",
    },
    texts: { federalEligibleLine1: ["0"], federalEligibleLongTermCare: ["0"] },
  },
  {
    home: "US-MI",
    child: true,
    rents: true,
    at: "filingUnit/",
    asks: {
      miOtherReceipts: "",
      miPublicAssistance: "miOtherReceipts?",
      miAdditionalPremiums: "",
      miNoMove: "tenure",
      miPreviousMonthlyRent: "tenure miNoMove=no",
      "dependents/<c>/miDisabilityExemptionClaimed": "",
    },
    texts: { miOtherReceipts: ["2300", "12000"], miPublicAssistance: ["500"], miNoMove: ["no", "no", "yes"] },
  },
  {
    home: "US-CT",
    couple: true,
    given: { "homeOverrides/ctVehiclePropertyTaxPaid": [120, 80] },
    asks: {
      "filingUnit/ctRenterGrant": "",
      "filingUnit/ctRailroadRemainder": "couple",
      "homeOverrides/ctVehiclePropertyTaxPaid/<r>": "",
    },
  },
  {
    home: "US-WI",
    couple: true,
    rents: true,
    given: { "filingUnit/adults/<a>/legallyBlind": true },
    asks: {
      "filingUnit/wiHomesteadDisabled": "couple",
      "filingUnit/wiFirstSpouseCareWageAddition": "couple",
      "filingUnit/wiRentIncludesHeat": "tenure",
      "filingUnit/wiAdditionalHomesteadIncome": "",
      "filingUnit/wiPriorHomesteadRepayment": "",
      [`${adult}legallyBlind`]: "",
      [`${adult}wiBlindTransport`]: "legallyBlind=yes",
    },
  },
  { home: "US-SC", couple: true, asks: { "filingUnit/scFirstSpouseCareWageAddition": "couple" } },
  // ---- Housing
  ...["OK", "NM", "AL", "AR", "CA", "DE", "FL", "GA", "ID", "KY", "MS"].map(state => compared(state)),
  ...["NC", "SC", "TX", "VA", "WA"].map(state => compared(state)),
  compared("PA", { "pa1000/qualifyingPropertyTaxPaid": "bill:PA" }),
  compared("MA", { "filingUnit/maEligiblePropertyTax": "bill:MA" }),
  compared("RI", { "filingUnit/riEligibleTax": "bill:RI" }),
  // The page can't restore these two bills or the amounts beside them yet, so the store must refuse them.
  compared("IL", { "filingUnit/ilEligiblePropertyTax": "bill:IL" }, true),
  compared("ME", { "filingUnit/meEligiblePropertyTax": "bill:ME" }, true),
  {
    home: "US-CA",
    rents: true,
    asks: { "filingUnit/caRenterEligible": "status tenure" },
    texts: { caRenterEligible: ["yes", "no", "one-spouse"] },
  },
  {
    home: "US-WI",
    given: homeBill,
    at: "homeOverrides/",
    asks: {
      // Without its No, a bill before the credits would pass for the bill after them.
      annualPropertyBill: "tenure relief",
      propertyReliefAlreadyIncluded: "nobill:home",
      wiPropertyTaxPaid: "tenure",
    },
    texts: { propertyReliefAlreadyIncluded: ["no", "no", "yes"] },
  },
  {
    home: "US-NJ",
    given: { ...homeBill, "homeOverrides/propertyReliefAlreadyIncluded": true },
    asks: {
      "homeOverrides/annualPropertyBill": "tenure",
      "homeOverrides/propertyReliefAlreadyIncluded": "nobill:home",
      "homeOverrides/njEmbeddedRelief": "bill:home propertyReliefAlreadyIncluded=yes|",
      "filingUnit/njPropertyPayments": "",
      "filingUnit/njTaxableRecovery": "njPropertyPayments!",
      "filingUnit/njTaxableRental": "tenure",
      "filingUnit/njWorksheetH": "tenure",
    },
  },
  {
    home: "US-WV",
    given: homeBill,
    asks: { "homeOverrides/annualPropertyBill": "tenure", "homeOverrides/wvSctcTax": "bill:home" },
  },
  {
    home: "US-IN",
    given: homeBill,
    asks: {
      "homeOverrides/annualPropertyBill": "tenure",
      "homeOverrides/inLakeResidentialCreditClaimed": "bill:home",
      "homeOverrides/inCountyFips": "",
    },
    texts: { inCountyFips: ["089", "097"] },
  },
  {
    home: "US-MA",
    couple: true,
    given: homeBill,
    asks: {
      "homeOverrides/annualPropertyBill": "tenure",
      "filingUnit/maEligiblePropertyTax": "bill:MA",
      "filingUnit/maAssessedValue": "tenure",
      "filingUnit/maWaterSewer": "tenure",
      "filingUnit/maTaxableRental": "tenure",
      "filingUnit/maAdditionalIncome": "",
    },
  },
  {
    home: "US-RI",
    couple: true,
    child: true,
    given: homeBill,
    asks: {
      "homeOverrides/annualPropertyBill": "tenure",
      "filingUnit/riEligibleTax": "bill:RI",
      "filingUnit/riPropertyClaim": "couple tenure",
      "filingUnit/riAdditionalMember": "",
      // Whether any of the children lived there for part of the year.
      "filingUnit/riPartialMonthMember": "children",
      "filingUnit/riLandRent": "tenure",
      "filingUnit/riEligibleRent": "tenure",
      "filingUnit/riAdditionalIncome": "",
    },
  },
  {
    home: "US-ME",
    given: homeBill,
    asks: { "homeOverrides/annualPropertyBill": "tenure", "filingUnit/meDeferredTax": "bill:ME" },
  },
  {
    home: "US-PA",
    couple: true,
    given: homeBill,
    asks: {
      "homeOverrides/annualPropertyBill": "tenure",
      ...Object.fromEntries(Object.entries(rebate).map(([name, why]) => [`pa1000/${name}`, why])),
      "homeOverrides/cityEffectivePercentOfGross": "",
      "homeOverrides/paCityIncomeTaxPercentOfGross": "cityEffectivePercentOfGross0",
    },
    texts: {
      widowedDuringYear: ["yes", "yes", "no"],
      cityEffectivePercentOfGross: ["0", "4"],
      paCityIncomeTaxPercentOfGross: ["0", "3"],
    },
  },
  {
    unasked: true,
    home: "US-PA",
    asks: Object.fromEntries(Object.entries(rebate).map(([name, why]) => [`homeOverrides/pa1000/${name}`, why])),
  },
  {
    home: "US-NY",
    rents: true,
    at: "filingUnit/",
    asks: everyone("nyTaxableRental nyResidenceMonths nyRealPropertyValue", "tenure"),
  },
  {
    home: "US-AZ",
    couple: true,
    rents: true,
    at: "filingUnit/",
    asks: {
      azTitleXvi: "couple",
      azPtcHouseholdIncome: "couple",
      azSharedHome: "",
      azForm201: "tenure",
      azLotForm201: "tenure",
    },
  },
  { home: "US-NM", at: "filingUnit/", asks: everyone("nmLotRent nmPitRcRent", "tenure") },
  { home: "US-MN", couple: true, rents: true, asks: { "filingUnit/mnRenterDisabled": "couple" } },
  {
    home: "US-NH",
    at: "nhHomesteadRelief/",
    asks: everyone(
      `town assessedValueAfterExemptions qualifyingHomesteadPercent equalizationRatio stateEducationTaxPerThousand`,
      "tenure",
    ),
    texts: { town: ["concord", "dover"], equalizationRatio: ["0.851", "1"] },
  },
  {
    unasked: true,
    home: "US-NH",
    at: "homeOverrides/nhHomesteadRelief/",
    asks: everyone(
      "assessedValueAfterExemptions qualifyingHomesteadPercent equalizationRatio stateEducationTaxPerThousand",
      "tenure",
    ),
  },
  {
    home: "US-MD",
    asks: everyone("homeOverrides/marylandLocality homeOverrides/combinedSalesPercent"),
  },
  { home: "US-NY", asks: { "homeOverrides/countyEffectivePercentOfGross": "" } },
  {
    home: "US-OH",
    at: "homeOverrides/",
    asks: {
      ...everyone("ohSchoolDistrict/base ohSchoolDistrict/ratePercent ohMunicipalRatePercent"),
      ...everyone(
        "ohMunicipalBase/kind ohMunicipalBase/municipality ohMunicipalBase/exemptIncome ohMunicipalBase/deductionAddbacks",
        "/homeOverrides/ohMunicipalRatePercent?",
      ),
    },
    texts: { kind: ["ohio-agi", "ohio-agi", "qualifying-wages"], municipality: ["mentor"] },
  },
  {
    // One question about who pays the rent and for what.
    home: "US-DC",
    couple: true,
    rents: true,
    asks: {
      "homeOverrides/dcScheduleH/claimantId": "leaver",
      "homeOverrides/dcScheduleH/claimantAge": "couple claimantId^",
      "homeOverrides/dcScheduleH/eligibleClaimantIds": "tenure newcomer",
      "homeOverrides/dcScheduleH/eligibleClaimantIds/<a>": "tenure newcomer",
      "homeOverrides/dcScheduleH/rentShare/id": "tenure couple payers",
      "homeOverrides/dcScheduleH/rentShare/monthly": "tenure couple payers",
      "homeOverrides/dcScheduleH/priorDcOwnerMonths": "tenure",
      "homeOverrides/dcScheduleH/finalDcRentalMonths": "tenure",
      "homeOverrides/dcScheduleH/priorDcRentalMonths": "tenure",
      "homeOverrides/dcScheduleH/taxablePrivateRental": "tenure",
      "homeOverrides/dcScheduleH/annualRentalSupplement": "tenure /housingSubsidyStatus=subsidized|unknown|",
      "homeOverrides/dcDisabledOwner": "tenure couple dcScheduleH/priorDcOwnerMonths0",
      "homeOverrides/annualPropertyBill": "tenure dcScheduleH/priorDcOwnerMonths0",
      housingSubsidyStatus: "",
    },
    texts: {
      eligibleClaimantIds: ["none"],
      claimantAge: ["40", "70"],
      priorDcOwnerMonths: ["0", "1", "2"],
      finalDcRentalMonths: ["5", "10"],
      priorDcRentalMonths: ["0", "1"],
    },
  },
  {
    refused: true,
    home: "US-DC",
    couple: true,
    rents: true,
    at: "filingUnit/dcRental/",
    asks: {
      housing: "tenure",
      "eligibleClaimantIds/<a>": "tenure newcomer",
      "rentShare/id": "tenure couple payers",
      "rentShare/monthly": "tenure couple payers",
      annualRentalSupplement: "tenure housing=taxable-assisted",
    },
  },
  {
    home: "US-KS",
    couple: true,
    // The receipt as older links have it. It counts before the other one, in the engine and on the page.
    given: {
      ...homeBill,
      "homeOverrides/ksHomestead/federalEitcReceived": 800,
      "filingUnit/ksFederalEitcReceived": 0,
    },
    asks: {
      "filingUnit/ksFederalEitcReceived": "",
      "homeOverrides/annualPropertyBill": "tenure",
      "homeOverrides/ksPriorYearRefundAwarded": "nobill:home",
      "homeOverrides/ksPriorYearRefundReceived": "nobill:home ksPriorYearRefundAwarded^",
      "homeOverrides/ksRefundAdvance": "nobill:home",
      ...everyone(
        `eligibleGeneralPropertyTax deductiblePropertyTaxPaid timelyPaidTax`.replace(
          /\S+/g,
          "homeOverrides/ksHomestead/$&",
        ),
        "bill:home",
      ),
      ...everyone(
        `assistance otherHouseholdIncome priorYearRefundAwarded priorYearRefundReceived refundAdvance
        otherClaimFiled`.replace(/\S+/g, "homeOverrides/ksHomestead/$&"),
        "nobill:home",
      ),
      ...everyone(
        `wagesOrKansasAgi otherTaxableIncome eligibleSocialSecurityAndSsi additionalPensionsAndRailroad
        disabilityVeteranOrSurvivorQualification svrBaseYear svrBaseYear/value svrBaseYear/tax svrQualification
        svrOtherKansasAgi`.replace(/\S+/g, "homeOverrides/ksHomestead/$&"),
        "nobill:home couple",
      ),
    },
  },
  {
    // This receipt moves to the shared answer when its section goes.
    unasked: true,
    home: "US-KS",
    asks: { "homeOverrides/ksHomestead/federalEitcReceived": "nobill:home /filingUnit/ksFederalEitcReceived^" },
  },
  // One answer for a couple, from before the page asked about each of them.
  { unasked: true, home: "US-VT", asks: { "filingUnit/vtVeteran": "couple /filingUnit/adults/<a>/vtVeteran^" } },
  {
    home: "US-IA",
    rents: true,
    at: "homeOverrides/iaRentReceipts/<r>/",
    asks: everyone("baseYear householdIncome qualifyingRent ageAtBaseYearEnd totallyDisabledAtBaseYearEnd"),
    texts: { baseYear: ["2025"] },
  },
  {
    home: "US-MI",
    given: homeBill,
    at: "homeOverrides/",
    asks: {
      annualPropertyBill: "tenure",
      ...everyone(
        `miFarmland/agreementTax miFarmland/otherEligibleTax miHomesteadTaxableValueExcludingFarmland
        miHomeHeating/billing miHomeHeating/exemptions miHomeHeating/billedCosts`,
        "tenure",
      ),
    },
    texts: { billing: ["separate"] },
  },
  {
    // The whole application is about this bill and these applicants.
    home: "US-ND",
    couple: true,
    given: homeBill,
    at: "homeOverrides/",
    asks: {
      annualPropertyBill: "tenure",
      ...everyone(
        `tenure primaryResidenceApproved paidInFullByDiscountDeadline homestead/applicantAge
        homestead/permanentlyTotallyDisabled homestead/adjustedHouseholdIncome homestead/taxableAssessedValue
        homestead/millRate mobileHomeLotRefund/applicantAge mobileHomeLotRefund/permanentlyTotallyDisabled
        mobileHomeLotRefund/adjustedHouseholdIncome mobileHomeLotRefund/annualEligibleRent`.replace(
          /\S+/g,
          "ndPropertyRelief/$&",
        ),
        "nobill:home couple",
      ),
    },
    texts: { tenure: ["owner"] },
  },
  {
    home: "US-ND",
    couple: true,
    rents: true,
    at: "homeOverrides/ndPropertyRelief/",
    asks: everyone(
      "tenure applicantAge permanentlyTotallyDisabled adjustedHouseholdIncome annualEligibleRent",
      "nobill:home couple",
    ),
    texts: { tenure: ["renter"] },
  },
  {
    home: "US-VT",
    couple: true,
    at: "homeOverrides/",
    asks: {
      ...everyone(
        `vtHomestead/listedHousesiteValue vtHomestead/educationRatePercent vtHomestead/municipalRatePercent
        vtHomestead/commonLevelOfAppraisal vtHomestead/incomeSpendingAdjustment vtAnnualUnitNetRent`,
        "tenure",
      ),
      "vtHomestead/householdIncomeLineZ": "couple",
    },
  },
  {
    home: "US-MN",
    given: homeBill,
    at: "homeOverrides/",
    asks: {
      annualPropertyBill: "tenure",
      ...everyone(
        `specialOnly priorYearHouseholdIncome qualifyingLotRent specialRefund/adjustedPriorPropertyTax
        specialRefund/improvementsAndExclusionsPercent`.replace(/\S+/g, "mnHomesteadRefundReceived/$&"),
        "nobill:home",
      ),
      "mnPriorYearPropertyTaxRefund/amountReceived": "",
      "mnPriorYearPropertyTaxRefund/federallyTaxableAmount": "",
      mnPaidLeaveWithheld: "",
      mnPaidLeaveEmployerPickup: "mnPaidLeaveWithheld?",
    },
  },
];
