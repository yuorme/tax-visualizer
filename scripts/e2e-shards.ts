import { type SpawnSyncReturns, spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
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
  "tests/us/p826/editor.mjs",
  "tests/e2e/us/730/retirement-care.mjs",
  "tests/e2e/us/p12/pair-view.mjs",
] as const;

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

// Only these smoke, tooling and helper modules run outside the standalone feature shards.
// Exempt individual files so moving a spec into a helper directory cannot hide it.
const supportModules = new Set([
  "tests/e2e/after-tax.mjs",
  "tests/e2e/calculation-pending.mjs",
  "tests/e2e/carbon.mjs",
  "tests/e2e/chart-labels.mjs",
  "tests/e2e/check-inventory.mjs",
  "tests/e2e/childcare.mjs",
  "tests/e2e/compare-steps.mjs",
  "tests/e2e/compare.mjs",
  "tests/e2e/deductions.mjs",
  "tests/e2e/gis-allowance.mjs",
  "tests/e2e/helpers/edit-dc-care.mjs",
  "tests/e2e/history.mjs",
  "tests/e2e/layout.mjs",
  "tests/e2e/ledger-order.mjs",
  "tests/e2e/mb-family-benefit.mjs",
  "tests/e2e/page.mjs",
  "tests/e2e/pension-calculation.mjs",
  "tests/e2e/pension-splitting.mjs",
  "tests/e2e/portfolio.mjs",
  "tests/e2e/property-relief.mjs",
  "tests/e2e/public-pensions.mjs",
  "tests/e2e/qc-health-fund.mjs",
  "tests/e2e/qc-line-431.mjs",
  "tests/e2e/responsive.mjs",
  "tests/e2e/results-benchmark.mjs",
  "tests/e2e/results-profiles.mjs",
  "tests/e2e/retirement.mjs",
  "tests/e2e/rules.mjs",
  "tests/e2e/self-employment.mjs",
  "tests/e2e/senior-income.mjs",
  "tests/e2e/senior-supplements.mjs",
  "tests/e2e/smoke.mjs",
  "tests/e2e/tooltip-touch.mjs",
  "tests/e2e/topics.mjs",
  "tests/e2e/worker-pool.mjs",
]);

export function discoverCountryLinkFiles(cwd = process.cwd()): string[] {
  // Directory traversal includes dotfiles and hidden directories, unlike the old glob.
  return ["tests/us", "tests/e2e"]
    .flatMap(root =>
      readdirSync(join(cwd, root), { recursive: true, withFileTypes: true })
        .filter(entry => entry.isFile() && entry.name.endsWith(".mjs"))
        .map(entry => relative(cwd, join(entry.parentPath, entry.name)).split(sep).join("/")),
    )
    .filter(file => !supportModules.has(file))
    .sort();
}

export function assertCountryLinkInventory(cwd = process.cwd(), specs: readonly string[] = countryLinkSpecs) {
  const seen = new Set<string>();
  for (const spec of specs) {
    if (seen.has(spec)) throw new Error(`Duplicate country-link spec: ${spec}`);
    seen.add(spec);
  }
  const onDisk = new Set(discoverCountryLinkFiles(cwd));
  for (const spec of specs) {
    if (!onDisk.has(spec)) throw new Error(`Missing country-link spec on disk: ${spec}`);
  }
  const unassigned = [...onDisk].filter(file => !seen.has(file)).sort();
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
