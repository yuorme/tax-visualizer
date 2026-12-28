import { z } from "zod";
import nmPopulation from "../../../data/us/2026/local/nm/counties.json" with { type: "json" };
import workingAgeCoverage from "../../../data/us/working-age-coverage.json" with { type: "json" };
import { ksClaimSchema } from "./kansas.ts";
import { clearPropertyAmounts } from "./property-amounts.ts";
import {
  filingStatusSchema,
  identifierSchema,
  type Jurisdiction,
  jurisdictionSchema,
  nonnegativeSchema,
  percentSchema,
  taxYearSchema,
} from "./values.ts";

export const nmCounties = Object.keys(nmPopulation.residents);

// Each entry covers this recipient's annual benefits of one kind. Gross is before Medicare
// premiums and repayments and includes workers' compensation offsets (so SSA-1099/RRB-1099 Box 5
// net benefits after repayments and before Medicare premiums cannot exceed gross). Taxable is the
// filed Form 1040 line 6b portion. Nontaxable is the Schedule R line 13a amount (generally Box 5
// minus taxable). A negative Box 5 is entered as a signed nontaxable amount with zero taxable.
const statementAmount = nonnegativeSchema.multipleOf(0.01);
const benefitStatement = z
  .strictObject({
    gross: statementAmount,
    taxable: statementAmount,
    nontaxable: z.number().multipleOf(0.01).optional(),
  })
  .refine(b => (b.nontaxable ?? 0) >= 0 || b.taxable === 0, "An excess repayment has zero taxable benefits")
  .refine(
    b => Math.round(b.taxable * 100) + Math.round((b.nontaxable ?? 0) * 100) <= Math.round(b.gross * 100),
    "Benefit portions cannot exceed gross benefits",
  );

// A yearly amount does not attest a filed line 6b, even when that line would be zero.
const yearlyBenefit = z
  .strictObject({ gross: statementAmount, nontaxable: statementAmount.optional() })
  .refine(b => (b.nontaxable ?? 0) <= b.gross, "Benefit portions cannot exceed gross benefits");

const workerSchema = z.strictObject({
  unfiledSocialSecurity: yearlyBenefit.optional(),
  // On launch examples the editor also uses "unclassified" to invalidate old choices.
  mixedPensions: z.array(jurisdictionSchema).optional(),
  id: z.string().min(1),
  // Actual age on December 31. Federal age tests may count the day before a January 1 birthday.
  age: nonnegativeSchema.int(),
  januaryFirstBirthday: z.boolean().optional(),
  // Meets the legal blindness test at year end. Older wage scenarios assumed no blindness.
  legallyBlind: z.boolean().optional(),
  // Schedule 2 taxable portions. An empty allocation confirms an ordinary pension.
  inPension: z
    .union([
      z.literal("unclassified"),
      z.strictObject({
        military: nonnegativeSchema.optional(),
        railroad: nonnegativeSchema.optional(),
        railroadExtra: nonnegativeSchema.optional(),
        civil: nonnegativeSchema.optional(),
        survivor: nonnegativeSchema.optional(),
        // IT-2440 lines 1 minus 3, after applying the weekly limit.
        disability: nonnegativeSchema.optional(),
      }),
    ])
    .optional(),
  inElderlyClaim: z
    .strictObject({
      residentMonths: nonnegativeSchema.int().max(12).optional(),
      prisonDays: nonnegativeSchema.int().max(366).optional(),
    })
    .optional(),
  eligibleSsn: z.boolean(),
  // Federally taxable periodic qualified retirement payments, including individual retirement annuities,
  // with no early-distribution penalty.
  annualQualifyingPension: nonnegativeSchema.optional(),
  // D-40 line 12, before the age test. Zero confirms the entire pension is ordinary taxable income.
  dcGovernmentSurvivorBenefits: nonnegativeSchema.optional(),
  // Fully excluded part before applying the per-person cap to remaining qualified retirement.
  kyExemptPension: nonnegativeSchema.optional(),
  // Certified disability-related adaptations of this claimant's primary residence (Schedule E, 49E).
  laHomeAdaptations: nonnegativeSchema.optional(),
  laExemptPension: nonnegativeSchema.optional(),
  okExemptPension: nonnegativeSchema.optional(),
  gaRetirementDisability: z.boolean().optional(),
  // Ordinary NY and PA payments may include these separately classified portions.
  nyExemptPension: nonnegativeSchema.optional(),
  nyIneligiblePension: nonnegativeSchema.optional(),
  nyDisabilityLine5: nonnegativeSchema.optional(),
  nyDisabilityPay: nonnegativeSchema.optional(),
  nyDisabilityOverlap: nonnegativeSchema.optional(),
  disabilityLine1h: nonnegativeSchema.optional(),
  disabilityPayrollExempt: z.boolean().optional(),
  paLocalTaxablePension: nonnegativeSchema.optional(),
  paTaxablePension: nonnegativeSchema.optional(),
  // NJ-1040 line 8, line 28a and prior PAS-1 each have a different disability test.
  njDisabled: z.boolean().optional(),
  njPensionDisability: z.boolean().optional(),
  njPriorDisability: z.boolean().optional(),
  njGrossPension: nonnegativeSchema.optional(),
  njTaxablePension: z.union([nonnegativeSchema, z.literal("unclassified")]).optional(),
  ctPension: z.enum(["ordinary", "ira", "teacher", "military", "railroad", "taxable", "unclassified"]).optional(),
  riPension: z.enum(["ordinary", "ira", "military", "railroad", "unclassified"]).optional(),
  nyPension: z.enum(["ordinary", "exempt", "railroad", "military", "ineligible", "unclassified"]).optional(),
  // Own qualifying payments received after the line 29 birthday, before the individual cap.
  nyAfterBirthday: nonnegativeSchema.optional(),
  paPension: z.enum(["ordinary", "railroad", "military", "taxable", "unclassified"]).optional(),
  hiDisability: z.boolean().optional(),
  hiPresenceMonths: nonnegativeSchema.int().max(12).optional(),
  hiExemptPension: nonnegativeSchema.optional(),
  mePension: z.enum(["ordinary", "ineligible", "military", "railroad"]).optional(),
  maPension: z.enum(["ordinary", "exempt", "reciprocal", "military", "railroad"]).optional(),
  vtVeteran: z.boolean().optional(),
  vtPension: z.enum(["ordinary", "csrs", "other", "military", "railroad"]).optional(),
  dePension: z.enum(["unclassified", "ordinary", "ineligible", "military", "railroad"]).optional(),
  deDisabled: z.boolean().optional(),
  vaDisabilityIncome: nonnegativeSchema.optional(),
  vaFuneralPremium: nonnegativeSchema.optional(),
  vaPension: z.enum(["unclassified", "ordinary", "military", "railroad", "exempt"]).optional(),
  wvPension: z.enum(["unclassified", "ordinary", "military", "railroad", "public", "public-safety"]).optional(),
  wvDisabled: z.boolean().optional(),
  wvSurvivor: z.enum(["none", "first-qualified", "first", "second"]).optional(),
  // Form 502SU code h, personal cost remaining after any federal §213 allowance.
  mdReaderExpenses: nonnegativeSchema.optional(),
  mdPension: z
    .enum(["unclassified", "ordinary", "ineligible", "military", "railroad", "public-safety", "ranger"])
    .optional(),
  gaPension: z.enum(["unclassified", "ordinary", "military", "railroad", "veteran-survivor"]).optional(),
  ncPension: z.enum(["unclassified", "ordinary", "military", "railroad", "bailey"]).optional(),
  // SC Schedule ADJ line g for a combined ordinary and military pension.
  scMilitaryPortion: nonnegativeSchema.optional(),
  scPension: z
    .enum(["unclassified", "ordinary", "military", "railroad", "exempt", "survivor", "survivor-senior"])
    .optional(),
  caPension: z.enum(["ordinary", "military", "survivor", "railroad"]).optional(),
  caSeniorHead: z.boolean().optional(),
  orPension: z.enum(["ordinary", "federal", "railroad"]).optional(),
  orPriorService: nonnegativeSchema.int().optional(),
  orTotalService: nonnegativeSchema.int().positive().optional(),
  orMedical: nonnegativeSchema.optional(),
  orSevereDisability: z.boolean().optional(),
  alPension: z.enum(["ordinary", "defined-benefit", "military", "railroad"]).optional(),
  arPension: z.enum(["ordinary", "military", "railroad", "taxable"]).optional(),
  msPension: z.enum(["ordinary", "taxable"]).optional(),
  azPension: z.enum(["ordinary", "public", "military", "railroad"]).optional(),
  idFoodMonths: nonnegativeSchema.int().max(12).optional(),
  // Form RRB-1099-R Box 7 less Box 8, distinct from the taxable pension.
  idRailroadNet: nonnegativeSchema.optional(),
  // Part of the taxable railroad pension reported on Form 1040 line 1h, outside covered employment.
  idRailroadDisabilityWages: nonnegativeSchema.optional(),
  idPension: z.enum(["ordinary", "public", "public-disabled", "military", "military-qualified", "railroad"]).optional(),
  ksExemptPension: nonnegativeSchema.optional(),
  neExemptPension: nonnegativeSchema.optional(),
  neRetiredPublicSafety: z.boolean().optional(),
  // Schedule I line 39, after removing premiums already excluded from federal income.
  neEligibleHealthPremium: nonnegativeSchema.optional(),
  ksPension: z.enum(["ordinary", "public", "military", "railroad"]).optional(),
  nePension: z.enum(["ordinary", "public", "military", "railroad"]).optional(),
  mnPension: z.enum(["ordinary", "public", "military", "railroad"]).optional(),
  wiPension: z.enum(["ordinary", "public", "military", "railroad"]).optional(),
  // Part of line 1z already reported, meeting Schedule M1R's disability tests.
  mnDisabilityIncome: nonnegativeSchema.optional(),
  wiBlindTransport: nonnegativeSchema.optional(),
  nmPension: z.enum(["ordinary", "military", "railroad"]).optional(),
  // The portion outside any separately reported survivor payments is an ordinary employer retirement benefit.
  miPension: z.enum(["ordinary", "taxable", "public", "exempt", "safety", "uncovered"]).optional(),
  miSpecialExemption: z.boolean().optional(),
  // A joint election history follows the recipient, even if only the other spouse has a current pension.
  ohPriorRetirementRecipient: z.literal(true).optional(),
  ohPriorDistributionRecipient: z.literal(true).optional(),
  ohLumpSum: z.enum(["retirement", "distribution", "both"]).optional(),
  miCityQualifiedPension: z.literal(true).optional(),
  // Omitted statements retain the wage scenario's assumption of no such income.
  socialSecurityBenefits: benefitStatement.optional(),
  // Only the Social Security equivalent portion of tier 1. Pension payments are entered separately.
  railroadEquivalentBenefits: benefitStatement.optional(),
  // Classifies this recipient's entire taxable periodic pension. An empty object attests no ND exclusions.
  // Enter eligible portions for ND-1 lines 8 (pension portion only), 9 and 14. SSA and Tier 1 social
  // security equivalent benefits are entered on socialSecurityBenefits and railroadEquivalentBenefits.
  ndPensionExclusions: z
    .strictObject({
      railroad: nonnegativeSchema.optional(),
      peaceOfficer: nonnegativeSchema.optional(),
      military: nonnegativeSchema.optional(),
    })
    .optional(),
  // Iowa Code §422.7(19). Each survivor payment is already included in this recipient's taxable pension.
  iaDisabledForPensionExclusion: z.boolean().optional(),
  iaSurvivorPensions: z
    .array(
      z.strictObject({
        amount: nonnegativeSchema,
        // Use surviving-spouse for every spouse and insurable-interest for a qualifying nonspouse beneficiary.
        beneficiary: z.enum(["surviving-spouse", "insurable-interest"]),
        // Form 8880 line 4 distinguishes a nonspouse's inherited IRA (including an individual retirement
        // annuity) from a qualified employer plan. Older entries may lack the account type.
        inheritedIra: z.boolean().optional(),
        decedentWouldQualifyByAgeOrDisability: z.boolean(),
        // Paid under §97B.49B, §97B.49C, or chapters 97A, 410, or 411.
        coveredPublicSafetyPlan: z.boolean(),
      }),
    )
    .optional(),
  claimableAsDependent: z.boolean().optional(),
  // R.C. 5747.025(B), including the other taxpayer's Ohio MAGI limit.
  ohExemptionAllowableToAnother: z.boolean().optional(),
  // Attests the entire pension is ordinary private income taxable in Ohio. Enter the portion received
  // on account of retirement for credit line 2, including zero.
  ohRetirementIncome: nonnegativeSchema.optional(),
  // Attests full-time enrollment in five calendar months for Form 2441 and Form 8880.
  careFullTimeStudent: z.boolean().optional(),
  // Box 5 wages earned after turning 18, when the birthday fell within this municipal return year.
  ohAdultMunicipalWages: nonnegativeSchema.optional(),
  grossAnnualWages: nonnegativeSchema,
  // Omitted means default. Explicit zero is an entry, even when the default is zero too.
  annualHealthPremium: nonnegativeSchema.optional(),
  healthPremiumTreatment: z.enum(["section125", "after-tax"]).optional(),
  traditional401kAnnual: nonnegativeSchema.optional(),
  roth401kAnnual: nonnegativeSchema.optional(),
  // Level on this worker's approved Nebraska School Readiness staff certificate.
  neApprovedStaffLevel: z.int().min(1).max(5).optional(),
  // Form 1040N line 49 takes the dollar amount certified by Nebraska after any proration.
  neCertifiedStaffCredit: nonnegativeSchema.int().optional(),
});

