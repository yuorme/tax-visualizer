import { outsideWorkingAgeCoverage } from "../../../contracts/household.ts";
import type {
  AppliedCredit,
  JurisdictionInputs,
  StateContext,
  StateCreditCalculator,
} from "../../../contracts/stages.ts";
import type { Evidence, ResolvedInput } from "../../../contracts/values.ts";
import type { FederalData } from "../../../data/schema.ts";
import { covered, type Program, validateWorkerIds } from "../../federal/parameters.ts";
import { hasBenefitStatements } from "../../federal/seniors.ts";
import { nmFiledAssessmentGap } from "../../payroll/index.ts";
import { decimalSum, totalIncomeWages } from "../../wage-arithmetic.ts";
import { filedOregonPensionBase } from "../base/regions/w/oregon.ts";
import { kansasPropertyPayment } from "../ks/property.ts";
import { claimBounds } from "../mi-oh-claims.ts";
import { compareClaims, compareFiledClaims, minnesotaClaims, wisconsinClaims } from "../midwest-claims.ts";
import { priceNortheast } from "../northeast.ts";
import { calculateStateSchedule } from "../schedules/index.ts";
import { priceWestReturn } from "../west/bounds.ts";
import { priceNmExposure } from "../west/new-mexico.ts";
import { combineEvidence, trackCreditMap, trackEvidence } from "./evidence.ts";
import { hasForm2441Lines } from "./form-2441-match.ts";
import { newYorkLocal } from "./regions/ne/new-york-local.ts";
import { oregonLocal, oregonLocalAssumption } from "./regions/w/oregon-local.ts";
import { stateCreditJurisdictions, stateCreditRegistry } from "./registry.ts";
import { bindSelectedUnits, type SelectedUnitInput } from "./selected-units.ts";
import { CoverageError, dataRefundability, federalLines, propertyTaxAfterRelief, unmodelled } from "./shared.ts";
import type { CreditComponentDefinition, CreditEnvironment, CreditRegistry } from "./types.ts";

export { combineCreditRegistries, stateCreditRegistry } from "./registry.ts";
export type {
  CreditComponentDefinition,
  CreditDefinition,
  CreditEnvironment,
  CreditInput,
  CreditRegistry,
  CreditResult,
  SelectedCreditUnit,
} from "./types.ts";

/** Integration/UI copy: consumers should expose these with the supported coverage. */
export const stateCreditCoverage = {
  jurisdictions: stateCreditJurisdictions,
  assumptions: [
    "Adults are not dependents, blind or disabled; all household income is the filing unit's ordinary covered wages, with no prior credit disallowance or credit carryovers.",
    "Eligible-SSN flags otherwise mean timely ITINs where a state permits them; dependent qualification flags attest to all unrepresented qualifying-child facts.",
    "Deferred care programs use the entered payments, benefits and household facts. Nebraska’s parent credit can require a coverage gap even with no expenses (#669).",
    "CA launch renters occupy ordinary taxable property and claim no homeowners exemption or possessory-interest tax.",
    "Assume one principal home, no other household members or special assessments. For a personal IT-214 award, confirm months at one NY residence and the value of all real property owned. Renters also confirm line 5.",
    "NY qualifying rent is the out-of-pocket adjusted rent from the common housing inputs; ACS gross rent remains an estimated proxy. Owner taxes are already net of STAR; no additional STAR award is manufactured.",
    "DC Schedule H requires full-year ownership or tenancy. DC tenants who moved can enter prior rental months. Subsidized tenants need a taxable private rental and their annual supplement. The general child-credit default is an estimated zero pending final forms.",
  ],
  excluded:
    "California Form 3506, Colorado DR 0347, DC line 21 and Schedule ELC, Maryland Forms 502 and 502CR, Ohio Schedule of Credits line 6, Oregon Schedule OR-WFHDC and Pennsylvania Schedule DC use entered care expenses. Narrow-population programs remain inventory only.",
} as const;

