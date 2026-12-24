import { type FilingUnit, outsideWorkingAgeCoverage, type UsScenario } from "../../contracts/household.ts";
import type { JurisdictionInputs, StateContext } from "../../contracts/stages.ts";
import type { FederalData, JurisdictionData } from "../../data/schema.ts";
import { number } from "../federal/parameters.ts";
import { benefitStatements, minCombinedBox5, taxableBenefitTotal } from "../federal/seniors.ts";
import type { ScoredElection } from "../household/elections.ts";
import { decimalSum } from "../wage-arithmetic.ts";
import { smallBill, variation } from "./midwest-claims.ts";

export const ohioHistoryAssumption =
  "Assumes no prior Ohio lump sum retirement credit. Answer “Prior Ohio lump sum retirement credit” under Retirement to change this.";
export const ohioCarryQuestion =
  "Under Retirement → Advanced, enter “Ohio annual retirement carryforward (USD)”, including zero (#664)";

// A blank answer means no past claim, by a one-time user decision (docs/SCOPE.md).
export function ohioHistoryNote(
  scenario: UsScenario,
  facts: JurisdictionInputs,
  best: ScoredElection,
  data: JurisdictionData,
) {
  const unit = scenario.filingUnit;
  if (unit.ohPriorLumpSumRetirementCredit !== undefined && facts.ohPriorRetirementBound !== false) return;
  const tax = best.stateTaxes[0];
  const elections = unit.adults.filter(a => a.ohLumpSum === "retirement" || a.ohLumpSum === "both").length;
  const award = tax.returnLines["credit:oh-retirement:entitlement"];
  // Indian Hill uses eligibility before the liability cap. Even a tiny city
  // change can move an itemizer across a federal tax table row.
  const home = scenario.home === "US-OH" ? scenario.homeOverrides : undefined;
  if (
    !elections &&
    home?.cityEffectivePercentOfGross === undefined &&
    home?.ohMunicipalRatePercent === undefined &&
    award > 0
  )
    return ohioHistoryAssumption;

  // A repeat line 3 award cannot exceed the first award. Only a spouse
  // outside the election can retain a carry while the election applies.
  if (tax.netIncomeTax > 0 && elections === unit.adults.length && award === 0) {
    const { credits } = data.incomeTax;
    const rule = credits.status === "available" && credits.programs.find(p => p.program === "oh-retirement-income-v2");
    const base = best.stateReturn.bases[0];
    if (
      rule &&
      base.adjustedGrossIncome - base.exemptions <
        number(rule.params, "income-less-exemptions-through-exclusive", "USD/year")
    )
      return;
  }

  // Removing the award can expose liability even when other credits absorb part of it.
  let replaceable = 0;
  for (const { programId, amount } of tax.nonrefundableCredits)
    replaceable +=
      programId === "oh-retirement" ? amount : amount - (tax.returnLines[`credit:${programId}:entitlement`] ?? amount);
  return tax.netIncomeTax > 0 || replaceable > 0 ? ohioHistoryAssumption : undefined;
}

// Household trials need every combination, even if a credit alone would be within tolerance.
export function ohioClaimVariants(unit: FilingUnit, inputs: JurisdictionInputs, owner: boolean) {
  const { common, changes } = claimBounds(unit, inputs, false, owner, "household");
  const variants = [common];
  for (const { apply } of changes) {
    const previous = variants.slice();
    for (const change of apply) for (const facts of previous) variants.push(change(facts));
  }
  return variants;
}

// Both the Section 22 subtraction and the property worksheets use the same combined net benefits.
// An entered taxable amount constrains Box 5, even if repayments were omitted on an old save.
export function michiganNet(
  input: Pick<StateContext, "filingUnit" | "data" | "jurisdictionInputs">,
  federal: FederalData | undefined,
  agi: number,
) {
  const unit = input.filingUnit;
  const statements = benefitStatements(unit);
  const high = decimalSum(...statements.map(b => b.nontaxable ?? decimalSum(b.gross, -b.taxable)));
  if (input.jurisdictionInputs.miNetBenefits !== "minimum") return Math.max(0, high);
  const taxable = taxableBenefitTotal(unit);
  const min = minCombinedBox5(unit, federal, agi, input.data.federalBenefitLimits);
  const known = statements.some(b => b.nontaxable === undefined && !b.taxable)
    ? 0
    : decimalSum(...statements.map(b => b.nontaxable ?? 0));
  return Math.max(0, known, decimalSum(min, -taxable));
}

