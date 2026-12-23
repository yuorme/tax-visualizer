import type { Fields } from "../../../../federal/parameters.ts";
import { decimalProduct, decimalSum } from "../../../../wage-arithmetic.ts";
import { ohioExemptions, ohioFacts, ohioFederalUnit } from "../../../base/regions/mw/ohio.ts";
import { ohioTaxablePension } from "../../../base/regions/mw/ohio-local.ts";
import { ohioCarryQuestion, ohioHistoryQuestion } from "../../../mi-oh-claims.ts";
import { nonrefundableCareMatch } from "../../form-2441-match.ts";
import { CoverageError, number, requiredCredit, rows } from "../../shared.ts";
import type { CreditInput, CreditRegistry } from "../../types.ts";

function multiple(params: Fields, age: number) {
  const table = params["life-multiples"];
  const index = age - number(params, "first-age", "years");
  if (!Array.isArray(table) || !table[index])
    throw new CoverageError("ohLumpSum", "Age outside the published Ohio Table 1 (#664)");
  return number({ multiple: table[index] }, "multiple", "years");
}

function creditFacts(input: CreditInput) {
  const f = input.jurisdictionInputs;
  const unit = ohioFacts(ohioFederalUnit(input), f.ordinaryPrivatePension);
  const prior = unit.ohPriorLumpSumRetirementCredit ?? f.ohPriorRetirementBound;
  const distribution = unit.ohPriorLumpSumDistributionCredit ?? f.ohPriorDistributionBound;
  // For unallocated joint history compare both recipients against each sole owner.
  const retirementKnown = unit.adults.some(a => a.ohPriorRetirementRecipient);
  const distributionKnown = unit.adults.some(a => a.ohPriorDistributionRecipient);
  return {
    ...unit,
    ohPriorLumpSumRetirementCredit: prior,
    ohPriorLumpSumDistributionCredit: distribution,
    ohAnnualLumpSumCarryforward:
      unit.ohAnnualLumpSumCarryforward ??
      (f.ohPriorRetirementBound ? (f.ohMaximumCarry ? input.schedule.taxBeforeCredits : 0) : undefined),
    adults: unit.adults.map(a => ({
      ...a,
      priorRetirement:
        prior &&
        (retirementKnown
          ? a.ohPriorRetirementRecipient
          : f.ohRetirementOwner === undefined || f.ohRetirementOwner === a.id),
      priorDistribution:
        distribution &&
        (distributionKnown
          ? a.ohPriorDistributionRecipient
          : f.ohDistributionOwner === undefined || f.ohDistributionOwner === a.id),
      ohRetirementIncome:
        a.ohRetirementIncome ??
        (f.ohRetirementBound === "full" ? ohioTaxablePension(a) : f.ohRetirementBound === "none" ? 0 : undefined),
    })),
  };
}

function retirementRecipients(unit: ReturnType<typeof creditFacts>) {
  return unit.adults.filter(a => a.ohLumpSum === "retirement" || a.ohLumpSum === "both");
}

function belowLimit(input: CreditInput, params: Fields) {
  return (
    input.base.adjustedGrossIncome - input.base.exemptions <
    number(params, "income-less-exemptions-through-exclusive", "USD/year")
  );
}

function retirementTiers(params: Fields) {
  const limits = params["retirement-income-through"];
  const amounts = params.amounts;
  if (!Array.isArray(limits) || !Array.isArray(amounts) || amounts.length !== limits.length + 1)
    throw new CoverageError("retirement-income-through", "Expected one award per retirement income tier");
  const awardFor = (value: number) => {
    const tier = limits.findIndex(limit => value <= number({ limit }, "limit", "USD/year"));
    return number({ award: amounts[tier < 0 ? limits.length : tier] }, "award", "USD/year");
  };

  return { limits, awardFor };
}