export function clearSouthAtlanticPension(adult: z.infer<typeof workerSchema>) {
  delete adult.vaPension;
  delete adult.wvPension;
  delete adult.dePension;
  delete adult.mdPension;
  delete adult.gaPension;
  delete adult.ncPension;
  delete adult.scPension;
  delete adult.scMilitaryPortion;
}

// Older drafts and links could retain a hidden election after a numeric zero.
const savedWorker = workerSchema.transform((adult, ctx) => {
  if (adult.socialSecurityBenefits && adult.unfiledSocialSecurity) {
    ctx.addIssue({ code: "custom", message: "Enter one Social Security statement per earner" });
    return z.NEVER;
  }
  if (!adult.legallyBlind) delete adult.mdReaderExpenses;
  if (!adult.annualQualifyingPension) {
    // A filed NJ amount stands on its own even after federal taxable pay reaches zero.
    if (!adult.njGrossPension && adult.njTaxablePension === "unclassified") delete adult.njTaxablePension;
    delete adult.inPension;
    delete adult.miPension;
    delete adult.ohLumpSum;
  }
  if (!Math.round(adult.annualQualifyingPension ?? 0)) clearSouthAtlanticPension(adult);
  return adult;
});

export const attainedAge = (adult: { age: number; januaryFirstBirthday?: boolean }) =>
  adult.age + (adult.januaryFirstBirthday ? 1 : 0);

// This is the scope of the older return programs, independent of a year's tax eligibility rules.
export const outsideWorkingAgeCoverage = (
  adult: Pick<z.infer<typeof workerSchema>, "age" | "januaryFirstBirthday" | "legallyBlind">,
) => attainedAge(adult) > workingAgeCoverage.maximumAttainedAge || adult.legallyBlind === true;

// A positive Ohio attestation establishes federal dependency. A negative one can reflect Ohio's MAGI limit.
export const federallyClaimable = (adult: z.infer<typeof workerSchema>) =>
  adult.claimableAsDependent ?? adult.ohExemptionAllowableToAnother === true;

// Net payments for current-year services. Itemization lets Schedule ELC apply its own facility and month tests.
const carePayment = z.strictObject({
  qualifiedDcFacility: z.boolean(),
  serviceMonth: z.int().min(1).max(12),
  amountPaid: nonnegativeSchema.describe(
    "Care paid for the service month, net of reimbursements. Report excluded employer benefits separately for Schedule ELC.",
  ),
});
const carePerson = z.strictObject({
  // One record attests dependency (including the custodial-parent exceptions), residence, TIN and provider eligibility.
  personId: z.string().min(1),
  ageAtCare: nonnegativeSchema.int(),
  // OR-WFHDC uses age on January 1 (zero for a newborn).
  orAgeOnJanuary1: nonnegativeSchema.int().optional(),
  // December 31 age for an IT-216 recipient outside the dependent roster.
  nyAgeAtYearEnd: nonnegativeSchema.int().optional(),
  incapableOfSelfCare: z.boolean().optional(),
  // Actual day count or birth, death, temporary absence or custody exception to the ordinary month count.
  residenceTestMet: z.boolean().optional(),
  netExpenses: z.union([nonnegativeSchema, z.array(carePayment)]),
});
const dependentCare = z.strictObject({
  persons: z.array(carePerson),
  // Full-year same-jurisdiction households default to California services on FTB 3506.
  caServiceLocation: z.enum(["california", "outside-california", "mixed"]).optional(),
  // Includes care to attend school under Oregon's separate student worksheet.
  orStudentCare: z.boolean().optional(),
  orCareAlsoClaimedAsMedical: z.boolean().optional(),
  // Already excluded under section 129, with wages and net expenses entered after exclusion.
  excludedDependentCareBenefits: nonnegativeSchema.int().optional(),
  // Complete list of months claimed on Form 2441. An explicit empty list claims none.
  deemedEarningsMonths: z
    .array(
      z.strictObject({
        workerId: z.string().min(1),
        month: z.int().min(1).max(12),
        actualEarnedIncome: nonnegativeSchema.optional(),
        // Older federal claims did not distinguish the reason. Oregon needs it for lines 20–21.
        reason: z.enum(["student", "incapable"]).optional(),
      }),
    )
    .optional(),
});

// Filing adults who were owners of record or rent-paying tenants for the qualifying payment, and one tenant's part.
const dcPayers = {
  eligibleClaimantIds: z.array(z.string().min(1)).optional(),
  rentShare: z.strictObject({ id: z.string().min(1), monthly: nonnegativeSchema }).optional(),
};
// Schedule H facts about the rental a filing unit pays for. They describe the household, so they apply to a
// DC home and to a DC comparison column. Taxable means a private home subject to DC real property tax.
const dcRentalSchema = z.discriminatedUnion("housing", [
  z.strictObject({ housing: z.literal("taxable-unassisted"), ...dcPayers }),
  z.strictObject({
    housing: z.literal("taxable-assisted"),
    // Title III assistance only. Zero for a voucher or other program.
    annualRentalSupplement: nonnegativeSchema.optional(),
    ...dcPayers,
  }),
  z.strictObject({ housing: z.literal("public-or-exempt") }),
]);

