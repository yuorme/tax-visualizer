import materiality from "../../../../../../../data/us/materiality.json" with { type: "json" };
import { attainedAge, federallyClaimable, outsideWorkingAgeCoverage } from "../../../../../contracts/household.ts";
import type { StateBaseInput } from "../../../../../contracts/stages.ts";
import type { Program } from "../../../../federal/parameters.ts";
import { benefitStatements } from "../../../../federal/seniors.ts";
import { decimalSum } from "../../../../wage-arithmetic.ts";
import { roundProduct } from "../../../federal-deduction/rounding.ts";
import {
  amount,
  CoverageError,
  federalLines,
  itemizationCredit,
  number,
  propertyBillCredit,
  propertyTaxAfterRelief,
  requiredCredit,
  rows,
} from "../../shared.ts";
import type { CreditInput, CreditRegistry } from "../../types.ts";
import {
  alreadyRelieved,
  arrayNumber,
  bandRate,
  ownerBill,
  payrollEvidence,
  pitRcIncome,
  roundedFederalAgi,
  stateEitcMatch,
  taxableWages,
  zeroPropertyBase,
} from "./common.ts";
import { hawaiiAdults, hawaiiPresent, section24Dependent } from "./income.ts";
import { ptapBenefit } from "./ptap.ts";

type HousingInput = Pick<CreditInput, "filingUnit" | "workers" | "federal" | "quantities" | "jurisdictionInputs">;

const montana2026 = "mt-elderly-homeowner-renter-v2";

function montanaElderlyCredit(
  input: HousingInput,
  program: Program,
  earnedCredit: () => number,
  netOwnerBill: () => number,
) {
  const p = program.params;
  const filedReceipts = program.program === montana2026;
  if (!input.filingUnit.adults.some(a => a.age >= number(p, "minimum-age", "years"))) return { amount: 0 };
  const f = federalLines(input);
  // An unknown prior receipt can only decrease the 2EC award. Price the upper bound first.
  const receipts =
    input.jurisdictionInputs.mtRefundsReceived ??
    (filedReceipts ? 0 : f.earnedIncomeCredit + f.additionalChildTaxCredit + f.otherRefundableCredits + earnedCredit());
  const income =
    Math.round(taxableWages(input)) +
    Math.round(input.filingUnit.adults.reduce((sum, a) => sum + (a.annualQualifyingPension ?? 0), 0)) +
    Math.round(
      input.filingUnit.adults.reduce(
        (sum, a) => sum + (a.socialSecurityBenefits?.gross ?? 0) + (a.railroadEquivalentBenefits?.gross ?? 0),
        0,
      ),
    ) +
    receipts;
  const evidence = payrollEvidence(input);
  if (income >= number(p, "gross-household-income-limit-exclusive", "USD/year")) return { amount: 0, evidence };
  const net = Math.max(0, Math.round(income) - number(p, "income-exclusion", "USD/year"));
  const reduction = roundProduct(
    net,
    bandRate(p, "income-reduction-bands", net, number(p, "income-reduction-top-rate", "fraction")),
  );
  let tax: number;
  if (input.quantities.tenure === "renter") {
    const rent = input.jurisdictionInputs.annualQualifyingRent;
    if (rent.status === "available" && rent.value === 0) return { amount: 0, evidence };
    if (
      amount(input.quantities.qualifyingRentMonths, "quantities.qualifyingRentMonths") <
      number(p, "minimum-housing-months", "months")
    )
      return { amount: 0, evidence };
    tax = roundProduct(
      Math.round(amount(rent, "jurisdictionInputs.annualQualifyingRent")),
      number(p, "rent-equivalent-fraction", "fraction"),
    );
  } else tax = Math.round(Math.max(0, netOwnerBill()));
  const maximum = number(p, "maximum-credit", "USD/year");
  const excess = Math.max(0, tax - reduction);
  const multiplier = bandRate(p, "credit-multiplier-bands", Math.round(income));
  // MCA 15-30-2340(5) applies the multiplier before the final cap in (6).
  // The archived 2025 form applied its cap on line 28 before multiplication on line 30.
  const award = filedReceipts
    ? Math.min(maximum, roundProduct(excess, multiplier))
    : roundProduct(Math.min(maximum, excess), multiplier);
  if (input.jurisdictionInputs.mtRefundsReceived === undefined && filedReceipts && award > materiality.annualTaxUsd)
    throw new CoverageError(
      "mtRefundsReceived",
      "Schedule 2EC needs actual refundable credit receipts and qualifying housing expenses (#794)",
    );
  return { amount: Math.min(award, input.jurisdictionInputs.mtMaximum2ec ?? award), evidence };
}

