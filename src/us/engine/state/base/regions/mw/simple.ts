import { rows } from "../../../../federal/parameters.ts";
import {
  amount,
  byStatus,
  CoverageError,
  dependentExemptions,
  excess,
  federalLines,
  finiteAmount,
  number,
  requireElection,
} from "../../shared.ts";
import type { StateBaseFormula } from "../../types.ts";
import { afterTaxPremiums, base, eligibleDependents, income } from "./common.ts";

export const federalTaxable: StateBaseFormula = context => {
  const { input } = context;
  requireElection(input.elections.state, [input.elections.federal === "standard" ? "standard" : "itemized"]);
  // Reconstruct the deduction before the federal zero floor, including the nonitemizer cash deduction.
  return [base(context, Math.round(federalLines(input).deduction), 0)];
};

export const personalExemptions: StateBaseFormula = context => {
  const { input, program } = context;
  requireElection(input.elections.state, ["no-deduction"]);
  const p = program.params;
  const eligible =
    !p["exemption-disallow-above"] ||
    Math.round(federalLines(input).adjustedGrossIncome) <=
      byStatus(p, "exemption-disallow-above", input.filingUnit.filingStatus);
  const standard = number(p, "standard-deduction", "USD/year");
  if (!eligible) return [base(context, standard, 0)];
  let exemptions = dependentExemptions(
    input,
    number(p, "dependent-exemption", "USD/year"),
    number(p, "personal-exemption", "USD/year"),
  );
  if (p["disability-cutoff-age"]) {
    const cutoff = number(p, "disability-cutoff-age", "years");
    for (const dependent of eligibleDependents(input)) {
      if (!dependent.permanentlyDisabled || dependent.age > cutoff || dependent.miDisabilityExemptionClaimed === false)
        continue;
      if (dependent.age === cutoff && dependent.miDisabilityExemptionClaimed === undefined)
        throw new CoverageError("miDisabilityExemptionClaimed", "Confirm eligibility on the Michigan age cutoff date");
      exemptions += number(p, "special-personal-exemption", "USD/year");
    }
  }
  return [base(context, standard, exemptions)];
};

export const indiana: StateBaseFormula = context => {
  const { input, program } = context;
  const p = program.params;
  requireElection(input.elections.state, ["no-deduction"]);
  let exemptions = dependentExemptions(
    input,
    number(p, "dependent-exemption", "USD/year"),
    number(p, "personal-exemption", "USD/year"),
  );
  for (const d of eligibleDependents(input)) {
    // Twelve represents a complete calendar year in the contract's month unit.
    const child =
      ["child", "stepchild"].includes(d.relationship) || (d.relationship === "foster-child" && d.monthsInHome === 12);
    const young = d.age < number(p, "student-status-required-from-age", "years");
    const student = d.fullTimeStudent && d.age <= number(p, "student-status-required-through-age", "years");
    if (child && (young || student)) {
      exemptions +=
        d.age === number(p, "newborn-age", "years")
          ? number(p, "first-year-child-total-exemption", "USD/year")
          : number(p, "qualifying-child-additional-exemption", "USD/year");
    }
  }
  const renter = input.quantities.tenure === "renter";
  const payment = amount(
    renter ? input.jurisdictionInputs.annualQualifyingRent : input.jurisdictionInputs.annualOwnerTax,
    "housingPayment",
  );
  const cap = number(p, renter ? "renter-deduction-cap" : "owner-tax-deduction-cap", "USD/year");
  return [base(context, number(p, "standard-deduction", "USD/year"), exemptions, Math.min(Math.round(payment), cap))];
};

export const ohio: StateBaseFormula = context => {
  const { input, program } = context;
  const p = program.params;
  requireElection(input.elections.state, ["no-deduction"]);
  // Ohio worksheet lines 3 and 4 are distinct dollar entries before line 5 adds them.
  const medical = excess(
    afterTaxPremiums(input) +
      Math.round(amount(input.quantities.annualUnreimbursedMedical, "annualUnreimbursedMedical")),
    Math.round(Math.round(federalLines(input).adjustedGrossIncome) * number(p, "medical-floor", "fraction")),
  );
  // Ohio MAGI is Ohio AGI plus the business deduction (zero for these wage-only households).
  const agi = income(context).adjustedGrossIncome - medical;
  let perPerson = 0;
  if (agi < number(p, "exemption-disallowed-at", "USD/year")) {
    const tier = rows(p["exemption-tiers"], "exemption-tiers").find(row =>
      row["income-through"]
        ? agi <= number(row, "income-through", "USD/year")
        : agi < number(row, "income-below", "USD/year"),
    );
    if (!tier) throw new CoverageError("exemption-tiers", "No income tier");
    perPerson = number(tier, "per-person", "USD/year");
  }
  return [
    base(
      context,
      number(p, "standard-deduction", "USD/year"),
      dependentExemptions(input, perPerson, perPerson),
      medical,
    ),
  ];
};

export const wisconsin: StateBaseFormula = context => {
  const { input, program } = context;
  requireElection(input.elections.state, ["standard"]);
  const p = program.params;
  const premium = Math.min(
    income(context).adjustedGrossIncome,
    afterTaxPremiums(input) * number(p, "after-tax-health-premium-subtraction-rate", "fraction"),
  );
  const agi = income(context).adjustedGrossIncome - premium;
  const table = rows(p["standard-deduction-table"], "standard-deduction-table");
  const row = table.find(r => agi >= number(r, "from", "USD/year") && agi < number(r, "through-exclusive", "USD/year"));
  const columns = {
    single: "single",
    "head-of-household": "head",
    "married-filing-jointly": "joint",
    "married-filing-separately": "separate",
  } as const;
  if (!row && agi < number(table[table.length - 1], "through-exclusive", "USD/year")) {
    throw new CoverageError("standard-deduction-table", "Missing deduction band");
  }
  const deduction = row
    ? number(row, columns[input.filingUnit.filingStatus], "USD/year")
    : number(p, "standard-above-table", "USD/year");
  const exemptions = dependentExemptions(
    input,
    number(p, "dependent-exemption", "USD/year"),
    number(p, "personal-exemption", "USD/year"),
  );
  const result = base(context, deduction, exemptions, premium);
  // Schedule I apportions its limitation using the payment before any federal SALT cap.
  const paid = context.options.itemizedIncomeOrSalesTax;
  if (paid !== undefined) {
    result.returnLines = {
      ...result.returnLines,
      itemizedIncomeOrSalesTax: finiteAmount(paid, "itemizedIncomeOrSalesTax"),
    };
  }
  return [result];
};
