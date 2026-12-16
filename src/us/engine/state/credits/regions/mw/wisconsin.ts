import { attainedAge } from "../../../../../contracts/household.ts";
import type { Fields } from "../../../../federal/parameters.ts";
import { benefitStatements, taxableBenefitTotal } from "../../../../federal/seniors.ts";
import { earnedIncomeCredit } from "../../../../federal/tables.ts";
import { decimalSum } from "../../../../wage-arithmetic.ts";
import { roundProduct } from "../../../federal-deduction/rounding.ts";
import { amount, byStatus, CoverageError, earnedIncome, federalLines, number, rows, truncate } from "../../shared.ts";
import type { CreditInput, CreditRegistry } from "../../types.ts";
import { afterTaxPremiums, childResidence, dependents, lesserEarnings } from "./helpers.ts";

/** Schedule H uses the qualifying bill for the year; Form 1 uses tax paid during the year. */
function housingPayment(input: CreditInput, assessment = false): number {
  if (!assessment && input.quantities.tenure === "owner" && input.jurisdictionInputs.wiPropertyTaxPaid !== undefined)
    return Math.round(input.jurisdictionInputs.wiPropertyTaxPaid);
  if (input.quantities.tenure === "owner")
    return Math.round(amount(input.jurisdictionInputs.annualOwnerTax, "jurisdictionInputs.annualOwnerTax"));
  if (input.quantities.housingSubsidyStatus === "subsidized" && input.quantities.rentBasis !== "actual-qualifying-rent")
    throw new CoverageError("jurisdictionInputs.annualQualifyingRent", "Rent certificate requires tenant-paid rent");
  return Math.round(amount(input.jurisdictionInputs.annualQualifyingRent, "jurisdictionInputs.annualQualifyingRent"));
}

/** Each printed interval has exactly one award. Check the entire table, including rows after the match. */
function tableAmount(params: Fields, key: string, value: number, aboveTable?: number): number {
  let end: number | undefined;
  let award: number | undefined;
  for (const row of rows(params[key], key)) {
    const from = number(row, "from", "USD/year");
    const through = number(row, "through-exclusive", "USD/year");
    if ((end !== undefined && from !== end) || through <= from)
      throw new CoverageError(key, "Expected consecutive, nonoverlapping credit table bands");
    if (from <= value && value < through) award = number(row, "amount", "USD/year");
    end = through;
  }
  if (award !== undefined) return award;
  if (aboveTable !== undefined && end !== undefined && value >= end) return aboveTable;
  throw new CoverageError(key, "No applicable credit table row");
}

function eligibleMedical(input: CreditInput, params: Fields, agi: number) {
  const premium = Math.round(afterTaxPremiums(input));
  const total = premium + Math.round(amount(input.quantities.annualUnreimbursedMedical, "annualUnreimbursedMedical"));
  const deductible = Math.max(0, total - roundProduct(agi, number(params, "medical-floor", "fraction")));
  if (!deductible || !premium) return deductible;
  const ratio = truncate(premium / total, number(params, "medical-ratio-decimals", "count"));
  return deductible - Math.min(roundProduct(deductible, ratio), premium, agi);
}

function limitedInterestAndGifts(input: CreditInput, params: Fields, agi: number, interest: number, gifts: number) {
  const eligible = interest + gifts;
  if (!eligible) return 0;
  const excess = agi - byStatus(params, "pease-agi-threshold", input.base.filingStatus);
  if (excess <= 0) return eligible;
  // Taxes share in the reduction but never enter the credit. Federal SALT can be capped or absent.
  const paid = input.base.returnLines.itemizedIncomeOrSalesTax;
  const federal = federalLines(input);
  let taxes: number;
  if (paid !== undefined) {
    if (!Number.isFinite(paid) || paid < 0) throw new CoverageError("itemizedIncomeOrSalesTax", "Invalid tax payment");
    const property = input.quantities.tenure === "owner" ? housingPayment(input) : 0;
    taxes = property + Math.round(paid);
  } else if (input.elections.federal !== "standard" && federal.allowedSalt < federal.additionalLines.saltCap) {
    // When the cap did not bind, the elected Schedule A total already includes real property tax.
    taxes = Math.round(federal.allowedSalt);
  } else {
    throw new CoverageError("itemizedIncomeOrSalesTax", "Wisconsin Schedule I needs uncapped income or sales tax paid");
  }
  const affected = eligible + taxes;
  const reduction = Math.min(
    roundProduct(affected, number(params, "pease-maximum-rate", "fraction")),
    roundProduct(excess, number(params, "pease-excess-rate", "fraction")),
  );
  const kept = truncate((affected - reduction) / affected, number(params, "pease-ratio-decimals", "count"));
  return roundProduct(interest, kept) + roundProduct(gifts, kept);
}

