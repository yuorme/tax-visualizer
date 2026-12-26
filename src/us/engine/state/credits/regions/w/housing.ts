import materiality from "../../../../../../../data/us/materiality.json" with { type: "json" };
import {
  attainedAge,
  federallyClaimable,
  outsideWorkingAgeCoverage,
  type UsScenario,
} from "../../../../../contracts/household.ts";
import type { StateBaseInput } from "../../../../../contracts/stages.ts";
import type { ResolvedInput } from "../../../../../contracts/values.ts";
import type { FederalData } from "../../../../../data/schema.ts";
import { calculateFederal } from "../../../../federal/index.ts";
import { covered, type Program } from "../../../../federal/parameters.ts";
import { benefitStatements, minimumBox5AtRate, taxableBenefitTotal } from "../../../../federal/seniors.ts";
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
import type { CreditInput, CreditRegistry, PropertyBillReliefInput } from "../../types.ts";
import {
  alreadyRelieved,
  arrayNumber,
  bandRate,
  confirmPitRcReceipts,
  ownerBill,
  payrollEvidence,
  pitRcIncome,
  roundedFederalAgi,
  stateEitcMatch,
  statewidePitRc,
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

// The deduction pass has the household's election inputs. A filed return fixes the federal lines.
type WyomingInput = PropertyBillReliefInput &
  Partial<Pick<CreditInput, "data" | "federal" | "federalCareSource">> & {
    scenario?: UsScenario;
    federalData?: FederalData;
    eligibleGeneralSalesTax?: ResolvedInput<"USD/year">;
    localIncomeTax?: number;
  };

function wyomingTaxSpread(input: WyomingInput, maximum: number, minimum: number) {
  const { scenario, federalData, eligibleGeneralSalesTax, quantities, jurisdictionInputs } = input;
  const range = quantities.spendingRange;
  const rate = jurisdictionInputs.combinedSalesPercent;
  const bill = jurisdictionInputs.annualOwnerTax;
  // Sales and net property tax both rise with net benefits. A mixed-ID applicant can also lose the whole refund.
  const sales = (cell: number) =>
    range && rate.status === "available" ? (cell / range.headingRate) * (rate.value / 100) : 0;
  const low = range ? sales(Math.min(...range.cells)) : 0;
  const high = range ? sales(Math.max(...range.cells)) : 0;
  const grossSpread = decimalSum(maximum, -minimum, high, -low);
  if (!scenario || !federalData || eligibleGeneralSalesTax?.status !== "available" || bill.status !== "available")
    return grossSpread;

  // Wyoming has no state income tax. Re-elect federal deductions at each endpoint, including any fixed sales override.
  const federalTax = (refund: number, salesTax: number) => {
    let best = Infinity;
    for (const federal of ["standard", "itemized-income-tax", "itemized-sales-tax"] as const) {
      const result = calculateFederal({
        scenario,
        data: federalData,
        workers: input.workers,
        filingUnit: input.filingUnit,
        candidate: {
          elections: { federal, state: "no-deduction" },
          eligibleGeneralSalesTax:
            range && eligibleGeneralSalesTax.origin === "Default"
              ? { ...eligibleGeneralSalesTax, value: salesTax }
              : eligibleGeneralSalesTax,
          deductibleRealPropertyTax: { ...bill, value: propertyTaxAfterRelief(bill.value, refund) },
          estimatedStateLocalIncomeTaxPaid: {
            status: "complete",
            value: {
              value: input.localIncomeTax ?? 0,
              unit: "USD/year",
              estimated: true,
              method: "preliminary-liabilities-federal-subtraction-disabled",
              evidence: [],
            },
          },
        },
      });
      if (result.status === "incomplete") return;
      best = Math.min(best, result.value.netIncomeTax);
    }
    return best;
  };
  const before = federalTax(maximum, low);
  const after = federalTax(minimum, high);
  return before === undefined || after === undefined ? grossSpread : Math.abs(decimalSum(grossSpread, after, -before));
}

// Line 18c before applying the county answer or the statewide projection.
function nmCountyRebate(input: Omit<HousingInput, "federal">, p: Program["params"]) {
  const { adults } = input.filingUnit;
  if (input.quantities.tenure !== "owner" || adults.every(federallyClaimable)) return 0;
  if (!adults.some(outsideWorkingAgeCoverage) && alreadyRelieved(input)) return 0;
  const rate = bandRate(p, "income-bands", pitRcIncome(input));
  if (!rate) return 0;
  return Math.min(number(p, "maximum-rebate", "USD/year"), roundProduct(Math.round(ownerBill(input)), rate));
}

/** Keep the county editable whenever a participating county would pay a rebate. */
export function nmCountyEligible(
  input: Pick<HousingInput, "filingUnit" | "quantities" | "jurisdictionInputs">,
  housing: CreditInput["data"]["housingCredits"],
) {
  const workers = input.quantities.workers;
  if (workers.status !== "complete" || housing.status !== "available") return false;
  const rule = housing.programs.find(
    p => p.id === "nm-county-low-income-property-rebate" && p.filingStatuses.includes(input.filingUnit.filingStatus),
  );
  if (!rule) return false;
  const rebate = covered(() => nmCountyRebate({ ...input, workers: workers.value }, rule.params));
  return rebate.status === "complete" && rebate.value > 0;
}

const nmPropertyRebate = propertyBillCredit(109, (input, { params: p, program }) => {
  const county = input.filingUnit.nmRebateCounty;
  if (county === false) return { amount: 0 };
  if (typeof county === "string") {
    const eligible = p["eligible-counties"];
    if (!Array.isArray(eligible) || !eligible.length)
      throw new CoverageError("eligible-counties", "Missing PIT-RC participating counties");
    if (!eligible.some(name => name === county)) return { amount: 0 };
  }
  const rebate = nmCountyRebate(input, p);
  if (!rebate) return { amount: 0 };
  // All participating counties use Table 3. Weight the rounded, capped line once, including in trials.
  const amount = county === undefined ? rebate * number(p, "population-weighted-eligibility", "fraction") : rebate;
  if (!input.jurisdictionInputs.nmPitRcTrial && amount > materiality.annualTaxUsd && !statewidePitRc(input, program))
    confirmPitRcReceipts(input.filingUnit);
  return { amount };
});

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
      roundedFederalAgi(input, input.jurisdictionInputs.visitorPropertyIncome ?? input.adjustedGrossIncome),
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
  "nm-county-low-income-property-rebate": nmPropertyRebate,
  "nm-county-low-income-property-rebate-v3": nmPropertyRebate,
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
    const income = roundedFederalAgi(
      input,
      input.jurisdictionInputs.visitorPropertyIncome ?? input.adjustedGrossIncome,
    );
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
  "wy-property-tax-refund": propertyBillCredit(120, (input: WyomingInput, { params: p }) => {
    if (input.quantities.tenure !== "owner" || alreadyRelieved(input)) return { amount: 0 };
    const adults = input.filingUnit.adults;
    if (!adults.some(a => a.eligibleSsn)) return { amount: 0 };
    const unit = input.filingUnit;
    const statements = benefitStatements(unit);
    const taxable = taxableBenefitTotal(unit);
    // Form 1040 total income includes at least filed AGI (e.g. interest) and the modeled taxable receipts.
    const filed = input.federal && federalLines({ federal: input.federal });
    const taxableIncome = Math.max(
      filed?.adjustedGrossIncome ?? input.adjustedGrossIncome,
      decimalSum(taxableWages(input), ...adults.map(a => a.annualQualifyingPension ?? 0), taxable),
    );
    // Pub. 915 nets both spouses before applying the statutory cap, including line 6b rounding.
    const missing = statements.some(b => b.nontaxable === undefined);
    const excess =
      unit.excessBenefitRepayment?.includedInPriorIncome ||
      filed?.additionalLines.excessBenefitRepayment ||
      filed?.additionalLines.claimOfRightDeduction;
    const assumed = excess
      ? 0
      : Math.max(0, decimalSum(...statements.map(b => b.nontaxable ?? decimalSum(b.gross, -b.taxable))));
    const known = statements.some(b => !b.taxable && b.nontaxable === undefined)
      ? 0
      : decimalSum(...statements.map(b => b.nontaxable ?? 0));
    const limits = input.data?.federalBenefitLimits;
    const net =
      missing && taxable && limits
        ? minimumBox5AtRate(taxable, decimalSum(taxable, assumed), number(limits, "upper-rate", "fraction"))
        : 0;
    const minimum = excess ? 0 : Math.max(0, known, decimalSum(net, -taxable));
    const floor = Math.round(decimalSum(taxableIncome, minimum));
    const evidence = payrollEvidence(input);
    const counties = rows(p["county-weights-and-limits"], "county-weights-and-limits").filter(
      county => floor <= number(county, "reduced-refund-income-through", "USD/year"),
    );
    if (!counties.length) return { amount: 0, evidence };
    const bill = ownerBill(input);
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
    const mixed = adults.some(a => !a.eligibleSsn);
    const amount = refund(Math.round(decimalSum(taxableIncome, assumed)));
    const uncertainApplicant = mixed && !input.jurisdictionInputs.visitorDefaults?.has("filingUnit.adults");
    const least = uncertainApplicant ? 0 : amount;
    // Household credits follow the deduction pass, which already priced the combined annual effect.
    if (
      maximum > least &&
      (!filed || input.federalCareSource !== "household") &&
      wyomingTaxSpread(input, maximum, least) > materiality.annualTaxUsd
    ) {
      if (uncertainApplicant)
        throw new CoverageError(
          "filingUnit.adults",
          "Wyoming requires the property refund applicant's SSN; the applicant is unidentified on this mixed-ID return",
        );
      throw new CoverageError("wy-property-tax-refund", "Missing net benefits can change the Wyoming refund (#724)");
    }
    const assumptions = [];
    if (mixed && maximum) assumptions.push("The eligible SSN holder applies for the Wyoming refund.");
    if (maximum !== amount) assumptions.push("Wyoming assumes no unreported benefit repayments.");
    return { amount, evidence, assumption: assumptions.join(" ") || undefined };
  }),
};
