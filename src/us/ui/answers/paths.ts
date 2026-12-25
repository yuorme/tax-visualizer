import { z } from "zod";
import { scenarioSchema, type UsScenario } from "../../contracts/household.ts";

/**
 * A field names one answer by where the household keeps it, such as `filingUnit/dependents/dependent-2/age`. People and
 * rows appear under their permanent id, never their position, so a field can't move to somebody else.
 */
export type Field = string;
export type RowId = string;
export interface Tree {
  household: UsScenario;
  /** The ids of rows the household stores without one, by the field of their list and in the same order. */
  rows: Record<Field, RowId[]>;
}

/** The reason an entry can't count, shown beside its box. */
export class Refusal extends Error {}

export const at = (...keys: string[]): Field =>
  keys.map(key => key.replaceAll("~", "~0").replaceAll("/", "~1")).join("/");
const plainKey = (key: string) => (key.includes("~") ? key.replaceAll("~1", "/").replaceAll("~0", "~") : key);
export const keysOf = (field: Field) => field.split("/").map(plainKey);

type Box = Record<string, unknown>;
export const isBox = (value: unknown): value is Box =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const idOf = (item: unknown) => (isBox(item) ? (item.id ?? item.personId) : item);

type Inner = Partial<Record<"innerType" | "in" | "valueType" | "element", z.core.$ZodType>>;
type Definition = Inner & { options?: z.core.$ZodType[]; shape?: Record<string, z.core.$ZodType> };
const definition = (schema: z.core.$ZodType) => schema._zod.def as Definition;

function plain(schema: z.core.$ZodType): z.core.$ZodType[] {
  const { innerType, in: input, options } = definition(schema);
  if (options) return options.flatMap(plain);
  const wrapped = innerType ?? input;
  return wrapped ? plain(wrapped) : [schema];
}

/** What the contract accepts at a field. The limits on one answer come from here and nowhere else. */
const known = new Map<Field, z.core.$ZodType[]>();
function schemasAt(keys: readonly string[]) {
  const field = at(...keys);
  let found = known.get(field) ?? plain(scenarioSchema);
  if (known.has(field)) return found;
  for (const key of keys)
    found = found.flatMap(schema => {
      const { shape, valueType, element } = definition(schema);
      const child = shape ? (Object.hasOwn(shape, key) ? shape[key] : undefined) : (valueType ?? element);
      return child ? plain(child) : [];
    });
  known.set(field, found);
  return found;
}

export const accepts = (field: Field, value: unknown) =>
  schemasAt(keysOf(field)).some(schema => z.core.safeParse(schema, value).success);

const elementsAt = (keys: readonly string[]) =>
  schemasAt(keys).flatMap(schema => {
    const { element } = definition(schema);
    return element ? plain(element) : [];
  });
/** A list of people, such as the children on a certificate. Its fields ask whether one person is on it. */
export const listsPeople = (keys: readonly string[]) => elementsAt(keys).some(schema => schema instanceof z.ZodString);
export const holdsRows = (keys: readonly string[]) =>
  elementsAt(keys).some(schema => {
    const { shape } = definition(schema);
    return shape && !("id" in shape) && !("personId" in shape);
  });

const number = /^-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
const grouped = /^\d{1,3}(?:,\d{3})+(?:\.\d*)?$/;
/** The amounts the page rounds to whole dollars, both typed and from older links. */
const wholeDollars =
  /^(?:grossAnnualWages|annualHealthPremium|(?:traditional|roth)401kAnnual|annualQualifyingPension|netExpenses|annualTaxableSpending|homeValue|monthlyQualifyingRent|annualMortgageInterest|annualCharitableGifts|annualUnreimbursedMedical|annualPropertyBill)$/;
/** The page's age boxes stop here. Links have no such limit. */
const oldest = 120;

function reason(schema: z.core.$ZodType | undefined, value: unknown) {
  const issue = schema && z.core.safeParse(schema, value).error?.issues[0];
  if (issue?.code === "too_big") return `Enter ${issue.maximum} or less.`;
  if (issue?.code === "too_small") return `Enter ${issue.minimum} or more.`;
  if (issue?.code === "invalid_type" && issue.expected === "int") return "Enter a whole number.";
  if (issue?.code === "not_multiple_of") return "Enter dollars and cents.";
  return schema instanceof z.ZodNumber ? "Enter a number." : "Choose one of the answers.";
}

/** Read a box: blank is not answered, `yes` and `no` are answers, and `none` states that a list is empty. */
export function readText(field: Field, text: string): unknown {
  const keys = keysOf(field);
  const raw = text.trim();
  if (raw === "") return undefined;
  const key = keys.at(-1) ?? "";
  const schemas = listsPeople(keys.slice(0, -1)) ? [z.boolean()] : schemasAt(keys);
  const values: unknown[] = [];
  if (raw === "yes" || raw === "no") values.push(raw === "yes");
  if (raw === "none") values.push({}, []);
  const digits = key === "grossAnnualWages" && grouped.test(raw) ? raw.replaceAll(",", "") : raw;
  if (number.test(digits)) {
    const exact = Number(digits);
    const value = wholeDollars.test(key) ? Math.round(exact) : exact;
    if (!Number.isSafeInteger(Math.round(value))) throw new Refusal("Enter a smaller number.");
    if (value > oldest && (/^(?:age|ageAtCare)$/.test(key) || keys.includes("custodialYearEndAges")))
      throw new Refusal(`Enter ${oldest} or less.`);
    values.push(value);
  }
  values.push(raw);
  for (const value of values)
    for (const schema of schemas) if (z.core.safeParse(schema, value).success) return structuredClone(value);
  throw new Refusal(reason(schemas.find(schema => schema instanceof z.ZodNumber) ?? schemas[0], values[0]));
}

