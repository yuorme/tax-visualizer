import { attainedAge } from "../../../../../contracts/household.ts";
import { taxableBenefitTotal } from "../../../../federal/seniors.ts";
import { decimalSum } from "../../../../wage-arithmetic.ts";
import { kansasPropertyPayment } from "../../../ks/property.ts";
import {
  amount,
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

// K-40 line 4 and 1040N line 6 count boxes independently. Schedule S A10/A14
// and Nebraska Schedule I 20/34/35/41 remove only amounts included in federal AGI.
function plainsReturn({ input, program }: Parameters<StateBaseFormula>[0]) {
  const unit = input.filingUnit;
  const p = program.params;
  const standard = byStatus(p, "standard-deduction", unit.filingStatus);
  const ks = program.program === "ks-resident-income-v2";
  if (!ks && program.program !== "ne-resident-income-v2") return { standard, subtraction: 0, exempt: 0 };
  const age = number(p, "senior-age", "years");
  const boxes = unit.adults.reduce((sum, a) => sum + Number(attainedAge(a) >= age) + Number(!!a.legallyBlind), 0);
  const married = unit.filingStatus.startsWith("married-");
  const extra = number(p, married ? "married-additional" : "unmarried-additional", "USD/year");
  const pensions = unit.adults.map(a => {
    const portion = ks ? a.ksExemptPension : a.neExemptPension;
    if (portion !== undefined) return portion;
    const kind = (ks ? a.ksPension : a.nePension) ?? input.jurisdictionInputs.midwestPensions?.[a.id];
    return kind && kind !== "ordinary" ? (a.annualQualifyingPension ?? 0) : 0;
  });
  const exempt = Math.round(decimalSum(...pensions));
  // Schedule I line 39. Service is attested per retiree, independently of the pension source.
  const premiums = ks
    ? 0
    : Math.round(
        decimalSum(
          ...unit.adults.map(a => {
            if (
              a.age < number(p, "retired-public-safety-age", "years") ||
              !(a.neRetiredPublicSafety ?? input.jurisdictionInputs.neAssumeQualifiedService)
            )
              return 0;
            const worker = input.workers.find(w => w.workerId === a.id);
            if (worker?.healthPremiumTreatment !== "after-tax") return 0;
            const paid = a.annualHealthPremium ?? amount(worker.healthPremium, "healthPremium");
            const eligible =
              a.neEligibleHealthPremium ?? (input.jurisdictionInputs.neAssumeQualifiedService ? paid : 0);
            if (eligible > paid)
              throw new CoverageError("neEligibleHealthPremium", "Line 39 exceeds this earner's after-tax premiums");
            return eligible;
          }),
        ),
      );
  return {
    standard: standard + boxes * extra,
    exempt,
    subtraction: Math.round(taxableBenefitTotal(unit)) + exempt + premiums,
  };
}

export const kansas: StateBaseFormula = context => {
  const { input, program } = context;
  requireElection(input.elections.state, ["standard", "itemized"]);
  const p = program.params;
  const agi = income(context).adjustedGrossIncome;
  const { standard, subtraction, exempt } = plainsReturn(context);
  const deduction =
    input.elections.state === "standard"
      ? standard
      : mortgage(input) +
        Math.round(kansasPropertyPayment(input.jurisdictionInputs) ?? propertyTax(input)) +
        cashGifts(context, true) +
        medicalDeduction(input, agi, number(p, "medical-floor", "fraction"));
  const exemptions =
    byStatus(p, "personal-exemption", input.filingUnit.filingStatus) +
    dependentExemptions(input, number(p, "dependent-exemption", "USD/year")) +
    eligibleDependents(input).filter(d => d.age === number(p, "newborn-age", "years")).length *
      number(p, "newborn-additional-exemption", "USD/year");
  const result = base(context, deduction, exemptions, subtraction);
  if (exempt) result.returnLines = { ...result.returnLines, ksExemptPension: exempt };
  return [result];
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
  result.returnLines = { ...result.returnLines, mnElderly: retirement.elderly, mnRetirement: retirement.amt };
  return [result];
};

export const nebraska: StateBaseFormula = context => {
  const { input, program } = context;
  requireElection(input.elections.state, ["standard", "itemized"]);
  const { standard, subtraction: retirement } = plainsReturn(context);
  const subtraction = retirement + Math.round(context.repaymentSubtraction ?? 0);
  if (input.elections.federal === "standard") {
    requireElection(input.elections.state, ["standard"]);
    return [base(context, standard, number(program.params, "personal-exemption-deduction", "USD/year"), subtraction)];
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
      subtraction,
    ),
  ];
};
