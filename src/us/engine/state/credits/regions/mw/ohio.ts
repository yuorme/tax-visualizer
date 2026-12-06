import { decimalProduct, decimalSum } from "../../../../wage-arithmetic.ts";
import { ohioExemptions } from "../../../base/regions/mw/ohio.ts";
import { CoverageError, federalLines, number, requiredCredit, rows } from "../../shared.ts";
import type { CreditRegistry } from "../../types.ts";

export const ohioCredits: CreditRegistry = {
  "oh-annual-lump-sum-carryforward-v1": {
    order: 3,
    scope: "filing-unit",
    calculate: ({ input }) => {
      const unit = input.filingUnit;
      if (unit.ohPriorLumpSumRetirementCredit === undefined && input.schedule.taxBeforeCredits > 0)
        throw new CoverageError(
          "ohPriorLumpSumRetirementCredit",
          "Confirm prior retirement election history for the annual carryforward (#664)",
        );
      if (!unit.ohPriorLumpSumRetirementCredit) return { amount: 0 };
      if (unit.ohAnnualLumpSumCarryforward === undefined)
        throw new CoverageError(
          "ohAnnualLumpSumCarryforward",
          "Enter the annual worksheet carryforward, including zero (#664)",
        );
      return { amount: unit.ohAnnualLumpSumCarryforward };
    },
  },
  "oh-retirement-income-v1": {
    order: 2,
    scope: "filing-unit",
    calculate: ({ input }, { params }) => {
      const unit = input.filingUnit;
      if (
        input.base.adjustedGrossIncome - input.base.exemptions >=
          number(params, "income-less-exemptions-through-exclusive", "USD/year") ||
        unit.ohPriorLumpSumRetirementCredit
      )
        return { amount: 0 };
      const limits = params["retirement-income-through"];
      const amounts = params.amounts;
      if (!Array.isArray(limits) || !Array.isArray(amounts) || amounts.length !== limits.length + 1)
        throw new CoverageError("retirement-income-through", "Expected one award per retirement income tier");
      const firstLimit = number({ limit: limits[0] }, "limit", "USD/year");
      const maximum = decimalSum(...unit.adults.map(a => a.annualQualifyingPension ?? 0));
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
      const tier = limits.findIndex(limit => eligible <= number({ limit }, "limit", "USD/year"));
      const award = number({ award: amounts[tier < 0 ? limits.length : tier] }, "award", "USD/year");
      if (award && unit.ohPriorLumpSumRetirementCredit === undefined)
        throw new CoverageError("ohPriorLumpSumRetirementCredit", "Enter the prior lump-sum retirement election");
      return { amount: award };
    },
  },
  "oh-senior-credit-v1": {
    order: 4,
    scope: "filing-unit",
    calculate: ({ input }, { params }) => {
      const unit = input.filingUnit;
      if (
        input.base.adjustedGrossIncome - input.base.exemptions >=
          number(params, "income-less-exemptions-through-exclusive", "USD/year") ||
        !unit.adults.some(a => a.age >= number(params, "minimum-age", "years"))
      )
        return { amount: 0 };
      if (unit.ohPriorLumpSumDistributionCredit === undefined)
        throw new CoverageError("ohPriorLumpSumDistributionCredit", "Enter the prior lump-sum distribution election");
      return { amount: unit.ohPriorLumpSumDistributionCredit ? 0 : number(params, "amount", "USD/year") };
    },
  },
  "oh-dependent-care-v1": {
    order: 6,
    scope: "filing-unit",
    calculate: ({ input }, { params }) => {
      const magi = input.base.adjustedGrossIncome;
      if (magi >= number(params, "income-through-exclusive", "USD/year")) return { amount: 0 };
      const lines = federalLines(input).additionalLines;
      const low = magi < number(params, "full-rate-income-through-exclusive", "USD/year");
      const credit = low ? lines.careTentativeCredit : lines.dependentCareCredit;
      const rate = number(
        params,
        low ? "low-income-federal-tentative-rate" : "middle-income-federal-allowed-rate",
        "fraction",
      );
      return { amount: Math.round(decimalProduct(credit ?? 0, rate)) };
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
    calculate: ({ input, applied }, { params }) => {
      const magi = input.base.adjustedGrossIncome;
      if (magi >= number(params, "magi-below", "USD/year")) return { amount: 0 };
      const threshold = number(params, "minimum-earned-income-each", "USD/year");
      for (const worker of input.workers) {
        const adult = input.filingUnit.adults.find(a => a.id === worker.workerId);
        if (decimalSum(worker.federalIncomeWages, adult?.annualQualifyingPension ?? 0) < threshold)
          return { amount: 0 };
      }
      const tier = rows(params.tiers, "tiers").find(
        r => !r["income-through"] || magi - input.base.exemptions <= number(r, "income-through", "USD/year"),
      );
      if (!tier) throw new CoverageError("tiers", "Missing joint credit tier");
      const remaining =
        input.schedule.taxBeforeCredits -
        requiredCredit(applied, "oh-retirement-income-v1") -
        requiredCredit(applied, "oh-annual-lump-sum-carryforward-v1") -
        requiredCredit(applied, "oh-senior-credit-v1") -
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
