import { federallyClaimable, outsideWorkingAgeCoverage } from "../../../contracts/household.ts";
import type { StateBaseCalculator, StateBaseInput, StateTaxBase } from "../../../contracts/stages.ts";
import type { Covered } from "../../../contracts/values.ts";
import { validateWorkerIds } from "../../federal/parameters.ts";
import {
  checkedTaxableBenefits,
  checkRepaymentBasis,
  dependentEarnedIncrement,
  socialSecurityMaxTaxableRate,
} from "../../federal/seniors.ts";
import { iowaResidentProgram } from "../../household/iowa-surtax.ts";
import { seniorHouseholdProgram } from "../../household/senior-property.ts";
import { decimalSum, totalIncomeWages } from "../../wage-arithmetic.ts";
import { createStateCreditCalculator } from "../credits/index.ts";
import { calculateStateSchedule } from "../schedules/index.ts";
import { priceWestReturn, westGrossBill } from "../west/bounds.ts";
import { checkDeferredCare } from "./care-coverage.ts";
import { pilotRules } from "./pilot.ts";
import { filedMidwestContext } from "./regions/mw/filed.ts";
import { rules as midwest } from "./regions/mw/index.ts";
import { rules as northeast } from "./regions/ne/index.ts";
import { filedNjContext } from "./regions/ne/new-jersey.ts";
import { rules as southAtlantic } from "./regions/sa/index.ts";
import { retirementBases } from "./regions/sa/retirement.ts";
import { filedAtlanticContext } from "./regions/sa/seniors.ts";
import { filedPensionContext } from "./regions/sc/filed.ts";
import { rules as southCentral } from "./regions/sc/index.ts";
import { residentIncome, southCentralRetirement as retirementPrograms } from "./regions/sc/retirement.ts";
import { rules as west } from "./regions/w/index.ts";
import { westPensionType } from "./regions/w/retirement.ts";
import { resolveRepayment } from "./repayments.ts";
import { byStatus, CoverageError, covered, federalLines, makeBase, number, requireElection } from "./shared.ts";
import type {
  BaseRuleContext,
  StateBaseCandidate,
  StateBaseFormula,
  StateBaseOptions,
  StateBaseRegistry,
  StateBaseRuleWithCandidates,
} from "./types.ts";

export type {
  BaseRuleContext,
  StateBaseCandidate,
  StateBaseFormula,
  StateBaseOptions,
  StateBaseRegistry,
  StateBaseRule,
  StateBaseRuleWithCandidates,
} from "./types.ts";

const westRetirementBases = new Set([
  "hi-resident-base-v2",
  "ca-resident-base-v3",
  "or-resident-base-v2",
  "az-resident-base-v2",
  "id-resident-base-v2",
  "nm-resident-base-v2",
  "co-federal-taxable-base-v2",
  "mt-federal-taxable-base-v2",
  "ut-resident-agi-base-v2",
]);

const southCentralRetirement = [...retirementPrograms.keys()];
const midwestRetirement = [
  "mn-resident-income-v2",
  "wi-resident-income-v3",
  "ks-resident-income-v2",
  "ne-resident-income-v2",
];
const verifiedBenefitBases = new Set([
  "mi-resident-income-v2",
  "oh-resident-income-v3",
  "oh-resident-income-v4",
  ...midwestRetirement,
  ...southCentralRetirement,
  ...westRetirementBases,
  "me-resident-base-v2",
  "ma-resident-base-v2",
  "vt-resident-base-v2",
  ...retirementBases,
  "dc-resident-base-2026-v3",
  "il-resident-income-v2",
  "il-resident-income-v3",
  "ia-resident-income-v4",
  "mo-combined-return-v2",
  "verified-zero",
  "ca-resident-base-v2",
  "fl-no-income-base-v1",
  "in-resident-income-v3",
  "in-resident-income-v4",
  "ma-wage-base",
  "ma-care-wage-base-v1",
  "nd-resident-income-v3",
  "nj-gross-income-wage-base",
  "nj-resident-base-v2",
  "pa-gross-compensation",
  "ny-resident-base-v2",
  "pa-resident-base-v2",
  "ct-resident-base-v2",
  "ri-resident-base-v2",
]);

