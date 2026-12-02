import type { StateBaseRegistry } from "../../types.ts";

import { alabama } from "./alabama.ts";
import { louisiana, mississippi, oklahoma } from "./other-bases.ts";
import { arkansas, kentucky } from "./spouse-elections.ts";

export const rules: StateBaseRegistry = {
  "al-sliding-standard-or-itemized": alabama,
  "ar-deduction-election": arkansas,
  "ky-deduction-election": kentucky,
  "la-standard-plus-excess-medical": louisiana,
  "ms-resident-base": mississippi,
  "ok-resident-base": oklahoma,
};

export const coverage = {
  assumptions: [
    "Full-year ordinary private-sector wages only; accepted Section 125 and traditional deferrals conform, Roth payments do not reduce wages.",
    "Mortgage interest is state-eligible principal-residence acquisition interest; AL/AR/KY gifts are already state-allowable current-year contributions, without carryovers or special gift limitations.",
    "CTC/other-dependent flags attest to the state's dependent exemption requirements, including Alabama support; EITC qualification alone is insufficient.",
    "Alabama FICA equals employee liability after excess refunds; additional Medicare withheld equals liability. Occupational tax paid equals gross wages times the supplied county/city percentages.",
    "Kentucky uses combined Schedule A income shares because actual spouse payment ownership is absent; shares round to dollars and the first adult receives the reconciliation.",
    "Mississippi candidates cover every whole-dollar deduction-plus-exemption allocation with a canonical legal decomposition; direct split calls default to equal exemptions.",
    "Mississippi's carried Schedule A uses current federal component limits before section 68, with income/sales taxes excluded before the property-tax cap. Oklahoma starts at final federal Schedule A after section 68.",
  ],
  limits: [
    "No nonwage adjustments, business income, dependent-taxpayer/blind allowances, special school, overtime, tip, vehicle-loan, investment-interest, casualty, gambling or other unrepresented entitlements.",
    "AL/AR/KY gift ceilings/floors and carryovers are not encoded in collector base parameters; supplied gifts must already be state-allowable.",
    "Standalone married-separate inputs cannot verify the absent spouse's matching election; Arkansas itemized calls return a coverage gap because AR3 needs both spouses' AGI and deductions.",
    "Exact Mississippi exemption-share replay needs a shared exemptionAllocation option; candidate bases already contain the complete taxable-income allocation search.",
  ],
} as const;
