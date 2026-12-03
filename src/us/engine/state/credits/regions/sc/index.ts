import { federalEitc } from "../../shared.ts";
import type { CreditInput, CreditRegistry } from "../../types.ts";
import { additionalLowIncome, personal } from "./arkansas.ts";
import { childCredit, familySize, frozenEitc, salesRelief } from "./rules.ts";

export const credits: CreditRegistry = {
  "ar-personal-tax-credit": personal,
  "ar-additional-low-income-credit": additionalLowIncome,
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
  "ok-frozen-federal-eitc": frozenEitc,
  "ok-sales-tax-relief": salesRelief,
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