function separateHeat(input: CreditInput) {
  return (
    input.quantities.tenure === "renter" &&
    (input.filingUnit.wiRentIncludesHeat === false || input.jurisdictionInputs.wiSeparateHeat)
  );
}

export const wisconsinCredits: CreditRegistry = {
  "wi-blind-worker-transport-v1": {
    order: 19,
    scope: "filing-unit",
    calculate: ({ input }, { params }) => {
      const cap = number(params, "expense-cap-per-worker", "USD/year");
      const expenses = input.filingUnit.adults.reduce((sum, a) => {
        if (!a.legallyBlind || !a.grossAnnualWages) return sum;
        const paid = a.wiBlindTransport ?? (input.jurisdictionInputs.wiMaximumTransport ? cap : 0);
        return sum + Math.min(cap, paid);
      }, 0);
      return { amount: roundProduct(Math.round(expenses), number(params, "rate", "fraction")) };
    },
  },
  "wi-itemized-deduction-credit": {
    order: 10,
    scope: "filing-unit",
    calculate: ({ input }, { params }) => {
      // Form 1 line 3 precedes the Schedule SB premium subtraction.
      const agi = Math.round(federalLines(input).adjustedGrossIncome + input.base.additions);
      const medical = eligibleMedical(input, params, agi);
      const gifts = Math.min(
        Math.round(amount(input.quantities.annualCharitableGifts, "annualCharitableGifts")),
        roundProduct(agi, number(params, "charity-ceiling-rate", "fraction")),
      );
      const interest = Math.round(amount(input.quantities.annualMortgageInterest, "annualMortgageInterest"));
      if (medical + gifts + interest <= input.base.deduction) return { amount: 0 };
      const limited = limitedInterestAndGifts(input, params, agi, interest, gifts);
      return {
        amount: roundProduct(Math.max(0, medical + limited - input.base.deduction), number(params, "rate", "fraction")),
      };
    },
  },
  "wi-school-property-credit": {
    order: 20,
    scope: "filing-unit",
    calculate: ({ input }, { params }) => {
      const grossLaunch = input.quantities.tenure === "owner" && input.jurisdictionInputs.workingLaunchGrossBill;
      const launchRelief = grossLaunch ? number(params, "working-age-launch-gross-bill-relief", "USD/year") : 0;
      const launchDatum = grossLaunch ? params["working-age-launch-gross-bill-relief"] : undefined;
      const assumption =
        launchDatum &&
        typeof launchDatum === "object" &&
        "status" in launchDatum &&
        launchDatum.status === "available" &&
        launchDatum.evidence.derivation
          ? launchDatum.evidence.derivation
          : undefined;
      const rawPayment = housingPayment(input);
      const payment =
        grossLaunch && input.jurisdictionInputs.wiPropertyTaxPaid === undefined
          ? Math.max(0, Math.round(rawPayment - launchRelief))
          : rawPayment;
      if (!payment) return { amount: 0, ...(assumption && { assumption }) };
      // Column 2 of the school table uses the rent band midpoint, capped at the same maximum.
      if (separateHeat(input)) {
        const width = number(params, "rent-band", "USD/year");
        const middle = (Math.floor(payment / width) + 0.5) * width;
        const credit = roundProduct(
          middle * number(params, "rent-property-fraction-heat-excluded", "fraction"),
          number(params, "rate", "fraction"),
        );
        return {
          amount: Math.min(
            credit,
            number(
              params,
              input.base.filingStatus === "married-filing-separately" ? "separate-maximum" : "maximum",
              "USD/year",
            ),
          ),
          ...(assumption && { assumption }),
        };
      }
      const key = input.quantities.tenure === "renter" ? "renter-table" : "owner-table";
      const credit = tableAmount(params, key, payment, number(params, "maximum", "USD/year"));
      return {
        amount:
          input.base.filingStatus === "married-filing-separately"
            ? Math.min(credit, number(params, "separate-maximum", "USD/year"))
            : credit,
        ...(assumption && { assumption }),
      };
    },
  },
  "lesser-earner-credit": {
    order: 30,
    scope: "filing-unit",
    calculate: ({ input }, { params }) => {
      const cap = number(params, "maximum-eligible-earnings", "USD/year");
      const excess = input.base.returnLines.careWageAddition ?? 0;
      const lesser = lesserEarnings(input);
      const rate = number(params, "rate", "fraction");
      const maximum = number(params, "maximum", "USD/year");
      const award = (earnings: number) => Math.min(maximum, roundProduct(Math.min(earnings, cap), rate));
      const low = award(lesser);
      if (!excess || lesser >= cap) return { amount: low };
      const first = input.filingUnit.wiFirstSpouseCareWageAddition;
      if (first !== undefined && first <= excess) {
        const wages = input.workers.map(
          w =>
            Math.round(w.federalIncomeWages) + (w.workerId === input.filingUnit.adults[0].id ? first : excess - first),
        );
        return { amount: award(Math.min(...wages)) };
      }
      const gap = {
        path: "wiFirstSpouseCareWageAddition",
        reason:
          "Enter the first spouse's share of the Wisconsin wage addition for Schedule 2. https://github.com/yuorme/tax-visualizer/issues/692",
      };
      if (first !== undefined) throw new CoverageError(gap.path, gap.reason);
      // Allocate to the lower earner until wages meet, then split the remaining whole dollars evenly.
      const total = input.workers.reduce((sum, w) => sum + Math.round(w.federalIncomeWages), excess);
      const high = award(Math.min(lesser + excess, Math.floor(total / 2)));
      return low === high ? { amount: low } : { amount: low, unresolvedEntitlement: gap };
    },
  },
  "federal-eitc-match-by-children": {
    order: 100,
    scope: "filing-unit",
    calculate: ({ input, federalData }, { params }) => {
      if (input.base.filingStatus === "married-filing-separately") return { amount: 0 };
      const count = input.filingUnit.dependents.filter(d => d.eligibleSsn && d.eitcQualifyingChild).length;
      const tier = rows(params.rates, "rates").findLast(r => count >= number(r, "children", "count"));
      if (!tier) throw new CoverageError("rates", "Missing qualifying-child tier");
      const federal = federalLines(input);
      const addition = input.base.returnLines.careWageAddition ?? 0;
      let eitc = federal.earnedIncomeCredit;
      if (addition && count) {
        if (!federalData)
          throw new CoverageError(
            "federalData",
            "Schedule I Part III needs the federal EIC table. https://github.com/yuorme/tax-visualizer/issues/692",
          );
        eitc = earnedIncomeCredit(
          input.filingUnit,
          decimalSum(earnedIncome(input), addition),
          decimalSum(federal.adjustedGrossIncome, addition),
          federalData,
        );
      }
      return { amount: roundProduct(eitc, number(tier, "rate", "fraction")) };
    },
  },
  "wi-homestead-tables": {
    order: 120,
    scope: "filing-unit",
    calculate: ({ input }, { params }) => {
      const adults = input.filingUnit.adults;
      if (
        input.jurisdictionInputs.wiNoHomestead ||
        !adults.some(a => attainedAge(a) >= number(params, "minimum-age", "years")) ||
        (!adults.some(a => attainedAge(a) >= number(params, "unearned-eligibility-age", "years")) &&
          !input.filingUnit.wiHomesteadDisabled &&
          !input.jurisdictionInputs.wiDisabledClaim &&
          earnedIncome(input) <= 0)
      )
        return { amount: 0 };
      const residents = dependents(input).filter(d => childResidence(d, params)).length;
      const deferrals = input.workers.reduce((sum, w) => sum + w.traditional401kReduction, 0);
      // H lines 7–9 add back amounts removed on SB (except the insurance deduction),
      // and include the gross benefits not already present on Form 1040 line 6b.
      const repayment =
        input.filingUnit.wiPriorHomesteadRepayment ?? input.jurisdictionInputs.wiHomesteadRepaymentBound ?? 0;
      const restored = decimalSum(
        input.base.subtractions,
        -(input.base.returnLines.wiPremium ?? input.base.subtractions),
        ...benefitStatements(input.filingUnit).map(b => b.gross),
        -taxableBenefitTotal(input.filingUnit),
        input.filingUnit.wiAdditionalHomesteadIncome ?? 0,
      );
      // A negative line 9b is permitted. Only the combined household income has a zero floor.
      const income =
        repayment === "unbounded"
          ? 0
          : Math.max(
              0,
              Math.round(decimalSum(input.base.adjustedGrossIncome, deferrals, restored, -repayment)) -
                residents * number(params, "dependent-income-deduction", "USD/year"),
            );
      if (income >= number(params, "household-income-exclusive-maximum", "USD/year")) return { amount: 0 };
      if (input.quantities.tenure === "owner" && input.jurisdictionInputs.workingLaunchGrossBill)
        throw new CoverageError(
          "annualPropertyBill",
          "Enter the net Wisconsin assessment after assessor credits (#794)",
        );
      const payment = housingPayment(input, true);
      const tax =
        input.quantities.tenure === "owner"
          ? payment
          : roundProduct(
              payment,
              number(params, separateHeat(input) ? "rent-share-without-heat" : "rent-property-fraction", "fraction"),
            );
      const excess = Math.max(
        0,
        Math.min(tax, number(params, "maximum-eligible-property-tax", "USD/year")) -
          tableAmount(params, "table-a", income),
      );
      return { amount: Math.min(number(params, "maximum-credit", "USD/year"), tableAmount(params, "table-b", excess)) };
    },
  },
};