/** Credits whose statutory household/modified income counts Social Security or railroad benefits. */
const benefitsSensitiveCredits = new Set([
  "dc-schedule-h-v1",
  // DC Schedule H v2 uses filed federal AGI, including only taxable benefits.
  "mi-home-heating-credit",
  "mi-homestead-circuit-breaker",
  "mn-renter-income-copay-schedule",
  "mn-homestead-refund-v1",
  "wi-homestead-tables",
  "me-property-fairness",
  "me-sales-fairness",
  // NH DP-8 uses the filed federal AGIs, which already include taxable benefits.
  "pa-property-tax-rent-rebate",
  "vt-owner-property-credit",
  "vt-renter-credit",
  "md-homeowners-credit-v1",
  "md-renters-credit-v1",
  "mt-property-tax-assistance",
  "nm-county-low-income-property-rebate",
  "nm-low-income-comprehensive-rebate",
  "nm-child-day-care-v1",
  "ok-sales-tax-relief",
  "ok-sales-tax-relief-511-eic",
  "ok-sales-tax-relief-receipts",
  "wa-senior-property-exemption",
]);

function checkBenefitsSensitiveCredit(
  program: Program,
  amount: number,
  input: Pick<StateContext, "filingUnit" | "jurisdictionInputs">,
) {
  if (amount <= 0 || !benefitsSensitiveCredits.has(program.program) || !hasBenefitStatements(input.filingUnit)) return;
  if (
    program.program === "pa-property-tax-rent-rebate" &&
    input.jurisdictionInputs.pa1000?.householdIncomeLine13 !== undefined
  )
    return;
  if (
    program.program === "vt-owner-property-credit" &&
    input.jurisdictionInputs.vtHomestead?.householdIncomeLineZ !== undefined
  )
    return;
  const issue = program.program.startsWith("dc-schedule-h") ? "#702" : "#724";
  throw new CoverageError(
    program.id,
    `Social Security and railroad benefits affect this state credit's household income test (${issue})`,
  );
}

/** Bill relief is determined by household facts before SALT. Keep the gross bill for pricing the credits. */
export function propertyTaxForDeductions(
  input: Omit<StateContext, "elections"> & { eligibleGeneralSalesTax?: ResolvedInput<"USD/year"> },
) {
  return covered(() => {
    // At the household SALT election boundary the actual home sales deduction, when entered, is now known.
    const choice = input.quantities.spendingRange?.homeElection;
    const payment = input.eligibleGeneralSalesTax;
    if (choice?.jurisdiction === input.data.jurisdiction && payment?.status === "available") {
      const fixed = payment.origin === "User-entered";
      if (fixed === choice.materialWithFixedDeduction)
        throw new CoverageError(
          "annualTaxableSpending",
          "Enter nontaxable Social Security benefits or override Annual taxable spending under Household for railroad benefits (#788)",
        );
    }
    const gross = input.jurisdictionInputs.annualOwnerTax;
    const paid =
      input.data.jurisdiction === "US-KS" && input.quantities.tenure === "owner"
        ? kansasPropertyPayment(input.jurisdictionInputs)
        : input.data.jurisdiction === "US-WI" && input.quantities.tenure === "owner"
          ? input.jurisdictionInputs.wiPropertyTaxPaid
          : input.data.jurisdiction === "US-DC"
            ? input.jurisdictionInputs.dcPropertyTaxPaid
            : undefined;
    if (paid !== undefined)
      return { status: "available", unit: "USD/year", origin: "User-entered", estimated: false, value: paid } as const;
    const set = input.data.housingCredits;
    if (set.status !== "available" || gross.status !== "available") return gross;
    const evidence = new Set<Evidence>();
    let rebate = 0;
    for (const rule of set.programs) {
      if (unmodelled(rule)) continue;
      const definition = stateCreditRegistry[rule.program];
      if (!definition || !("propertyBillRelief" in definition) || !definition.propertyBillRelief) continue;
      if (!rule.filingStatuses.includes(input.filingUnit.filingStatus)) continue;
      if (!(definition.refundability ?? dataRefundability)(rule))
        throw new CoverageError(rule.id, "Property bill relief must be independent of state income tax liability");
      const award = definition.propertyBillRelief(
        trackEvidence(
          {
            ...input,
            filingStatus: input.filingUnit.filingStatus,
            adjustedGrossIncome: totalIncomeWages(input.workers),
          },
          evidence,
        ),
        trackEvidence(rule, evidence),
      );
      if (award.amount > 0) {
        checkBenefitsSensitiveCredit(rule, award.amount, input);
        rebate = decimalSum(rebate, award.amount);
        evidence.add(rule.evidence);
        for (const item of award.evidence ?? []) evidence.add(item);
      }
    }
    if (!rebate) return gross;
    if (gross.origin === "Default") evidence.add(gross.evidence);
    return {
      status: "available",
      unit: gross.unit,
      origin: "Default",
      value: propertyTaxAfterRelief(gross.value, rebate),
      evidence: combineEvidence([...evidence]),
    } satisfies JurisdictionInputs["annualOwnerTax"];
  });
}

