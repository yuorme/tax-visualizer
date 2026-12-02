import type { AppliedCredit, StateCreditCalculator } from "../../../contracts/stages.ts";
import type { Evidence } from "../../../contracts/values.ts";
import type { FederalData, Parameter } from "../../../data/schema.ts";
import { covered, type Program, validateWorkerIds } from "../../federal/parameters.ts";
import { stateCreditRegistry } from "./registry.ts";
import { CoverageError } from "./shared.ts";
import type { CreditDefinition, CreditEnvironment, CreditRegistry } from "./types.ts";

export { combineCreditRegistries, stateCreditRegistry } from "./registry.ts";
export type { CreditDefinition, CreditEnvironment, CreditInput, CreditRegistry, CreditResult } from "./types.ts";

/** Integration/UI copy: consumers should expose these with the supported coverage. */
export const stateCreditCoverage = {
  jurisdictions: ["US-CA", "US-TX", "US-NY", "US-DC"],
  assumptions: [
    "Adults are not dependents, blind or disabled; all household income is the filing unit's ordinary covered wages, with no prior credit disallowance or credit carryovers.",
    "Eligible-SSN flags otherwise mean timely ITINs where a state permits them; dependent qualification flags attest to all unrepresented qualifying-child facts.",
    "CA renters occupy ordinary taxable property and claim no homeowner exemption or possessory-interest tax.",
    "Owners occupy one principal home all year; qualifying rental months concern one principal residence. No other household members, separately owned property, special assessments or tax-exempt residences.",
    "NY qualifying rent is the out-of-pocket adjusted rent from the common housing inputs; ACS gross rent remains an estimated proxy. Owner taxes are already net of STAR; no additional STAR award is manufactured.",
    "DC rental supplements cannot be inferred from subsidy status; unknown or subsidized rent reports a coverage gap. The collected full-year child-credit default is an estimated zero pending final forms.",
  ],
  excluded:
    "Dependent-care and narrow-population credits are not computed at launch; explicitly disabled program entries remain inventory only.",
} as const;

function unmodelled(program: Program): boolean {
  const p = program.params;
  return p["model-enabled"] === false || p["modelled-at-launch"] === false || p["not-yet-modelled"] === true;
}

function evidence(program: Program, dependencies: readonly Evidence[] = []): Evidence {
  const items: Evidence[] = [program.evidence, ...dependencies];
  const walk = (value: Parameter) => {
    if (Array.isArray(value)) {
      for (const v of value) walk(v);
    } else if (value && typeof value === "object") {
      if ("fields" in value) {
        for (const v of Object.values(value.fields)) walk(v);
      } else if ("evidence" in value) items.push(value.evidence);
    }
  };
  for (const value of Object.values(program.params)) walk(value);
  const estimated = items.some(item => item.estimated);
  return {
    sources: [...new Set(items.flatMap(item => item.sources))],
    vintage: [...new Set(items.map(item => item.vintage))].join("; "),
    basis: estimated ? "derived" : "published",
    estimated,
    ...(estimated
      ? {
          derivation:
            "Credit calculated using the cited published and estimated program parameters; retain their individual derivations in source data.",
        }
      : {}),
  };
}

