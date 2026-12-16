import { iowaRentReimbursement, iowaSeniorCredit } from "../../../ia/senior-credits.ts";
import { kansasHomestead } from "../../../ks/homestead.ts";
import { kansasRefund } from "../../../ks/refunds.ts";
import { missouriPropertyCredit } from "../../../mo/property-credit.ts";
import { neFormPtc } from "../../../ne/ptc.ts";
import type { CreditInput, CreditRegistry } from "../../types.ts";
import { careCredits } from "./care.ts";
import { familyCredits } from "./family.ts";
import { housingCredits } from "./housing.ts";
import { incomeCredits } from "./income.ts";
import { indianaCredits } from "./indiana.ts";
import { minnesotaHomesteadRefund } from "./minnesota-homestead.ts";
import { northDakotaCredits } from "./north-dakota.ts";
import { ohioCredits } from "./ohio.ts";
import { plainsCareCredits } from "./plains-care.ts";
import { wisconsinCredits } from "./wisconsin.ts";
import { worksheetCredits } from "./worksheets.ts";

export const credits: CreditRegistry = {
  "ne-form-ptc-v1": neFormPtc,
  "ks-homestead-v1": kansasHomestead,
  "ks-homestead-v2": kansasRefund,
  "ks-safesr-v1": kansasRefund,
  "ks-svr-v1": kansasRefund,
  "ia-elder-blind-and-low-income-v1": iowaSeniorCredit,
  "ia-rent-reimbursement-v1": iowaRentReimbursement,
  "mo-property-tax-credit-v1": missouriPropertyCredit,
  ...careCredits,
  ...plainsCareCredits,
  ...incomeCredits,
  ...ohioCredits,
  ...indianaCredits,
  ...familyCredits,
  ...housingCredits,
  "mi-homestead-v2": housingCredits["mi-homestead-circuit-breaker"],
  "mi-home-heating-v2": housingCredits["mi-home-heating-credit"],
  ...northDakotaCredits,
  "mn-homestead-refund-v2": minnesotaHomesteadRefund,
  "mn-renter-income-copay-v2": housingCredits["mn-renter-income-copay-schedule"],
  "mn-marriage-penalty-v2": worksheetCredits["mn-marriage-penalty-credit"],
  "wi-homestead-v2": wisconsinCredits["wi-homestead-tables"],
  "wi-school-property-v2": wisconsinCredits["wi-school-property-credit"],
  "mn-homestead-refund-v1": minnesotaHomesteadRefund,
  ...worksheetCredits,
  ...wisconsinCredits,
};

export const jurisdictions: readonly CreditInput["data"]["jurisdiction"][] = [
  "US-IA",
  "US-IL",
  "US-IN",
  "US-KS",
  "US-MI",
  "US-MN",
  "US-MO",
  "US-ND",
  "US-NE",
  "US-OH",
  "US-SD",
  "US-WI",
];

/** P8b should expose this regional coverage copy alongside the common P6c assumptions. */
export const midwestCreditCoverage = {
  year: "2026 only; collected estimates and carried/draft rules retain their evidence",
  assumptions: [
    "Full-year ordinary wage households; adults are independent filers. MN and WI use entered retirement and disability facts. No credit bans, carryovers or Minnesota advance child-credit payments/minimum-credit base.",
    "Kansas assumes an eligible adult SSN was valid throughout the tax year. A false eligible-SSN flag represents a timely ITIN where Illinois/Minnesota accept it. Minnesota child eligibility uses supplied age, relationship, student, disability and residence facts independently of federal credit flags; no disqualifying child joint return or self-support is assumed.",
    "A newborn is assumed to have lived with the claimant throughout the time alive; birth date and lifetime residence are not supplied, so the birth-year exception permits fewer calendar residence months.",
    "Housing payments concern ordinary private taxable principal housing without special assessments or other occupants. Subsidized private renters need actual tenant-paid qualifying rent. Unknown subsidy status assumes ordinary private rent.",
    "Owner bills are steady-state qualifying paid-tax proxies for ordinary working-age wage returns. Wisconsin retirement and disability claims separate the net assessment on Schedule H from the payment on Form 1. For Michigan's value limit, enter the actual taxable value excluding eligible unoccupied farmland. Omission uses the market-value proxy, which can exceed a longtime owner's capped assessment.",
    "Nebraska Form PTC uses the qualifying payment received by the county treasurer. Launch owners assume one Lincoln District 1 residence valued at the Nebraska median and paid in full after applicable bill credits.",
    "Charitable gifts are eligible current-year cash gifts, with no carryovers or special limitations.",
    "Wisconsin launch renters include heat. Other returns compare both rent columns and additional Schedule H receipts when unknown. At $6,000 tenant-paid rent the school credit is $145 with heat included and $182 with heat billed separately. Schedule H uses the same heat assumption.",
    "Wisconsin Schedule H counts qualifying newborns from birth. Other short stays assume no current-year death, adoption, placement for adoption or new stepchild relationship. Residence months include temporary absences.",
  ],
  limits: [
    "Ohio training, home education, scholarship, and tuition credit claims await #664.",
    "Minnesota, Iowa and Wisconsin price entered care. Kansas and Nebraska use Form 2441. Nebraska Form 7203 needs DOR approval even when poverty establishes eligibility (https://github.com/yuorme/tax-visualizer/issues/693). Narrow-population entries remain inventory only.",
    "Wisconsin Schedule I uses projected indexed Pease thresholds and the prior Wisconsin allocation worksheet pending publication of the 2026 supplemental instructions.",
    "Minnesota M1PR uses the filed claim on the current bill and actual receipts on earlier bills. Regular claims require prior-year line 13 household income. Special claims require same-home tax history. Set propertyReliefAlreadyIncluded to false when entering a gross bill.",
    "Federal married-separate filing and spouse separation/household histories are outside the launch household contract.",
  ],
} as const;
