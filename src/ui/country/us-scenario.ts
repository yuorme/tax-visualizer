import { scenarioSchema, type UsScenario } from "../../us/contracts/household.ts";
import { taxYearSchema } from "../../us/contracts/values.ts";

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
  return `#${params}`;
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
    const parsed = scenarioSchema.safeParse({ ...draft, country: "US", year: taxYearSchema.value });
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
