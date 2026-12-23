import materiality from "../../../../../../../data/us/materiality.json" with { type: "json" };
import { type FilingUnit, federallyClaimable } from "../../../../../contracts/household.ts";
import type { JurisdictionInputs } from "../../../../../contracts/stages.ts";
import { taxableBenefitTotal } from "../../../../federal/seniors.ts";
import { decimalSum } from "../../../../wage-arithmetic.ts";
import { createStateCreditCalculator } from "../../../credits/index.ts";
import { marylandLocalTaxes } from "../../../credits/regions/sa/maryland-local.ts";
import { calculateStateSchedule } from "../../../schedules/index.ts";
import { byStatus, CoverageError, excess, federalLines, number } from "../../shared.ts";
import type { BaseRuleContext, StateBaseFormula, StateBaseRuleWithCandidates } from "../../types.ts";
import { filedTax } from "../sc/filed.ts";
import { retirementGap, uncertainPension, wvBillFloor } from "./retirement.ts";
import type { MarylandCareTrial } from "./rules.ts";
import { unallocatedIncome, virginiaRetirement } from "./virginia-retirement.ts";

type Adult = FilingUnit["adults"][number];
type Bound = JurisdictionInputs["saRetirementBound"];

function pensionKind(kind: Adult["mdPension"], facts: JurisdictionInputs) {
  if (kind && kind !== "unclassified") return kind;
  if (!kind && facts.ordinaryPrivatePension) return "ordinary";
  if (facts.saRetirementBound === "minimum") return "ineligible";
  if (facts.saRetirementBound === "maximum") return "railroad";
  return "ordinary";
}

function marylandExclusion({ input, program }: BaseRuleContext, adult: Adult, pension: number) {
  const p = program.params;
  const kind = pensionKind(adult.mdPension, input.jurisdictionInputs);
  if (kind === "ineligible") return 0;
  if (kind === "railroad") return pension;
  const service = adult.age >= number(p, "special-service-age", "years");
  const special =
    kind === "military"
      ? number(p, service ? "military-limit" : "early-military-limit", "USD/year")
      : kind === "public-safety" && service
        ? number(p, "service-limit", "USD/year")
        : 0;
  const first = Math.min(pension, special);
  const disabled =
    input.filingUnit.mdPensionDisability ??
    (input.jurisdictionInputs.saRetirementBound === "maximum" && !input.jurisdictionInputs.ordinaryPrivatePension);
  const regular = adult.age >= number(p, "filing-threshold-age", "years") || disabled;
  if (!regular && !(kind === "ranger" && service)) return first;
  // Worksheet 13A/13E uses the recipient's full payments, including the untaxed portion.
  const benefits = Math.round(
    decimalSum(adult.socialSecurityBenefits?.gross ?? 0, adult.railroadEquivalentBenefits?.gross ?? 0),
  );
  const room = excess(number(p, "pension-maximum", "USD/year"), benefits);
  return first + Math.min(pension - first, room, regular ? Infinity : number(p, "service-limit", "USD/year"));
}

// Federal line 6b cancels entirely. Assign each remaining pension and wage to its owner
// before computing PIT-RES line 11 or Maryland Worksheet 13D.
export function retirementColumns(context: BaseRuleContext) {
  const { input, program } = context;
  const p = program.params;
  const de = input.data.jurisdiction === "US-DE";
  const age = number(p, de ? "additional-standard-age" : "filing-threshold-age", "years");
  const benefits = Math.round(taxableBenefitTotal(input.filingUnit));
  const columns = input.filingUnit.adults.map((a, index) => {
    const wages = Math.round(input.workers.find(w => w.workerId === a.id)?.federalIncomeWages ?? 0);
    const pension = Math.round(a.annualQualifyingPension ?? 0);
    let exclusion = 0;
    const partial = input.jurisdictionInputs.saPensionExclusions?.[index];
    if (partial !== undefined && uncertainPension(a, input.data.jurisdiction, input.jurisdictionInputs)) {
      exclusion = partial;
    } else if (de) {
      const kind = pensionKind(a.dePension, input.jurisdictionInputs);
      const full = a.age >= number(p, "retirement-age", "years") || kind === "military";
      exclusion =
        kind === "ineligible"
          ? 0
          : kind === "railroad"
            ? pension
            : Math.min(pension, number(p, full ? "retirement-limit" : "early-pension-limit", "USD/year"));
    } else exclusion = marylandExclusion(context, a, pension);
    const boxes = Number(a.age >= age) + Number(!!a.legallyBlind);
    // Form 502SU code h is a line 13 subtraction in the reader user's own 13D column.
    const reader =
      !de && a.legallyBlind
        ? Math.min(Math.round(a.mdReaderExpenses ?? 0), number(p, "personal-reader-limit", "USD/year"))
        : 0;
    return { adult: a, wages, exclusion, reader, boxes, agi: wages + pension - exclusion - reader };
  });
  const reader = columns.reduce((sum, c) => sum + c.reader, 0);
  const total = columns.reduce((sum, c) => sum + c.exclusion, benefits + reader);
  columns[0].agi +=
    Math.round(federalLines(input).adjustedGrossIncome) - total - columns.reduce((sum, c) => sum + c.agi, 0);
  return { columns, total, benefits, reader, boxes: columns.reduce((sum, c) => sum + c.boxes, 0) };
}

