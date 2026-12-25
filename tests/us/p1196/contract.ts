import type { z } from "zod";
import { scenarioSchema } from "../../../src/us/contracts/household.ts";

/** The household's own schema, read without any help from the store. */
type Schema = z.core.$ZodType;
interface Definition {
  type: string;
  innerType?: Schema;
  in?: Schema;
  valueType?: Schema;
  element?: Schema;
  options?: Schema[];
  shape?: Record<string, Schema>;
  entries?: Record<string, string | number>;
  values?: unknown[];
}
const definition = (schema: Schema) => schema._zod.def as unknown as Definition;

/** Every place that holds one answer. `@` is a person's id in a record or list, and `#` a row or an amount in a list. */
export const leaves = new Map<string, Schema[]>();
const identities = new Set(["id", "personId"]);
function visit(schema: Schema, path: string[]) {
  const { type, innerType, in: input, valueType, element, options, shape } = definition(schema);
  const wrapped = innerType ?? input;
  if (options) for (const option of options) visit(option, path);
  else if (wrapped) visit(wrapped, path);
  else if (shape) for (const [key, value] of Object.entries(shape)) visit(value, [...path, key]);
  else if (valueType) visit(valueType, [...path, "@"]);
  else if (element) {
    const { type: inside, shape: row } = definition(element);
    const isPerson = inside === "string" || Object.keys(row ?? {}).some(key => identities.has(key));
    visit(element, [...path, isPerson || inside === "pipe" ? "@" : "#"]);
  } else {
    const place = path.join("/");
    leaves.set(place, [...(leaves.get(place) ?? []), ...(type === "undefined" ? [] : [schema])]);
  }
}
visit(scenarioSchema, []);

export const accepts = (place: string, value: unknown) =>
  (leaves.get(place) ?? []).some(schema => (schema as z.ZodType).safeParse(value).success);

/** A few things to type for an answer, from what the contract says it can be. */
export function samples(place: string): string[] {
  const texts = (leaves.get(place) ?? []).flatMap(schema => {
    const { type, entries, values } = definition(schema);
    if (type === "boolean") return ["yes", "no"];
    if (entries) return Object.values(entries).map(String);
    if (values) return values.map(value => (value === true ? "yes" : value === false ? "no" : String(value)));
    return [];
  });
  if (texts.length) return texts;
  const fits = (n: number) => accepts(place, n);
  if (!fits(13)) return ["1", "2", "5", "12"].filter(text => fits(Number(text)));
  return fits(400) ? ["500", "2300", "3300"] : ["4", "100"];
}
