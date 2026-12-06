import { byStatus, CoverageError, federalEitcMatch, federalLines, number, requiredCredit, rows } from "../../shared.ts";
import type { CreditComponentDefinition, CreditRegistry } from "../../types.ts";
import { dependents, lesserEarnings } from "./helpers.ts";

/** Kansas supplies an additional all-listed-person identification test; other matches share P6c's formula. */
export const matchedEitc: CreditComponentDefinition = {
  order: 100,
  scope: "filing-unit",
  calculate: (environment, program) => {
    const { input } = environment;
    if (
      input.data.jurisdiction === "US-MO" &&
      input.filingUnit.filingStatus === "married-filing-jointly" &&
      federalLines(input).earnedIncomeCredit > 0
    )
      throw new CoverageError(program.id, "Missouri joint WFTC requires combined spouse liabilities (#485)");
    if (
      program.params["all-listed-persons-require-eligible-ssn"] === true &&
      ![...input.filingUnit.adults, ...dependents(input)].every(p => p.eligibleSsn)
    )
      return { amount: 0 };
    if ("components" in federalEitcMatch) throw new Error("Expected the shared single-component EITC match");
    return { amount: Math.round(federalEitcMatch.calculate(environment, program).amount) };
  },
};

export const incomeCredits: CreditRegistry = {
  "mo-combined-working-family-credit": {
    order: 100,
    scope: "state-unit",
    calculate: ({ input, selectedUnits }, { params, id }) => {
      const award = Math.round(federalLines(input).earnedIncomeCredit * number(params, "rate", "fraction"));
      if (!award || input.base.adultIds.length === input.filingUnit.adults.length) return { amount: award };
      const firstAdult = input.filingUnit.adults[0].id;
      const firstColumn = selectedUnits?.find(unit => unit.base.adultIds.includes(firstAdult));
      if (!firstColumn) throw new CoverageError(id, "Both spouse columns are required to settle the combined credit");
      // MO-WFTC has one entitlement. Fill the first column up to its tax and carry the balance to the second.
      const firstShare = Math.min(award, firstColumn.schedule.taxBeforeCredits);
      return { amount: input.base.unitId === firstColumn.base.unitId ? firstShare : award - firstShare };
    },
  },
  "ne-approved-staff-credit": {
    order: 100,
    scope: "filing-unit",
    calculate: ({ input }, { params }) => {
      const levels = params["per-classification"];
      if (!Array.isArray(levels))
        throw new CoverageError("per-classification", "Expected staff classification amounts");
      let award = 0;
      for (const { id, neApprovedStaffLevel: level, neCertifiedStaffCredit: certified } of input.filingUnit.adults) {
        if (level === undefined && certified === undefined) continue;
        if (certified === undefined)
          throw new CoverageError(
            `${id}.neCertifiedStaffCredit`,
            "Enter the dollar award on the Nebraska DOR certificate",
          );
        const maximum = number({ level: levels[(level ?? levels.length) - 1] }, "level", "USD/year");
        if (certified > maximum)
          throw new CoverageError(
            `${id}.neCertifiedStaffCredit`,
            "Certified amount exceeds the staff classification limit",
          );
        award += certified;
      }
      return { amount: award };
    },
  },
  "federal-eitc-match": matchedEitc,
  "nonrefundable-personal-dependent-credit": {
    order: 10,
    scope: "state-unit",
    calculate: ({ input }, { params }) => ({
      amount:
        byStatus(params, "personal-credit", input.base.filingStatus) +
        dependents(input).length * number(params, "dependent-credit", "USD/year"),
    }),
  },
  "per-person-nonrefundable-credit": {
    order: 10,
    scope: "state-unit",
    calculate: ({ input }, { params }) => ({
      amount: (input.base.adultIds.length + dependents(input).length) * number(params, "per-person", "USD/year"),
    }),
  },
  "per-exemption-credit-below-income-limit": {
    order: 10,
    scope: "state-unit",
    calculate: ({ input }, { params }) => ({
      amount:
        Math.round(input.base.taxableIncome) < number(params, "taxable-income-below", "USD/year")
          ? (input.base.adultIds.length + dependents(input).length) * number(params, "per-person", "USD/year")
          : 0,
    }),
  },
  "joint-earned-income-percentage-credit": {
    order: 20,
    scope: "state-unit",
    calculate: ({ input, applied }, { params }) => {
      if (
        lesserEarnings(input) < number(params, "minimum-earned-income-each", "USD/year") ||
        Math.round(input.base.adjustedGrossIncome) >= number(params, "magi-below", "USD/year")
      )
        return { amount: 0 };
      const income = Math.max(0, Math.round(input.base.adjustedGrossIncome) - input.base.exemptions);
      const tier = rows(params.tiers, "tiers").find(r =>
        r["income-through"] ? income <= number(r, "income-through", "USD/year") : true,
      );
      if (!tier) return { amount: 0 };
      const remaining = Math.max(
        0,
        input.schedule.taxBeforeCredits - requiredCredit(applied, "per-exemption-credit-below-income-limit"),
      );
      return {
        amount: Math.min(number(params, "cap", "USD/year"), Math.round(remaining * number(tier, "rate", "fraction"))),
      };
    },
  },
  "single-low-income-tax-cap": {
    order: 90,
    scope: "state-unit",
    calculate: ({ input, applied }, { params }) => ({
      amount: Math.max(
        0,
        input.schedule.taxBeforeCredits -
          requiredCredit(applied, "nonrefundable-personal-dependent-credit") -
          Math.max(0, Math.round(input.base.adjustedGrossIncome) - number(params, "exclusion", "USD/year")) *
            number(params, "excess-rate", "fraction"),
      ),
    }),
  },
  "ne-federal-tax-liability-cap": {
    order: 90,
    scope: "state-unit",
    calculate: ({ input, applied }, { params }) => ({
      amount:
        Math.round(input.base.additions) - Math.round(input.base.subtractions) <
        number(params, "maximum-additions-exclusive", "USD/year")
          ? Math.max(
              0,
              input.schedule.taxBeforeCredits -
                requiredCredit(applied, "per-person-nonrefundable-credit") -
                (applied.get("ne-dependent-care-v1:nonrefundable") ?? 0) -
                federalLines(input).taxBeforeCredits,
            )
          : 0,
    }),
  },
};
