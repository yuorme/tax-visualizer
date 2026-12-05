import type { CreditInput, CreditRegistry } from "../../types.ts";
import { familyCredits } from "./family.ts";
import { housingCredits } from "./housing.ts";
import { incomeCredits } from "./income.ts";
import { minnesotaHomesteadRefund } from "./minnesota-homestead.ts";
import { wisconsinCredits } from "./wisconsin.ts";
import { worksheetCredits } from "./worksheets.ts";

export const credits: CreditRegistry = {
  ...incomeCredits,
  ...familyCredits,
  ...housingCredits,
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
    "Full-year ordinary wage households; adults are not dependents, blind or disabled. No care expenses, credit bans, carryovers or Minnesota advance child-credit payments/minimum-credit base.",
    "Kansas assumes an eligible adult SSN was valid throughout the tax year. A false eligible-SSN flag represents a timely ITIN where Illinois/Minnesota accept it. Minnesota child eligibility uses supplied age, relationship, student, disability and residence facts independently of federal credit flags; no disqualifying child joint return or self-support is assumed.",
    "A newborn is assumed to have lived with the claimant throughout the time alive; birth date and lifetime residence are not supplied, so the birth-year exception permits fewer calendar residence months.",
    "Housing payments concern ordinary private taxable principal housing without special assessments or other occupants. Subsidized private renters need actual tenant-paid qualifying rent. Unknown subsidy status assumes ordinary private rent.",
    "Owner bills are steady-state qualifying paid-tax proxies. Michigan taxable value is the collected conservative market-value fraction; a long-term owner's capped taxable value can be lower, excluding the entire projected homestead credit.",
    "Nebraska's community-college share defaults to the collected estimated zero because the total bill does not identify eligible levies; this is not a statutory zero credit.",
    "Charitable gifts are eligible current-year cash gifts, with no carryovers or special limitations.",
    "Wisconsin renters are assumed to have heat included. At $6,000 tenant-paid rent the school credit is $145 with heat included and $182 with heat billed separately. Schedule H uses the same heat assumption.",
    "Wisconsin Schedule H counts qualifying newborns from birth. Other short stays assume no current-year death, adoption, placement for adoption or new stepchild relationship. Residence months include temporary absences.",
  ],
  limits: [
    "Dependent-care and explicitly deferred narrow-population entries remain inventory only under #425.",
    "Wisconsin Schedule I uses projected indexed Pease thresholds and the prior Wisconsin allocation worksheet pending publication of the 2026 supplemental instructions.",
    "Minnesota M1PR requires an eligible same-year receipt and prior-year line 13 household income. For a gross entered bill, set propertyReliefAlreadyIncluded to false. Schedule M1PR-SR additionally requires same-home history.",
    "Missouri joint returns with positive federal EITC report a WFTC coverage gap pending combined-liability settlement in #485.",
    "Federal married-separate filing and spouse separation/household histories are outside the launch household contract.",
  ],
} as const;