/** The text a box shows for a saved answer. */
export function showText(value: unknown) {
  if (value === undefined) return "";
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (typeof value === "object") return Object.keys(value ?? {}).length ? JSON.stringify(value) : "none";
  return String(value);
}

function indexIn(tree: Tree, list: unknown[], keys: readonly string[], key: string) {
  const rows = tree.rows[at(...keys)];
  return rows ? rows.indexOf(key) : list.findIndex(item => idOf(item) === key);
}

function child(tree: Tree, parent: unknown, keys: readonly string[], key: string) {
  if (Array.isArray(parent)) return parent[indexIn(tree, parent, keys, key)];
  return isBox(parent) && Object.hasOwn(parent, key) ? parent[key] : undefined;
}

function find(tree: Tree, keys: readonly string[]) {
  let value: unknown = tree.household;
  keys.forEach((key, i) => {
    value = child(tree, value, keys.slice(0, i), key);
  });
  return value;
}

export function get(tree: Tree, field: Field): unknown {
  const keys = keysOf(field);
  const list = keys.slice(0, -1);
  if (!listsPeople(list)) return find(tree, keys);
  const people = find(tree, list);
  return Array.isArray(people) ? people.includes(keys.at(-1)) : undefined;
}

function create(tree: Tree, keys: readonly string[]): Box | unknown[] {
  if (keys[0] === "homeOverrides" && keys.length === 1) return { home: tree.household.home, year: tree.household.year };
  if (keys.at(-1) === "dependentCare") return { persons: [] };
  return elementsAt(keys).length ? [] : {};
}

/** Write an answer, making the person, row or section that holds it if it's new. */
export function set(tree: Tree, field: Field, value: unknown) {
  if (value === undefined) return drop(tree, field);
  const keys = keysOf(field);
  let parent: unknown = tree.household;
  keys.slice(0, -1).forEach((key, i) => {
    const above = keys.slice(0, i);
    let next = child(tree, parent, above, key);
    if (typeof next !== "object" || next === null) {
      next = create(tree, keys.slice(0, i + 1));
      if (Array.isArray(parent)) {
        const list = at(...above);
        if (holdsRows(above)) tree.rows[list] = [...(tree.rows[list] ?? []), key];
        else (next as Box)[above.at(-1) === "persons" ? "personId" : "id"] = key;
        parent.push(next);
      } else (parent as Box)[key] = next;
    }
    parent = next;
  });
  const key = keys.at(-1) ?? "";
  if (!Array.isArray(parent)) (parent as Box)[key] = value;
  else {
    const place = parent.indexOf(key);
    if (value && place < 0) parent.push(key);
    if (!value && place >= 0) parent.splice(place, 1);
  }
}

const kept = new Set(["household", "filingUnit", "adults", "dependents"]);
function isEmpty(value: unknown, key: string) {
  if (Array.isArray(value)) return !value.length;
  if (!isBox(value)) return false;
  if (key === "homeOverrides") return Object.keys(value).every(name => name === "home" || name === "year");
  const left = Object.keys(value).length;
  return !left || (left === 1 && Array.isArray(value.persons) && !value.persons.length);
}

/** Every answer in the household by its field. A list of people has one for each person on it. */
export function fieldsIn({ household, rows }: Tree) {
  const found: Field[] = [];
  function visit(value: unknown, keys: string[]) {
    const field = at(...keys);
    const inner: [string, unknown][] = Array.isArray(value)
      ? value.flatMap((item, i) => (typeof item === "number" ? [] : [[rows[field]?.[i] ?? String(idOf(item)), item]]))
      : isBox(value)
        ? Object.entries(value)
        : [];
    if (!inner.length) found.push(field);
    for (const [key, item] of inner) visit(item, [...keys, key]);
  }
  visit(household, []);
  return found;
}

/**
 * Take an answer out. A section it leaves empty goes too, because an empty list or record is an answer of its own: "No
 * qualifying days" must be chosen, never left over. A list of people says No about everybody it leaves out, so without an
 * answer about one of them there is no list.
 */
export function drop(tree: Tree, field: Field) {
  const keys = keysOf(field);
  const above = keys.slice(0, -1);
  if (listsPeople(above)) return drop(tree, at(...above));
  const key = keys.at(-1) ?? "";
  const parent = find(tree, above);
  if (Array.isArray(parent)) {
    const place = indexIn(tree, parent, above, key);
    if (place < 0) return;
    parent.splice(place, 1);
    tree.rows[at(...above)]?.splice(place, 1);
  } else if (isBox(parent) && Object.hasOwn(parent, key)) delete parent[key];
  else return;
  // The last person leaves an empty list, which goes only with the rest of the care claim.
  const section = above.at(-1) === "persons" ? above.slice(0, -1) : above;
  const name = section.at(-1);
  if (name && !kept.has(name) && isEmpty(find(tree, section), name)) drop(tree, at(...section));
}

/** Match row ids to the household's rows, giving out new ones where a list is new or has changed as a whole. */
export function alignRows({ household, rows }: Tree, newRow: () => RowId) {
  const aligned: Tree["rows"] = {};
  function visit(value: unknown, keys: string[]) {
    if (Array.isArray(value)) {
      const list = at(...keys);
      const items = value.filter(isBox);
      if (items.length && items.every(item => idOf(item) === undefined))
        aligned[list] = new Set(rows[list]).size === items.length ? rows[list] : items.map(newRow);
      value.forEach((item, i) => {
        visit(item, [...keys, aligned[list]?.[i] ?? String(idOf(item))]);
      });
    } else if (isBox(value)) for (const [key, item] of Object.entries(value)) visit(item, [...keys, key]);
  }
  visit(household, []);
  return aligned;
}
