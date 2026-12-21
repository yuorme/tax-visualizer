import { outsideWorkingAgeCoverage } from "../../../../../contracts/household.ts";
import { CoverageError } from "../../../../federal/parameters.ts";
import type { StateBaseRegistry } from "../../types.ts";
import { kansas, minnesota, nebraska } from "./deductions.ts";
import { indianaResident } from "./indiana.ts";
import { iowa, iowaAgeBased } from "./iowa.ts";
import { missouri } from "./missouri.ts";
import { northDakota, northDakotaV2 } from "./north-dakota.ts";
import { ohioResident } from "./ohio.ts";
import { federalTaxable, ohio, personalExemptions, wisconsin, wisconsinResident } from "./simple.ts";

export const rules: StateBaseRegistry = {
  "in-resident-income-v2": indianaResident,
  "in-resident-income-v3": indianaResident,
  "in-resident-income-v4": indianaResident,
  "ia-resident-income-v2": iowaAgeBased,
  "ia-resident-income-v3": iowa,
  "ia-resident-income-v4": iowa,
  "il-resident-income-v2": personalExemptions,
  "il-resident-income-v3": personalExemptions,
  "mo-combined-return-v2": missouri,
  "federal-taxable-income-with-iowa-adjustments": federalTaxable,
  "agi-less-personal-exemptions": personalExemptions,
  "agi-less-personal-dependent-and-housing-deductions": indianaResident,
  "ks-resident-income-v2": kansas,
  "ne-resident-income-v2": nebraska,
  "agi-less-deductions-and-status-exemptions": kansas,
  "agi-minus-personal-and-dependent-exemptions": personalExemptions,
  "mn-resident-income-v2": minnesota,
  "wi-resident-income-v3": wisconsinResident,
  "mn-agi-deductions-and-exemptions": minnesota,
  "mo-combined-return-proportional-deductions": missouri,
  "federal-taxable-income-with-modifications": context => {
    if (context.input.filingUnit.adults.some(outsideWorkingAgeCoverage))
      throw new CoverageError(
        "filingUnit.adults.age",
        "Senior or blind ND-1 requires the current resident program (#434)",
      );
    return federalTaxable(context);
  },
  "nd-resident-income-v2": northDakotaV2,
  "nd-resident-income-v3": northDakota,
  "ne-adjusted-gross-income-deductions": nebraska,
  "agi-less-income-tiered-exemptions-and-medical": ohio,
  "oh-resident-income-v2": ohioResident,
  "oh-resident-income-v3": ohioResident,
  "oh-resident-income-v4": ohioResident,
  "mi-resident-income-v2": personalExemptions,
  "wi-resident-income-v2": wisconsinResident,
  "wi-agi-sliding-standard-deduction": wisconsin,
};

export const midwestBaseCoverage = {
  year: "2026 only; collector projections and carried/draft rules retain their evidence flags",
  assumptions: [
    "Full-year ordinary private-sector wages. Iowa also supports taxable qualified pensions, including age, disability and survivor exclusions under §422.7(19).",
    "ND covers wages, classified taxable pensions, Social Security (line 15), and Railroad Tier 1 equivalent benefits (line 8).",
    "Indiana IT-40 Schedule 2 line 5 subtracts federally taxable Social Security and Tier 1 railroad benefits (Form 1040 line 6b), while Schedule 3 line 5 and Schedule 5 line 5 retain federal AGI (IT-40 line 1).",
    "CTC/ODC flags attest federal dependent eligibility; newborn age establishes current-year birth. Older first-time claims/adoptions are not inferred.",
    "Indiana additional foster-child exemption requires the supplied residence months to cover the entire calendar year.",
    "Federal married-separate returns and their spouse-match rules are outside P3 launch filing statuses.",
    "Housing payments qualify for Indiana's principal taxable residence deduction; the Lake County credit requires an explicit claim on an actual paid bill.",
    "Mortgage interest is state-eligible acquisition interest; gifts are current-year cash gifts to eligible public charities without carryovers. KS uses current IRC 170 floor and ceiling; MN uses the same cash ceiling and its own floor.",
    "Missouri city earnings paid follow P7's gross-wages times resolved city-percent model and are included in the supplied income-tax payment; qualified workplace premiums use P6d's Form 5695 calculation. No other Missouri modifications are assumed.",
    "Ohio medical worksheet lines 1 and 2 require classified after-tax premiums. The remainder enters lines 3 and 4. Ohio supports ordinary private pensions included in federal AGI.",
    "Wisconsin premiums are qualifying employee after-tax payments with no federal above-line deduction, assistance or reimbursement; federal Schedule A alone does not prevent the subtraction.",
    "Missouri allocates the combined taxable subtotal after total deductions using exactly rounded whole-percent AGI shares. Reported deduction/subtraction shares are informational; their remainder belongs to the second adult, and income-rounding reconciliation to the first.",
  ],
  integration: [
    "Use no-deduction for IL/IN/MI/OH/SD, standard for WI, and standard/itemized for IA/ND/KS/MN/MO/NE.",
    "NE/MO need options.itemizedIncomeOrSalesTax for uncapped income-tax payments (omission assumes zero); MO itemization also needs same-year options.federalData for employee FICA.",
    "KS itemized gifts and MN gifts require same-year options.federalData for sourced IRC cash-gift parameters under either federal election and pass; Kansas standard does not read itemized expenses.",
    "MO federal-unit candidates already contain two spouse bases on combined returns; score together and reconcile credits once via creditOwner.",
    "IA low-income/alternate tax and OH exemption credits belong to schedule/credit stages; no local income tax is computed here.",
  ],
} as const;
