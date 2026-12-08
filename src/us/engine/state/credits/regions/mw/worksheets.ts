import type { Fields } from "../../../../federal/parameters.ts";
import { decimalSum } from "../../../../wage-arithmetic.ts";
import {
  ndAdmissiblePensionExclusions,
  ndPensionClassification,
  ndPensionExclusions,
  ndWorksheetBenefitAdjustments,
} from "../../../north-dakota-pension.ts";
import { minnesotaMinimumTax } from "../../../schedules/minnesota.ts";
import { round, ScheduleGap } from "../../../schedules/parameters.ts";
import { CoverageError, federalLines, number, positive } from "../../shared.ts";
import type { CreditComponentDefinition, CreditInput, CreditRegistry } from "../../types.ts";
import { lesserEarnings, worksheetTax } from "./helpers.ts";

function ndMarriageCredit(input: CreditInput, params: Fields, lesser: number) {
  const taxable = Math.round(input.base.taxableIncome);
  if (
    taxable <= number(params, "joint-taxable-income-above", "USD/year") ||
    lesser <= number(params, "lower-spouse-qualified-income-above", "USD/year")
  )
    return 0;
  const split = Math.max(0, lesser - number(params, "lower-spouse-standard-deduction", "USD/year"));
  const singles =
    Math.round(worksheetTax(input, "single", split)) + Math.round(worksheetTax(input, "single", taxable - split));
  return Math.min(
    number(params, "maximum", "USD/year"),
    Math.max(0, Math.round(worksheetTax(input, "married-filing-jointly", taxable)) - singles),
  );
}

export const ndMarriageGap = {
  path: "nd-marriage-credit",
  reason: "Exempt pension or benefit treatment changes the credit between the statute and worksheet (#703)",
};

/** Archived v2 formula (#673): wages and classified pensions without Social Security or Tier 1 benefits. */
export function ndMarriageWorksheetV2(reading?: "worksheet" | "statute"): CreditComponentDefinition {
  return {
    order: 10,
    scope: "state-unit",
    calculate: ({ input }, { params }) => {
      const incomes = input.filingUnit.adults.map(adult => {
        const worker = input.workers.find(w => w.workerId === adult.id);
        if (!worker) throw new CoverageError("workers", "Missing ND-1 spouse wages");
        const pension = adult.annualQualifyingPension ?? 0;
        const exclusions = ndPensionExclusions(adult);
        const worksheet = decimalSum(worker.federalIncomeWages, pension, -(exclusions.railroad ?? 0));
        return {
          worksheet: Math.round(worksheet),
          statute: Math.round(decimalSum(worksheet, -(exclusions.military ?? 0), -(exclusions.peaceOfficer ?? 0))),
        };
      });
      const lesser = Math.min(...incomes.map(i => i.worksheet));
      const amount = ndMarriageCredit(input, params, lesser);
      // The printed worksheet removes line 8. NDCC 57-38-01.28(4) limits pensions to ND-taxable income.
      const statutoryLesser = Math.min(...incomes.map(i => i.statute));
      if (reading === "worksheet" || statutoryLesser === lesser) return { amount };
      const statutoryCredit = ndMarriageCredit(input, params, statutoryLesser);
      if (reading === "statute") return { amount: statutoryCredit };
      if (statutoryCredit === amount) return { amount };
      return {
        amount: Math.min(statutoryCredit, amount),
        unresolvedEntitlement: ndMarriageGap,
      };
    },
  };
}

