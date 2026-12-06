import { type FilingUnit, federallyClaimable } from "../../../../../contracts/household.ts";
import { netCareExpense } from "../../../../federal/care.ts";
import type { Fields } from "../../../../federal/parameters.ts";
import { decimalProduct, decimalSum } from "../../../../wage-arithmetic.ts";
import { roundProduct, roundShare } from "../../../federal-deduction/rounding.ts";
import { hasForm2441Lines } from "../../form-2441-match.ts";
import { CoverageError, federalLines, number, positive, requiredCredit, upperRow } from "../../shared.ts";
import type { CreditRegistry } from "../../types.ts";
import { roundedPercentOf } from "./common.ts";

const facts = "https://github.com/yuorme/tax-visualizer/issues/700";

// A released dependent can appear only on the care claim. At the birthday boundary,
// age during service alone establishes an upper bound on year-end eligibility.
function expenses(unit: FilingUnit, ageUnder: number, halfYear: number, upper: boolean, childrenOnly = false) {
  if (unit.paScheduleDC) return upper ? unit.paScheduleDC.qualifyingExpenses : [];
  const people = unit.dependentCare?.persons ?? [];
  const payments = people
    .filter(p => {
      const child = unit.dependents.find(d => d.id === p.personId);
      const spouse = unit.adults.some(a => a.id === p.personId);
      if (spouse && (childrenOnly || unit.adults.length < 2 || !p.incapableOfSelfCare)) return false;
      const resident = p.residenceTestMet ?? (!child || child.age === 0 || child.monthsInHome > halfYear);
      if (!resident || child?.providedOverHalfOwnSupport) return false;
      // NYC requires the taxpayer's own dependent. A care-only child released to the other parent
      // still counts for the state credit and for the denominator of the city allocation.
      if (childrenOnly && !child) return false;
      if (!childrenOnly && p.incapableOfSelfCare) return true;
      return (child?.age ?? p.ageAtCare + (upper ? 0 : 1)) < ageUnder;
    })
    .map(netCareExpense);
  // The family ceiling counts qualifying individuals, even with no payment for that child.
  if (!childrenOnly)
    for (const d of unit.dependents) {
      if (people.some(p => p.personId === d.id) || d.providedOverHalfOwnSupport) continue;
      if (
        d.age < ageUnder &&
        (d.age === 0 || d.monthsInHome > halfYear) &&
        (d.eitcQualifyingChild || d.childTaxCreditQualifyingChild || d.otherDependentCreditEligible)
      )
        payments.push(0);
    }
  return payments;
}

function stateAward(eligible: number[], earnings: number, agi: number, params: Fields) {
  if (!eligible.length) return 0;
  const caps = params["expense-caps-by-person-count"];
  if (!Array.isArray(caps) || !caps.length)
    throw new CoverageError("ny-dependent-care-2026", "Missing IT-216 expense caps");
  const cap = number({ cap: caps[Math.min(eligible.length, caps.length) - 1] }, "cap", "USD/year");
  // Section 606(c-2) excludes reimbursements from payments. It does not subtract them again from the cap.
  const basis = Math.min(Math.round(decimalSum(...eligible)), cap, earnings);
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
      const earnings = Math.round(Math.min(...input.workers.map(w => w.federalIncomeWages)));
      const agi = Math.round(input.base.adjustedGrossIncome);
      const age = number(params, "qualifying-child-age-under", "years");
      const halfYear = number(params, "ordinary-half-year-months", "months");
      const lower = stateAward(expenses(unit, age, halfYear, false), earnings, agi, params);
      let possible = expenses(unit, age, halfYear, true);
      const lines = federalLines(input).additionalLines;
      if (!unit.dependentCare?.persons.length && !unit.paScheduleDC && hasForm2441Lines(lines)) {
        // A standalone federal return need not carry recipient IDs or year-end ages.
        // The federal expense ceiling can hide unreimbursed expenses above line 3.
        const caps = params["expense-caps-by-person-count"];
        if (!Array.isArray(caps) || !caps.length) throw new CoverageError(id, "Missing IT-216 expense caps");
        const count = Math.min(caps.length, lines.careQualifyingPersons ?? caps.length);
        possible = Array.from({ length: count }, (_, i) => (i ? 0 : (lines.careNetExpenses ?? earnings)));
      }
      if (lower !== stateAward(possible, earnings, agi, params))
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
      if (agi >= number(params, "federal-agi-cap", "USD/year")) return { amount: 0 };
      const state = requiredCredit(env.applied, "ny-dependent-care-2026");
      const unit = env.input.filingUnit;
      if (!state) return { amount: 0 };
      const ny = env.input.data.incomeTax.credits;
      const rule = ny.status === "available" && ny.programs.find(p => p.id === "ny-dependent-care-2026");
      if (!rule) throw new CoverageError(id, "Missing New York state care worksheet");
      const halfYear = number(rule.params, "ordinary-half-year-months", "months");
      const young = decimalSum(...expenses(unit, number(params, "child-age-under", "years"), halfYear, true, true));
      if (!young) return { amount: 0 };
      // Minimize the denominator for an upper bound, retaining all possible under-four payments.
      const total = Math.max(
        young,
        decimalSum(...expenses(unit, number(rule.params, "qualifying-child-age-under", "years"), halfYear, false)),
      );
      const scale = 10 ** number(params, "under-four-expense-ratio-decimals", "count");
      const share = roundShare(scale, young, total) / scale;
      const row =
        agi > number(params, "state-credit-percent-full-through-agi", "USD/year") &&
        upperRow(params, "percentage-table-over-through", agi);
      if (row === undefined) throw new CoverageError(id, "Missing NYC income band");
      const rate = row
        ? number(row, "state-credit-percent", "percent")
        : number(params, "maximum-state-credit-percent", "percent");
      const city = roundedPercentOf(roundProduct(state, share), rate);
      if (city)
        throw new CoverageError(
          id,
          `Confirm NYC residency and the under-four children claimed as dependents for a city care credit of up to $${city}. See ${facts}.`,
        );
      return { amount: 0 };
    },
  },
};
