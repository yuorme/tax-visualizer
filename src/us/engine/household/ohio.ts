import materiality from "../../../../data/us/materiality.json" with { type: "json" };
import { type FilingUnit, outsideWorkingAgeCoverage, type UsScenario } from "../../contracts/household.ts";
import type { JurisdictionInputs, SharedHouseholdQuantities, WorkerWageBases } from "../../contracts/stages.ts";
import type { FederalData, JurisdictionData } from "../../data/schema.ts";
import { longTermCareLimit } from "../federal/deductions.ts";
import { covered, group, number, program } from "../federal/parameters.ts";
import type { HouseholdJurisdictionResult } from "../household.ts";
import { ohioTaxablePension } from "../state/base/regions/mw/ohio-local.ts";
import { section24Dependent } from "../state/credits/shared.ts";
import { claimBounds } from "../state/mi-oh-claims.ts";
import { decimalSum } from "../wage-arithmetic.ts";

type Result = Omit<HouseholdJurisdictionResult, "healthCost">;

// On a fixed federal tax-table row the Ohio charges move in one direction.
// When a payment changes federal tax, also price the whole dollars either side
// of each transition. A SALT deduction can hide a material interior maximum.
function checkRange(max: number, price: (amount: number) => number | undefined) {
  const first = price(0);
  if (first === undefined || !max) return first !== undefined;
  const last = price(max);
  if (last === undefined) return false;
  function inspect(left: number, right: number, a: number, b: number): boolean {
    if (a === b || right - left <= 1) return true;
    const mid = Math.floor((left + right) / 2);
    const federal = price(mid);
    return federal !== undefined && inspect(left, mid, a, federal) && inspect(mid, right, federal, b);
  }
  return inspect(0, max, first, last);
}

// Every medical, exemption and birthday trial needs each pension, election
// and bill alternative. A nested comparison would discard its other endpoint.
function ohioClaims(scenario: UsScenario, inputs: JurisdictionInputs) {
  const unit = scenario.filingUnit;
  const { common, changes } = claimBounds(unit, inputs, false, scenario.tenure === "owner", "household");
  const variants = [common];
  for (const { apply } of changes) {
    const previous = variants.slice();
    for (const change of apply) for (const facts of previous) variants.push(change(facts));
  }
  return variants.map(facts => ({
    facts,
    unit: {
      ...unit,
      ohPriorLumpSumRetirementCredit: unit.ohPriorLumpSumRetirementCredit ?? facts.ohPriorRetirementBound,
      adults: unit.adults.map(a =>
        facts.ohRetirementBound && a.ohRetirementIncome === undefined && !a.iaSurvivorPensions?.length
          ? { ...a, ohRetirementIncome: facts.ohRetirementBound === "full" ? ohioTaxablePension(a) : 0 }
          : a,
      ),
    },
  }));
}

// A working-age disability plan may also have a taxable pension remainder.
// Test both retirement-credit answers and exemption of the remainder without
// changing federal AGI, earned income or payroll.
function pensionChoices(scenario: UsScenario, inputs: JurisdictionInputs, remainders: FilingUnit["adults"]) {
  let choices = ohioClaims(scenario, inputs);
  for (const adult of remainders) {
    choices = choices.flatMap(({ facts, unit }) =>
      (["retired", "other", "exempt"] as const).map(kind => ({
        facts:
          kind === "exempt" ? { ...facts, ohExemptPensionIds: [...(facts.ohExemptPensionIds ?? []), adult.id] } : facts,
        unit: {
          ...unit,
          adults: unit.adults.map(a =>
            a.id === adult.id ? { ...a, ohRetirementIncome: kind === "retired" ? ohioTaxablePension(a) : 0 } : a,
          ),
        },
      })),
    );
  }
  return choices;
}

