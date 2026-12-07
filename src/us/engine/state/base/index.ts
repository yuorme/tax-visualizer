import { federallyClaimable } from "../../../contracts/household.ts";
import type { StateBaseCalculator, StateBaseInput, StateTaxBase } from "../../../contracts/stages.ts";
import type { Covered } from "../../../contracts/values.ts";
import { validateWorkerIds } from "../../federal/parameters.ts";
import { taxableBenefitTotal } from "../../federal/seniors.ts";
import { iowaResidentProgram } from "../../household/iowa-surtax.ts";
import { checkDeferredCare } from "./care-coverage.ts";
import { pilotRules } from "./pilot.ts";
import { rules as midwest } from "./regions/mw/index.ts";
import { rules as northeast } from "./regions/ne/index.ts";
import { rules as southAtlantic } from "./regions/sa/index.ts";
import { rules as southCentral } from "./regions/sc/index.ts";
import { rules as west } from "./regions/w/index.ts";
import { CoverageError, covered, makeBase, requireElection } from "./shared.ts";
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

const verifiedTaxableBenefitBases = new Set([
  "verified-zero",
  "fl-no-income-base-v1",
  "nd-resident-income-v2",
  "in-resident-income-v2",
  "agi-less-personal-dependent-and-housing-deductions",
  "ca-resident-base",
  "dc-resident-base-2026-v1",
  "dc-resident-base-2026-v2",
  "ma-wage-base",
  "ma-care-wage-base-v1",
  "nj-gross-income-wage-base",
  "pa-gross-compensation",
]);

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
  function resolve(input: StateBaseInput, options: StateBaseOptions) {
    validateWorkerIds(input.filingUnit, input.workers);
    if (input.pass !== input.federal.pass || (input.pass === "preliminary" && input.federalTaxSubtraction !== 0)) {
      throw new CoverageError(
        "pass",
        "State and federal passes must agree; preliminary federal subtraction must be zero",
      );
    }
    checkDeferredCare(input, options.federalData);
    const set = input.data.incomeTax.base;
    if (set.status === "missing") throw new CoverageError("incomeTax.base", set.reason);
    const ohio = set.status === "available" && set.programs.some(p => p.program === "oh-resident-income-v2");
    if (input.filingUnit.adults.some(federallyClaimable) && !ohio)
      throw new CoverageError(
        "claimableAsDependent",
        "Resident dependent-filer treatment is verified only for Ohio (#664)",
      );
    const nd = set.status === "available" && set.programs.some(p => p.program === "nd-resident-income-v2");
    if (
      input.filingUnit.adults.some(a => a.annualQualifyingPension) &&
      !ohio &&
      !nd &&
      !iowaResidentProgram(input.data)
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
    if (taxableBenefitTotal(input.filingUnit) > 0 && !verifiedTaxableBenefitBases.has(bases[0].program.program)) {
      if (input.data.jurisdiction === "US-ND")
        throw new CoverageError(
          "filingUnit.adults",
          "ND-1 Social Security and railroad benefit subtractions require the current resident program (#703)",
        );
      throw new CoverageError(
        "filingUnit.adults",
        "State treatment of taxable Social Security or railroad benefits is unverified for this destination (#717)",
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
    return { rule: bases[0].rule, context };
  }

  const calculate = (input: StateBaseInput, options: StateBaseOptions = {}): Covered<readonly StateTaxBase[]> =>
    covered(() => {
      const resolved = resolve(input, options);
      if (resolved.bases) return resolved.bases;
      const formula = typeof resolved.rule === "function" ? resolved.rule : resolved.rule.calculate;
      return formula(resolved.context);
    });

  const candidates = (
    input: StateBaseInput,
    options: Omit<StateBaseOptions, "filing" | "deductionAllocation"> = {},
  ): Covered<Iterable<StateBaseCandidate>> =>
    covered(() => {
      const resolved = resolve(input, options);
      if (resolved.bases) return [{ filing: "federal-unit", bases: resolved.bases }];
      if (typeof resolved.rule === "function") {
        return [{ filing: "federal-unit", bases: resolved.rule(resolved.context) }];
      }
      return resolved.rule.candidates(resolved.context);
    });

  return Object.assign(calculate, { candidates });
}

const registries = [pilotRules, west, southCentral, northeast, southAtlantic, midwest];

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
