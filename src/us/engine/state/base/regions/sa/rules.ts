import materiality from "../../../../../../../data/us/materiality.json" with { type: "json" };
import { attainedAge, federallyClaimable } from "../../../../../contracts/household.ts";
import type { StateTaxBase } from "../../../../../contracts/stages.ts";
import { rows } from "../../../../federal/parameters.ts";
import { taxableBenefitTotal } from "../../../../federal/seniors.ts";
import { decimalProduct, decimalSum, totalIncomeWages } from "../../../../wage-arithmetic.ts";
import { filedCareBasisRange, hasForm2441Lines } from "../../../credits/form-2441-match.ts";
import { createStateCreditCalculator } from "../../../credits/index.ts";
import { marylandLocalTaxes } from "../../../credits/regions/sa/maryland-local.ts";
import { roundProduct } from "../../../federal-deduction/rounding.ts";
import { calculateStateSchedule } from "../../../schedules/index.ts";
import { applyCareRange } from "../../care-deductions.ts";
import {
  amount,
  byStatus,
  CoverageError,
  conformWages,
  dependentExemptions,
  excess,
  federalLines,
  finiteAmount,
  group,
  limitedItemized,
  makeBase,
  number,
  positive,
  requireElection,
} from "../../shared.ts";
import type { BaseRuleContext, StateBaseRuleWithCandidates } from "../../types.ts";
import { categories, federalItemized, federalParameters, saltCap, taxPayment } from "./itemized.ts";
import { type CarePayerInputs, carePayerGap, scanSteps } from "./maryland-payer.ts";
import { retirement, uncertainPension } from "./retirement.ts";
import { delawareAdjustments, retirementColumns } from "./seniors.ts";
import { careWageAdditions } from "./south-carolina-care.ts";
import { virginiaCareDeduction } from "./virginia-care.ts";
import { virginiaRetirement, westVirginiaRetirement } from "./virginia-retirement.ts";

const conforming = { section125: true, traditional401k: true, roth401k: false };

function ordinary(context: BaseRuleContext, matchFederal = false, federalItemizationRequired = false) {
  const { input } = context;
  requireElection(input.elections.state, ["standard", "itemized"]);
  const federalStandard = input.elections.federal === "standard";
  const stateStandard = input.elections.state === "standard";
  if (
    (matchFederal && federalStandard !== stateStandard) ||
    (federalItemizationRequired && federalStandard && !stateStandard)
  ) {
    throw new CoverageError("elections.state", "State itemization must follow the permitted federal election");
  }
  return conformWages(input, conforming);
}

function component(context: BaseRuleContext, id: string) {
  const matches = context.programs.filter(p => p.program === id);
  if (matches.length !== 1) throw new CoverageError(id, "Expected exactly one companion base program");
  return matches[0].params;
}

export function florida({ input, program }: BaseRuleContext): readonly StateTaxBase[] {
  requireElection(input.elections.state, ["no-deduction"]);
  const zero = number(program.params, "annual-amount", "USD/year");
  if (zero !== 0 || input.federalTaxSubtraction !== 0) {
    throw new CoverageError(program.id, "No-income-tax base requires a sourced zero and no federal subtraction");
  }
  return [
    makeBase(input, {
      adjustedGrossIncome: zero,
      additions: zero,
      subtractions: zero,
      deduction: zero,
      exemptions: zero,
    }),
  ];
}

