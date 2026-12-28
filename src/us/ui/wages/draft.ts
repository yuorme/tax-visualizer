import { ZodError } from "zod";
import { MAX_SCENARIO_HASH_LENGTH, supportedVersion } from "../../../ui/country/fragment.ts";
import { defaultUsScenario, readUsDraft, restoreUsScenario, usScenarioHash } from "../../../ui/country/us-scenario.ts";
import { clearSouthAtlanticPension, newCareDaysProblem, type UsScenario } from "../../contracts/household.ts";
import { type TopicView, viewSchema } from "../topics/view.ts";
import { restoredDefaults } from "./credits.ts";

export interface WageDraft {
  scenario: UsScenario;
  /** Editor defaults still in use. Required filing-unit facts are always present in the engine contract. */
  defaults: string[];
  /** Older links and device saves rounded these answers to whole dollars. */
  exact?: true;
  view?: TopicView;
  /** The highest number in the id of anyone who has been removed. New people get a higher one. */
  retired?: number;
}

/** The first visit shows an example, so that the page starts with a result. It says so until the pay is changed. */
const examplePay = 75_000;
export function startingDraft(): WageDraft {
  const scenario = defaultUsScenario();
  scenario.filingUnit.adults[0].grossAnnualWages = examplePay;
  return {
    scenario,
    defaults: ["home", "filing", "wages-1", "age-1", "ssn-1", "tenure"],
    view: viewSchema.parse({ destination: "US-TX" }),
  };
}

/** Normalize both form entries and older saved/shared inputs. Counts, percentages and physical units keep their precision. */
export function wholeDollarScenario(raw: UsScenario, exact = false): UsScenario {
  const scenario = structuredClone(raw);
  for (const adult of scenario.filingUnit.adults) {
    adult.grossAnnualWages = Math.round(adult.grossAnnualWages);
    for (const key of ["annualHealthPremium", "traditional401kAnnual", "roth401kAnnual"] as const) {
      if (exact && key === "annualHealthPremium") continue;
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
    if (exact && key === "annualTaxableSpending") continue;
    if (scenario.household[key] !== undefined) scenario.household[key] = Math.round(scenario.household[key]);
  }
  if (!exact && scenario.homeOverrides?.annualPropertyBill !== undefined)
    scenario.homeOverrides.annualPropertyBill = Math.round(scenario.homeOverrides.annualPropertyBill);
  return scenario;
}

export function wageHash({ scenario, defaults, view, retired, exact }: WageDraft) {
  const hash = usScenarioHash(scenario);
  const extras = new URLSearchParams();
  if (exact) extras.set("exact", "1");
  if (defaults.length) extras.set("defaults", defaults.join(","));
  if (view) extras.set("topics", JSON.stringify(view));
  if (retired) extras.set("retired", String(retired));
  const full = extras.size ? `${hash}&${extras}` : hash;
  if (full.length > MAX_SCENARIO_HASH_LENGTH)
    throw new RangeError("This household exceeds the scenario link size limit.");
  return full;
}

/** The household as the editor opens it from a link or a device save. */
export function openedScenario(raw: UsScenario, exact = false): UsScenario {
  const rounded = wholeDollarScenario(raw, exact);
  try {
    return restoreUsScenario(rounded);
  } catch {
    // Rounding one amount can break its limit against another. Such a link still opens with its cents.
    return raw;
  }
}

/** Compare households as a link stores them, whatever the order of their entries. */
function linkText(value: unknown): string {
  return JSON.stringify(value, (_, part) =>
    part && typeof part === "object" && !Array.isArray(part)
      ? Object.fromEntries(Object.entries(part).sort(([a], [b]) => (a < b ? -1 : 1)))
      : part,
  );
}

/** Whether two of our links hold the same household and view. An edited one can list its entries in another order. */
export function sameLink(a: string, b: string) {
  const read = (hash: string) =>
    linkText(
      Array.from(new URLSearchParams(hash.slice(1)), ([key, text]) => [
        key,
        key === "draft" || key === "topics" ? JSON.parse(text) : text,
      ]),
    );
  return a === b || read(a) === read(b);
}

function refusal(error: unknown) {
  if (error instanceof RangeError) return "This household is too large for its link. Remove some entries.";
  // Rules between entries carry a readable message. The others describe the data's shape.
  const rule = error instanceof ZodError && error.issues.find(issue => issue.code === "custom")?.message;
  return rule
    ? `${rule.replace(/\.$/, "")}.`
    : "This entry does not fit the rest of the household, so its link would not open.";
}

/**
 * The one test before a household is accepted, saved or copied. All of it must be valid and its link must open as the
 * same household. Returns that household and its link, or throws the reason to show at the box.
 */
export function acceptDraft(edited: WageDraft, previous: UsScenario = edited.scenario) {
  const problem = newCareDaysProblem(edited.scenario, previous);
  if (problem) throw new Error(problem);
  try {
    const plain: UsScenario = JSON.parse(JSON.stringify(edited.scenario));
    const opened = openedScenario(restoreUsScenario(plain), true);
    const draft: WageDraft = { ...edited, scenario: linkText(opened) === linkText(plain) ? plain : opened };
    // Only extend a link when the old reader would lose precision.
    const amounts = [
      opened.homeOverrides?.annualPropertyBill,
      opened.household.annualTaxableSpending,
      ...opened.filingUnit.adults.map(a => a.annualHealthPremium),
    ];
    if (amounts.some(n => n !== undefined && !Number.isInteger(n))) draft.exact = true;
    else delete draft.exact;
    const hash = wageHash(draft);
    const params = new URLSearchParams(hash.slice(1));
    const read = supportedVersion(params, hash) ? readUsDraft(params) : null;
    const reopened = read && linkedDraft(read, hash);
    if (
      !reopened ||
      linkText({ ...reopened, scenario: openedScenario(reopened.scenario, reopened.exact) }) !== linkText(draft)
    )
      throw new TypeError("The link opens as another household");
    return { draft, hash };
  } catch (error) {
    throw new Error(refusal(error), { cause: error });
  }
}

/** A number that our ids don't reach was never one of ours. */
const retiredId = (n: unknown) =>
  Number.isInteger(n) && Number(n) > 0 && Number(n) < 1e6 ? { retired: Number(n) } : {};

export function linkedDraft(scenario: UsScenario, hash: string): WageDraft {
  const params = new URLSearchParams(hash.slice(1));
  if (!params.has("draft")) return startingDraft();
  const draft = {
    scenario,
    defaults: restoredDefaults(scenario.filingUnit, params.get("defaults")?.split(",").filter(Boolean) ?? []),
    ...(params.get("exact") === "1" && { exact: true as const }),
    ...retiredId(Number(params.get("retired"))),
  };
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
    const draft = {
      scenario,
      defaults: restoredDefaults(scenario.filingUnit, raw.defaults),
      ...(view.success && { view: view.data }),
      ...(raw.exact === true && { exact: true as const }),
      ...retiredId(raw.retired),
    };
    acceptDraft(draft);
    return draft;
  } catch {}
  return startingDraft();
}
