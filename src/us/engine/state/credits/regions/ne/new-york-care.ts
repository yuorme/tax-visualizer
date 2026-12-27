import { type FilingUnit, federallyClaimable } from "../../../../../contracts/household.ts";
import { annualCarePeople, careEarnings, netCareExpense } from "../../../../federal/care.ts";
import type { Fields } from "../../../../federal/parameters.ts";
import { decimalProduct, decimalSum } from "../../../../wage-arithmetic.ts";
import { roundProduct, roundShare } from "../../../federal-deduction/rounding.ts";
import { hasForm2441Lines } from "../../form-2441-match.ts";
import { CoverageError, federalLines, number, positive, requiredCredit } from "../../shared.ts";
import type { CreditRegistry } from "../../types.ts";
import { claimed, roundedPercentOf } from "./common.ts";

const facts = "https://github.com/yuorme/tax-visualizer/issues/700";

// For a recipient outside the roster, age during service bounds year-end eligibility.
function expenses(unit: FilingUnit, ageUnder: number, halfYear: number, upper: boolean, childrenOnly = false) {
  if (unit.paScheduleDC && !upper) return [];
  const entered = unit.dependentCare?.persons ?? [];
  const annual = annualCarePeople(unit);
  // Keep column-specific December answers for people outside the household.
  const people = annual?.map(p => entered.find(row => row.personId === p.personId) ?? p) ?? entered;
  const payments = people
    .filter(p => {
      const child = unit.dependents.find(d => d.id === p.personId);
      const spouse = unit.adults.some(a => a.id === p.personId);
      if (spouse && (childrenOnly || unit.adults.length < 2 || !p.incapableOfSelfCare)) return false;
      const resident = p.residenceTestMet ?? (!child || child.age === 0 || child.monthsInHome > halfYear);
      if (!resident || child?.providedOverHalfOwnSupport) return false;
      // NYC requires the taxpayer's own dependent. A child released to the other parent
      // still counts for the state credit and for the denominator of the city allocation.
      if (childrenOnly && (!child || !claimed(child))) return false;
      if (!childrenOnly && p.incapableOfSelfCare) return true;
      const decemberAge =
        p.nyAgeAtYearEnd === p.ageAtCare || p.nyAgeAtYearEnd === p.ageAtCare + 1 ? p.nyAgeAtYearEnd : undefined;
      return (child?.age ?? decemberAge ?? p.ageAtCare + (upper ? 0 : 1)) < ageUnder;
    })
    .map(netCareExpense);
  // The family ceiling counts qualifying individuals, even with no payment for that child.
  if (!childrenOnly && !annual)
    for (const d of unit.dependents) {
      if (people.some(p => p.personId === d.id) || d.providedOverHalfOwnSupport) continue;
      if (
        d.age < ageUnder &&
        (d.age === 0 || d.monthsInHome > halfYear) &&
        (d.eitcQualifyingChild || d.childTaxCreditQualifyingChild || d.otherDependentCreditEligible)
      )
        payments.push(0);
    }
  return unit.paScheduleDC ? [...unit.paScheduleDC.qualifyingExpenses, ...payments] : payments;
}

function stateAward(count: number, paid: number, earnings: number, agi: number, params: Fields) {
  if (!count) return 0;
  const caps = params["expense-caps-by-person-count"];
  if (!Array.isArray(caps) || !caps.length)
    throw new CoverageError("ny-dependent-care-2026", "Missing IT-216 expense caps");
  const cap = number({ cap: caps[Math.min(count, caps.length) - 1] }, "cap", "USD/year");
  // Section 606(c-2) excludes reimbursements from payments. It does not subtract them again from the cap.
  const basis = Math.min(Math.round(paid), cap, earnings);
  const excess = Math.max(0, agi - number(params, "rate-reduction-start", "USD/year"));
  const rate = Math.max(
    number(params, "minimum-rate", "percent"),
    decimalSum(
      number(params, "initial-rate", "percent"),
      -decimalProduct(excess, number(params, "rate-reduction-per-agi-dollar-percentage-points", "percent")),
    ),
  );
  const steps = Math.floor(
    Math.max(0, agi - number(params, "credit-phaseout-start", "USD/year")) /
      positive(params, "credit-phaseout-step", "USD/year"),
  );
  return Math.max(0, roundedPercentOf(basis, rate) - steps * number(params, "credit-reduction-per-step", "USD/year"));
}