export function delaware(context: BaseRuleContext): readonly StateTaxBase[] {
  const initial = ordinary(context);
  const { input, program, options } = context;
  const adjustment = program.program === "de-resident-base-v2" ? delawareAdjustments(context) : undefined;
  const income = {
    ...initial,
    adjustedGrossIncome: initial.adjustedGrossIncome - (adjustment?.total ?? 0),
    subtractions: initial.subtractions + (adjustment?.total ?? 0),
  };
  const itemized = input.elections.state === "itemized" ? federalItemized(context) : undefined;
  if (options.filing === "separate-on-one-return") {
    if (input.filingUnit.filingStatus !== "married-filing-jointly") {
      throw new CoverageError("filing", "Delaware combined-separate requires a federal joint household");
    }
    const incomes =
      adjustment?.columns.map(c => c.income) ??
      input.filingUnit.adults.map(adult =>
        Math.round(input.workers.find(w => w.workerId === adult.id)?.federalIncomeWages ?? 0),
      );
    incomes[0] += income.adjustedGrossIncome - incomes.reduce((sum, value) => sum + value, 0);
    const standard = itemized ? 0 : byStatus(program.params, "standard-deduction", "married-filing-separately");
    const standards = incomes.map((_, i) => standard + (adjustment?.columns[i].extra ?? 0));
    const combinedDeduction = itemized?.deduction ?? standards.reduce((a, b) => a + b, 0);
    const weights = incomes.map(amount => Math.max(0, amount));
    const denominator = weights.reduce((a, b) => a + b, 0);
    // PIT-RES line 13 uses the full income ratio; reconcile whole-dollar shares to the one combined deduction.
    // With no income, equal shares are immaterial to taxable income because each spouse already has a zero base.
    const first = itemized
      ? Math.round(
          denominator > 0 ? (combinedDeduction * weights[0]) / denominator : combinedDeduction / incomes.length,
        )
      : standards[0];
    let deductions = [first, combinedDeduction - first];
    if (
      options.deductionAllocation &&
      (options.deductionAllocation.length !== input.filingUnit.adults.length ||
        input.filingUnit.adults.some((_, index) => {
          const share = options.deductionAllocation?.[index];
          return share === undefined || !Number.isInteger(share) || share < 0;
        }) ||
        options.deductionAllocation.reduce((sum, share) => sum + share, 0) !== combinedDeduction ||
        (!itemized && options.deductionAllocation.some((share, i) => share !== standards[i])))
    ) {
      throw new CoverageError(
        "deductionAllocation",
        "Delaware shares must be nonnegative whole dollars totaling the combined deduction; standard shares are fixed per spouse",
      );
    }
    if (options.deductionAllocation) deductions = [...options.deductionAllocation];
    return input.filingUnit.adults.map((adult, i) => {
      const spouseInput =
        input.pass === "final" ? { ...input, federalTaxSubtraction: i === 0 ? input.federalTaxSubtraction : 0 } : input;
      return {
        ...makeBase(
          spouseInput,
          {
            ...income,
            adjustedGrossIncome: incomes[i],
            subtractions: adjustment?.columns[i].subtraction ?? income.subtractions,
            deduction: deductions[i],
            exemptions: number(program.params, "personal-exemption-deduction", "USD/year"),
          },
          {
            combinedAdjustedGrossIncome: income.adjustedGrossIncome,
            combinedDeduction,
            separateOnOneReturn: 1,
            creditOwner: i === 0 ? 1 : 0,
          },
        ),
        unitId: `state-unit:${adult.id}`,
        adultIds: [adult.id],
        filingStatus: "married-filing-separately" as const,
      };
    });
  }
  return [
    makeBase(
      input,
      {
        ...income,
        deduction:
          itemized?.deduction ??
          byStatus(program.params, "standard-deduction", input.filingUnit.filingStatus) + (adjustment?.extra ?? 0),
        exemptions: number(program.params, "personal-exemption-deduction", "USD/year"),
      },
      { ...itemized?.lines, ...adjustment?.lines },
    ),
  ];
}

export const delawareRule: StateBaseRuleWithCandidates = {
  calculate: delaware,
  candidates(context) {
    const joint = { filing: "federal-unit" as const, bases: delaware(context) };
    if (context.input.filingUnit.filingStatus !== "married-filing-jointly") return [joint];
    const filing = "separate-on-one-return" as const;
    const bases = delaware({ ...context, options: { ...context.options, filing } });
    const count = dependentExemptions(context.input, 1);
    if (!count) return [joint, { filing, bases }];
    // PIT-RES line 27a allows any split in whole exemptions. Preserve each choice across both SALT passes.
    return {
      *[Symbol.iterator]() {
        yield joint;
        for (let first = count; first >= 0; first--) {
          yield {
            filing,
            bases: bases.map((base, i) => {
              const dependentCount = i === 0 ? first : count - first;
              return {
                ...base,
                unitId: `${base.unitId}:dependents-${dependentCount}`,
                returnLines: { ...base.returnLines, dependentCount },
              };
            }),
          };
        }
      },
    };
  },
};

