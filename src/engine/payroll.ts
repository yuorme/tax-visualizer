import type { Federal, Province } from "../data/schema.ts";
import { pensionInputMemo } from "./pension-input-memo.ts";
import { oasRecoveryTax, publicPensionReceipts } from "./public-pensions.ts";
import { selfEmploymentContributions, validateSelfEmployment } from "./self-employment.ts";
import { validateSeniorInputs } from "./senior-credits.ts";
import {
  type EmployeePayrollInput,
  type PayrollMonth,
  type Person,
  retirementCashOf,
  workingIncomeOf,
} from "./types.ts";

type RetirementRule = NonNullable<NonNullable<Federal["payroll"]["selfEmployment"]>["params"]["retirement"]>[
  | "cpp"
  | "qpp"];

export class UnsupportedRetirementPayrollError extends Error {
  readonly year: number;

  constructor(year: number) {
    super(`Retirement-age employee payroll is not supported by the ${year} data`);
    this.name = "UnsupportedRetirementPayrollError";
    this.year = year;
  }
}

export interface RetirementPayroll {
  program: RetirementRule["program"];
  contributoryMonths: number[];
  pensionableEarnings: number;
  election: "none" | "ineligible-stop" | "stopped" | "restarted" | "ineligible-restart";
  withheldBase: number;
  withheldEnhanced: number;
  overpayment: number; // withheld less annual required contributions; excluded from the year's net payroll burden
}

export interface Payroll {
  base: number;
  enh: number;
  ei: number;
  qpip: number;
  terr: number;
}

/** Null identifies the untouched legacy path. UI callers can inspect year data before enabling these inputs. */
export function employeeRetirementPayrollOf(
  fed: Federal,
  p: Province | null,
  x: Person,
): ReturnType<typeof retirementContributions> | null {
  const memo = pensionInputMemo(fed, x, p);
  if (memo?.retirement !== undefined) return memo.retirement;
  const result =
    x.age !== undefined || x.birthMonth !== undefined || x.employeePayroll !== undefined
      ? retirementContributions(fed, x, p?.system === "quebec", Math.max(0, x.ord))
      : null;
  if (memo) memo.retirement = result;
  return result;
}

const monthsInYear = 12;
const monthIndex = (d: PayrollMonth) => d.year * monthsInYear + d.month - 1;

function validMonth(d: PayrollMonth) {
  if (!d || !Number.isSafeInteger(d.year) || !Number.isInteger(d.month) || d.month < 1 || d.month > monthsInYear)
    throw new RangeError("Employee payroll dates require a calendar year and a month from 1 to 12");
}

/** Stop/restart dates are delivery months, not effective months. Ineligible elections have no legal effect;
 *  an invalid restart leaves a valid stop in force. A prior-year stop is checked at its original delivery date. */
function employeeElection(
  year: number,
  age: number,
  birthMonth: number,
  input: EmployeePayrollInput | undefined,
  rule: RetirementRule,
): { status: RetirementPayroll["election"]; from?: number; to?: number } {
  const election = rule.program === "cpp-employee-retirement" ? input?.cppElection : input?.qppElection;
  if (!election) return { status: "none" as const };
  if (rule.program === "qpp-no-retirement-stop") {
    if (election.stop.year <= year || !rule.params.futureElection) return { status: "ineligible-stop" as const };
    // Status describes validity at the original delivery date. Historical wages remain compulsory.
    const future = employeeElection(year, age, birthMonth, input, rule.params.futureElection);
    return { status: future.status };
  }
  const stop = election.stop;
  const deliveryMonth = monthIndex(stop);
  const received = input?.retirementPensionSince;
  const payable = rule.program === "qpp-employee-retirement" ? input?.qppElection?.pensionPayableFrom : undefined;
  // R-9 s. 50.0.2(b) allows a pension payable by the following month. Receipt alone attests only to its own date.
  const eligiblePension =
    (received && monthIndex(received) <= deliveryMonth) || (payable && monthIndex(payable) <= deliveryMonth + 1);
  const ageAtStop = age - (year - stop.year) - (stop.month < birthMonth ? 1 : 0);
  const params = rule.params;
  const eligibleAge =
    rule.program === "cpp-employee-retirement"
      ? ageAtStop < params.mandatoryStopAge
      : age - (year - stop.year) <= params.mandatoryStopAge;
  if (
    !eligiblePension ||
    stop.year < (params.electionsFromYear ?? -Infinity) ||
    ageAtStop < params.electionFromAge ||
    !eligibleAge
  )
    return { status: "ineligible-stop" as const };
  const from = deliveryMonth + params.electionEffectiveMonthOffset;
  if (!election.restart) return { from, status: "stopped" as const };
  if (election.restart.year - stop.year < params.restartAfterCalendarYears)
    return { from, status: "ineligible-restart" as const };
  return {
    from,
    to: monthIndex(election.restart) + params.electionEffectiveMonthOffset,
    status: "restarted" as const,
  };
}

