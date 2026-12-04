export const MAX_SCENARIO_HASH_LENGTH = 50_000;

export function supportedVersion(params: URLSearchParams, hash: string) {
  return params.get("s") === "1" && params.getAll("s").length === 1 && hash.length <= MAX_SCENARIO_HASH_LENGTH;
}