export function georgia(context: BaseRuleContext): readonly StateTaxBase[] {
  const income = ordinary(context, true);
  const { input, program } = context;
  const p = program.params;
  const exclusion = component(context, "ga-retirement-earned-income-exclusion-v1");
  const minimumAge = number(exclusion, "minimum-age", "years");
  const cap = number(exclusion, "earned-income-cap", "USD/year");
  const adjustments = program.program === "ga-resident-base-v2" ? retirement(context, { minimumAge, cap }) : undefined;
  const exclusionAmount =
    adjustments?.total ??
    Math.round(
      input.filingUnit.adults.reduce((sum, adult) => {
        const wages = input.workers.find(w => w.workerId === adult.id)?.federalIncomeWages ?? 0;
        return sum + (adult.age >= minimumAge ? Math.min(wages, cap) : 0);
      }, 0),
    );
  const itemized =
    input.elections.state === "itemized"
      ? federalItemized(context, byStatus(p, "itemized-salt-cap", input.filingUnit.filingStatus))
      : undefined;
  return [
    makeBase(
      input,
      {
        ...income,
        adjustedGrossIncome: income.adjustedGrossIncome - exclusionAmount,
        subtractions: income.subtractions + exclusionAmount,
        deduction: itemized?.deduction ?? byStatus(p, "standard-deduction", input.filingUnit.filingStatus),
        exemptions: dependentExemptions(
          input,
          number(p, "dependent-deduction", "USD/year"),
          number(p, "adult-exemption", "USD/year"),
        ),
      },
      { ...itemized?.lines, retirementEarnedIncomeExclusion: adjustments ? 0 : exclusionAmount, ...adjustments?.lines },
    ),
  ];
}

function bandAmount(value: Parameters<typeof rows>[0], agi: number, key: string, multiplier = 1) {
  const bands = rows(value, key);
  let selected = bands[0];
  for (const band of bands) {
    if (Math.round(agi) > number(band, "agi-above", "USD/year") * multiplier) selected = band;
  }
  return number(selected, key, "USD/year");
}

export function maryland(context: BaseRuleContext): readonly StateTaxBase[] {
  const {
    input,
    options: { federalData },
  } = context;
  const worksheet = federalLines(input).additionalLines;
  const subtract = context.programs.some(rule => rule.program === "md-dependent-care-subtraction-v2");
  if (!subtract || !hasForm2441Lines(worksheet)) return marylandBase(context, 0);
  const [low, high] = filedCareBasisRange(input, federalData);
  const payer = filedCarePayer(context, low, high);
  if (payer) return payer;
  if (low === high) return marylandBase(context, low);
  // Payments alone can bound line 6. Check the endpoints first, then each interior
  // whole-dollar settlement, including county tax and the refundable supplement.
  if (input.federalCareSource !== "household" && federalData && low < high) {
    const calculate = createStateCreditCalculator({ federalData });
    let least = Infinity;
    let highest = -Infinity;
    for (let i = low; i <= high; i++) {
      const basis = i === low ? high : i - 1;
      const [base] = marylandBase(context, basis);
      const total = marylandSettlement(input, base, federalData, calculate);
      least = Math.min(least, total);
      highest = Math.max(highest, total);
      if (highest - least > materiality.annualTaxUsd) break;
    }
    if (highest - least <= materiality.annualTaxUsd) return marylandBase(context, low);
  }
  throw new CoverageError(
    "careExpenseBasis",
    "Maryland Form 502 needs Form 2441 line 6 for the care subtraction. See https://github.com/yuorme/tax-visualizer/issues/693.",
  );
}

/**
 * Filed federal lines stay fixed while an unknown payer moves Form 502 line 14. Compare every payer split
 * with each care basis, pension bound and filing requirement still open. Returns nothing when no split matters.
 */