export const filingUnitSchema = z
  .strictObject({
    filingStatus: filingStatusSchema,
    // Income outside the US wage household's dollar inputs that needs a Michigan resident city return.
    miCityOtherIncome: z.enum(["investment", "business", "other"]).optional(),
    // Eligibility is entered explicitly; a Canadian marital status cannot select US joint filing.
    eligibleForFilingStatus: z.literal(true),
    // Supplying this column elects the 511-EIC comparison and attests the prior return is available if required.
    // Both amounts are filing-unit totals from that year (lines 15 and 17), including any losses.
    okPriorYearEic: z.strictObject({ earnedIncome: z.number().optional(), agi: z.number().optional() }).optional(),
    laOtherFamilyIncome: nonnegativeSchema.optional(),
    // Kansas K-40H line 4. Federal EITC received by the household during the claim year across all returns.
    ksFederalEitcReceived: ksClaimSchema.shape.federalEitcReceived,
    // Forms 538-S and 538-H. Other receipts include untaxed pension basis and other residents.
    okOtherReceipts: nonnegativeSchema.optional(),
    okSalesClaim: z.enum(["ordinary", "disability", "excluded"]).optional(),
    okPropertyClaim: z.enum(["eligible", "excluded"]).optional(),
    // Form 538-S line 9. Personal senior claims need actual receipts when the amount could change relief.
    okEitcReceived: z
      .strictObject({ federal: nonnegativeSchema.optional(), oklahoma: nonnegativeSchema.optional() })
      .optional(),

    // Worksheet lines 1 and 2 reclassify premiums already included in the household's medical costs.
    ohMedicalPremiums: z
      .strictObject({
        withoutMedicareOrEmployerPlan: nonnegativeSchema,
        // Portion of Ohio line 1 paid for people eligible under IRC §213.
        federalEligibleLine1: nonnegativeSchema.optional(),
        longTermCare: nonnegativeSchema,
        // Federally qualifying portion of the payment. Schedule A independently limits it by the insured’s age.
        federalEligibleLongTermCare: nonnegativeSchema.optional(),
        // Person receiving all federally eligible LTC coverage. Implicit only for a one-person unit.
        longTermCareInsuredId: z.string().min(1).optional(),
        includedInOtherMedical: nonnegativeSchema,
        // Additional nonpayroll premiums on worksheet line 3 (Medicare or employer-plan eligible).
        line3IncludedInOtherMedical: nonnegativeSchema.optional(),
      })
      .optional(),
    miNoMove: z.boolean().optional(),
    miPublicAssistance: nonnegativeSchema.optional(),
    miPreviousMonthlyRent: nonnegativeSchema.optional(),
    miOtherReceipts: nonnegativeSchema.optional(),
    miAdditionalPremiums: nonnegativeSchema.optional(),
    ohPriorLumpSumRetirementCredit: z.boolean().optional(),
    // Annual amount from the original election worksheet under R.C. 5747.055(D), before liability limits.
    ohAnnualLumpSumCarryforward: nonnegativeSchema.int().optional(),
    ohPriorLumpSumDistributionCredit: z.boolean().optional(),
    // Complete IT-216 qualifying-person count (including unpaid people) and net qualifying payments.
    // The optional city numerator includes only the filer's own year-end under-four dependents.
    nyCareWorksheet: z
      .strictObject({
        qualifyingPersons: nonnegativeSchema.int(),
        netExpenses: nonnegativeSchema,
        underFourDependentExpenses: nonnegativeSchema.optional(),
      })
      .refine(
        w => (w.qualifyingPersons > 0 || w.netExpenses === 0) && (w.underFourDependentExpenses ?? 0) <= w.netExpenses,
      )
      .optional(),
    // Claimant's NYC status (lower-taxable-income spouse when city returns must be calculated separately).
    nycCareResidence: z
      .union([
        z.enum(["full-year", "nonresident"]),
        z.strictObject({
          status: z.literal("part-year"),
          cityTax: nonnegativeSchema.int().optional(),
          residentIncomeShare: z.number().min(0).max(1).optional(),
        }),
      ])
      .optional(),
    // TB-39(R) taxable portion for income tax. Payroll includes the entire federal exclusion.
    njTaxableCareBenefits: nonnegativeSchema.int().optional(),
    njFirstWorkerExcludedCareBenefits: nonnegativeSchema.int().optional(),
    // Federal Form 2441 line 2(d) payments entered in the Maine worksheet's two columns.
    meCareProviderExpenses: z
      .strictObject({ regular: nonnegativeSchema.int(), star5: nonnegativeSchema.int() })
      .optional(),
    // Complete worksheet column C, one entry per qualifying adult, excluding all bills used on federal line 3.
    meAdultCareExpenses: z.array(nonnegativeSchema).optional(),
    // Massachusetts Form 1 line 46. Keys identify the same person across the return and both worksheets.
    maForm1: z
      .strictObject({
        paidOverHalfHomeUpkeep: z.boolean().optional(),
        // Number of spouses DOR allowed on this joint return, when available from an assessed claim.
        assessedSpouseCount: z.int().min(0).max(2).optional(),
        // Reconciled W-2 evidence identifies which reported §129 exclusion is correct.
        exclusionSource: z.enum(["filed", "household"]).optional(),
        // All MA qualifying people and their qualifying conditions are represented in the named household facts.
        // An unnamed federal care recipient therefore cannot add to line 46a.
        allQualifyingPeopleIdentified: z.literal(true).optional(),
        // Complete identities on a saved or filed Form 2441, including recipients released to another parent.
        filedCarePersonIds: z
          .array(z.string().min(1))
          .refine(ids => new Set(ids).size === ids.length)
          .optional(),
        people: z
          .record(
            z.string().min(1),
            z.strictObject({
              // Section 21 dependency disregards §21(e)(5). A signed release includes attachment to this return.
              dependency: z
                .enum(["dependent", "section-21-only", "signed-release", "released-to-other-parent", "ineligible"])
                .optional(),
              // Supply age for people outside the roster. Existing dependents already have a December 31 age.
              ageAtYearEnd: nonnegativeSchema.int().optional(),
              permanentlyDisabled: z.boolean().optional(),
              incapableAtYearEnd: z.boolean().optional(),
              memberAtYearEnd: z.boolean().optional(),
              principalHomeOverHalfYear: z.boolean().optional(),
            }),
          )
          .optional(),
      })
      .optional(),
    // Schedule SP Part B relationship for a claimed descendant, keyed by the shared dependent ID.
    paDescendantRelationships: z.record(z.string().min(1), z.enum(["grandchild", "other-descendant"])).optional(),
    // State-only elections and W-2 allocation accompany the shared current-year care claim.
    mnClaimsLicensedDayCareExpenses: z.boolean().optional(),
    iaClaimsEarlyChildhoodDevelopment: z.boolean().optional(),
    mnRenterDisabled: z.boolean().optional(),
    wiHomesteadDisabled: z.boolean().optional(),
    wiRentIncludesHeat: z.boolean().optional(),
    wiAdditionalHomesteadIncome: nonnegativeSchema.optional(),
    // Schedule H lines 9–11. Only benefits reported on earlier homestead claims.
    wiPriorHomesteadRepayment: statementAmount.optional(),
    // Wisconsin-taxable excess benefits attributable to the first adult on a joint return.
    wiFirstSpouseCareWageAddition: nonnegativeSchema.int().optional(),
    // South Carolina taxable care benefits included in the first spouse's line 12 earned income.
    scFirstSpouseCareWageAddition: nonnegativeSchema.int().optional(),
    // DOR's reserved amount on Form 7203 after proration. Zero records a denied or unclaimed credit.
    neForm7203ReservedAmount: nonnegativeSchema.int().optional(),
    // All children named on the approved Form 7203 Part B, including children now claimed elsewhere.
    neForm7203CertifiedChildIds: z
      .array(z.string().min(1))
      .refine(ids => new Set(ids).size === ids.length, "Each Form 7203 certified child may appear only once")
      .optional(),
    caRenterEligible: z.union([z.boolean(), z.literal("one-spouse")]).optional(),
    orRetirementHouseholdIncome: z.number().optional(),
    azSharedHome: z.boolean().optional(),
    // Maine pays deferred tax to the municipality. It is absent from the owner's cash bill.
    njSpecialExclusion: z.boolean().optional(),
    njTaxableRental: z.boolean().optional(),
    njTaxableRecovery: nonnegativeSchema.optional(),
    njPropertyPayments: nonnegativeSchema.optional(),
    njWorksheetH: nonnegativeSchema.optional(),
    ctRenterGrant: nonnegativeSchema.optional(),
    ctRailroadRemainder: nonnegativeSchema.optional(),
    riPropertyClaim: z.enum(["eligible", "disabled", "ineligible"]).optional(),
    riAdditionalMember: z.boolean().optional(),
    // A listed dependent can share the household for less than one whole month.
    riPartialMonthMember: z.boolean().optional(),
    riLandRent: nonnegativeSchema.optional(),
    riAdditionalIncome: nonnegativeSchema.optional(),
    riEligibleTax: nonnegativeSchema.optional(),
    riEligibleRent: nonnegativeSchema.optional(),
    ilEligiblePropertyTax: nonnegativeSchema.optional(),
    meEligiblePropertyTax: nonnegativeSchema.optional(),
    meDeferredTax: nonnegativeSchema.optional(),
    maEligiblePropertyTax: nonnegativeSchema.optional(),
    // Older saves recorded one service answer for the entire return.
    vtVeteran: z.boolean().optional(),
    meDisabledVeteran: z.boolean().optional(),
    nyTaxableRental: z.boolean().optional(),
    nyResidenceMonths: nonnegativeSchema.int().max(12).optional(),
    nyRealPropertyValue: nonnegativeSchema.optional(),
    maTaxableRental: z.boolean().optional(),
    dcRental: dcRentalSchema.optional(),
    wvHeptcOtherIncome: nonnegativeSchema.optional(),
    mdPensionDisability: z.boolean().optional(),
    mdRtcEligible: z.boolean().optional(),
    mdRtcIncome: nonnegativeSchema.optional(),
    maAssessedValue: nonnegativeSchema.optional(),
    maWaterSewer: nonnegativeSchema.optional(),
    maAdditionalIncome: nonnegativeSchema.optional(),
    azTitleXvi: z.boolean().optional(),
    azPtcHouseholdIncome: nonnegativeSchema.int().optional(),
    azForm201: nonnegativeSchema.optional(),
    azLotForm201: nonnegativeSchema.optional(),
    nmLotRent: nonnegativeSchema.optional(),
    // Qualifying PIT-ADJ expenses before the separately reported after-tax premiums.
    nmMedical: nonnegativeSchema.optional(),
    nmPitRcRent: nonnegativeSchema.optional(),
    // Preserve old eligibility answers until a county is chosen. Neither answer identifies a particular county.
    nmRebateCounty: z.union([z.enum(nmCounties), z.boolean()]).optional(),
    nmPitRc: z
      .strictObject({
        // PIT-RC line 5 receipts above the federally taxable pensions of both spouses.
        pensionBasis: nonnegativeSchema.optional(),
        // Remaining whole-dollar line 12 income of all household members beyond wages, pensions and care benefits.
        // An explicit zero confirms those entries account for the entire household's modified gross income.
        additionalHouseholdIncome: nonnegativeSchema.int().optional(),
        // When true, all potentially eligible state payments are included in the shared care entries.
        // Amounts and dates can then bound the state award while the PIT-CG statements are missing.
        allPaymentsInCareClaim: z.literal(true).optional(),
        // Worksheet column B for custodial children absent from the dependent roster.
        custodialYearEndAges: z.record(z.string().min(1), nonnegativeSchema.int()).optional(),
        // Complete signed PIT-CG entries by dependent ID, including eligible custodial children.
        // List distinct days at each net daily fee only for qualifying NM providers, while the household
        // support, gainful work (or joint disabled-spouse exception) and public assistance tests were met.
        // An empty record confirms no qualifying days. Supplying the record attests all federally qualifying
        // payments, if any, are already entered in the federal care claim. NM-only payments do not go there.
        qualifyingCare: z
          .record(
            z.string().min(1),
            z.array(
              z.strictObject({
                days: z.int().positive(),
                dailyFee: nonnegativeSchema.multipleOf(0.01),
              }),
            ),
          )
          .optional(),
      })
      .optional(),
    ar2441: z
      .strictObject({
        // AR1000EC approved child-days and other qualifying child-days, for the whole claim.
        attendance: z
          .strictObject({ approvedDays: z.int().nonnegative(), otherDays: z.int().nonnegative() })
          .refine(days => days.approvedDays + days.otherDays > 0, "Enter at least one day of Arkansas care")
          .optional(),
        firstSpouseWageAddition: nonnegativeSchema.int().optional(),
      })
      .optional(),
    dependentCare: dependentCare.optional(),
    // Older saves contain filed net expenses and a receipt declaration. New claims use dependentCare.
    paScheduleDC: z
      .strictObject({
        qualifyingExpenses: z.array(nonnegativeSchema).min(1),
        receivedFederalCredit: z.boolean(),
        excludedDependentCareBenefits: nonnegativeSchema.int().optional(),
        // Smaller of filed lines 4 and 5 when student/disability deemed earnings apply.
        earnedIncomeLimit: nonnegativeSchema.int().optional(),
      })
      .optional(),
    // Filed federal Form 1040 line 29, after Form 8863 eligibility and limits.
    refundableAmericanOpportunityCredit: nonnegativeSchema.int().optional(),
    // Filed Form 8863 line 19, carried to Schedule 3 line 3.
    nonrefundableEducationCredit: nonnegativeSchema.int().optional(),
    // Publication 915 "Repayments More Than Gross Benefits" for a negative combined Box 5 on this return: the
    // part included in earlier years' gross income (the Schedule A deduction) and the total decrease in those
    // years' tax from excluding it (the I.R.C. 1341 credit, method 2 step c; enter zero for none).
    excessBenefitRepayment: z
      .strictObject({ includedInPriorIncome: statementAmount, priorTaxDecrease: statementAmount.optional() })
      .optional(),
    defaultPremiumPayerId: z.string().min(1).optional(),
    adults: z.array(savedWorker).min(1).max(2),
    // Schedule N lists children living apart. They do not become federal dependents.
    dcScheduleN: z
      .strictObject({
        claimantId: z.string().min(1),
        minorChildrenLivingApartUnderOrder: nonnegativeSchema.int(),
        courtOrderDays: nonnegativeSchema.int().max(366),
        governmentCollection: z.boolean(),
        currentSupportDue: nonnegativeSchema,
        supportPaidByYearEnd: nonnegativeSchema,
      })
      .optional(),
    dependents: z.array(
      z
        .strictObject({
          id: z.string().min(1),
          // IT-214 tests the following January 1 for claimed dependents too.
          januaryFirstBirthday: z.boolean().optional(),
          // Calendar age on the last day of the year, including adult dependents.
          age: nonnegativeSchema.int(),
          grossIncome: nonnegativeSchema.int().optional(),
          eligibleSsn: z.boolean(),
          // Domicile can differ from months spent with the filer, e.g. an adult child living elsewhere.
          okSalesResident: z.boolean().optional(),
          idFoodMonths: nonnegativeSchema.int().max(12).optional(),
          hiPresenceMonths: nonnegativeSchema.int().max(12).optional(),
          hiGestationPresence: z.boolean().optional(),
          monthsInHome: nonnegativeSchema.int().max(12),
          // Highest eligible R-10614 rating for this child. Zero confirms no qualifying certificate.
          laCertifiedCareStars: z.int().min(0).max(5).optional(),
          // Confirmed membership on Oregon Schedule OR-WFHDC lines 11–15 (custody, residence and relationship).
          orWfhdcHouseholdMember: z.boolean().optional(),
          // IN-DEP boxes E/F. A prior allowable exemption counts even when nobody claimed it.
          inLegalGuardianship: z.enum(["first-eligible-year", "previously-eligible"]).optional(),
          relationship: z.enum(["child", "stepchild", "foster-child", "sibling", "descendant", "other"]),
          fullTimeStudent: z.boolean(),
          permanentlyDisabled: z.boolean(),
          // MI-1040 line 9b claimed here, including the age-cutoff and separate dependent-return checks.
          miDisabilityExemptionClaimed: z.boolean().optional(),
          // IRC §152(c)(1)(D). Omission assumes the child provided at most half, including exactly half.
          providedOverHalfOwnSupport: z.boolean().optional(),
          eitcQualifyingChild: z.boolean(),
          childTaxCreditQualifyingChild: z.boolean(),
          otherDependentCreditEligible: z.boolean(),
          // Dependent actually allowable on the Ohio return under IRC §152, including qualifying relatives.
          ohDependentExemption: z.boolean().optional(),
          // Enrollment can qualify for Nebraska Form 7203 even when the family paid nothing.
          neQualifyingCareProgram: z.boolean().optional(),
          // Relationship to the claimant on Form 7203, including legal guardianship of a non-child.
          neParentOrLegalGuardian: z.boolean().optional(),
          // ELC tests age and service dates at month end. Payments can be grouped by service month and facility.
          dcChildCare: z
            .strictObject({
              birthMonth: z.number().int().min(1).max(12),
              receivedDistrictSubsidy: z.boolean(),
              claimedByAnotherTaxpayer: z.boolean(),
              // Legacy itemization, or District-only expenses outside the federal work-related claim.
              payments: z.array(carePayment).optional(),
            })
            .optional(),
        })
        .refine(
          d => !d.providedOverHalfOwnSupport || !(d.childTaxCreditQualifyingChild || d.otherDependentCreditEligible),
          {
            path: ["providedOverHalfOwnSupport"],
            message: "A child who provided over half their own support cannot qualify for CTC or ODC",
          },
        ),
    ),
  })
  .superRefine((u, ctx) => {
    if (u.dependentCare && u.paScheduleDC)
      ctx.addIssue({ code: "custom", message: "Enter only one dependent care claim" });
    if (u.dependentCare) {
      const { persons, deemedEarningsMonths = [] } = u.dependentCare;
      for (const person of persons) {
        const yearEnd = u.nmPitRc?.custodialYearEndAges?.[person.personId];
        if (yearEnd !== undefined && (yearEnd < person.ageAtCare || yearEnd > person.ageAtCare + 1))
          ctx.addIssue({ code: "custom", message: "PIT-RC year-end age must agree with age during care" });
        const member = [...u.adults, ...u.dependents].find(m => m.id === person.personId);
        if (member && (person.ageAtCare > member.age || person.ageAtCare < member.age - 1))
          ctx.addIssue({ code: "custom", message: "Age during care must agree with year-end age" });
      }
      if (
        persons.some(
          p =>
            Array.isArray(p.netExpenses) && u.dependents.find(d => d.id === p.personId)?.dcChildCare?.payments?.length,
        )
      )
        ctx.addIssue({ code: "custom", message: "Itemize each child's care payments in one place" });
      if (new Set(persons.map(p => p.personId)).size !== persons.length)
        ctx.addIssue({ code: "custom", message: "Each person may appear only once on the care claim" });
      if (
        new Set(deemedEarningsMonths.map(m => m.month)).size !== deemedEarningsMonths.length ||
        deemedEarningsMonths.some(m => u.adults.length !== 2 || !u.adults.some(a => a.id === m.workerId))
      )
        ctx.addIssue({ code: "custom", message: "Each deemed month must identify one spouse on a joint return" });
    }
    if ((u.miPublicAssistance ?? 0) > (u.miOtherReceipts ?? 0))
      ctx.addIssue({
        code: "custom",
        path: ["miPublicAssistance"],
        message: "Include public assistance in Michigan household receipts",
      });
    if (u.miNoMove && u.miPreviousMonthlyRent !== undefined)
      ctx.addIssue({
        code: "custom",
        path: ["miPreviousMonthlyRent"],
        message: "Former rent requires a move between rentals",
      });
    const split = u.ohMedicalPremiums;
    if (split && (split.federalEligibleLine1 ?? 0) > split.withoutMedicareOrEmployerPlan)
      ctx.addIssue({ code: "custom", message: "Federal eligible line 1 premiums exceed the amount paid" });
    if ((u.ohMedicalPremiums?.federalEligibleLongTermCare ?? 0) > (u.ohMedicalPremiums?.longTermCare ?? 0))
      ctx.addIssue({ code: "custom", message: "Federal eligible long-term care premiums exceed the amount paid" });
    if (u.ohAnnualLumpSumCarryforward !== undefined && !u.ohPriorLumpSumRetirementCredit)
      ctx.addIssue({ code: "custom", message: "A retirement carryforward requires a prior Ohio election" });
    for (const [i, adult] of u.adults.entries()) {
      if (
        (adult.ohPriorRetirementRecipient && !u.ohPriorLumpSumRetirementCredit) ||
        (adult.ohPriorDistributionRecipient && !u.ohPriorLumpSumDistributionCredit)
      )
        ctx.addIssue({
          code: "custom",
          path: ["adults", i],
          message: "An Ohio recipient requires the corresponding prior election",
        });
      if (adult.ohExemptionAllowableToAnother && adult.claimableAsDependent === false)
        ctx.addIssue({
          code: "custom",
          path: ["adults", i, "claimableAsDependent"],
          message: "An exemption allowable on another Ohio return requires federal claimability",
        });
      if (
        adult.idRailroadDisabilityWages !== undefined &&
        (adult.idPension !== "railroad" || adult.idRailroadDisabilityWages > (adult.annualQualifyingPension ?? 0))
      )
        ctx.addIssue({
          code: "custom",
          path: ["adults", i, "idRailroadDisabilityWages"],
          message: "Railroad disability wages must be part of this earner's taxable railroad pension",
        });
      for (const key of ["kyExemptPension", "laExemptPension", "okExemptPension"] as const)
        if ((adult[key] ?? 0) > (adult.annualQualifyingPension ?? 0))
          ctx.addIssue({
            code: "custom",
            message: "State exempt payments must be part of the recipient's taxable pension",
          });
      if (
        adult.neEligibleHealthPremium !== undefined &&
        adult.annualHealthPremium !== undefined &&
        adult.neEligibleHealthPremium > adult.annualHealthPremium
      )
        ctx.addIssue({
          code: "custom",
          path: ["adults", i, "neEligibleHealthPremium"],
          message: "Eligible premiums cannot exceed this earner's health premiums",
        });
      for (const [key, kind] of [
        ["ksExemptPension", "ksPension"],
        ["neExemptPension", "nePension"],
      ] as const) {
        const value = adult[key];
        if (value !== undefined && (adult[kind] || value > (adult.annualQualifyingPension ?? 0)))
          ctx.addIssue({
            code: "custom",
            path: ["adults", i, key],
            message: "Enter only the exempt portion of this earner's pension or classify the entire amount",
          });
      }
      if (
        adult.scMilitaryPortion !== undefined &&
        (adult.scPension !== "ordinary" || adult.scMilitaryPortion > (adult.annualQualifyingPension ?? 0))
      )
        ctx.addIssue({
          code: "custom",
          path: ["adults", i, "scMilitaryPortion"],
          message: "The military portion must be included in this earner’s combined South Carolina pension",
        });
      if ((adult.ohRetirementIncome ?? 0) > (adult.annualQualifyingPension ?? 0))
        ctx.addIssue({
          code: "custom",
          path: ["adults", i, "ohRetirementIncome"],
          message: "Ohio retirement credit income must be part of the entered taxable pension",
        });
    }
    const requiredAdults = u.filingStatus === "married-filing-jointly" ? 2 : 1;
    if (u.adults.length !== requiredAdults)
      ctx.addIssue({ code: "custom", path: ["adults"], message: "adult count must match filing status" });
    const ids = [...u.adults, ...u.dependents].map(p => p.id);
    for (const [i, adult] of u.adults.entries()) {
      const pension = adult.annualQualifyingPension ?? 0;
      const allocation = adult.inPension;
      if (allocation && allocation !== "unclassified") {
        const parts = [
          allocation.military,
          allocation.railroad,
          allocation.civil,
          allocation.survivor,
          allocation.disability,
        ];
        if (parts.reduce<number>((total, v) => total + Math.round((v ?? 0) * 100), 0) > Math.round(pension * 100))
          ctx.addIssue({
            code: "custom",
            path: ["adults", i, "inPension"],
            message: "Indiana pension portions cannot exceed taxable retirement income",
          });
      }
      const exempt = adult.nyExemptPension ?? 0;
      const ineligible = adult.nyIneligiblePension ?? 0;
      const paCompensation = adult.paPension === "taxable" ? pension : (adult.paTaxablePension ?? 0);
      if (
        adult.paLocalTaxablePension !== undefined &&
        (!(adult.paPension === "ordinary" || adult.paPension === "taxable") ||
          adult.paLocalTaxablePension > paCompensation)
      )
        ctx.addIssue({
          code: "custom",
          path: ["adults", i, "paLocalTaxablePension"],
          message: "Enter only the locally taxable part of PA retirement compensation",
        });
      if ((adult.disabilityLine1h ?? 0) > (adult.nyDisabilityPay ?? pension))
        ctx.addIssue({
          code: "custom",
          path: ["adults", i, "disabilityLine1h"],
          message: "Include line 1h disability payments in total retirement pay",
        });
      if (adult.paTaxablePension !== undefined && (adult.paPension !== "ordinary" || adult.paTaxablePension > pension))
        ctx.addIssue({
          code: "custom",
          path: ["adults", i, "paTaxablePension"],
          message: "Enter the PA taxable portion of a mixed pension",
        });
      if (
        (adult.nyExemptPension !== undefined || adult.nyIneligiblePension !== undefined) &&
        (adult.nyPension !== "ordinary" || exempt + ineligible > pension)
      )
        ctx.addIssue({
          code: "custom",
          path: ["adults", i, "nyExemptPension"],
          message: "NY portions must fit inside a mixed pension",
        });
      if (
        (adult.nyDisabilityPay ?? 0) > pension - exempt ||
        (adult.nyDisabilityOverlap !== undefined &&
          (adult.nyPension !== "ordinary" || adult.nyDisabilityOverlap > pension - exempt - ineligible)) ||
        (adult.nyDisabilityLine5 ?? 0) > (adult.nyDisabilityPay ?? pension - exempt) ||
        ((adult.nyDisabilityLine5 !== undefined || adult.nyDisabilityPay !== undefined) &&
          adult.nyPension !== "ordinary" &&
          adult.nyPension !== "ineligible")
      )
        ctx.addIssue({
          code: "custom",
          path: ["adults", i, "nyDisabilityLine5"],
          message: "Check disability pay and IT-221 line 5 against the nonexempt pension",
        });
      if ((adult.nyAfterBirthday ?? 0) + exempt + ineligible > pension)
        ctx.addIssue({
          code: "custom",
          path: ["adults", i, "nyAfterBirthday"],
          message: "NY qualifying payments exceed the pension",
        });
      if ((adult.hiExemptPension ?? 0) > (adult.annualQualifyingPension ?? 0))
        ctx.addIssue({
          code: "custom",
          path: ["adults", i, "hiExemptPension"],
          message: "The Hawaii exemption cannot exceed this earner's taxable pension",
        });
      if ((adult.dcGovernmentSurvivorBenefits ?? 0) > (adult.annualQualifyingPension ?? 0))
        ctx.addIssue({
          code: "custom",
          path: ["adults", i, "dcGovernmentSurvivorBenefits"],
          message: "Government survivor benefits cannot exceed the recipient’s taxable pension",
        });
    }
    if (u.dcScheduleN && !u.adults.some(a => a.id === u.dcScheduleN?.claimantId))
      ctx.addIssue({ code: "custom", path: ["dcScheduleN", "claimantId"], message: "Claimant must be a filing adult" });
    const rental = u.dcRental;
    if (rental && rental.housing !== "public-or-exempt") {
      const payers = rental.eligibleClaimantIds ?? [];
      if (new Set(payers).size !== payers.length || payers.some(id => !u.adults.some(a => a.id === id)))
        ctx.addIssue({
          code: "custom",
          path: ["dcRental", "eligibleClaimantIds"],
          message: "Identify each rent-paying filing adult once",
        });
      if (rental.rentShare && (payers.length !== 2 || !payers.includes(rental.rentShare.id)))
        ctx.addIssue({
          code: "custom",
          path: ["dcRental", "rentShare"],
          message: "A rent share must identify one of two rent payers",
        });
    }
    if (new Set(ids).size !== ids.length) ctx.addIssue({ code: "custom", message: "person IDs must be unique" });
    if (u.defaultPremiumPayerId !== undefined && !u.adults.some(a => a.id === u.defaultPremiumPayerId)) {
      ctx.addIssue({
        code: "custom",
        path: ["defaultPremiumPayerId"],
        message: "premium payer must be an adult in this filing unit",
      });
    }
  });
