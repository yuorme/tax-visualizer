import { savedComparisonBills, type UsScenario } from "../contracts/household.ts";
import { propertyAmounts } from "../contracts/property-amounts.ts";

/** Name only saved answers that actually disappeared. A zero payment is an answer too. */
export function clearedAnswers(before: UsScenario, after: UsScenario) {
  const names: string[] = [];
  const old = before.filingUnit;
  const unit = after.filingUnit;
  if (old.adults.length > unit.adults.length) {
    if (old.ohPriorLumpSumRetirementCredit && !unit.ohPriorLumpSumRetirementCredit)
      names.push("OH prior retirement credit");
    if (old.ohAnnualLumpSumCarryforward !== undefined && unit.ohAnnualLumpSumCarryforward === undefined)
      names.push("OH annual carryforward");
    if (old.ohPriorLumpSumDistributionCredit && !unit.ohPriorLumpSumDistributionCredit)
      names.push("OH prior distribution credit");
    const pa = before.pa1000 ?? before.homeOverrides?.pa1000;
    const next = after.pa1000 ?? after.homeOverrides?.pa1000;
    if (pa?.coResidentSpouseAge !== undefined || (pa?.claimantAge !== undefined && next?.claimantAge === undefined))
      names.push("PA-1000 former spouse details");
  }
  if (old.neForm7203ReservedAmount !== undefined && unit.neForm7203ReservedAmount === undefined)
    names.push("NE Form 7203 reservation");
  if (old.riPartialMonthMember !== undefined && unit.riPartialMonthMember === undefined)
    names.push("RI partial-month dependent");
  const moved = before.home !== after.home;
  const switched = before.tenure !== after.tenure;
  const oldBill = before.homeOverrides?.annualPropertyBill;
  const newBill = after.homeOverrides?.annualPropertyBill;
  if (moved || switched) {
    if (oldBill !== undefined) names.push(`${before.home.slice(3)} property tax bill`);
    for (const { state, key } of savedComparisonBills)
      if (before[key] !== undefined && after[key] === undefined) names.push(`${state.slice(3)} comparison bill`);
    if (before.household.annualMortgageInterest !== undefined && after.household.annualMortgageInterest === undefined)
      names.push("mortgage interest");
  }
  if (moved || switched || oldBill !== newBill || savedComparisonBills.some(({ key }) => before[key] !== after[key])) {
    const kept = new Set(propertyAmounts(after).map(entry => entry.name));
    for (const { name } of propertyAmounts(before)) if (!kept.has(name)) names.push(name);
  }
  return [...new Set(names)];
}
