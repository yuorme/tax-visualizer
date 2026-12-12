import type { WageBaseCalculator } from "../../contracts/stages.ts";
import type { Datum, FilingStatus } from "../../contracts/values.ts";
import type { FederalData } from "../../data/schema.ts";
import { derivedEvidence } from "../defaults/resolve.ts";
import { decimalProduct, decimalSum } from "../wage-arithmetic.ts";
import { amount, CoverageError, covered, number, program, resolve } from "./parameters.ts";

function hawaiiDefault(
  household: Datum<"USD/year">,
  single: Datum<"USD/year">,
  gross: number,
  data: FederalData,
  status: FilingStatus,
): Datum<"USD/year"> {
  if (household.status !== "available") return household;
  const rules = data.defaults.health.hawaiiPrepaidHealth;
  if (rules?.status === "inapplicable") return household;
  if (rules?.status !== "available")
    throw new CoverageError("healthPremium", rules?.reason ?? "Hawaii Prepaid Health Care rule missing");
  const [rule] = rules.programs;
  if (
    rules.programs.length !== 1 ||
    rule.program !== "hi-prepaid-health-premium-limit" ||
    rule.effective.from !== `${data.year}-01-01` ||
    rule.effective.through !== `${data.year}-12-31`
  )
    throw new CoverageError("healthPremium", "Hawaii's full-year Prepaid Health Care parameters are required");
  if (!rule.filingStatuses.includes(status) || gross < 12 * number(rule.params, "monthly-minimum-wage", "USD/month"))
    return household;
  if (single.status !== "available") return single;
  const employeeOnly = Math.min(single.value, household.value);
  const cap = decimalProduct(gross, number(rule.params, "health-premium-rate-cap", "fraction"));
  return {
    ...household,
    value: decimalSum(household.value, -employeeOnly, Math.min(employeeOnly, cap)),
    evidence: derivedEvidence(
      [household, single, rule],
      rule.evidence.derivation ??
        "Employee-only contribution capped at the Hawaii wage limit, plus the dependent contribution.",
    ),
  };
}

/** Inputs retain their provenance; reductions/payments report the accepted amounts after payroll limits. */
export const calculateWageBases: WageBaseCalculator = (scenario, data) =>
  covered(() => {
    const unit = scenario.filingUnit;
    const retirement = program(data, "incomeTax", "us-federal-retirement-deferrals-v1", unit.filingStatus).params;
    const section125 = program(data, "incomeTax", "us-federal-section125-v1", unit.filingStatus);
    const health = data.defaults.health;
    const payer = unit.defaultPremiumPayerId
      ? unit.adults.find(a => a.id === unit.defaultPremiumPayerId)
      : unit.adults.reduce((a, b) => (b.grossAnnualWages > a.grossAnnualWages ? b : a));
    const healthPremiumTier = unit.adults.length + unit.dependents.length > 1 ? "family" : "single";
    const tierPremium = health[`${healthPremiumTier}AnnualPremium`];
    const householdPremium =
      scenario.home === "US-HI" && payer && payer.grossAnnualWages > 0 && payer.annualHealthPremium === undefined
        ? hawaiiDefault(tierPremium, health.singleAnnualPremium, payer.grossAnnualWages, data, unit.filingStatus)
        : tierPremium;
    return unit.adults.map(worker => {
      const gross = worker.grossAnnualWages;
      const healthPremium = resolve(
        worker.annualHealthPremium,
        payer?.id === worker.id && gross > 0
          ? householdPremium
          : tierPremium.status === "available"
            ? { ...tierPremium, value: 0 }
            : {
                status: "available",
                value: 0,
                unit: "USD/year",
                evidence: {
                  ...section125.evidence,
                  basis: "derived",
                  estimated: true,
                  derivation: "No default workplace premium for a nonpayer or a worker without wages.",
                },
              },
      );
      const premium = Math.min(gross, amount(healthPremium, `${worker.id}.healthPremium`));
      const treatment = worker.healthPremiumTreatment ?? health.treatment;
      const section125Reduction = treatment === "section125" ? premium : 0;
      const ficaWages = decimalSum(gross, -section125Reduction);
      const traditional401k = resolve(worker.traditional401kAnnual, data.defaults.traditional401kAnnual);
      const roth401k = resolve(worker.roth401kAnnual, data.defaults.roth401kAnnual);
      const requestedTraditional = amount(traditional401k, `${worker.id}.traditional401k`);
      const requestedRoth = amount(roth401k, `${worker.id}.roth401k`);
      const baseLimit = number(retirement, "elective-deferral-limit", "USD/year");
      const catchup =
        worker.age < number(retirement, "catch-up-minimum-age", "years")
          ? 0
          : worker.age >= number(retirement, "higher-catch-up-minimum-age", "years") &&
              worker.age <= number(retirement, "higher-catch-up-maximum-age", "years")
            ? number(retirement, "higher-catch-up-limit", "USD/year")
            : number(retirement, "catch-up-limit", "USD/year");
      // Issue #422: current employer FICA wages proxy for the unavailable prior-year employer wages.
      const mandatoryRoth = ficaWages > number(retirement, "roth-catch-up-wage-threshold", "USD/year");
      const totalLimit = Math.min(ficaWages, baseLimit + catchup);
      const acceptedTraditionalRequest = Math.min(requestedTraditional, totalLimit);
      const traditional401kReduction = Math.min(acceptedTraditionalRequest, mandatoryRoth ? baseLimit : totalLimit);
      // Traditional requests take priority in an over-limit combined entry; mandatory catch-up becomes Roth.
      const remainingLimit = decimalSum(totalLimit, -acceptedTraditionalRequest);
      const roth401kPayment = decimalSum(
        acceptedTraditionalRequest,
        -traditional401kReduction,
        Math.min(requestedRoth, remainingLimit),
      );
      return {
        workerId: worker.id,
        grossAnnualWages: gross,
        federalIncomeWages: decimalSum(ficaWages, -traditional401kReduction),
        socialSecurityWages: ficaWages,
        medicareWages: ficaWages,
        section125Reduction,
        traditional401kReduction,
        roth401kPayment,
        healthPremium: healthPremium.status === "available" ? { ...healthPremium, value: premium } : healthPremium,
        healthPremiumTier,
        healthPremiumTreatment: treatment,
        treatmentOrigin: worker.healthPremiumTreatment === undefined ? "Default" : "User-entered",
        traditional401k,
        roth401k,
      };
    });
  });
