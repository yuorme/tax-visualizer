import { type ChildProcess, execFile } from "node:child_process";
import { channel } from "node:diagnostics_channel";
import { globSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import type { Readable } from "node:stream";
import { finished } from "node:stream/promises";
import { run } from "node:test";
import { spec } from "node:test/reporters";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { type BuildResult, buildSync } from "esbuild";

// CI runs one job per name; .github/workflows/ci.yml and the `check` job's needs must list the same names.
export const shardNames = Array.from({ length: 9 }, (_, index) => `node-tests-${index + 1}`);
// These tests guard membership itself, including paths discovered from the filesystem.
const selectionGuards = new Set(["tests/check-scope.test.ts", "tests/test-shards.test.ts"]);

// Each test file's wall time in seconds, written by `npm run test:shard -- timings`. Only the ratios matter, so
// a refresh on any machine keeps the plan balanced. Files missing from it weigh the mean measured file, the
// expected cost of a file nobody has timed yet.
const timingsPath = new URL("./test-shard-timings.json", import.meta.url);

export function readTimings(path: string | URL = timingsPath): ReadonlyMap<string, number> {
  const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error(`Invalid test timings in ${path}: expected an object of file paths to seconds`);
  }
  const timings = Object.entries(parsed);
  for (const [file, seconds] of timings) {
    if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds <= 0)
      throw new Error(`Invalid test timing for ${file}: ${seconds}`);
  }
  return new Map(timings as [string, number][]);
}

function mean(values: readonly number[]) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 1;
}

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