export type FilingUnit = z.infer<typeof filingUnitSchema>;

export const householdEntriesSchema = z.strictObject({
  annualTaxableSpending: nonnegativeSchema.optional(),
  homeValue: nonnegativeSchema.optional(),
  monthlyQualifyingRent: nonnegativeSchema.optional(),
  qualifyingRentMonths: nonnegativeSchema.int().max(12).optional(),
  annualMiles: nonnegativeSchema.optional(),
  litresPer100Km: nonnegativeSchema.optional(),
  annualMortgageInterest: nonnegativeSchema.optional(),
  annualCharitableGifts: nonnegativeSchema.optional(),
  annualUnreimbursedMedical: nonnegativeSchema.optional(),
});

// Facts on the separate ND property application, including the applicant's age in the claim year.
const ndClaim = z.strictObject({
  applicantAge: nonnegativeSchema.int(),
  permanentlyTotallyDisabled: z.boolean(),
  adjustedHouseholdIncome: nonnegativeSchema,
});
const ndRentRefund = ndClaim.extend({ annualEligibleRent: nonnegativeSchema });
const ndRelief = z.discriminatedUnion("tenure", [
  z.strictObject({
    tenure: z.literal("owner"),
    // Approval applying to this tax bill (mobile homes on leased lots pay in advance).
    primaryResidenceApproved: z.boolean(),
    // The pre-relief bill is eligible general tax, paid in full within the applicable county discount period.
    paidInFullByDiscountDeadline: z.boolean().optional(),
    homestead: ndClaim.extend({ taxableAssessedValue: nonnegativeSchema, millRate: nonnegativeSchema }).optional(),
    // Separate application for eligible rent on the lot beneath the owned mobile home.
    mobileHomeLotRefund: ndRentRefund.optional(),
  }),
  ndRentRefund.extend({ tenure: z.literal("renter") }),
]);
// M1PR-SR line 7 is net of the previous special refund. Line 2 uses Worksheet 3's whole percent.
const mnSpecialRefund = z.strictObject({
  adjustedPriorPropertyTax: nonnegativeSchema.int(),
  improvementsAndExclusionsPercent: percentSchema.int().optional(),
});
const moneyInCents = nonnegativeSchema.multipleOf(0.01);

