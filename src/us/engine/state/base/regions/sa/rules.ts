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

/** Trial facts the Maryland pricers add. Household inputs never carry them. */
export type MarylandCareTrial = BaseRuleContext["input"]["jurisdictionInputs"] & {
  /** Form 502 line 14 dollars above its lowest value over the payer shares. Unset means the shares are unknown. */
  mdTwoIncomeShare?: number;
  observeMarylandTotal?: (total: number) => void;
};

export function marylandPayerGap() {
  return new CoverageError(
    "mdDependentCarePayer",
    "Worksheet 13D requires each spouse's share of care expenses (https://github.com/yuorme/tax-visualizer/issues/669).",
  );
}

/**
 * Visit the lowest and highest payer shares, then bisect each interval whose ends sit on different tax steps.
 * Between steps the signed total moves one way with line 14, so its ends bound it.
 */
export function searchPayerShares<T>(
  cap: number,
  price: (share: number) => T | undefined,
  stepped: (a: T, b: T) => boolean,
  stop: () => boolean,
) {
  const first = price(0);
  if (first === undefined) return false;
  const last = cap ? price(cap) : first;
  if (last === undefined) return false;
  const pending: [number, T, number, T][] = [[0, first, cap, last]];
  while (pending.length && !stop()) {
    const next = pending.pop();
    if (!next) break;
    const [low, a, high, b] = next;
    if (high - low <= 1 || !stepped(a, b)) continue;
    const middle = Math.floor((low + high) / 2);
    const value = price(middle);
    if (value === undefined) return false;
    pending.push([low, a, middle, value], [middle, value, high, b]);
  }
  return true;
}

export function maryland(context: BaseRuleContext): readonly StateTaxBase[] {
  const {
    input,
    options: { federalData },
  } = context;
  const worksheet = federalLines(input).additionalLines;
  const subtract = context.programs.some(rule => rule.program === "md-dependent-care-subtraction-v2");
  const [low, high] = subtract && hasForm2441Lines(worksheet) ? filedCareBasisRange(input, federalData) : [0, 0];
  const facts = input.jurisdictionInputs as MarylandCareTrial;
  // Household elections also price the Schedule A feedback, so they try the payer shares outside this stage.
  const household = input.federalCareSource === "household";
  const basisGap = () =>
    new CoverageError(
      "careExpenseBasis",
      "Maryland Form 502 needs Form 2441 line 6 for the care subtraction. See https://github.com/yuorme/tax-visualizer/issues/693.",
    );
  if (low > high || (low < high && (household || !federalData))) throw basisGap();
  const first = marylandBase(context, low);
  const missingGross = first.filing?.missingGross ?? false;
  if (household) {
    if (first.payerOpen && facts.mdTwoIncomeShare === undefined) throw marylandPayerGap();
    if (facts.observeMarylandTotal && input.pass === "final" && federalData)
      facts.observeMarylandTotal(
        decimalSum(
          federalLines(input).netIncomeTax,
          marylandSettlement(input, first.base, federalData).total,
          facts.marylandLocality ? 0 : (context.options.localIncomeTaxPaid ?? 0),
        ),
      );
    return [first.base];
  }
  if (low === high && !first.payerOpen && !missingGross) return [first.base];
  if (!federalData) throw missingGross ? missingMarylandGross() : marylandPayerGap();

  // Price every open fact together: line 6, the payer shares and the filing decision.
  const calculate = createStateCreditCalculator({ federalData });
  // Named localities settle on the return. Only the filing-required alternative
  // can incur the separate statewide benchmark.
  const benchmark =
    !missingGross || facts.marylandLocality
      ? 0
      : decimalProduct(
          decimalSum(...input.workers.map(w => w.grossAnnualWages)),
          decimalSum(
            amount(facts.countyEffectivePercentOfGross, "countyEffectivePercentOfGross"),
            amount(facts.cityEffectivePercentOfGross, "cityEffectivePercentOfGross"),
          ),
        ) / 100;
  const cap = number(context.program.params, "two-income-subtraction-cap", "USD/year");
  let least = Infinity;
  let most = -Infinity;
  let belowLeast = Infinity;
  let belowMost = -Infinity;
  let filingMatters = false;
  let payerMatters = false;
  const spread = () => decimalSum(most, -least);
  const record = (total: number) => {
    least = Math.min(least, total);
    most = Math.max(most, total);
    facts.observeMarylandTotal?.(total);
  };
  for (let i = low; i <= high; i++) {
    const basis = i === low ? low : i === low + 1 ? high : i - 1;
    let start = Infinity;
    let end = -Infinity;
    const settle = (share: number) => {
      const trial = marylandBase(context, basis, share);
      const settled = marylandSettlement(input, trial.base, federalData, calculate);
      record(settled.total);
      let required = settled;
      if (missingGross) {
        belowLeast = Math.min(belowLeast, settled.total);
        belowMost = Math.max(belowMost, settled.total);
        const filed = marylandBase(context, basis, share, true).base;
        required = marylandSettlement(input, filed, federalData, calculate);
        const total = decimalSum(required.total, benchmark);
        filingMatters ||= total !== settled.total;
        record(total);
      }
      start = Math.min(start, required.total);
      end = Math.max(end, required.total);
      return required;
    };
    searchPayerShares(
      marylandBase(context, basis).payerOpen ? cap : 0,
      settle,
      (a, b) => a.povertyRelief !== b.povertyRelief,
      () => spread() > materiality.annualTaxUsd,
    );
    if (basis === low) payerMatters = decimalSum(end, -start) > materiality.annualTaxUsd;
    if (spread() > materiality.annualTaxUsd) break;
  }
  if (spread() <= materiality.annualTaxUsd) return [marylandBase(context, low, 0).base];
  if (missingGross && filingMatters && decimalSum(belowMost, -belowLeast) <= materiality.annualTaxUsd)
    throw missingMarylandGross();
  if (low < high && !payerMatters) throw basisGap();
  throw marylandPayerGap();
}

