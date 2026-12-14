import { type SpawnSyncReturns, spawnSync } from "node:child_process";
import { globSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

// CI runs one job per name; .github/workflows/ci.yml and the `check` job's needs must list the same names.
export const e2eFeatureShardNames = ["e2e-features-1", "e2e-features-2", "e2e-features-3"] as const;

// Canonical list of standalone country-link / US feature browser specs run by `npm run e2e:country-links`.
export const countryLinkSpecs = [
  "tests/us/p2/legacy-link.mjs",
  "tests/us/p9a/switch-country.mjs",
  "tests/us/p9b/edit-household.mjs",
  "tests/us/p9c/edit-topics.mjs",
  "tests/us/p9d/select-region.mjs",
  "tests/e2e/us/730/retirement-care.mjs",
  "tests/e2e/us/p12/pair-view.mjs",
] as const;

// Non-entry helper modules under tests/us/ or tests/e2e/us/ that are imported by specs above rather than run directly.
export const countryLinkHelpers = new Set<string>(["tests/us/p733/edit-dc-care.mjs"]);

// Each spec's measured wall time in seconds (initially seeded from CI medians; refreshed by
// `npm run e2e:country-links -- timings`). Only the ratios matter; unmeasured specs weigh the mean measured spec.
const timingsPath = new URL("./e2e-shard-timings.json", import.meta.url);

export function readE2eTimings(path: string | URL = timingsPath): ReadonlyMap<string, number> {
  const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error(`Invalid e2e timings in ${path}: expected an object of spec paths to seconds`);
  }
  const timings = Object.entries(parsed);
  for (const [spec, seconds] of timings) {
    if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds <= 0) {
      throw new Error(`Invalid e2e timing for ${spec}: ${seconds}`);
    }
  }
  return new Map(timings as [string, number][]);
}

function mean(values: readonly number[]) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 1;
}

export function discoverCountryLinkFiles(cwd = process.cwd()): string[] {
  const files = globSync(["tests/us/**/*.mjs", "tests/e2e/us/**/*.mjs"], { cwd, exclude: ["**/node_modules"] }).map(
    file => file.split(sep).join("/"),
  );
  return files.toSorted();
}

export function assertCountryLinkInventory(
  cwd = process.cwd(),
  specs: readonly string[] = countryLinkSpecs,
  helpers: ReadonlySet<string> = countryLinkHelpers,
) {
  const seen = new Set<string>();
  for (const spec of specs) {
    if (seen.has(spec)) throw new Error(`Duplicate country-link spec: ${spec}`);
    if (helpers.has(spec)) throw new Error(`Spec is also listed as a helper: ${spec}`);
    seen.add(spec);
  }
  const onDisk = new Set(discoverCountryLinkFiles(cwd));
  for (const spec of specs) {
    if (!onDisk.has(spec)) throw new Error(`Missing country-link spec on disk: ${spec}`);
  }
  for (const helper of helpers) {
    if (!onDisk.has(helper)) throw new Error(`Missing country-link helper on disk: ${helper}`);
  }
  const unassigned = [...onDisk].filter(file => !seen.has(file) && !helpers.has(file)).sort();
  if (unassigned.length > 0) {
    throw new Error(`Unregistered US e2e spec files:\n${unassigned.join("\n")}`);
  }
}

export function assertE2eShardCoverage(specs: readonly string[], shards: readonly (readonly string[])[]) {
  const remaining = new Set<string>();
  for (const spec of specs) {
    if (remaining.has(spec)) throw new Error(`Duplicate country-link spec: ${spec}`);
    remaining.add(spec);
  }
  for (const shard of shards) {
    if (shard.length === 0 && specs.length >= shards.length) throw new Error("Empty e2e feature shard");
    for (const spec of shard) {
      if (!remaining.delete(spec)) throw new Error(`Unexpected or duplicate e2e spec: ${spec}`);
    }
  }
  if (remaining.size > 0) {
    throw new Error(`Unassigned e2e specs:\n${[...remaining].sort().join("\n")}`);
  }
}