function filedCarePayer(context: BaseRuleContext, low: number, high: number): readonly StateTaxBase[] | undefined {
  const {
    input,
    options: { federalData },
  } = context;
  const facts: CarePayerInputs = input.jurisdictionInputs;
  if (!federalData || input.federalCareSource === "household" || facts.mdTwoIncomeOffset !== undefined) return;
  // The maximum pension bound also carries a small unconfirmed renters' claim.
  const bounds =
    facts.saRetirementBound === undefined
      ? (["ordinary", "minimum", "maximum"] as const)
      : ([facts.saRetirementBound] as const);
  const trials = bounds.map(saRetirementBound => {
    const trial = { ...context, input: { ...input, jurisdictionInputs: { ...facts, saRetirementBound } } };
    return { trial, lines: marylandColumns(trial) };
  });
  // Without an open split the existing care, pension and gross-income checks apply unchanged.
  let open = false;
  for (let care = low; care <= high && !open; care++) open = trials.some(({ lines }) => lines.line14(care).open);
  if (!open) return;
  const gap = trials.some(({ lines }) => lines.filing?.missingGross) ? missingMarylandGross() : carePayerGap();
  const calculate = createStateCreditCalculator({ federalData });
  let least = Infinity;
  let highest = -Infinity;
  for (const { trial, lines } of trials) {
    const price = (care: number, mdTwoIncomeOffset: number) => {
      const jurisdictionInputs: CarePayerInputs = { ...trial.input.jurisdictionInputs, mdTwoIncomeOffset };
      const keys: number[] = [];
      marylandBase({ ...trial, input: { ...trial.input, jurisdictionInputs } }, care, (base, other) => {
        const { total, key } = marylandPrice(input, jurisdictionInputs, base, federalData, calculate);
        least = Math.min(least, decimalSum(total, other));
        highest = Math.max(highest, decimalSum(total, other));
        keys.push(...key);
      });
      if (decimalSum(highest, -least) > materiality.annualTaxUsd) throw gap;
      return keys.join();
    };
    scanSteps(high - low, step => {
      const care = low + step;
      const { minimum, maximum } = lines.line14(care);
      return scanSteps(maximum - minimum, offset => price(care, offset));
    });
  }
  // Report the higher total within tolerance: the lower earner paid.
  const jurisdictionInputs: CarePayerInputs = { ...facts, mdTwoIncomeOffset: 0 };
  return marylandBase({ ...context, input: { ...input, jurisdictionInputs } }, low, () => {});
}

function marylandPrice(
  input: BaseRuleContext["input"],
  jurisdictionInputs: BaseRuleContext["input"]["jurisdictionInputs"],
  base: StateTaxBase,
  federalData: NonNullable<BaseRuleContext["options"]["federalData"]>,
  calculate: ReturnType<typeof createStateCreditCalculator>,
) {
  const state = marylandReturn({ ...input, jurisdictionInputs }, base, federalData, calculate);
  const local = (state.returnLines.countyIncomeTax ?? 0) + (state.returnLines.cityIncomeTax ?? 0);
  // Tax before credits decides the poverty credit, which can raise local tax as income falls.
  return { total: returnTotal(state), key: [state.taxBeforeCredits, state.netIncomeTax, local] };
}

function marylandSettlement(
  input: BaseRuleContext["input"],
  base: StateTaxBase,
  federalData: NonNullable<BaseRuleContext["options"]["federalData"]>,
  calculate = createStateCreditCalculator({ federalData }),
) {
  return returnTotal(marylandReturn(input, base, federalData, calculate));
}

function marylandReturn(
  input: BaseRuleContext["input"],
  base: StateTaxBase,
  federalData: NonNullable<BaseRuleContext["options"]["federalData"]>,
  calculate: ReturnType<typeof createStateCreditCalculator>,
) {
  const schedule = calculateStateSchedule({ ...input, base });
  if (schedule.status === "incomplete") throw new CoverageError(schedule.gaps[0].path, schedule.gaps[0].reason);
  const stage = { ...input, base, schedule: schedule.value };
  const tax = calculate(stage);
  if (tax.status === "incomplete") throw new CoverageError(tax.gaps[0].path, tax.gaps[0].reason);
  return marylandLocalTaxes(stage, federalData, tax.value);
}

function returnTotal(state: ReturnType<typeof marylandLocalTaxes>) {
  return (
    state.netIncomeTax +
    (state.returnLines.countyIncomeTax ?? 0) +
    (state.returnLines.cityIncomeTax ?? 0) -
    (state.localSupplement?.amount ?? 0)
  );
}

function missingMarylandGross() {
  return new CoverageError(
    "federalGrossIncome",
    "Enter federal gross income before adjustments for Maryland Form 502 Instruction 1 (#696).",
  );
}