/** Annual employee liability, after excess deductions are returned. CPP uses Schedule 8's prorated thresholds;
 *  QPP uses Schedule U's full annual exemption and ceilings for optional employee elections. Withholding is
 *  separately estimated from monthly pay-period exemptions and each plan's contribution maximum. */
function retirementContributions(fed: Federal, x: Person, qc: boolean, earnings: number) {
  // Explicit business inputs can also supply employee timing in data without the employee feature.
  const rules =
    fed.payroll.employeeRetirement ??
    (x.selfEmployment !== undefined ? fed.payroll.selfEmployment?.params.retirement : undefined);
  if (!rules) throw new UnsupportedRetirementPayrollError(fed.year);
  if (!Number.isSafeInteger(x.age) || x.age === undefined || x.age < 0)
    throw new RangeError("Retirement payroll requires a whole, nonnegative year-end age");
  if (!Number.isInteger(x.birthMonth) || x.birthMonth === undefined || x.birthMonth < 1 || x.birthMonth > monthsInYear)
    throw new RangeError("Retirement payroll requires birthMonth from 1 to 12");
  const { age, birthMonth } = x;
  const rule = qc ? rules.qpp : rules.cpp;
  if (x.age <= rule.params.contributionStartAge)
    throw new RangeError("Retirement payroll does not support childhood or the year contributions first start");
  const input = x.employeePayroll;
  if (input?.retirementPensionSince) validMonth(input.retirementPensionSince);
  if (input?.qppElection?.pensionPayableFrom !== undefined) validMonth(input.qppElection.pensionPayableFrom);
  for (const election of [input?.cppElection, input?.qppElection]) {
    if (!election) continue;
    validMonth(election.stop);
    if (election.restart) validMonth(election.restart);
  }
  const weights = input?.monthlyEarningsWeights ?? Array<number>(monthsInYear).fill(1);
  if (!Array.isArray(weights)) throw new RangeError("Employee monthly earnings weights must be an array");
  const weightSum = weights.reduce((a, b) => a + b, 0);
  if (
    weights.length !== monthsInYear ||
    weights.some(w => !Number.isFinite(w) || w < 0) ||
    !Number.isFinite(weightSum) ||
    weightSum <= 0 ||
    !Number.isFinite(earnings)
  )
    throw new RangeError("Employee earnings need 12 finite nonnegative monthly weights with a positive total");
  const election = employeeElection(fed.year, age, birthMonth, input, rule);
  const months = Array.from({ length: monthsInYear }, (_, i) => i + 1).filter(month => {
    const withinAge =
      rule.program === "cpp-employee-retirement"
        ? age < rule.params.mandatoryStopAge || (age === rule.params.mandatoryStopAge && month <= birthMonth)
        : rule.program === "qpp-no-retirement-stop" || age <= rule.params.mandatoryStopAge;
    const date = monthIndex({ year: fed.year, month });
    return withinAge && (election.from === undefined || date < election.from || (election.to ?? Infinity) <= date);
  });
  const plan = qc ? fed.payroll.qpp : fed.payroll.cpp;
  const fraction = months.length / monthsInYear;
  // Sum weights before multiplying to keep full-year and uniform cases numerically identical to legacy payroll.
  const pensionable = earnings * (months.reduce((sum, month) => sum + weights[month - 1], 0) / weightSum);
  const ceilingFraction = rule.program === "cpp-employee-retirement" ? fraction : 1;
  const exempt = plan.exempt * ceilingFraction;
  const ympe = plan.ympe * ceilingFraction;
  const yampe = plan.yampe * ceilingFraction;
  const first = Math.max(0, Math.min(pensionable, ympe) - exempt);
  const second = Math.max(0, Math.min(pensionable, yampe) - ympe);
  const base = first * plan.base;
  const enh = first * plan.enh1 + second * plan.enh2;
  const withheldFirst = Math.min(
    (plan.ympe - plan.exempt) * ceilingFraction,
    months.reduce(
      (sum, month) => sum + Math.max(0, (earnings * weights[month - 1]) / weightSum - plan.exempt / monthsInYear),
      0,
    ),
  );
  const withheldBase = withheldFirst * plan.base;
  const withheldEnhanced = withheldFirst * plan.enh1 + second * plan.enh2;
  const retirement: RetirementPayroll = {
    program: rule.program,
    contributoryMonths: months,
    pensionableEarnings: pensionable,
    election: election.status,
    withheldBase,
    withheldEnhanced,
    overpayment: Math.max(0, withheldBase + withheldEnhanced - base - enh),
  };
  return { base, enh, retirement };
}

