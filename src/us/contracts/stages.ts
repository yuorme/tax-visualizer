import type { FederalData, JurisdictionData, UsYearData } from "../data/schema.ts";
import type { FilingUnit, UsScenario } from "./household.ts";
import type {
  CoverageGap,
  Covered,
  Evidence,
  Jurisdiction,
  LineCredit,
  ResolvedInput,
  StateFilingStatus,
} from "./values.ts";

/** Annual USD before tax. State conformity must choose its own base rather than assuming all wages match. */
export interface WorkerWageBases {
  workerId: string;
  grossAnnualWages: number;
  federalIncomeWages: number;
  socialSecurityWages: number;
  medicareWages: number;
  section125Reduction: number;
  traditional401kReduction: number;
  roth401kPayment: number;
  healthPremium: ResolvedInput<"USD/year">;
  /** Household default selected by P5. Callers supplying only wage bases may omit it. */
  healthPremiumTier?: "single" | "family";
  healthPremiumTreatment: "section125" | "after-tax";
  treatmentOrigin: "Default" | "User-entered";
  traditional401k: ResolvedInput<"USD/year">;
  roth401k: ResolvedInput<"USD/year">;
}

/** Fixed-cell returns by jurisdiction. Each value is the signed subtotal of every ledger line except sales. */
export type SalesTablePrices = Partial<Record<Jurisdiction, Record<number, number | null>>>;

/** P8a resolves these ONCE from home, then passes the same quantities to every jurisdiction. */
export interface SharedHouseholdQuantities {
  tenure: UsScenario["tenure"];
  // Omitted saved input resolves to unknown; credits requiring this fact must report a gap.
  housingSubsidyStatus: NonNullable<UsScenario["housingSubsidyStatus"]>;
  premiumPayer: { workerId: string | null; origin: "Default" | "User-entered" };
  annualTaxableSpending: ResolvedInput<"USD/year">;
  // An omitted benefit split can move the shared spending estimate across IRS cells. Each bar prices the spread.
  spendingRange?: {
    noRepayments: ResolvedInput<"USD/year">;
    cells: readonly number[];
    prices: SalesTablePrices;
    // When an actual Schedule A sales deduction changes the materiality decision, defer it to the election.
    homeElection?: { jurisdiction: Jurisdiction; materialWithFixedDeduction: boolean };
    headingRate: number;
  };
  homeValue: ResolvedInput<"USD">;
  monthlyQualifyingRent: ResolvedInput<"USD/month">;
  qualifyingRentMonths: ResolvedInput<"months">;
  rentBasis: "actual-qualifying-rent" | "acs-gross-rent-proxy" | "program-schedule";
  annualMiles: ResolvedInput<"miles/year">;
  litresPer100Km: ResolvedInput<"L/100km">;
  // HouseholdDefaultsResolver owns conversion using federal data. P8a consumes this shared result as-is.
  annualGasolineUsGallons: Covered<number>;
  // Available to every state election, including when the federal election is standard.
  annualMortgageInterest: ResolvedInput<"USD/year">;
  annualCharitableGifts: ResolvedInput<"USD/year">;
  // Eligible after-tax expenses only; qualifying payroll-paid pre-tax premiums are excluded.
  annualUnreimbursedMedical: ResolvedInput<"USD/year">;
  workers: Covered<readonly WorkerWageBases[]>;
}

