import { MAX_SCENARIO_HASH_LENGTH } from "../../../ui/country/fragment.ts";
import { defaultUsScenario, restoreUsScenario, usScenarioHash } from "../../../ui/country/us-scenario.ts";
import type { UsScenario } from "../../contracts/household.ts";

export interface WageDraft {
  scenario: UsScenario;
  /** Editor defaults still in use. Required filing-unit facts are always present in the engine contract. */
  defaults: string[];
}

export function startingDraft(): WageDraft {
  return { scenario: defaultUsScenario(), defaults: ["home", "filing", "wages-1", "age-1", "ssn-1", "count"] };
}

/** Normalize both form entries and older saved/shared inputs. Counts, percentages and physical units keep their precision. */
export function wholeDollarScenario(raw: UsScenario): UsScenario {
  const scenario = structuredClone(raw);
  for (const adult of scenario.filingUnit.adults) {
    adult.grossAnnualWages = Math.round(adult.grossAnnualWages);
    for (const key of ["annualHealthPremium", "traditional401kAnnual", "roth401kAnnual"] as const) {
      if (adult[key] !== undefined) adult[key] = Math.round(adult[key]);
    }
  }
  for (const key of [
    "annualTaxableSpending",
    "homeValue",
    "monthlyQualifyingRent",
    "annualMortgageInterest",
    "annualCharitableGifts",
    "annualUnreimbursedMedical",
  ] as const) {
    if (scenario.household[key] !== undefined) scenario.household[key] = Math.round(scenario.household[key]);
  }
  if (scenario.homeOverrides?.annualPropertyBill !== undefined)
    scenario.homeOverrides.annualPropertyBill = Math.round(scenario.homeOverrides.annualPropertyBill);
  return scenario;
}

export function wageHash({ scenario, defaults }: WageDraft) {
  const hash = usScenarioHash(scenario);
  if (!defaults.length) return hash;
  const full = `${hash}&${new URLSearchParams({ defaults: defaults.join(",") })}`;
  if (full.length > MAX_SCENARIO_HASH_LENGTH)
    throw new RangeError("This household exceeds the scenario link size limit.");
  return full;
}

export function linkedDraft(scenario: UsScenario, hash: string): WageDraft {
  const params = new URLSearchParams(hash.slice(1));
  if (!params.has("draft")) return startingDraft();
  return { scenario, defaults: params.get("defaults")?.split(",").filter(Boolean) ?? [] };
}

export function savedDraft(): WageDraft {
  try {
    const raw = JSON.parse(localStorage.getItem("taxcmp-us") ?? "null");
    if (raw && Array.isArray(raw.defaults) && raw.defaults.every((id: unknown) => typeof id === "string")) {
      const draft = { scenario: restoreUsScenario(raw.scenario), defaults: raw.defaults };
      wageHash(draft);
      return draft;
    }
    // P9a stored the scenario directly.
    if (raw) return { scenario: restoreUsScenario(raw), defaults: [] };
  } catch {}
  return startingDraft();
}
