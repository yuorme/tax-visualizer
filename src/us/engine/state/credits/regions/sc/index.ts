import { federalEitc } from "../../shared.ts";
import type { CreditInput, CreditRegistry } from "../../types.ts";
import { additionalLowIncome, personal } from "./arkansas.ts";
import { arkansasCare } from "./arkansas-care.ts";
import { kentuckyCare } from "./kentucky-care.ts";
import { louisianaCare, louisianaWorkforce } from "./louisiana-care.ts";
import { mississippiCare } from "./mississippi-care.ts";
import { worksheetEic } from "./oklahoma.ts";
import { oklahomaChildOrCare } from "./oklahoma-care.ts";
import { okProperty, okSales } from "./relief.ts";
import { childCredit, continuousEic, familySize, kentuckyPersonal, oklahomaEitc, salesRelief } from "./rules.ts";

export const credits: CreditRegistry = {
  "ok-child-or-care-v1": oklahomaChildOrCare,
  "ms-dependent-care-v1": mississippiCare,
  "ar-dependent-care-v1": arkansasCare,
  "ky-dependent-care-v1": kentuckyCare,
  "la-dependent-care-v1": louisianaCare,
  "la-workforce-child-care-v1": louisianaWorkforce,
  "ar-personal-tax-credit": personal,
  "ar-additional-low-income-credit": additionalLowIncome,
  "ky-personal-v1": kentuckyPersonal,
  "ky-family-size-v2": familySize,
  "ok-538-h-v1": okProperty,
  "ok-sales-tax-relief-v2": okSales,
  "ky-family-size-tax-credit": familySize,
  "us-federal-eitc-percentage": {
    order: 100,
    scope: "filing-unit",
    // Adapt the collector's parameter spelling to the shared federal-percentage implementation.
    calculate: (environment, { params }) => ({
      amount: Math.round(federalEitc(environment, { ...params, "federal-credit-percent": params["federal-percent"] })),
    }),
  },
  "ok-federal-child-credit": childCredit,
  "ok-frozen-federal-eitc": oklahomaEitc(continuousEic),
  "ok-sales-tax-relief": salesRelief("ok-frozen-federal-eitc"),
  "ok-form-511-eic": oklahomaEitc(worksheetEic),
  "ok-sales-tax-relief-511-eic": salesRelief("ok-form-511-eic"),
  "ok-form-511-eic-election": oklahomaEitc(worksheetEic, true),
  "ok-sales-tax-relief-receipts": salesRelief("ok-form-511-eic-election", true),
};

export const jurisdictions: readonly CreditInput["data"]["jurisdiction"][] = [
  "US-AL",
  "US-AR",
  "US-KY",
  "US-LA",
  "US-MS",
  "US-OK",
  "US-TN",
];
