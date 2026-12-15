import { checkColoradoDisabilityAssistance } from "../../../co/retirement.ts";
import { utahSeniorCredits } from "../../../ut/senior-credits.ts";
import type { CreditInput, CreditRegistry } from "../../types.ts";
import { careCredits } from "./care.ts";
import { hawaiiCare } from "./hawaii-care.ts";
import { housingCredits } from "./housing.ts";
import { incomeCredits } from "./income.ts";
import { newMexicoDayCare } from "./new-mexico-care.ts";
import { oregonCredits } from "./oregon.ts";
import { seniorCredits } from "./seniors.ts";

/** #463 owns West additions; CA pilot formulas are registered separately. */
export const credits: CreditRegistry = {
  ...utahSeniorCredits,
  ...careCredits,
  "hi-schedule-x-care-v1": hawaiiCare,
  ...incomeCredits,
  ...housingCredits,
  "hi-refundable-food-excise-v2": incomeCredits["hi-refundable-food-excise"],
  "hi-low-income-renter-credit-v2": housingCredits["hi-low-income-renter-credit"],
  ...seniorCredits,
  ...oregonCredits,
  "nm-low-income-comprehensive-rebate-v2": incomeCredits["nm-low-income-comprehensive-rebate"],
  "nm-county-low-income-property-rebate-v2": housingCredits["nm-county-low-income-property-rebate"],
  "co-disability-assistance-eligibility-v1": {
    order: 120,
    scope: "filing-unit",
    calculate: ({ input }, program) => {
      checkColoradoDisabilityAssistance(input, program);
      return { amount: 0 };
    },
  },
  "mt-elderly-homeowner-renter-v2": housingCredits["mt-elderly-homeowner-renter-credit"],
  "ut-taxpayer-credit-v2": incomeCredits["ut-taxpayer-credit"],
  "nm-child-day-care-v1": newMexicoDayCare,
};

/** Add jurisdictions only after this region implements and verifies all in-scope credit programs. */
export const jurisdictions: readonly CreditInput["data"]["jurisdiction"][] = [
  "US-AK",
  "US-AZ",
  "US-CO",
  "US-HI",
  "US-ID",
  "US-MT",
  "US-NM",
  "US-NV",
  "US-OR",
  "US-UT",
  "US-WA",
  "US-WY",
];