const daysInYear = (year: number) => ((year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 366 : 365);

// Claim-year facts for the PA-1000 applicant, independent of the federal worker age limits.
const pa1000Schema = z.strictObject({
  claimantId: z.string().min(1).optional(),
  claimantAge: nonnegativeSchema.int().optional(),
  coResidentSpouseAge: nonnegativeSchema.int().optional(),
  widowedDuringYear: z.boolean().optional(),
  // Schedule B line 2: days widowed during the claim year before remarrying (full year if not remarried).
  widowedDays: nonnegativeSchema.int().max(366).optional(),
  permanentlyDisabledUnableToWork: z.boolean().optional(),
  householdIncomeLine13: moneyInCents.optional(),
  landlordPaidTaxOrPilt: z.boolean().optional(),
  supplementalCityResident: z.boolean().optional(),
  // Eligible payment after any PA-1000 schedules, line 14 (owner) or 16 (renter).
  qualifyingPropertyTaxPaid: moneyInCents.optional(),
  qualifyingRentPaid: moneyInCents.optional(),
});

export const homeOverridesSchema = z
  .strictObject({
    home: jurisdictionSchema,
    year: taxYearSchema,
    annualPropertyBill: nonnegativeSchema.optional(),
    wvSctcTax: nonnegativeSchema.optional(),
    nePtcQualifiedPaid: nonnegativeSchema.int().optional(),
    // Statutory rates for one full-year district and one municipality of residence and work.
    ohSchoolDistrict: z
      .strictObject({ base: z.enum(["traditional", "earned"]), ratePercent: percentSchema })
      .optional(),
    ohMunicipalRatePercent: percentSchema.optional(),
    // Full-year resident form. Qualified municipalities specify exemptions and addbacks to Ohio AGI.
    ohMunicipalBase: z
      .discriminatedUnion("kind", [
        z.strictObject({ kind: z.literal("qualifying-wages") }),
        z.strictObject({
          kind: z.literal("ohio-agi"),
          municipality: z.string().min(1).optional(),
          exemptIncome: nonnegativeSchema,
          deductionAddbacks: nonnegativeSchema,
        }),
      ])
      .optional(),
    // Legacy home-only PA-1000 facts; cross-column answers live on top-level scenario.pa1000.
    pa1000: pa1000Schema.optional(),
    dcIncomeTaxPaid: nonnegativeSchema.optional(),
    dcDisabledOwner: z.boolean().optional(),
    dcPropertyTaxPaid: nonnegativeSchema.optional(),
    // Form 1 line 17b and Schedule A. The net assessment belongs to Schedule H.
    wiPropertyTaxPaid: nonnegativeSchema.optional(),
    // Line 7a recipients who meet the household income and disability tests. An empty list confirms none.
    dcDisabilityClaimants: z.union([z.array(z.string().min(1)), z.literal("unconfirmed")]).optional(),
    dcScheduleH: z
      .strictObject({
        claimantId: z.string().min(1).optional(),
        // Older saves identify the claimant by calendar age. Match it to a filing adult before use.
        claimantAge: nonnegativeSchema.int().optional(),
        ...dcPayers,
        priorDcOwnerMonths: nonnegativeSchema.int().max(12).optional(),
        finalDcRentalMonths: nonnegativeSchema.int().max(12).optional(),
        priorDcRentalMonths: nonnegativeSchema.int().max(12).optional(),
        taxablePrivateRental: z.boolean().optional(),
        annualRentalSupplement: nonnegativeSchema.optional(),
      })
      .optional(),
    propertyReliefAlreadyIncluded: z.boolean().optional(),
    njEmbeddedRelief: moneyInCents.optional(),
    ksPriorYearRefundAwarded: z.boolean().optional(),
    // Older links asked about receipts. No check may mean the entire award repaid an advance.
    ksPriorYearRefundReceived: z.boolean().optional(),
    ksRefundAdvance: moneyInCents.optional(),
    ksHomestead: ksClaimSchema.optional(),
    // Complete Iowa claims paid this year, including claims on a previous home.
    iaRentReceipts: z
      .array(
        z.strictObject({
          baseYear: z.number().int(),
          householdIncome: nonnegativeSchema,
          qualifyingRent: nonnegativeSchema,
          ageAtBaseYearEnd: nonnegativeSchema.int(),
          totallyDisabledAtBaseYearEnd: z.boolean().optional(),
        }),
      )
      .optional(),
    // Established non-age eligibility for MO-PTS during the claim year.
    moPtcEligible: z.boolean().optional(),
    moPensions: z
      .record(
        z.string(),
        z.strictObject({
          public: nonnegativeSchema,
          military: nonnegativeSchema.optional(),
          railroad: nonnegativeSchema.optional(),
        }),
      )
      .optional(),
    // MI-1040CR-5 lines 4 and 6 after parcel/agreement allocation.
    miFarmland: z.strictObject({ agreementTax: nonnegativeSchema, otherEligibleTax: nonnegativeSchema }).optional(),
    // Actual taxable value for the MI-1040CR line 9 limit, excluding eligible unoccupied agricultural land.
    miHomesteadTaxableValueExcludingFarmland: nonnegativeSchema.int().optional(),
    // Eligible full-year MI-1040CR-7 claim. Exemptions are line 15h and billed costs end in October.
    miHomeHeating: z
      .discriminatedUnion("billing", [
        z.strictObject({
          billing: z.literal("separate"),
          exemptions: nonnegativeSchema.int(),
          billedCosts: nonnegativeSchema,
        }),
        z.strictObject({ billing: z.literal("included-in-rent"), exemptions: nonnegativeSchema.int() }),
      ])
      .optional(),
    // One entry per eligible vehicle, combining qualifying payments on that vehicle for the year.
    ctVehiclePropertyTaxPaid: z.array(nonnegativeSchema).optional(),
    ndPropertyRelief: ndRelief.optional(),
    vtHomestead: z
      .strictObject({
        // Claimant's housesite on the grand list. Both local bill rates are per $100 of listed value.
        listedHousesiteValue: nonnegativeSchema,
        educationRatePercent: percentSchema,
        municipalRatePercent: percentSchema,
        commonLevelOfAppraisal: z.number().positive(), // Listed / equalized value, expressed as a ratio.
        incomeSpendingAdjustment: z.number().min(1), // §5401(13)(B): the greater of unity and the town ratio.
        householdIncomeLineZ: nonnegativeSchema.int(), // Confirmed HI-144 total including other household members.
      })
      .partial()
      .optional(),
    // LRC-140 total net rent for the apartment, including all subsidized tenants' payments.
    vtAnnualUnitNetRent: nonnegativeSchema.optional(),
    // Presence attests to a qualifying Minnesota homestead and receipt of this bill's M1PR refund this year.
    mnHomesteadRefundReceived: z
      .union([
        z.strictObject({
          specialOnly: z.literal(false).optional(),
          priorYearHouseholdIncome: z.number(), // M1PR line 13 after all additions and subtractions.
          specialRefund: mnSpecialRefund.optional(),
          qualifyingLotRent: moneyInCents.optional(), // Mobile-home owner's prior-year CRP line 3.
        }),
        z.strictObject({
          specialOnly: z.literal(true),
          priorYearHouseholdIncome: z.number().optional(), // Special-only filers may leave lines 1–13 blank.
          specialRefund: mnSpecialRefund,
        }),
      ])
      .optional(),
    // For taxes paid in an earlier year, enter the federal tax-benefit recovery from that year's filing.
    mnPriorYearPropertyTaxRefund: z
      .strictObject({
        amountReceived: moneyInCents,
        federallyTaxableAmount: moneyInCents,
      })
      .refine(r => r.federallyTaxableAmount <= r.amountReceived, "Taxable recovery cannot exceed the refund")
      .optional(),
    mnPaidLeaveWithheld: moneyInCents.optional(),
    mnPaidLeaveEmployerPickup: moneyInCents.optional(), // Employee share already included in entered W-2 wages.
    nhHomesteadRelief: z
      .strictObject({
        assessedValueAfterExemptions: nonnegativeSchema,
        qualifyingHomesteadPercent: percentSchema,
        // Local-to-equalized value ratio (e.g. 0.851). Ratios above one are possible.
        equalizationRatio: z.number().positive(),
        stateEducationTaxPerThousand: nonnegativeSchema,
      })
      .optional(),
    // Three-digit Census FIPS for the January 1 county of residence (both spouses on a joint return).
    inCountyFips: z
      .string()
      .regex(/^\d{3}$/)
      .optional(),
    // Elect Schedule 5 line 7 for the actual bill paid on a qualifying Lake County principal residence.
    inLakeResidentialCreditClaimed: z.boolean().optional(),
    marylandLocality: z
      .enum([
        "allegany",
        "anne-arundel",
        "baltimore-county",
        "calvert",
        "caroline",
        "carroll",
        "cecil",
        "charles",
        "dorchester",
        "frederick",
        "garrett",
        "harford",
        "howard",
        "kent",
        "montgomery",
        "prince-georges",
        "queen-annes",
        "st-marys",
        "somerset",
        "talbot",
        "washington",
        "wicomico",
        "worcester",
        "baltimore-city",
      ])
      .optional(),
    combinedSalesPercent: percentSchema.optional(),
    countyEffectivePercentOfGross: percentSchema.optional(),
    cityEffectivePercentOfGross: percentSchema.optional(),
    paCityIncomeTaxPercentOfGross: percentSchema.optional(),
  })
  .superRefine((o, ctx) => {
    if (o.ohMunicipalBase && o.ohMunicipalRatePercent === undefined)
      ctx.addIssue({ code: "custom", message: "An Ohio municipal return base requires a statutory rate" });
    if ((o.ohSchoolDistrict || o.ohMunicipalRatePercent !== undefined) && o.home !== "US-OH")
      ctx.addIssue({ code: "custom", message: "Ohio local returns require an Ohio home" });
    if (o.ohSchoolDistrict && o.countyEffectivePercentOfGross !== undefined)
      ctx.addIssue({ code: "custom", message: "Choose a district return or an effective county rate" });
    if (o.ohMunicipalRatePercent !== undefined && o.cityEffectivePercentOfGross !== undefined)
      ctx.addIssue({ code: "custom", message: "Choose a municipal return or an effective city rate" });
    if (o.pa1000 && o.home !== "US-PA")
      ctx.addIssue({ code: "custom", path: ["pa1000"], message: "PA-1000 requires a Pennsylvania home" });
    if ((o.pa1000?.widowedDays ?? 0) > daysInYear(o.year))
      ctx.addIssue({
        code: "custom",
        path: ["pa1000", "widowedDays"],
        message: "PA-1000 days widowed cannot exceed the days in the claim year",
      });
    if ((o.inCountyFips || o.inLakeResidentialCreditClaimed !== undefined) && o.home !== "US-IN")
      ctx.addIssue({ code: "custom", message: "Indiana county inputs require an Indiana home" });
    if (o.inCountyFips && o.countyEffectivePercentOfGross !== undefined)
      ctx.addIssue({ code: "custom", message: "Choose an Indiana county or enter an effective county rate" });
    if (o.home !== "US-VT" && (o.vtHomestead !== undefined || o.vtAnnualUnitNetRent !== undefined))
      ctx.addIssue({ code: "custom", message: "Vermont housing credit inputs require a Vermont home" });
    if (
      (o.dcIncomeTaxPaid !== undefined ||
        o.dcDisabledOwner !== undefined ||
        o.dcDisabilityClaimants ||
        o.dcPropertyTaxPaid !== undefined) &&
      o.home !== "US-DC"
    )
      ctx.addIssue({ code: "custom", message: "DC tax payments and owner relief require a DC home" });
    if (o.wiPropertyTaxPaid !== undefined && o.home !== "US-WI")
      ctx.addIssue({
        code: "custom",
        path: ["wiPropertyTaxPaid"],
        message: "Wisconsin tax paid requires a Wisconsin home",
      });
    if (o.dcScheduleH && o.home !== "US-DC")
      ctx.addIssue({ code: "custom", path: ["dcScheduleH"], message: "Requires a District of Columbia home" });
    if (
      o.marylandLocality &&
      (o.home !== "US-MD" ||
        o.countyEffectivePercentOfGross !== undefined ||
        o.cityEffectivePercentOfGross !== undefined)
    )
      ctx.addIssue({
        code: "custom",
        path: ["marylandLocality"],
        message: "Choose a Maryland locality or enter effective local rates for the home",
      });
    if (
      (o.miHomeHeating || o.miFarmland || o.miHomesteadTaxableValueExcludingFarmland !== undefined) &&
      o.home !== "US-MI"
    )
      ctx.addIssue({ code: "custom", message: "Michigan credit inputs require a Michigan home" });
    if (o.ctVehiclePropertyTaxPaid !== undefined && o.home !== "US-CT")
      ctx.addIssue({ code: "custom", path: ["ctVehiclePropertyTaxPaid"], message: "Requires a Connecticut home" });
    if (o.ndPropertyRelief && o.home !== "US-ND")
      ctx.addIssue({ code: "custom", path: ["ndPropertyRelief"], message: "Requires a North Dakota home" });
    if (o.ndPropertyRelief?.tenure === "owner" && o.annualPropertyBill === undefined)
      ctx.addIssue({
        code: "custom",
        path: ["annualPropertyBill"],
        message: "ND owner relief requires an actual bill",
      });
    if (
      o.home !== "US-MN" &&
      (o.mnHomesteadRefundReceived ||
        o.mnPriorYearPropertyTaxRefund ||
        o.mnPaidLeaveWithheld !== undefined ||
        o.mnPaidLeaveEmployerPickup !== undefined)
    )
      ctx.addIssue({ code: "custom", message: "Minnesota refund and withholding entries require a Minnesota home" });
    if (o.mnPaidLeaveEmployerPickup && o.mnPaidLeaveWithheld === undefined)
      ctx.addIssue({
        code: "custom",
        path: ["mnPaidLeaveWithheld"],
        message: "Enter actual withholding, including zero, with an employer pickup",
      });
    if (o.nhHomesteadRelief !== undefined && o.home !== "US-NH")
      ctx.addIssue({ code: "custom", path: ["nhHomesteadRelief"], message: "Requires a New Hampshire home" });
    if (o.iaRentReceipts && o.home !== "US-IA")
      ctx.addIssue({ code: "custom", path: ["iaRentReceipts"], message: "Requires an Iowa home" });
    if ((o.moPtcEligible !== undefined || o.moPensions) && o.home !== "US-MO")
      ctx.addIssue({ code: "custom", message: "Missouri claim and pension facts require a Missouri home" });
    if (
      o.home === "US-DC" &&
      (o.countyEffectivePercentOfGross !== undefined || o.cityEffectivePercentOfGross !== undefined)
    ) {
      ctx.addIssue({ code: "custom", message: "DC has no county/city override" });
    }
    if (
      (o.ksHomestead !== undefined ||
        o.ksPriorYearRefundAwarded !== undefined ||
        o.ksPriorYearRefundReceived !== undefined ||
        o.ksRefundAdvance !== undefined) &&
      o.home !== "US-KS"
    )
      ctx.addIssue({ code: "custom", message: "Kansas refund history and advances require a Kansas home" });
    if (o.ksRefundAdvance !== undefined && o.annualPropertyBill === undefined)
      ctx.addIssue({ code: "custom", path: ["ksRefundAdvance"], message: "A Kansas advance requires an actual bill" });
    if (o.nePtcQualifiedPaid !== undefined && o.home !== "US-NE")
      ctx.addIssue({ code: "custom", path: ["nePtcQualifiedPaid"], message: "Form PTC requires a Nebraska home" });
    if (o.njEmbeddedRelief !== undefined && (o.home !== "US-NJ" || o.annualPropertyBill === undefined))
      ctx.addIssue({ code: "custom", path: ["njEmbeddedRelief"], message: "Enter an actual NJ owner bill first" });
    if (o.propertyReliefAlreadyIncluded !== undefined && o.annualPropertyBill === undefined) {
      ctx.addIssue({ code: "custom", message: "property relief flag requires an actual bill" });
    }
    if (
      o.paCityIncomeTaxPercentOfGross !== undefined &&
      (o.home !== "US-PA" ||
        o.cityEffectivePercentOfGross === undefined ||
        o.paCityIncomeTaxPercentOfGross > o.cityEffectivePercentOfGross)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["paCityIncomeTaxPercentOfGross"],
        message: "The PA city income-tax portion requires a PA city override and must be at most the total rate",
      });
    }
  });