export interface JurisdictionInputs {
  pa1000?: NonNullable<UsScenario["pa1000"]>;
  vtHomestead?: NonNullable<UsScenario["homeOverrides"]>["vtHomestead"];
  vtAnnualUnitNetRent?: number;
  dcIncomeTaxPaid?: number;
  dcDisabledOwner?: boolean;
  dcPropertyTaxPaid?: number;
  dcDisabilityClaimants?: readonly string[] | "unconfirmed";
  dcMaximumScheduleH?: true;
  dcLaunchLease?: ResolvedInput<"USD/month">;
  dcScheduleH?: NonNullable<UsScenario["homeOverrides"]>["dcScheduleH"];
  inCountyFips?: string;
  inLakeResidentialCreditClaimed?: boolean;
  inCountyTax?: {
    tax: ResolvedInput<"USD/year">;
    liabilities: readonly { tax: number; residents: number }[];
  };
  miPensionBound?: "ordinary" | "taxable" | "exempt" | "safety" | "uncovered";
  miNoAlternateRent?: true;
  miAllReceiptsAssistance?: true;
  /** Ohio-only trial. The pension remainder is exempt, with federal lines held fixed. */
  ohExemptPensionIds?: readonly string[];
  ohRetirementBound?: "full" | "none";
  ohPriorRetirementBound?: boolean;
  ohPriorDistributionBound?: boolean;
  ohRetirementOwner?: string;
  ohDistributionOwner?: string;
  ohMaximumCarry?: true;
  ohMaximumAllocation?: true;
  miNetBenefits?: "gross" | "minimum";
  miCityTax?: {
    tax: ResolvedInput<"USD/year">;
    effectivePercentOfGross?: number;
    wageOverride?: { percent: number; wageTax: number; retirementTax: number };
    evidence: Evidence;
  };
  mdLaunchRtc?: boolean;
  marylandLocality?: NonNullable<UsScenario["homeOverrides"]>["marylandLocality"];
  miFarmland?: NonNullable<UsScenario["homeOverrides"]>["miFarmland"];
  miHomesteadTaxableValueExcludingFarmland?: number;
  miHomeHeating?: NonNullable<UsScenario["homeOverrides"]>["miHomeHeating"];
  ctVehiclePropertyTaxPaid?: NonNullable<UsScenario["homeOverrides"]>["ctVehiclePropertyTaxPaid"];
  ndPropertyRelief?: NonNullable<UsScenario["homeOverrides"]>["ndPropertyRelief"];
  mnPaidLeaveWithheld?: number;
  mnPaidLeaveEmployerPickup?: number;
  mnPriorYearPropertyTaxRefund?: NonNullable<UsScenario["homeOverrides"]>["mnPriorYearPropertyTaxRefund"];
  mnHomesteadRefundReceived?: NonNullable<UsScenario["homeOverrides"]>["mnHomesteadRefundReceived"];
  nhHomesteadRelief?: NonNullable<UsScenario["nhHomesteadRelief"]>;
  combinedSalesPercent: ResolvedInput<"percent">;
  countyEffectivePercentOfGross: ResolvedInput<"percent">;
  cityEffectivePercentOfGross: ResolvedInput<"percent">;
  /** Default bills that require the household return, even when that return cannot be completed. */
  localAssumptions?: Partial<Record<"county-income" | "city-income", string>>;
  paCityIncomeTaxPercentOfGross?: number;
  annualOwnerTax: ResolvedInput<"USD/year">;
  nePtcQualifiedPaid?: ResolvedInput<"USD/year">;
  propertyReliefAlreadyIncluded: boolean;
  /** Connecticut working-age launch owner assumes no further personal relief (#794). */
  workingLaunchGrossBill?: true;
  /** The bill comes from an explicit, already relieved senior launch parcel. */
  seniorLaunchParcel?: true;
  ordinaryPrivatePension?: boolean;
  wvSctcTax?: number;
  wvLaunchClaims?: true;
  vaLaunchClaims?: true;
  /** Trial share of otherwise unallocated joint AGI for Form 760. */
  vaFirstOtherIncome?: number;
  /** Price the ineligible 49E outcome when other family receipts are unknown. */
  laOverFamilyLimit?: boolean;
  okLaunchClaims?: boolean;
  /** Include the upper 538-H bound when comparing unresolved deductions or payments. */
  okMaximumRefund?: boolean;
  neAssumeQualifiedService?: boolean;
  njFreezeBound?: "floor" | "cap";
  /** Prior ANCHOR and Stay NJ already subtracted from the entered owner bill. */
  njEmbeddedRelief?: number;
  njTaxableRecovery?: number;
  northeastLaunchClaims?: true;
  /** Common facts or a fully repriced endpoint of the missing refundable claims. */
  northeastClaimBound?: "common" | "minimum" | "maximum";
  paExcludeLocalPension?: boolean;
  northeastBenefitBound?: "low" | "high";
  /** IT-201 pension comparison, including the common return and interior whole-dollar subtractions. */
  nyPensionTrial?: true;
  nyTrialSubtraction?: number;
  northeastPensionBound?: "taxable" | "exempt";
  /** Schedule 1S class by recipient. */
  mainePensions?: readonly ("ordinary" | "ineligible" | "military")[];
  /** One household trial, shared by both passes and all deduction and provider choices. */
  maineTrial?: {
    cents: number;
    minimum: boolean;
    pension?: number;
    fairness?: number;
    rows: number[];
    providers: Map<string, { low: number; high: number; rows: number[] }>;
  };
  /** Signed changes from regular care, net of both the refund and the offset. */
  observeMaineCare?: (low: number, high: number, gap: CoverageGap) => void;
  wiRestrictedRetirement?: boolean;
  wiMaximumTransport?: boolean;
  wiSeparateHeat?: boolean;
  wiNoHomestead?: boolean;
  wiHomesteadRepaymentBound?: number | "unbounded";
  wiDisabledClaim?: boolean;
  wiPropertyTaxPaid?: number;
  /** End of the range for a Schedule I tax payment missing from a filed return. */
  wiScheduleITaxes?: "minimum" | "unlimited";
  /** Household and filed-line comparisons set these only while pricing missing facts. */
  wiLaunchClaims?: true;
  midwestClaimBound?: true;
  mnDisabledClaim?: boolean;
  mnMaximumBox5?: boolean;
  mnMarriageBound?: "minimum" | "maximum";
  midwestPensions?: Record<string, "ordinary" | "railroad" | "military" | "public">;
  westLaunchClaims?: true;
  /** Preserve the original answers for standalone filed-return comparisons. */
  nmCoveredQuarters?: UsScenario["nmCoveredQuarters"];
  nmGrossBill?: true;
  /** Price missing PIT-RC facts without changing the actual return or federal wages. */
  nmPitRcTrial?: {
    minimumCare?: boolean;
    maximumRent?: boolean;
    highReceipts?: boolean;
  };
  /** An enclosing return compares uncertain facts after all credits and deductions. */
  westPricing?: true;
  coDisabilityBenefitsRuledOut?: boolean;
  mtRefundsReceived?: number;
  /** Endpoints for comparing fully priced elections when the household lacks the actual facts. */
  pensionFullyExempt?: true;
  /* A numeric bound is an intermediate additional pension subtraction, in whole dollars. */
  saRetirementBound?: "minimum" | "ordinary" | "maximum" | number;
  /** Trial exclusions by recipient for a mix of taxable and exempt South Atlantic pensions. */
  saPensionExclusions?: readonly number[];
  southCentralPensions?: Record<string, "ordinary" | "railroad" | "military" | "taxable">;
  /** Part of an unclassified payment that is fully exempt, before applying recipient limits. */
  southCentralExemptShare?: Record<string, number>;
  westRetirementBound?: "minimum" | "maximum";
  /** Price partial service where OR-ASC 811 stops growing, or just the younger spouse's taxable pension. */
  orPensionCase?: "credit-limit" | "younger-only";
  /** Interior probes of missing Oregon expenses and pre-1991 service, between the two filed endpoints. */
  orMedicalFraction?: number;
  /** Share of unclassified pension distributions exempt on N-11 line 13 during repricing. */
  hiPensionFraction?: number;
  orServiceFraction?: number;
  mtMaximum2ec?: number;
  utRenterClaim?: { priorIncome: number; priorQualifyingRent: number; survivingSpouse?: boolean };
  annualQualifyingRent: ResolvedInput<"USD/year">;
}

