import type { Evidence } from "../../contracts/values.ts";
import type { UsYearData } from "../../data/schema.ts";
import { decodeYearBytes } from "./decode.ts";

/** Verify the complete pack, including in-range references, before any calculation can use it. */
export async function restoreUsYear(encoded: string): Promise<UsYearData> {
  const separator = encoded.indexOf(".");
  const bytes = decodeYearBytes(encoded.slice(separator + 1));
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  if (btoa(String.fromCharCode(...hash)) !== encoded.slice(0, separator)) throw new Error("Damaged US year");
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  const { data, sources, notes } = await new Response(stream).json();

  // Source records are flat. The only nested value in an evidence record is its list of source IDs.
  for (const id of Object.keys(data.sources)) {
    const index = data.sources[id];
    if (!Number.isInteger(index) || !sources[index]) throw new Error("Invalid US source reference");
    data.sources[id] = { ...sources[index] };
  }
  function expand(value: unknown) {
    if (!value || typeof value !== "object" || value === data.sources) return;
    if (Array.isArray(value)) {
      for (const child of value) expand(child);
      return;
    }
    const record = value as Record<string, unknown>;
    for (const key in record) {
      const child = record[key];
      if (key === "evidence") {
        if (typeof child !== "number" || !Number.isInteger(child) || !notes[child])
          throw new Error("Invalid US evidence reference");
        const note: Evidence = notes[child];
        record[key] = { ...note, sources: note.sources.slice() };
      } else expand(child);
    }
  }
  expand(data);
  return data;
}
