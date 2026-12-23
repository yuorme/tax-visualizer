import { parseScenario, type UsScenario } from "../../us/contracts/household.ts";
import { taxYearSchema } from "../../us/contracts/values.ts";
import { MAX_SCENARIO_HASH_LENGTH } from "./fragment.ts";

/** Starting editor inputs. Empty household entries let the engine resolve the home's defaults. */
export function defaultUsScenario(): UsScenario {
  return {
    country: "US",
    year: taxYearSchema.value,
    home: "US-CA",
    residenceAndWork: "full-year-same-jurisdiction",
    employment: "ordinary-covered-private-sector",
    filingUnit: {
      filingStatus: "single",
      eligibleForFilingStatus: true,
      adults: [{ id: "adult-1", age: 35, eligibleSsn: true, grossAnnualWages: 0 }],
      dependents: [],
    },
    tenure: "owner",
    household: {},
  };
}

export function usScenarioHash(scenario: UsScenario): string {
  const { country, year, ...draft } = scenario;
  const params = new URLSearchParams({ s: "1", country, year: String(year), draft: JSON.stringify(draft) });
  const hash = `#${params}`;
  if (hash.length > MAX_SCENARIO_HASH_LENGTH) throw new RangeError("US scenario exceeds the fragment size limit");
  return hash;
}

/** A device draft or incoming link must still fit after canonical percent encoding. */
export function restoreUsScenario(input: unknown): UsScenario {
  // Remove with the #1113 editor controls. Reject these engine-only facts in
  // links and device saves before parseScenario can prune an orphaned share.
  const raw = input as Partial<UsScenario> | null;
  if (
    raw?.meComparisonPropertyBill !== undefined ||
    raw?.ilComparisonPropertyBill !== undefined ||
    raw?.filingUnit?.meEligiblePropertyTax !== undefined ||
    raw?.filingUnit?.ilEligiblePropertyTax !== undefined
  )
    throw new TypeError("This editor cannot restore Maine or Illinois qualifying property payments");
  const scenario = parseScenario(input);
  // Remove when #928 adds the rental question. Neither links nor device drafts may supply a hidden answer.
  if (scenario.filingUnit.dcRental) throw new TypeError("This editor cannot restore DC rental answers");
  usScenarioHash(scenario);
  return scenario;
}

/** The envelope owns country and year. P3 validates the whole household, including home-only overrides. */
export function readUsDraft(params: URLSearchParams): UsScenario | null {
  const drafts = params.getAll("draft");
  if (params.getAll("year").length !== 1 || params.get("year") !== String(taxYearSchema.value) || drafts.length > 1)
    return null;
  if (!drafts.length) return defaultUsScenario();
  try {
    const draft: unknown = JSON.parse(drafts[0]);
    if (!draft || typeof draft !== "object" || Array.isArray(draft) || "country" in draft || "year" in draft)
      return null;
    return restoreUsScenario({ ...draft, country: "US", year: taxYearSchema.value });
  } catch {
    return null;
  }
}
