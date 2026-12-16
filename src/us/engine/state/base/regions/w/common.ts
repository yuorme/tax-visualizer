import { deductions } from "../../../../federal/deductions.ts";
import { program as federalProgram } from "../../../../federal/parameters.ts";
import { seniorReturn } from "../../../../federal/seniors.ts";
import {
  amount,
  byStatus,
  CoverageError,
  excess,
  federalLines,
  finiteAmount,
  group,
  medicalExpenses,
  number,
  positive,
  requireElection,
} from "../../shared.ts";
import type { BaseRuleContext } from "../../types.ts";

declare module "../../types.ts" {
  interface StateBaseOptions {
    /** Uncapped local income tax paid, also included in the final combined income-tax payment. */
    localIncomeTaxPaid?: number;
  }
}

export const conforming = { section125: true, traditional401k: true, roth401k: false };
export const matchElection = ({ input }: BaseRuleContext) =>
  requireElection(input.elections.state, [input.elections.federal === "standard" ? "standard" : "itemized"]);

export function federalParameters({ input, options }: BaseRuleContext) {
  if (!options.federalData) throw new CoverageError("federalData", "Same-year federal deduction parameters required");
  if (options.federalData.year !== input.data.year) throw new CoverageError("federalData", "Tax years must agree");
  return federalProgram(
    options.federalData,
    "incomeTax",
    "us-federal-itemized-deductions-v1",
    input.filingUnit.filingStatus,
  ).params;
}

export function standard(context: BaseRuleContext) {
  federalParameters(context);
  const { input, options } = context;
  if (!options.federalData) throw new CoverageError("federalData", "Federal standard deduction required");
  const p = federalProgram(
    options.federalData,
    "incomeTax",
    "us-federal-ordinary-income-v1",
    input.filingUnit.filingStatus,
  );
  const additional = [
    "co-federal-taxable-base-v2",
    "mt-federal-taxable-base-v2",
    "id-resident-base-v2",
    "nm-resident-base-v2",
  ].includes(context.program.program)
    ? (seniorReturn(input.filingUnit, options.federalData, federalLines(input).adjustedGrossIncome)
        ?.additionalStandard ?? 0)
    : 0;
  return (
    number(
      group(group(p.params.schedules, "schedules")[input.filingUnit.filingStatus], "schedule"),
      "standard-deduction",
      "USD/year",
    ) + additional
  );
}

/** This is an uncapped payment fact, never reconstructed from a liability or the capped SALT line. */
export const electedTax = ({ options }: BaseRuleContext) =>
  finiteAmount(options.itemizedIncomeOrSalesTax ?? 0, "itemizedIncomeOrSalesTax");

export const localIncomeTax = ({ options }: BaseRuleContext) =>
  Math.round(finiteAmount(options.localIncomeTaxPaid ?? 0, "localIncomeTaxPaid"));

/** Half up for nonnegative integer form entries, retaining a scaled ratio as an integer. */
export function roundedRatio(numerator: number, denominator: number, multiplier = 1) {
  const dividend = BigInt(numerator) * BigInt(multiplier);
  const divisor = BigInt(denominator);
  const quotient = dividend / divisor;
  return Number(quotient + ((dividend % divisor) * 2n >= divisor ? 1n : 0n));
}

/** Pub. 526 Worksheet 2, lines 12–13: cash ceiling; Pub. 505 Worksheet 2-5, lines 3–6: gift floor. */
export function cashGiftDeduction(gifts: number, agi: number, ceilingRate: number, floorRate: number) {
  return excess(Math.min(Math.round(gifts), Math.round(agi * ceilingRate)), Math.round(agi * floorRate));
}