function marylandFilingLines({ input, program }: BaseRuleContext) {
  const p = program.params;
  if (!p["filing-threshold"]) return;
  const status = input.filingUnit.filingStatus;
  const olderAdults = input.filingUnit.adults.filter(a => attainedAge(a) >= number(p, "filing-threshold-age", "years"));
  const threshold =
    byStatus(p, "filing-threshold", status) +
    olderAdults.length * byStatus(p, "aged-filing-threshold-increment", status);
  // Form 502 Instruction 1(a–b) starts before federal adjustments. The household
  // model has no above-the-line deductions, but filed gross income can exceed AGI.
  const federal = federalLines(input);
  const filedGross = federal.additionalLines.federalGrossIncome;
  const facts = input.jurisdictionInputs;
  const railroadPensions = input.filingUnit.adults.map(a =>
    a.mdPension === "railroad" ||
    (facts.saRetirementBound === "maximum" && uncertainPension(a, input.data.jurisdiction, facts))
      ? -(a.annualQualifyingPension ?? 0)
      : 0,
  );
  const gross = decimalSum(
    filedGross === undefined ? federal.adjustedGrossIncome : finiteAmount(filedGross, "federalGrossIncome"),
    -taxableBenefitTotal(input.filingUnit),
    ...railroadPensions,
  );
  const below = Math.round(gross) < threshold;
  // Filed wages can be stale or a deduction can explain why they exceed AGI.
  // Only an omitted line with receipts on the other side of the floor needs a trial.
  const missingGross =
    below &&
    filedGross === undefined &&
    input.federalCareSource !== "household" &&
    Math.round(
      decimalSum(
        Math.max(totalIncomeWages(input.workers), federal.additionalLines.federalIncomeWages ?? 0),
        ...input.filingUnit.adults.map(a => a.annualQualifyingPension ?? 0),
        ...railroadPensions,
        federal.additionalLines.schedule1Line8z ?? 0,
      ),
    ) >= threshold;
  return { lines: { filingThreshold: threshold, belowFilingThreshold: Number(below) }, missingGross };
}

/** Worksheet 13D before care, with the range of line 14 for each amount of care and any split of its payment. */
function marylandColumns(context: BaseRuleContext) {
  const { input, program } = context;
  const p = program.params;
  const agi = Math.round(federalLines(input).adjustedGrossIncome);
  const joint = input.filingUnit.filingStatus === "married-filing-jointly";
  const filing = marylandFilingLines(context);
  const retirement = program.program === "md-resident-base-v2" ? retirementColumns(context) : undefined;
  const excluded = retirement?.total ?? 0;
  const lesser = retirement
    ? Math.max(0, Math.min(...retirement.columns.map(c => c.agi)))
    : Math.min(...input.workers.map(w => w.federalIncomeWages));
  const beforeCare = joint ? Math.round(Math.min(lesser, number(p, "two-income-subtraction-cap", "USD/year"))) : 0;
  function line14(care: number) {
    if (!joint || care <= 0) return { minimum: beforeCare, maximum: beforeCare, open: false };
    // Worksheet 13D attributes line 9 to its payer. The lowest line 14 charges it all to the lower earner.
    // Even with an optimal allocation, the lower column cannot exceed half the remaining combined income.
    const minimum = Math.min(beforeCare, Math.max(0, Math.round(lesser) - care));
    const maximum = Math.min(beforeCare, Math.max(0, Math.floor((agi - excluded - care) / 2)));
    // Below the filing floor both liabilities are zero. The refundable credits
    // use federal amounts and tax before credits, independent of line 14.
    const settled = filing?.lines.belowFilingThreshold && !filing.missingGross;
    return { minimum, maximum, open: minimum !== maximum && !settled };
  }
  return { filing, retirement, excluded, line14 };
}

