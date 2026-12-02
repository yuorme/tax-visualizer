import type { StateBaseCalculator, StateBaseInput, StateTaxBase } from "../../../contracts/stages.ts";
import type { Covered } from "../../../contracts/values.ts";
import { validateWorkerIds } from "../../federal/parameters.ts";
import { pilotRules } from "./pilot.ts";
import { rules as midwest } from "./regions/mw/index.ts";
import { rules as northeast } from "./regions/ne/index.ts";
import { rules as southAtlantic } from "./regions/sa/index.ts";
import { rules as southCentral } from "./regions/sc/index.ts";
import { rules as west } from "./regions/w/index.ts";
import { CoverageError, covered, makeBase, requireElection } from "./shared.ts";
import type { StateBaseCandidate, StateBaseOptions, StateBaseRegistry } from "./types.ts";

export type {
  BaseRuleContext,
  StateBaseCandidate,
  StateBaseOptions,
  StateBaseRegistry,
  StateBaseRule,
} from "./types.ts";

export function createStateBaseCalculator(...registries: readonly StateBaseRegistry[]) {
  const registry: Record<string, StateBaseRegistry[string]> = Object.create(null);
  for (const rules of registries) {
    for (const [id, rule] of Object.entries(rules)) {
      if (Object.hasOwn(registry, id)) throw new Error(`Duplicate state base formula: ${id}`);
      registry[id] = rule;
    }
  }
  return (input: StateBaseInput, options: StateBaseOptions = {}): Covered<readonly StateTaxBase[]> =>
    covered(() => {
      validateWorkerIds(input.filingUnit, input.workers);
      if (input.pass !== input.federal.pass || (input.pass === "preliminary" && input.federalTaxSubtraction !== 0)) {
        throw new CoverageError(
          "pass",
          "State and federal passes must agree; preliminary federal subtraction must be zero",
        );
      }
      const set = input.data.incomeTax.base;
      if (set.status === "missing") throw new CoverageError("incomeTax.base", set.reason);
      if (set.status === "inapplicable") {
        requireElection(input.elections.state, ["no-deduction"]);
        if (options.filing === "separate-on-one-return" || input.federalTaxSubtraction !== 0) {
          throw new CoverageError(
            "incomeTax.base",
            "No filing election or federal subtraction for an inapplicable base",
          );
        }
        return [
          makeBase(input, { adjustedGrossIncome: 0, additions: 0, subtractions: 0, deduction: 0, exemptions: 0 }),
        ];
      }
      const programs = set.programs.filter(p => p.filingStatuses.includes(input.filingUnit.filingStatus));
      const bases = [];
      let allowsSeparate = false;
      for (const program of programs) {
        if (
          program.effective.from !== `${input.data.year}-01-01` ||
          program.effective.through !== `${input.data.year}-12-31`
        ) {
          throw new CoverageError(program.id, "Partial-year state base programs are unsupported");
        }
        const rule = registry[program.program];
        if (!rule) throw new CoverageError(program.program, "Unsupported state base program");
        if (typeof rule === "function") bases.push({ program, rule });
        if (rule === "separate-on-one-return") allowsSeparate = true;
      }
      if (bases.length !== 1) throw new CoverageError("incomeTax.base", "Expected exactly one applicable base rule");
      if (options.filing === "separate-on-one-return" && !allowsSeparate) {
        throw new CoverageError("filing", "Separate on one return is not permitted by these programs");
      }
      if (options.deductionAllocation && options.filing !== "separate-on-one-return") {
        throw new CoverageError("deductionAllocation", "Spouse allocation requires separate filing on one return");
      }
      return bases[0].rule({ input, options, programs, program: bases[0].program });
    });
}

const registries = [pilotRules, west, southCentral, northeast, southAtlantic, midwest];
const separatePrograms = new Set(
  registries.flatMap(registry =>
    Object.entries(registry)
      .filter(([, rule]) => rule === "separate-on-one-return")
      .map(([id]) => id),
  ),
);

/** One P3 candidate, preserving its federal/state deduction pair; default filing follows the federal unit. */
export const calculateStateBase = createStateBaseCalculator(...registries) satisfies StateBaseCalculator;

/**
 * P8b scores each group as one return, running P6b for each base and reconciling credits once.
 * Lazy whole-dollar allocations preserve table-bin discontinuities; equal shares alone are not an optimizer.
 */
export function stateBaseCandidates(
  input: StateBaseInput,
  options: Omit<StateBaseOptions, "filing" | "deductionAllocation"> = {},
): Covered<Iterable<StateBaseCandidate>> {
  const joint = calculateStateBase(input, options);
  if (joint.status === "incomplete") return joint;
  const set = input.data.incomeTax.base;
  const allowsSeparate =
    set.status === "available" &&
    set.programs.some(p => p.filingStatuses.includes(input.filingUnit.filingStatus) && separatePrograms.has(p.program));
  if (!allowsSeparate) return { status: "complete", value: [{ filing: "federal-unit", bases: joint.value }] };
  const separate = calculateStateBase(input, { ...options, filing: "separate-on-one-return" });
  if (separate.status === "incomplete") return separate;
  const total = separate.value.reduce((s, base) => s + base.deduction, 0);
  return {
    status: "complete",
    value: {
      *[Symbol.iterator]() {
        yield { filing: "federal-unit" as const, bases: joint.value };
        for (let first = 0; first <= total; first++) {
          const allocation = [first, total - first];
          yield {
            filing: "separate-on-one-return" as const,
            bases: separate.value.map((base, i) => ({
              ...base,
              deduction: allocation[i],
              taxableIncome: Math.max(
                0,
                base.adjustedGrossIncome - base.federalTaxSubtraction - base.exemptions - allocation[i],
              ),
            })),
          };
        }
      },
    },
  };
}

export const stateBaseCoverage = {
  assumptions: [
    "Ordinary full-year private-sector wage households; no nonwage additions/subtractions, business deductions, or unrepresented disability/dependent-taxpayer facts.",
    "Dependent exemption qualification is attested by CTC or other-dependent eligibility flags; EITC qualification alone is insufficient.",
    "Mortgage interest is already state-eligible acquisition-debt interest; NY gifts are already eligible current-year cash gifts within its pre-TCJA AGI limit, without carryovers.",
    "NY IT-196 line 5 uses the supplied uncapped itemizedIncomeOrSalesTax payment, or assumes zero when omitted; never reconstruct it from capped federal SALT.",
    "DC Calculation F uses the separate-filing threshold on combined D-40 AGI for separate-on-one-return filing, then allocates the single line 18 deduction under Calculation J.",
    "DC combined-return credits belong to the first returned unit and must be reconciled once at return level; splitting bases does not duplicate federal credits or dependents.",
  ],
  provisional:
    "2026 only: pilot CA/TX/NY/DC. Indexed projections and carried forms retain the input evidence's estimates; regional rules await #458–#462.",
} as const;
