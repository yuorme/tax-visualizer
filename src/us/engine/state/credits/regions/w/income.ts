import materiality from "../../../../../../../data/us/materiality.json" with { type: "json" };
import { federallyClaimable, outsideWorkingAgeCoverage } from "../../../../../contracts/household.ts";
import { missing, product } from "../../../../defaults/resolve.ts";
import type { Fields } from "../../../../federal/parameters.ts";
import { decimalProduct, decimalSum } from "../../../../wage-arithmetic.ts";
import { roundPercent, roundProduct, roundShare } from "../../../federal-deduction/rounding.ts";
import {
  amount,
  byStatus,
  CoverageError,
  claimedDependents,
  federalLines,
  group,
  number,
  positive,
  qualifyingChildren,
  resolvedEvidence,
  rows,
  section24Dependent,
} from "../../shared.ts";
import type { CreditInput, CreditRegistry } from "../../types.ts";
import {
  arrayNumber,
  childBand,
  confirmPitRcReceipts,
  datumArray,
  federalAgi,
  notionalEitc,
  ordinaryMatch,
  ownerBill,
  payrollEvidence,
  pitRcIncome,
  roundedSteppedCredit,
  statewidePitRc,
  taxableWages,
  wageCents,
} from "./common.ts";

export { section24Dependent };

// Domicile does not establish physical presence. Both forms list spouses separately.
export function hawaiiAdults(input: CreditInput, limit: number) {
  return input.filingUnit.adults.filter(a => {
    if (a.hiPresenceMonths !== undefined) return a.hiPresenceMonths > limit;
    if (input.jurisdictionInputs.westLaunchClaims) return true;
    throw new CoverageError(
      "hiAdultPresenceMonths",
      "Enter each adult’s months physically present in Hawaii for Schedule X and N-311 (#696)",
    );
  });
}

// Time elsewhere in Hawaii counts too. N-311 alone includes qualifying time before birth.
export function hawaiiPresent(
  input: CreditInput,
  d: CreditInput["filingUnit"]["dependents"][number],
  limit: number,
  newborn = false,
) {
  // Months in the same household can include a stay on the mainland.
  const months = d.hiPresenceMonths ?? (input.jurisdictionInputs.westLaunchClaims ? d.monthsInHome : undefined);
  if (months !== undefined && months > limit) return true;
  if (newborn) {
    if (d.hiGestationPresence !== undefined) return d.hiGestationPresence;
    if (!input.jurisdictionInputs.westLaunchClaims)
      throw new CoverageError(
        "hiGestationPresence",
        "Confirm Hawaii presence during pregnancy and after birth for N-311 (#696)",
      );
    return true;
  }
  if (months === undefined)
    throw new CoverageError(
      "hiPresenceMonths",
      "Enter months physically present in Hawaii, including other addresses (#696)",
    );
  return false;
}

export function hawaiiFoodRate(p: Fields, status: CreditInput["base"]["filingStatus"], agi: number) {
  // N-311 line 7 includes the final zero-award band, even when all three arrays are cut short together.
  const bands = number(p, "income-band-count", "count");
  const starts = datumArray(p, "income-band-from", bands);
  const key = status === "single" ? "single-per-qualified-person" : "joint-hoh-per-qualified-person";
  const income = Math.max(0, agi);
  const index = starts.findLastIndex((_v, i) => income >= arrayNumber(p, "income-band-from", i, "USD/year"));
  return arrayNumber(p, key, index, "USD/year", bands);
}

function exemptionCount(input: CreditInput): number {
  return input.filingUnit.adults.length + input.filingUnit.dependents.filter(section24Dependent).length;
}