/** Reuse P5's supported categories, then enter the rounded Schedule A lines for state worksheets. */
export function scheduleA(context: BaseRuleContext, payment = electedTax(context)) {
  const p = federalParameters(context);
  const { input, options } = context;
  if (!options.federalData) throw new CoverageError("federalData", "Federal Schedule A parameters required");
  const federal = deductions(
    {
      country: "US",
      year: input.data.year,
      home: input.data.jurisdiction,
      residenceAndWork: "full-year-same-jurisdiction",
      employment: "ordinary-covered-private-sector",
      filingUnit: input.filingUnit,
      tenure: input.quantities.tenure,
      household: {
        annualMortgageInterest: amount(input.quantities.annualMortgageInterest, "mortgage"),
        annualCharitableGifts: amount(input.quantities.annualCharitableGifts, "gifts"),
        annualUnreimbursedMedical: amount(input.quantities.annualUnreimbursedMedical, "medical"),
      },
    },
    {
      elections: {
        federal: input.elections.federal === "standard" ? "itemized-income-tax" : input.elections.federal,
        state: input.elections.state,
      },
      estimatedStateLocalIncomeTaxPaid: {
        status: "complete",
        value: {
          value: payment,
          unit: "USD/year",
          estimated: true,
          method: "preliminary-liabilities-federal-subtraction-disabled",
          evidence: [],
        },
      },
      eligibleGeneralSalesTax: {
        status: "available",
        value: payment,
        unit: "USD/year",
        origin: "User-entered",
        estimated: false,
      },
      deductibleRealPropertyTax: input.jurisdictionInputs.annualOwnerTax,
    },
    federalLines(input).adjustedGrossIncome,
    options.federalData,
    input.filingUnit.filingStatus,
    input.workers,
  );
  const agi = Math.round(federalLines(input).adjustedGrossIncome);
  const salt = group(p.salt, "salt");
  // SALT worksheet lines 6–9: round the phase-down entry before subtracting it from the maximum.
  const saltCap = Math.max(
    number(salt, "minimum-cap", "USD/year"),
    number(salt, "maximum-deduction", "USD/year") -
      Math.round(
        excess(agi, number(salt, "magi-phase-down-start", "USD/year")) * number(salt, "phase-down-rate", "fraction"),
      ),
  );
  const allowedSalt = Math.min(
    saltCap,
    Math.round(payment) + Math.round(amount(input.jurisdictionInputs.annualOwnerTax, "propertyTax")),
  );
  const medicalDeduction = excess(
    Math.round(medicalExpenses(input)),
    Math.round(agi * number(group(p.medical, "medical"), "agi-floor-rate", "fraction")),
  );
  const charity = group(p.charity, "charity");
  const charityDeduction = cashGiftDeduction(
    amount(input.quantities.annualCharitableGifts, "gifts"),
    agi,
    number(charity, "cash-agi-ceiling-rate", "fraction"),
    number(charity, "itemized-agi-floor-rate", "fraction"),
  );
  const mortgageDeduction = Math.round(federal.mortgageDeduction);
  const itemizedBeforeLimitation =
    allowedSalt + medicalDeduction + charityDeduction + mortgageDeduction + (context.repaymentItemization ?? 0);
  const section68Reduction = section68(context, itemizedBeforeLimitation);
  return {
    ...federal,
    saltCap,
    allowedSalt,
    medicalDeduction,
    charityDeduction,
    mortgageDeduction,
    itemizedBeforeLimitation,
    section68Reduction,
    deduction: itemizedBeforeLimitation - section68Reduction,
  };
}

export function section68(context: BaseRuleContext, total: number) {
  const p = group(federalParameters(context)["high-income-limitation"], "high-income-limitation");
  return Math.round(
    (Math.min(
      total,
      excess(
        Math.round(federalLines(context.input).adjustedGrossIncome),
        byStatus(p, "taxable-income-threshold", context.input.filingUnit.filingStatus),
      ),
    ) *
      number(p, "numerator", "count")) /
      positive(p, "denominator", "count"),
  );
}

/** Form 40 and OR-17 round the federal dollar lines, then the tax-removal ratio, then the removed tax. */
export function itemizedAfterTaxRemoval(
  federal: Pick<ReturnType<typeof scheduleA>, "itemizedBeforeLimitation" | "deduction">,
  taxBeforeLimitation: number,
  ratioPlaces: number,
) {
  const before = Math.round(federal.itemizedBeforeLimitation);
  const allowed = Math.round(federal.deduction);
  const scale = 10 ** ratioPlaces;
  const ratio = before > 0 ? Math.min(scale, roundedRatio(allowed, before, scale)) : scale;
  return excess(allowed, roundedRatio(Math.round(taxBeforeLimitation), scale, ratio));
}

export function incomeTaxAddback(context: BaseRuleContext, deductibleLocalTax = 0) {
  const { input } = context;
  if (input.elections.federal !== "itemized-income-tax") return 0;
  const lines = federalLines(input);
  return Math.min(
    excess(
      Math.round(lines.allowedSalt),
      Math.round(amount(input.jurisdictionInputs.annualOwnerTax, "propertyTax")) + deductibleLocalTax,
    ),
    excess(Math.round(lines.deduction), standard(context)),
  );
}
