import type { StateBaseInput } from "../../../contracts/stages.ts";
import type { FederalData } from "../../../data/schema.ts";
import { netCareExpense, section21Expenses } from "../../federal/care.ts";
import { CoverageError, number, program } from "../../federal/parameters.ts";
import { hasForm2441Lines } from "../credits/form-2441-match.ts";
import { federalLines, unmodelled } from "../credits/shared.ts";

/** A reconciled W-2 identifies the correct exclusion when a saved entry and the filed line disagree. */
export function massachusettsExclusions(input: StateBaseInput) {
  const unit = input.filingUnit;
  const entered = (unit.dependentCare ?? unit.paScheduleDC)?.excludedDependentCareBenefits;
  const filed = federalLines(input).additionalLines.careExcludedBenefits;
  if (entered === undefined || filed === undefined) return [entered ?? filed ?? 0];
  switch (unit.maForm1?.exclusionSource) {
    case "household":
      return [entered];
    case "filed":
      return [filed];
    default:
      return [entered, filed];
  }
}

/** Standalone state-stage callers can supply a return without the deciding Form 2441 lines. */
export function careWorksheet(
  input: Pick<StateBaseInput, "filingUnit" | "federal">,
  federal: FederalData | undefined,
  required: readonly string[],
  issue = 669,
  useFiledLines = false,
) {
  const unit = input.filingUnit;
  const lines = (input.federal.pass === "final" ? input.federal.lines : input.federal.linesBeforeIncomeTaxSalt)
    .additionalLines;
  if (required.every(field => Number.isFinite(lines[field]))) return lines;
  if (!useFiledLines || !hasForm2441Lines(lines)) {
    if (!unit.paScheduleDC && !unit.dependentCare?.persons.length) return lines;
    if (federal) {
      const rule = program(federal, "incomeTax", "us-federal-child-dependent-care-credit-v1", unit.filingStatus);
      if (!section21Expenses(unit, rule.params).length) return lines;
    }
  }
  throw new CoverageError(
    "dependentCare",
    `The state worksheet requires the federal Form 2441 lines. See https://github.com/yuorme/tax-visualizer/issues/${issue}.`,
  );
}

/** Positive filed Form 2441 amounts that show a federal care claim, and so a possible deferred state benefit. */
const filedCareLines = ["dependentCareCredit", "careTentativeCredit", "careNetExpenses", "careExpenseBasis"] as const;

/** Evaluate deferred programs against household facts before choosing or ranking a state return. */
export function checkDeferredCare(input: StateBaseInput, federal?: FederalData) {
  const unit = input.filingUnit;
  const claim = unit.dependentCare ?? unit.paScheduleDC;
  const excluded =
    input.data.jurisdiction === "US-MA"
      ? Math.max(...massachusettsExclusions(input))
      : Math.max(
          claim?.excludedDependentCareBenefits ?? 0,
          federalLines(input).additionalLines.careExcludedBenefits ?? 0,
        );
  if (
    excluded &&
    [
      "US-AR",
      "US-DE",
      "US-GA",
      "US-SC",
      "US-KY",
      "US-LA",
      "US-IA",
      "US-KS",
      "US-MA",
      "US-ME",
      "US-MN",
      "US-NE",
      "US-NJ",
      "US-MS",
      "US-OK",
      "US-WV",
      "US-NM",
      "US-NY",
      "US-VT",
      "US-WI",
    ].includes(input.data.jurisdiction) &&
    federal
  ) {
    const fsa = program(federal, "incomeTax", "us-federal-dependent-care-fsa-v1", unit.filingStatus);
    if (excluded > number(fsa.params, "annual-exclusion-limit", "USD/year"))
      throw new CoverageError(
        "excludedDependentCareBenefits",
        "Enter the benefits already excluded from wages, within the section 129 limit. Payroll elections are tracked at https://github.com/yuorme/tax-visualizer/issues/667",
      );
  }
  // A standalone return can carry a filed Form 2441 without the household claim behind it.
  const filed = federalLines(input).additionalLines;
  const filedCare = filedCareLines.some(line => (filed[line] ?? 0) > 0);
  if (!claim && !excluded && !filedCare) return;
  const hasSection21Payments = () => {
    if (filedCare) return true;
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
        excluded > number(rule.params, "covered-federal-care-exclusion-through", "USD/year")
      )
        throw new CoverageError(
          rule.id,
          typeof rule.params["care-exclusion-coverage"] === "string"
            ? rule.params["care-exclusion-coverage"]
            : "The entered federal care exclusion needs a state wage or care worksheet calculation. Coverage is deferred (#669, https://github.com/yuorme/tax-visualizer/issues/669).",
        );
      const trigger = rule.params["coverage-trigger"];
      if (!trigger || !unmodelled(rule)) continue;
      switch (trigger) {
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
