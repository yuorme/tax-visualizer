import type { StateBaseInput } from "../../../../../contracts/stages.ts";
import { rows } from "../../../../federal/parameters.ts";
import { calculateFederalPayroll } from "../../../../federal/payroll.ts";
import {
  amount,
  byStatus,
  CoverageError,
  dependentExemptions,
  excess,
  group,
  makeBase,
  medicalExpenses,
  number,
  positive,
  requireElection,
} from "../../shared.ts";
import type { StateBaseFormula } from "../../types.ts";
import { wageIncome } from "./common.ts";

function headOfFamilyStatus(input: StateBaseInput) {
  const unit = input.filingUnit;
  if (unit.filingStatus === "married-filing-jointly") return unit.filingStatus;
  const potential = unit.dependents.filter(person => {
    // ALDOR Test 2 accepts dependent children whether married or unmarried.
    // An unclaimed child's ordinary attestation needs that child's own qualifying-child flag.
    if (["child", "stepchild", "descendant"].includes(person.relationship)) return true;
    return (
      person.relationship === "sibling" && (person.childTaxCreditQualifyingChild || person.otherDependentCreditEligible)
    );
  });
  // Calendar conversion only. Federal status may be explained by someone Alabama excludes, such as a foster child.
  const resident = potential.filter(person => person.monthsInHome > 12 / 2);
  const knownQualifier = resident.some(
    person => person.childTaxCreditQualifyingChild || person.otherDependentCreditEligible || person.eitcQualifyingChild,
  );
  const unclaimedChild = resident.some(
    person => !person.childTaxCreditQualifyingChild && !person.otherDependentCreditEligible,
  );
  if (unclaimedChild && (unit.filingStatus === "single" || !knownQualifier)) {
    throw new CoverageError(
      "filingUnit.alabamaHeadOfFamilyEligibility",
      unit.filingStatus === "head-of-household"
        ? "Alabama needs the child's marital status and, if married, whether the other parent claims the child"
        : "Alabama Head of Family requires explicit unmarried, surviving-spouse, home-maintenance and child-marital facts",
    );
  }
  if (unit.filingStatus === "single") return unit.filingStatus;
  // Ordinary applicants attest to unmarried/non-surviving-spouse status and majority shared-home upkeep.
  // With no supplied qualifying person, retain that common-case attestation without adding an exemption.
  if (unit.dependents.length === 0) return unit.filingStatus;
  // One known qualifying person suffices despite another person's unknown facts.
  if (knownQualifier) return unit.filingStatus;
  // Zero completed years identifies a birth in this calendar year, not a statutory eligibility age limit.
  // Otherwise assume an ordinary full year of life; do not invent a death from short/zero residence.
  if (potential.some(person => !person.age)) {
    throw new CoverageError(
      "filingUnit.alabamaHeadOfFamilyResidence",
      "Alabama Head of Family requires residence for more than half the year or the entire part of the year the qualifying person was alive",
    );
  }
  return "single" as const;
}

export const alabama: StateBaseFormula = ({ input, program, options }) => {
  requireElection(input.elections.state, ["standard", "itemized"]);
  const income = wageIncome(input);
  const agi = income.adjustedGrossIncome;
  const p = program.params;
  // Federal eligibility flags cannot override the state's explicit foster-child exclusion.
  const dependents = input.filingUnit.dependents.filter(person => {
    // Federal dependency can include unrelated housemates; validate before any filing-status or exemption return.
    if (
      person.relationship === "other" &&
      (person.childTaxCreditQualifyingChild || person.otherDependentCreditEligible)
    ) {
      throw new CoverageError(
        "filingUnit.alabamaHeadOfFamilyQualifyingPerson",
        "Alabama needs the dependent's relationship to the taxpayer to determine the dependent exemption",
      );
    }
    return person.relationship !== "foster-child";
  });
  const status = headOfFamilyStatus(input);
  const tier = rows(p["dependent-exemption-tiers"], "dependent-exemption-tiers").find(
    row =>
      agi >= number(row, "agi-from", "USD/year") &&
      (row["open-ended"] === true || agi <= number(row, "agi-through", "USD/year")),
  );
  if (!tier) throw new CoverageError("dependent-exemption-tiers", "No applicable exemption tier");
  const exemptions =
    byStatus(p, "personal-exemption", status) +
    dependentExemptions(
      { ...input, filingUnit: { ...input.filingUnit, dependents } },
      number(tier, "per-dependent", "USD/year"),
    );
  let deduction: number;
  let lines = {};
  if (input.elections.state === "standard") {
    const q = group(group(p["standard-deduction"], "standard-deduction")[status], status);
    const start = number(q, "first-reduction-at-agi", "USD/year");
    const bands = agi < start ? 0 : Math.floor((agi - start) / positive(q, "agi-band-width", "USD/year")) + 1;
    deduction = Math.max(
      number(q, "minimum", "USD/year"),
      number(q, "maximum", "USD/year") - bands * number(q, "reduction-per-band", "USD/year"),
    );
  } else {
    if (!options.federalData)
      throw new CoverageError("federalData", "Federal payroll parameters required for Alabama FICA");
    const payroll = calculateFederalPayroll({
      filingUnit: input.filingUnit,
      workers: input.workers,
      data: options.federalData,
    });
    const fica = Math.round(
      payroll.reduce((sum, line) => {
        if (line.status === "missing") throw new CoverageError(line.id, line.reason);
        return sum + (line.amount ?? 0);
      }, 0),
    );
    const gross = input.workers.reduce((sum, worker) => sum + worker.grossAnnualWages, 0);
    const occupational = Math.round(
      (gross *
        (amount(input.jurisdictionInputs.countyEffectivePercentOfGross, "countyOccupationalRate") +
          amount(input.jurisdictionInputs.cityEffectivePercentOfGross, "cityOccupationalRate"))) /
        100,
    );
    const limit = group(p["property-tax-limit"], "property-tax-limit");
    const cap =
      Math.max(
        byStatus(limit, "minimum", status),
        byStatus(limit, "maximum", status) -
          (excess(agi, byStatus(limit, "phaseout-starts", status)) * number(limit, "phaseout-rate", "percent")) / 100,
      ) * number(group(limit["post-phaseout-multiplier"], "post-phaseout-multiplier"), status, "multiplier");
    const property = Math.round(Math.min(amount(input.jurisdictionInputs.annualOwnerTax, "propertyTax"), cap));
    const medical = Math.round(excess(medicalExpenses(input), (agi * number(p, "medical-agi-floor", "percent")) / 100));
    deduction =
      fica +
      occupational +
      property +
      medical +
      Math.round(amount(input.quantities.annualMortgageInterest, "mortgage")) +
      Math.round(amount(input.quantities.annualCharitableGifts, "gifts"));
    lines = {
      ficaDeduction: fica,
      occupationalDeduction: occupational,
      propertyDeduction: property,
      medicalDeduction: medical,
    };
  }
  return [{ ...makeBase(input, { ...income, deduction, exemptions }, lines), filingStatus: status }];
};
