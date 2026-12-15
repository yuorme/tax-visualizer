import { benefitStatements } from "../../../../federal/seniors.ts";
import { decimalSum } from "../../../../wage-arithmetic.ts";
import {
  byStatus,
  CoverageError,
  dependentExemptions,
  excess,
  federalLines,
  group,
  number,
  requireElection,
} from "../../shared.ts";
import type { StateBaseFormula } from "../../types.ts";
import {
  base,
  cashGifts,
  eligibleDependents,
  income,
  incomeTaxPayment,
  largerElection,
  medicalDeduction,
  mortgage,
  propertyTax,
} from "./common.ts";
import { minnesotaRetirement } from "./retirement.ts";

export const kansas: StateBaseFormula = context => {
  const { input, program } = context;
  requireElection(input.elections.state, ["standard", "itemized"]);
  const p = program.params;
  const agi = income(context).adjustedGrossIncome;
  const standard = byStatus(p, "standard-deduction", input.filingUnit.filingStatus);
  const deduction =
    input.elections.state === "standard"
      ? standard
      : mortgage(input) +
        Math.round(propertyTax(input)) +
        cashGifts(context, true) +
        medicalDeduction(input, agi, number(p, "medical-floor", "fraction"));
  const exemptions =
    byStatus(p, "personal-exemption", input.filingUnit.filingStatus) +
    dependentExemptions(input, number(p, "dependent-exemption", "USD/year")) +
    eligibleDependents(input).filter(d => d.age === number(p, "newborn-age", "years")).length *
      number(p, "newborn-additional-exemption", "USD/year");
  return [base(context, deduction, exemptions)];
};

/** Worksheet amounts round on their own lines before comparing reductions. */
export const minnesota: StateBaseFormula = context => {
  const { input, program } = context;
  requireElection(input.elections.state, ["standard", "itemized"]);
  const p = program.params;
  const agi = income(context).adjustedGrossIncome;
  const retirement = program.program === "mn-resident-income-v2" ? minnesotaRetirement(context, agi) : undefined;
  const limit = group(p["deduction-limit"], "deduction-limit");
  const first = number(limit, "first-threshold", "USD/year");
  const second = number(limit, "second-threshold", "USD/year");
  const reduction =
    Math.round(Math.min(excess(agi, first), second - first) * number(limit, "first-rate", "fraction")) +
    Math.round(excess(agi, second) * number(limit, "second-rate", "fraction"));
  function limited(total: number, protectedAmount = 0) {
    const cap = Math.round(excess(total, protectedAmount) * number(limit, "maximum-reduction", "fraction"));
    return total - (agi > number(limit, "mandatory-reduction-above", "USD/year") ? cap : Math.min(cap, reduction));
  }
  let deduction: number;
  if (input.elections.state === "standard") {
    deduction = limited(byStatus(p, "standard-deduction", input.filingUnit.filingStatus) + (retirement?.extra ?? 0));
  } else {
    const item = group(p.itemized, "itemized");
    const priorRefund = input.jurisdictionInputs.mnPriorYearPropertyTaxRefund?.amountReceived ?? 0;
    const propertyPaid = propertyTax(input);
    const property = Math.round(priorRefund ? Math.max(0, decimalSum(propertyPaid, -priorRefund)) : propertyPaid);
    const medical = medicalDeduction(input, agi, number(item, "medical-agi-floor", "fraction"));
    deduction = limited(
      medical +
        mortgage(input) +
        Math.min(property, number(item, "property-tax-cap", "USD/year")) +
        excess(cashGifts(context, false), Math.round(agi * number(item, "charity-agi-floor", "fraction"))),
      medical,
    );
  }
  const exemption = dependentExemptions(input, number(p, "dependent-exemption", "USD/year"));
  const steps = Math.ceil(
    excess(agi, byStatus(p, "dependent-phaseout-start", input.filingUnit.filingStatus)) /
      number(p, "dependent-phaseout-step", "USD/year"),
  );
  const exemptions =
    exemption - Math.round(exemption * Math.min(1, steps * number(p, "dependent-reduction-per-step", "fraction")));
  const charity = group(p["nonitemizer-charity"], "nonitemizer-charity");
  const subtraction =
    input.elections.state === "standard"
      ? Math.round(
          excess(
            cashGifts(context, false) - Math.round(agi * number(charity, "agi-floor-rate", "fraction")),
            number(charity, "floor", "USD/year"),
          ) * number(charity, "rate", "fraction"),
        )
      : 0;
  if (!retirement) return [base(context, deduction, exemptions, subtraction)];
  const result = base(context, deduction, exemptions, subtraction + retirement.amt + retirement.elderly);
  // A filed base has no outer election comparison. M1R never enters AMT, so a
  // deduction already covering both regular bases proves the same liability.
  if (
    input.jurisdictionInputs.mnMaximumBox5 === undefined &&
    benefitStatements(input.filingUnit).some(b => b.nontaxable === undefined)
  ) {
    const other = minnesotaRetirement(
      { ...context, input: { ...input, jurisdictionInputs: { ...input.jurisdictionInputs, mnMaximumBox5: true } } },
      agi,
    );
    if (
      other.amt !== retirement.amt ||
      base(context, deduction, exemptions, subtraction + other.amt + other.elderly).taxableIncome !==
        result.taxableIncome
    )
      throw new CoverageError("nontaxable", "M1M or M1R needs net benefits (#696)");
  }
  result.returnLines = { ...result.returnLines, mnElderly: retirement.elderly, mnRetirement: retirement.amt };
  return [result];
};

export const nebraska: StateBaseFormula = context => {
  const { input, program } = context;
  requireElection(input.elections.state, ["standard", "itemized"]);
  const standard = byStatus(program.params, "standard-deduction", input.filingUnit.filingStatus);
  if (input.elections.federal === "standard") {
    requireElection(input.elections.state, ["standard"]);
    return [base(context, standard, number(program.params, "personal-exemption-deduction", "USD/year"))];
  }
  // 1040N line 8 removes uncapped Schedule A line 5a even when line 5e was limited.
  const itemized = Math.max(
    0,
    Math.round(federalLines(input).deduction) -
      (input.elections.federal === "itemized-income-tax" ? Math.round(incomeTaxPayment(context)) : 0),
  );
  return [
    base(
      context,
      largerElection(context, standard, itemized),
      number(program.params, "personal-exemption-deduction", "USD/year"),
    ),
  ];
};
