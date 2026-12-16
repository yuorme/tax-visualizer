import type { CreditInput, CreditRegistry } from "../../types.ts";
import { georgiaCare } from "./care.ts";
import { delawareCare, eitc as delawareEitc, personal } from "./delaware.ts";
import { child, dependentCare, eitc as marylandEitc, owner, povertyCredit, renter, senior } from "./maryland.ts";
import {
  georgiaChild,
  georgiaItemizer,
  georgiaLowIncome,
  ordinaryDefault,
  southCarolinaEitc,
  southCarolinaTwoEarners,
  virginiaLowIncome,
  virginiaSpouse,
  westVirginiaFamily,
  westVirginiaProperty,
} from "./rules.ts";
import { southCarolinaCare, southCarolinaEarnersWithCare } from "./south-carolina-care.ts";
import { westVirginiaCare } from "./west-virginia-care.ts";
import { excessProperty, seniorProperty } from "./west-virginia-property.ts";

/** #466 owns South Atlantic additions; DC pilot formulas are registered separately. */
export const credits: CreditRegistry = {
  "de-dependent-care-v2": delawareCare,
  "ga-dependent-care-v2": georgiaCare,
  "sc-dependent-care-v2": southCarolinaCare,
  "sc-two-wage-earner-v2": southCarolinaEarnersWithCare,
  "sc-capped-eitc-v2": { ...southCarolinaEitc, order: 5 },
  "wv-dependent-care-v1": westVirginiaCare,
  "de-personal-credit-v1": personal,
  "de-eitc-election-v1": delawareEitc,
  "de-ordinary-housing-relief-default-v1": ordinaryDefault,
  "fl-no-income-credits-v1": ordinaryDefault,
  "fl-ordinary-housing-relief-default-v1": ordinaryDefault,
  "ga-low-income-credit-v1": georgiaLowIncome,
  "ga-low-income-credit-v2": georgiaLowIncome,
  "ga-eligible-itemizer-v1": georgiaItemizer,
  "ga-qualifying-child-under-six-v1": georgiaChild,
  "ga-ordinary-housing-relief-default-v1": ordinaryDefault,
  "md-eitc-reconciliation-v1": marylandEitc,
  "md-poverty-credit-v1": povertyCredit,
  "md-dependent-care-v1": dependentCare,
  "md-child-credit-v1": child,
  "md-senior-credit-v2": senior,
  "md-homeowners-credit-v2": owner,
  "md-renters-credit-v2": renter,
  "md-homeowners-credit-v1": owner,
  "md-renters-credit-v1": renter,
  "nc-ordinary-wage-credit-default-v1": ordinaryDefault,
  "nc-ordinary-housing-relief-default-v1": ordinaryDefault,
  "sc-capped-eitc-v1": southCarolinaEitc,
  "sc-two-wage-earner-v1": southCarolinaTwoEarners,
  "sc-ordinary-housing-relief-default-v1": ordinaryDefault,
  "va-spouse-tax-adjustment-v1": virginiaSpouse,
  "va-low-income-credit-election-v1": virginiaLowIncome,
  "va-ordinary-housing-relief-default-v1": ordinaryDefault,
  "wv-family-tax-credit-v1": westVirginiaFamily,
  "wv-homestead-excess-property-tax-credit-v1": westVirginiaProperty,
  "wv-homestead-excess-property-tax-credit-v2": excessProperty,
  "wv-senior-citizens-property-tax-credit-v2": seniorProperty,
};

/** Add jurisdictions only after this region implements and verifies all in-scope credit programs. */
export const jurisdictions: readonly CreditInput["data"]["jurisdiction"][] = [
  "US-DE",
  "US-FL",
  "US-GA",
  "US-MD",
  "US-NC",
  "US-SC",
  "US-VA",
  "US-WV",
];

export const assumptions = [
  "Ordinary full-year wage households are not dependents or inmates and have no special occupations, certified donations, disability assessments or prior credit disallowance.",
  "Maryland housing applicants meet the unavailable asset, lease and taxable-property tests. Current wages and housing proxy prior-year income/rent, excluding known current-year newborns from the prior household; common home value proxies assessed value. ACS gross rent may include utilities. Unknown subsidy status assumes ordinary unsubsidized housing. Older subsidized renters need actual qualifying rent to establish a rent-based zero, and taxable-property eligibility for an award. Younger applicants' claims needing ITIN-only child documentation remain unverified.",
  "Delaware joint federal EITC is awarded once to the separate column with higher line 23 taxable income. Equal taxable incomes go to the larger line 33 balance after personal credits, then to the first adult. Separate federal filing is outside the launch household contract.",
  "West Virginia owner tax is timely paid Class 2 principal-home tax with no disabled-veteran claim. Eligible senior and disabled owners use SCTC-A before HEPTC-1. Supplied income controls eligibility, supplied increasing modifications enter the contribution, and federal AMT disqualifies both credits.",
] as const;
