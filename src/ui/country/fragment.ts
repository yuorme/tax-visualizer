export const MAX_SCENARIO_HASH_LENGTH = 50_000;

export function supportedVersion(params: URLSearchParams, hash: string) {
  return params.get("s") === "1" && params.getAll("s").length === 1 && hash.length <= MAX_SCENARIO_HASH_LENGTH;
}

/**
 * The US household entries of a link, still unchecked: `draft` is missing when the link only names the country and year.
 * Null means the link can't hold a US household. This needs no US rules, so the page can tell before it loads them.
 */
export function readUsEntries(params: URLSearchParams, usYear: number): { draft?: object } | null {
  const drafts = params.getAll("draft");
  if (params.getAll("year").length !== 1 || params.get("year") !== String(usYear) || drafts.length > 1) return null;
  if (!drafts.length) return {};
  try {
    const draft: unknown = JSON.parse(drafts[0]);
    if (!draft || typeof draft !== "object" || Array.isArray(draft) || "country" in draft || "year" in draft)
      return null;
    return { draft };
  } catch {
    return null;
  }
}
