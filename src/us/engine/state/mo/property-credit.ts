import materiality from "../../../../../data/us/materiality.json" with { type: "json" };
import type { UsScenario } from "../../../contracts/household.ts";
import type { JurisdictionInputs } from "../../../contracts/stages.ts";
import type { Fields, Program } from "../../federal/parameters.ts";
import { amount, CoverageError, number } from "../../federal/parameters.ts";
import { benefitStatements } from "../../federal/seniors.ts";
import { decimalSum } from "../../wage-arithmetic.ts";
import { rent } from "../credits/regions/mw/housing.ts";
import type { CreditComponentDefinition } from "../credits/types.ts";
import { moMinBox5 } from "./retirement.ts";

// Below the zero-percent income band, each dollar of county relief reduces the state refund by the same dollar.
// Gross receipts below the unmarried base also leave no federal income tax to change through Schedule A.
export function moBillFullyRefundable(scenario: UsScenario, inputs: JurisdictionInputs, program: Program) {
  const bill = inputs.annualOwnerTax;
  if (
    scenario.tenure !== "owner" ||
    bill.status !== "available" ||
    bill.origin !== "User-entered" ||
    bill.value > number(program.params, "owner-maximum", "USD/year")
  )
    return false;
  const adults = scenario.filingUnit.adults;
  const gross = adults.reduce(
    (sum, a) =>
      sum +
      a.grossAnnualWages +
      (a.annualQualifyingPension ?? 0) +
      (a.socialSecurityBenefits?.gross ?? 0) +
      (a.railroadEquivalentBenefits?.gross ?? 0),
    0,
  );
  return (
    adults.some(a => a.age >= number(program.params, "senior-age", "years")) &&
    gross <= number(program.params, "minimum-base-income", "USD/year")
  );
}

function propertyAward(income: number, paid: number, maximum: number, limit: number, params: Fields) {
  const base = number(params, "minimum-base-income", "USD/year");
  let credit = paid;
  if (income > limit) return 0;
  if (income > base && paid > 0) {
    const step = number(params, "income-step", "USD/year");
    const bracket = Math.ceil((income - base) / step);
    const midpoint = base + (bracket - 0.5) * step + 0.5;
    const width = number(params, "property-tax-step", "USD/year");
    const lower = Math.floor((paid - 1) / width) * width + 1;
    const taxMidpoint = (lower + Math.min(maximum, lower + width - 1)) / 2;
    const rate = Math.min(
      number(params, "maximum-income-rate", "fraction"),
      bracket * number(params, "income-rate-step", "fraction"),
    );
    credit = Math.max(0, Math.round(taxMidpoint - midpoint * rate));
  }
  return credit;
}

export const missouriPropertyCredit: CreditComponentDefinition = {
  order: 120,
  scope: "filing-unit",
  calculate({ input, federalData }, { params }) {
    const { adults, filingStatus } = input.filingUnit;
    const facts = input.jurisdictionInputs;
    const owner = input.quantities.tenure === "owner";
    const joint = filingStatus === "married-filing-jointly";
    const agi = input.base.returnLines.combinedAdjustedGrossIncome ?? input.base.adjustedGrossIncome;
    const senior = adults.some(a => a.age >= number(params, "senior-age", "years"));
    if (!senior && facts.moPtcEligible === false) return { amount: 0 };
    // MO-PTS restores line 6a less 6b and the full Tier 1 equivalent benefit.
    // Military and railroad pensions were subtracted in MO-A Part 1.
    let otherIncome = agi;
    let missingBenefit = false;
    let possibleExcessRepayment = false;
    let reported = 0;
    let assumed = 0;
    for (const a of adults) {
      otherIncome += (facts.moPensions?.[a.id]?.railroad ?? 0) + (facts.moPensions?.[a.id]?.military ?? 0);
      otherIncome += a.railroadEquivalentBenefits?.taxable ?? 0;
      for (const b of [a.socialSecurityBenefits, a.railroadEquivalentBenefits]) {
        if (!b) continue;
        if (b.nontaxable === undefined) {
          missingBenefit = true;
          possibleExcessRepayment ||= !b.taxable;
          assumed += b.gross - b.taxable;
        } else reported += b.nontaxable;
      }
    }
    const exemption = joint
      ? number(params, owner ? "joint-full-year-owner-income-exemption" : "joint-other-income-exemption", "USD/year")
      : 0;
    const income = Math.round(facts.moPtcHouseholdIncome ?? otherIncome + Math.max(0, reported + assumed)) - exemption;
    const unknown = facts.moPtcHouseholdIncome === undefined && missingBenefit;
    let minNontaxable = possibleExcessRepayment ? 0 : Math.max(0, reported);
    if (unknown) {
      const statements = benefitStatements(input.filingUnit);
      const totalTaxable = statements.length ? decimalSum(...statements.map(b => b.taxable)) : 0;
      const federalAgi = (input.federal.pass === "final" ? input.federal.lines : input.federal.linesBeforeIncomeTaxSalt)
        .adjustedGrossIncome;
      const minBox5 = moMinBox5(input.filingUnit, federalData, federalAgi);
      const pub915MinNontaxable = Math.max(0, decimalSum(minBox5, -totalTaxable));
      minNontaxable = Math.min(Math.max(0, reported + assumed), Math.max(minNontaxable, pub915MinNontaxable));
    }
    const lowIncome = unknown ? Math.round(otherIncome + minNontaxable) - exemption : income;
    const limit = number(
      params,
      `${joint ? "joint" : "single"}-${owner ? "owner" : "other"}-income-ceiling`,
      "USD/year",
    );
    if (lowIncome > limit) return { amount: 0 };
    const maximum = number(params, owner ? "owner-maximum" : "renter-maximum", "USD/year");
    const expense = owner
      ? amount(facts.annualOwnerTax, "annualOwnerTax")
      : rent(input) * number(params, "rent-equivalent-fraction", "fraction");
    const paid = Math.min(maximum, Math.round(expense));
    const credit = propertyAward(income, paid, maximum, limit, params);
    // Above the first chart midpoint the award only decreases. Include the transition
    // from actual expense to the midpoint when a missing statement crosses the base.
    const base = number(params, "minimum-base-income", "USD/year");
    const awards = [credit, propertyAward(lowIncome, paid, maximum, limit, params)];
    if (lowIncome <= base && base < income) awards.push(propertyAward(base + 1, paid, maximum, limit, params));
    if (!senior && facts.moPtcEligible === undefined) awards.push(0);
    if (facts.moPtcAwardBound === "low") return { amount: Math.min(...awards) };
    if (facts.moPtcAwardBound === "high") return { amount: Math.max(...awards) };
    if (!senior && facts.moPtcEligible === undefined) {
      if (Math.max(...awards) > materiality.annualTaxUsd)
        throw new CoverageError(
          "moPtcEligible",
          "MO-PTS needs qualifying disability, veteran or surviving-spouse benefits during the claim year (#794)",
        );
      return { amount: 0 };
    }
    if (Math.max(...awards) - Math.min(...awards) > materiality.annualTaxUsd)
      throw new CoverageError("moPtcHouseholdIncome", "Enter net benefits after repayments for MO-PTS line 2 (#794)");
    return { amount: credit };
  },
};
