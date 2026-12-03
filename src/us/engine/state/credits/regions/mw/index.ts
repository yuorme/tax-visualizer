import type { CreditInput, CreditRegistry } from "../../types.ts";
import { familyCredits } from "./family.ts";
import { housingCredits } from "./housing.ts";
import { incomeCredits } from "./income.ts";
import { worksheetCredits } from "./worksheets.ts";

export const credits: CreditRegistry = { ...incomeCredits, ...familyCredits, ...housingCredits, ...worksheetCredits };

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
    "A false eligible-SSN flag represents a timely ITIN where Illinois/Minnesota accept it. Minnesota child eligibility uses supplied age, relationship, student, disability and residence facts independently of federal credit flags; no disqualifying child joint return or self-support is assumed.",
    "A newborn is assumed to have lived with the claimant throughout the time alive; birth date and lifetime residence are not supplied, so the birth-year exception permits fewer calendar residence months.",
    "Housing payments concern ordinary private taxable principal housing without assistance, special assessments or other occupants. Unknown subsidy status uses this common case; explicit subsidized rent requires qualifying-payment details.",
    "Owner bills are steady-state qualifying paid-tax proxies. Michigan taxable value is the collected conservative market-value fraction; existing-owner capped values may differ. Wisconsin rent includes heat.",
    "Nebraska's community-college share defaults to the collected estimated zero because the total bill does not identify eligible levies; this is not a statutory zero credit.",
    "Mortgage interest is qualifying acquisition interest; charitable gifts are eligible current-year cash gifts, with no carryovers or special limitations.",
  ],
  limits: [
    "Dependent-care and explicitly deferred narrow-population entries remain inventory only under #425.",
    "Positive Minnesota AMT needs a shared P6b addition; the collector placed it in credits, whose interface cannot add tax. The region reports a gap when it would increase the supplied tax.",
    "Missouri joint returns require a combined credit input: sum the two P6a/P6b spouse columns and restore federal joint status before credit selection and the whole-return liability cap. Raw spouse-column calls do not cover this credit.",
    "Federal married-separate filing and spouse separation/household histories are outside the launch household contract.",
  ],
} as const;
