import type { Fields } from "../../../../federal/parameters.ts";
import { decimalSum } from "../../../../wage-arithmetic.ts";
import { pensionClass } from "../../../base/regions/mw/retirement.ts";
import { roundShare } from "../../../federal-deduction/rounding.ts";
import {
  invariantAcrossNdPensionClassifications,
  ndPensionClassification,
  ndPensionExclusions,
  ndSubtractions,
  ndWorksheetBenefitAdjustments,
} from "../../../north-dakota-pension.ts";
import { minnesotaMinimumTax } from "../../../schedules/minnesota.ts";
import { round, ScheduleGap } from "../../../schedules/parameters.ts";
import { CoverageError, federalLines, number, positive } from "../../shared.ts";
import type { CreditComponentDefinition, CreditInput, CreditRegistry } from "../../types.ts";
import { lesserEarnings, worksheetTax } from "./helpers.ts";

function ndMarriageCredit(
  input: CreditInput,
  params: Fields,
  lesser: number,
  taxable = Math.round(input.base.taxableIncome),
) {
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
  reason: "Exempt pension or benefit treatment changes the credit between the statute and worksheet (#737)",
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
      const ordinarySubtractions = ndSubtractions(adults).total;
      const score = (candidateAdults: readonly (typeof adults)[number][], taxable: number) => {
        const incomes = candidateAdults.map((adult, i) => {
          const pension = adult.annualQualifyingPension ?? 0;
          const exclusions = adult.ndPensionExclusions ?? {};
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
        const amount = ndMarriageCredit(input, params, Math.min(...incomes.map(i => i.worksheet)), taxable);
        const statutoryCredit = ndMarriageCredit(input, params, Math.min(...incomes.map(i => i.statute)), taxable);
        return { amount, statutoryCredit };
      };
      const unclassified = classified.find(c => c.unclassified);
      if (unclassified) {
        const cap = input.schedule.taxBeforeCredits;
        const line1b = input.base.returnLines.ndFederalTaxableIncome;
        const gap = {
          path: "annualQualifyingPension",
          reason: `Classify ${unclassified.adult.id}'s ND-1 pension exclusions (#739)`,
        };
        const invariant = invariantAcrossNdPensionClassifications({
          adults,
          workers: input.workers,
          evaluate: candidateAdults => {
            const sub = ndSubtractions(candidateAdults).total;
            const taxable =
              line1b !== undefined
                ? Math.max(0, line1b - sub)
                : Math.max(0, Math.round(input.base.taxableIncome) - (sub - ordinarySubtractions));
            const { amount, statutoryCredit } = score(candidateAdults, taxable);
            if (reading === "worksheet") return { applied: Math.min(amount, cap), min: amount, max: amount };
            if (reading === "statute")
              return { applied: Math.min(statutoryCredit, cap), min: statutoryCredit, max: statutoryCredit };
            const wsApplied = Math.min(amount, cap);
            const stApplied = Math.min(statutoryCredit, cap);
            if (wsApplied !== stApplied) return undefined;
            return {
              applied: wsApplied,
              min: Math.min(amount, statutoryCredit),
              max: Math.max(amount, statutoryCredit),
            };
          },
          same: (a, b) => a.applied === b.applied,
          skipPartial: () => cap === 0,
        });
        if (!invariant) throw new CoverageError(gap.path, gap.reason);
        const min = Math.min(...invariant.outcomes.map(o => o.min));
        const max = Math.max(...invariant.outcomes.map(o => o.max));
        if (min === max) return { amount: min };
        return { amount: min, unresolvedEntitlement: gap };
      }
      const { amount, statutoryCredit } = score(adults, Math.round(input.base.taxableIncome));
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

function marriageRange(input: CreditInput) {
  const { adults } = input.filingUnit;
  const taxable = decimalSum(...adults.map(a => a.socialSecurityBenefits?.taxable ?? 0));
  const earned = adults.map(a => {
    const pension =
      pensionClass(a, true, input.jurisdictionInputs) === "railroad" ? 0 : (a.annualQualifyingPension ?? 0);
    const wages = input.workers.find(w => w.workerId === a.id)?.federalIncomeWages ?? 0;
    return Math.round(wages) + Math.round(pension);
  });
  const net = adults.map(a => {
    const b = a.socialSecurityBenefits;
    const low = b ? Math.max(0, decimalSum(b.taxable, b.nontaxable ?? 0)) : 0;
    return [low, b?.nontaxable === undefined ? (b?.gross ?? 0) : low];
  });
  // Each share increases with its own Box 5 and decreases with the other.
  // The largest lesser income can occur inside the interval, at equal earnings.
  const bounds = earned.map((base, i) =>
    net[i].map((own, j) => {
      const total = decimalSum(own, net[1 - i][1 - j]);
      return base + (total ? roundShare(taxable, own, total) : 0);
    }),
  );
  const low = Math.min(...bounds.map(b => b[0]));
  const high = Math.min(...bounds.map(b => b[1]), Math.round((earned[0] + earned[1] + taxable) / 2));
  return [low, high];
}

function marriageCredit(input: CreditInput, params: Fields, taxable: number, lesser: number) {
  if (lesser < number(params, "minimum-lesser-earnings", "USD/year")) return 0;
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
  if (income <= split) return 0;
  const jointTax = table ? worksheetTax(input, "married-filing-jointly", income) : input.schedule.scheduleTax;
  // The publisher's table algorithm retains cents; direct form lines 12 and 16 are separate dollar entries.
  const brackets = table ? "brackets" : "m1ma-direct-brackets";
  const singleA = worksheetTax(input, "single", split, brackets);
  const singleB = worksheetTax(input, "single", income - split, brackets);
  const singles = table ? singleA + singleB : round(singleA) + round(singleB);
  return Math.min(number(params, "maximum", "USD/year"), Math.max(0, Math.round(jointTax - singles)));
}

export const worksheetCredits: CreditRegistry = {
  "mn-marriage-penalty-credit": {
    order: 10,
    scope: "state-unit",
    calculate: ({ input }, { params }) => {
      const taxable = Math.round(input.base.taxableIncome);
      if (taxable < number(params, "minimum-joint-taxable-income", "USD/year")) return { amount: 0 };
      if (input.base.returnLines.mnRetirement === undefined)
        return { amount: marriageCredit(input, params, taxable, lesserEarnings(input)) };
      const [low, high] = marriageRange(input);
      const credit = (lesser: number) => marriageCredit(input, params, taxable, lesser);
      if (low === high) return { amount: credit(low) };
      const values = [credit(low), credit(high)];
      const width = positive(params, "lesser-earnings-table-width", "USD/year");
      const direct = number(params, "direct-formula-lesser-earnings-from", "USD/year");
      for (let row = (Math.floor(low / width) + 1) * width; row < high && row <= direct; row += width)
        values.push(credit(row));
      // Direct Part 2 compares two progressive single schedules. Their sum
      // is smallest at an even split, subject to the attainable range.
      const even = taxable / 2 + number(params, "half-joint-standard", "USD/year");
      if (even >= direct && even >= low && even <= high) values.push(credit(Math.floor(even)), credit(Math.ceil(even)));
      const min = Math.min(...values),
        max = Math.max(...values);
      const bound = input.jurisdictionInputs.mnMarriageBound;
      if (!bound && max !== min)
        return {
          amount: min,
          unresolvedEntitlement: { path: "nontaxable", reason: "M1MA needs both spouses’ Box 5 benefits (#696)" },
        };
      return { amount: bound === "maximum" ? max : min };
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
