import materiality from "../../../../data/us/materiality.json" with { type: "json" };
import { type FilingUnit, outsideWorkingAgeCoverage, type UsScenario } from "../../contracts/household.ts";
import type { JurisdictionInputs, SharedHouseholdQuantities, StateTaxBase } from "../../contracts/stages.ts";
import type { FederalData, JurisdictionData } from "../../data/schema.ts";
import { longTermCareLimit } from "../federal/deductions.ts";
import { covered, type Fields, group, number, program, rows } from "../federal/parameters.ts";
import type { HouseholdJurisdictionResult } from "../household.ts";
import { ohioTaxablePension } from "../state/base/regions/mw/ohio-local.ts";
import { section24Dependent } from "../state/credits/shared.ts";
import { ohioClaimVariants } from "../state/mi-oh-claims.ts";
import { decimalSum } from "../wage-arithmetic.ts";

type Result = Omit<HouseholdJurisdictionResult, "healthCost">;

// Price both adjacent dollars at every change of band. Within an Ohio band
// the charges move in one direction, but SALT can change federal tax in the
// other direction, so each federal tax change also starts a new band.
function checkRange<T>(max: number, price: (amount: number) => T | undefined) {
  const first = price(0);
  if (first === undefined || !max) return first !== undefined;
  const last = price(max);
  if (last === undefined) return false;
  function inspect(left: number, right: number, a: T, b: T): boolean {
    if (a === b || right - left <= 1) return true;
    const mid = Math.floor((left + right) / 2);
    const band = price(mid);
    return band !== undefined && inspect(left, mid, a, band) && inspect(mid, right, band, b);
  }
  return inspect(0, max, first, last);
}

// MAGI and MAGI less exemptions both fall (or stay flat) as the qualifying
// share grows. Count crossed limits on each basis, even when the tax at the
// two ends matches. Under R.C. 5747.055(E) a smaller award can replace (D).
function medicalBands(data: JurisdictionData, params: Fields, home: UsScenario["homeOverrides"]) {
  const { credits, schedule } = data.incomeTax;
  const magi: number[] = [];
  const taxable: number[] = [];
  const city = home?.ohMunicipalRatePercent === 0 ? undefined : home?.ohMunicipalBase;
  const cutoffs = group(params["municipal-agi-cutoffs"], "municipal-agi-cutoffs");
  if (city?.kind === "ohio-agi" && city.municipality)
    magi.push(number(cutoffs, city.municipality, "USD/year") - Math.round(city.deductionAddbacks) + 1);
  else if (home?.ohMunicipalRatePercent === undefined && home?.cityEffectivePercentOfGross === undefined)
    magi.push(number(cutoffs, "indian-hill", "USD/year") + 1);
  if (credits.status === "available") {
    for (const { params } of credits.programs) {
      for (const key of ["magi-below", "full-rate-income-through-exclusive", "income-through-exclusive"])
        if (params[key]) magi.push(number(params, key, "USD/year"));
      for (const key of ["taxable-income-below", "income-less-exemptions-through-exclusive"])
        if (params[key]) taxable.push(number(params, key, "USD/year"));
      if (params.tiers)
        for (const tier of rows(params.tiers, "tiers"))
          if (tier["income-through"]) taxable.push(number(tier, "income-through", "USD/year") + 1);
    }
  }
  if (schedule.status === "available") {
    for (const { params } of schedule.programs) {
      if (params["table-below"]) taxable.push(number(params, "table-below", "USD/year"));
      if (params.brackets)
        for (const bracket of rows(params.brackets, "brackets")) taxable.push(number(bracket, "from", "USD/year") + 1);
    }
  }
  // The actual exemption amount tracks tier changes, including its phase-out.
  return ({ adjustedGrossIncome, exemptions }: StateTaxBase) => {
    const grossBand = magi.filter(limit => adjustedGrossIncome < limit).length;
    const netBand = taxable.filter(limit => adjustedGrossIncome - exemptions < limit).length;
    return `${exemptions}:${grossBand}:${netBand}`;
  };
}

