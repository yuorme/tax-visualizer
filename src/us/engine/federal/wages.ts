import type { WageBaseCalculator } from "../../contracts/stages.ts";
import { decimalSum } from "../wage-arithmetic.ts";
import { amount, covered, number, program, resolve } from "./parameters.ts";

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
    const householdPremium = health[`${healthPremiumTier}AnnualPremium`];
    return unit.adults.map(worker => {
      const gross = worker.grossAnnualWages;
      const healthPremium = resolve(
        worker.annualHealthPremium,
        payer?.id === worker.id && gross > 0
          ? householdPremium
          : householdPremium.status === "available"
            ? { ...householdPremium, value: 0 }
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
