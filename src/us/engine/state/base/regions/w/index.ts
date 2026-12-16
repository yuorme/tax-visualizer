import { CoverageError } from "../../shared.ts";
import type { StateBaseFormula, StateBaseRegistry } from "../../types.ts";
import { arizona, hawaii, idaho, newMexico, oregon, utah } from "./agi.ts";
import { california } from "./california.ts";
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
  "az-resident-base-v2": ordinary(arizona),
  "ca-resident-base-v2": california,
  "ca-resident-base-v3": california,
  "or-resident-base-v2": ordinary(oregon),
  "co-federal-taxable-base": ordinary(colorado),
  "co-federal-taxable-base-v2": ordinary(colorado),
  "hi-resident-base": ordinary(hawaii),
  "hi-resident-base-v2": ordinary(hawaii),
  "id-resident-base": ordinary(idaho),
  "id-resident-base-v2": ordinary(idaho),
  "id-aftertax-health-deduction": "component",
  "mt-federal-taxable-base": ordinary(montana),
  "mt-federal-taxable-base-v2": ordinary(montana),
  "nm-resident-base": ordinary(newMexico),
  "nm-resident-base-v2": ordinary(newMexico),
  "or-resident-base": ordinary(oregon),
  "ut-resident-agi-base": ordinary(utah),
  "ut-resident-agi-base-v2": ordinary(utah),
  "az-dependent-care-subtraction-v1": "component",
  "id-dependent-care-deduction-v1": "component",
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
    "itemizedIncomeOrSalesTax is the uncapped elected payment and defaults to zero. With federal standard and state itemization it represents income tax, except in Hawaii, where the filer independently elects income or sales tax on Worksheet A-2.",
    "CO excludes local income tax from its state-tax addback. MT has no local income tax.",
    "OR-A includes localIncomeTaxPaid unless federal sales tax is elected. Omission assumes zero local tax.",
    "AZ separate state returns, including community-property allocation, are outside supported filing arrangements even after a federal joint return.",
    "Independent Schedule A reconstruction, Oregon election comparison and federal-taxable addbacks need options.federalData for the same year.",
    "OR nonitemizer charity requires both federal and state standard elections; state itemization uses eligible gifts once under either federal election.",
    "ID/OR carry the last section 68 tax-removal worksheets with four-/three-place ratios pending final forms. ID charity covers ordinary under-65, nonblind, nondependent filers.",
    "HI Announcement 2026-06 confirms charitable conformity; N-11 rejects ordinary below-standard itemization. Imported carried-form metadata remains estimated pending final instructions.",
    "UT base is AGI; the qualified-exempt threshold is forwarded for the schedule/credit stages, without subtracting it from income.",
    "California Schedule CA (540) Part I, Section A, line 6b, column B subtracts federally taxable Social Security and equivalent Tier 1 railroad retirement benefits from Form 540 line 13 (federal AGI) to form California AGI (line 17).",
  ],
} as const;
