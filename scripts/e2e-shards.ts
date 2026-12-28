import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { uptime } from "node:os";
import { basename, dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// CI runs one job per name; .github/workflows/ci.yml and the `check` job's needs must list the same names.
export const e2eFeatureShardNames = [
  ...Array.from({ length: 6 }, (_, index) => `e2e-features-${index + 1}`),
  "e2e-desktop",
  "e2e-responsive",
];

const topicSpec = "tests/us/p9c/edit-topics.mjs";
const householdSpec = "tests/us/p9b/edit-household.mjs";
const recoverySpec = "tests/us/p1177/recover.mjs";
const topicWidths = [375, 430, 1280];
const topicThemes = ["light", "dark"];
const topicContexts = topicWidths.flatMap(width => topicThemes.map(colorScheme => ({ width, colorScheme })));

// Each viewport and theme gets a fresh browser context, so shards can run them separately. Direct and timing runs
// still exercise all six contexts.
export function topicContextsFor(args: string[]) {
  const [width, theme] = args;
  const contexts = topicContexts.filter(
    context =>
      (width === undefined || width === String(context.width)) &&
      (theme === undefined || theme === context.colorScheme),
  );
  if (!contexts.length || args.length > 2) {
    throw new Error(
      `Expected a topic width (${topicWidths.join(", ")}) and optional theme (${topicThemes.join(", ")})`,
    );
  }
  return contexts;
}

export function householdContextsFor(args: string[]) {
  const screenshotFlags = ["--screenshots", "--maine-screenshots", "--nh-screenshots"];
  return topicContextsFor(args.filter(arg => !screenshotFlags.includes(arg)));
}

const splitSpecs = new Map([
  [topicSpec, topicContextsFor],
  [householdSpec, householdContextsFor],
]);

// Canonical list of standalone country-link / US feature browser specs run by `npm run e2e:country-links`.
export const countryLinkSpecs = [
  "tests/us/p2/legacy-link.mjs",
  "tests/us/p9a/switch-country.mjs",
  householdSpec,
  topicSpec,
  "tests/us/p9d/select-region.mjs",
  "tests/us/p826/editor.mjs",
  "tests/us/p838/editor.mjs",
  "tests/us/p1153/replays.mjs",
  "tests/us/p1165/finish-boxes.mjs",
  "tests/us/p1165/random-edits.mjs",
  "tests/us/p1165/random-mouse.mjs",
  "tests/us/p1177/guard.mjs",
  "tests/us/p1177/random-lock.mjs",
  recoverySpec,
  "tests/us/p1218/load-us.mjs",
  "tests/us/p1266/oregon.mjs",
  "tests/e2e/us/730/retirement-care.mjs",
  "tests/e2e/us/p12/pair-view.mjs",
] as const;

// Per-command medians in seconds from 52120964622, 52115496831 and 52102647900.
// The initial Oregon replay timing is local until CI measurements are available.
// Refresh with `npm run e2e:country-links -- timings`.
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

// These tools launch a browser for a specific purpose outside the feature suite.
// Require evidence of that purpose as well as the path: a replacement spec is not a tool.
const browserTools = new Map([
  ["scripts/make-flags.mjs", "assets/flags/source"],
  ["scripts/preview.mjs", "headless: false"],
  ["scripts/us/pilot/benchmark.mjs", 'from "./parameters.ts"'],
  ["tests/e2e/compare.mjs", 'from "./compare-steps.mjs"'],
  ["tests/e2e/results-benchmark.mjs", 'from "./results-profiles.mjs"'],
  ["tests/e2e/smoke.mjs", "inventoryOnly ? null : await chromium"],
  ["tests/e2e/worker-pool.mjs", "newBrowserCDPSession()"],
]);

// Imported helpers and non-browser tools must not start their own Playwright sessions.
const supportModules = new Set([
  "tests/alberta-child-benefit-reference.ts",
  "tests/claimants-forms.ts",
  "tests/e2e/after-tax.mjs",
  "tests/e2e/calculation-pending.mjs",
  "tests/e2e/carbon.mjs",
  "tests/e2e/chart-labels.mjs",
  "tests/e2e/check-inventory.mjs",
  "tests/e2e/childcare.mjs",
  "tests/e2e/compare-steps.mjs",
  "tests/e2e/deductions.mjs",
  "tests/e2e/gis-allowance.mjs",
  "tests/e2e/helpers/edit-dc-care.mjs",
  "tests/e2e/helpers/finish-edits.mjs",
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
  "tests/e2e/results-profiles.mjs",
  "tests/e2e/retirement.mjs",
  "tests/e2e/rules.mjs",
  "tests/e2e/self-employment.mjs",
  "tests/e2e/senior-income.mjs",
  "tests/e2e/senior-supplements.mjs",
  "tests/e2e/tooltip-touch.mjs",
  "tests/e2e/topics.mjs",
  "tests/gis-reference.ts",
  "tests/golden/adapter.ts",
  "tests/golden/capture-legacy.mjs",
  "tests/golden/capture.ts",
  "tests/golden/generate-quebec-line-431.mjs",
  "tests/golden/scenarios.d.mts",
  "tests/golden/scenarios.mjs",
  "tests/golden/snapshot.d.mts",
  "tests/golden/snapshot.mjs",
  "tests/mb-family-forms.ts",
  "tests/nwt-child-benefit-form.ts",
  "tests/oas-reference.ts",
  "tests/qc-health-fund-form.ts",
  "tests/retirement-payroll-forms.ts",
  "tests/retirement-payroll-history-forms.ts",
  "tests/senior-credit-reference.ts",
  "tests/us-source-capture-guard.ts",
  "tests/us/filed-senior-state.ts",
  "tests/us/p1196/contract.ts",
  "tests/us/p1196/facts.ts",
  "tests/us/p1196/faults.ts",
  "tests/us/p1196/model.ts",
  "tests/us/p1196/page.ts",
  "tests/us/p1196/random.ts",
  "tests/us/p4-fed/parameters.ts",
  "tests/us/p4-fed/pilot-parameters.ts",
  "tests/us/p414-midwest/production.ts",
  "tests/us/p414-northeast/production.ts",
  "tests/us/p414-south-central/production.ts",
  "tests/us/p414-west/production.ts",
  "tests/us/p5/helpers.ts",
  "tests/us/p6a-mw/helpers.ts",
  "tests/us/p6a-ne/helpers.ts",
  "tests/us/p6a-sa/helpers.ts",
  "tests/us/p6a-sc/collector-alabama.ts",
  "tests/us/p6a-sc/helpers.ts",
  "tests/us/p6a-w/helpers.ts",
  "tests/us/p6a/examples/ar-agi-prorated.ts",
  "tests/us/p6a/examples/ky-fixed-standard.ts",
  "tests/us/p6a/examples/spouses.ts",
  "tests/us/p6a/helpers.ts",
  "tests/us/p6b/helpers.ts",
  "tests/us/p6c-mw/helpers.ts",
  "tests/us/p6c-ne/helpers.ts",
  "tests/us/p6c-sa/helpers.ts",
  "tests/us/p6c-sc/helpers.ts",
  "tests/us/p6c-w/helpers.ts",
  "tests/us/p6c/examples/midwest.ts",
  "tests/us/p6c/examples/south-atlantic.ts",
  "tests/us/p6c/helpers.ts",
  "tests/us/p734/digest.ts",
  "tests/us/p734/profiles.ts",
  "tests/us/p734/timing.ts",
  "tests/us/p8b/production.ts",
  "tests/us/p841/support.ts",
  "tests/us/salt-local-payment.ts",
  "tests/us/salt-return-credits.ts",
  "tests/us/salt-return-method.ts",
]);

// These are dependencies, generated output or separate checkouts, never source files.
const ignoredDirectories = new Set([
  ".git",
  ".claude/worktrees",
  "dist",
  ".preview",
  "coverage",
  "playwright-report",
  "test-results",
]);

function loadsBrowser(source: string) {
  // Some helpers document Playwright types and examples in comments.
  const code = source.replace(/^\s*(?:\/\/|\*).*$/gm, "");
  return /(?:from\s*|import\s*(?:\(\s*)?|require\(\s*)["'](?:@playwright\/test|playwright(?:-core)?)(?:\/|["'])|\b\.launch(?:PersistentContext)?\s*\(/.test(
    code,
  );
}

export function discoverCountryLinkFiles(cwd = process.cwd()): string[] {
  const files: string[] = [];
  function visit(dir: string) {
    for (const entry of readdirSync(join(cwd, dir), { withFileTypes: true })) {
      const file = dir ? `${dir}/${entry.name}` : entry.name;
      if (ignoredDirectories.has(file) || entry.name === "node_modules") continue;
      if (entry.isDirectory()) {
        visit(file);
        continue;
      }
      // Node accepts extensionless entry points, including names like .review-spec.
      const extension = extname(entry.name);
      if (extension && !/^\.[cm]?[jt]sx?$/i.test(extension)) continue;
      const tool = browserTools.get(file);
      if (tool || supportModules.has(file)) {
        const source = readFileSync(join(cwd, file), "utf8");
        if (
          !entry.isSymbolicLink() &&
          (tool ? source.includes(tool) && source.match(/\.launch\s*\(/g)?.length === 1 : !loadsBrowser(source))
        )
          continue;
        files.push(file);
        continue;
      }
      // Node unit tests, application sources and tools have their own runners. Browser tests
      // there still count if named as specs or if they load Playwright.
      if (
        (!extension && !file.startsWith("tests/")) ||
        /^(src|scripts|docs)\//.test(file) ||
        /^tests\/.*\.test\.ts$/.test(file)
      ) {
        if (
          !/(^|\/)(browser|e2e|playwright)\/|\.spec\./i.test(file) &&
          !loadsBrowser(readFileSync(join(cwd, file), "utf8"))
        )
          continue;
      }
      files.push(file);
    }
  }
  visit("");
  return files.sort();
}

export function assertCountryLinkInventory(cwd = process.cwd(), specs: readonly string[] = countryLinkSpecs) {
  const seen = new Set<string>();
  for (const spec of specs) {
    if (seen.has(spec)) throw new Error(`Duplicate country-link spec: ${spec}`);
    seen.add(spec);
  }
  const onDisk = new Set(discoverCountryLinkFiles(cwd));
  const realFiles = new Map<string, string>();
  for (const spec of specs) {
    if (!onDisk.has(spec)) throw new Error(`Missing country-link spec on disk: ${spec}`);
    const real = realpathSync(join(cwd, spec));
    const previous = realFiles.get(real);
    if (previous) throw new Error(`Country-link specs point to the same real file: ${previous} and ${spec}`);
    realFiles.set(real, spec);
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

// The same three runs give the medians for the smoke commands. Keep their original jobs and order.
const smoke = "tests/e2e/smoke.mjs";
const smokeParts = new Map([
  ["e2e-desktop", ["desktop"]],
  ["e2e-responsive", ["features", "responsive"]],
]);
const smokeSeconds = new Map([
  ["desktop", 235.4],
  ["features", 37.8],
  ["responsive", 170.2],
]);

function commandSeconds([spec, ...args]: string[], timings: ReadonlyMap<string, number>, fallback = 0) {
  if (spec === smoke) return smokeSeconds.get(args[1]) ?? fallback;
  const seconds = timings.get(spec);
  if (seconds === undefined) return fallback;
  const contexts = splitSpecs.get(spec);
  return contexts ? (seconds / topicContexts.length) * contexts(args).length : seconds;
}

function featureCommands(specs: readonly string[]) {
  return specs
    .toSorted()
    .flatMap(spec =>
      splitSpecs.has(spec)
        ? topicContexts.map(({ width, colorScheme }) => [spec, String(width), colorScheme])
        : [[spec]],
    );
}

// Reserve the smoke time first, then assign the longest remaining commands to the lightest jobs.
export function planE2eShards(
  specs: readonly string[] = countryLinkSpecs,
  timings: ReadonlyMap<string, number> = readE2eTimings(),
  shardNames: readonly string[] = e2eFeatureShardNames,
  withSmoke = false,
) {
  const unmeasured = mean([...timings.values()]);
  const estimate = (command: string[]) =>
    timings.get(command.join(" ")) ?? commandSeconds(command, timings, unmeasured);
  const shards = shardNames.map(name => {
    const reserved = withSmoke ? (smokeParts.get(name) ?? []) : [];
    const commands = reserved.map(part => [smoke, "--shard", part]);
    return { name, commands, estimatedSeconds: commands.reduce((sum, command) => sum + estimate(command), 0) };
  });
  const smokeCommands = shards.flatMap(shard => shard.commands);
  const commands = featureCommands(specs);
  commands.sort((a, b) => estimate(b) - estimate(a));
  for (const command of commands) {
    const lightest = shards.reduce((best, next) => (next.estimatedSeconds < best.estimatedSeconds ? next : best));
    lightest.commands.push(command);
    lightest.estimatedSeconds += estimate(command);
  }
  assertE2eShardCoverage(
    [...commands, ...smokeCommands].map(command => JSON.stringify(command)),
    shards.map(shard => shard.commands.map(command => JSON.stringify(command))),
  );
  return shards;
}

export function planBrowserJobs(scope: string) {
  if (!["us", "ca", "shared"].includes(scope)) throw new Error(`Invalid browser scope: ${scope}`);

  // Recovery already runs two viewports in parallel for most of a job. Give it a runner of its own.
  // Pair the remaining serial queues, keeping both responsive smoke commands together and in order.
  const [first, ...jobs] = e2eFeatureShardNames;
  const timings = readE2eTimings();
  const queues = planE2eShards(
    countryLinkSpecs.filter(spec => spec !== recoverySpec),
    timings,
    [...jobs, ...jobs.map(name => `${name}-second`)],
    scope !== "us",
  );
  return [
    {
      name: first,
      commands: [[recoverySpec]],
      splitAt: 1,
      estimatedSeconds: timings.get(recoverySpec) ?? mean([...timings.values()]),
    },
    ...jobs.map((name, index) => {
      const left = queues[index];
      const right = queues[index + jobs.length];
      return {
        name,
        commands: [...left.commands, ...right.commands],
        splitAt: left.commands.length,
        estimatedSeconds: Math.max(left.estimatedSeconds, right.estimatedSeconds),
      };
    }),
  ];
}

function remainingJobMs() {
  if (process.env.GITHUB_ACTIONS !== "true" || process.platform !== "linux") return Infinity;
  // The hosted runner starts one worker per job. Include checkout and setup in the default 360 minutes.
  const worker = spawnSync("ps", ["-C", "Runner.Worker", "-o", "etimes="], { encoding: "utf8" });
  // If the worker cannot be identified, the hosted VM's age is an upper bound.
  const elapsed = worker.status === 0 ? Math.max(...worker.stdout.trim().split(/\s+/).map(Number)) : uptime();
  // Reserve a minute for cleanup and reporting.
  return (359 * 60 - elapsed) * 1000;
}

interface SpecResult {
  status: number | null;
  error?: Error;
  timedOut?: boolean;
}

interface RunOptions {
  cwd?: string;
  log?: (line: string) => void;
  now?: () => number;
  jobMs?: number;
  splitAt?: number;
  runSpec?: (command: string[], cwd: string, timeoutMs: number) => SpecResult | Promise<SpecResult>;
}

interface MeasureE2eOptions extends RunOptions {
  output?: string | URL;
  write?: (path: string, data: string) => void;
}

// Playwright can launch browsers in their own process groups. Find those before stopping their parent.
function commandGroups(pid: number) {
  const groups = new Set([pid]);
  const ps = spawnSync("ps", ["-axo", "pid=,ppid=,pgid="], { encoding: "utf8" });
  if (ps.status !== 0) return groups;
  const rows = ps.stdout
    .trim()
    .split("\n")
    .map(line => line.trim().split(/\s+/).map(Number));
  const descendants = new Set([pid]);
  for (const parent of descendants) {
    for (const [child, ppid, group] of rows) {
      if (ppid !== parent) continue;
      descendants.add(child);
      if (child === group) groups.add(group);
    }
  }
  return groups;
}

export function runSpecProcess(command: string[], cwd: string, timeoutMs: number) {
  return new Promise<SpecResult>(resolve => {
    const child = spawn(process.execPath, command, { cwd, stdio: "inherit", detached: true });
    let cleanup: Promise<void> | undefined;
    const timer = setTimeout(() => {
      if (!child.pid) return;

      const groups = commandGroups(child.pid);
      function signalAll(signal: NodeJS.Signals) {
        for (const group of groups) {
          try {
            process.kill(-group, signal);
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
          }
        }
      }
      signalAll("SIGTERM");
      // A parent can exit politely while a child ignores SIGTERM. Always finish the sweep.
      cleanup = new Promise<void>(done => {
        setTimeout(() => {
          signalAll("SIGKILL");
          done();
        }, 1000);
      });
    }, timeoutMs);
    child.once("error", error => {
      clearTimeout(timer);
      resolve({ status: null, error });
    });
    child.once("exit", async status => {
      clearTimeout(timer);
      await cleanup;
      resolve({ status, timedOut: Boolean(cleanup) });
    });
  });
}

// Keep pre-#946 command budgets independent of scheduling estimates. Only these whole specs
// exceeded the 15-minute floor at 3x their previous measurements.
const timeoutWeights = new Map([
  [topicSpec, 1504.7],
  [householdSpec, 697.1],
  ["tests/us/p9d/select-region.mjs", 368.4],
  [recoverySpec, 441.6],
]);

export async function runE2eCommands(
  commands: string[][],
  {
    cwd = process.cwd(),
    log = console.log,
    now = () => performance.now(),
    runSpec = runSpecProcess,
    jobMs = remainingJobMs(),
    splitAt = commands.length,
  }: RunOptions = {},
) {
  const deadline = now() + jobMs;
  const timings: Record<string, number> = {};
  const failed: string[] = [];
  const runQueue = async (queue: string[][]) => {
    for (const command of queue) {
      const label = command.join(" ");
      const start = now();
      const seconds = commandSeconds(command, timeoutWeights);
      const timeoutMs = Math.min(Math.max(15 * 60_000, Math.round(seconds * 3000)), deadline - start);
      log(`Starting ${label}`);
      const result: SpecResult =
        timeoutMs > 0 ? await runSpec(command, cwd, timeoutMs) : { status: null, timedOut: true };
      if (result.error) log(result.error.message);
      const outcome = result.timedOut ? `${label} (timed out)` : label;
      if (result.timedOut || result.error || result.status !== 0) failed.push(outcome);
      timings[label] = Math.max(1, Math.round((now() - start) / 100)) / 10;
      log(`${timings[label].toFixed(1)}s ${outcome}`);
    }
  };
  await Promise.all([runQueue(commands.slice(0, splitAt)), runQueue(commands.slice(splitAt))]);
  if (failed.length) throw new Error(`Failing e2e specs:\n${failed.join("\n")}`);
  return timings;
}

export async function measureE2eTimings(
  specs: readonly string[] = countryLinkSpecs,
  { output = timingsPath, write = writeFileSync, ...options }: MeasureE2eOptions = {},
) {
  if (!specs.length) throw new Error("Timings not written. No e2e specs were found.");
  let timings: Record<string, number>;
  try {
    timings = await runE2eCommands(featureCommands(specs), options);
  } catch (error) {
    throw new Error(`Timings not written. ${error instanceof Error ? error.message : error}`);
  }
  const sorted = Object.fromEntries(Object.entries(timings).sort(([a], [b]) => (a < b ? -1 : 1)));
  const destination =
    typeof output === "string" ? resolve(options.cwd ?? process.cwd(), output) : fileURLToPath(output);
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
  const root = fileURLToPath(new URL("..", import.meta.url));
  assertCountryLinkInventory(root);
  if (arg === "timings" && extra.length === 0) {
    await measureE2eTimings(countryLinkSpecs, { cwd: root });
    process.exit(0);
  }
  const plan = planBrowserJobs(extra[0] ?? "us");
  const shard = plan.find(job => job.name === arg);
  const all = arg === "all" && extra.length === 0;
  if (extra.length > 1 || (!all && !shard && arg !== "--plan")) {
    throw new Error("Usage: npm run e2e:country-links [-- all | timings | <job | --plan> [us | ca | shared]]");
  }
  if (arg === "--plan") {
    console.log(JSON.stringify(plan, null, 2));
    process.exit(0);
  }
  const commands = shard ? shard.commands : countryLinkSpecs.map(spec => [spec]);
  const estimate =
    shard && "estimatedSeconds" in shard ? ` (${Math.round(shard.estimatedSeconds)}s of measured spec time)` : "";
  console.log(`e2e:country-links: running ${commands.length} commands in ${arg}${estimate}`);
  await runE2eCommands(commands, {
    cwd: root,
    splitAt: process.env.GITHUB_ACTIONS === "true" ? shard?.splitAt : undefined,
  });
}