/** Employee payroll plus self-employment pension/QPIP, with the business credit and deduction split.
 *  Other income pays none of these contributions; territorial payroll tax is employment remuneration only. */
export function payrollDetailsOf(
  fed: Federal,
  p: Province | null,
  x: Person,
): ReturnType<typeof calculatePayrollDetails> {
  const memo = pensionInputMemo(fed, x, p);
  if (memo?.payroll) return memo.payroll;
  const result = calculatePayrollDetails(fed, p, x);
  if (memo) memo.payroll = result;
  return result;
}

function calculatePayrollDetails(fed: Federal, p: Province | null, x: Person) {
  validateSelfEmployment(fed, x);
  const qc = p?.system === "quebec";
  const e = Math.max(0, x.ord),
    plan = qc ? fed.payroll.qpp : fed.payroll.cpp;
  const pens = e > plan.exempt ? Math.min(e, plan.ympe) - plan.exempt : 0;
  const contributions = employeeRetirementPayrollOf(fed, p, x) ?? {
    base: pens * plan.base,
    enh: pens * plan.enh1 + Math.max(0, Math.min(e, plan.yampe) - plan.ympe) * plan.enh2,
  };
  const ei = Math.min(e, fed.payroll.ei.maxInsurable) * (qc ? fed.payroll.ei.quebecRate : fed.payroll.ei.rate);
  const qpip = qc ? Math.min(e, fed.payroll.qpip.maxInsurable) * fed.payroll.qpip.rate : 0;
  const terr = e * (p?.payroll?.employeeTax || 0);
  const self = selfEmploymentContributions(fed, p, x, contributions);
  if (!self) return { pay: { base: contributions.base, enh: contributions.enh, ei, qpip, terr }, selfEmployment: null };
  const pay = {
    base: contributions.base + self.base,
    enh: contributions.enh + self.enhanced,
    ei,
    qpip: qpip + self.qpip - self.employeeQpipRefund,
    terr,
  };
  return { pay, selfEmployment: self };
}

/** Aggregate cash contributions; the self-employment credit/deduction split is in payrollDetailsOf. */
export function payrollOf(fed: Federal, p: Province | null, x: Person): Payroll {
  return payrollDetailsOf(fed, p, x).pay;
}

/** Provincial health premium (Ontario): bands are listed highest first as [above, base, rate, cap]. */
export function healthPremium(p: Province, ti: number): number {
  for (const [from, base, rate, cap] of p.payroll?.healthPremium ?? [])
    if (ti > from) return Math.min(cap, base + (ti - from) * rate);
  return 0;
}

/** The pieces of net income: each kind of income as it's counted (the taxable share of net capital gains,
 *  dividends grossed up), and the deductions taken off. */
export interface NetIncomeParts {
  splitPension?: number; // incoming line 11600 / Quebec 123; outgoing election is included in ded
  provincialAssistance?: number;
  netFederalSupplements?: number; // line 14600, included in net income; line 25000 removes it from taxable
  oas?: number;
  oasOneTimeTaxable?: number; // T4A code 205 / line 13000; outside the OAS repayment cap
  cppQpp?: number;
  oasRecovery?: number; // line 23500, including any supplement recovery; already in ded, never subtract twice
  retirementIncome?: number;
  ord: number; // employment income
  selfEmployment?: number;
  oth?: number; // interest, rental and other income, counted in full
  cg: number; // taxable capital gains; a net loss counts as 0
  ed: number; // grossed-up eligible dividends
  nd: number; // grossed-up non-eligible dividends
  fd: number;
  ded: number;
  enh: number; // enhanced CPP/QPP contributions
}

/** Annual deductions claimed. Legacy generic deductions exclude separately itemized claims. */
export function deductionsOf(x: Person): number {
  return (x.ded || 0) + (x.rrsp || 0) + (x.fhsa || 0);
}

