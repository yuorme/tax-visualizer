import type { Federal, Province } from "../data/schema.ts";
import { publicPensionReceipts } from "./public-pensions.ts";
import { type Person, retirementCashOf } from "./types.ts";

/** Schedule F lines 10–36 for the supported income types: remove employment and dividend gross-ups from
 *  total income. Net rental income is already after expenses; capital losses cannot offset other income.
 *  Untyped other deductions cannot identify Schedule F's allowed claims. RRSP/FHSA and federal childcare
 *  claims are not on its deduction list. See docs/verification/91-qc-health-fund.md for every form line.
 *  Business profit is included; the caller classifies the permitted payroll deductions separately below.
 *  Business is wholly in the province being compared: the TP-22 allocation is therefore 100%. */
export function healthServicesIncome(fed: Federal, x: Person): number {
  return (
    (x.oth ?? 0) +
    retirementCashOf(x) +
    (x.pensionElection?.provincial ?? 0) +
    (x.cppQpp ?? 0) + // Schedule F excludes OAS, but not CPP/QPP retirement benefits
    publicPensionReceipts(fed, x).oneTimeTaxable + // T4A grant is other income, not regular OAS
    (x.selfEmployment ?? 0) +
    Math.max(0, x.cg) * fed.investment.capitalGainsInclusion +
    x.ed +
    x.nd +
    x.fd
  );
}

/** Schedule F's full TP-1 line 248 variant includes employee enhanced QPP as well as the business
 *  deductions. The later Schedule R / Work Chart 445 / Schedule U selection excludes that employee amount.
 *  Ordinary employee QPIP is never deductible. See docs/verification/240-history/QC.md. */
export function healthServicesDeduction(
  p: Province,
  enhanced: number,
  business?: { enhanced: number; healthServicesDeduction: number } | null,
): number {
  const employeeEnhanced = enhanced - (business?.enhanced ?? 0);
  return (
    (business?.healthServicesDeduction ?? 0) +
    (p.healthServicesFund?.program === "qc-health-services-fund-line-248" ? employeeEnhanced : 0)
  );
}

/** Per-person Schedule F, separate from income tax. `deductions` means only the enumerated lines 41–62,
 *  never all net-income deductions. The caller must classify new income/exclusions before passing it here. */
export function healthServicesFund(p: Province, income: number, deductions = 0) {
  const rule = p.healthServicesFund;
  if (!rule) return { income: 0, contribution: 0 };
  const q = rule.params;
  const base = Math.max(0, income - deductions);
  const contribution =
    base <= q.upperThreshold
      ? Math.min(q.firstCap, q.rate * Math.max(0, base - q.threshold))
      : Math.min(q.max, q.firstCap + q.rate * (base - q.upperThreshold));
  return { income: base, contribution };
}