function marylandSettlement(
  input: BaseRuleContext["input"],
  base: StateTaxBase,
  federalData: NonNullable<BaseRuleContext["options"]["federalData"]>,
  calculate = createStateCreditCalculator({ federalData }),
) {
  const schedule = calculateStateSchedule({ ...input, base });
  if (schedule.status === "incomplete") throw new CoverageError(schedule.gaps[0].path, schedule.gaps[0].reason);
  const stage = { ...input, base, schedule: schedule.value };
  const tax = calculate(stage);
  if (tax.status === "incomplete") throw new CoverageError(tax.gaps[0].path, tax.gaps[0].reason);
  const state = marylandLocalTaxes(stage, federalData, tax.value);
  return {
    total: decimalSum(
      state.netIncomeTax,
      state.returnLines.countyIncomeTax ?? 0,
      state.returnLines.cityIncomeTax ?? 0,
      -(state.localSupplement?.amount ?? 0),
    ),
    // The local poverty relief starts or stops with the state credit.
    povertyRelief: state.nonrefundableCredits.some(c => c.programId === "md-poverty-credit" && c.amount > 0),
  };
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

/** One Maryland return for a given line 6 and payer share. `filingRequired` prices the other filing decision. */
function marylandBase(
  context: BaseRuleContext,
  care: number,
  share = (context.input.jurisdictionInputs as MarylandCareTrial).mdTwoIncomeShare,
  filingRequired = false,
) {
  const income = ordinary(context, false, true);
  const { input, program } = context;
  const p = program.params;
  const agi = Math.round(federalLines(input).adjustedGrossIncome);
  const status = input.filingUnit.filingStatus;
  const joint = status === "married-filing-jointly";
  const filing = marylandFilingLines(context);
  const retirement = program.program === "md-resident-base-v2" ? retirementColumns(context) : undefined;
  const excluded = retirement?.total ?? 0;
  const lesser = retirement
    ? Math.max(0, Math.min(...retirement.columns.map(c => c.agi)))
    : Math.min(...input.workers.map(w => w.federalIncomeWages));
  let twoIncome = joint ? Math.round(Math.min(lesser, number(p, "two-income-subtraction-cap", "USD/year"))) : 0;
  let payerOpen = false;
  if (joint && care > 0) {
    // Worksheet 13D line 4 takes each spouse's own share of line 9. The lowest line 14 charges it all to the
    // lower earner. Even with an optimal allocation, the lower column cannot exceed half the remaining income.
    let minimum = Math.min(twoIncome, Math.max(0, Math.round(lesser) - care));
    twoIncome = Math.min(twoIncome, Math.max(0, Math.floor((agi - excluded - care) / 2)));
    // Filed wages that exceed the income on the return cannot bound either column.
    if (minimum > twoIncome) minimum = 0;
    // Below the filing floor both liabilities are zero. The refundable credits
    // use federal amounts and tax before credits, independent of line 14.
    const required = filingRequired || !filing?.lines.belowFilingThreshold;
    payerOpen = minimum !== twoIncome && (required || !!filing?.missingGross);
    if (required && share !== undefined) twoIncome = Math.min(twoIncome, minimum + share);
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
      ...(filingRequired && { belowFilingThreshold: 0 }),
      ...(retirement && {
        taxableBenefitsExcluded: retirement.benefits,
        pensionExclusion: excluded - retirement.benefits - retirement.reader,
        readerSubtraction: retirement.reader,
      }),
      twoIncomeSubtraction: twoIncome,
      ...((care || hasForm2441Lines(federalLines(input).additionalLines)) && { dependentCareSubtraction: care }),
    },
  );
  return { base, filing, payerOpen };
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
