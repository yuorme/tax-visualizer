import { deductions } from "../../../../federal/deductions.ts";
import { program as federalProgram } from "../../../../federal/parameters.ts";
import {
  amount,
  byStatus,
  CoverageError,
  excess,
  federalLines,
  finiteAmount,
  group,
  number,
  positive,
  requireElection,
} from "../../shared.ts";
import type { BaseRuleContext } from "../../types.ts";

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
  return number(
    group(group(p.params.schedules, "schedules")[input.filingUnit.filingStatus], "schedule"),
    "standard-deduction",
    "USD/year",
  );
}

/** This is an uncapped payment fact, never reconstructed from a liability or the capped SALT line. */
export const electedTax = ({ options }: BaseRuleContext) =>
  finiteAmount(options.itemizedIncomeOrSalesTax ?? 0, "itemizedIncomeOrSalesTax");

/** Reuse P5 to construct Schedule A even when the actual federal election is standard. */
export function scheduleA(context: BaseRuleContext) {
  federalParameters(context);
  const { input, options } = context;
  if (!options.federalData) throw new CoverageError("federalData", "Federal Schedule A parameters required");
  return deductions(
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
          value: electedTax(context),
          unit: "USD/year",
          estimated: true,
          method: "preliminary-liabilities-federal-subtraction-disabled",
          evidence: [],
        },
      },
      eligibleGeneralSalesTax: {
        status: "available",
        value: electedTax(context),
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
}

export function section68(context: BaseRuleContext, total: number) {
  const p = group(federalParameters(context)["high-income-limitation"], "high-income-limitation");
  return (
    (Math.min(
      total,
      excess(
        federalLines(context.input).adjustedGrossIncome,
        byStatus(p, "taxable-income-threshold", context.input.filingUnit.filingStatus),
      ),
    ) *
      number(p, "numerator", "count")) /
    positive(p, "denominator", "count")
  );
}

/** Form 40 and OR-17 round the federal dollar lines, then the tax-removal ratio, then the removed tax. */
export function itemizedAfterTaxRemoval(
  federal: ReturnType<typeof scheduleA>,
  taxBeforeLimitation: number,
  ratioPlaces: number,
) {
  const before = Math.round(federal.itemizedBeforeLimitation);
  const allowed = Math.round(federal.deduction);
  const scale = 10 ** ratioPlaces;
  const ratio = before > 0 ? Math.min(1, Math.round((allowed / before) * scale) / scale) : 1;
  return excess(allowed, Math.round(Math.round(taxBeforeLimitation) * ratio));
}

/** The supported quantities contain no local/state breakdown: treat the supplied income payment as state tax. */
export function incomeTaxAddback(context: BaseRuleContext) {
  const { input } = context;
  if (input.elections.federal !== "itemized-income-tax") return 0;
  const lines = federalLines(input);
  return Math.min(
    excess(lines.allowedSalt, amount(input.jurisdictionInputs.annualOwnerTax, "propertyTax")),
    excess(lines.deduction, standard(context)),
  );
}