// R.C. 5747.01(A)(10)(a) closes worksheet line 1 to a taxpayer who can join a plan that either spouse's employer
// helps pay for. A pre-tax premium shows that: "Salary reduction contributions are employer contributions" (Prop.
// Treas. Reg. 1.125-1(r)(2)). The default premium is one plan for the whole household. A premium entered for one
// worker does not show that the other spouse could join, so each spouse then needs a pre-tax premium of their own.
function employerPlanEligible(unit: FilingUnit, workers: readonly WorkerWageBases[]) {
  const pretax = workers.filter(w => w.section125Reduction > 0);
  return (
    pretax.some(w => w.healthPremium.status === "available" && w.healthPremium.origin === "Default") ||
    unit.adults.every(a => pretax.some(w => w.workerId === a.id))
  );
}

// Share one annual range across the outer disability/payroll scenarios too.
// Cancel fixed lines before comparing to keep an exact tolerance tie.
export function ohioRange() {
  let baseline: Result | undefined;
  let low = 0;
  let high = 0;
  return {
    add(result: Result) {
      baseline ??= result;
      const delta = decimalSum(
        ...result.tax.lines.map(line => line.amount ?? 0),
        ...baseline.tax.lines.map(line => -(line.amount ?? 0)),
      );
      low = Math.min(low, delta);
      high = Math.max(high, delta);
    },
    get material() {
      return decimalSum(high, -low) > materiality.annualTaxUsd;
    },
  };
}