/** With a recorder, report both filing alternatives and other local tax instead of testing them alone. */
function marylandBase(
  context: BaseRuleContext,
  care: number,
  record?: (base: StateTaxBase, otherTax: number) => void,
): readonly StateTaxBase[] {
  const income = ordinary(context, false, true);
  const { input, program } = context;
  const p = program.params;
  const agi = Math.round(federalLines(input).adjustedGrossIncome);
  const status = input.filingUnit.filingStatus;
  const joint = status === "married-filing-jointly";
  const { filing, retirement, excluded, line14 } = marylandColumns(context);
  const range = line14(care);
  let twoIncome = range.maximum;
  if (range.open) {
    const { mdTwoIncomeOffset: offset }: CarePayerInputs = input.jurisdictionInputs;
    if (offset === undefined) throw filing?.missingGross ? missingMarylandGross() : carePayerGap();
    twoIncome = Math.min(range.maximum, range.minimum + offset);
  }
  const bands = group(p["exemption-bands"], "exemption-bands");
  const perPerson = bandAmount(
    bands[joint || status === "head-of-household" ? "joint-and-head" : "single-and-separate"],
    agi,
    "per-person",
  );
  const olderDependents = p["minimum-dependent-age-for-extra-exemption"]
    ? input.filingUnit.dependents.filter(
        d =>
          (d.childTaxCreditQualifyingChild || d.otherDependentCreditEligible) &&
          d.age >= number(p, "minimum-dependent-age-for-extra-exemption", "years"),
      ).length
    : 0;
  const exemptions =
    dependentExemptions(input, perPerson, perPerson) +
    olderDependents * perPerson +
    (retirement ? retirement.boxes * number(p, "additional-exemption", "USD/year") : 0);
  let deduction = byStatus(p, "standard-deduction", status);
  let lines = {};
  if (input.elections.state === "itemized") {
    const itemized = federalItemized(context);
    const reduction = Math.round(
      (excess(agi, byStatus(p, "itemized-phaseout-threshold", status)) *
        number(p, "itemized-phaseout-rate", "percent")) /
        100,
    );
    deduction = Math.max(0, itemized.deduction - reduction);
    lines = { ...itemized.lines, itemizedReduction: reduction };
  }
  const base = makeBase(
    input,
    {
      ...income,
      adjustedGrossIncome: income.adjustedGrossIncome - excluded - care - twoIncome,
      subtractions: income.subtractions + excluded + care + twoIncome,
      deduction,
      exemptions,
    },
    {
      ...lines,
      ...filing?.lines,
      ...(retirement && {
        taxableBenefitsExcluded: retirement.benefits,
        pensionExclusion: excluded - retirement.benefits - retirement.reader,
        readerSubtraction: retirement.reader,
      }),
      twoIncomeSubtraction: twoIncome,
      ...(range.open && { maxTwoIncomeSubtraction: range.maximum }),
      ...((care || hasForm2441Lines(federalLines(input).additionalLines)) && { dependentCareSubtraction: care }),
    },
  );
  record?.(base, 0);
  if (filing?.missingGross) {
    const { federalData } = context.options;
    if (!federalData) throw missingMarylandGross();
    const required = { ...base, returnLines: { ...base.returnLines, belowFilingThreshold: 0 } };
    const facts = input.jurisdictionInputs;
    // Named localities settle on the return. Only the filing-required alternative
    // can incur the separate statewide benchmark.
    const benchmark = facts.marylandLocality
      ? 0
      : decimalProduct(
          decimalSum(...input.workers.map(w => w.grossAnnualWages)),
          decimalSum(
            amount(facts.countyEffectivePercentOfGross, "countyEffectivePercentOfGross"),
            amount(facts.cityEffectivePercentOfGross, "cityEffectivePercentOfGross"),
          ),
        ) / 100;
    if (record) {
      record(required, benchmark);
      return [base];
    }
    const change = decimalSum(
      marylandSettlement(input, required, federalData),
      benchmark,
      -marylandSettlement(input, base, federalData),
    );
    if (Math.abs(change) > materiality.annualTaxUsd) throw missingMarylandGross();
  }
  return [base];
}

export function northCarolina(context: BaseRuleContext): readonly StateTaxBase[] {
  const income = ordinary(context);
  const { input, program } = context;
  const p = program.params;
  const status = input.filingUnit.filingStatus;
  let deduction = byStatus(p, "standard-deduction", status);
  let lines = {};
  if (input.elections.state === "itemized") {
    const c = categories(context);
    const housing = Math.min(
      Math.min(c.property, saltCap(context)) + c.mortgage,
      number(p, "mortgage-property-tax-itemized-cap", "USD/year"),
    );
    deduction = housing + c.charity + c.medical;
    lines = { itemizedHousing: housing, medicalDeduction: c.medical, charityDeduction: c.charity };
  }
  const multiplier = number(
    group(p["child-band-income-multipliers"], "child-band-income-multipliers"),
    status,
    "multiplier",
  );
  const perChild = bandAmount(
    p["child-deduction-bands-single"],
    federalLines(input).adjustedGrossIncome,
    "per-qualifying-child",
    multiplier,
  );
  const filerEligible = input.filingUnit.adults.some(a => a.eligibleSsn);
  const possibleChildren = input.filingUnit.dependents.filter(
    d => filerEligible && d.childTaxCreditQualifyingChild && d.eligibleSsn,
  );
  const childAge =
    perChild > 0 && possibleChildren.length
      ? number(federalParameters(context, "us-federal-child-credits-v1"), "child-age-exclusive", "years")
      : 0;
  const adjustments = program.program === "nc-resident-base-v2" ? retirement(context) : undefined;
  const subtraction = adjustments?.total ?? 0;
  const childDeduction = perChild * possibleChildren.filter(d => d.age < childAge).length;
  return [
    makeBase(
      input,
      {
        ...income,
        adjustedGrossIncome: income.adjustedGrossIncome - subtraction,
        subtractions: income.subtractions + subtraction,
        deduction,
        exemptions: childDeduction + number(p, "personal-exemption", "USD/year"),
      },
      { ...lines, ...adjustments?.lines, childDeduction },
    ),
  ];
}