// Assign the longest specs first, each to the shard with the least measured time so far.
export function planE2eShards(
  specs: readonly string[] = countryLinkSpecs,
  timings: ReadonlyMap<string, number> = readE2eTimings(),
  shardNames: readonly string[] = e2eFeatureShardNames,
) {
  const shards = shardNames.map(name => ({ name, specs: [] as string[], estimatedSeconds: 0 }));
  const unmeasured = mean([...timings.values()]);
  const estimate = (spec: string) => timings.get(spec) ?? unmeasured;
  const longestFirst = specs.toSorted().sort((a, b) => estimate(b) - estimate(a));
  for (const spec of longestFirst) {
    const lightest = shards.reduce((best, next) => (next.estimatedSeconds < best.estimatedSeconds ? next : best));
    lightest.specs.push(spec);
    lightest.estimatedSeconds += estimate(spec);
  }
  assertE2eShardCoverage(
    specs,
    shards.map(shard => shard.specs),
  );
  return shards;
}

interface MeasureE2eOptions {
  cwd?: string;
  output?: string | URL;
  write?: (path: string, data: string) => void;
  log?: (line: string) => void;
  now?: () => number;
  runSpec?: (spec: string, cwd: string) => Pick<SpawnSyncReturns<string>, "status" | "error">;
}

const runSpecProcess = (spec: string, cwd: string) =>
  spawnSync(process.execPath, [spec], { cwd, stdio: "inherit", encoding: "utf8" });

export function measureE2eTimings(
  specs: readonly string[] = countryLinkSpecs,
  {
    cwd = process.cwd(),
    output = timingsPath,
    write = writeFileSync,
    log = console.log,
    now = () => performance.now(),
    runSpec = runSpecProcess,
  }: MeasureE2eOptions = {},
) {
  if (!specs.length) throw new Error("Timings not written. No e2e specs were found.");
  const timings: Record<string, number> = {};
  const failed: string[] = [];
  for (const spec of specs.toSorted()) {
    const start = now();
    const result = runSpec(spec, cwd);
    if (result.error || result.status !== 0) failed.push(spec);
    timings[spec] = Math.max(1, Math.round((now() - start) / 100)) / 10;
    log(`${timings[spec].toFixed(1)}s ${spec}`);
  }
  if (failed.length) throw new Error(`Timings not written. Failing e2e specs:\n${failed.sort().join("\n")}`);
  const sorted = Object.fromEntries(Object.entries(timings).sort(([a], [b]) => (a < b ? -1 : 1)));
  const destination = typeof output === "string" ? resolve(cwd, output) : fileURLToPath(output);
  const staging = mkdtempSync(join(dirname(destination), `.${basename(destination)}-`));
  try {
    const temporary = join(staging, basename(destination));
    write(temporary, `${JSON.stringify(sorted, null, 2)}\n`);
    renameSync(temporary, destination);
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  const [arg = "all", ...extra] = process.argv.slice(2);
  if (arg === "timings" && extra.length === 0) {
    const root = fileURLToPath(new URL("..", import.meta.url));
    assertCountryLinkInventory(root);
    measureE2eTimings(countryLinkSpecs, { cwd: root });
    process.exit(0);
  }
  if (arg === "--plan" && extra.length === 0) {
    const root = fileURLToPath(new URL("..", import.meta.url));
    assertCountryLinkInventory(root);
    console.log(JSON.stringify(planE2eShards(), null, 2));
    process.exit(0);
  }
  const validShards: readonly string[] = e2eFeatureShardNames;
  if ((arg !== "all" && !validShards.includes(arg)) || extra.length > 0) {
    const shards = `all | ${e2eFeatureShardNames.join(" | ")}`;
    throw new Error(`Usage: npm run e2e:country-links [-- <${shards}> | --plan | timings]`);
  }
  const root = fileURLToPath(new URL("..", import.meta.url));
  assertCountryLinkInventory(root);
  const plan = planE2eShards();
  const shard = arg === "all" ? undefined : plan[validShards.indexOf(arg)];
  const specs = shard ? shard.specs : [...countryLinkSpecs];
  const estimate = shard ? ` (${Math.round(shard.estimatedSeconds)}s of measured spec time)` : "";
  console.log(`e2e:country-links: running ${specs.length} specs in ${arg}${estimate}`);
  for (const spec of specs) {
    const result = spawnSync(process.execPath, [spec], { cwd: root, stdio: "inherit" });
    if (result.error) throw result.error;
    if (result.status !== 0) process.exit(result.status ?? 1);
  }
}