// Reprice the entire bar, including the Schedule A election. A local-only test
// cannot distinguish a harmless worksheet omission from a state tax cliff.
export function priceOhioBounds(
  scenario: UsScenario,
  federal: FederalData,
  data: JurisdictionData,
  quantities: SharedHouseholdQuantities,
  inputs: JurisdictionInputs,
  price: (variant: UsScenario, facts: JurisdictionInputs) => Result,
  payrollRange?: ReturnType<typeof ohioRange>,
) {
  const { filingUnit: unit } = scenario;
  const base = data.incomeTax.base;
  const rule = base.status === "available" && base.programs.find(p => p.program === "oh-resident-income-v4");
  if (!rule || quantities.workers.status !== "complete") return;
  const age = covered(() => number(rule.params, "municipal-minimum-age", "years"));
  if (age.status === "incomplete") return;
  const home = scenario.home === data.jurisdiction ? scenario.homeOverrides : undefined;
  const usesWages =
    home?.cityEffectivePercentOfGross === undefined &&
    (home?.ohMunicipalRatePercent === undefined ||
      (home.ohMunicipalRatePercent > 0 && home.ohMunicipalBase?.kind === "qualifying-wages"));
  const birthday = new Map(
    quantities.workers.value.flatMap(w => {
      const a = unit.adults.find(a => a.id === w.workerId);
      return usesWages &&
        a &&
        a.age === age.value &&
        !a.januaryFirstBirthday &&
        a.ohAdultMunicipalWages === undefined &&
        w.medicareWages
        ? [[a.id, w.medicareWages] as const]
        : [];
    }),
  );
  const unconfirmed = unit.dependents.filter(d => d.ohDependentExemption === undefined && !section24Dependent(d));
  const other = quantities.annualUnreimbursedMedical;
  const costs =
    unit.ohMedicalPremiums || other.status !== "available"
      ? 0
      : decimalSum(
          other.value,
          ...quantities.workers.value.map(w =>
            w.healthPremiumTreatment === "after-tax" && w.healthPremium.status === "available"
              ? w.healthPremium.value
              : 0,
          ),
        );
  // With line 1 closed, only line 2 avoids the AGI floor. Schedule A counts the whole medical entry, so any
  // long-term care premiums inside it are within each insured person's federal limit.
  const employerPlan = employerPlanEligible(unit, quantities.workers.value);
  const care = covered(() => {
    if (!employerPlan || !costs || other.status !== "available") return costs;
    const { params } = program(federal, "incomeTax", "us-federal-itemized-deductions-v1", unit.filingStatus);
    const medical = group(params.medical, "medical");
    const limits = [...unit.adults, ...unit.dependents].map(person => longTermCareLimit(person, medical));
    return Math.min(other.value, decimalSum(...limits));
  });
  if (care.status === "incomplete") return;
  const remainders =
    inputs.ordinaryPrivatePension || unit.adults.some(outsideWorkingAgeCoverage)
      ? []
      : unit.adults.filter(
          a =>
            a.disabilityLine1h &&
            ohioTaxablePension(a) > 0 &&
            a.ohRetirementIncome === undefined &&
            !a.iaSurvivorPensions?.length,
        );
  if (!birthday.size && !unconfirmed.length && !costs && !remainders.length && !payrollRange) return;
  const range = payrollRange ?? ohioRange();
  let common: Result | undefined;

  const pay = decimalSum(...birthday.values());
  // Only the number of additional exemptions and total post-birthday pay enter
  // the Ohio return. Explicit answers, including zero, stay fixed in every trial.
  for (const { facts, unit: choice } of pensionChoices(scenario, inputs, remainders)) {
    for (let count = 0; count <= unconfirmed.length; count++) {
      const dependents = unit.dependents.map(d => {
        const index = unconfirmed.indexOf(d);
        return index < 0 ? d : { ...d, ohDependentExemption: index < count };
      });
      const trial = (postBirthday: number, split: FilingUnit["ohMedicalPremiums"]) => {
        let remaining = postBirthday;
        const adults = choice.adults.map(a => {
          const wages = birthday.get(a.id);
          if (!wages) return a;
          const part = Math.min(wages, remaining);
          remaining = decimalSum(remaining, -part);
          return { ...a, ohAdultMunicipalWages: part };
        });
        const history = choice.ohPriorLumpSumRetirementCredit;
        const bar = (ohPriorLumpSumRetirementCredit: boolean | undefined) =>
          price(
            {
              ...scenario,
              filingUnit: { ...choice, adults, dependents, ohMedicalPremiums: split, ohPriorLumpSumRetirementCredit },
            },
            facts,
          );
        // An unanswered election history leaves every total open. Price the other facts with no prior election, so
        // that a harmless one adds no gap of its own. An answer prices them again.
        const result = bar(history ?? false);
        if (result.tax.status !== "complete" || result.incomeTax.status !== "complete") return;
        common ??= history === undefined ? bar(undefined) : result;
        range.add(result);
        if (range.material) return;
        return result.incomeTax.value.federal.netIncomeTax;
      };
      const ordinary = costs
        ? { withoutMedicareOrEmployerPlan: 0, longTermCare: 0, includedInOtherMedical: 0 }
        : unit.ohMedicalPremiums;
      if (birthday.size && trial(Math.round(pay / 2), ordinary) === undefined) return;
      if (!checkRange(pay, wages => trial(wages, ordinary))) return;
      if (!costs || other.status !== "available") continue;
      // Lines 3 and 4 face the AGI floor. Lines 1 and 2 do not. Vary federal
      // eligibility independently, including an Ohio-only premium on line 1.
      for (const eligible of employerPlan ? [true] : [true, false]) {
        // All four worksheet lines are whole-dollar inputs for an unknown
        // split. Explicitly entered cents still round separately on the form.
        const premium = (amount: number) => ({
          withoutMedicareOrEmployerPlan: amount,
          longTermCare: 0,
          includedInOtherMedical: Math.min(other.value, amount),
          federalEligibleLine1: eligible ? amount : 0,
        });
        for (const wages of pay ? [0, pay] : [0]) {
          if (!checkRange(Math.floor(care.value), amount => trial(wages, premium(amount)))) return;
        }
      }
    }
  }
  if (!common) return;
  for (const line of common.tax.lines) {
    if (line.status !== "calculated" && line.status !== "estimated") continue;
    const notes = [];
    if (line.id === "city-income" && birthday.size)
      notes.push("Assumes half the birthday-year pay was earned from age 18.");
    if (line.id === "state-income") {
      if (remainders.length) notes.push("Assumes the remaining pension is taxable private retirement income.");
      if (costs) notes.push("Assumes medical expenses and after-tax premiums are subject to the Ohio AGI floor.");
      if (unconfirmed.length) notes.push("Excludes unconfirmed dependent exemptions.");
    }
    if (notes.length) {
      line.status = "estimated";
      line.assumption = [line.assumption, ...notes].filter(Boolean).join(" ");
    }
  }
  return common;
}