// Keep the flat comparison keys in saved links.
function comparisonKey<Code extends string>(code: Code, name: string) {
  return {
    state: `US-${code}`,
    key: `${code.toLowerCase() as Lowercase<Code>}ComparisonPropertyBill`,
    name,
  } as const;
}

// These reductions are on the bill itself.
function finalBill<Code extends string>(code: Code, name: string, relief: string) {
  return {
    ...comparisonKey(code, name),
    hint: `Enter the total ${name} property tax due for the year after ${relief}. This affects only the ${name} comparison.`,
  } as const;
}

// The local bill is final, but a separate return credit still uses the payment.
function paidBill<Code extends string>(code: Code, name: string, credit: string, basis: string) {
  return {
    ...comparisonKey(code, name),
    label: `${code} annual property tax before ${credit} (USD)`,
    hint: `Enter ${basis} Do not subtract the ${credit}. This affects only the ${name} comparison.`,
  } as const;
}

export const comparisonBills = [
  {
    state: "US-PA",
    key: "paComparisonPropertyBill",
    name: "Pennsylvania",
    hint: "Enter the Pennsylvania bill after property tax relief and before the PA-1000 rebate. This affects only the Pennsylvania comparison. Enter eligible tax separately on line 14 if it differs.",
  },
  {
    state: "US-OK",
    key: "okComparisonPropertyBill",
    name: "Oklahoma",
    hint: "Enter the paid Oklahoma homestead bill after the senior freeze and homestead exemptions, before any Form 538-H refund. This affects only the Oklahoma comparison.",
  },
  {
    state: "US-NM",
    key: "nmComparisonPropertyBill",
    name: "New Mexico",
    hint: "Enter the New Mexico property tax bill after the senior or disability valuation freeze and before PIT-RC rebates. This affects only the New Mexico comparison.",
  },
  finalBill("AL", "Alabama", "state, county and school homestead exemptions"),
  finalBill("AR", "Arkansas", "any assessment freeze and the homestead credit shown on the bill"),
  finalBill("CA", "California", "any base-year value transfer and homeowners’ exemption"),
  finalBill("DE", "Delaware", "local exemptions and the senior school property tax credit"),
  finalBill("FL", "Florida", "homestead, local senior, blindness and disability exemptions"),
  finalBill("GA", "Georgia", "county, school and local homestead exemptions and the Property Tax Relief Grant"),
  finalBill("ID", "Idaho", "the homeowner’s exemption and any Property Tax Reduction (Circuit Breaker) on the bill"),
  finalBill("KY", "Kentucky", "the age or disability homestead exemption"),
  finalBill("MS", "Mississippi", "the regular homestead credit or the age or disability exemption"),
  finalBill("NC", "North Carolina", "any homestead exclusion or Circuit Breaker deferral. Exclude deferred tax"),
  finalBill("SC", "South Carolina", "legal residence and homestead exemptions, including any supplemental exemption"),
  finalBill("TX", "Texas", "school and local homestead exemptions and any tax ceiling"),
  finalBill("VA", "Virginia", "local age or disability relief. Exclude amounts deferred to a later year"),
  finalBill("WA", "Washington", "any frozen assessment and senior or disability levy exemptions"),
  paidBill(
    "MA",
    "Massachusetts",
    "Circuit Breaker credit",
    "real estate tax paid this calendar year after local exemptions, abatements and senior work credits. Enter qualifying water and sewer charges separately. Use Schedule CB eligible tax for any further adjustments.",
  ),
  paidBill(
    "RI",
    "Rhode Island",
    "RI-1040H credit",
    "the tax paid or payable for this year after local exemptions, freezes and credits. Enter any adjusted line 2 amount separately, including the qualifying land rent equivalent.",
  ),
  paidBill(
    "IL",
    "Illinois",
    "Schedule ICR credit",
    "property tax paid this year after exemptions and freezes, usually the prior year’s levy. Include qualifying back taxes. Exclude unpaid installments, interest, penalties and fees.",
  ),
  paidBill(
    "ME",
    "Maine",
    "Property Tax Fairness Credit",
    "the full tax you paid this year after exemptions. Enter deferred tax paid by Maine separately.",
  ),
] as const satisfies readonly { state: Jurisdiction; key: string; name: string; hint: string }[];