/** Bind shared national parameters once, then call the unchanged P3 StateCreditCalculator per state unit. */
export function createStateCreditCalculator(
  options: { federalData?: FederalData; registry?: CreditRegistry } = {},
): StateCreditCalculator {
  const registry = options.registry ?? stateCreditRegistry;
  return input =>
    covered(() => {
      validateWorkerIds(input.filingUnit, input.workers);
      if (
        input.base.unitId !== input.schedule.unitId ||
        !input.base.adultIds.length ||
        new Set(input.base.adultIds).size !== input.base.adultIds.length ||
        input.base.adultIds.some(id => !input.filingUnit.adults.some(adult => adult.id === id))
      )
        throw new CoverageError("base.unitId", "Schedule and base must describe the same valid state return unit");
      if (options.federalData && options.federalData.year !== input.data.year)
        throw new CoverageError("federalData.year", "Federal and state credit parameters must have the same year");
      const selected: { program: Program; definition: CreditDefinition }[] = [];
      const ids = new Set<string>();
      for (const [path, collection] of [
        ["incomeTax.credits", input.data.incomeTax.credits],
        ["housingCredits", input.data.housingCredits],
      ] as const) {
        if (collection.status === "missing") throw new CoverageError(path, collection.reason);
        if (collection.status === "inapplicable") continue;
        for (const program of collection.programs) {
          if (!program.filingStatuses.includes(input.base.filingStatus)) continue;
          if (ids.has(program.id))
            throw new CoverageError(program.id, "Credit appears more than once across income and housing programs");
          ids.add(program.id);
          if (unmodelled(program)) continue;
          if (
            program.effective.from !== `${input.data.year}-01-01` ||
            program.effective.through !== `${input.data.year}-12-31`
          )
            throw new CoverageError(program.id, "Partial-year credit programs are not implemented");
          const definition = registry[program.program];
          if (!definition) throw new CoverageError(program.program, "Unsupported state credit formula");
          if (typeof program.params.refundable === "boolean" && program.params.refundable !== definition.refundable)
            throw new CoverageError(program.id, "Data refundability conflicts with the registered formula");
          selected.push({ program, definition });
        }
      }
      selected.sort((a, b) => a.definition.order - b.definition.order || a.program.id.localeCompare(b.program.id));
      const nonrefundableCredits: AppliedCredit[] = [];
      const refundableCredits: AppliedCredit[] = [];
      const entitlements = new Map<string, number>();
      const applied = new Map<string, number>();
      const environment: CreditEnvironment = { input, federalData: options.federalData, entitlements, applied };
      const returnLines: Record<string, number> = { ...input.schedule.returnLines };
      let usedNonrefundable = 0;
      let usedRefundable = 0;
      for (const { program, definition } of selected) {
        // DC Calculation J splits tax, not household refunds. Allocate those to the first federal adult's unit.
        const claimant =
          definition.scope === "state-unit" || input.base.adultIds.includes(input.filingUnit.adults[0].id);
        const result = claimant ? definition.calculate(environment, program) : { amount: 0 };
        if (
          !Number.isFinite(result.amount) ||
          result.amount < 0 ||
          (result.liabilityLimit !== undefined &&
            (!Number.isFinite(result.liabilityLimit) || result.liabilityLimit < 0))
        )
          throw new CoverageError(program.id, "Credit formula returned an invalid amount or liability limit");
        const amount = definition.refundable
          ? result.amount
          : Math.min(
              result.amount,
              Math.max(
                0,
                Math.min(input.schedule.taxBeforeCredits, result.liabilityLimit ?? Infinity) - usedNonrefundable,
              ),
            );
        entitlements.set(program.program, result.amount);
        applied.set(program.program, amount);
        const credit = {
          programId: program.id,
          refundable: definition.refundable,
          amount,
          evidence: evidence(program, result.evidence),
        };
        if (definition.refundable) {
          refundableCredits.push(credit);
          usedRefundable += amount;
        } else {
          nonrefundableCredits.push(credit);
          usedNonrefundable += amount;
        }
        returnLines[`credit:${program.id}:entitlement`] = result.amount;
        returnLines[`credit:${program.id}:applied`] = amount;
      }
      return {
        unitId: input.base.unitId,
        taxBeforeCredits: input.schedule.taxBeforeCredits,
        nonrefundableCredits,
        refundableCredits,
        netIncomeTax: input.schedule.taxBeforeCredits - usedNonrefundable - usedRefundable,
        returnLines,
      };
    });
}

/** Ordinary pilot entry point; bind federalData with the factory for DC childless EITC. */
export const calculateStateCredits: StateCreditCalculator = createStateCreditCalculator();