// Household returns re-elect at every combination. Filed returns hold the federal lines fixed.
// A directly supplied state base already fixes the pension deduction.
export function claimBounds(
  unit: FilingUnit,
  inputs: JurisdictionInputs,
  michigan: boolean,
  owner: boolean,
  stage: "household" | "base" | "credits",
) {
  const common: JurisdictionInputs = { ...inputs, midwestClaimBound: true };
  const senior = unit.adults.some(outsideWorkingAgeCoverage);
  const special = michigan && unit.adults.some(a => a.miSpecialExemption);
  const changes = stage === "household" && (senior || special) ? smallBill(inputs) : [];
  if (!michigan) {
    if (senior && !inputs.ordinaryPrivatePension) {
      if (unit.adults.some(a => a.annualQualifyingPension && a.ohRetirementIncome === undefined)) {
        common.ohRetirementBound = "full";
        changes.push(
          variation("ohRetirementIncome", "Specify the Ohio retirement portion for each recipient (#664)", {
            ohRetirementBound: "none",
          }),
        );
      }
      if (unit.ohPriorLumpSumDistributionCredit === undefined) {
        common.ohPriorDistributionBound = false;
        changes.push(
          variation("ohPriorLumpSumDistributionCredit", "Confirm the prior distribution election (#664)", {
            ohPriorDistributionBound: true,
          }),
        );
      }
    }
    // Compare applied dollars after all credits, including the joint credit and the nonrefundable EITC.
    if (unit.ohPriorLumpSumRetirementCredit && unit.ohAnnualLumpSumCarryforward === undefined) {
      common.ohPriorRetirementBound = true;
      changes.push(
        variation("ohAnnualLumpSumCarryforward", ohioCarryQuestion, {
          ohMaximumCarry: true,
        }),
      );
    }
    if (unit.adults.length === 2) {
      const retirement = unit.adults.filter(a => a.ohPriorRetirementRecipient);
      if (
        (unit.ohPriorLumpSumRetirementCredit ?? inputs.ohPriorRetirementBound) &&
        unit.adults.some(a => a.ohLumpSum === "retirement" || a.ohLumpSum === "both")
      ) {
        if (!retirement.length)
          changes.push(
            variation(
              "ohPriorRetirementRecipient",
              "Identify the prior Ohio retirement credit recipient (#664)",
              ...unit.adults.map(a => ({ ohRetirementOwner: a.id })),
            ),
          );
        if (retirement.length !== 1)
          changes.push(
            variation(
              "ohAnnualLumpSumCarryforward",
              "Separate the original Ohio worksheet awards by recipient (#664)",
              { ohMaximumAllocation: true },
            ),
          );
      }
      if (
        unit.ohPriorLumpSumDistributionCredit !== false &&
        !unit.adults.some(a => a.ohPriorDistributionRecipient) &&
        unit.adults.some(a => a.ohLumpSum === "distribution" || a.ohLumpSum === "both")
      )
        changes.push(
          variation(
            "ohPriorDistributionRecipient",
            "Identify the prior Ohio distribution credit recipient (#664)",
            ...unit.adults.map(a => ({ ohDistributionOwner: a.id })),
          ),
        );
    }
    return { common, changes };
  }
  if (
    stage !== "credits" &&
    !inputs.ordinaryPrivatePension &&
    unit.adults.some(a => a.annualQualifyingPension && !a.miPension)
  ) {
    common.miPensionBound = "ordinary";
    changes.push(
      variation(
        "miPension",
        "Classify the pension on Retirement (#696)",
        { miPensionBound: "taxable" },
        { miPensionBound: "exempt" },
        { miPensionBound: "safety" },
        { miPensionBound: "uncovered" },
      ),
    );
  }
  if (benefitStatements(unit).some(b => b.nontaxable === undefined)) {
    common.miNetBenefits = "gross";
    changes.push(
      variation("nontaxable", "Enter nontaxable benefits after repayments (#724)", { miNetBenefits: "minimum" }),
    );
  }
  const bill = inputs.annualOwnerTax;
  if (
    (senior || special) &&
    owner &&
    bill.status === "available" &&
    bill.value &&
    inputs.miHomesteadTaxableValueExcludingFarmland === undefined
  ) {
    changes.push(
      variation(
        "miHomesteadTaxableValueExcludingFarmland",
        "Enter the taxable value under Home (#794)",
        { miHomesteadTaxableValueExcludingFarmland: 0 },
        { miHomesteadTaxableValueExcludingFarmland: Number.MAX_SAFE_INTEGER },
      ),
    );
  }
  if (
    !owner &&
    senior &&
    !unit.miNoMove &&
    unit.miPreviousMonthlyRent === undefined &&
    (!inputs.ordinaryPrivatePension || unit.miNoMove === false)
  ) {
    changes.push(
      variation("miPreviousMonthlyRent", "Confirm no move or enter the former rent under Retirement (#794)", {
        miNoAlternateRent: true,
      }),
    );
  }
  if (unit.miOtherReceipts && unit.miPublicAssistance === undefined) {
    changes.push(
      variation("miPublicAssistance", "Enter the line 27 share of Michigan receipts under Retirement (#794)", {
        miAllReceiptsAssistance: true,
      }),
    );
  }
  return { common, changes };
}