/** Bind shared national parameters once, then call the unchanged P3 StateCreditCalculator per state unit. */
export function createStateCreditCalculator(
  options: { federalData?: FederalData; registry?: CreditRegistry; selectedUnits?: readonly SelectedUnitInput[] } = {},
): StateCreditCalculator {
  const registry = options.registry ?? stateCreditRegistry;
  const groupFor = options.selectedUnits && bindSelectedUnits(options.selectedUnits);
  const calculate: StateCreditCalculator = input =>
    covered(() => {
      validateWorkerIds(input.filingUnit, input.workers);
      const group = groupFor?.(input);
      // Use the same bound values for the per-unit cap as the regional rule uses for the whole return.
      if (group) input = { ...input, ...structuredClone(group.current) };
      if (
        input.base.unitId !== input.schedule.unitId ||
        !input.base.adultIds.length ||
        new Set(input.base.adultIds).size !== input.base.adultIds.length ||
        input.base.adultIds.some(id => !input.filingUnit.adults.some(adult => adult.id === id))
      )
        throw new CoverageError("base.unitId", "Schedule and base must describe the same valid state return unit");
      if (options.federalData && options.federalData.year !== input.data.year)
        throw new CoverageError("federalData.year", "Federal and state credit parameters must have the same year");
      const selected: { program: Program; component: CreditComponentDefinition; id?: string }[] = [];
      const ids = new Set<string>();
      for (const [path, collection] of [
        ["incomeTax.credits", input.data.incomeTax.credits],
        ["housingCredits", input.data.housingCredits],
      ] as const) {
        if (collection.status === "missing") throw new CoverageError(path, collection.reason);
        if (collection.status === "inapplicable") continue;
        for (const program of collection.programs) {
          if (
            input.data.jurisdiction === "US-MO" &&
            program.id === "mo-working-family" &&
            program.program === "federal-eitc-match" &&
            input.filingUnit.filingStatus === "married-filing-jointly" &&
            input.base.filingStatus === "married-filing-separately" &&
            input.base.adultIds.length === 1 &&
            program.filingStatuses.includes(input.filingUnit.filingStatus) &&
            !unmodelled(program) &&
            federalLines(input).earnedIncomeCredit > 0
          )
            throw new CoverageError(program.id, "Missouri joint WFTC requires combined spouse liabilities (#485)");
          const status =
            program.params["uses-federal-filing-status"] === true
              ? input.filingUnit.filingStatus
              : input.base.filingStatus;
          if (!program.filingStatuses.includes(status)) continue;
          if (ids.has(program.id))
            throw new CoverageError(program.id, "Credit appears more than once across income and housing programs");
          ids.add(program.id);
          if (unmodelled(program)) continue;
          // Schedule SB line 16 bars every Form 1 and Schedule H credit on this election.
          if (input.data.jurisdiction === "US-WI" && input.base.returnLines.wiRestrictedRetirement) continue;
          const care = input.filingUnit.dependentCare;
          if (
            program.params["requires-care-claim"] === true &&
            !input.filingUnit.paScheduleDC &&
            !care?.persons.length &&
            !care?.excludedDependentCareBenefits &&
            !care?.orStudentCare &&
            !(program.program === "me-child-dependent-care" && input.filingUnit.meCareProviderExpenses) &&
            !(
              program.program === "me-adult-dependent-care" &&
              (input.filingUnit.meAdultCareExpenses || input.filingUnit.meCareProviderExpenses)
            ) &&
            !(
              (program.program === "ny-dependent-care-2026" || program.program === "nyc-dependent-care-inventory") &&
              input.filingUnit.nyCareWorksheet
            ) &&
            !(
              (program.params["uses-filed-care-lines"] === true ||
                program.program === "ca-dependent-care-v1" ||
                program.program === "co-dependent-care-v1" ||
                program.program === "ks-dependent-care-v1" ||
                program.program === "ne-dependent-care-v1") &&
              hasForm2441Lines(federalLines(input).additionalLines)
            )
          )
            continue;
          // Preserve the no-claim credit ledger on older returns.
          if (
            (program.program === "oh-dependent-care-v1" || program.params["requires-form-2441"] === true) &&
            !hasForm2441Lines(federalLines(input).additionalLines)
          )
            continue;
          if (
            program.effective.from !== `${input.data.year}-01-01` ||
            program.effective.through !== `${input.data.year}-12-31`
          )
            throw new CoverageError(program.id, "Partial-year credit programs are not implemented");
          const definition = registry[program.program];
          if (!definition) throw new CoverageError(program.program, "Unsupported state credit formula");
          if ("components" in definition) {
            const componentIds = new Set<string>();
            if (!definition.components.length) throw new CoverageError(program.id, "Expected credit components");
            for (const component of definition.components) {
              if (!component.id || componentIds.has(component.id))
                throw new CoverageError(program.id, "Expected unique component IDs");
              componentIds.add(component.id);
              selected.push({ program, component, id: component.id });
            }
          } else selected.push({ program, component: definition });
        }
      }
      selected.sort(
        (a, b) =>
          a.component.order - b.component.order ||
          a.program.id.localeCompare(b.program.id) ||
          (a.id ?? "").localeCompare(b.id ?? ""),
      );
      const nonrefundableCredits: AppliedCredit[] = [];
      const refundableCredits: AppliedCredit[] = [];
      const entitlements = new Map<string, number>();
      const applied = new Map<string, number>();
      const creditEvidence = new Map<string, Evidence>();
      const offsetEvidence: Evidence[] = [];
      const returnLines: Record<string, number> = { ...input.schedule.returnLines };
      let usedNonrefundable = 0;
      let usedRefundable = 0;
      let refundableIncomeTaxCredits = 0;
      for (const { program, component, id } of selected) {
        const used = new Set<Evidence>([program.evidence]);
        const trackedProgram = trackEvidence(program, used);
        const environment: CreditEnvironment = {
          input: trackEvidence(input, used),
          federalData: trackEvidence(options.federalData, used),
          get selectedUnits() {
            for (const evidence of group?.evidence ?? []) used.add(evidence);
            return group?.units;
          },
          entitlements: trackCreditMap(entitlements, creditEvidence, used),
          applied: trackCreditMap(applied, creditEvidence, used),
        };
        const refundable = (component.refundability ?? dataRefundability)(trackedProgram);
        // DC Calculation J splits tax, not household refunds. Allocate those to the first federal adult's unit.
        const claimant =
          component.scope === "state-unit" || input.base.adultIds.includes(input.filingUnit.adults[0].id);
        const result = claimant ? component.calculate(environment, trackedProgram) : { amount: 0 };
        // Keep the legacy wage ledger only after bounding the disability alternative.
        if (
          ((program.program === "ok-538-h-v1" && !input.filingUnit.okPropertyClaim) ||
            (program.program === "ri-1040h-v1" && !input.filingUnit.riPropertyClaim)) &&
          !result.amount &&
          !result.assumption &&
          !input.filingUnit.adults.some(outsideWorkingAgeCoverage)
        )
          continue;
        const bill = result.deferredPropertyBill;
        const entitlement = bill
          ? bill.entitlement.status === "complete"
            ? bill.entitlement.value
            : undefined
          : result.unresolvedEntitlement
            ? undefined
            : result.amount;
        const advance = result.advanceAlreadyReceived ?? 0;
        if (
          !Number.isFinite(advance) ||
          advance < 0 ||
          !Number.isFinite(result.amount) ||
          result.amount < 0 ||
          (entitlement !== undefined && (!Number.isFinite(entitlement) || entitlement < 0)) ||
          (result.liabilityLimit !== undefined &&
            (!Number.isFinite(result.liabilityLimit) || result.liabilityLimit < 0))
        )
          throw new CoverageError(program.id, "Credit formula returned an invalid amount or liability limit");
        const liability = Math.min(input.schedule.taxBeforeCredits, result.liabilityLimit ?? Infinity);
        const remaining = Math.max(0, liability - usedNonrefundable);
        const gap = result.unresolvedEntitlement;
        if (gap && (refundable || remaining > result.amount)) throw new CoverageError(gap.path, gap.reason);
        const amount = refundable ? Math.max(0, result.amount - advance) : Math.min(result.amount, remaining);
        checkBenefitsSensitiveCredit(program, amount, input);
        // Earlier offsets are evidence dependencies only when they reduce this award below its own cap.
        if (!refundable && amount < Math.min(gap ? Infinity : result.amount, Math.max(0, liability)))
          for (const prior of offsetEvidence) used.add(prior);
        const key = id ? `${program.program}:${id}` : program.program;
        const programId = id ? `${program.id}:${id}` : program.id;
        if (bill) returnLines[`credit:${programId}:propertyBillFiscalYear`] = bill.fiscalYear;
        const evidence = combineEvidence([...used, ...(result.evidence ?? [])], result.assumption);
        if (entitlement !== undefined) {
          entitlements.set(key, entitlement);
          returnLines[`credit:${programId}:entitlement`] = entitlement;
        }
        applied.set(key, amount);
        creditEvidence.set(key, evidence);
        if (id) {
          const previous = creditEvidence.get(program.program);
          const priorEntitlement = previous ? entitlements.get(program.program) : 0;
          if (entitlement !== undefined && priorEntitlement !== undefined) {
            entitlements.set(program.program, priorEntitlement + entitlement);
            returnLines[`credit:${program.id}:entitlement`] = priorEntitlement + entitlement;
          } else {
            entitlements.delete(program.program);
            delete returnLines[`credit:${program.id}:entitlement`];
          }
          applied.set(program.program, (applied.get(program.program) ?? 0) + amount);
          creditEvidence.set(program.program, previous ? combineEvidence([previous, evidence]) : evidence);
        }
        const credit = {
          programId,
          refundable,
          amount,
          evidence,
          ...(result.assumption && { assumption: result.assumption }),
          ...(bill && { deferredPropertyBill: bill }),
        };
        if (refundable) {
          refundableCredits.push(credit);
          // A separate claim with an excess advance requires repayment, even when no refund check is due.
          const repayment = Math.max(0, advance - result.amount);
          if (repayment) returnLines[`credit:${programId}:repayment`] = repayment;
          usedRefundable += amount - repayment;
          if (
            program.params["federal-treatment"] === "prior-year-property-tax-recovery" &&
            input.quantities.tenure === "owner"
          ) {
            // NJ's embedded prior payment remains a recovery even when no further cash is due.
            const refund = input.data.jurisdiction === "US-NJ" ? result.amount : amount;
            returnLines.priorYearPropertyTaxRefund = (returnLines.priorYearPropertyTaxRefund ?? 0) + refund;
          }
          // North Dakota's state line nets income tax refunds only. Separate payments stay in household tax.
          if (
            !component.propertyBillRelief &&
            program.params["paid-separately"] !== true &&
            program.program !== "nj-anchor-prior-year-proxy" &&
            program.program !== "nh-low-moderate-property-relief"
          )
            refundableIncomeTaxCredits += amount;
        } else {
          nonrefundableCredits.push(credit);
          usedNonrefundable += amount;
          if (amount > 0) offsetEvidence.push(evidence);
        }
        returnLines[`credit:${programId}:applied`] = amount;
        if (id) returnLines[`credit:${program.id}:applied`] = applied.get(program.program) ?? 0;
      }
      returnLines.incomeTaxAfterCredits =
        input.schedule.taxBeforeCredits - usedNonrefundable - refundableIncomeTaxCredits;
      if (input.data.jurisdiction === "US-NY")
        Object.assign(returnLines, newYorkLocal(input, [...nonrefundableCredits, ...refundableCredits]));
      if (input.data.jurisdiction === "US-OR") Object.assign(returnLines, oregonLocal(input));
      return {
        unitId: input.base.unitId,
        taxBeforeCredits: input.schedule.taxBeforeCredits,
        nonrefundableCredits,
        refundableCredits,
        netIncomeTax: input.schedule.taxBeforeCredits - usedNonrefundable - usedRefundable,
        ...(returnLines.localPensionTax && { localAssumption: oregonLocalAssumption }),
        returnLines,
      };
    });
  return input => {
    const { jurisdictionInputs: facts, filingUnit, data, quantities } = input;
    if (data.jurisdiction === "US-NM" && input.federalCareSource !== "household" && !facts.nmPitRcTrial) {
      const { baseline, range } = priceNmExposure(
        input,
        calculate(input),
        v => calculate({ ...input, jurisdictionInputs: v }),
        tax => tax.netIncomeTax,
      );
      if (baseline.status === "incomplete") return baseline;
      const gap = nmFiledAssessmentGap(data, {
        workers: input.workers,
        nmCoveredQuarters: facts.nmCoveredQuarters,
        nmPitRcRange: range,
      });
      return gap ? { status: "incomplete", gaps: [gap] } : baseline;
    }
    if (["US-ME", "US-MA", "US-VT", "US-RI", "US-CT"].includes(data.jurisdiction))
      return priceNortheast(
        data,
        filingUnit,
        quantities.tenure,
        quantities.housingSubsidyStatus,
        facts,
        v => calculate({ ...input, jurisdictionInputs: v }),
        r => r.netIncomeTax,
      );
    if (data.jurisdiction === "US-CA" || data.jurisdiction === "US-OR") {
      if (facts.westPricing) return calculate(input);
      // A supplied base fixes the deduction. Unresolved Oregon pension facts can change both
      // the schedule and local tax, even when each difference alone is below materiality.
      return priceWestReturn(
        data,
        filingUnit,
        {
          ...facts,
          ordinaryPrivatePension: data.jurisdiction === "US-CA" || facts.ordinaryPrivatePension,
          propertyReliefAlreadyIncluded: true,
        },
        jurisdictionInputs => {
          const variant = { ...input, jurisdictionInputs };
          if (
            data.jurisdiction !== "US-OR" ||
            (!jurisdictionInputs.westRetirementBound && !jurisdictionInputs.orPensionCase)
          )
            return calculate(variant);
          const trial = covered(() => filedOregonPensionBase(variant, options.federalData));
          if (trial.status === "incomplete") return trial;
          const base = trial.value;
          if (base === input.base) return calculate(variant);
          const schedule = calculateStateSchedule({ ...variant, base });
          if (schedule.status === "incomplete") return schedule;
          const unit = { base, schedule: schedule.value };
          return createStateCreditCalculator({ ...options, selectedUnits: [unit] })({ ...variant, ...unit });
        },
        r => decimalSum(r.netIncomeTax, r.returnLines.localPensionTax ?? 0),
        "filed-credit",
      );
    }
    if (facts.midwestClaimBound || input.base.returnLines.wiRestrictedRetirement) return calculate(input);
    const owner = quantities.tenure === "owner";
    if (data.jurisdiction === "US-MI" || data.jurisdiction === "US-OH") {
      const { common, changes } = claimBounds(filingUnit, facts, data.jurisdiction === "US-MI", owner, "credits");
      return compareClaims(
        common,
        changes,
        jurisdictionInputs => calculate({ ...input, jurisdictionInputs }),
        tax => tax.netIncomeTax,
      );
    }
    if (data.jurisdiction === "US-MN") {
      const changes = minnesotaClaims(filingUnit, owner, facts);
      return compareClaims(
        { ...facts, mnMarriageBound: "minimum" },
        changes,
        jurisdictionInputs => calculate({ ...input, jurisdictionInputs }),
        tax => tax.netIncomeTax,
      );
    }
    if (data.jurisdiction !== "US-WI") return calculate(input);
    const changes = wisconsinClaims(filingUnit, owner, data, facts);
    if (changes.status === "incomplete") return changes;
    return compareFiledClaims(
      facts,
      changes.value,
      jurisdictionInputs => calculate({ ...input, jurisdictionInputs }),
      tax => tax.netIncomeTax,
    );
  };
}

/** Ordinary pilot entry point; bind federalData with the factory for DC childless EITC. */
export const calculateStateCredits: StateCreditCalculator = createStateCreditCalculator();
