import { MAX_SCENARIO_HASH_LENGTH } from "../../../ui/country/fragment.ts";
import { defaultUsScenario, restoreUsScenario, usScenarioHash } from "../../../ui/country/us-scenario.ts";
import { clearSouthAtlanticPension, type UsScenario } from "../../contracts/household.ts";
import { type TopicView, viewSchema } from "../topics/view.ts";

export interface WageDraft {
  scenario: UsScenario;
  /** Editor defaults still in use. Required filing-unit facts are always present in the engine contract. */
  defaults: string[];
  view?: TopicView;
}

export function startingDraft(): WageDraft {
  return {
    scenario: defaultUsScenario(),
    defaults: ["home", "filing", "wages-1", "age-1", "ssn-1", "count", "tenure"],
  };
}

/** Normalize both form entries and older saved/shared inputs. Counts, percentages and physical units keep their precision. */
export function wholeDollarScenario(raw: UsScenario): UsScenario {
  const scenario = structuredClone(raw);
  for (const adult of scenario.filingUnit.adults) {
    adult.grossAnnualWages = Math.round(adult.grossAnnualWages);
    for (const key of ["annualHealthPremium", "traditional401kAnnual", "roth401kAnnual"] as const) {
      if (adult[key] !== undefined) adult[key] = Math.round(adult[key]);
    }
    if (
      adult.annualQualifyingPension !== undefined &&
      adult.nyAfterBirthday === undefined &&
      adult.nyExemptPension === undefined &&
      adult.nyIneligiblePension === undefined &&
      adult.nyDisabilityLine5 === undefined &&
      adult.nyDisabilityPay === undefined &&
      adult.paTaxablePension === undefined &&
      adult.paLocalTaxablePension === undefined &&
      adult.disabilityLine1h === undefined &&
      adult.nyDisabilityOverlap === undefined &&
      adult.ohRetirementIncome === undefined &&
      adult.dcGovernmentSurvivorBenefits === undefined &&
      adult.ksExemptPension === undefined &&
      adult.neExemptPension === undefined &&
      adult.ndPensionExclusions === undefined
    ) {
      adult.annualQualifyingPension = Math.round(adult.annualQualifyingPension);
    }
    if (!adult.annualQualifyingPension) clearSouthAtlanticPension(adult);
  }
  for (const person of scenario.filingUnit.dependentCare?.persons ?? []) {
    if (typeof person.netExpenses === "number") person.netExpenses = Math.round(person.netExpenses);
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

export function wageHash({ scenario, defaults, view }: WageDraft) {
  const hash = usScenarioHash(scenario);
  const extras = new URLSearchParams();
  if (defaults.length) extras.set("defaults", defaults.join(","));
  if (view) extras.set("topics", JSON.stringify(view));
  const full = extras.size ? `${hash}&${extras}` : hash;
  if (full.length > MAX_SCENARIO_HASH_LENGTH)
    throw new RangeError("This household exceeds the scenario link size limit.");
  return full;
}

export function linkedDraft(scenario: UsScenario, hash: string): WageDraft {
  const params = new URLSearchParams(hash.slice(1));
  if (!params.has("draft")) return startingDraft();
  const draft = { scenario, defaults: params.get("defaults")?.split(",").filter(Boolean) ?? [] };
  try {
    const view = viewSchema.safeParse(JSON.parse(params.get("topics") ?? "null"));
    if (view.success) return { ...draft, view: view.data };
  } catch {}
  return draft;
}

export function savedDraft(): WageDraft {
  try {
    const raw = JSON.parse(localStorage.getItem("taxcmp-us") ?? "null");
    if (!raw) return startingDraft();
    // P9a stored the scenario directly. Later editors also saved defaults and view.
    const wrapped = Array.isArray(raw.defaults) && raw.defaults.every((id: unknown) => typeof id === "string");
    const storedScenario = wrapped ? raw.scenario : raw;
    // Older editors could save this owner-only entry even after a switch to renting.
    if (storedScenario?.tenure === "renter") delete storedScenario.household?.annualMortgageInterest;
    const scenario = restoreUsScenario(storedScenario);
    if (!wrapped) return { scenario, defaults: [] };
    const view = viewSchema.safeParse(raw.view);
    const draft = { scenario, defaults: raw.defaults, ...(view.success && { view: view.data }) };
    wageHash(draft);
    return draft;
  } catch {}
  return startingDraft();
}
