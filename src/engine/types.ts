import type { Federal, FuelRate, Province, YearData } from "../data/schema.ts";
import type { ChildcareInput } from "./childcare.ts";
import { publicPensionReceipts } from "./public-pensions.ts";

export type IncomeKey = "ord" | "oth" | "cg" | "ed" | "nd" | "fd";
export const INCOME_KEYS: IncomeKey[] = ["ord", "oth", "cg", "ed", "nd", "fd"];
/** The income types compute() reports in margBy: every type but other income, whose marginal rate is in its
 *  breakdown, because the golden snapshot (tests/golden/snapshot.mjs) locks every number in margBy. */
export type MarginalKey = Exclude<IncomeKey, "oth">;
export const MARGINAL_KEYS: MarginalKey[] = ["ord", "cg", "ed", "nd", "fd"];

/** Calendar month when a pension starts or an employee delivers a completed election to their employer. */
export interface PayrollMonth {
  year: number;
  month: number; // 1 = January, 12 = December
}

/** Latest stop election, optionally followed by its revocation in a later calendar year. Keep each plan separate.
 *  Earlier completed stop/restart cycles have no effect on this year's calculation and should be omitted. */
export interface EmployeeContributionElection {
  stop: PayrollMonth;
  restart?: PayrollMonth;
}

/** Employee-only timing. #14 must supply its own self-employment election and contribution calculation. */
export interface EmployeePayrollInput {
  retirementPensionSince?: PayrollMonth; // receiving either CPP or QPP continuously since this month; not pension income
  cppElection?: EmployeeContributionElection;
  qppElection?: EmployeeContributionElection & {
    /** First month a CPP or QPP retirement pension is payable. For this employee QPP stop only. */
    pensionPayableFrom?: PayrollMonth;
  };
  /** Twelve nonnegative relative weights, January first. ord is the actual annual total, allocated in this ratio.
   *  Omitted means equal monthly pay. A marginal employment dollar uses the same weights. One continuing employer,
   *  monthly pay, no disability/death or pension cancellation; not a payroll-slip/pay-period rounding calculator. */
  monthlyEarningsWeights?: number[];
}

/** One person's income for the year. ord = employment income, which pays CPP/QPP, EI and QPIP, gets the Canada
 *  employment amount and counts as working income for the benefits that phase in with work; oth = interest, rental
 *  and other income taxed in full, which does none of that but counts in net income like everything else; cg = net
 *  capital gains (can be negative); ed / nd = eligible / non-eligible dividends; fd = foreign dividends;
 *  ded = other deductions, excluding separately entered RRSP/FHSA claims. */
export interface Person {
  ord: number;
  selfEmployment?: number; // annual net business profit after expenses, before personal payroll deductions; >= 0
  oth?: number; // omitted in legacy inputs
  retirementIncome?: RetirementReceipt[]; // additional taxable domestic receipts; never also enter them in oth
  /** Internal election accounting, created by pension-splitting.ts, never a cash receipt or saved input. */
  pensionElection?: {
    federal: number; // signed net-income adjustment: positive incoming, negative outgoing
    provincial: number;
    federalCredit: number; // signed adjustment to eligible income BEFORE the pension credit cap
  };
  oas?: boolean; // opt in to full OAS, requires age + birthMonth; remove OAS from oth, never copy it
  gis?: boolean; // full-residency GIS opt-in; zero in months without OAS; requires age + birthMonth
  allowance?: boolean; // eligible resident spouse opt-in; requires age + birthMonth and partner receiving GIS
  cppQpp?: number; // gross annual retirement benefits, additional to oth; does not elect to stop contributions
  cg: number;
  ed: number;
  nd: number;
  fd: number;
  ded: number; // other annual deductions; legacy generic claims stay here
  rrsp?: number; // annual deduction claimed, not contributions or room
  fhsa?: number; // annual deduction claimed, including eligible deferred claims
  age?: number; // whole age on December 31 of the selected tax year; optional preserves legacy payroll
  birthMonth?: number; // required with age; 1–12. Birthday-month elections attest delivery after the birthday
  employeePayroll?: EmployeePayrollInput; // requires age + birthMonth; retirement payroll coverage selected by year data
}

/** Cash retained after any rollover; special slips and Schedule B rollover deductions are unsupported. */
export type RetirementReceipt =
  | { type: "rppLifetime" | "rrspWithdrawal"; amount: number }
  | { type: "rrif" | "rrspAnnuity"; amount: number; survivorEligible?: boolean };

export interface Household {
  people: Person[]; // one or two people with income
  active: number; // whose next dollar the marginal rates measure
  spouse: boolean; // the two people are spouses or common-law partners
  adults: number; // adults living in the household (a second adult with no income is a spouse with none)
  kids: number;
  under6: number; // how many of the children are under 6
  childAges?: number[]; // validated whole, nonnegative year-end ages, independent of paid childcare and CCB counts
  useBpa: boolean; // apply basic personal amounts and other personal credits
  whRate: number; // foreign tax withheld on foreign dividends
  useCredits: boolean; // count refundable credits
  homeValue: number;
  rent: number; // monthly
  monthlySpending: number; // taxable spending, after any frugality adjustment
  propertyRates?: Partial<Record<string, number>>; // user overrides of the municipal rate, by province code
  propertyTaxBills?: Partial<Record<string, number>>; // annual owner bills; zero is explicit, omission uses value × rate
  /** Whether the bill in propertyTaxBills is gross of property relief (omitted: gross, the saved meaning) or already
   *  net of the grants in propertyReliefApplied. Only a supplied bill has a basis; an estimate is always gross. */
  propertyBillBasis?: Partial<Record<string, "gross" | "net">>;
  /** Net bills only: relief the bill already reflects, by province code then relief program id. Each program's
   *  amount is needed, and zero is explicit: an omitted amount is unknown and leaves that relief incomplete. */
  propertyReliefApplied?: Partial<Record<string, Partial<Record<string, number>>>>;
  /** Facts a province's property relief needs that the bill alone does not give, by province code. */
  propertyReliefFacts?: Partial<Record<string, PropertyReliefFacts>>;
  childcare?: ChildcareInput;
  driving?: Driving; // none: no fuel tax
}