// (C) is independent of the other spouse's election. Only a repeat recipient
// exchanges their own (D) carry for a capped (E) credit.
function lumpAwards(unit: ReturnType<typeof creditFacts>, params: Fields, input: CreditInput) {
  if (unit.ohPriorLumpSumRetirementCredit === undefined)
    throw new CoverageError("ohPriorLumpSumRetirementCredit", ohioHistoryQuestion);
  const { awardFor } = retirementTiers(params);
  const carry = unit.ohPriorLumpSumRetirementCredit ? unit.ohAnnualLumpSumCarryforward : 0;
  if (carry === undefined) throw new CoverageError("ohAnnualLumpSumCarryforward", ohioCarryQuestion);
  const claims = retirementRecipients(unit).map(a => {
    if (a.ohRetirementIncome === undefined || a.ohRetirementIncome > (a.annualQualifyingPension ?? 0))
      throw new CoverageError("ohRetirementIncome", "Enter the recipient's taxable retirement amount (#664)");
    const years = multiple(params, a.age);
    // Compare the §5747.055(C)(2) quotient before rounding the resulting dollar award.
    const award = awardFor(Math.round(a.ohRetirementIncome) / years);
    return {
      prior: a.priorRetirement,
      award,
      value: (limit = award) => Math.round(decimalProduct(Math.min(award, limit), years)),
    };
  });
  const elected = claims.reduce((sum, c) => sum + (c.prior ? 0 : c.value()), 0);
  const [first, second] = claims.filter(c => c.prior);
  if (!first) return { elected, retained: carry };
  if (unit.adults.filter(a => a.priorRetirement).length === 1)
    return { elected: elected + first.value(carry), retained: 0 };
  // Two original recipients share one saved amount. Compare all dollar splits
  // up to the awards, retaining the other share if only one spouse re-elects.
  const split = (n: number) => ({
    elected: first.value(n) + (second?.value(carry - n) ?? 0),
    retained: second ? 0 : carry - n,
  });
  let best = split(0);
  for (let n = 0; n <= Math.min(carry, Math.max(first.award, second?.award ?? 0)); n++) {
    for (const next of [split(n), split(carry - n)]) {
      const diff = next.elected + next.retained - best.elected - best.retained;
      if (input.jurisdictionInputs.ohMaximumAllocation ? diff > 0 : diff < 0) best = next;
    }
  }
  return best;
}

