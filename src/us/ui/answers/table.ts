import type { Field } from "./paths.ts";

/**
 * Every saved field, under the changes that end it. The store clears by this table and nothing else, and a test fails
 * when the contract has a field that isn't here.
 *
 * In a name, `*` is a person, whose answers leave with them. `+` is a person on a filed form, which still names them
 * afterwards. `#` is a row. An answer under a person's care statement ends with the statement too.
 *
 * What ends an answer:
 * - `tenure`, `status`, `home`: a change of it. `adults`: one joins or leaves, for facts about either or both of them.
 *   `joined`: a new adult, whom nobody has asked about. `children`: a dependent joins or leaves. `grown`: anybody of 18
 *   or over leaves, for amounts that name no person.
 * - `claim`: a care statement is removed. `named`: the person it names leaves. `moved:XX`: a move to or from the state.
 * - `bill:XX`: the state's bill is replaced, cleared or moved. `nobill:XX`: it is cleared or moved.
 * - `~key`: any change of that answer. `!key`: it becomes blank or zero. `-key`: it becomes blank. `key=a|b`: it becomes
 *   anything but these. `^key`: somebody answers or clears it, for an older format of the same answer. The key is in the
 *   same section unless it starts with a slash. `pension` is this adult's pension.
 */
export const comparisons = "PA OK NM AL AR CA DE FL GA ID KY MS NC SC TX VA WA MA RI IL ME".split(" ");
const pa1000 = {
  adults: "claimantAge coResidentSpouseAge widowedDuringYear permanentlyDisabledUnableToWork householdIncomeLine13",
  "adults widowedDuringYear=yes|": "widowedDays",
  tenure: "landlordPaidTaxOrPilt supplementalCityResident qualifyingRentPaid",
  "bill:PA": "qualifyingPropertyTaxPaid",
};
const nhParcel =
  "assessedValueAfterExemptions qualifyingHomesteadPercent equalizationRatio stateEducationTaxPerThousand";