export type FederalElection = "standard" | "itemized-income-tax" | "itemized-sales-tax";
export type StateElection = "standard" | "itemized" | "no-deduction";
export interface ElectionPair {
  federal: FederalElection;
  state: StateElection;
}

/** P8b fixes these for one candidate. Shopper tax is NOT automatically eligible Schedule A sales tax. */
export interface DeductionCandidate {
  taxablePropertyTaxRecovery?: number;
  elections: ElectionPair;
  estimatedStateLocalIncomeTaxPaid: Covered<{
    value: number;
    unit: "USD/year";
    estimated: boolean;
    method: "preliminary-liabilities-federal-subtraction-disabled" | "actual-dc-payment";
    evidence: readonly Evidence[];
  }>;
  eligibleGeneralSalesTax: ResolvedInput<"USD/year">;
  deductibleRealPropertyTax: ResolvedInput<"USD/year">;
  /** Gross refund of a prior property-tax payment, before the federal tax-benefit limits. */
  priorYearPropertyTaxRefund?: number;
}

/** Named federal lines needed by conformity, credit and federal-subtraction rules. Amounts are annual USD. */
export interface FederalReturnLines {
  adjustedGrossIncome: number;
  modifiedAdjustedGrossIncome: number;
  taxableIncome: number;
  deduction: number;
  allowedSalt: number;
  regularIncomeTax: number;
  alternativeMinimumTax: number;
  taxBeforeCredits: number;
  nonrefundableCredits: number;
  earnedIncomeCredit: number;
  childTaxCredit: number;
  additionalChildTaxCredit: number;
  otherRefundableCredits: number;
  // Signed: refundable credits can produce negative liability. Never subtract them a second time.
  netIncomeTax: number;
  additionalLines: Readonly<Record<string, number>>;
}