export const savedComparisonBills = comparisonBills;

type ComparisonBillKey = (typeof savedComparisonBills)[number]["key"];
const optionalBill = moneyInCents.optional();
const comparisonBillFields = Object.fromEntries(savedComparisonBills.map(({ key }) => [key, optionalBill])) as Record<
  ComparisonBillKey,
  typeof optionalBill
>;

export const scenarioSchema = z
  .strictObject({
    country: z.literal("US"),
    year: taxYearSchema,
    home: jurisdictionSchema,
    residenceAndWork: z.literal("full-year-same-jurisdiction"),
    employment: z.literal("ordinary-covered-private-sector"),
    // NM covered employment on each quarter's last working day, by adult ID. Omission means unknown.
    nmCoveredQuarters: z.record(z.string().min(1), nonnegativeSchema.int().max(4)).optional(),
    // Oregon WBF by adult ID. Supply annual assessable hours, hours by pay period, or
    // confirm a full year of untracked weekly/biweekly flat reporting (DCBS 4999).
    orWbfHours: z
      .record(
        z.string().min(1),
        z.union([nonnegativeSchema, z.array(nonnegativeSchema).min(1), z.literal("untracked-flat")]),
      )
      .optional(),
    // New Hampshire Form DP-8 parcel inputs for an NH home or NH comparison column.
    nhHomesteadRelief: z
      .strictObject({
        town: identifierSchema.optional(),
        assessedValueAfterExemptions: nonnegativeSchema.optional(),
        qualifyingHomesteadPercent: percentSchema.optional(),
        // Local-to-equalized value ratio (e.g. 0.851). Ratios above one are possible.
        equalizationRatio: z.number().positive().optional(),
        stateEducationTaxPerThousand: nonnegativeSchema.optional(),
      })
      .refine(v => Object.values(v).some(x => x !== undefined), "NH DP-8 entry must include at least one field")
      .optional(),
    pa1000: pa1000Schema
      .refine(v => Object.values(v).some(x => x !== undefined), "PA-1000 entry must include at least one field")
      .optional(),
    ...comparisonBillFields,
    filingUnit: filingUnitSchema,
    tenure: z.enum(["owner", "renter"]),
    housingSubsidyStatus: z.enum(["subsidized", "unsubsidized", "unknown"]).optional(),
    household: householdEntriesSchema,
    homeOverrides: homeOverridesSchema.optional(),
    seniorResidence: z.literal("launch-2026").optional(),
  })
  .superRefine((s, ctx) => {
    for (const { state, key, name } of savedComparisonBills) {
      if (s[key] !== undefined && (s.home === state || s.tenure !== "owner"))
        ctx.addIssue({
          code: "custom",
          path: [key],
          message: `${/^[AEIOU]/.test(name) ? "An" : "A"} ${name} comparison bill requires an owner with a home outside ${name}`,
        });
    }
    if ((s.pa1000?.widowedDays ?? 0) > daysInYear(s.year))
      ctx.addIssue({
        code: "custom",
        path: ["pa1000", "widowedDays"],
        message: "PA-1000 days widowed cannot exceed the days in the claim year",
      });
    if (s.homeOverrides?.inLakeResidentialCreditClaimed && s.tenure !== "owner")
      ctx.addIssue({ code: "custom", message: "Lake County residential credit requires owner tenure" });
    const housing = s.homeOverrides?.dcScheduleH;
    const rental = s.filingUnit.dcRental;
    const share = rental && rental.housing !== "public-or-exempt" ? rental.rentShare : undefined;
    if (
      s.tenure === "renter" &&
      share &&
      s.household.monthlyQualifyingRent !== undefined &&
      share.monthly > s.household.monthlyQualifyingRent
    )
      ctx.addIssue({
        code: "custom",
        path: ["filingUnit", "dcRental", "rentShare"],
        message: "The payer's monthly share cannot exceed the total rent",
      });
    if (housing) {
      const rentalFacts =
        housing.rentShare !== undefined ||
        housing.finalDcRentalMonths !== undefined ||
        housing.priorDcRentalMonths !== undefined ||
        housing.priorDcOwnerMonths !== undefined ||
        housing.taxablePrivateRental !== undefined ||
        housing.annualRentalSupplement !== undefined;
      if (rentalFacts && s.tenure !== "renter")
        ctx.addIssue({
          code: "custom",
          path: ["homeOverrides", "dcScheduleH"],
          message: "Rental facts require renter tenure",
        });
      if (
        (housing.priorDcRentalMonths ?? 0) + (housing.priorDcOwnerMonths ?? 0) + (housing.finalDcRentalMonths ?? 0) >
        12
      )
        ctx.addIssue({
          code: "custom",
          path: ["homeOverrides", "dcScheduleH"],
          message: "DC housing months exceed the year",
        });
      if (housing.annualRentalSupplement && s.housingSubsidyStatus === "unsubsidized")
        ctx.addIssue({
          code: "custom",
          path: ["homeOverrides", "dcScheduleH"],
          message: "Unsubsidized rent cannot have a positive supplement",
        });
    }
    if (s.tenure === "renter" && s.homeOverrides?.miHomesteadTaxableValueExcludingFarmland !== undefined)
      ctx.addIssue({ code: "custom", message: "A Michigan homestead assessment requires owner tenure" });
    if (s.tenure === "owner" && s.homeOverrides?.miHomeHeating?.billing === "included-in-rent")
      ctx.addIssue({ code: "custom", message: "Heat included in rent requires renter tenure" });
    if (s.homeOverrides && (s.homeOverrides.home !== s.home || s.homeOverrides.year !== s.year)) {
      ctx.addIssue({
        code: "custom",
        path: ["homeOverrides"],
        message: "overrides must match the saved home and year",
      });
    }
    if (s.homeOverrides?.ndPropertyRelief && s.homeOverrides.ndPropertyRelief.tenure !== s.tenure)
      ctx.addIssue({ code: "custom", path: ["homeOverrides", "ndPropertyRelief"], message: "Claim must match tenure" });
    if (s.tenure === "renter" && !housing?.priorDcOwnerMonths && s.homeOverrides?.annualPropertyBill !== undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["homeOverrides", "annualPropertyBill"],
        message: "renter has no direct owner bill",
      });
    }
    if (
      s.tenure === "renter" &&
      (s.homeOverrides?.ksHomestead !== undefined ||
        s.homeOverrides?.ksPriorYearRefundAwarded !== undefined ||
        s.homeOverrides?.ksPriorYearRefundReceived !== undefined)
    )
      ctx.addIssue({ code: "custom", message: "Kansas property tax refund history requires owner tenure" });
    if (s.tenure === "renter" && s.homeOverrides?.mnHomesteadRefundReceived)
      ctx.addIssue({ code: "custom", message: "Minnesota homeowner refund requires owner tenure" });
    if (s.tenure === "renter" && s.household.annualMortgageInterest !== undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["household", "annualMortgageInterest"],
        message: "mortgage interest requires owner tenure",
      });
    }
  });