export const table: ReadonlyMap<Field, readonly string[]> = new Map([
  ...under("", {
    "": `country year home residenceAndWork employment seniorResidence tenure housingSubsidyStatus nmCoveredQuarters/*
      orWbfHours/{* */#} household/{annualTaxableSpending homeValue monthlyQualifyingRent qualifyingRentMonths
      annualMiles litresPer100Km annualCharitableGifts annualUnreimbursedMedical}`,
    tenure: `household/annualMortgageInterest nhHomesteadRelief/{town ${nhParcel}}`,
  }),
  ...comparisons.flatMap(state =>
    under("", { [`tenure moved:${state}`]: `${state.toLowerCase()}ComparisonPropertyBill` }),
  ),
  ...under("pa1000/", pa1000),
  ...under("filingUnit/", {
    "": `filingStatus eligibleForFilingStatus miCityOtherIncome okPriorYearEic/{earnedIncome agi} laOtherFamilyIncome
      ksFederalEitcReceived okOtherReceipts okEitcReceived/{federal oklahoma} miOtherReceipts miAdditionalPremiums
      ohMedicalPremiums/{withoutMedicareOrEmployerPlan federalEligibleLine1 longTermCare federalEligibleLongTermCare
      includedInOtherMedical line3IncludedInOtherMedical} njTaxableCareBenefits njPropertyPayments ctRenterGrant
      maForm1/filedCarePersonIds/+ maForm1/people/*/{dependency ageAtYearEnd permanentlyDisabled incapableAtYearEnd
      memberAtYearEnd principalHomeOverHalfYear} paDescendantRelationships/* mnClaimsLicensedDayCareExpenses
      iaClaimsEarlyChildhoodDevelopment wiAdditionalHomesteadIncome wiPriorHomesteadRepayment neForm7203ReservedAmount
      neForm7203CertifiedChildIds/+ azSharedHome riAdditionalMember riAdditionalIncome wvHeptcOtherIncome
      maAdditionalIncome nmMedical nmRebateCounty nmPitRc/{additionalHouseholdIncome custodialYearEndAges/*
      qualifyingCare/*/#/days qualifyingCare/*/#/dailyFee} dependentCare/persons/*/{personId ageAtCare orAgeOnJanuary1
      nyAgeAtYearEnd incapableOfSelfCare residenceTestMet netExpenses netExpenses/#/qualifiedDcFacility
      netExpenses/#/serviceMonth netExpenses/#/amountPaid} dependentCare/{caServiceLocation orStudentCare
      orCareAlsoClaimedAsMedical excludedDependentCareBenefits} refundableAmericanOpportunityCredit
      nonrefundableEducationCredit excessBenefitRepayment/{includedInPriorIncome priorTaxDecrease}`,
    named: "defaultPremiumPayerId ohMedicalPremiums/longTermCareInsuredId dcScheduleN/claimantId",
    "-dcScheduleN/claimantId": `dcScheduleN/{minorChildrenLivingApartUnderOrder courtOrderDays governmentCollection
      currentSupportDue supportPaidByYearEnd}`,
    adults: `okSalesClaim ohPriorLumpSumRetirementCredit ohPriorLumpSumDistributionCredit nycCareResidence
      nycCareResidence/{status cityTax residentIncomeShare} njFirstWorkerExcludedCareBenefits
      maForm1/{paidOverHalfHomeUpkeep assessedSpouseCount exclusionSource} mnRenterDisabled wiHomesteadDisabled
      wiFirstSpouseCareWageAddition scFirstSpouseCareWageAddition ar2441/firstSpouseWageAddition njSpecialExclusion
      ctRailroadRemainder meDisabledVeteran mdPensionDisability mdRtcEligible mdRtcIncome azTitleXvi
      azPtcHouseholdIncome nmPitRc/pensionBasis dependentCare/deemedEarningsMonths/#/{workerId month
      actualEarnedIncome reason}`,
    "adults ^adults/*/vtVeteran": "vtVeteran",
    "adults children": "maForm1/allQualifyingPeopleIdentified",
    children: "riPartialMonthMember",
    "adults !pension": "orRetirementHouseholdIncome",
    "adults ohPriorLumpSumRetirementCredit=yes": "ohAnnualLumpSumCarryforward",
    "adults tenure": "riPropertyClaim",
    "status tenure": "caRenterEligible",
    tenure: `okPropertyClaim miNoMove wiRentIncludesHeat njTaxableRental njWorksheetH riLandRent riEligibleRent
      nyTaxableRental nyResidenceMonths nyRealPropertyValue maTaxableRental maAssessedValue maWaterSewer azForm201
      azLotForm201 nmLotRent nmPitRcRent dcRental/housing`,
    "tenure miNoMove=no": "miPreviousMonthlyRent",
    "tenure joined": "dcRental/eligibleClaimantIds/*",
    "tenure adults ~dcRental/eligibleClaimantIds": "dcRental/rentShare/{id monthly}",
    "tenure dcRental/housing=taxable-assisted": "dcRental/annualRentalSupplement",
    "-miOtherReceipts": "miPublicAssistance",
    "~njPropertyPayments": "njTaxableRecovery",
    "bill:MA": "maEligiblePropertyTax",
    "bill:RI": "riEligibleTax",
    "bill:ME": "meDeferredTax meEligiblePropertyTax",
    "bill:IL": "ilEligiblePropertyTax",
    // The first two are about the federal claim's bills, by person or in the older claim, and the third about others.
    "claim -paScheduleDC/qualifyingExpenses": "meCareProviderExpenses/{regular star5}",
    grown: "meAdultCareExpenses/#",
    claim: `nmPitRc/allPaymentsInCareClaim nyCareWorksheet/{qualifyingPersons netExpenses underFourDependentExpenses}
      ar2441/attendance/{approvedDays otherDays}`,
    "dependentCare/persons=|none": `paScheduleDC/{qualifyingExpenses/# receivedFederalCredit
      excludedDependentCareBenefits earnedIncomeLimit}`,
  }),
  ...under("filingUnit/adults/*/", {
    "": `id age januaryFirstBirthday legallyBlind inElderlyClaim/{residentMonths prisonDays} eligibleSsn
      annualQualifyingPension laHomeAdaptations gaRetirementDisability njDisabled njPensionDisability
      njPriorDisability hiDisability hiPresenceMonths vtVeteran deDisabled vaDisabilityIncome vaFuneralPremium
      wvDisabled wvSurvivor caSeniorHead orMedical orSevereDisability idFoodMonths neRetiredPublicSafety
      mnDisabilityIncome miSpecialExemption socialSecurityBenefits/{gross taxable nontaxable}
      railroadEquivalentBenefits/{gross taxable nontaxable} iaDisabledForPensionExclusion claimableAsDependent
      careFullTimeStudent ohAdultMunicipalWages grossAnnualWages annualHealthPremium healthPremiumTreatment
      traditional401kAnnual roth401kAnnual neApprovedStaffLevel neCertifiedStaffCredit`,
    "legallyBlind=yes": "mdReaderExpenses wiBlindTransport",
    "claimableAsDependent=yes|": "ohExemptionAllowableToAnother",
    "/filingUnit/ohPriorLumpSumRetirementCredit=yes": "ohPriorRetirementRecipient",
    "/filingUnit/ohPriorLumpSumDistributionCredit=yes": "ohPriorDistributionRecipient",
    "~annualHealthPremium ~healthPremiumTreatment neRetiredPublicSafety=yes": "neEligibleHealthPremium",
    // These describe one payment, so another amount needs a new answer.
    "~pension !pension": `inPension inPension/{military railroad railroadExtra civil survivor disability}
      njGrossPension njTaxablePension miPension ohLumpSum ksPension nePension vaPension wvPension dePension mdPension
      gaPension ncPension scPension ctPension riPension nyPension paPension disabilityLine1h
      iaSurvivorPensions/#/{amount beneficiary inheritedIra decedentWouldQualifyByAgeOrDisability
      coveredPublicSafetyPlan}`,
    "~pension !pension scPension=ordinary": "scMilitaryPortion",
    "~pension !pension ksPension=": "ksExemptPension",
    "~pension !pension nePension=": "neExemptPension",
    "~pension !pension ~nyPension": "nyAfterBirthday",
    "~pension !pension ~nyPension nyPension=ordinary": "nyExemptPension nyIneligiblePension",
    "~pension !pension ~nyPension nyPension=ordinary|ineligible": "nyDisabilityPay nyDisabilityLine5",
    "~pension !pension ~nyPension nyPension=ordinary ~nyDisabilityPay ~nyDisabilityLine5": "nyDisabilityOverlap",
    "~pension !pension ~disabilityLine1h": "disabilityPayrollExempt",
    "~pension !pension ~paPension paPension=ordinary": "paTaxablePension",
    "~pension !pension ~paPension paPension=ordinary|taxable ~paTaxablePension": "paLocalTaxablePension",
    // These last until the pension goes.
    "!pension": `hiExemptPension dcGovernmentSurvivorBenefits miCityQualifiedPension ohRetirementIncome mePension
      ndPensionExclusions/{railroad peaceOfficer military} maPension vtPension caPension orPension alPension arPension
      msPension kyExemptPension laExemptPension okExemptPension azPension idPension nmPension mnPension wiPension`,
    "!pension orPension=federal": "orPriorService orTotalService",
    "!pension idPension=railroad": "idRailroadNet idRailroadDisabilityWages",
  }),
  ...under("filingUnit/dependents/*/", {
    "": `id januaryFirstBirthday age eligibleSsn okSalesResident idFoodMonths hiPresenceMonths hiGestationPresence
      monthsInHome laCertifiedCareStars orWfhdcHouseholdMember inLegalGuardianship relationship fullTimeStudent
      permanentlyDisabled miDisabilityExemptionClaimed providedOverHalfOwnSupport eitcQualifyingChild
      childTaxCreditQualifyingChild otherDependentCreditEligible ohDependentExemption neQualifyingCareProgram
      neParentOrLegalGuardian dcChildCare/{birthMonth receivedDistrictSubsidy claimedByAnotherTaxpayer
      payments/#/qualifiedDcFacility payments/#/serviceMonth payments/#/amountPaid}`,
  }),
  ...under("homeOverrides/pa1000/", pa1000, " home"),
  ...under(
    "homeOverrides/",
    {
      "": `home year nePtcQualifiedPaid ohSchoolDistrict/{base ratePercent} ohMunicipalRatePercent dcIncomeTaxPaid
        dcPropertyTaxPaid iaRentReceipts/#/{baseYear householdIncome qualifyingRent ageAtBaseYearEnd
        totallyDisabledAtBaseYearEnd} ctVehiclePropertyTaxPaid/# mnPaidLeaveWithheld inCountyFips marylandLocality
        mnPriorYearPropertyTaxRefund/{amountReceived federallyTaxableAmount} combinedSalesPercent
        countyEffectivePercentOfGross cityEffectivePercentOfGross`,
      "-ohMunicipalRatePercent": "ohMunicipalBase/{kind municipality exemptIncome deductionAddbacks}",
      "!cityEffectivePercentOfGross": "paCityIncomeTaxPercentOfGross",
      "-mnPaidLeaveWithheld": "mnPaidLeaveEmployerPickup",
      adults: "moPtcEligible vtHomestead/householdIncomeLineZ",
      "~pension !pension": "moPensions/*/{public military railroad}",
      joined: "dcDisabilityClaimants dcDisabilityClaimants/*",
      tenure: `wiPropertyTaxPaid miHomesteadTaxableValueExcludingFarmland miHomeHeating/{billing exemptions
        billedCosts} miFarmland/{agreementTax otherEligibleTax} vtAnnualUnitNetRent nhHomesteadRelief/{${nhParcel}}
        vtHomestead/{listedHousesiteValue educationRatePercent municipalRatePercent commonLevelOfAppraisal
        incomeSpendingAdjustment} dcScheduleH/{priorDcOwnerMonths finalDcRentalMonths priorDcRentalMonths
        taxablePrivateRental}`,
      named: "dcScheduleH/claimantId",
      "adults ^dcScheduleH/claimantId": "dcScheduleH/claimantAge",
      "tenure joined": "dcScheduleH/eligibleClaimantIds/*",
      "tenure adults ~dcScheduleH/eligibleClaimantIds": "dcScheduleH/rentShare/{id monthly}",
      "tenure /housingSubsidyStatus=subsidized|unknown|": "dcScheduleH/annualRentalSupplement",
      "tenure adults !dcScheduleH/priorDcOwnerMonths": "dcDisabledOwner",
      // `gross`: without its No, Wisconsin's bill before credits would pass for the bill after them.
      "tenure !dcScheduleH/priorDcOwnerMonths gross": "annualPropertyBill",
      "bill:home": `wvSctcTax inLakeResidentialCreditClaimed ksHomestead/{eligibleGeneralPropertyTax
        deductiblePropertyTaxPaid timelyPaidTax}`,
      "bill:home propertyReliefAlreadyIncluded=yes|": "njEmbeddedRelief",
      "nobill:home": `propertyReliefAlreadyIncluded ksPriorYearRefundAwarded ksRefundAdvance ksHomestead/{assistance
        otherHouseholdIncome priorYearRefundAwarded priorYearRefundReceived refundAdvance otherClaimFiled}
        mnHomesteadRefundReceived/{specialOnly priorYearHouseholdIncome qualifyingLotRent
        specialRefund/adjustedPriorPropertyTax specialRefund/improvementsAndExclusionsPercent}`,
      // The page now asks about the receipt itself, and an older answer moves there when it ends here.
      "nobill:home ^/filingUnit/ksFederalEitcReceived": "ksHomestead/federalEitcReceived",
      "nobill:home ^ksPriorYearRefundAwarded": "ksPriorYearRefundReceived",
      "nobill:home adults": `ksHomestead/{wagesOrKansasAgi otherTaxableIncome eligibleSocialSecurityAndSsi
        additionalPensionsAndRailroad disabilityVeteranOrSurvivorQualification svrBaseYear svrBaseYear/value
        svrBaseYear/tax svrQualification svrOtherKansasAgi} ndPropertyRelief/{tenure primaryResidenceApproved
        paidInFullByDiscountDeadline applicantAge permanentlyTotallyDisabled adjustedHouseholdIncome
        annualEligibleRent} ndPropertyRelief/homestead/{applicantAge permanentlyTotallyDisabled
        adjustedHouseholdIncome taxableAssessedValue millRate} ndPropertyRelief/mobileHomeLotRefund/{applicantAge
        permanentlyTotallyDisabled adjustedHouseholdIncome annualEligibleRent}`,
    },
    " home",
  ),
]);

function under(start: Field, rows: Record<string, string>, always = ""): [Field, string[]][] {
  const list = (text: string) => text.split(/\s+/).filter(Boolean);
  const full = (end: string) => {
    const [, mark, key, values = ""] = /^([~!^-]?)([^=]+)(=.*)?$/.exec(end) ?? [];
    if (!mark && !values) return end;
    if (key === "pension") return `${mark}filingUnit/adults/*/annualQualifyingPension`;
    return mark + (key.startsWith("/") ? key.slice(1) : start + key) + values;
  };
  const inside = (_: string, section: string, inner: string) => ` ${inner.trim().replace(/\S+/g, `${section}$&`)}`;
  const each = (names: string) => list(names.replace(/(\S*)\{([^}]*)\}/g, inside));
  return Object.entries(rows).flatMap(([ends, names]) =>
    each(names).map((name): [Field, string[]] => [start + name, list(ends + always).map(full)]),
  );
}