export function southCarolina(context: BaseRuleContext): readonly StateTaxBase[] {
  const { input, program } = context;
  requireElection(input.elections.state, ["standard"]);
  const income = conformWages(input, conforming);
  const p = program.params;
  const status = input.filingUnit.filingStatus;
  const agi = Math.round(federalLines(input).adjustedGrossIncome);
  const maximum = byStatus(p, "sciad-maximum", status);
  const adjustments = program.program === "sc-agi-sciad-base-v3" ? retirement(context) : undefined;
  const subtraction = adjustments?.total ?? 0;
  const [addition, maxAddition] = program.program === "sc-agi-sciad-base-v1" ? [0, 0] : careWageAdditions(context);
  const start = byStatus(p, "sciad-phaseout-start", status);
  const end = byStatus(p, "sciad-phaseout-end", status);
  if (end <= start) throw new CoverageError("sciad-phaseout-end", "SCIAD phaseout must have positive width");
  const increment = positive(p, "sciad-rounding-increment", "USD/year");
  const numerator = maximum * Math.min(end - start, excess(agi, start));
  const denominator = (end - start) * increment;
  if (!Number.isSafeInteger(numerator) || !Number.isSafeInteger(denominator)) {
    throw new CoverageError("sciad", "SCIAD whole-dollar arithmetic exceeds exact integer representation");
  }
  const reduction = Math.floor(numerator / denominator) * increment;
  const dependents = input.filingUnit.dependents.filter(
    d => d.childTaxCreditQualifyingChild || d.otherDependentCreditEligible,
  );
  const underSix =
    dependents.filter(d => d.age < number(p, "additional-dependent-age-exclusive", "years")).length *
    number(p, "additional-under-six-deduction", "USD/year");
  return [
    makeBase(
      input,
      {
        ...income,
        adjustedGrossIncome: income.adjustedGrossIncome + addition - subtraction,
        subtractions: income.subtractions + subtraction,
        additions: income.additions + addition,
        deduction: maximum - reduction,
        exemptions:
          dependentExemptions(
            input,
            number(p, "dependent-exemption", "USD/year"),
            number(p, "adult-exemption", "USD/year"),
          ) + underSix,
      },
      {
        ...adjustments?.lines,
        sciadReduction: reduction,
        underSixDeduction: underSix,
        ...(addition && { careWageAddition: addition }),
        ...(maxAddition > addition && { maxCareWageAddition: maxAddition }),
      },
    ),
  ];
}

