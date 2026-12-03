import { CoverageError } from "../../shared.ts";
import type { StateBaseFormula, StateBaseRegistry } from "../../types.ts";
import { arizona, hawaii, idaho, newMexico, oregon, utah } from "./agi.ts";
import { colorado, montana } from "./taxable.ts";

function ordinary(rule: StateBaseFormula): StateBaseFormula {
  return context => {
    for (const program of context.programs) {
      if (Object.hasOwn(westBaseCoverage.limits, program.program) && program.params["model-enabled"] !== false) {
        throw new CoverageError(program.program, "Special-fact inventory must remain disabled for ordinary households");
      }
    }
    return rule(context);
  };
}

export const rules: StateBaseRegistry = {
  "az-resident-base": ordinary(arizona),
  "co-federal-taxable-base": ordinary(colorado),
  "hi-resident-base": ordinary(hawaii),
  "id-resident-base": ordinary(idaho),
  "id-aftertax-health-deduction": "component",
  "mt-federal-taxable-base": ordinary(montana),
  "nm-resident-base": ordinary(newMexico),
  "or-resident-base": ordinary(oregon),
  "ut-resident-agi-base": ordinary(utah),
  // Collector-disabled inventories: qualifying facts are absent under the recorded launch assumption.
  "az-dependent-care-subtraction-unmodelled": "component",
  "az-adoption-subtraction-unmodelled": "component",
  "az-special-exemptions-unmodelled": "component",
  "hi-disability-exemption-unmodelled": "component",
  "id-dependent-care-deduction-unmodelled": "component",
  "id-adoption-deduction-unmodelled": "component",
};

export const westBaseCoverage = {
  year: 2026,
  limits: {
    "az-dependent-care-subtraction-unmodelled": "No paid dependent-care expenses or federal care-credit fact",
    "az-adoption-subtraction-unmodelled": "No adoption expenses or final-order fact",
    "az-special-exemptions-unmodelled": "No blindness, aged-care, stillbirth or ancestor-support facts",
    "hi-disability-exemption-unmodelled": "No disability certification fact",
    "id-dependent-care-deduction-unmodelled": "No paid care expenses, excluded benefits or federal care credit",
    "id-adoption-deduction-unmodelled": "No qualifying adoption expense or finalization fact",
  },
  assumptions: [
    "Full-year ordinary wages, federal filing units, no separately identified tips/overtime/business deductions.",
    "CTC or other-dependent eligibility attests to ordinary dependent exemptions; no special-fact claims.",
    "Current eligible cash gifts have no carryovers or state charitable credit offsets; mortgage interest is state eligible.",
    "itemizedIncomeOrSalesTax is the uncapped elected payment; omission assumes zero. Federal standard plus state itemization treats it as income tax.",
    "CO/MT lack state/local payment separation: supplied income tax is assumed state tax; employee payroll payments are not supplied as SALT.",
    "OR supplied combined state/local income payments are assumed entirely Oregon state tax. Otherwise deductible local income tax cannot be separated; sales tax is excluded.",
    "AZ separate state returns, including community-property allocation, are outside supported filing arrangements even after a federal joint return.",
    "Independent Schedule A reconstruction, Oregon election comparison and federal-taxable addbacks need options.federalData for the same year.",
    "OR charity follows the state deduction election without duplicating the federal nonitemizer allowance; this mismatched-election convention awaits final 2026 forms.",
    "HI Announcement 2026-06 confirms charitable conformity. Imported carried-form metadata and OR nonitemizer assumptions remain estimates pending final instructions.",
    "UT base is AGI; the qualified-exempt threshold is forwarded for the schedule/credit stages, without subtracting it from income.",
  ],
} as const;
