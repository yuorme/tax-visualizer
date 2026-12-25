import { z } from "zod";
import { supportedVersion } from "../../../ui/country/fragment.ts";
import { defaultUsScenario, readUsDraft, restoreUsScenario, usScenarioHash } from "../../../ui/country/us-scenario.ts";
import { retainKansasReceipt, type UsScenario } from "../../contracts/household.ts";
import { openedScenario } from "../wages/draft.ts";
import { care } from "./owners.ts";
import { at, drop, type Field, isBox } from "./paths.ts";

/** What a link carries: the accepted household, and the starting values nobody has typed. */
export interface Linked {
  household: UsScenario;
  assumed: Field[];
}

/** A new child's answers besides the age. */
export const startingChild = {
  monthsInHome: "12",
  relationship: "child",
  eligibleSsn: "yes",
  fullTimeStudent: "no",
  permanentlyDisabled: "no",
  eitcQualifyingChild: "no",
  childTaxCreditQualifyingChild: "no",
  otherDependentCreditEligible: "no",
};

/** Links name starting values as the first US pages did, by the person's position. Fields go by the person's id. */
function linkPlaces({ filingUnit }: UsScenario) {
  const places = new Map<string, Field>([
    ["home", "home"],
    ["filing", "filingUnit/filingStatus"],
    ["count", "filingUnit/dependents"],
    ["tenure", "tenure"],
  ]);
  filingUnit.adults.forEach(({ id }, i) => {
    for (const [name, key] of Object.entries({ wages: "grossAnnualWages", age: "age", ssn: "eligibleSsn" }))
      places.set(`${name}-${i + 1}`, `filingUnit/adults/${at(id)}/${key}`);
  });
  filingUnit.dependents.forEach(({ id }, i) => {
    places.set(`dependent-age-${i + 1}`, `filingUnit/dependents/${at(id)}/age`);
    for (const key of Object.keys(startingChild))
      places.set(`${key === "monthsInHome" ? "months" : key}-${i + 1}`, `filingUnit/dependents/${at(id)}/${key}`);
  });
  filingUnit.dependentCare?.persons.forEach(({ personId }, i) => {
    places.set(`care-age-${i + 1}`, `${care}/${at(personId)}/ageAtCare`);
  });
  return places;
}

/** The link to a household. The page adds its view only if the whole address still fits. */
export function linkOf({ household, assumed }: Linked) {
  const names = new Map(Array.from(linkPlaces(household), ([name, field]) => [field, name]));
  const defaults = assumed.map(field => names.get(field)).join(",");
  const hash = usScenarioHash(household) + (defaults && `&${new URLSearchParams({ defaults })}`);
  if (!supportedVersion(new URLSearchParams(hash.slice(1)), hash)) throw new RangeError("The link is too long");
  return hash;
}

/** The household as the page opens it: whole dollars, and answers from older links in the places the page now edits. */
function opened(raw: UsScenario) {
  const household = structuredClone(raw);
  const { filingUnit, homeOverrides } = household;
  const { adults } = filingUnit;
  retainKansasReceipt(household);
  const tree = { household, rows: {} };
  drop(tree, "homeOverrides/ksHomestead/federalEitcReceived");
  for (const place of ["pa1000", "nhHomesteadRelief"] as const) {
    if (homeOverrides?.[place]) Object.assign(household, { [place]: homeOverrides[place] });
    drop(tree, `homeOverrides/${place}`);
  }
  if (filingUnit.vtVeteran === false || adults.length === 1) {
    for (const adult of adults) adult.vtVeteran ??= filingUnit.vtVeteran;
    delete filingUnit.vtVeteran;
  }
  try {
    return openedScenario(restoreUsScenario(JSON.parse(JSON.stringify(household))));
  } catch {
    return openedScenario(raw);
  }
}

function linked(raw: UsScenario, names: readonly string[]): Linked {
  const household = opened(raw);
  const places = linkPlaces(household);
  return { household, assumed: names.flatMap(name => places.get(name) ?? []) };
}

export const firstVisit = () =>
  linked(defaultUsScenario(), ["home", "filing", "wages-1", "age-1", "ssn-1", "count", "tenure"]);

/** Undefined for an address without a readable US household. */
export function readLink(hash: string): Linked | undefined {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  if (params.getAll("country").join() !== "US" || !supportedVersion(params, hash)) return;
  const household = readUsDraft(params);
  if (household && !params.has("draft")) return firstVisit();
  // A link without the list treats every age it holds as typed.
  return household ? linked(household, params.get("defaults")?.split(",") ?? []) : undefined;
}

export const snapshotSchema = z.object({
  revision: z.string(),
  household: z.unknown().transform(restoreUsScenario),
  rows: z.record(z.string(), z.array(z.string())),
  bills: z.record(z.string(), z.number()),
  assumed: z.array(z.string()),
  nextId: z.number().int(),
});
const openGroup = z.object({
  text: z.record(z.string(), z.string()),
  touched: z.array(z.string()),
  /** Why the group doesn't count yet. Blank until the visitor leaves it. */
  error: z.string(),
});
export const draftsSchema = z.object({
  revision: z.string(),
  nextId: z.number().int(),
  open: z.record(z.string(), openGroup),
});
export type Snapshot = z.infer<typeof snapshotSchema>;
export type OpenGroup = z.infer<typeof openGroup>;
export type Drafts = z.infer<typeof draftsSchema>;

/** Damaged storage counts as nothing saved. */
export function readJson<T>(text: string | null | undefined, schema: z.ZodType<T>): T | undefined {
  try {
    return schema.parse(JSON.parse(text ?? "null"));
  } catch {
    return undefined;
  }
}

const names = z.array(z.string());
/** Earlier pages saved the household alone, or with the names of its starting values. */
export const earlierSave = z.unknown().transform(saved => {
  const defaults = isBox(saved) ? names.safeParse(saved.defaults).data : undefined;
  const raw = isBox(saved) && defaults ? saved.scenario : saved;
  // They could keep this owner's entry after a switch to renting.
  if (isBox(raw) && raw.tenure === "renter" && isBox(raw.household)) delete raw.household.annualMortgageInterest;
  return linked(restoreUsScenario(raw), defaults ?? []);
});