// Assign the longest files first, each to the shard with the least measured time so far.
export function planShards(files: readonly string[], timings: ReadonlyMap<string, number> = readTimings()) {
  const shards = shardNames.map(name => ({ name, files: [] as string[], estimatedSeconds: 0 }));
  const unmeasured = mean([...timings.values()]);
  const estimate = (file: string) => timings.get(file) ?? unmeasured;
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

interface MeasureOptions {
  cwd?: string;
  output?: string | URL;
  concurrency?: number;
  write?: (path: string, data: string) => void;
  log?: (line: string) => void;
  now?: () => number;
  runFile?: (file: string, cwd: string, execArgv: string[]) => Readable;
}

const runFileTests = (file: string, cwd: string, execArgv: string[]) => run({ files: [file], cwd, execArgv });

// Time each file in its own run, as many at once as a shard runs. If every file passes, write the timings to a
// temporary file beside the output and rename it into place, so a failed write leaves the previous file intact.
export async function measureTimings(
  files: readonly string[],
  {
    cwd = process.cwd(),
    output = timingsPath,
    concurrency = Math.max(1, availableParallelism() - 1),
    write = writeFileSync,
    log = console.log,
    now = () => performance.now(),
    runFile = runFileTests,
  }: MeasureOptions = {},
) {
  if (!files.length) throw new Error("Timings not written. No test files were found.");
  const queue = files.toSorted();
  const timings: Record<string, number> = {};
  const failed: string[] = [];
  const unreported: string[] = [];
  // Resolve tsx from this script so files under any working directory load the same way.
  const execArgv = ["--import", import.meta.resolve("tsx")];
  const measure = async () => {
    for (let file = queue.shift(); file; file = queue.shift()) {
      const start = now();
      const stream = runFile(file, cwd, execArgv);
      // A file passes only when the file's own process reports a successful summary (it ran to the end) and the
      // run's overall summary is successful too. The runner reports an overall success for a file that exits early
      // with code 0, so the overall summary alone doesn't show that every test ran.
      let reported: boolean | undefined;
      let passed = false;
      stream.on("test:summary", (summary: { file?: string; success: boolean }) => {
        if (summary.file) reported = summary.success;
        else passed = summary.success;
      });
      await finished(stream.resume());
      if (passed && reported === undefined) unreported.push(file);
      else if (!reported || !passed) failed.push(file);
      // Tenths of a second, never zero, which readTimings rejects.
      timings[file] = Math.max(1, Math.round((now() - start) / 100)) / 10;
      log(`${timings[file].toFixed(1)}s ${file}`);
    }
  };
  await Promise.all(Array.from({ length: concurrency }, measure));
  const problems = [
    ...(failed.length ? [`Failing test files:\n${failed.sort().join("\n")}`] : []),
    ...unreported.sort().map(file => `${file} reported no test results; files must use node:test and run to the end`),
  ];
  if (problems.length) throw new Error(`Timings not written. ${problems.join("\n")}`);
  const sorted = Object.fromEntries(Object.entries(timings).sort(([a], [b]) => (a < b ? -1 : 1)));
  const destination = typeof output === "string" ? resolve(cwd, output) : fileURLToPath(output);
  // A private staging directory, so no other writer or planted link can share the temporary file.
  const staging = mkdtempSync(join(dirname(destination), `.${basename(destination)}-`));
  try {
    const temporary = join(staging, basename(destination));
    write(temporary, `${JSON.stringify(sorted, null, 2)}\n`);
    renameSync(temporary, destination);
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

// Publication, evidence/acceptance, mutation and loader/source tests always read the real files.
const snapshotExcluded = /^tests\/us\/(?:p10|p3|p3a|p589|p736|p956)\/|(?:publication|acceptance|evidence|mutation)/;
// Mixed files that alter cloned production columns or federal parameters also need a cold load.
const clonedData = new Set(
  `flat-wage-share salt-row-edge p4-pa/households p8b/core p8b/pilot p555/elections p624/resident-tax
   p628/credits p633/ohio p669-ne-ks-nm/care p669-northeast/care p683/schedule-h p703/north-dakota p771/senior-returns
   p781/premium p798/wyoming-refund p826/returns p849/returns p852/returns p870/returns p882/returns p887/property-bill
   p888/dc-renter p944/mo-earnings p961/local p962/mo-earnings-followups p974/levy p1017/housing
   p1050/ohio-local p1172/oregon-local p1202/colorado-local p1203/oregon-city`
    .split(/\s+/)
    .map(name => `tests/us/${name}.test.ts`),
);
export const canShareUsYear = (file: string) =>
  !snapshotExcluded.test(file) && !file.startsWith("tests/us/p414-") && !clonedData.has(file);

function relativeTestPath(base: string, target: string) {
  if (!target) return "";
  try {
    return relative(base, realpathSync(resolve(base, target)))
      .split(sep)
      .join("/");
  } catch {
    return relative(base, target).split(sep).join("/");
  }
}

// Parsing the US year takes every test process longer than most of the tests that use it. Load it once with the real
// loader, in a separate process that hands its memory back, and serve the reference over a live parent channel that
// only authorizes eligible test workers spawned by this run. Without a live parent reply, they load the files directly.
async function shareUsYear(files: readonly string[], cwd: string) {
  delete process.env.US_YEAR_SNAPSHOT;
  const eligible = new Set(files.filter(canShareUsYear));
  if (![...eligible].some(file => file.startsWith("tests/us/") || file.startsWith("tests/reference/us/"))) return;
  const base = realpathSync(cwd);
  let folder = "";
  let load: ChildProcess | undefined;
  let server: { env: string; close: () => void } | undefined;
  const children = new Set<ChildProcess>();
  const onChildProcess = (message: unknown) => {
    const child = (message as { process: ChildProcess }).process;
    children.add(child);
    child.once("exit", () => children.delete(child));
    child.once("error", () => children.delete(child));
  };
  const cleanUp = () => {
    channel("child_process").unsubscribe(onChildProcess);
    server?.close();
    load?.kill();
    if (folder) rmSync(folder, { recursive: true, force: true });
  };
  // Listen before creating anything, so that no signal can end the process in between.
  process.once("exit", cleanUp);
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
    process.once(signal, () => {
      cleanUp();
      process.kill(process.pid, signal);
    });
  }
  folder = mkdtempSync(join(tmpdir(), "tax-us-year-"));
  const script = fileURLToPath(new URL("./us/test-fixtures/year-snapshot.ts", import.meta.url));
  const loaded = promisify(execFile)(process.execPath, [script, join(folder, "year.v8")]);
  load = loaded.child;
  const start = performance.now();
  try {
    const reference = (await loaded).stdout;
    const { serveSnapshot } = await import("./snapshot-channel.ts");
    channel("child_process").subscribe(onChildProcess);
    server = serveSnapshot(folder, reference, (pid, argv1) => {
      for (const child of children) {
        if (child.pid !== pid || child.exitCode !== null || child.signalCode !== null) continue;
        const file = relativeTestPath(base, child.spawnargs?.at(-1) ?? "");
        return files.includes(file) && relativeTestPath(base, argv1) === file && eligible.has(file);
      }
      return false;
    });
    process.env.US_YEAR_SNAPSHOT = server.env;
    console.log(`Loaded the US test data in ${((performance.now() - start) / 1000).toFixed(1)}s`);
  } catch (error) {
    console.warn("Could not share the US test data. Each test file loads it.", error);
  }
}

if (import.meta.main) {
  const [name, scope = "shared", ...extra] = process.argv.slice(2);
  if (name === "timings" && process.argv.length === 3) {
    // Measure the repository's tests wherever this runs from, since the timings file sits beside this script.
    const root = fileURLToPath(new URL("..", import.meta.url));
    const files = discoverTests(root);
    await shareUsYear(files, root);
    await measureTimings(files, { cwd: root });
    process.exit();
  }
  if ((name !== "all" && !shardNames.includes(name)) || extra.length) {
    const shards = `all | ${shardNames.join(" | ")}`;
    throw new Error(`Usage: npm run test:shard -- <${shards}> [us | ca | shared], or npm run test:shard -- timings`);
  }
  const selected = discoverTests(process.cwd(), scope);
  const timings = readTimings();
  const shard = name === "all" ? undefined : planShards(selected, timings)[shardNames.indexOf(name)];
  const files = shard?.files ?? selected;
  for (const file of files) {
    if (!timings.has(file)) console.warn(`::warning file=${file}::Missing timing. Run npm run test:shard -- timings`);
  }
  const estimate = shard ? ` (${Math.round(shard.estimatedSeconds)}s of measured file time)` : "";
  console.log(`${scope}: ${files.length} test files in ${name}${estimate}`);
  if (files.length === 0) process.exit(0);
  // File summaries can omit imports. Time each isolated worker, including startup, as in measureTimings.
  if (shard) {
    channel("child_process").subscribe(message => {
      const child = (message as { process: ChildProcess }).process;
      const start = performance.now();
      child.once("exit", code => {
        const file = relative(process.cwd(), child.spawnargs.at(-1) ?? "");
        if (code === 0 && files.includes(file)) {
          console.log(`${((performance.now() - start) / 1000).toFixed(1)}s ${file}`);
        }
      });
    });
  }
  await shareUsYear(files, process.cwd());
  const stream = run({ files, execArgv: ["--import", "tsx"], concurrency: true });
  stream.on("test:summary", summary => {
    if (!summary.file && !summary.success) process.exitCode = 1;
  });
  stream.compose(spec).pipe(process.stdout);
}