const annual: CreditRegistry = {
  "oh-annual-lump-sum-carryforward-v1": {
    order: 3,
    scope: "filing-unit",
    calculate: ({ input }) => {
      const unit = creditFacts(input);
      if (unit.ohPriorLumpSumRetirementCredit === undefined && input.schedule.taxBeforeCredits > 0)
        throw new CoverageError("ohPriorLumpSumRetirementCredit", ohioHistoryQuestion);
      if (!unit.ohPriorLumpSumRetirementCredit || !input.schedule.taxBeforeCredits)
        return {
          amount: 0,
          ...(input.jurisdictionInputs.ohPriorRetirementBound === false && {
            assumption: "Assumes no prior Ohio lump sum retirement credit.",
          }),
        };
      // Above the current election limit (D) still applies.
      const credits = input.data.incomeTax.credits;
      const current =
        credits.status === "available" && credits.programs.find(p => p.program === "oh-retirement-income-v2");
      if (current && retirementRecipients(unit).length && belowLimit(input, current.params))
        return { amount: lumpAwards(unit, current.params, input).retained };
      if (unit.ohAnnualLumpSumCarryforward === undefined)
        throw new CoverageError("ohAnnualLumpSumCarryforward", ohioCarryQuestion);
      return {
        amount: unit.ohAnnualLumpSumCarryforward,
        ...(input.filingUnit.ohAnnualLumpSumCarryforward === undefined && {
          assumption: "Assumes zero annual Ohio retirement carryforward.",
        }),
      };
    },
  },
  "oh-retirement-income-v1": {
    order: 2,
    scope: "filing-unit",
    calculate: ({ input }, { params, program }) => {
      const unit = creditFacts(input);
      const recipients = program === "oh-retirement-income-v2" ? retirementRecipients(unit) : [];
      if (!belowLimit(input, params) || (unit.ohPriorLumpSumRetirementCredit && !recipients.length))
        return { amount: 0 };
      if (recipients.length) return { amount: lumpAwards(unit, params, input).elected };
      const { limits, awardFor } = retirementTiers(params);
      const firstLimit = number({ limit: limits[0] }, "limit", "USD/year");
      const maximum = decimalSum(...unit.adults.map(ohioTaxablePension));
      if (Math.round(maximum) <= firstLimit) return { amount: 0 };
      const eligible = Math.round(
        decimalSum(
          ...unit.adults.map(a => {
            if (!a.annualQualifyingPension) return 0;
            if (a.ohRetirementIncome === undefined || a.ohRetirementIncome > a.annualQualifyingPension)
              throw new CoverageError(
                "ohRetirementIncome",
                "Specify the taxable pension portion received on account of retirement",
              );
            return a.ohRetirementIncome;
          }),
        ),
      );
      const award = awardFor(eligible);
      if (award && unit.ohPriorLumpSumRetirementCredit === undefined)
        throw new CoverageError("ohPriorLumpSumRetirementCredit", ohioHistoryQuestion);
      return { amount: award };
    },
  },
  "oh-senior-credit-v1": {
    order: 4,
    scope: "filing-unit",
    calculate: ({ input }, { params, program }) => {
      const unit = creditFacts(input);
      if (
        input.base.adjustedGrossIncome - input.base.exemptions >=
          number(params, "income-less-exemptions-through-exclusive", "USD/year") ||
        !unit.adults.some(a => a.age >= number(params, "minimum-age", "years"))
      )
        return { amount: 0 };
      if (unit.ohPriorLumpSumDistributionCredit === undefined && !input.schedule.taxBeforeCredits) return { amount: 0 };
      if (unit.ohPriorLumpSumDistributionCredit === undefined)
        throw new CoverageError("ohPriorLumpSumDistributionCredit", "Enter the prior lump-sum distribution election");
      const award = number(params, "amount", "USD/year");
      const recipients = (program === "oh-senior-credit-v2" ? unit.adults : []).filter(
        a =>
          (a.ohLumpSum === "distribution" || a.ohLumpSum === "both") && a.age >= number(params, "minimum-age", "years"),
      );
      return {
        amount: recipients.length
          ? recipients
              .filter(a => !a.priorDistribution)
              .reduce((sum, a) => sum + Math.round(decimalProduct(award, multiple(params, a.age))), 0)
          : unit.ohPriorLumpSumDistributionCredit
            ? 0
            : award,
      };
    },
  },
  "oh-dependent-care-v1": {
    order: 6,
    scope: "filing-unit",
    calculate: (env, { params }) => {
      const { input } = env;
      const magi = input.base.adjustedGrossIncome;
      if (magi >= number(params, "income-through-exclusive", "USD/year")) return { amount: 0 };
      const low = magi < number(params, "full-rate-income-through-exclusive", "USD/year");
      const rate = number(
        params,
        low ? "low-income-federal-tentative-rate" : "middle-income-federal-allowed-rate",
        "fraction",
      );
      return nonrefundableCareMatch(env, low ? "careTentativeCredit" : "dependentCareCredit", rate);
    },
  },
  "oh-exemption-credit-v2": {
    order: 10,
    scope: "state-unit",
    calculate: ({ input }, { params }) => ({
      amount:
        input.base.adjustedGrossIncome - input.base.exemptions < number(params, "taxable-income-below", "USD/year")
          ? ohioExemptions(input.filingUnit) * number(params, "per-person", "USD/year")
          : 0,
    }),
  },
  "oh-joint-credit-v2": {
    order: 20,
    scope: "state-unit",
    calculate: ({ input, applied }, { params, program }) => {
      const magi = input.base.adjustedGrossIncome;
      if (magi >= number(params, "magi-below", "USD/year")) return { amount: 0 };
      const threshold = number(params, "minimum-earned-income-each", "USD/year");
      for (const worker of input.workers) {
        const adult = ohioFederalUnit(input).adults.find(a => a.id === worker.workerId);
        if (
          decimalSum(
            worker.federalIncomeWages,
            adult && !input.jurisdictionInputs.ohExemptPensionIds?.includes(adult.id) ? ohioTaxablePension(adult) : 0,
          ) < threshold
        )
          return { amount: 0 };
      }
      const tier = rows(params.tiers, "tiers").find(
        r => !r["income-through"] || magi - input.base.exemptions <= number(r, "income-through", "USD/year"),
      );
      if (!tier) throw new CoverageError("tiers", "Missing joint credit tier");
      const remaining =
        input.schedule.taxBeforeCredits -
        requiredCredit(
          applied,
          program === "oh-joint-credit-v3" ? "oh-retirement-income-v2" : "oh-retirement-income-v1",
        ) -
        requiredCredit(applied, "oh-annual-lump-sum-carryforward-v1") -
        requiredCredit(applied, program === "oh-joint-credit-v3" ? "oh-senior-credit-v2" : "oh-senior-credit-v1") -
        (applied.get("oh-dependent-care-v1") ?? 0) -
        requiredCredit(applied, "oh-exemption-credit-v2");
      return {
        amount: Math.min(
          number(params, "cap", "USD/year"),
          Math.round(decimalProduct(remaining, number(tier, "rate", "fraction"))),
        ),
      };
    },
  },
};

export const ohioCredits: CreditRegistry = {
  ...annual,
  "oh-joint-credit-v3": annual["oh-joint-credit-v2"],
  "oh-senior-credit-v2": annual["oh-senior-credit-v1"],
  "oh-retirement-income-v2": annual["oh-retirement-income-v1"],
};
