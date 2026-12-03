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

export const kansas: StateBaseFormula = context => {
  const { input, program } = context;
  requireElection(input.elections.state, ["standard", "itemized"]);
  const p = program.params;
  const agi = income(context).adjustedGrossIncome;
  const standard = byStatus(p, "standard-deduction", input.filingUnit.filingStatus);
  const itemized =
    mortgage(input) +
    propertyTax(input) +
    cashGifts(context, true) +
    medicalDeduction(input, agi, number(p, "medical-floor", "fraction"));
  const exemptions =
    byStatus(p, "personal-exemption", input.filingUnit.filingStatus) +
    dependentExemptions(input, number(p, "dependent-exemption", "USD/year")) +
    eligibleDependents(input).filter(d => d.age === number(p, "newborn-age", "years")).length *
      number(p, "newborn-additional-exemption", "USD/year");
  return [base(context, largerElection(context, standard, itemized), exemptions)];
};

/** Worksheet amounts round on their own lines before comparing reductions. */
export const minnesota: StateBaseFormula = context => {
  const { input, program } = context;
  requireElection(input.elections.state, ["standard", "itemized"]);
  const p = program.params;
  const agi = income(context).adjustedGrossIncome;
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
  const standard = limited(byStatus(p, "standard-deduction", input.filingUnit.filingStatus));
  const item = group(p.itemized, "itemized");
  const medical = medicalDeduction(input, agi, number(item, "medical-agi-floor", "fraction"));
  const itemized = limited(
    medical +
      mortgage(input) +
      Math.min(propertyTax(input), number(item, "property-tax-cap", "USD/year")) +
      excess(cashGifts(context, false), Math.round(agi * number(item, "charity-agi-floor", "fraction"))),
    medical,
  );
  if (input.elections.state === "itemized" && itemized < standard) {
    throw new CoverageError("elections.state", "Itemization is smaller than the permitted standard deduction");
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
  return [base(context, input.elections.state === "standard" ? standard : itemized, exemptions, subtraction)];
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
      (input.elections.federal === "itemized-income-tax" ? incomeTaxPayment(context) : 0),
  );
  return [
    base(
      context,
      largerElection(context, standard, itemized),
      number(program.params, "personal-exemption-deduction", "USD/year"),
    ),
  ];
};
