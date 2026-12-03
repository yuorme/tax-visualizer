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
    "CTC/other-dependent flags attest to unrepresented state dependent requirements including Alabama support, but never override explicit foster-child or residence facts; EITC qualification alone is insufficient.",
    "Alabama FICA equals employee liability after excess refunds; additional Medicare withheld equals liability. Occupational tax paid equals gross wages times the supplied county/city percentages.",
    "Kentucky uses combined Schedule A income shares because actual spouse payment ownership is absent; shares round to dollars and the first adult receives the reconciliation.",
    "Mississippi candidates cover every whole-dollar deduction-plus-exemption allocation with a canonical legal decomposition; direct split calls default to equal exemptions.",
    "Mississippi's carried Schedule A uses current federal component limits and section 68 under either federal election, with income/sales taxes excluded before the property-tax cap. Opposite signed spouse columns combine before flooring.",
    "Alabama Head of Family recognizes children, stepchildren and descendants independently of dependent exemptions; siblings must qualify as dependents and foster children never qualify. Potential eligibility reports missing Alabama marital/maintenance facts, never inferred from federal filing status.",
    "Mississippi Head of Family requires a full-year resident dependent. A federal single unit with such a dependent reports a gap because household maintenance is unknown; federal single status does not prove state single eligibility.",
    "Oklahoma uses Schedule 511-D's cap branch after federal section 68. The preliminary income-tax election contains no income tax to exclude; sales-tax elections still include sales tax. Binding SALT caps use the documented tax-first attribution estimate.",
  ],
  limits: [
    "No nonwage adjustments, business income, dependent-taxpayer/blind allowances, special school, overtime, tip, vehicle-loan, investment-interest, casualty, gambling or other unrepresented entitlements.",
    "AL/AR/KY gift ceilings/floors and carryovers are not encoded in collector base parameters; supplied gifts must already be state-allowable.",
    "Standalone married-separate inputs cannot verify the absent spouse's matching election; Arkansas itemized calls return a coverage gap because AR3 needs both spouses' AGI and deductions.",
    "Alabama Head of Family is incomplete for potential qualifying persons: P3 lacks filer/surviving-spouse/child-marital and home-maintenance facts. Residence of at most half a year needs the unrepresented birth/death lifetime-residence facts; other cannot distinguish a parent or another eligible relative from an unrelated person.",
  ],
} as const;
