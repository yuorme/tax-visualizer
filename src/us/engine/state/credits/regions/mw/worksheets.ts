import type { Fields } from "../../../../federal/parameters.ts";
import { decimalSum } from "../../../../wage-arithmetic.ts";
import { ndPensionExclusions, ndRetirementLines, ndWorksheetBenefits } from "../../../north-dakota-pension.ts";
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
  reason: "Exempt military or peace-officer pension changes the credit between the statute and worksheet (#703)",
};

export function ndMarriageWorksheet(reading?: "worksheet" | "statute"): CreditComponentDefinition {
  return {
    order: 10,
    scope: "state-unit",
    calculate: ({ input }, { params }) => {
      const { adults } = input.filingUnit;
      const unknown = adults.some(a => a.annualQualifyingPension && !a.ndPensionExclusions);
      // If any filed pension line can vary, the return already needs this classification.
      // Otherwise each unclassified payment is below one dollar, so its endpoints span every rounded income.
      if (unknown) ndRetirementLines(input.filingUnit);
      const incomes = adults.map(adult => {
        const worker = input.workers.find(w => w.workerId === adult.id);
        if (!worker) throw new CoverageError("workers", "Missing ND-1 spouse wages");
        const pension = adult.annualQualifyingPension ?? 0;
        const exclusions = ndPensionExclusions(adult, false);
        const worksheet = decimalSum(worker.federalIncomeWages, pension);
        return {
          worksheet,
          statute: decimalSum(worksheet, -(exclusions.military ?? 0), -(exclusions.peaceOfficer ?? 0)),
          unknown: adult.ndPensionExclusions ? 0 : pension,
        };
      });
      function awards(rule: "worksheet" | "statute", adjustments: number[]) {
        const lesser = Math.min(...incomes.map((i, n) => Math.round(decimalSum(i[rule], adjustments[n]))));
        const amount = ndMarriageCredit(input, params, lesser);
        const low = Math.min(...incomes.map((i, n) => Math.round(decimalSum(i[rule], adjustments[n], -i.unknown))));
        return low === lesser ? [amount] : [amount, ndMarriageCredit(input, params, low)];
      }
      const adjustments = ndWorksheetBenefits(input.filingUnit);
      const rules = reading ? [reading] : (["worksheet", "statute"] as const);
      const byRule = rules.map(rule => adjustments.map(column => awards(rule, column)));
      const amounts = byRule.flat(2);
      const amount = Math.min(...amounts);
      if (amount === Math.max(...amounts)) return { amount };
      const classificationChangesCredit = byRule.flat().some(credits => credits.some(value => value !== credits[0]));
      const allocationChangesCredit = byRule.some(columns => columns.some(c => c[0] !== columns[0][0]));
      const gap = classificationChangesCredit
        ? { path: "annualQualifyingPension", reason: "Classify the pension that can change ND qualified income (#703)" }
        : allocationChangesCredit
          ? {
              path: "ndBenefitAllocation",
              reason: "Spouse allocation of the rounded ND-1 benefit lines changes the credit (#703)",
            }
          : ndMarriageGap;
      return { amount, unresolvedEntitlement: gap };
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
  "nd-marriage-penalty-worksheet-v2": ndMarriageWorksheet(),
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