/** The first state pass cannot consume the final federal taxable income or iterate its own SALT estimate. */
export type FederalBaseForState =
  | { pass: "preliminary"; linesBeforeIncomeTaxSalt: FederalReturnLines }
  | { pass: "final"; lines: FederalReturnLines };

export interface StateContext {
  filingUnit: FilingUnit;
  /** Standalone callers supply filed lines. Household elections compute both federal passes from the saved claim. */
  federalCareSource?: "household" | "filed";
  workers: readonly WorkerWageBases[];
  quantities: SharedHouseholdQuantities;
  jurisdictionInputs: JurisdictionInputs;
  data: JurisdictionData;
  elections: ElectionPair;
}

/** P6d supplies the subtraction to P6a. First pass is explicitly zero; final pass reads P5's return. */
export type StateBaseInput = StateContext &
  (
    | { pass: "preliminary"; federal: Extract<FederalBaseForState, { pass: "preliminary" }>; federalTaxSubtraction: 0 }
    | { pass: "final"; federal: Extract<FederalBaseForState, { pass: "final" }>; federalTaxSubtraction: number }
  );

/** A state can split a federal joint unit into state return units. P6b and P6c run for each returned unit. */
export interface StateTaxBase {
  /** Filed NY comparison already included the local credits for this base. */
  nyRetirementCompared?: true;
  unitId: string;
  adultIds: readonly string[];
  filingStatus: StateFilingStatus;
  adjustedGrossIncome: number;
  additions: number;
  subtractions: number;
  federalTaxSubtraction: number;
  deduction: number;
  exemptions: number;
  taxableIncome: number;
  election: StateElection;
  returnLines: Readonly<Record<string, number>>;
}
/** P6a: conformity, filing units, deductions and exemptions. No schedule tax or credit arithmetic. */
export type StateBaseCalculator = (input: StateBaseInput) => Covered<readonly StateTaxBase[]>;

export interface StateScheduleTax {
  unitId: string;
  scheduleTax: number;
  recapture: number;
  surcharges: number;
  taxBeforeCredits: number;
  returnLines: Readonly<Record<string, number>>;
}
/** P6b: taxable income to schedule tax, with recapture and surcharges. */
export type StateScheduleCalculator = (input: StateContext & { base: StateTaxBase }) => Covered<StateScheduleTax>;

export interface AppliedCredit {
  assumption?: string;
  programId: string;
  refundable: boolean;
  amount: number;
  evidence: Evidence;
  /** Relief on another year's property bill, independent of the amount applied to this return. */
  deferredPropertyBill?: { fiscalYear: number; entitlement: Covered<number> };
}
export interface StateIncomeTax {
  unitId: string;
  taxBeforeCredits: number;
  nonrefundableCredits: readonly AppliedCredit[];
  refundableCredits: readonly AppliedCredit[];
  /** Separately funded local payment, excluded from state liability and deductible local tax. */
  localSupplement?: AppliedCredit;
  /** Credits already counted in this return's countyIncomeTax and cityIncomeTax, weighted like the tax. */
  localCredits?: Partial<Record<"county-income" | "city-income", readonly LineCredit[]>>;
  /** When present, replace only the local lines estimated on this return. */
  localEstimates?: Partial<
    Record<"county-income" | "city-income", { assumption: string; evidence: readonly Evidence[] }>
  >;
  netIncomeTax: number; // signed annual USD, with credits already reconciled
  returnLines: Readonly<Record<string, number>>;
}
/** P6c: statutory credit order, eligibility and refundability, consuming P6a and P6b outputs. */
export type StateCreditCalculator = (
  input: StateContext & {
    base: StateTaxBase;
    schedule: StateScheduleTax;
    federal: FederalBaseForState;
  },
) => Covered<StateIncomeTax>;

export type FederalSubtractionInput = StateContext &
  ({ pass: "preliminary" } | { pass: "final"; federal: FederalReturnLines });
/** P6d returns only the annual USD subtraction. It does not recompute state base, tax or credits. */
export interface FederalSubtractionCalculator {
  (input: StateContext & { pass: "preliminary" }): Covered<0>;
  (input: StateContext & { pass: "final"; federal: FederalReturnLines }): Covered<number>;
}

