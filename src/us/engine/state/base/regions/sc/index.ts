import type { StateBaseRegistry } from "../../types.ts";

import { alabama } from "./alabama.ts";
import { louisiana, mississippi, oklahoma } from "./other-bases.ts";
import { arkansas, kentucky } from "./spouse-elections.ts";

export const rules: StateBaseRegistry = {
  "al-sliding-standard-or-itemized": alabama,
  "al-resident-base-v2": alabama,
  "ar-resident-base-v2": arkansas,
  "ms-resident-base-v2": mississippi,
  "ar-deduction-election": arkansas,
  "ky-resident-base-v2": kentucky,
  "ok-resident-base-v2": oklahoma,
  "la-resident-base-v2": louisiana,
  "ky-deduction-election": kentucky,
  "la-standard-plus-excess-medical": louisiana,
  "ms-resident-base": mississippi,
  "ok-resident-base": oklahoma,
};

export const coverage = {
  assumptions: [
    "Full-year ordinary private-sector wages, plus verified benefits and qualified pensions in AL/AR/KY/LA/MS/OK; accepted Section 125 and traditional deferrals conform, Roth payments do not reduce wages.",
    "Mortgage interest is state-eligible principal-residence acquisition interest. AL/AR/KY gifts are qualifying current-year contributions. Alabama applies the 0.5% floor to Alabama AGI using the rate in data.",
    "CTC/other-dependent flags attest to unrepresented state dependent requirements including Alabama support, but never override explicit foster-child, residence or unresolved other-relationship facts; EITC qualification alone is insufficient for an exemption.",
    "Alabama Schedule A line 6 deducts Social Security and Medicare withheld by one employer per worker, including Additional Medicare above the employer withholding threshold. Occupational tax paid equals gross wages times the supplied county/city percentages.",
    "For the Arkansas status test, assume an ordinary federal head is unmarried or considered unmarried and pays over half the shared home's upkeep. A foster child must meet Box 3 residence and dependency requirements. Household membership can cover the entire year or a newborn's entire life. Federal Single supplies no attestation about home upkeep.",
    "Arkansas AR3 uses separately rounded state AGI columns for its medical floor and deduction proration.",
    "For Arkansas Box 3 assume a minor child is unmarried, including when the custodial parent releases the claim. For a claimed other who was alive all year, seven through eleven months establish federal kinship. At twelve months, dependency alone can rest on household membership.",
    "Kentucky federal heads use Single. Combined Schedule A multiplies each spouse's income share by the total deduction and rounds each product independently.",
    "Mississippi candidates cover every whole-dollar deduction-plus-exemption allocation with a canonical legal decomposition; direct split calls default to equal exemptions.",
    "Mississippi's carried Schedule A uses current federal component limits and section 68 under either federal election, with income/sales taxes excluded before the property-tax cap. Opposite signed spouse columns combine before flooring.",
    "For an ordinary Alabama Head of Family applicant (an eligible federal head), assume the sole adult is unmarried or legally separated, is not a surviving spouse, and paid over half the cost of the shared home. Supplied Alabama relationship, dependency and residence facts still control qualification.",
    "Alabama assumes ordinary minor children, stepchildren and descendants are unmarried. An unclaimed adult child needs their own EITC qualifying-child attestation on the head application or additional marital and dependency facts. Siblings must be dependents. Foster children are excluded.",
    "Assume ordinary Alabama dependents were alive all year, including full-year residents, absent birth/death evidence. Zero completed years identifies a birth in the year; short residence then needs lifetime facts. Short residence of an older person does not imply death.",
    "An Alabama head applicant with no supplied qualifying person retains the common-case eligibility attestation without an extra dependent exemption. Ordinary federal-single elections remain single; a resident nondependent child can require a state-only eligibility gap.",
    "For an ordinary Mississippi Head of Family applicant (an eligible single-adult federal head), assume the sole adult is unmarried or legally separated; married filers who shared a home with a spouse during the year, or who lived apart all year without legal separation and have no full-year dependent, must file a married return in Mississippi and remain out of launch scope with married filing separately.",
    "Mississippi Head of Family requires a full-year resident federal dependent living in the taxpayer's home (including a full-year foster child); otherwise an eligible federal head files Single. Mississippi instructions and § 27-7-21 do not settle whether a dependent born during the year (age 0, under 12 months in home) meets the full-year test, so when no dependent lived there all year and such a newborn is present, the base prices Single and Head of Family: a difference within the fixed residence bound in the base parameters uses the higher tax (Single on a tie), and a larger one reports a residence coverage gap (#755). Household pricing replays a larger difference under both readings through both passes and keeps the gap only when household income taxes, including the federal Schedule A deduction of the state tax, still differ by more than the threshold. Mississippi line 8 counts each age and blind box separately. Federal single units with a full-year resident dependent, and federal heads with both a full-year resident dependent and a separately housed older dependent, still require household maintenance facts.",
    "Oklahoma uses Schedule 511-D's cap branch after federal section 68. The preliminary income-tax election contains no income tax to exclude; sales-tax elections still include sales tax. Binding SALT caps use the documented tax-first attribution estimate.",
  ],
  limits: [
    "No nonwage adjustments, business income, dependent-taxpayer allowances, special school, overtime, tip, vehicle-loan, investment-interest, casualty, gambling or other unrepresented entitlements.",
    "AL/AR/KY gift ceilings, special gift limitations and carryovers remain outside coverage, as do AR/KY gift floors. Supply gifts already adjusted for those limits.",
    "Standalone married-separate inputs cannot verify the absent spouse's matching election; Arkansas itemized calls return a coverage gap because AR3 needs both spouses' AGI and deductions.",
    "When rounded income gives a zero denominator, Arkansas and Kentucky retain the joint candidate. A positive itemized deduction on an explicit split requires a defined AR3 share in Arkansas or payment ownership in Kentucky.",
    "Alabama gaps remain for a newborn's unknown lifetime residence and a resident nondependent child's unsettled eligibility: federal single does not attest to state-only eligibility, and federal head status explained by a foster child does not settle an adult child's marital facts. A known Alabama qualifier can settle head status. Other dependent relationships are validated before any filing-status or exemption return, including single and joint units; a parent's separate-home upkeep remains unrepresented.",
  ],
} as const;