/** The federal stage prices a dependent's return without dependents, care or earner credits, up to the dependent
 * standard deduction. It limits that deduction itself on senior and blind returns. */
function wageOnlyDependent(input: StateBaseInput, federalData: StateBaseOptions["federalData"]): boolean {
  const unit = input.filingUnit;
  const lines = federalLines(input);
  if (unit.dependents.length || unit.dependentCare || unit.paScheduleDC) return false;
  if (lines.earnedIncomeCredit || lines.additionalLines.saversCredit) return false;
  const wages = totalIncomeWages(input.workers);
  return (
    unit.adults.some(outsideWorkingAgeCoverage) ||
    lines.adjustedGrossIncome <= decimalSum(wages, federalData ? dependentEarnedIncrement(federalData, unit) : 0)
  );
}

function verifiedZero(input: StateBaseInput): readonly StateTaxBase[] {
  requireElection(input.elections.state, ["no-deduction"]);
  if (input.federalTaxSubtraction !== 0) {
    throw new CoverageError("federalTaxSubtraction", "No federal subtraction for a verified-zero base");
  }
  return [makeBase(input, { adjustedGrossIncome: 0, additions: 0, subtractions: 0, deduction: 0, exemptions: 0 })];
}

export function createStateBaseCalculator(...registries: readonly StateBaseRegistry[]) {
  const registry: Record<string, StateBaseRegistry[string]> = Object.create(null);
  registry["verified-zero"] = ({ input }) => verifiedZero(input);
  for (const rules of registries) {
    for (const [id, rule] of Object.entries(rules)) {
      if (Object.hasOwn(registry, id)) throw new Error(`Duplicate state base formula: ${id}`);
      registry[id] = rule;
    }
  }
  function resolve(input: StateBaseInput, options: StateBaseOptions, direct: boolean) {
    validateWorkerIds(input.filingUnit, input.workers);
    if (input.pass !== input.federal.pass || (input.pass === "preliminary" && input.federalTaxSubtraction !== 0)) {
      throw new CoverageError(
        "pass",
        "State and federal passes must agree; preliminary federal subtraction must be zero",
      );
    }
    const limits = input.data.federalBenefitLimits;
    const rate =
      (options.federalData && socialSecurityMaxTaxableRate(options.federalData)) ??
      (limits && number(limits, "upper-rate", "fraction"));
    const taxable = checkedTaxableBenefits(input.filingUnit, rate);
    const lines = federalLines(input).additionalLines;
    const basis = Math.max(
      input.filingUnit.excessBenefitRepayment?.includedInPriorIncome ?? 0,
      lines.claimOfRightDeduction ?? 0,
      lines.excessBenefitRepayment ?? 0,
    );
    if (basis) checkRepaymentBasis(input.filingUnit, basis);
    checkDeferredCare(input, options.federalData);
    const set = input.data.incomeTax.base;
    if (set.status === "missing") throw new CoverageError("incomeTax.base", set.reason);
    const ohio =
      set.status === "available" &&
      set.programs.some(p =>
        ["oh-resident-income-v2", "oh-resident-income-v3", "oh-resident-income-v4"].includes(p.program),
      );
    const claimable = input.filingUnit.adults.some(federallyClaimable);
    if (claimable && set.status === "available" && set.programs.some(p => p.program === "hi-resident-base-v2")) {
      // Pub. 501 permits both spouses to be claimable when filing jointly only to recover withholding.
      // N-11 then uses the dependent deduction and neither adult receives exemptions or credits.
      const { adults, filingStatus, dependents, dependentCare } = input.filingUnit;
      const lines = federalLines(input);
      // The household search also tries losing itemizations. Check the standard return
      // there and always check the actual election when given filed lines.
      const trial = !direct && input.elections.federal !== "standard";
      const refundOnly =
        filingStatus === "married-filing-jointly" &&
        adults.every(federallyClaimable) &&
        (trial || lines.netIncomeTax === 0);
      if (
        (filingStatus !== "single" && !refundOnly) ||
        dependents.length ||
        dependentCare?.persons.length ||
        dependentCare?.excludedDependentCareBenefits ||
        lines.earnedIncomeCredit
      )
        throw new CoverageError("claimableAsDependent", "Verify Hawaii dependent-filer eligibility (#696)");
    } else if (
      claimable &&
      !ohio &&
      // Schedule 3 still grants the adult boxes. A dependent cannot claim other dependents.
      !(
        set.status === "available" &&
        set.programs.some(p => p.program === "in-resident-income-v4") &&
        !input.filingUnit.dependents.length &&
        !input.filingUnit.dependentCare &&
        !federalLines(input).earnedIncomeCredit
      ) &&
      // WV grants a specific dependent exemption after Schedule M on a single return.
      !(
        input.filingUnit.filingStatus === "single" &&
        !input.filingUnit.dependents.length &&
        !input.filingUnit.dependentCare &&
        !federalLines(input).earnedIncomeCredit &&
        set.status === "available" &&
        set.programs.some(p => p.program === "wv-resident-base-v2")
      ) &&
      // PA has no exemption to lose, and a dependent gets no forgiveness. Only the federal return needs the checks.
      !(
        set.status === "available" &&
        set.programs.some(p => p.program === "pa-resident-base-v2") &&
        wageOnlyDependent(input, options.federalData)
      ) &&
      // NJ checks the actual income remaining after line 28 before blocking a dependent return.
      !(set.status === "available" && set.programs.some(p => p.program === "nj-resident-base-v2")) &&
      // Delaware, Maryland and Virginia test the income left after guaranteed exclusions in filedAtlanticContext.
      !(
        set.status === "available" &&
        set.programs.some(p =>
          ["md-resident-base-v2", "de-resident-base-v2", "va-resident-base-v2"].includes(p.program),
        )
      )
    ) {
      // Without care additions these bases start no higher than federal
      // AGI. SC's full SCIAD covers this range before its phaseout starts.
      const base =
        set.status === "available" &&
        set.programs.find(
          p =>
            retirementBases.has(p.program) ||
            ["ky-resident-base-v2", "la-resident-base-v2", "ok-resident-base-v2"].includes(p.program),
        );
      const status = input.filingUnit.filingStatus;
      // Schedule M and its LA/OK counterparts can establish zero before dependent treatment matters.
      const income =
        base && ["ky-resident-base-v2", "la-resident-base-v2", "ok-resident-base-v2"].includes(base.program)
          ? residentIncome({ input, options, program: base, programs: [base] }).income.adjustedGrossIncome
          : federalLines(input).adjustedGrossIncome;
      const allowance = !base
        ? 0
        : base.program === "ky-resident-base-v2"
          ? number(base.params, "standard-deduction-per-return", "USD/year")
          : base.program === "sc-agi-sciad-base-v3"
            ? Math.min(
                byStatus(base.params, "sciad-maximum", status),
                byStatus(base.params, "sciad-phaseout-start", status),
              )
            : byStatus(base.params, "standard-deduction", status);
      if (
        !base ||
        input.filingUnit.dependentCare ||
        federalLines(input).earnedIncomeCredit ||
        income > (input.filingUnit.adults.some(outsideWorkingAgeCoverage) ? allowance : 0)
      )
        throw new CoverageError("claimableAsDependent", "Resident dependent-filer treatment needs verification (#664)");
    }
    const nd =
      set.status === "available" &&
      set.programs.some(p => p.program === "nd-resident-income-v2" || p.program === "nd-resident-income-v3");
    const westPension = set.status === "available" && set.programs.some(p => westRetirementBases.has(p.program));
    if (
      westPension &&
      input.filingUnit.adults.some(a => a.annualQualifyingPension && !westPensionType(a, input.data.jurisdiction)) &&
      !input.jurisdictionInputs.ordinaryPrivatePension
    )
      throw new CoverageError(
        "annualQualifyingPension",
        "Identify ordinary private versus specially exempt retirement payments for this state (#696)",
      );
    const zeroPensionBase =
      set.status === "inapplicable" ||
      set.programs.some(
        p =>
          ["verified-zero", "fl-no-income-base-v1"].includes(p.program) &&
          p.filingStatuses.includes(input.filingUnit.filingStatus),
      );
    if (
      input.filingUnit.adults.some(a => a.annualQualifyingPension) &&
      !westPension &&
      !(
        set.status === "available" &&
        set.programs.some(p =>
          [
            "in-resident-income-v4",
            "nj-resident-base-v2",
            "ny-resident-base-v2",
            "pa-resident-base-v2",
            "ct-resident-base-v2",
            "ri-resident-base-v2",
            "me-resident-base-v2",
            "ma-resident-base-v2",
            "vt-resident-base-v2",
            ...southCentralRetirement,
            ...retirementBases,
            "dc-resident-base-2026-v3",
            "mi-resident-income-v2",
            "il-resident-income-v2",
            "il-resident-income-v3",
            "ia-resident-income-v4",
            "mo-combined-return-v2",
            ...midwestRetirement,
          ].includes(p.program),
        )
      ) &&
      !ohio &&
      !nd &&
      !iowaResidentProgram(input.data) &&
      !(zeroPensionBase && seniorHouseholdProgram(input.data, input.filingUnit))
    ) {
      throw new CoverageError(
        "annualQualifyingPension",
        "Resident pension treatment requires a verified pension program for this destination (#696)",
      );
    }
    if (set.status === "inapplicable") {
      if ((options.filing && options.filing !== "federal-unit") || options.deductionAllocation) {
        throw new CoverageError("incomeTax.base", "No filing election or federal subtraction for an inapplicable base");
      }
      return { bases: verifiedZero(input) };
    }
    const programs = set.programs.filter(p => p.filingStatuses.includes(input.filingUnit.filingStatus));
    const bases: { program: BaseRuleContext["program"]; rule: StateBaseFormula | StateBaseRuleWithCandidates }[] = [];
    for (const program of programs) {
      if (
        program.effective.from !== `${input.data.year}-01-01` ||
        program.effective.through !== `${input.data.year}-12-31`
      ) {
        throw new CoverageError(program.id, "Partial-year state base programs are unsupported");
      }
      const rule = registry[program.program];
      if (!rule) throw new CoverageError(program.program, "Unsupported state base program");
      if (rule !== "component") bases.push({ program, rule });
    }
    if (bases.length !== 1) throw new CoverageError("incomeTax.base", "Expected exactly one applicable base rule");
    if (taxable > 0 && !verifiedBenefitBases.has(bases[0].program.program)) {
      const issue = input.data.jurisdiction === "US-ND" ? "#703" : "#724";
      throw new CoverageError(
        "filingUnit.adults",
        `State treatment of taxable Social Security or railroad benefits is unverified for this destination (${issue})`,
      );
    }
    const rule = bases[0].rule;
    if (options.filing === "independent-returns" && (typeof rule === "function" || !rule.independentReturns)) {
      throw new CoverageError("filing", "Independent returns are unavailable for this state base");
    }
    if (options.filing === "separate-on-one-return" && typeof bases[0].rule === "function") {
      throw new CoverageError("filing", "Separate on one return is not permitted by these programs");
    }
    if (options.deductionAllocation && options.filing !== "separate-on-one-return") {
      throw new CoverageError("deductionAllocation", "Spouse allocation requires separate filing on one return");
    }
    const context: BaseRuleContext = { input, options, programs, program: bases[0].program };
    resolveRepayment(context, rule);
    if (context.program.program === "nj-resident-base-v2" && typeof rule !== "function")
      return { rule, context: filedNjContext(context, rule) };
    if (
      ["de-resident-base-v2", "md-resident-base-v2", "va-resident-base-v2", "wv-resident-base-v2"].includes(
        context.program.program,
      )
    )
      return { rule, context: filedAtlanticContext(context, rule, direct) };
    if (
      typeof rule === "function" &&
      (midwestRetirement.includes(context.program.program) || context.program.program === "mi-resident-income-v2")
    )
      return { rule, context: filedMidwestContext(context, rule) };
    return {
      rule,
      context: southCentralRetirement.includes(context.program.program)
        ? filedPensionContext(context, rule, direct)
        : context,
    };
  }

  const rawBase = (input: StateBaseInput, options: StateBaseOptions = {}): Covered<readonly StateTaxBase[]> =>
    covered(() => {
      const resolved = resolve(input, options, true);
      if (resolved.bases) return resolved.bases;
      const formula = typeof resolved.rule === "function" ? resolved.rule : resolved.rule.calculate;
      return formula(resolved.context);
    });

  // Household pricing owns both passes. For filed lines, compare the chosen state
  // schedule after the federal subtraction and all nonrefundable credit limits.
  function westFiled(input: StateBaseInput) {
    return (
      !input.jurisdictionInputs.westPricing &&
      input.data.incomeTax.base.status === "available" &&
      input.data.incomeTax.base.programs.some(p =>
        ["hi-resident-base-v2", "ca-resident-base-v3", "or-resident-base-v2"].includes(p.program),
      )
    );
  }
  const calculate = (input: StateBaseInput, options: StateBaseOptions = {}): Covered<readonly StateTaxBase[]> => {
    const raw = rawBase(input, options);
    if (!westFiled(input)) return raw;
    const gross = westGrossBill(input.data, input.filingUnit, input.jurisdictionInputs);
    if (
      !gross &&
      (raw.status === "complete" ||
        !raw.gaps.some(g =>
          ["annualQualifyingPension", "hiDisability", "orMedical", "orPriorService"].includes(g.path),
        ))
    )
      return raw;
    // Either pension endpoint can make the filed itemization smaller than standard.
    const unknownHawaiiShare =
      input.data.jurisdiction === "US-HI" &&
      raw.status === "incomplete" &&
      raw.gaps.some(g => g.path === "annualQualifyingPension");
    let filedItemization: Covered<readonly StateTaxBase[]> | undefined;
    const outcome = priceWestReturn<{ bases: readonly StateTaxBase[]; tax: number }>(
      input.data,
      input.filingUnit,
      // Only the state base is returned here. The credit stage reports an unresolved local exemption.
      { ...input.jurisdictionInputs, orLocalPension: "private" },
      jurisdictionInputs => {
        let variant = { ...input, jurisdictionInputs };
        let bases = rawBase(variant, options);
        // Price a fallback only inside the comparison. The caller's credit calculation
        // still needs a legal base matching the filed election and original bill.
        if (
          unknownHawaiiShare &&
          input.elections.state === "itemized" &&
          jurisdictionInputs.annualOwnerTax === input.jurisdictionInputs.annualOwnerTax &&
          filedItemization?.status !== "complete"
        )
          filedItemization = bases;
        // A smaller hypothetical bill or different Hawaii AGI can require standard.
        // Keep the filed federal lines and reject an illegal original election as usual.
        if (
          ((gross &&
            jurisdictionInputs.annualOwnerTax.status === "available" &&
            jurisdictionInputs.annualOwnerTax.value < gross.value &&
            input.data.jurisdiction !== "US-CA") ||
            unknownHawaiiShare) &&
          input.elections.state === "itemized" &&
          bases.status === "incomplete" &&
          bases.gaps.some(g => g.path === "elections.state")
        ) {
          variant = { ...variant, elections: { ...input.elections, state: "standard" } };
          bases = rawBase(variant, options);
        }
        if (bases.status === "incomplete") return bases;
        const base = bases.value[0];
        const schedule = calculateStateSchedule({ ...variant, base });
        if (schedule.status === "incomplete") return schedule;
        const unit = { base, schedule: schedule.value };
        const credit = createStateCreditCalculator({ federalData: options.federalData, selectedUnits: [unit] })({
          ...variant,
          ...unit,
        });
        if (credit.status === "incomplete") return credit;
        const { netIncomeTax, returnLines } = credit.value;
        // A pension's class also changes the Oregon local estimate.
        const tax = decimalSum(netIncomeTax, returnLines.localPensionTax ?? 0);
        return { status: "complete", value: { bases: bases.value, tax } };
      },
      r => r.tax,
    );
    if (outcome.status === "incomplete") return outcome;
    return filedItemization ?? { status: "complete", value: outcome.value.bases };
  };

  const candidates = (
    input: StateBaseInput,
    options: Omit<StateBaseOptions, "filing" | "deductionAllocation"> = {},
  ): Covered<Iterable<StateBaseCandidate>> =>
    covered(() => {
      if (westFiled(input)) {
        const result = calculate(input, options);
        if (result.status === "incomplete") throw new CoverageError(result.gaps[0].path, result.gaps[0].reason);
        return [{ filing: "federal-unit", bases: result.value }];
      }
      const resolved = resolve(input, options, false);
      if (resolved.bases) return [{ filing: "federal-unit", bases: resolved.bases }];
      if (typeof resolved.rule === "function") {
        return [{ filing: "federal-unit", bases: resolved.rule(resolved.context) }];
      }
      return resolved.rule.candidates(resolved.context);
    });

  return Object.assign(calculate, { candidates });
}