/** P5 computes ONE candidate; P8b chooses the lowest legal combined federal/state/local net income tax. */
export type FederalCalculator = (input: {
  filingUnit: FilingUnit;
  workers: readonly WorkerWageBases[];
  data: FederalData;
  scenario: UsScenario;
  candidate: DeductionCandidate;
}) => Covered<FederalReturnLines>;

/** P5 supplies provisional federal credit references too (for example, federal EITC for P6c). */
export type FederalProvisionalCalculator = (input: {
  filingUnit: FilingUnit;
  workers: readonly WorkerWageBases[];
  data: FederalData;
  scenario: UsScenario;
  candidate: Omit<DeductionCandidate, "estimatedStateLocalIncomeTaxPaid">;
}) => Covered<Extract<FederalBaseForState, { pass: "preliminary" }>>;

export type WageBaseCalculator = (scenario: UsScenario, data: FederalData) => Covered<readonly WorkerWageBases[]>;
/** Resolves shared amounts and provenance, including US gallons, once before jurisdiction resolution. */
export type HouseholdDefaultsResolver = (
  scenario: UsScenario,
  data: UsYearData,
  eligibleHomeSalesTax?: number,
) => SharedHouseholdQuantities;
export type JurisdictionInputsResolver = (input: {
  scenario: UsScenario;
  quantities: SharedHouseholdQuantities;
  data: JurisdictionData;
}) => JurisdictionInputs;
export type EmployeePayrollCalculator = (input: {
  nmCoveredQuarters?: UsScenario["nmCoveredQuarters"];
  /** Price the competing household elections only if the assessment is uncertain. */
  nmPitRcRange?: () => number;
  orWbfHours?: UsScenario["orWbfHours"];
  mnPaidLeaveWithheld?: number;
  filingUnit: FilingUnit;
  workers: readonly WorkerWageBases[];
  federal: FederalData;
  jurisdiction: JurisdictionData;
}) => readonly TaxLine[];

export interface TaxLineIdentity {
  kind: "tax";
  /** The return determines this bill independently of the example wage rate. */
  householdLocal?: true;
  /** Nothing the income return needs can change this bill, so an incomplete return keeps it. */
  independentOfReturn?: true;
  id: string;
  category: "income" | "employee-payroll" | "local-income" | "sales" | "property" | "gasoline" | "refundable-credit";
  jurisdiction: Jurisdiction | "US";
}
/** Coverage belongs to each line so a missing program never discards another program's known amount. */
export type TaxLine = TaxLineIdentity &
  (
    | {
        status: "calculated" | "estimated";
        amount: number;
        evidence: readonly Evidence[];
        assumption?: string;
        /** Credits and refunds this amount already counts. */
        credits?: readonly LineCredit[];
        /** An unanswered question can change this amount. This much of it, perhaps $0, rests on a guess. */
        guessed?: number;
      }
    | { status: "inapplicable"; reason: string; evidence: readonly Evidence[]; amount?: never }
    /** The gaps name the answers this line waits for, when it knows them. */
    | { status: "missing"; reason: string; gaps?: readonly CoverageGap[]; amount?: never }
  );
// Amounts are signed annual USD. Sum calculated/estimated lines; missing lines suppress the full total/ranking.
export interface HealthCost {
  kind: "health-cost";
  annualEmployeePremium: number;
  unit: "USD/year";
  payments: readonly { workerId: string; premium: ResolvedInput<"USD/year"> }[];
}
export type TaxTotals =
  | { status: "complete"; knownTaxSubtotal: number; netYearlyTax: number; eligibleForRanking: true }
  | {
      status: "incomplete";
      knownTaxSubtotal: number;
      netYearlyTax: null;
      eligibleForRanking: false;
      gaps: CoverageGap[];
    };

export interface UsJurisdictionResult {
  jurisdiction: Jurisdiction;
  tax: TaxTotals & { lines: readonly TaxLine[]; grossAnnualWageDenominator: number };
  // Health contributes zero to tax totals, rankings and any matched-tax difference.
  healthCost: Covered<HealthCost>;
  selectedElections: Covered<ElectionPair>;
  inputs: JurisdictionInputs;
}
export interface UsComparisonResult {
  year: 2026;
  home: Jurisdiction;
  quantities: SharedHouseholdQuantities;
  results: readonly UsJurisdictionResult[];
}
export type HouseholdCalculator = (scenario: UsScenario, data: UsYearData) => UsComparisonResult;