/** US views submit monetary entries in whole USD. The engine also accepts historical fractional-dollar fixtures. */
export type UsScenario = z.infer<typeof scenarioSchema>;

export const qualifyingPayments = [
  { state: "US-ME", key: "meEligiblePropertyTax" },
  { state: "US-IL", key: "ilEligiblePropertyTax" },
] as const;

export function propertyBill(s: UsScenario, state: Jurisdiction) {
  if (s.home === state) return s.homeOverrides?.annualPropertyBill;
  const comparison = savedComparisonBills.find(b => b.state === state);
  return comparison && s[comparison.key];
}

/** Keep confirmations tied to the original recipients when a filing adult is removed. */
export function pruneDcDisabilityClaimants(s: UsScenario) {
  const o = s.homeOverrides;
  const current = (id: string) => s.filingUnit.adults.some(a => a.id === id);
  if (o && Array.isArray(o.dcDisabilityClaimants)) o.dcDisabilityClaimants = o.dcDisabilityClaimants.filter(current);
  // This is also the editor's pre-validation hook for a removed spouse. A raw
  // saved answer that never identified a filing adult still fails validation.
  const rental = s.filingUnit.dcRental;
  if (rental && rental.housing !== "public-or-exempt" && rental.eligibleClaimantIds?.some(id => !current(id))) {
    // readFilingUnit copies the unit shallowly. Don't mutate the last accepted answer.
    s.filingUnit.dcRental = { ...rental, eligibleClaimantIds: rental.eligibleClaimantIds.filter(current) };
    delete s.filingUnit.dcRental.rentShare;
  }
}

/** A new payer list can supersede a saved claimant by name or by calendar age. */
export function dcRentalPayers(unit: FilingUnit, saved: NonNullable<UsScenario["homeOverrides"]>["dcScheduleH"]) {
  const rental = unit.dcRental;
  if (!rental || rental.housing === "public-or-exempt" || !rental.eligibleClaimantIds) return saved;
  const claim = { ...saved };
  delete claim.eligibleClaimantIds;
  delete claim.rentShare;
  if (
    !unit.adults.some(
      a =>
        rental.eligibleClaimantIds?.includes(a.id) &&
        (!claim.claimantId || claim.claimantId === a.id) &&
        (claim.claimantAge === undefined || claim.claimantAge === a.age),
    )
  ) {
    delete claim.claimantId;
    delete claim.claimantAge;
  }
  return claim;
}

/** The filing unit's rental answer replaces the same facts on a DC home, so an older answer cannot return later. */
function dropDcRentalDuplicates(s: UsScenario) {
  const rental = s.filingUnit.dcRental;
  const o = s.homeOverrides;
  if (!rental || s.tenure !== "renter" || !o?.dcScheduleH) return;
  o.dcScheduleH = dcRentalPayers(s.filingUnit, o.dcScheduleH) ?? {};
  delete o.dcScheduleH.taxablePrivateRental;
  // An identical home payment already sets the shared IRS table row for comparisons.
  if (rental.housing !== "taxable-assisted" || rental.annualRentalSupplement !== o.dcScheduleH.annualRentalSupplement)
    delete o.dcScheduleH.annualRentalSupplement;
  if (!Object.keys(o.dcScheduleH).length) delete o.dcScheduleH;
  if (Object.keys(o).length === 2) delete s.homeOverrides;
}

/** Parsing saved links uses exactly the same validation as edits. No coercion of blanks, null, or strings. */
export function parseScenario(raw: unknown): UsScenario {
  const scenario = scenarioSchema.parse(raw);
  if (
    scenario.filingUnit.caRenterEligible === "one-spouse" &&
    scenario.filingUnit.filingStatus !== "married-filing-jointly"
  )
    delete scenario.filingUnit.caRenterEligible;
  pruneDcDisabilityClaimants(scenario);
  for (const { state, key } of qualifyingPayments) {
    if (scenario.tenure !== "owner" || propertyBill(scenario, state) === undefined) delete scenario.filingUnit[key];
  }
  if (scenario.nhHomesteadRelief && scenario.homeOverrides?.nhHomesteadRelief) {
    delete scenario.homeOverrides.nhHomesteadRelief;
    if (Object.keys(scenario.homeOverrides).length === 2) delete scenario.homeOverrides;
  }
  if (scenario.pa1000 && scenario.homeOverrides?.pa1000) {
    delete scenario.homeOverrides.pa1000;
    if (Object.keys(scenario.homeOverrides).length === 2) delete scenario.homeOverrides;
  }
  dropDcRentalDuplicates(scenario);
  return scenario;
}

type CareStatements = readonly { days: number }[];

/** A child can't have more signed care days than the tax year. */
export function careDaysProblem(statements: CareStatements, year: number) {
  const limit = (Date.UTC(year + 1, 0) - Date.UTC(year, 0)) / 86_400_000;
  const days = statements.reduce((sum, statement) => sum + statement.days, 0);
  if (days <= limit) return;
  return `Count each qualifying day only once per child. These statements add up to ${days.toLocaleString("en-US")} days and ${year} has ${limit}.`;
}

/**
 * Editing may not take a child over the year's days. parseScenario still accepts such a claim so that a link or device
 * save made before this rule opens with the same result. Its statements only have to be right once they change.
 */
export function newCareDaysProblem(scenario: UsScenario, previous: UsScenario) {
  const saved = previous.filingUnit.nmPitRc?.qualifyingCare;
  for (const [id, statements] of Object.entries(scenario.filingUnit.nmPitRc?.qualifyingCare ?? {})) {
    const problem = careDaysProblem(statements, scenario.year);
    if (problem && JSON.stringify(statements) !== JSON.stringify(saved?.[id])) return problem;
  }
}

/** Preserve line 4 from older Kansas claims before dropping the home's parcel and advance history. */
export function retainKansasReceipt(scenario: UsScenario) {
  const received = scenario.homeOverrides?.ksHomestead?.federalEitcReceived;
  if (received !== undefined) scenario.filingUnit.ksFederalEitcReceived = received;
}

/** Resolve shared quantities again after this transition. Household entries survive; home-only entries do not. */
export function changeHome(scenario: UsScenario, home: UsScenario["home"]): UsScenario {
  const valid = scenarioSchema.parse(scenario);
  if (valid.home === home) return valid;
  retainKansasReceipt(valid);
  clearPropertyAmounts(valid, valid.home);
  // Both current and legacy PA-1000 claims keep only personal answers when the PA home changes.
  const claim = valid.pa1000 ?? valid.homeOverrides?.pa1000;
  if (claim && (valid.home === "US-PA" || home === "US-PA")) {
    const { qualifyingRentPaid, landlordPaidTaxOrPilt, supplementalCityResident, ...person } = claim;
    if (Object.keys(person).length) valid.pa1000 = person;
    else delete valid.pa1000;
  }
  clearPropertyAmounts(valid, home);
  for (const { state, key } of savedComparisonBills) if (home === state) delete valid[key];
  const { homeOverrides: _discarded, ...rest } = valid;
  return scenarioSchema.parse({ ...rest, home });
}

/** An integrator calls this per bar; destination and region changes must not mutate the saved scenario. */
export function overridesFor(scenario: UsScenario, jurisdiction: UsScenario["home"]) {
  const valid = scenarioSchema.parse(scenario);
  return valid.home === jurisdiction ? valid.homeOverrides : undefined;
}
