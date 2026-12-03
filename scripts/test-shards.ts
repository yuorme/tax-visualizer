import { globSync } from "node:fs";
import { resolve, sep } from "node:path";
import { run } from "node:test";
import { spec } from "node:test/reporters";
import { type BuildResult, buildSync } from "esbuild";

const shardNames = ["node-tests-1", "node-tests-2", "node-tests-3"];
// These tests guard membership itself, including paths discovered from the filesystem.
const selectionGuards = new Set(["tests/check-scope.test.ts", "tests/test-shards.test.ts"]);

// Rounded file durations from the Node 26 baseline in #383. Small and new files use one second.
const measuredSeconds = new Map([
  ["tests/check-scope.test.ts", 52],
  ["tests/gis-pension-history.test.ts", 60],
  ["tests/golden-features.test.ts", 73],
  ["tests/golden.test.ts", 8],
  ["tests/invariants.test.ts", 121],
  ["tests/notes.test.ts", 5],
  ["tests/pension-splitting.test.ts", 18],
  ["tests/qc-health-fund.test.ts", 10],
  ["tests/qc-living-alone.test.ts", 5],
  ["tests/qc-provincial-net-income.test.ts", 4],
  ["tests/quebec-pension-search.test.ts", 61],
  ["tests/senior-credits-history.test.ts", 45],
  ["tests/worktree-cleanup.test.ts", 11],
]);

export function discoverTests(cwd = process.cwd(), scope = "shared") {
  const files = globSync("tests/**/*.test.ts", { cwd, exclude: ["**/node_modules"] }).map(file =>
    file.split(sep).join("/"),
  );
  if (scope === "shared") return files;
  if (scope !== "us" && scope !== "ca") throw new Error(`Unknown Node test scope: ${scope}`);
  const alwaysSelected = (file: string) =>
    selectionGuards.has(file) || file.startsWith("tests/us/") === (scope === "us");
  const other = files.filter(file => !alwaysSelected(file));
  if (!other.length) return files;

  // Keep each country's own tests. Include tests from the other tree when their runtime imports reach this
  // country's code, data or fixtures, including through helpers. Inspect the input graph before tree shaking.
  const countryInput = scope === "us" ? /^(?:src|data|tests|scripts)\/us\// : /^(?:src|data|tests)\/(?!us\/)/;
  let graph: BuildResult<{ metafile: true }>;
  try {
    graph = buildSync({
      absWorkingDir: resolve(cwd),
      entryPoints: other,
      bundle: true,
      splitting: true,
      packages: "external",
      platform: "node",
      format: "esm",
      outdir: "out",
      write: false,
      metafile: true,
      logLevel: "silent",
      // esbuild omits these edges from its metafile. Surface them with their importing filenames.
      logOverride: {
        "unsupported-dynamic-import": "warning",
        "unsupported-require-call": "warning",
        "indirect-require": "warning",
        "ignored-dynamic-import": "warning",
        "empty-glob": "warning",
      },
    });
  } catch (error) {
    console.warn("Could not build the test import graph. Selecting all Node tests.", error);
    return files;
  }
  const { metafile, warnings } = graph;
  const uncertain = new Set(warnings.map(warning => warning.location?.file));
  if (uncertain.has(undefined)) return files;
  return files.filter(entry => {
    if (alwaysSelected(entry)) return true;
    const reachable = new Set([entry]);
    // Set iteration visits newly added modules once, including in cyclic graphs.
    for (const file of reachable) {
      if (countryInput.test(file) || uncertain.has(file)) return true;
      for (const dep of metafile.inputs[file].imports) {
        // External packages are outside the repo. External local paths can represent computed import globs.
        if (dep.external && /^(?:\.{1,2}\/|\/|file:|#)/.test(dep.path)) return true;
        if (!dep.external) reachable.add(dep.path);
      }
    }
    return false;
  });
}

export function assertShardCoverage(files: readonly string[], shards: readonly (readonly string[])[]) {
  const remaining = new Set(files);
  for (const shard of shards) {
    if (shard.length === 0 && files.length >= shards.length) throw new Error("Empty Node test shard");
    for (const file of shard) {
      if (!remaining.delete(file)) throw new Error(`Unexpected or duplicate Node test file: ${file}`);
    }
  }
  if (remaining.size > 0) throw new Error(`Unassigned Node test files:\n${[...remaining].sort().join("\n")}`);
}

export function planShards(files: readonly string[]) {
  const shards = shardNames.map(name => ({ name, files: [] as string[], estimatedSeconds: 0 }));
  const estimate = (file: string) => measuredSeconds.get(file) ?? 1;
  const longestFirst = files.toSorted().sort((a, b) => estimate(b) - estimate(a));
  for (const file of longestFirst) {
    const lightest = shards.reduce((best, next) => (next.estimatedSeconds < best.estimatedSeconds ? next : best));
    lightest.files.push(file);
    lightest.estimatedSeconds += estimate(file);
  }
  assertShardCoverage(
    files,
    shards.map(shard => shard.files),
  );
  return shards;
}

if (import.meta.main) {
  const [name, scope = "shared", ...extra] = process.argv.slice(2);
  if ((name !== "all" && !shardNames.includes(name)) || extra.length) {
    throw new Error(`Usage: npm run test:shard -- <all | ${shardNames.join(" | ")}> [us | ca | shared]`);
  }
  const selected = discoverTests(process.cwd(), scope);
  const files = name === "all" ? selected : planShards(selected)[shardNames.indexOf(name)].files;
  console.log(`${scope}: ${files.length} test files in ${name}`);
  if (files.length === 0) process.exit(0);
  const stream = run({ files, execArgv: ["--import", "tsx"], concurrency: true });
  stream.on("test:summary", summary => {
    if (!summary.file && !summary.success) process.exitCode = 1;
  });
  stream.compose(spec).pipe(process.stdout);
}