// Every medical, exemption and birthday trial needs each pension, election
// and bill alternative. A nested comparison would discard its other endpoint.
function ohioClaims(scenario: UsScenario, inputs: JurisdictionInputs) {
  const unit = scenario.filingUnit;
  const variants = ohioClaimVariants(unit, inputs, scenario.tenure === "owner");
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
  coveredAllYearWithEligibleCosts: boolean,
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
  // The worksheet tests eligibility during each period. An annual payroll election alone can't close line 1.
  // In the working example, after-tax health premiums go on line 3. Only the separate Schedule A entry
  // can contain line 2 premiums, up to each insured person's federal limit.
  const maximumFullDeduction = covered(() => {
    if (!coveredAllYearWithEligibleCosts || !costs || other.status !== "available") return costs;
    const { params } = program(federal, "incomeTax", "us-federal-itemized-deductions-v1", unit.filingStatus);
    const medical = group(params.medical, "medical");
    const limits = [...unit.adults, ...unit.dependents].map(person => longTermCareLimit(person, medical));
    return Math.min(other.value, decimalSum(...limits));
  });
  if (maximumFullDeduction.status === "incomplete") return;
  const bands = covered(() => costs && medicalBands(data, rule.params, home));
  if (bands.status === "incomplete") return;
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
  const unknownHistory =
    !inputs.ordinaryPrivatePension &&
    inputs.ohPriorRetirementBound === undefined &&
    unit.ohPriorLumpSumRetirementCredit === undefined;
  const unknownCarry = unit.ohPriorLumpSumRetirementCredit && unit.ohAnnualLumpSumCarryforward === undefined;
  if (
    !birthday.size &&
    !unconfirmed.length &&
    !costs &&
    !remainders.length &&
    !payrollRange &&
    !unknownHistory &&
    !unknownCarry
  )
    return;
  const range = payrollRange ?? ohioRange();
  let common: Result | undefined;
  // A caller replaying filed lines must not inherit an internal trial answer.
  const originalInputs = (result: Result) => ({
    ...result,
    inputs: { ...inputs, eligibleGeneralSalesTax: result.inputs.eligibleGeneralSalesTax },
  });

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
        const filingUnit = { ...choice, adults, dependents, ohMedicalPremiums: split };
        const result = price({ ...scenario, filingUnit }, facts);
        if (result.tax.status !== "complete" || result.incomeTax.status !== "complete") return;
        common ??= result;
        range.add(result);
        if (range.material) return;
        // The maximum carry can push a Schedule A itemizer across a federal
        // table row. The last dollar before that jump can save more overall.
        if (facts.ohMaximumCarry) {
          const maximum = result.incomeTax.value.stateTaxes[0].taxBeforeCredits;
          if (
            !checkRange(maximum, ohAnnualLumpSumCarryforward => {
              const next = price({ ...scenario, filingUnit: { ...filingUnit, ohAnnualLumpSumCarryforward } }, facts);
              if (next.tax.status !== "complete" || next.incomeTax.status !== "complete") return;
              range.add(next);
              if (!range.material) return next.incomeTax.value.federal.netIncomeTax;
            })
          )
            return;
        }
        const { federal, stateReturn } = result.incomeTax.value;
        const band = bands.value
          ? `${bands.value(stateReturn.bases[0])}:${federal.netIncomeTax}`
          : federal.netIncomeTax;
        return { band, total: result.tax.netYearlyTax };
      };
      const ordinary = costs
        ? { withoutMedicareOrEmployerPlan: 0, longTermCare: 0, includedInOtherMedical: 0 }
        : unit.ohMedicalPremiums;
      if (birthday.size && trial(Math.round(pay / 2), ordinary) === undefined) return;
      if (!checkRange(pay, wages => trial(wages, ordinary)?.band)) {
        // If the ordinary split already needs the election answer, keep the
        // priced local lines and ask only for that answer. Recheck on entry.
        if (range.material && facts.ohPriorRetirementBound && (unknownHistory || unknownCarry)) {
          const election = price(
            { ...scenario, filingUnit: { ...unit, ohMedicalPremiums: ordinary } },
            { ...inputs, midwestClaimBound: true },
          );
          if (
            election.incomeTax.status === "incomplete" &&
            election.incomeTax.gaps.some(
              g => g.path === "ohPriorLumpSumRetirementCredit" || g.path === "ohAnnualLumpSumCarryforward",
            )
          )
            return originalInputs(election);
        }
        return;
      }
      if (!costs || other.status !== "available") continue;
      // Lines 3 and 4 face the AGI floor. Lines 1 and 2 do not. Vary federal
      // eligibility independently, including an Ohio-only premium on line 1.
      for (const eligible of coveredAllYearWithEligibleCosts ? [true] : [true, false]) {
        // All four worksheet lines are whole-dollar inputs for an unknown
        // split. Explicitly entered cents still round separately on the form.
        // A fully federal-eligible dollar on either line has identical tax effects. Use one trial line
        // for the aggregate across insured people, without assigning it all to one person's federal cap.
        const premium = (amount: number) => ({
          withoutMedicareOrEmployerPlan: amount,
          longTermCare: 0,
          includedInOtherMedical: Math.min(other.value, amount),
          federalEligibleLine1: eligible ? amount : 0,
        });
        // A different Ohio payment can move the federal table jump to a
        // different birthday wage. Within a band, state and local taxes only
        // fall, so equal zero-wage totals keep those payments fixed throughout.
        const checkSplit = (amount: number) => {
          const split = premium(amount);
          const first = trial(0, split);
          if (!first || !pay) return first?.band;
          if (!checkRange(pay, wages => (wages ? trial(wages, split) : first)?.band)) return;
          return `${first.band}:${first.total}`;
        };
        if (!checkRange(Math.floor(maximumFullDeduction.value), checkSplit)) return;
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
      if (costs && coveredAllYearWithEligibleCosts)
        notes.push("Launch example assumes full-year subsidized plan eligibility and Schedule A eligible expenses.");
      if (unconfirmed.length) notes.push("Excludes unconfirmed dependent exemptions.");
    }
    if (notes.length) {
      line.status = "estimated";
      line.assumption = [line.assumption, ...notes].filter(Boolean).join(" ");
    }
  }
  return originalInputs(common);
}