export const incomeCredits: CreditRegistry = {
  "az-dependent-credit": {
    order: 10,
    scope: "filing-unit",
    calculate: ({ input }, { params: p }) => {
      const full = input.filingUnit.dependents
        .filter(section24Dependent)
        .reduce(
          (sum, d) =>
            sum +
            number(
              p,
              d.age < number(p, "child-age-under", "years") ? "per-young-dependent" : "per-other-dependent",
              "USD/year",
            ),
          0,
        );
      const steps = Math.ceil(
        Math.max(0, federalAgi(input) - byStatus(p, "phaseout-start", input.base.filingStatus)) /
          positive(p, "phaseout-step", "USD/year"),
      );
      return {
        amount: roundedSteppedCredit(full, steps, number(p, "fraction-of-original-reduced-per-step", "fraction")),
        evidence: payrollEvidence(input),
      };
    },
  },
  "az-family-income-credit": {
    order: 20,
    scope: "filing-unit",
    calculate: ({ input }, { params: p }) => {
      const limits = group(p["income-limits"], "income-limits");
      const status = input.base.filingStatus;
      const dependents = input.filingUnit.dependents.filter(section24Dependent).length;
      let limit: number;
      if (status === "single") limit = number(limits, status, "USD/year");
      else {
        const cap = number(group(p["dependent-count-cap"], "dependent-count-cap"), status, "count");
        limit = arrayNumber(limits, status, Math.min(dependents, cap), "USD/year", cap + 1);
      }
      return {
        evidence: payrollEvidence(input),
        amount:
          Math.round(input.base.adjustedGrossIncome) > limit
            ? 0
            : Math.min(
                number(p, status === "single" ? "cap-single" : "cap-joint-hoh", "USD/year"),
                (input.filingUnit.adults.length + dependents) * number(p, "per-household-person", "USD/year"),
              ),
      };
    },
  },
  "az-increased-excise-credit": {
    order: 100,
    scope: "filing-unit",
    calculate: ({ input }, { params: p }) => {
      if (!input.filingUnit.adults[0].eligibleSsn) return { amount: 0 };
      return {
        amount:
          federalAgi(input) > byStatus(p, "income-limit", input.base.filingStatus)
            ? 0
            : Math.min(
                number(p, "household-cap", "USD/year"),
                exemptionCount(input) * number(p, "per-person", "USD/year"),
              ),
        evidence: payrollEvidence(input),
      };
    },
  },
  "co-earned-income-credit": {
    order: 100,
    scope: "filing-unit",
    calculate: (environment, { params: p }) => {
      const eitc = notionalEitc(
        environment,
        environment.input.filingUnit.adults.every(a => a.eligibleSsn)
          ? number(p, "ordinary-childless-minimum-age", "years")
          : undefined,
      );
      return {
        amount: roundProduct(eitc.amount, number(p, "fraction-of-federal-eitc", "fraction")),
        evidence: eitc.evidence,
      };
    },
  },
  "co-child-credit": {
    order: 110,
    scope: "filing-unit",
    calculate: ({ input }, { params: p }) => ({
      amount: childBand(
        input,
        p,
        input.base.filingStatus === "married-filing-jointly" ? "joint-bands" : "single-and-hoh-bands",
        input.filingUnit.dependents.filter(
          d => d.childTaxCreditQualifyingChild && d.age < number(p, "child-age-under", "years"),
        ).length,
      ),
      evidence: payrollEvidence(input),
    }),
  },
  "hi-earned-income-credit": ordinaryMatch,
  "hi-refundable-food-excise": {
    order: 110,
    scope: "filing-unit",
    calculate: ({ input }, { params: p, program }) => {
      const updated = program === "hi-refundable-food-excise-v2";
      if (updated && input.filingUnit.adults.some(federallyClaimable)) return { amount: 0 };
      const rate = hawaiiFoodRate(p, input.base.filingStatus, federalAgi(input));
      const evidence = payrollEvidence(input);
      if (!rate) return { amount: 0, evidence };
      const limit = number(p, "presence-months-over", "months");
      const adults = updated ? hawaiiAdults(input, limit) : input.filingUnit.adults;
      const count =
        adults.length +
        claimedDependents(input).filter(d => {
          const newborn = d.age === number(p, "birth-year-age", "years");
          return updated ? hawaiiPresent(input, d, limit, newborn) : newborn || d.monthsInHome > limit;
        }).length;
      return { evidence, amount: count * rate };
    },
  },
  "id-food-credit": {
    order: 110,
    scope: "filing-unit",
    calculate: ({ input }, { params: p }) => ({ amount: exemptionCount(input) * number(p, "per-person", "USD/year") }),
  },
  "id-food-credit-v2": {
    order: 110,
    scope: "filing-unit",
    calculate: ({ input }, { params: p }) => {
      const { adults, dependents } = input.filingUnit;
      const personal = adults.some(outsideWorkingAgeCoverage) && !input.jurisdictionInputs.westLaunchClaims;
      const full = number(p, "eligible-months-assumed", "months");
      const personCredit = ({ idFoodMonths }: { idFoodMonths?: number }) => {
        if (personal && idFoodMonths === undefined)
          throw new CoverageError(
            "idFoodMonths",
            "Confirm Idaho food credit months without SNAP or incarceration (#794)",
          );
        return idFoodMonths === undefined || idFoodMonths === full
          ? number(p, "per-person", "USD/year")
          : decimalProduct(idFoodMonths, number(p, "per-month", "USD/month"));
      };
      return {
        amount: Math.round(decimalSum(...[...adults, ...dependents.filter(section24Dependent)].map(personCredit))),
      };
    },
  },
  "id-elder-family-v1": {
    order: 120,
    scope: "filing-unit",
    calculate: ({ input }, { params: p }) => {
      // Form 39R uses the relationship test, not federal income or credit eligibility.
      // Every relationship on the dependent roster is family. Neither filer is on it.
      const age = number(p, "minimum-aged-person-age", "years");
      const full = number(p, "full-year-months", "months");
      const limit = number(p, "maximum-members", "count");
      const months = input.filingUnit.dependents
        .filter(d => d.age >= age && !d.providedOverHalfOwnSupport && d.monthsInHome > 0)
        .map(d => d.monthsInHome)
        .sort((a, b) => b - a)
        .slice(0, limit);
      // At Idaho's flat rate even a fully usable §63-3022E deduction saves less
      // for every stay length (verified in p830). Elect §63-3025D only.
      const payments = months.map(m =>
        m === full
          ? number(p, "per-family-member", "USD/year")
          : decimalProduct(m, number(p, "monthly-proration", "USD/month")),
      );
      return { amount: Math.round(decimalSum(...payments)) };
    },
  },
  "mt-earned-income-credit": ordinaryMatch,
  "nm-working-families-credit": {
    order: 100,
    scope: "filing-unit",
    calculate: (environment, { params: p }) => {
      const eitc = notionalEitc(environment, number(p, "minimum-childless-age", "years"));
      return {
        amount: roundProduct(eitc.amount, number(p, "fraction-of-federal-eitc", "fraction")),
        evidence: eitc.evidence,
      };
    },
  },
  "nm-child-income-credit": {
    order: 110,
    scope: "filing-unit",
    calculate: ({ input }, { params: p }) => ({
      // PIT-RC line 25 uses §152(c). An older qualifying child also has to meet the dependent support test.
      amount: childBand(
        input,
        p,
        "bands",
        input.filingUnit.dependents.filter(
          d => d.childTaxCreditQualifyingChild || (d.eitcQualifyingChild && d.otherDependentCreditEligible),
        ).length,
      ),
      evidence: payrollEvidence(input),
    }),
  },
  "nm-low-income-comprehensive-rebate": {
    order: 110,
    scope: "filing-unit",
    calculate: ({ input }, { params: p, program }) => {
      // PIT-RC Statement C and line 2a exclude the nonqualifying spouse only.
      const claimants = input.filingUnit.adults.filter(a => !federallyClaimable(a));
      if (!claimants.length) return { amount: 0 };
      const income = pitRcIncome(input);
      if (income > number(p, "modified-gross-income-limit", "USD/year")) return { amount: 0 };
      const row = rows(p.rows, "rows").find(
        r => income >= number(r, "from", "USD/year") && income <= number(r, "through", "USD/year"),
      );
      if (!row) throw new CoverageError("rows", "Missing modified gross income band within the rebate limit");
      const cap = number(p, "exemption-count-cap", "count");
      let count = claimants.length + input.filingUnit.dependents.filter(section24Dependent).length;
      if (p["extra-age-count"] && input.filingUnit.adults.some(outsideWorkingAgeCoverage)) {
        for (const a of claimants) {
          if (a.legallyBlind) count++;
          if (a.age >= number(p, "minimum-age", "years")) count += number(p, "extra-age-count", "count");
        }
      }
      const rebate = arrayNumber(row, "amounts", Math.min(count, cap) - 1, "USD/year", cap);
      // The personal schedule (v2) pays more than the tolerance in every line 14 band.
      // Additional receipts can eliminate that entire amount, even when section 4 pays nothing.
      if (
        !input.jurisdictionInputs.nmPitRcTrial &&
        rebate > materiality.annualTaxUsd &&
        !statewidePitRc(input, program)
      )
        confirmPitRcReceipts(input.filingUnit);
      return { amount: rebate };
    },
  },
  "or-personal-exemption-credit": {
    order: 10,
    scope: "filing-unit",
    calculate: ({ input }, { params: p }) => ({
      amount:
        federalAgi(input) > byStatus(p, "agi-maximum", input.base.filingStatus)
          ? 0
          : exemptionCount(input) * number(p, "per-person", "USD/year"),
      evidence: payrollEvidence(input),
    }),
  },
  "or-earned-income-credit": {
    order: 100,
    scope: "filing-unit",
    calculate: (environment, { params: p }) => {
      const eitc = notionalEitc(environment);
      const youngDependent = claimedDependents(environment.input).some(
        d => d.age < number(p, "young-dependent-age-under", "years"),
      );
      const rate = youngDependent ? "youngest-dependent-under3-fraction" : "ordinary-federal-eitc-fraction";
      return {
        amount: roundProduct(eitc.amount, number(p, rate, "fraction")),
        evidence: eitc.evidence,
      };
    },
  },
  "or-kids-credit": {
    order: 110,
    scope: "filing-unit",
    calculate: ({ input }, { params: p }) => {
      const count = Math.min(
        number(p, "maximum-children", "count"),
        qualifyingChildren(input).filter(
          d => !d.providedOverHalfOwnSupport && d.age <= number(p, "maximum-age", "years"),
        ).length,
      );
      // OR-40 line 15 includes the separately supplied federal-tax subtraction.
      const income = Math.round(input.base.adjustedGrossIncome) - Math.round(input.base.federalTaxSubtraction);
      const reductionPercent = Math.min(
        100,
        roundPercent(
          Math.max(0, income - number(p, "full-credit-income-through", "USD/year")),
          positive(p, "phaseout-width", "USD/year"),
        ),
      );
      const full = count * number(p, "per-child", "USD/year");
      // Line 10 carries line 9's cents through subtraction. Round the resulting credit for OR-40 line 38.
      return { amount: roundShare(full, 100 - reductionPercent, 100), evidence: payrollEvidence(input) };
    },
  },
  "ut-taxpayer-credit": {
    order: 10,
    scope: "filing-unit",
    calculate: ({ input }, { params: p, program }) => {
      const federal = federalLines(input);
      // P5 combines 1040 line 12 with the separate nonitemizer cash-gift deduction.
      const standard = input.elections.federal === "standard";
      let deduction = Math.round(federal.deduction - (standard ? (federal.additionalLines.charityDeduction ?? 0) : 0));
      if (standard && program === "ut-taxpayer-credit")
        deduction = byStatus(p, "standard-deduction", input.base.filingStatus);
      // Model the federal whole-dollar reporting election on each Schedule A line carried to TC-40 line 12.
      const salt = input.elections.federal === "itemized-income-tax" ? Math.round(federal.allowedSalt) : 0;
      const incomeTax =
        salt > 0 && input.quantities.tenure === "owner" ? Math.max(0, salt - Math.round(ownerBill(input))) : salt;
      const dependents = input.filingUnit.dependents.filter(section24Dependent);
      const count = dependents.reduce(
        (sum, d) =>
          sum +
          (d.age === number(p, "newborn-age-at-year-end", "years")
            ? number(p, "birth-year-dependent-multiplier", "multiplier")
            : 1),
        0,
      );
      const initial = roundProduct(
        Math.max(0, deduction + count * number(p, "dependent-exemption", "USD/year") - incomeTax),
        number(p, "credit-rate", "fraction"),
      );
      const reduction = roundProduct(
        Math.max(0, Math.round(input.base.taxableIncome) - byStatus(p, "phaseout-start", input.base.filingStatus)),
        number(p, "phaseout-rate", "fraction"),
      );
      return { amount: Math.max(0, initial - reduction), evidence: payrollEvidence(input) };
    },
  },
  "ut-earned-income-credit": {
    ...ordinaryMatch,
    order: 20,
    calculate: (environment, program) => {
      const match = ordinaryMatch.calculate(environment, program);
      return { ...match, amount: Math.min(taxableWages(environment.input), match.amount) };
    },
  },
  "ut-child-credit": {
    order: 30,
    scope: "filing-unit",
    calculate: ({ input }, { params: p }) => ({
      evidence: payrollEvidence(input),
      amount: Math.max(
        0,
        input.filingUnit.dependents.filter(d => section24Dependent(d) && d.age <= number(p, "maximum-age", "years"))
          .length *
          number(p, "per-child", "USD/year") -
          roundProduct(
            Math.max(0, federalAgi(input) - byStatus(p, "phaseout-start", input.base.filingStatus)),
            number(p, "phaseout-rate", "fraction"),
          ),
      ),
    }),
  },
  "ut-at-home-parent": {
    order: 40,
    scope: "filing-unit",
    calculate: ({ input }, { params: p }) => ({
      evidence: payrollEvidence(input),
      amount:
        federalAgi(input) <= number(p, "household-agi-limit", "USD/year") &&
        input.workers.some(w => wageCents(w) / 100 <= number(p, "parent-earned-income-limit", "USD/year"))
          ? claimedDependents(input).filter(
              d =>
                d.age === number(p, "infant-age-at-year-end", "years") &&
                ["child", "stepchild", "foster-child"].includes(d.relationship),
            ).length * number(p, "per-child", "USD/year")
          : 0,
    }),
  },
  "wa-working-families-credit": {
    order: 100,
    scope: "filing-unit",
    calculate: (environment, { params: p }) => {
      const { input } = environment;
      const eitc = notionalEitc(environment);
      if (eitc.amount <= 0) return eitc;
      const ceilingKey =
        input.base.filingStatus === "married-filing-jointly"
          ? "federal-income-ceiling-joint"
          : "federal-income-ceiling-single-hoh";
      const cap = number(p, "qualifying-child-count-cap", "count");
      const children = Math.min(qualifyingChildren(input).length, cap);
      const ceiling = arrayNumber(p, ceilingKey, children, "USD/year", cap + 1);
      const earned = Math.round(taxableWages(input));
      if (Math.max(earned, federalAgi(input)) >= ceiling) return { amount: 0, evidence: eitc.evidence };
      // WAC 458-20-285(1)(e), (6). Either spouse's purchase can satisfy the payment condition.
      const range = input.quantities.spendingRange;
      const purchases =
        range?.cells.includes(0) && range.cells.some(cell => cell > 0)
          ? missing("USD/year", "Enter annual taxable spending to establish a Washington taxable purchase (#788)")
          : (range?.noRepayments ?? input.quantities.annualTaxableSpending);
      const salesTax = product(
        [purchases, input.jurisdictionInputs.combinedSalesPercent],
        "USD/year",
        1 / 100,
        "Washington sales or use tax on household taxable purchases.",
      );
      const evidence = [...(eitc.evidence ?? []), ...resolvedEvidence(salesTax)];
      if (amount(salesTax, "wa-working-families-credit.salesTaxPaid") === 0) return { amount: 0, evidence };
      const maximum = arrayNumber(p, "maximum-by-eitc-children", children, "USD/year", cap + 1);
      const reduction = roundProduct(
        Math.max(0, earned - ceiling + arrayNumber(p, "phaseout-width-by-children", children, "USD/year", cap + 1)),
        arrayNumber(p, "phaseout-rate-by-children", children, "fraction", cap + 1),
      );
      return {
        amount: Math.max(number(p, "minimum-positive-refund", "USD/year"), maximum - reduction),
        evidence,
      };
    },
  },
};