/** Net income before it's floored at zero, using the province's pension plan. A net capital loss adds nothing
 *  and can't offset other income. A null province explicitly selects CPP. recoveryOverride imports the federal
 *  deduction into Quebec, or takes zero for a program that excludes social-benefits repayments from deductions. */
export function netIncomeParts(
  fed: Federal,
  p: Province | null,
  x: Person,
  childcareDeduction = 0,
  recoveryOverride?: number,
  netFederalSupplements?: number,
  provincialAssistance?: number,
  jurisdiction: "federal" | "provincial" = "federal",
): NetIncomeParts {
  const inv = fed.investment;
  const { pay, selfEmployment: self } = payrollDetailsOf(fed, p, x);
  validateSeniorInputs(fed, x, p);
  const receipts = publicPensionReceipts(fed, x);
  const parts: NetIncomeParts = {
    ord: x.ord,
    ...(x.retirementIncome !== undefined ? { retirementIncome: retirementCashOf(x) } : {}),
    ...(x.selfEmployment !== undefined ? { selfEmployment: x.selfEmployment } : {}),
    ...(x.oth ? { oth: x.oth } : {}),
    cg: Math.max(0, x.cg) * inv.capitalGainsInclusion,
    ed: x.ed * inv.grossUp.eligible,
    nd: x.nd * inv.grossUp.nonEligible,
    fd: x.fd,
    ded: deductionsOf(x) + childcareDeduction + (self ? self.employerBaseDeduction + self.qpipDeduction : 0),
    enh: pay.enh,
  };
  const split = x.pensionElection?.[jurisdiction] ?? 0;
  if (split > 0) parts.splitPension = split;
  else if (split < 0) parts.ded -= split;
  if (x.cppQpp !== undefined) parts.cppQpp = receipts.cppQpp;
  if (receipts.oneTimeTaxable) parts.oasOneTimeTaxable = receipts.oneTimeTaxable;
  if (netFederalSupplements !== undefined) parts.netFederalSupplements = netFederalSupplements;
  // Line 14500 is Part I income for ITA 180.2; line 25000 is a later taxable-income deduction.
  if (provincialAssistance !== undefined) parts.provincialAssistance = provincialAssistance;
  if (x.oas !== undefined || netFederalSupplements) {
    parts.oas = receipts.oas;
    parts.oasRecovery =
      recoveryOverride ?? oasRecoveryTax(fed, receipts.oas + (netFederalSupplements ?? 0), netIncomeTotal(parts));
    parts.ded += parts.oasRecovery;
  }
  return parts;
}

/** Unfloored total; recovery is already included in the deductions. */
export function netIncomeTotal(n: NetIncomeParts): number {
  return (
    n.ord +
    (n.selfEmployment ?? 0) +
    (n.oth ?? 0) +
    (n.retirementIncome ?? 0) +
    (n.splitPension ?? 0) +
    n.cg +
    n.ed +
    n.nd +
    n.fd -
    n.ded -
    n.enh +
    (n.oas ?? 0) +
    (n.oasOneTimeTaxable ?? 0) +
    (n.cppQpp ?? 0) +
    (n.netFederalSupplements ?? 0) +
    (n.provincialAssistance ?? 0)
  );
}

/** Net income: total income less deductions and enhanced CPP/QPP contributions. */
export function netOf(
  fed: Federal,
  p: Province | null,
  x: Person,
  childcareDeduction = 0,
  recoveryOverride?: number,
): number {
  return Math.max(0, netIncomeTotal(netIncomeParts(fed, p, x, childcareDeduction, recoveryOverride)));
}

/** Quebec TP-1 line 201: wages and active business profit, included in line 275 net income. */
export function workerDeductionOf(p: Province, x: Person): number {
  const rule = p.quebec?.workerDeduction;
  return rule ? Math.min(rule.max, Math.max(0, workingIncomeOf(x)) * rule.rate) : 0;
}

/** RRSP deduction shortcut: a share of wages and business profit up to the year's dollar limit, rounded.
 *  Current income stands in for last year's earned income. Other income is left out: interest, pensions and
 *  RRSP or RRIF withdrawals aren't earned income (net rental income is, but it isn't entered separately). */
export function rrspRoom(fed: Federal, x: Person): number {
  return Math.min(fed.rrsp.limit, Math.round((x.ord + (x.selfEmployment ?? 0)) * fed.rrsp.rate));
}