export function virginia(context: BaseRuleContext, claimAge = true, election?: number): readonly StateTaxBase[] {
  const income = ordinary(context, true);
  const { input, program } = context;
  const p = program.params;
  const status = input.filingUnit.filingStatus;
  let deduction = byStatus(p, "standard-deduction", status);
  let lines = {};
  if (input.elections.state === "itemized") {
    const agi = federalLines(input).adjustedGrossIncome;
    // Virginia Schedule A enters the whole-dollar floor on line 3 before subtraction on line 4.
    const medicalFloor = roundProduct(agi, number(p, "medical-agi-floor-percent", "percent") / 100);
    const c = categories(context, medicalFloor);
    const threshold = byStatus(p, "itemized-phaseout-threshold", status);
    const payment = taxPayment(context);
    const limited = agi > threshold;
    const sales = input.elections.federal === "itemized-sales-tax";
    const cappedTax =
      limited || sales ? Math.min(payment, saltCap(context), byStatus(p, "sales-income-salt-cap", status)) : payment;
    const tax = p["whole-dollar-line-5a"] ? Math.round(cappedTax) : cappedTax;
    const total = c.medical + c.charity + c.mortgage + c.property + tax + (context.repaymentItemization ?? 0);
    const result = limitedItemized(
      total,
      c.medical,
      agi,
      threshold,
      number(p, "itemized-phaseout-rate", "percent") / 100,
      number(p, "itemized-phaseout-maximum-percent", "percent") / 100,
    );
    // Worksheet line 11 prescribes three decimal places, a representation operation rather than a policy rate.
    const ratio = total > c.medical ? Math.round((result.reduction / (total - c.medical)) * 1000) / 1000 : 0;
    const incomeRemoval = sales ? 0 : tax - Math.round(tax * ratio);
    deduction = Math.max(0, result.deduction - incomeRemoval);
    lines = {
      medicalDeduction: c.medical,
      charityDeduction: c.charity,
      itemizedBeforeLimitation: total,
      itemizedReduction: result.reduction,
      itemizedReductionRatio: ratio,
      incomeTaxRemoval: incomeRemoval,
    };
  }
  const perPerson = number(p, "per-person-exemption", "USD/year");
  const ageLines: Record<string, number> = {};
  let ageDeduction = 0;
  let ageExemptions = 0;
  if (program.program === "va-resident-base-v2") {
    const adjusted = virginiaRetirement(context, claimAge, election);
    deduction += adjusted.premium;
    Object.assign(ageLines, adjusted.lines);
    ageDeduction = adjusted.total;
    ageExemptions = adjusted.exemptions;
  } else if (claimAge && p["age-deduction"]) {
    const age = group(p["age-deduction"], "age-deduction");
    const eligible = input.filingUnit.adults.filter(a => attainedAge(a) >= number(age, "minimum-age", "years"));
    if (eligible.length) {
      const start = number(age, status === "married-filing-jointly" ? "married-start" : "unmarried-start", "USD/year");
      ageDeduction = Math.max(
        0,
        eligible.length * number(age, "maximum", "USD/year") - excess(income.adjustedGrossIncome, start),
      );
      const exemption = number(age, "exemption", "USD/year");
      ageExemptions = eligible.length * exemption;
      // Line 15 splits the combined award equally. Reconcile the two whole-dollar entries.
      const first = Math.round(ageDeduction / eligible.length);
      eligible.forEach((adult, index) => {
        ageLines[`ageDeduction:${adult.id}`] = index === 0 ? first : ageDeduction - first;
        ageLines[`ageExemption:${adult.id}`] = exemption;
      });
    }
  }
  const adjustedGrossIncome = income.adjustedGrossIncome - ageDeduction;
  const threshold = byStatus(p, "filing-threshold", status);
  const build = (care: number) =>
    makeBase(
      input,
      {
        ...income,
        adjustedGrossIncome,
        subtractions: income.subtractions + ageDeduction,
        deduction: deduction + care,
        exemptions: dependentExemptions(input, perPerson, perPerson) + ageExemptions,
      },
      {
        ...lines,
        ...ageLines,
        ...(care && { dependentCareDeduction: care }),
        filingThreshold: threshold,
        belowFilingThreshold: adjustedGrossIncome < threshold ? 1 : 0,
      },
    );
  const rule = context.programs.find(r => r.program === "va-dependent-care-deduction-v2");
  const base = rule
    ? applyCareRange(context, rule.params, virginiaCareDeduction(context, rule.params), build)
    : build(0);
  const mask = ageLines.disabilityElection;
  return [
    ageExemptions
      ? {
          ...base,
          unitId: `${base.unitId}:age${mask ? `:disability-${mask}` : ""}`,
          returnLines: { ...base.returnLines, claimsAge: 1 },
        }
      : base,
  ];
}

export function westVirginia(context: BaseRuleContext): readonly StateTaxBase[] {
  const { input, program } = context;
  requireElection(input.elections.state, ["no-deduction"]);
  const income = conformWages(input, conforming);
  const p = program.params;
  const q = component(context, "wv-low-income-earned-income-exclusion-v1");
  const agi = Math.round(federalLines(input).adjustedGrossIncome);
  const status = input.filingUnit.filingStatus;
  const exclusion =
    agi <= byStatus(q, "agi-eligibility-maximum", status)
      ? Math.round(
          Math.min(
            agi,
            input.workers.reduce((sum, w) => sum + w.federalIncomeWages, 0),
            byStatus(q, "exclusion-maximum", status),
          ),
        )
      : 0;
  const perPerson = number(p, "per-person-exemption", "USD/year");
  const modifications =
    program.program === "wv-resident-base-v2" ? westVirginiaRetirement(context, exclusion) : undefined;
  const subtractions = exclusion + (modifications?.total ?? 0);
  return [
    makeBase(
      input,
      {
        ...income,
        taxableStartingIncome: income.adjustedGrossIncome - subtractions,
        subtractions: income.subtractions + subtractions,
        deduction: byStatus(p, "standard-deduction", status),
        exemptions:
          modifications && input.filingUnit.adults.some(federallyClaimable)
            ? number(p, "dependent-filer-exemption", "USD/year")
            : dependentExemptions(input, perPerson, perPerson) + (modifications?.exemption ?? 0),
      },
      { lowIncomeEarnedIncomeExclusion: exclusion, ...modifications?.lines },
    ),
  ];
}