export const newYorkCare: CreditRegistry = {
  "ny-dependent-care-2026": {
    scope: "filing-unit",
    order: 101,
    calculate: ({ input }, { params, id }) => {
      const unit = input.filingUnit;
      if (unit.adults.some(federallyClaimable)) return { amount: 0 };
      // Section 606(c-2)(2)(C),(D) defines actual employee compensation, including for students.
      const earnings = Math.round(Math.min(...input.workers.map(w => careEarnings(unit, w))));
      const agi = Math.round(input.base.adjustedGrossIncome);
      const age = number(params, "qualifying-child-age-under", "years");
      const halfYear = number(params, "ordinary-half-year-months", "months");
      const sheet = unit.nyCareWorksheet;
      if (sheet) return { amount: stateAward(sheet.qualifyingPersons, sheet.netExpenses, earnings, agi, params) };
      const award = (payments: number[]) => stateAward(payments.length, decimalSum(...payments), earnings, agi, params);
      const lower = award(expenses(unit, age, halfYear, false));
      let possible = expenses(unit, age, halfYear, true);
      const lines = federalLines(input).additionalLines;
      if (!unit.dependentCare?.persons.length && !unit.paScheduleDC && hasForm2441Lines(lines)) {
        // A standalone federal return need not carry recipient IDs or year-end ages.
        // The federal expense ceiling can hide unreimbursed expenses above line 3.
        const caps = params["expense-caps-by-person-count"];
        if (!Array.isArray(caps) || !caps.length) throw new CoverageError(id, "Missing IT-216 expense caps");
        const roster = possible.length;
        const count = Math.min(caps.length, (lines.careQualifyingPersons ?? caps.length) + roster);
        possible = Array.from({ length: count }, (_, i) => (i ? 0 : (lines.careNetExpenses ?? earnings)));
      }
      if (lower !== award(possible))
        throw new CoverageError(id, `Identify the care recipients and their year-end ages for IT-216. See ${facts}.`);
      return { amount: lower };
    },
  },
  "nyc-dependent-care-inventory": {
    scope: "filing-unit",
    order: 102,
    calculate: (env, { params, id }) => {
      const agi = Math.round(federalLines(env.input).adjustedGrossIncome);
      // NYC Administrative Code §11-1706(e)(1)(B) reaches zero at the upper endpoint itself.
      const cutoff = number(params, "federal-agi-cap", "USD/year");
      if (agi >= cutoff) return { amount: 0 };
      const unit = env.input.filingUnit;
      const residence = unit.nycCareResidence;
      if (residence === "nonresident") return { amount: 0 };
      const state = requiredCredit(env.applied, "ny-dependent-care-2026");
      if (!state) return { amount: 0 };
      const ny = env.input.data.incomeTax.credits;
      const rule = ny.status === "available" && ny.programs.find(p => p.id === "ny-dependent-care-2026");
      if (!rule) throw new CoverageError(id, "Missing New York state care worksheet");
      const halfYear = number(rule.params, "ordinary-half-year-months", "months");
      const cityAge = number(params, "child-age-under", "years");
      const stateAge = number(rule.params, "qualifying-child-age-under", "years");
      const sheet = unit.nyCareWorksheet;
      const youngDependents = unit.dependents.filter(d => {
        const person = unit.dependentCare?.persons.find(p => p.personId === d.id);
        return (
          claimed(d) &&
          d.age < cityAge &&
          !d.providedOverHalfOwnSupport &&
          (person?.residenceTestMet ?? (d.age === 0 || d.monthsInHome > halfYear))
        );
      }).length;
      const knownYoung = sheet
        ? (sheet.underFourDependentExpenses ??
          (youngDependents === sheet.qualifyingPersons ? sheet.netExpenses : undefined))
        : decimalSum(...expenses(unit, cityAge, halfYear, true, true));
      const young = knownYoung ?? (youngDependents ? (sheet?.netExpenses ?? 0) : 0);
      if (!young) return { amount: 0 };
      const total = (upper: boolean) => sheet?.netExpenses ?? decimalSum(...expenses(unit, stateAge, halfYear, upper));
      const scale = 10 ** number(params, "under-four-expense-ratio-decimals", "count");
      const fullThrough = number(params, "state-credit-percent-full-through-agi", "USD/year");
      const percent = number(params, "maximum-state-credit-percent", "percent");
      const remaining = cutoff - Math.max(fullThrough, agi);
      const city = (numerator: number, denominator: number) => {
        const share = roundShare(scale, numerator, Math.max(young, denominator)) / scale;
        return roundShare(roundProduct(state, share), percent * remaining, 100 * (cutoff - fullThrough));
      };
      const high = city(young, total(false));
      if (high && residence === undefined)
        throw new CoverageError(id, `Confirm NYC residency for a city care credit of up to $${high}. See ${facts}.`);
      const low = city(knownYoung ?? 0, total(true));
      // Part-year residents offset city tax first, then prorate the excess (IT-216-I Worksheet 2).
      const applied = (credit: number, upper: boolean) => {
        if (typeof residence !== "object") return credit;
        const offset = Math.min(credit, residence.cityTax ?? (upper ? credit : 0));
        const precision = 10 ** number(params, "resident-income-ratio-decimals", "count");
        const ratio = roundProduct(precision, residence.residentIncomeShare ?? (upper ? 1 : 0)) / precision;
        return offset + roundProduct(credit - offset, ratio);
      };
      const amount = applied(low, false);
      const maximum = applied(high, true);
      if (amount !== maximum) {
        const federal = federalLines(env.input).additionalLines.dependentCareCredit;
        const standard =
          env.input.elections.federal === "standard" && federal !== undefined
            ? ` Federal care credit with the standard deduction is $${federal}.`
            : "";
        throw new CoverageError(
          id,
          `NY state care credit $${state}. NYC care credit $${amount} to $${maximum}.${standard} Complete the city worksheet. See ${facts}.`,
        );
      }
      return { amount };
    },
  },
};