export interface PropertyReliefFacts {
  /** Historical MB: actual EPTC advance, including on a gross bill; absent is unknown, never assumed zero. */
  mbEptcAdvance?: number;
  /** MB full-year owner/due-date eligibility is assumed; explicit exceptions override it. */
  mbEligibleDays?: number;
  mbEligibleAtDueDate?: boolean;
  /** NS 2019–2020: federal GIS/Allowance receipt or eligibility in January, separately attested. */
  nsJanuaryBenefit?: boolean;
  /** Toronto 2019 excludes a property with a non-resident co-owner. Omitted assumes resident owners. */
  torontoNonResidentOwner?: boolean;
  /** Confirms all co-operative grant conditions: qualifying agreement, year of principal residence,
   * one applicant and the co-operative's prior taxes/utilities paid. Absent does not opt in. */
  torontoCoopEligible?: boolean;
  /** QC: actual preceding roll end, required when a legacy carryover could exceed its statutory cap. */
  qcPrecedingRollEnd?: number;
  /** An owner receives Allowance for the Survivor; separate from Person.allowance (ordinary spousal Allowance).
   *  Attests receipt for property relief only; the federal Survivor Allowance cash benefit is not calculated. */
  survivorAllowance?: boolean;
  /** BC: the home is in the northern and rural area (higher grant amounts). Omitted: the reference city's region. */
  bcNorthernRural?: boolean;
  /** MB: gross eligible school tax before the homeowners credit; on a net bill, the school tax net of the advance
   *  (the advance is the bill's stated amount for the credit). Omitted: estimated on the default-city bill only. */
  schoolTax?: number;
  /** Toronto: the previous year's gross levy, so the tax increase is this year's levy less it. Omitted: a first-time
   *  claimant's increase is estimated from the levy and the City's rate increase. */
  torontoPriorYearLevy?: number;
  /** Toronto: increases already cancelled that are still payable this year (previously approved cancellations). Omitted: none,
   *  as for a first-time claimant. */
  torontoCarryover?: number;
  /** QC: consecutive years the claimant (or a spouse who transferred the home) has owned it at December 31 before the bill
   *  year. Omitted: unknown, so the grant is incomplete for an otherwise eligible senior. */
  qcOwnershipYears?: number;
  /** QC: the municipality's potential grant for the current roll year (form line 41, at most the new-roll maximum). */
  qcPotentialGrant?: number;
  /** QC: the grant awarded to all owners for the preceding roll's final year (form line 43; zero when none). */
  qcPrecedingRollGrant?: number;
  /** QC: grants the other co-owners claim on their own returns (form line 45). Omitted: the household is the only claimant. */
  qcOtherClaims?: number;
}

/** The household's driving: total distance a year across its vehicles and their average fuel efficiency. */
export interface Driving {
  km: number;
  lPer100km: number; // litres per 100 km, weighted by how much each vehicle is driven
}

export type Credit = [name: string, amount: number];

export interface Ctx {
  provincialAssistance?: number; // T5007 line 14500, reported by the appropriate spouse; cash stays separate
  netFederalSupplements?: number; // calculated GIS + Allowance, included in net income, deducted from taxable
  senior?: {
    federalTransfer: number;
    provincialTransfer: number;
    spouseAgeTransfer: boolean;
    quebecPoolBase: number;
    quebecTransfer: number;
  };
  seniorCount?: number; // PE family reduction: eligible adults counted once before taper
  familyBenefitChildren?: number; // MB428-A line 9: allocated once, excluding a line 3 eligible dependant
  childAmountBase?: number; // initial child claim, independent of Ontario's higher-net-income child reduction
  childTransferBase?: number; // unused SK(S2)/NU(S2) child base received from the spouse
  lowIncomeReduction?: number; // resolved family reduction, in tax dollars (including any transfer)
  childcareDeduction?: number; // calculated federal claim; not a user-entered generic deduction
  kids?: number;
  u6?: number;
  kidsAll?: number;
  famNet?: number;
  claims?: boolean;
  fam?: boolean;
}
export interface Extra {
  f: number;
  p: number;
} // extra credits in tax dollars (spouse / dependant / living alone)

export type { FuelRate, Province, YearData };
export const blank = (ord: number): Person => ({ ord, oth: 0, cg: 0, ed: 0, nd: 0, fd: 0, ded: 0 });
export const retirementCashOf = (x: Person) => (x.retirementIncome ?? []).reduce((sum, r) => sum + r.amount, 0);
export const cashOf = (x: Person, fed?: Federal) => {
  if (x.oas && !fed) throw new Error("OAS cash receipts require the selected year's federal data");
  const receipts = fed ? publicPensionReceipts(fed, x) : undefined;
  return (
    x.ord +
    (x.selfEmployment ?? 0) +
    (x.oth ?? 0) +
    retirementCashOf(x) +
    x.cg +
    x.ed +
    x.nd +
    x.fd +
    (receipts ? receipts.oas + receipts.oneTimeTaxable : 0) +
    (x.cppQpp ?? 0)
  );
};
/** Profit before personal CPP/QPP/QPIP deductions is working income; investment/other income is not. */
export const workingIncomeOf = (x: Person) => x.ord + (x.selfEmployment ?? 0);