export function delawareAdjustments(context: BaseRuleContext) {
  const { program, input, options } = context;
  const { columns, total, boxes, benefits } = retirementColumns(context);
  const p = program.params;
  const separate = options.filing === "separate-on-one-return";
  const extra = number(p, "additional-standard", "USD/year");
  function low(group: typeof columns) {
    if (
      group.some(
        ({ adult: a }) =>
          a.age < number(p, "retirement-age", "years") &&
          !(a.deDisabled ?? input.jurisdictionInputs.saRetirementBound === "maximum"),
      )
    )
      return 0;
    if (group.reduce((sum, c) => sum + c.wages, 0) >= group.length * number(p, "earned-income-below", "USD/year"))
      return 0;
    if (group.reduce((sum, c) => sum + c.agi, 0) > group.length * number(p, "income-maximum", "USD/year")) return 0;
    return group.length * number(p, "low-income-exclusion", "USD/year");
  }
  const allowances = columns.map(c => (separate ? low([c]) : 0));
  const line11 = separate ? allowances.reduce((a, b) => a + b, 0) : low(columns);
  return {
    total: total + line11,
    extra: boxes * extra,
    lines: { lowIncomeExclusion: line11, taxableBenefitsExcluded: benefits },
    columns: columns.map((c, i) => ({
      income: c.agi - allowances[i],
      extra: c.boxes * extra,
      subtraction:
        c.exclusion +
        allowances[i] +
        Math.round(
          decimalSum(c.adult.socialSecurityBenefits?.taxable ?? 0, c.adult.railroadEquivalentBenefits?.taxable ?? 0),
        ),
    })),
  };
}