/** Current v3 formula (#703): separates printed benefit reallocation from statutory NDCC §57-38-01.28(4)(a) income. */
export function ndMarriageWorksheet(reading?: "worksheet" | "statute"): CreditComponentDefinition {
  return {
    order: 10,
    scope: "state-unit",
    calculate: ({ input }, { params }) => {
      const adults = input.filingUnit.adults;
      const classified = adults.map(adult => ({ adult, ...ndPensionClassification(adult) }));
      if (Math.round(input.base.taxableIncome) <= number(params, "joint-taxable-income-above", "USD/year"))
        return { amount: 0 };
      const workers = adults.map(adult => {
        const worker = input.workers.find(w => w.workerId === adult.id);
        if (!worker) throw new CoverageError("workers", "Missing ND-1 spouse wages");
        return worker;
      });
      const benefitAdjustments = ndWorksheetBenefitAdjustments(adults);
      const score = (exclusionsList: readonly NonNullable<(typeof adults)[number]["ndPensionExclusions"]>[]) => {
        const incomes = adults.map((adult, i) => {
          const pension = adult.annualQualifyingPension ?? 0;
          const exclusions = exclusionsList[i];
          const railroad = exclusions.railroad ?? 0;
          // Printed worksheet adds Form 1040 line 6b and subtracts ND-1 lines 8 and 15.
          const worksheet = decimalSum(workers[i].federalIncomeWages, pension, -railroad, benefitAdjustments[i]);
          // NDCC §57-38-01.28(4)(a) counts only income included in ND taxable income (exempt benefits = $0).
          const statute = decimalSum(
            workers[i].federalIncomeWages,
            pension,
            -railroad,
            -(exclusions.military ?? 0),
            -(exclusions.peaceOfficer ?? 0),
          );
          return { worksheet: Math.round(worksheet), statute: Math.round(statute) };
        });
        const amount = ndMarriageCredit(input, params, Math.min(...incomes.map(i => i.worksheet)));
        const statutoryCredit = ndMarriageCredit(input, params, Math.min(...incomes.map(i => i.statute)));
        return { amount, statutoryCredit };
      };
      const unclassified = classified.find(c => c.unclassified);
      if (unclassified) {
        let combinations: NonNullable<(typeof adults)[number]["ndPensionExclusions"]>[][] = [[]];
        for (const adult of adults) {
          const options = ndAdmissiblePensionExclusions(adult);
          combinations = combinations.flatMap(prefix => options.map(opt => [...prefix, opt]));
        }
        const first = score(combinations[0]);
        const target = reading === "statute" ? first.statutoryCredit : first.amount;
        const invariant = combinations.every(combo => {
          const r = score(combo);
          if (reading === "worksheet") return r.amount === target;
          if (reading === "statute") return r.statutoryCredit === target;
          return r.amount === target && r.statutoryCredit === target;
        });
        if (!invariant)
          throw new CoverageError(
            "annualQualifyingPension",
            `Classify ${unclassified.adult.id}'s ND-1 pension exclusions (#703)`,
          );
        return { amount: target };
      }
      const { amount, statutoryCredit } = score(classified.map(c => c.exclusions));
      if (reading === "worksheet") return { amount };
      if (reading === "statute") return { amount: statutoryCredit };
      if (statutoryCredit === amount) return { amount };
      return {
        amount: Math.min(statutoryCredit, amount),
        unresolvedEntitlement: ndMarriageGap,
      };
    },
  };
}

export const worksheetCredits: CreditRegistry = {
  "mn-marriage-penalty-credit": {
    order: 10,
    scope: "state-unit",
    calculate: ({ input }, { params }) => {
      const lesser = lesserEarnings(input);
      const taxable = Math.round(input.base.taxableIncome);
      if (
        lesser < number(params, "minimum-lesser-earnings", "USD/year") ||
        taxable < number(params, "minimum-joint-taxable-income", "USD/year")
      )
        return { amount: 0 };
      const table = lesser < number(params, "direct-formula-lesser-earnings-from", "USD/year");
      const earningsWidth = positive(params, "lesser-earnings-table-width", "USD/year");
      const incomeWidth = positive(params, "joint-income-table-width", "USD/year");
      const tableStart = number(params, "joint-income-table-start", "USD/year");
      const income = table
        ? tableStart +
          Math.floor(
            (Math.min(taxable, number(params, "table-last-open-column-from", "USD/year")) - tableStart) / incomeWidth,
          ) *
            incomeWidth +
          incomeWidth / 2
        : taxable;
      const split = Math.max(
        0,
        (table ? Math.floor(lesser / earningsWidth) * earningsWidth + earningsWidth / 2 : lesser) -
          number(params, "half-joint-standard", "USD/year"),
      );
      if (income <= split) return { amount: 0 };
      const jointTax = table ? worksheetTax(input, "married-filing-jointly", income) : input.schedule.scheduleTax;
      // The publisher's table algorithm retains cents; direct form lines 12 and 16 are separate dollar entries.
      const brackets = table ? "brackets" : "m1ma-direct-brackets";
      const singleA = worksheetTax(input, "single", split, brackets);
      const singleB = worksheetTax(input, "single", income - split, brackets);
      const singles = table ? singleA + singleB : round(singleA) + round(singleB);
      return { amount: Math.min(number(params, "maximum", "USD/year"), Math.max(0, Math.round(jointTax - singles))) };
    },
  },
  "nd-marriage-penalty-worksheet": {
    order: 10,
    scope: "state-unit",
    calculate: ({ input }, { params }) => {
      const lesser = lesserEarnings(input);
      return { amount: ndMarriageCredit(input, params, lesser) };
    },
  },
  "nd-marriage-penalty-worksheet-v2": ndMarriageWorksheetV2(),
  "nd-marriage-penalty-worksheet-v3": ndMarriageWorksheet(),
  "mn-alternative-minimum-tax": {
    order: 0,
    scope: "state-unit",
    calculate: ({ input }, program) => {
      // Older isolated P6c callers can omit the schedule line when their return owes zero AMT.
      if (input.schedule.returnLines[program.id] === undefined) {
        try {
          const tax = minnesotaMinimumTax(
            input,
            program.params,
            federalLines(input).adjustedGrossIncome,
            input.schedule.scheduleTax,
          );
          if (tax.additional > 0)
            throw new CoverageError(program.program, "Missing M1MT line 29 from the state schedule");
        } catch (error) {
          if (error instanceof ScheduleGap) throw new CoverageError(program.program, error.message);
          throw error;
        }
      }
      return { amount: 0 };
    },
  },
};
