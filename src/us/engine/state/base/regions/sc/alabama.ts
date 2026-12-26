import type { StateBaseInput } from "../../../../../contracts/stages.ts";
import type { FederalData } from "../../../../../data/schema.ts";
import { program as federalProgram, rows, validateWorkerIds } from "../../../../federal/parameters.ts";
import { assumeStateFilingStatus, ordinaryDependent } from "../../../../household/dependent-answers.ts";
import { decimalProduct, decimalSum } from "../../../../wage-arithmetic.ts";
import {
  amount,
  byStatus,
  CoverageError,
  dependentExemptions,
  excess,
  group,
  makeBase,
  number,
  positive,
  requireElection,
} from "../../shared.ts";
import type { StateBaseFormula } from "../../types.ts";
import { medicalDeduction, wageIncome } from "./common.ts";
import alabamaHousehold from "./data/years/2026/alabama-household.json" with { type: "json" };
import { residentIncome } from "./retirement.ts";

/** Schedule A line 6 uses W-2 withholding. The household model has one employer per worker. */
function withheldFica({ filingUnit, workers }: StateBaseInput, data: FederalData) {
  validateWorkerIds(filingUnit, workers);
  const ss = federalProgram(data, "payroll", "us-federal-social-security-v1", filingUnit.filingStatus).params;
  const medicare = federalProgram(data, "payroll", "us-federal-medicare-v1", filingUnit.filingStatus).params;
  const wageCap = number(ss, "wage-base-per-worker", "USD/year");
  const threshold = number(medicare, "employer-additional-withholding-threshold", "USD/year");
  const ssRate = number(ss, "employee-rate", "fraction");
  const medicareRate = number(medicare, "employee-rate", "fraction");
  const additionalRate = number(medicare, "additional-rate", "fraction");
  const withheld = workers.flatMap(worker => [
    decimalProduct(Math.min(worker.socialSecurityWages, wageCap), ssRate),
    decimalProduct(worker.medicareWages, medicareRate),
    decimalProduct(Math.max(0, decimalSum(worker.medicareWages, -threshold)), additionalRate),
  ]);
  return Math.round(decimalSum(...withheld));
}

function headOfFamilyStatus(input: StateBaseInput) {
  const unit = input.filingUnit;
  if (unit.filingStatus === "married-filing-jointly") return unit.filingStatus;
  const assumed = assumeStateFilingStatus in unit;
  const potential = unit.dependents.filter(person => {
    // ALDOR Test 2 accepts an unmarried child or descendant without a dependency claim.
    if (["child", "stepchild", "descendant"].includes(person.relationship)) return true;
    return (
      (person.relationship === "sibling" || (assumed && person.relationship === "other")) &&
      (person.childTaxCreditQualifyingChild || person.otherDependentCreditEligible)
    );
  });
  // Calendar conversion only. Federal status may be explained by someone Alabama excludes, such as a foster child.
  const resident = potential.filter(person => person.monthsInHome > 12 / 2);
  const knownQualifier = resident.some(
    person =>
      person.childTaxCreditQualifyingChild ||
      person.otherDependentCreditEligible ||
      (unit.filingStatus === "head-of-household" && person.eitcQualifyingChild) ||
      person.age < alabamaHousehold.ageOfMajority.value,
  );
  const unclaimedChild = resident.some(
    person => !person.childTaxCreditQualifyingChild && !person.otherDependentCreditEligible,
  );
  if (assumed) return potential.some(d => ordinaryDependent(d).resident) ? unit.filingStatus : "single";
  if (unit.filingStatus === "single") {
    if (unclaimedChild) {
      throw new CoverageError(
        "filingUnit.alabamaHeadOfFamilyEligibility",
        knownQualifier
          ? "Alabama Head of Family requires the taxpayer's filing eligibility and shared-home maintenance facts"
          : "Alabama Head of Family requires explicit unmarried, surviving-spouse, home-maintenance and child-marital facts",
      );
    }
    return unit.filingStatus;
  }
  // One qualifying resident suffices even when another child's marital facts are unknown.
  // A federal head with no supplied people retains the ordinary shared-home attestation.
  if (knownQualifier || unit.dependents.length === 0) return unit.filingStatus;
  if (unclaimedChild) {
    throw new CoverageError(
      "filingUnit.alabamaHeadOfFamilyEligibility",
      "Alabama needs the child's marital status and, if married, whether the other parent claims the child",
    );
  }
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

export const alabama: StateBaseFormula = context => {
  const { input, program, options } = context;
  requireElection(input.elections.state, ["standard", "itemized"]);
  const income = program.program === "al-resident-base-v2" ? residentIncome(context).income : wageIncome(input);
  const agi = income.adjustedGrossIncome;
  const p = program.params;
  // Federal eligibility flags cannot override the state's explicit foster-child exclusion.
  const dependents = input.filingUnit.dependents.filter(person => {
    // Federal dependency can include unrelated housemates; validate before any filing-status or exemption return.
    if (
      person.relationship === "other" &&
      !(assumeStateFilingStatus in input.filingUnit) &&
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
    const fica = withheldFica(input, options.federalData);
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
    const medical = medicalDeduction(input, (agi * number(p, "medical-agi-floor", "percent")) / 100);
    const giftFloor = (agi * number(p, "charitable-agi-floor", "percent")) / 100;
    const gifts = amount(input.quantities.annualCharitableGifts, "gifts");
    const charity = Math.round(Math.max(0, decimalSum(gifts, -giftFloor)));
    deduction =
      (context.repaymentItemization ?? 0) +
      fica +
      occupational +
      property +
      medical +
      Math.round(amount(input.quantities.annualMortgageInterest, "mortgage")) +
      charity;
    lines = {
      ficaDeduction: fica,
      occupationalDeduction: occupational,
      propertyDeduction: property,
      medicalDeduction: medical,
      charityDeduction: charity,
    };
  }
  return [{ ...makeBase(input, { ...income, deduction, exemptions }, lines), filingStatus: status }];
};