/** Schedule I line 5 uses the property expense underlying a positive 2EC award, limited to federal SALT. */
export function montanaPropertyExpenseAddback(input: StateBaseInput): number {
  if (input.quantities.tenure !== "owner" || input.elections.federal === "standard") return 0;
  const federal = federalLines(input);
  if (!federal.allowedSalt) return 0;
  const status = input.filingUnit.filingStatus;
  const credit =
    itemizationCredit(input.data.housingCredits, montana2026, status) ??
    itemizationCredit(input.data.housingCredits, "mt-elderly-homeowner-renter-credit", status);
  if (!credit) return 0;
  const earnedCredit = () => {
    const eitc = itemizationCredit(input.data.incomeTax.credits, "mt-earned-income-credit", status);
    if (!eitc) throw new CoverageError("mt-earned-income-credit", "Missing Schedule 2EC household income");
    return stateEitcMatch(federal.earnedIncomeCredit, eitc.params);
  };
  // The state deduction pass already receives the bill after PTAP.
  const award = montanaElderlyCredit(input, credit, earnedCredit, () => ownerBill(input));
  return award.amount > 0 ? Math.round(Math.min(ownerBill(input), federal.allowedSalt)) : 0;
}

export const housingCredits: CreditRegistry = {
  "hi-low-income-renter-credit": {
    order: 120,
    scope: "filing-unit",
    calculate: ({ input }, { params: p, program }) => {
      const updated = program === "hi-low-income-renter-credit-v2";
      const owner = input.quantities.tenure === "owner";
      if (updated ? input.filingUnit.adults.some(federallyClaimable) : owner) return { amount: 0 };
      const evidence = payrollEvidence(input);
      if (Math.round(input.base.adjustedGrossIncome) >= number(p, "agi-limit-exclusive", "USD/year"))
        return { amount: 0, evidence };
      const months = input.quantities.qualifyingRentMonths;
      if (updated && months.status === "available" && !months.value) return { amount: 0, evidence };
      const limit = number(p, "presence-months-over", "months");
      // Schedule X line 2 stops the claim before rent or dependent details are needed.
      if (
        updated &&
        input.filingUnit.adults.every(a => a.hiPresenceMonths !== undefined && a.hiPresenceMonths <= limit)
      )
        return { amount: 0, evidence };
      if (updated && input.quantities.rentBasis === "acs-gross-rent-proxy") {
        if (
          !input.jurisdictionInputs.westLaunchClaims ||
          (months.status === "available" && months.origin === "User-entered")
        )
          throw new CoverageError(
            "monthlyQualifyingRent",
            "Enter net Schedule X rent for fully taxable units, including before buying a home (#794)",
          );
        if (owner) return { amount: 0, evidence };
      }
      const rent = Math.round(
        amount(input.jurisdictionInputs.annualQualifyingRent, "jurisdictionInputs.annualQualifyingRent"),
      );
      if (rent <= number(p, "rent-minimum-exclusive", "USD/year")) return { amount: 0, evidence };
      const adults = updated ? hawaiiAdults(input, limit) : input.filingUnit.adults;
      const count =
        adults.length +
        input.filingUnit.dependents.filter(
          d => section24Dependent(d) && (updated ? hawaiiPresent(input, d, limit) : d.monthsInHome > limit),
        ).length +
        adults.filter(a => (updated ? attainedAge(a) : a.age) >= number(p, "extra-exemption-age-from", "years")).length;
      return { amount: count * number(p, "per-qualified-person", "USD/year"), evidence };
    },
  },
  "mt-property-tax-assistance": propertyBillCredit(5, (input, { params: p }) => {
    if (input.quantities.tenure !== "owner" || alreadyRelieved(input)) return { amount: 0 };
    const rate = bandRate(
      p,
      input.filingStatus === "single" ? "single-income-bands" : "joint-hoh-income-bands",
      roundedFederalAgi(input, input.adjustedGrossIncome),
    );
    const evidence = payrollEvidence(input);
    if (!rate || zeroPropertyBase(input)) return { amount: 0, evidence };
    const value = amount(input.quantities.homeValue, "quantities.homeValue");
    return { amount: ptapBenefit(value, ownerBill(input), rate, p), evidence };
  }),
  "mt-elderly-homeowner-renter-credit": {
    order: 120,
    scope: "filing-unit",
    calculate: ({ input, applied }, program) =>
      montanaElderlyCredit(
        input,
        program,
        () => requiredCredit(applied, "mt-earned-income-credit"),
        () => propertyTaxAfterRelief(ownerBill(input), requiredCredit(applied, "mt-property-tax-assistance")),
      ),
  },
  "nm-county-low-income-property-rebate": propertyBillCredit(120, (input, { params: p }) => {
    if (input.quantities.tenure !== "owner") return { amount: 0 };
    const senior = input.filingUnit.adults.some(outsideWorkingAgeCoverage);
    if (!senior && alreadyRelieved(input)) return { amount: 0 };
    const rate = bandRate(p, "income-bands", pitRcIncome(input));
    if (!rate) return { amount: 0 };
    if (senior) {
      const eligible = input.filingUnit.nmRebateCounty;
      const maximum = Math.min(
        number(p, "maximum-rebate", "USD/year"),
        roundProduct(Math.round(ownerBill(input)), rate),
      );
      if (eligible === undefined && !input.jurisdictionInputs.westLaunchClaims && maximum > materiality.annualTaxUsd)
        throw new CoverageError("nmRebateCounty", "Identify the county for PIT-RC section 4 (#794)");
      return { amount: eligible ? maximum : 0 };
    }
    return {
      amount:
        Math.min(number(p, "maximum-rebate", "USD/year"), roundProduct(Math.round(ownerBill(input)), rate)) *
        number(p, "population-weighted-eligibility", "fraction"),
    };
  }),
  "wa-senior-property-exemption": propertyBillCredit(120, (input, { params: p }) => {
    if (
      input.quantities.tenure !== "owner" ||
      alreadyRelieved(input) ||
      !input.filingUnit.adults.some(
        a => a.age - number(p, "year-end-age-offset", "years") >= number(p, "minimum-age", "years"),
      )
    )
      return { amount: 0 };
    // Form 63-0036 starts with federal AGI; unrepresented additions/deductions are assumed absent.
    const income = roundedFederalAgi(input, input.adjustedGrossIncome);
    const evidence = payrollEvidence(input);
    const counties = rows(p["county-weights-and-limits"], "county-weights-and-limits").filter(
      county => income <= arrayNumber(county, "income-thresholds", 2, "USD/year"),
    );
    if (!counties.length || zeroPropertyBase(input)) return { amount: 0, evidence };
    const value = amount(input.quantities.homeValue, "quantities.homeValue");
    const bill = ownerBill(input);
    let total = 0;
    for (const county of counties) {
      const fullyExempt =
        county["local-fully-exempt-regular-rate"] === undefined
          ? 0
          : number(county, "local-fully-exempt-regular-rate", "fraction");
      let exemptValue = 0;
      if (income <= arrayNumber(county, "income-thresholds", 0, "USD/year"))
        exemptValue = Math.min(
          value,
          Math.max(
            number(p, "lowest-tier-minimum-exempt-value", "USD"),
            value * number(p, "lowest-tier-exempt-fraction", "fraction"),
          ),
        );
      else if (income <= arrayNumber(county, "income-thresholds", 1, "USD/year"))
        exemptValue = Math.min(
          value,
          number(p, "middle-tier-maximum-exempt-value", "USD"),
          Math.max(
            number(p, "middle-tier-minimum-exempt-value", "USD"),
            value * number(p, "middle-tier-exempt-fraction", "fraction"),
          ),
        );
      const exemptTax =
        value *
          (number(p, "state-part2-rate-proxy", "fraction") +
            number(county, "local-excess-rate", "fraction") +
            fullyExempt) +
        exemptValue *
          (number(p, "state-part1-rate-proxy", "fraction") +
            Math.max(0, number(county, "local-regular-rate", "fraction") - fullyExempt));
      total += Math.min(bill, exemptTax) * number(county, "weight", "fraction");
    }
    return { amount: total, evidence };
  }),
  "wy-property-tax-refund": propertyBillCredit(120, (input, { params: p }) => {
    if (input.quantities.tenure !== "owner" || alreadyRelieved(input)) return { amount: 0 };
    const adults = input.filingUnit.adults;
    if (!adults.some(a => a.eligibleSsn)) return { amount: 0 };
    // Pub. 915 nets both spouses' signed Box 5 amounts before Wyoming adds line 6a less 6b.
    const statements = benefitStatements(input.filingUnit);
    const taxableIncome = decimalSum(
      taxableWages(input),
      ...adults.map(a => a.annualQualifyingPension ?? 0),
      ...statements.map(b => b.taxable),
    );
    // An omitted zero-taxable statement could repay the entire joint nontaxable balance.
    const minimum = statements.some(b => b.taxable === 0 && b.nontaxable === undefined)
      ? 0
      : Math.max(0, decimalSum(...statements.map(b => b.nontaxable ?? 0)));
    const floor = Math.round(decimalSum(taxableIncome, minimum));
    const evidence = payrollEvidence(input);
    const counties = rows(p["county-weights-and-limits"], "county-weights-and-limits").filter(
      county => floor <= number(county, "reduced-refund-income-through", "USD/year"),
    );
    if (!counties.length) return { amount: 0, evidence };
    const bill = ownerBill(input);
    if (bill > 0 && adults.some(a => !a.eligibleSsn))
      throw new CoverageError(
        "filingUnit.adults",
        "Wyoming requires the property refund applicant's SSN; the applicant is unidentified on this mixed-ID return",
      );
    function refund(income: number) {
      let total = 0;
      for (const county of counties) {
        if (income > number(county, "reduced-refund-income-through", "USD/year")) continue;
        const multiplier =
          income <= number(county, "full-refund-income-through", "USD/year")
            ? 1
            : number(p, "upper-tier-multiplier", "fraction");
        total +=
          Math.min(bill * number(p, "fraction-of-bill", "fraction"), number(county, "refund-cap", "USD/year")) *
          multiplier *
          number(county, "weight", "fraction");
      }
      return Math.min(bill, total);
    }
    const maximum = refund(floor);
    if (!statements.some(b => b.nontaxable === undefined)) return { amount: maximum, evidence };

    const assumed = Math.max(0, decimalSum(...statements.map(b => b.nontaxable ?? decimalSum(b.gross, -b.taxable))));
    const amount = refund(Math.round(decimalSum(taxableIncome, assumed)));
    if (maximum - amount > materiality.annualTaxUsd)
      throw new CoverageError("wy-property-tax-refund", "Missing net benefits can change the Wyoming refund (#724)");
    return {
      amount,
      evidence,
      assumption: "Wyoming assumes no repayments for benefits with an omitted nontaxable amount.",
    };
  }),
};
