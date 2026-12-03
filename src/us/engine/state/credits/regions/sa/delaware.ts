import { calculateStateSchedule } from "../../../schedules/index.ts";
import { CoverageError, federalLines, number, percentage, requiredCredit } from "../../shared.ts";
import type { CreditDefinition, CreditInput } from "../../types.ts";
import { dependents } from "./common.ts";

export const personal: CreditDefinition = {
  order: 10,
  scope: "state-unit",
  calculate: ({ input }, { params }) => {
    const adults = input.filingUnit.adults.filter(a => input.base.adultIds.includes(a.id));
    const count = input.base.adultIds.includes(input.filingUnit.adults[0].id) ? dependents(input).length : 0;
    return {
      amount:
        (adults.length + count) * number(params, "per-person", "USD/year") +
        adults.filter(a => a.age >= number(params, "additional-age-minimum", "years")).length *
          number(params, "additional-age-credit", "USD/year"),
    };
  },
};

/** Delaware's separate columns award the joint federal EITC to the spouse with the greater remaining tax. */
function claimant(input: CreditInput): boolean {
  if (input.base.returnLines.separateOnOneReturn !== 1) return true;
  const other = input.filingUnit.adults.find(a => !input.base.adultIds.includes(a.id));
  const combinedAgi = input.base.returnLines.combinedAdjustedGrossIncome;
  const combinedDeduction = input.base.returnLines.combinedDeduction;
  if (!other || !Number.isFinite(combinedAgi) || !Number.isFinite(combinedDeduction))
    throw new CoverageError(
      "base.returnLines",
      "Combined-separate credit allocation requires both income and deduction totals",
    );
  const otherAgi = combinedAgi - input.base.adjustedGrossIncome;
  const otherBase = {
    ...input.base,
    adultIds: [other.id],
    adjustedGrossIncome: otherAgi,
    deduction: combinedDeduction - input.base.deduction,
    taxableIncome: Math.max(0, otherAgi - (combinedDeduction - input.base.deduction) - input.base.exemptions),
  };
  const schedule = calculateStateSchedule({ ...input, base: otherBase });
  if (schedule.status !== "complete")
    throw new CoverageError("schedule", "The other Delaware column could not be calculated");
  // Compare tax after personal credits, as PIT-RES line 24 precedes the EITC election.
  const set = input.data.incomeTax.credits;
  const p = set.status === "available" ? set.programs.find(p => p.program === "de-personal-credit-v1") : undefined;
  if (!p) throw new CoverageError("de-personal-credit-v1", "Personal credit is required before the EITC election");
  const otherPersonal =
    (1 + (other.id === input.filingUnit.adults[0].id ? dependents(input).length : 0)) *
      number(p.params, "per-person", "USD/year") +
    (other.age >= number(p.params, "additional-age-minimum", "years")
      ? number(p.params, "additional-age-credit", "USD/year")
      : 0);
  const ownAdult = input.filingUnit.adults.find(a => input.base.adultIds.includes(a.id));
  if (!ownAdult) throw new CoverageError("base.adultIds", "Missing Delaware claimant");
  const ownPersonal =
    (1 + (ownAdult.id === input.filingUnit.adults[0].id ? dependents(input).length : 0)) *
      number(p.params, "per-person", "USD/year") +
    (ownAdult.age >= number(p.params, "additional-age-minimum", "years")
      ? number(p.params, "additional-age-credit", "USD/year")
      : 0);
  const ownTax = Math.max(0, input.schedule.taxBeforeCredits - ownPersonal);
  const otherTax = Math.max(0, schedule.value.taxBeforeCredits - otherPersonal);
  return ownTax > otherTax || (ownTax === otherTax && input.base.adultIds.includes(input.filingUnit.adults[0].id));
}

export const eitc: CreditDefinition = {
  components: [
    {
      id: "nonrefundable",
      order: 100,
      scope: "state-unit",
      refundability: () => false,
      calculate: (environment, { params }) => {
        const { input, applied } = environment;
        const available = Math.max(
          0,
          input.schedule.taxBeforeCredits - requiredCredit(applied, "de-personal-credit-v1"),
        );
        const federal = federalLines(input).earnedIncomeCredit;
        const offset = Math.min(available, Math.round(federal * percentage(params, "nonrefundable-federal-percent")));
        const refund = Math.round(federal * percentage(params, "refundable-federal-percent"));
        return { amount: claimant(input) && offset > refund ? offset : 0 };
      },
    },
    {
      id: "refundable",
      order: 110,
      scope: "state-unit",
      refundability: () => true,
      calculate: (environment, { params }) => ({
        amount:
          requiredCredit(environment.applied, "de-eitc-election-v1:nonrefundable") > 0 || !claimant(environment.input)
            ? 0
            : Math.round(
                federalLines(environment.input).earnedIncomeCredit * percentage(params, "refundable-federal-percent"),
              ),
      }),
    },
  ],
};