// On filed federal lines compare both columns together. A Maryland county can still
// charge tax after the state nonrefundable credit has cleared the entire state bill.
export function filedAtlanticContext(
  context: BaseRuleContext,
  rule: StateBaseFormula | StateBaseRuleWithCandidates,
  direct: boolean,
) {
  const { input, options } = context;
  if (
    ["US-DE", "US-MD", "US-VA"].includes(input.data.jurisdiction) &&
    input.filingUnit.adults.some(federallyClaimable)
  ) {
    // Ignore speculative exclusions, even inside a trial election. No dependent
    // deduction or personal credit can change a bill already reduced to zero.
    const least: BaseRuleContext = {
      ...context,
      input: {
        ...input,
        jurisdictionInputs: {
          ...input.jurisdictionInputs,
          saRetirementBound: "minimum",
          saPensionExclusions: undefined,
        },
      },
    };
    const agi = Math.round(federalLines(input).adjustedGrossIncome);
    const single = input.filingUnit.filingStatus === "single";
    const de = input.data.jurisdiction === "US-DE";
    function virginiaMayOweTax() {
      if (!single || typeof rule === "function") return true;
      const [base] = rule.calculate(least);
      if (base.returnLines.belowFilingThreshold) return false;
      // Form 760 line 10 is independent of the dependent standard deduction limit.
      // Prove zero before counting any personal exemption or credit.
      return base.election !== "itemized" || base.adjustedGrossIncome > base.deduction;
    }
    // PIT-RES line 11 applies once on a single return. Form 502 status 6 uses
    // the ordinary single filing floor without the senior increment.
    const positive =
      input.data.jurisdiction === "US-VA"
        ? virginiaMayOweTax()
        : single
          ? de
            ? agi > delawareAdjustments(least).total
            : agi > retirementColumns(least).total &&
              agi >= byStatus(context.program.params, "filing-threshold", "single")
          : retirementColumns(least).columns.some(c => c.agi > 0);
    if (positive || input.filingUnit.dependentCare || federalLines(input).earnedIncomeCredit)
      throw new CoverageError("claimableAsDependent", "Verify dependent-filer treatment for this return (#696)");
  }
  const allocation =
    ["US-VA", "US-WV"].includes(input.data.jurisdiction) &&
    input.filingUnit.adults.length > 1 &&
    input.jurisdictionInputs.saRetirementBound === undefined
      ? unallocatedIncome(context)
      : 0;
  const gap =
    retirementGap(input.filingUnit, input.data, input.jurisdictionInputs) ??
    (allocation
      ? { path: "incomeAllocation", reason: "Identify each spouse’s share of other filed income or losses (#696)" }
      : undefined);
  const { annualOwnerTax: bill, propertyReliefAlreadyIncluded: net } = input.jurisdictionInputs;
  const gross =
    input.data.jurisdiction === "US-WV" &&
    input.quantities.tenure === "owner" &&
    !net &&
    bill.status === "available" &&
    bill.origin === "User-entered" &&
    bill.value > 0 &&
    wvBillFloor(input.data, input.filingUnit, input.jurisdictionInputs, bill.value) < bill.value;
  if (!gap && !gross) return context;
  // Maryland also reports the totals its care payer and filing facts leave open under each bound.
  const open: number[] = [];
  const observeMarylandTotal = (total: number) => {
    open.push(total);
  };
  function price(saRetirementBound: Bound, annualOwnerTax = bill, vaFirstOtherIncome?: number) {
    const jurisdictionInputs: MarylandCareTrial = {
      ...input.jurisdictionInputs,
      saRetirementBound,
      annualOwnerTax,
      vaFirstOtherIncome,
      observeMarylandTotal,
    };
    const variant = { ...input, jurisdictionInputs };
    const ctx = { ...context, input: variant };
    if (typeof rule !== "function") {
      if (direct) return filedTax(ctx, rule.calculate(ctx));
      let best = Infinity;
      for (const candidate of rule.candidates(ctx)) best = Math.min(best, filedTax(ctx, candidate.bases));
      return best;
    }
    const bases = rule(ctx);
    if (!variant.jurisdictionInputs.marylandLocality || !options.federalData) return filedTax(ctx, bases);
    const [base] = bases;
    const schedule = calculateStateSchedule({ ...variant, base });
    if (schedule.status === "incomplete") throw new CoverageError(schedule.gaps[0].path, schedule.gaps[0].reason);
    const unit = { ...variant, base, schedule: schedule.value };
    const state = createStateCreditCalculator({ federalData: options.federalData })(unit);
    if (state.status === "incomplete") throw new CoverageError(state.gaps[0].path, state.gaps[0].reason);
    const local = marylandLocalTaxes(unit, options.federalData, state.value);
    return (
      state.value.netIncomeTax +
      local.returnLines.countyIncomeTax +
      local.returnLines.cityIncomeTax -
      (local.localSupplement?.amount ?? 0)
    );
  }
  const taxes = [price("minimum"), price("ordinary"), price("maximum")];
  if (allocation && input.data.jurisdiction === "US-VA") {
    // The spouse adjustment can peak between two identical endpoint taxes.
    // Check balanced VAGIs and both sides of the independent filing thresholds.
    const threshold = byStatus(context.program.params, "filing-threshold", "married-filing-separately");
    for (const bound of ["minimum", "maximum"] as const) {
      const variant = { ...input, jurisdictionInputs: { ...input.jurisdictionInputs, saRetirementBound: bound } };
      const { lines } = virginiaRetirement({ ...context, input: variant }, true);
      const [first, second] = input.filingUnit.adults.map(a => lines[`virginiaAgi:${a.id}`]);
      const balanced = Math.round((second - first) / 2);
      const shares = new Set([
        allocation,
        balanced,
        threshold - first - 1,
        threshold - first,
        second - threshold,
        second - threshold + 1,
      ]);
      for (const share of shares)
        if (share && share >= Math.min(0, allocation) && share <= Math.max(0, allocation))
          taxes.push(price(bound, bill, share));
    }
  }
  if (gap) taxes.push(...open);
  if (gap && Math.max(...taxes) - Math.min(...taxes) > materiality.annualTaxUsd)
    throw new CoverageError(gap.path, gap.reason);
  if (gross) {
    // Filed federal lines stay fixed. Each additional dollar of tax paid
    // can offset one dollar of HEPTC, except at its minimum refund step.
    const floor = wvBillFloor(input.data, input.filingUnit, input.jurisdictionInputs, bill.value);
    const high = Math.max(...taxes) + bill.value;
    const low = Math.min(...taxes) + bill.value;
    let min = low,
      max = high;
    const check = (value: number) => {
      for (const bound of ["minimum", "maximum"] as const) {
        const total = value + price(bound, { ...bill, value });
        min = Math.min(min, total);
        max = Math.max(max, total);
        if (max - min > materiality.annualTaxUsd)
          throw new CoverageError("annualPropertyBill", "Enter the net WV Class II bill after homestead relief (#794)");
      }
    };
    check(floor);
    // Refund floors are whole-dollar lines. Include interior steps when
    // the endpoints alone do not already prove a material difference.
    for (let value = Math.floor(floor) + 1; value < bill.value; value++) check(value);
  }
  return context;
}
