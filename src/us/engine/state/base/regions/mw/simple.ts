import { type Fields, rows } from "../../../../federal/parameters.ts";
import { taxableBenefitTotal } from "../../../../federal/seniors.ts";
import {
  amount,
  byStatus,
  CoverageError,
  dependentExemptions,
  excess,
  federalLines,
  finiteAmount,
  makeBase,
  number,
  requireElection,
} from "../../shared.ts";
import type { BaseRuleContext, StateBaseFormula } from "../../types.ts";
import { afterTaxPremiums, base, eligibleDependents, income } from "./common.ts";
import { michiganRetirement } from "./michigan.ts";
import { wisconsinRetirement } from "./retirement.ts";

export const federalTaxable: StateBaseFormula = context => {
  const { input } = context;
  requireElection(input.elections.state, [input.elections.federal === "standard" ? "standard" : "itemized"]);
  // Reconstruct the deduction before the federal zero floor, including the nonitemizer cash deduction.
  return [base(context, Math.round(federalLines(input).deduction), 0)];
};

export function michiganSpecialExemptions(input: Pick<BaseRuleContext["input"], "filingUnit">, p: Fields) {
  const adults = input.filingUnit.adults.filter(a => a.legallyBlind || a.miSpecialExemption).length;
  if (!p["disability-cutoff-age"]) return adults;
  const cutoff = number(p, "disability-cutoff-age", "years");
  return (
    adults +
    eligibleDependents(input).filter(d => d.miDisabilityExemptionClaimed && d.permanentlyDisabled && d.age <= cutoff)
      .length
  );
}

export const personalExemptions: StateBaseFormula = context => {
  const { input, program } = context;
  requireElection(input.elections.state, ["no-deduction"]);
  const p = program.params;
  const eligible =
    !p["exemption-disallow-above"] ||
    Math.round(federalLines(input).adjustedGrossIncome) <=
      byStatus(p, "exemption-disallow-above", input.filingUnit.filingStatus);
  const standard = number(p, "standard-deduction", "USD/year");
  const illinois = program.program === "il-resident-income-v2" || program.program === "il-resident-income-v3";
  const retirement = illinois
    ? Math.round(
        taxableBenefitTotal(input.filingUnit) +
          input.filingUnit.adults.reduce((sum, adult) => sum + (adult.annualQualifyingPension ?? 0), 0),
      )
    : 0;
  // IL-1040 Schedule M line 15 subtracts the deduction underlying either method, even above the exemption limit.
  const subtraction = retirement + Math.round(context.repaymentSubtraction ?? 0);
  if (!eligible) return [base(context, standard, 0, subtraction)];
  let exemptions = dependentExemptions(
    input,
    number(p, "dependent-exemption", "USD/year"),
    number(p, "personal-exemption", "USD/year"),
  );
  if (illinois) {
    const age = number(p, "senior-age", "years");
    const boxes = input.filingUnit.adults.reduce((sum, a) => sum + Number(a.age >= age) + Number(!!a.legallyBlind), 0);
    exemptions += boxes * number(p, "age-or-blind-exemption", "USD/year");
  }
  const personal = exemptions;
  if (program.program === "mi-resident-income-v2") {
    const special = michiganSpecialExemptions(input, p);
    exemptions += special * number(p, "special-personal-exemption", "USD/year");
    return [base(context, standard, exemptions, michiganRetirement(context, personal))];
  }
  return [base(context, standard, exemptions, subtraction)];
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

function wisconsinReturn(context: BaseRuleContext, careWageAddition: number) {
  const { input, program } = context;
  requireElection(input.elections.state, ["standard"]);
  const p = program.params;
  const wages = income(context);
  const line3 = wages.adjustedGrossIncome + careWageAddition;
  const retirement = program.program === "wi-resident-income-v3" ? wisconsinRetirement(context, line3) : undefined;
  const beforePremium = line3 - (retirement?.subtraction ?? 0);
  const premium = Math.min(
    beforePremium,
    afterTaxPremiums(input) * number(p, "after-tax-health-premium-subtraction-rate", "fraction"),
  );
  const agi = beforePremium - premium;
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
  const result = makeBase(
    input,
    {
      adjustedGrossIncome: agi,
      additions: wages.additions + careWageAddition,
      subtractions: wages.subtractions + premium + (retirement?.subtraction ?? 0),
      deduction,
      exemptions: exemptions + (retirement?.exemptions ?? 0),
    },
    {
      ...(careWageAddition && { careWageAddition }),
      ...(retirement && { wiRestrictedRetirement: retirement.restricted, wiPremium: premium }),
    },
  );
  // Schedule I apportions its limitation using the payment before any federal SALT cap.
  const paid = context.options.itemizedIncomeOrSalesTax;
  if (paid !== undefined) {
    result.returnLines = {
      ...result.returnLines,
      itemizedIncomeOrSalesTax: finiteAmount(paid, "itemizedIncomeOrSalesTax"),
    };
  }
  return [result];
}

export const wisconsin: StateBaseFormula = context => wisconsinReturn(context, 0);

export const wisconsinResident: StateBaseFormula = context => {
  const unit = context.input.filingUnit;
  const excluded = (unit.dependentCare ?? unit.paScheduleDC)?.excludedDependentCareBenefits ?? 0;
  return wisconsinReturn(context, excess(excluded, number(context.program.params, "care-exclusion-limit", "USD/year")));
};