const registries = [
  pilotRules,
  west,
  southCentral,
  { "ar-deduction-election-care-v1": southCentral["ar-deduction-election"] },
  northeast,
  southAtlantic,
  midwest,
];

/** One P3 candidate, preserving its federal/state deduction pair; default filing follows the federal unit. */
export const calculateStateBase = createStateBaseCalculator(...registries) satisfies StateBaseCalculator;

/** P8b scores one filing arrangement at a time, including combined returns and independent spouse returns. */
export const stateBaseCandidates = calculateStateBase.candidates;

export const stateBaseCoverage = {
  assumptions: [
    "Ordinary full-year private-sector wage households; no nonwage additions/subtractions, business deductions, or unrepresented disability/dependent-taxpayer facts.",
    "Dependent exemption qualification is attested by CTC or other-dependent eligibility flags; EITC qualification alone is insufficient.",
    "Mortgage interest is already state-eligible acquisition-debt interest; NY gifts are current-year eligible cash gifts without carryovers.",
    "NY section 615(g) uses current IRC charitable parameters at every income before either limitation branch. NY itemization with positive gifts needs the same year's options.federalData in both passes under either federal election; missing data report a coverage gap.",
    "NY IT-196 line 5 uses the supplied uncapped itemizedIncomeOrSalesTax payment, or assumes zero when omitted; never reconstruct it from capped federal SALT.",
    "DC Calculation F uses the separate-filing threshold on combined D-40 AGI for separate-on-one-return filing, then allocates the single line 18 deduction under Calculation J.",
    "DC combined-return credits belong to the first returned unit and must be reconciled once at return level; splitting bases does not duplicate federal credits or dependents.",
  ],
  provisional:
    "2026 only: pilot CA/TX/NY/DC. Indexed projections and carried forms retain the input evidence's estimates; regional rules await #458–#462.",
} as const;
