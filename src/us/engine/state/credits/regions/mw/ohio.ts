import type { Fields } from "../../../../federal/parameters.ts";
import { decimalProduct, decimalSum } from "../../../../wage-arithmetic.ts";
import { ohioExemptions, ohioFacts } from "../../../base/regions/mw/ohio.ts";
import { CoverageError, federalLines, number, requiredCredit, rows } from "../../shared.ts";
import type { CreditRegistry } from "../../types.ts";

function multiple(params: Fields, age: number) {
  const table = params["life-multiples"];
  const index = age - number(params, "first-age", "years");
  if (!Array.isArray(table) || !table[index])
    throw new CoverageError("ohLumpSum", "Age outside the published Ohio Table 1 (#664)");
  return number({ multiple: table[index] }, "multiple", "years");
}

const annual: CreditRegistry = {
  "oh-annual-lump-sum-carryforward-v1": {
    order: 3,
    scope: "filing-unit",
    calculate: ({ input }) => {
      const unit = ohioFacts(input.filingUnit, input.jurisdictionInputs.ordinaryPrivatePension);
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
    calculate: ({ input }, { params, program }) => {
      const unit = ohioFacts(input.filingUnit, input.jurisdictionInputs.ordinaryPrivatePension);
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
      const awardFor = (value: number) => {
        const tier = limits.findIndex(limit => value <= number({ limit }, "limit", "USD/year"));
        return number({ award: amounts[tier < 0 ? limits.length : tier] }, "award", "USD/year");
      };
      const recipients = (program === "oh-retirement-income-v2" ? unit.adults : []).filter(
        a => a.ohLumpSum === "retirement" || a.ohLumpSum === "both",
      );
      if (recipients.length) {
        if (unit.ohPriorLumpSumRetirementCredit === undefined)
          throw new CoverageError("ohPriorLumpSumRetirementCredit", "Confirm line 3 election history (#664)");
        let total = 0;
        for (const a of recipients) {
          if (!a.ohRetirementIncome || a.ohRetirementIncome > (a.annualQualifyingPension ?? 0))
            throw new CoverageError("ohRetirementIncome", "Enter the recipient's taxable retirement amount (#664)");
          const years = multiple(params, a.age);
          const average = Math.round(Math.round(a.ohRetirementIncome) / years);
          total += Math.round(decimalProduct(awardFor(average), years));
        }
        return { amount: total };
      }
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
      const award = awardFor(eligible);
      if (award && unit.ohPriorLumpSumRetirementCredit === undefined)
        throw new CoverageError("ohPriorLumpSumRetirementCredit", "Enter the prior lump-sum retirement election");
      return { amount: award };
    },
  },
  "oh-senior-credit-v1": {
    order: 4,
    scope: "filing-unit",
    calculate: ({ input }, { params, program }) => {
      const unit = ohioFacts(input.filingUnit, input.jurisdictionInputs.ordinaryPrivatePension);
      if (
        input.base.adjustedGrossIncome - input.base.exemptions >=
          number(params, "income-less-exemptions-through-exclusive", "USD/year") ||
        !unit.adults.some(a => a.age >= number(params, "minimum-age", "years"))
      )
        return { amount: 0 };
      if (unit.ohPriorLumpSumDistributionCredit === undefined && !input.schedule.taxBeforeCredits) return { amount: 0 };
      if (unit.ohPriorLumpSumDistributionCredit === undefined)
        throw new CoverageError("ohPriorLumpSumDistributionCredit", "Enter the prior lump-sum distribution election");
      if (unit.ohPriorLumpSumDistributionCredit) return { amount: 0 };
      const award = number(params, "amount", "USD/year");
      const recipients = (program === "oh-senior-credit-v2" ? unit.adults : []).filter(
        a =>
          (a.ohLumpSum === "distribution" || a.ohLumpSum === "both") && a.age >= number(params, "minimum-age", "years"),
      );
      return {
        amount: recipients.length
          ? recipients.reduce((sum, a) => sum + Math.round(decimalProduct(award, multiple(params, a.age))), 0)
          : award,
      };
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
    calculate: ({ input, applied }, { params, program }) => {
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
