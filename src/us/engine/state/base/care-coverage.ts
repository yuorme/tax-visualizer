import type { StateBaseInput } from "../../../contracts/stages.ts";
import type { FederalData } from "../../../data/schema.ts";
import { netCareExpense, section21Expenses } from "../../federal/care.ts";
import { CoverageError, type Fields, number, program } from "../../federal/parameters.ts";
import { grossWages } from "../credits/regions/w/common.ts";
import { claimedDependents, unmodelled } from "../credits/shared.ts";
import { federalLines } from "./shared.ts";

/** CA and CO use the tentative line; Oregon also needs net expenses and the lower earner.
 * Standalone state-stage callers can supply a return without the deciding Form 2441 lines. */
export function westCareWorksheet(
  input: Pick<StateBaseInput, "filingUnit" | "federal">,
  federal: FederalData | undefined,
  required: readonly string[],
) {
  const unit = input.filingUnit;
  const lines = (input.federal.pass === "final" ? input.federal.lines : input.federal.linesBeforeIncomeTaxSalt)
    .additionalLines;
  if (!unit.paScheduleDC && !unit.dependentCare?.persons.length) return lines;
  if (required.every(field => Number.isFinite(lines[field]))) return lines;
  if (federal) {
    const rule = program(federal, "incomeTax", "us-federal-child-dependent-care-credit-v1", unit.filingStatus);
    if (!section21Expenses(unit, rule.params).length) return lines;
  }
  throw new CoverageError(
    "dependentCare",
    "The state worksheet requires the federal Form 2441 lines. See https://github.com/yuorme/tax-visualizer/issues/669.",
  );
}

function possibleNewMexicoCare(input: StateBaseInput, params: Fields) {
  if (grossWages(input) > number(params, "modified-gross-income-maximum", "USD/year")) return false;
  const unit = input.filingUnit;
  if (unit.paScheduleDC) return unit.paScheduleDC.qualifyingExpenses.some(amount => amount > 0);
  const limit = number(params, "child-age-exclusive", "years");
  return unit.dependentCare?.persons.some(person => {
    const member = unit.dependents.find(d => d.id === person.personId);
    // PIT-RC tests December age. Outside the roster, age during care gives a lower bound.
    return (member?.age ?? person.ageAtCare) < limit && netCareExpense(person) > 0;
  });
}

function possibleNebraskaParentCredit(input: StateBaseInput, params: Fields) {
  const income = federalLines(input).modifiedAdjustedGrossIncome;
  if (income > number(params, "second-income-ceiling", "USD/year")) return false;
  const unit = input.filingUnit;
  const dependents = claimedDependents(input);
  const size = unit.adults.length + dependents.length;
  const poverty =
    number(params, "poverty-first-person", "USD/year") +
    (size - 1) * number(params, "poverty-additional-person", "USD/year");
  const povertyException = income <= poverty * number(params, "poverty-rate-exception", "fraction");
  return dependents.some(
    child =>
      child.age <= number(params, "child-age-through", "years") &&
      (povertyException ||
        (child.neQualifyingCareProgram ?? unit.dependentCare?.persons.some(person => person.personId === child.id))),
  );
}

/** Evaluate deferred programs against household facts before choosing or ranking a state return. */
export function checkDeferredCare(input: StateBaseInput, federal?: FederalData) {
  const unit = input.filingUnit;
  const claim = unit.dependentCare ?? unit.paScheduleDC;
  if (input.data.jurisdiction === "US-MN" && unit.mnClaimsLicensedDayCareExpenses)
    throw new CoverageError(
      "mnClaimsLicensedDayCareExpenses",
      "The licensed operator election needs the separate M1CD deemed-expense worksheet. https://github.com/yuorme/tax-visualizer/issues/669",
    );
  if (input.data.jurisdiction === "US-IA" && unit.iaClaimsEarlyChildhoodDevelopment)
    throw new CoverageError(
      "iaClaimsEarlyChildhoodDevelopment",
      "The elected early childhood development credit requires separately classified expenses and precludes the care credit. https://github.com/yuorme/tax-visualizer/issues/669",
    );
  const excluded = claim?.excludedDependentCareBenefits ?? 0;
  if (excluded && ["US-IA", "US-MN", "US-WI"].includes(input.data.jurisdiction) && federal) {
    const fsa = program(federal, "incomeTax", "us-federal-dependent-care-fsa-v1", unit.filingStatus);
    if (excluded > number(fsa.params, "annual-exclusion-limit", "USD/year"))
      throw new CoverageError(
        "excludedDependentCareBenefits",
        "Enter the benefits already excluded from wages, within the section 129 limit. Payroll elections are tracked at https://github.com/yuorme/tax-visualizer/issues/667",
      );
  }
  // Nebraska's parent credit can apply without any care payments.
  if (!claim && !unit.dependents.length) return;
  const hasSection21Payments = () => {
    if (!claim) return false;
    if (unit.paScheduleDC) return unit.paScheduleDC.qualifyingExpenses.some(amount => amount > 0);
    if (!unit.dependentCare?.persons.some(p => netCareExpense(p) > 0)) return false;
    // Direct base callers can omit federal data. Preserve a gap when qualification cannot be resolved.
    if (!federal) return true;
    const rule = program(federal, "incomeTax", "us-federal-child-dependent-care-credit-v1", unit.filingStatus);
    return section21Expenses(unit, rule.params).some(amount => amount > 0);
  };
  for (const set of [input.data.incomeTax.base, input.data.incomeTax.credits]) {
    if (set.status !== "available") continue;
    for (const rule of set.programs) {
      if (!rule.filingStatuses.includes(unit.filingStatus)) continue;
      // A federal exclusion above the state limit can also require a wage addback without any credit claim.
      if (
        rule.params["covered-federal-care-exclusion-through"] &&
        (claim?.excludedDependentCareBenefits ?? 0) >
          number(rule.params, "covered-federal-care-exclusion-through", "USD/year")
      )
        throw new CoverageError(
          rule.id,
          "The entered federal care exclusion needs a state wage or care worksheet calculation. Coverage is deferred (#669, https://github.com/yuorme/tax-visualizer/issues/669).",
        );
      const trigger = rule.params["coverage-trigger"];
      if (!trigger || !unmodelled(rule)) continue;
      switch (trigger) {
        case "nm-child-day-care":
          if (!claim || !possibleNewMexicoCare(input, rule.params)) continue;
          break;
        case "ne-parent-care":
          if (!possibleNebraskaParentCredit(input, rule.params)) continue;
          break;
        case "qualifying-care-expenses":
          if (!hasSection21Payments()) continue;
          break;
        default:
          throw new CoverageError(rule.id, "Unrecognized deferred care eligibility rule");
      }
      throw new CoverageError(
        rule.id,
        "This household may qualify for a deferred care benefit or require a state income adjustment. See #669 (https://github.com/yuorme/tax-visualizer/issues/669).",
      );
    }
  }
}
