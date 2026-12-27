import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import vm from "node:vm";

import { parse } from "yaml";
import {
  assertCountryLinkInventory,
  assertE2eShardCoverage,
  countryLinkSpecs,
  discoverCountryLinkFiles,
  e2eFeatureShardNames,
  householdContextsFor,
  measureE2eTimings,
  planBrowserJobs,
  planE2eShards,
  readE2eTimings,
  runE2eCommands,
  runSpecProcess,
  topicContextsFor,
} from "../scripts/e2e-shards.ts";
import { shardNames } from "../scripts/test-shards.ts";

// Preserve the pre-split suite even if a file, its registration and timing are all deleted.
test("the original standalone browser specs remain in the disk inventory", () => {
  const files = discoverCountryLinkFiles();
  for (const required of [
    "tests/us/p2/legacy-link.mjs",
    "tests/us/p9a/switch-country.mjs",
    "tests/us/p9b/edit-household.mjs",
    "tests/us/p9c/edit-topics.mjs",
    "tests/us/p9d/select-region.mjs",
    "tests/us/p826/editor.mjs",
    "tests/us/p838/editor.mjs",
    "tests/us/p1153/replays.mjs",
    "tests/us/p1165/finish-boxes.mjs",
    "tests/us/p1165/random-edits.mjs",
    "tests/us/p1165/random-mouse.mjs",
    "tests/us/p1177/guard.mjs",
    "tests/us/p1177/random-lock.mjs",
    "tests/us/p1177/recover.mjs",
    "tests/us/p1218/load-us.mjs",
    "tests/e2e/us/730/retirement-care.mjs",
    "tests/e2e/us/p12/pair-view.mjs",
  ])
    assert.ok(files.includes(required), `Missing required browser spec: ${required}`);
});

const topicSpec = "tests/us/p9c/edit-topics.mjs";
const householdSpec = "tests/us/p9b/edit-household.mjs";

// Expand the original standalone invocation independently of the scheduler and its timing data.
function expectedCommands(files: readonly string[]) {
  return files
    .flatMap(file =>
      file === topicSpec || file === householdSpec
        ? ["375", "430", "1280"].flatMap(width => ["light", "dark"].map(theme => [file, width, theme]))
        : [[file]],
    )
    .sort();
}

test("every standalone spec, editor width and theme is registered and assigned to exactly one shard", () => {
  assertCountryLinkInventory();
  const plan = planE2eShards();
  assert.deepEqual(
    plan.map(shard => shard.name),
    [...e2eFeatureShardNames],
  );
  const assigned = plan.flatMap(shard => shard.commands).sort();
  assert.deepEqual(assigned, expectedCommands(discoverCountryLinkFiles()));
  assert.deepEqual(assigned, expectedCommands(countryLinkSpecs));
  const topics = assigned.filter(([spec]) => spec === topicSpec);
  const contexts = (width: number) => ["light", "dark"].map(colorScheme => ({ width, colorScheme }));
  assert.deepEqual(topicContextsFor([]), [375, 430, 1280].flatMap(contexts));
  for (const width of [375, 430, 1280]) assert.deepEqual(topicContextsFor([String(width)]), contexts(width));
  for (const [, width, colorScheme] of topics) {
    assert.deepEqual(topicContextsFor([width, colorScheme]), [{ width: Number(width), colorScheme }]);
  }
  for (const args of [["bad"], [""], ["375", "375"], ["375", ""], ["375", "light", "dark"]]) {
    assert.throws(() => topicContextsFor(args), /Expected a topic width/, args.join(" "));
  }
  // Deterministic regardless of input order.
  assert.deepEqual(plan, planE2eShards([...countryLinkSpecs].toReversed()));
});

test("household commands cover the original six contexts exactly once and still accept screenshot flags", () => {
  const originals = [375, 430, 1280].flatMap(width => ["light", "dark"].map(colorScheme => ({ width, colorScheme })));
  assert.deepEqual(householdContextsFor([]), originals);
  for (const width of [375, 430, 1280]) {
    assert.deepEqual(
      householdContextsFor([String(width)]),
      originals.filter(context => context.width === width),
    );
  }
  for (const flag of ["--screenshots", "--maine-screenshots", "--nh-screenshots"]) {
    assert.deepEqual(householdContextsFor([flag]), originals);
    assert.deepEqual(householdContextsFor(["375", flag, "dark"]), [originals[1]]);
  }
  for (const args of [["--unknown"], ["375", ""], ["320"], ["430", "light", "dark"]])
    assert.throws(() => householdContextsFor(args), /Expected/);
  for (const scope of ["us", "ca", "shared"]) {
    const parts = planBrowserJobs(scope).flatMap(job => job.commands.filter(([spec]) => spec === householdSpec));
    assert.equal(parts.length, 6);
    for (const { width, colorScheme } of originals) {
      const matching = parts.filter(([, w, theme]) => w === String(width) && theme === colorScheme);
      assert.equal(matching.length, 1, `${scope} ${width} ${colorScheme}`);
      assert.deepEqual(householdContextsFor(matching[0].slice(1)), [{ width, colorScheme }]);
    }
  }
});

type Env = Record<string, string>;
interface Step {
  if?: string;
  run?: string;
  uses?: string;
  env?: Env;
}
interface WorkflowJob {
  if?: string;
  env?: Env;
  strategy?: { matrix: Record<string, string[] | Env[]> };
  steps: Step[];
}

const workflow = parse(readFileSync(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8")) as {
  env?: Env;
  jobs: Record<string, WorkflowJob>;
};

// YAML parsing expands the shared step aliases. Count every reference, even when the
// parsed objects are identical. Reject unsupported execution paths instead of ignoring them.
const browserJobs = [...e2eFeatureShardNames];
const stepCounts = new Map([
  ["scope", 4],
  ["docs", 3],
  ["node-static", 9],
  ["check", 6],
  ["deploy", 4],
  ...shardNames.map(id => [id, 4] as const),
  ...browserJobs.map(id => [id, 9] as const),
]);

function matrixRows(matrix: Record<string, string[] | Env[]>) {
  const { include = [], exclude = [], ...axes } = matrix;
  // CI has no matrix jobs. Only simple axes or explicit rows have unambiguous routing here.
  assert.ok(!exclude.length && !(include.length && Object.keys(axes).length), "unsupported matrix combination");
  if (include.length) return include as Env[];
  let rows: Env[] = [{}];
  for (const [key, values] of Object.entries(axes)) {
    rows = rows.flatMap(row => values.map(value => ({ ...row, [key]: String(value) })));
  }
  return rows;
}

function resolveExpressions(run: string, env: Env, matrix: Env) {
  return run.replace(
    /\$\{\{\s*(env|matrix)\.(\w+)\s*\}\}/g,
    (match, source, key) => (source === "env" ? env : matrix)[key] ?? match,
  );
}

// Actions resolves expressions before the shell expands variables.
function command(run: string, id: string, matrix: Env, ...layers: (Env | undefined)[]) {
  const env: Env = {};
  for (const layer of layers) {
    const resolved = Object.entries(layer ?? {}).map(([key, value]) => [
      key,
      resolveExpressions(String(value), env, matrix),
    ]);
    Object.assign(env, Object.fromEntries(resolved));
  }
  env.GITHUB_JOB = id;
  return resolveExpressions(run, env, matrix).replace(
    /\$\{(\w+)\}|\$(\w+)/g,
    (match, braced, bare) => env[braced ?? bare] ?? match,
  );
}

const countryStep = {
  run: 'npm run e2e:country-links -- "$GITHUB_JOB" "$TEST_SCOPE"',
  env: {
    // biome-ignore lint/suspicious/noTemplateCurlyInString: GitHub Actions expression.
    TEST_SCOPE: "${{ needs.scope.outputs.validation_scope }}",
    // biome-ignore lint/suspicious/noTemplateCurlyInString: GitHub Actions expression.
    DC_CARE_DIGEST: "${{ needs.node-static.outputs.dc_care_digest }}",
  },
};

const scripts: Record<string, string> = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
).scripts;
const workflows = readdirSync(new URL("../.github/workflows/", import.meta.url)).filter(file => /\.ya?ml$/i.test(file));

// Only reviewed command bodies can be counted statically. Changing one to a shell
// conditional, a nested npm command or a different runner requires updating this contract.
const ciScripts = new Map([
  ["lint", "biome check --error-on-warnings && node scripts/check-docs.mjs"],
  ["typecheck", "tsc -p ."],
  ["build", "node --import tsx scripts/build.ts"],
  ["size", "node scripts/check-size.mjs"],
  ["test:shard", "node scripts/test-shards.ts"],
  ["e2e:inventory", "node tests/e2e/check-inventory.mjs"],
  ["e2e:country-links", "node scripts/e2e-shards.ts"],
  ["e2e", "node tests/e2e/smoke.mjs"],
]);

function resolveNpm(run: string, npmScripts: typeof scripts) {
  if (run === "npm ci") {
    for (const hook of [
      "preinstall",
      "install",
      "postinstall",
      "prepublish",
      "preprepare",
      "prepare",
      "postprepare",
      "dependencies",
    ]) {
      assert.equal(npmScripts[hook], undefined, `unexpected npm script ${hook} during npm ci`);
    }
    return run;
  }
  if (!/\bnpm\b/.test(run)) return run;
  const match = /^npm run ["']?([\w:-]+)["']?(?: -- ([\w:"' ${}.-]+))?$/.exec(run);
  assert.ok(match, `unrecognized npm script invocation: ${run}`);
  const [, name, args] = match;
  const body = npmScripts[name];
  assert.ok(body && ciScripts.has(name), `undeclared npm script ${name}`);
  assert.equal(body, ciScripts.get(name), `changed npm script ${name}`);
  for (const hook of [`pre${name}`, `post${name}`]) {
    assert.equal(npmScripts[hook], undefined, `unexpected npm script ${hook}`);
  }
  return args ? `${body} ${args}` : body;
}

function assertWorkflow({ jobs, env }: typeof workflow, npmScripts = scripts, workflowFiles = workflows) {
  assert.deepEqual(workflowFiles, ["ci.yml", "needs-human.yml"], "review new launch paths in the workflow inventory");
  const expected = expectedCommands(discoverCountryLinkFiles());
  const invocations: { id: string; condition: string }[] = [];
  for (const [id, job] of Object.entries(jobs)) {
    assert.ok(job.steps, `${id} uses an undeclared reusable workflow`);
    const steps: Step[] = [];
    for (const matrix of matrixRows(job.strategy?.matrix ?? {})) {
      for (const step of job.steps) {
        if (step.uses) {
          assert.match(
            step.uses,
            /^actions\/(checkout|setup-node|cache|upload-artifact|download-artifact|upload-pages-artifact|deploy-pages)@v\d+$/,
            id,
          );
          continue;
        }
        assert.ok(step.run, id);
        const run = command(step.run, id, matrix, env, job.env, step.env).replaceAll(
          countryStep.env.TEST_SCOPE,
          "shared",
        );
        const resolved = resolveNpm(run, npmScripts);
        assert.ok(!resolved.includes("tests/e2e/smoke.mjs"), `${id} unexpected smoke command: ${run}`);
        if (!/e2e:country-links|e2e-shards\.ts/.test(run) && !resolved.includes("e2e-shards.ts")) continue;
        steps.push(step);
        assert.deepEqual(step, countryStep, `${id} unexpected command: ${run}`);
        assert.equal(run, `npm run e2e:country-links -- "${id}" "shared"`, id);
        assert.equal(resolved, `node scripts/e2e-shards.ts "${id}" "shared"`, id);
        assert.ok(browserJobs.includes(id), `unexpected browser job ${id}`);
        assert.equal(job.if, "needs.scope.outputs.scope != 'docs'", id);
        invocations.push({ id, condition: job.if });
      }
    }
    assert.equal(job.steps.length, stepCounts.get(id), `${id} undeclared job or steps`);
    if (browserJobs.includes(id)) {
      assert.deepEqual(steps, [countryStep], `${id} must have exactly one browser launcher`);
      assert.equal(job.strategy?.matrix, undefined, `${id} must run as a single job`);
    }
  }
  assert.deepEqual(Object.keys(jobs).sort(), [...stepCounts.keys()].sort());
  for (const scope of ["docs", "ca", "us", "shared"]) {
    const active = invocations
      .filter(({ condition }) => vm.runInNewContext(condition, { needs: { scope: { outputs: { scope } } } }))
      .map(({ id }) => id)
      .sort();
    const full = scope === "ca" || scope === "shared";
    assert.deepEqual(active, scope === "docs" ? [] : browserJobs.toSorted(), scope);
    const plan = scope === "docs" ? [] : planBrowserJobs(scope);
    assert.deepEqual(plan.map(job => job.name).sort(), active, scope);
    const smoke = full
      ? ["features", "desktop", "responsive"].map(name => ["tests/e2e/smoke.mjs", "--shard", name])
      : [];
    assert.deepEqual(
      plan.flatMap(shard => shard.commands).sort(),
      scope === "docs" ? [] : [...expected, ...smoke].sort(),
      scope,
    );
  }
}

test("workflow runs each feature shard and each standalone spec exactly once per application scope", () => {
  assertWorkflow(workflow);
});

for (const [name, body] of [
  [
    "poste2e:country-links",
    'if [ "$GITHUB_JOB" = e2e-features-3 ]; then node scripts/e2e-shards.ts e2e-features-2; fi',
  ],
  ["e2e:country-links", 'if [ "$GITHUB_JOB" = e2e-features-3 ]; then exit 0; fi; node scripts/e2e-shards.ts'],
  ["prebuild", "npm run e2e:country-links"],
  ["prepare", "npm run e2e:country-links"],
  ["build", "npm run e2e:country-links && node --import tsx scripts/build.ts"],
]) {
  test(`npm script ${name} cannot replay or skip a feature shard`, () => {
    assert.throws(() => assertWorkflow(workflow, { ...scripts, [name]: body }), new RegExp(`npm script ${name}\\b`));
  });
}

test("a second workflow cannot launch additional shards outside the CI inventory", () => {
  assert.throws(() => assertWorkflow(workflow, scripts, [...workflows, "replay.yaml"]), /workflow inventory/);
});

for (const file of [
  "tests/us/p2/.review-spec",
  "tests/e2e/results-benchmark.mjs",
  "tests/e2e/helpers/edit-dc-care.mjs",
]) {
  test(`a standalone browser spec cannot hide at ${file}`, t => {
    const root = mkdtempSync(join(tmpdir(), "tax-e2e-hidden-"));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), readFileSync(new URL("./us/p2/legacy-link.mjs", import.meta.url)));
    assert.throws(() => assertCountryLinkInventory(root, []), /Unregistered US e2e spec files/);
  });
}

test("registered symlinks cannot schedule the same real spec on two shards", t => {
  const root = mkdtempSync(join(tmpdir(), "tax-e2e-alias-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const spec = "tests/us/p9c/edit-topics.mjs";
  const alias = "tests/us/p9c/alias.mjs";
  mkdirSync(dirname(join(root, spec)), { recursive: true });
  writeFileSync(join(root, spec), "// stub\n");
  symlinkSync("edit-topics.mjs", join(root, alias));
  assert.throws(() => assertCountryLinkInventory(root, [spec, alias]), /same real file/);
});

test("a second job cannot rerun a shard through an npm script environment variable", () => {
  const copy = structuredClone(workflow);
  copy.jobs.extra = {
    if: "needs.scope.outputs.scope != 'docs'",
    env: { COUNTRY_LINK_SCRIPT: "e2e:country-links" },
    steps: [{ run: 'npm run "$COUNTRY_LINK_SCRIPT" -- e2e-features-2' }],
  };
  assert.throws(() => assertWorkflow(copy), /extra unexpected command: npm run "e2e:country-links" -- e2e-features-2/);
});

test("shared browser steps cannot repeat a shard through a matrix and step env", () => {
  const copy = structuredClone(workflow);
  const job = copy.jobs["e2e-features-1"];
  job.strategy = { matrix: { include: [{ script: "build" }, { script: "e2e:country-links" }] } };
  job.steps.push({ env: { SCRIPT: `\${{ matrix.script }}` }, run: `npm run "\${SCRIPT}" -- e2e-features-2` });
  assert.throws(() => assertWorkflow(copy), /unexpected command: npm run "e2e:country-links"/);
});

test("a second matrix row cannot replay the canonical browser steps", () => {
  const copy = structuredClone(workflow);
  copy.jobs["e2e-features-3"].strategy = { matrix: { copy: ["a", "b"] } };
  assert.throws(() => assertWorkflow(copy), /e2e-features-3 must have exactly one/);
});

test("an opaque extra job or reusable action requires explicit review", () => {
  const copy = structuredClone(workflow);
  copy.jobs.extra = { steps: [{ run: "./repeat.sh" }] };
  assert.throws(() => assertWorkflow(copy), /extra undeclared job or steps/);
  copy.jobs.extra.steps = [{ uses: "./.github/actions/repeat" }];
  assert.throws(() => assertWorkflow(copy), /extra/);
});

test("standalone discovery covers JS and TS variants throughout the project", t => {
  const root = mkdtempSync(join(tmpdir(), "tax-e2e-extensions-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const files = ["js", "jsx", "mjs", "cjs", "ts", "tsx", "mts", "cts"].map(ext => `browser/example.${ext}`);
  files.push("tests/elsewhere/standalone", "scripts/browser/spec.ts", "tests/browser/example.test.ts");
  for (const file of files) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), "// stub\n");
  }
  assert.deepEqual(discoverCountryLinkFiles(root), files.sort());
});

for (const moved of ["tests/us/p2/legacy-link.js", "tests/browser/p2/legacy-link.mjs"]) {
  test(`dropping the registry and timing entries cannot hide ${moved}`, t => {
    const root = mkdtempSync(join(tmpdir(), "tax-e2e-move-"));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const remaining = countryLinkSpecs.filter(spec => spec !== "tests/us/p2/legacy-link.mjs");
    for (const file of [...remaining, moved]) {
      mkdirSync(dirname(join(root, file)), { recursive: true });
      writeFileSync(join(root, file), "// stub\n");
    }
    assert.throws(() => assertCountryLinkInventory(root, remaining), /Unregistered US e2e spec files/);
  });
}

test("e2e shards balance measured spec durations using longest-first assignment", () => {
  const timings = new Map([
    ["tests/us/a.mjs", 260],
    ["tests/us/b.mjs", 110],
    ["tests/us/c.mjs", 75],
    ["tests/us/d.mjs", 65],
    ["tests/us/e.mjs", 30],
    ["tests/us/f.mjs", 25],
    ["tests/us/g.mjs", 2],
  ]);
  const plan = planE2eShards([...timings.keys()], timings, ["first", "second", "third"]);
  assert.deepEqual(plan[0].commands, [["tests/us/a.mjs"]]);
  assert.equal(plan[0].estimatedSeconds, 260);
  // Remaining 6 specs balance across shards 2 and 3 (~142s and ~165s).
  assert.ok(plan[1].estimatedSeconds < 200);
  assert.ok(plan[2].estimatedSeconds < 200);
  assert.deepEqual(plan.flatMap(shard => shard.commands).sort(), expectedCommands([...timings.keys()]));
});

test("the topic contexts share the measured cost and spread across different jobs", () => {
  const plan = planE2eShards([topicSpec], new Map([[topicSpec, 900]]));
  assert.deepEqual(
    plan.filter(shard => shard.commands.length).map(shard => shard.estimatedSeconds),
    [150, 150, 150, 150, 150, 150],
  );
});

test("assertE2eShardCoverage rejects missing, duplicated, unexpected, and empty shards", () => {
  const specs = ["a.mjs", "b.mjs", "c.mjs"];
  assert.doesNotThrow(() => assertE2eShardCoverage(specs, [["a.mjs"], ["b.mjs"], ["c.mjs"]]));
  assert.throws(() => assertE2eShardCoverage(specs, [["a.mjs"], ["b.mjs"], []]), /Empty e2e feature shard/);
  assert.throws(() => assertE2eShardCoverage(specs, [["a.mjs"], ["b.mjs"]]), /Unassigned e2e specs:\nc\.mjs/);
  assert.throws(
    () => assertE2eShardCoverage(specs, [["a.mjs", "b.mjs"], ["b.mjs"], ["c.mjs"]]),
    /Unexpected or duplicate e2e spec: b\.mjs/,
  );
  assert.throws(
    () => assertE2eShardCoverage(specs, [["a.mjs"], ["b.mjs"], ["c.mjs", "extra.mjs"]]),
    /Unexpected or duplicate e2e spec: extra\.mjs/,
  );
  assert.throws(() => assertE2eShardCoverage(["a.mjs", "a.mjs"], [["a.mjs"]]), /Duplicate country-link spec: a\.mjs/);
});

test("assertCountryLinkInventory rejects unregistered or missing spec files", t => {
  const root = mkdtempSync(join(tmpdir(), "tax-e2e-shards-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const file of countryLinkSpecs) {
    const full = join(root, file);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, "// stub\n");
  }
  assert.doesNotThrow(() => assertCountryLinkInventory(root));

  const extra = "tests/e2e/us/new/unregistered.mjs";
  mkdirSync(dirname(join(root, extra)), { recursive: true });
  writeFileSync(join(root, extra), "// stub\n");
  assert.throws(
    () => assertCountryLinkInventory(root),
    /Unregistered US e2e spec files:\ntests\/e2e\/us\/new\/unregistered\.mjs/,
  );

  assert.throws(
    () => assertCountryLinkInventory(root, [...countryLinkSpecs, "tests/us/missing.mjs"]),
    /Missing country-link spec on disk: tests\/us\/missing\.mjs/,
  );
});

test("inventory includes standalone specs in helper directories and dotfiles", t => {
  const root = mkdtempSync(join(tmpdir(), "tax-e2e-discovery-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const moved = "tests/e2e/helpers/legacy-link.mjs";
  const hidden = "tests/us/.new.mjs";
  for (const file of [moved, hidden, "tests/e2e/helpers/edit-dc-care.mjs"]) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), "// stub\n");
  }
  assert.deepEqual(discoverCountryLinkFiles(root), [moved, hidden]);
  assert.throws(() => assertCountryLinkInventory(root, []), /Unregistered US e2e spec files/);
});

test("an untimed spec gets the mean measured duration", () => {
  const timings = new Map([
    ["a.mjs", 2],
    ["b.mjs", 8],
  ]);
  const plan = planE2eShards(["a.mjs", "b.mjs", "new.mjs"], timings);
  const shard = plan.find(shard => shard.commands.some(([spec]) => spec === "new.mjs"));
  assert.ok(shard);
  assert.deepEqual(shard.commands, [["new.mjs"]]);
  assert.equal(shard.estimatedSeconds, 5);
});

test("readE2eTimings validates positive numeric entries for measured specs", t => {
  const timings = readE2eTimings();
  assert.deepEqual(
    [...timings.keys()].sort(),
    expectedCommands(countryLinkSpecs)
      .map(command => command.join(" "))
      .sort(),
  );
  for (const [spec, seconds] of timings)
    assert.ok(Number.isFinite(seconds) && seconds > 0, `invalid timing for ${spec}`);
  const root = mkdtempSync(join(tmpdir(), "tax-e2e-timings-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const path = join(root, "timings.json");
  for (const contents of ["[]", "null", "42", '"str"']) {
    writeFileSync(path, contents);
    assert.throws(() => readE2eTimings(path), /expected an object of spec paths to seconds/);
  }
  for (const value of [0, -5, "10", null]) {
    writeFileSync(path, JSON.stringify({ "tests/us/a.mjs": value }));
    assert.throws(() => readE2eTimings(path), /Invalid e2e timing for tests\/us\/a\.mjs/);
  }
});

test("measureE2eTimings writes atomically on success and preserves previous timings on failure", async t => {
  const root = mkdtempSync(join(tmpdir(), "tax-e2e-measure-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const output = join(root, "timings.json");
  const previous = '{\n  "tests/us/old.mjs": 10\n}\n';
  writeFileSync(output, previous);

  await assert.rejects(
    () =>
      measureE2eTimings(["tests/us/a.mjs", "tests/us/fail.mjs"], {
        cwd: root,
        output,
        log: () => {},
        now: () => 0,
        runSpec: ([spec]) => ({ status: spec.includes("fail") ? 1 : 0, error: undefined }),
      }),
    /Timings not written\. Failing e2e specs:\ntests\/us\/fail\.mjs/,
  );
  assert.equal(readFileSync(output, "utf8"), previous);
  assert.deepEqual(readdirSync(root), ["timings.json"]);

  let clock = 0;
  await measureE2eTimings(["tests/us/b.mjs", "tests/us/a.mjs"], {
    cwd: root,
    output,
    log: () => {},
    now: () => (clock += 1000),
    runSpec: () => ({ status: 0, error: undefined }),
  });
  assert.deepEqual(JSON.parse(readFileSync(output, "utf8")), {
    "tests/us/a.mjs": 1,
    "tests/us/b.mjs": 1,
  });
  assert.deepEqual(readdirSync(root), ["timings.json"]);
});

test("a timing refresh measures each editor command independently", async t => {
  const root = mkdtempSync(join(tmpdir(), "tax-e2e-contexts-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const output = join(root, "timings.json");
  const seen: string[][] = [];
  await measureE2eTimings([topicSpec, householdSpec], {
    output,
    log: () => {},
    runSpec: command => {
      seen.push(command);
      return { status: 0 };
    },
  });
  const expected = expectedCommands([topicSpec, householdSpec]);
  assert.deepEqual(seen.sort(), expected);
  assert.deepEqual(
    [...readE2eTimings(output).keys()],
    expected.map(command => command.join(" ")),
  );
});

test("all eight jobs take features and reserve smoke time in the original jobs and order for full runs", () => {
  assert.deepEqual(
    planBrowserJobs("us")
      .flatMap(job => job.commands)
      .sort(),
    planE2eShards()
      .flatMap(job => job.commands)
      .sort(),
  );
  const timings = readE2eTimings();
  const total = [...timings.values()].reduce((sum, seconds) => sum + seconds, 0);
  const smoke = "tests/e2e/smoke.mjs";
  for (const scope of ["ca", "shared"]) {
    const jobs = planBrowserJobs(scope);
    assert.equal(jobs.length, 8);
    assert.deepEqual(jobs.find(job => job.name === "e2e-desktop")?.commands[0], [smoke, "--shard", "desktop"]);
    assert.deepEqual(
      jobs.find(job => job.name === "e2e-responsive")?.commands.slice(0, 2),
      ["features", "responsive"].map(name => [smoke, "--shard", name]),
    );
    assert.ok(jobs.every(job => job.commands.some(([spec]) => spec !== smoke)));
    const weights = new Map([
      ...timings,
      [`${smoke} --shard desktop`, 235.4],
      [`${smoke} --shard features`, 37.8],
      [`${smoke} --shard responsive`, 170.2],
    ]);
    let seconds = 0;
    for (const { commands, splitAt, estimatedSeconds, name } of jobs) {
      const queues = [commands.slice(0, splitAt), commands.slice(splitAt)];
      const loads = queues.map(queue =>
        queue.reduce((sum, command) => sum + Number(weights.get(command.join(" "))), 0),
      );
      assert.equal(estimatedSeconds, Math.max(...loads), name);
      if (name === "e2e-responsive") assert.ok(splitAt >= 2);
      seconds += loads[0] + loads[1];
    }
    assert.ok(Math.abs(seconds - total - 235.4 - 37.8 - 170.2) < 1e-6);
  }
});

test("browser jobs run through failures and list only failed commands with all arguments", async () => {
  const commands = [
    ["tests/e2e/smoke.mjs", "--shard", "features"],
    ["tests/e2e/smoke.mjs", "--shard", "responsive"],
    [topicSpec, "375", "dark"],
    ["missing.mjs"],
    ["last.mjs"],
  ];
  const seen: string[][] = [];
  const log: string[] = [];
  await assert.rejects(
    () =>
      runE2eCommands(commands, {
        log: line => log.push(line),
        now: () => 0,
        runSpec: command => {
          seen.push(command);
          if (command[0] === "missing.mjs") return { error: new Error("spawn failed"), status: null };
          return { status: command[0] === topicSpec ? null : command[2] === "features" ? 2 : 0 };
        },
      }),
    {
      message:
        "Failing e2e specs:\ntests/e2e/smoke.mjs --shard features\ntests/us/p9c/edit-topics.mjs 375 dark\nmissing.mjs",
    },
  );
  assert.deepEqual(seen, commands);
  assert.ok(log.includes("spawn failed"));
  assert.deepEqual(
    log.filter(line => line !== "spawn failed"),
    commands.flatMap(command => [`Starting ${command.join(" ")}`, `0.1s ${command.join(" ")}`]),
  );
});

test("a bad scope cannot silently change the command inventory", () => {
  for (const scope of ["", "docs", "labeler", "unknown"])
    assert.throws(() => planBrowserJobs(scope), /Invalid browser scope/);
});

test("command timeouts use measured seconds per invocation and the remaining job budget", async () => {
  const region = "tests/us/p9d/select-region.mjs";
  const limits: number[] = [];
  let elapsed = 0;
  await runE2eCommands(
    [[region], ["unknown.mjs"], [topicSpec, "375", "dark"], ["tests/e2e/smoke.mjs", "--shard", "desktop"], [topicSpec]],
    {
      jobMs: 1_450_000,
      now: () => elapsed,
      log: () => {},
      runSpec: (_, __, limit) => {
        limits.push(limit);
        elapsed += 150_000;
        return { status: 0 };
      },
    },
  );
  assert.deepEqual(limits, [1_105_200, 900_000, 900_000, 900_000, 850_000]);
});

test("the two queues finish every command and report failures from both", async () => {
  const seen: string[] = [];
  const commands = [["first"], ["second"], ["third"], ["fourth"]];
  await assert.rejects(
    runE2eCommands(commands, {
      splitAt: 2,
      log: () => {},
      runSpec: async ([spec]) => {
        seen.push(spec);
        return { status: spec === "first" || spec === "fourth" ? 1 : 0 };
      },
    }),
    { message: "Failing e2e specs:\nfirst\nfourth" },
  );
  assert.deepEqual(seen, ["first", "third", "second", "fourth"]);
});

test("scheduling weights cannot change any CI timeout", async () => {
  const commands = planBrowserJobs("shared").flatMap(job => job.commands);
  await runE2eCommands(commands, {
    log: () => {},
    jobMs: Infinity,
    runSpec: ([spec], _, limit) => {
      const expected =
        spec === "tests/us/p1177/recover.mjs"
          ? 1_324_800
          : spec === "tests/us/p9d/select-region.mjs"
            ? 1_105_200
            : 900_000;
      assert.equal(limit, expected, spec);
      return { status: 0 };
    },
  });
});

test("a timeout kills a stubborn command and its child and still runs the next command", async t => {
  const cwd = mkdtempSync(join(tmpdir(), "tax-shard-timeout-"));
  writeFileSync(
    join(cwd, "hang.mjs"),
    `
    import { spawn } from "node:child_process";
    import { writeFileSync } from "node:fs";
    process.on("SIGTERM", () => writeFileSync("term", "received"));
    writeFileSync("parent", String(process.pid));
    spawn(process.execPath, ["child.mjs"], { detached: true });
    setInterval(() => {}, 1000);
  `,
  );
  writeFileSync(
    join(cwd, "child.mjs"),
    `
    import { writeFileSync } from "node:fs";
    process.on("SIGTERM", () => {});
    writeFileSync("child", String(process.pid));
    setInterval(() => {}, 1000);
  `,
  );
  writeFileSync(join(cwd, "next.mjs"), 'import { writeFileSync } from "node:fs"; writeFileSync("next", "ran");');
  const read = (name: string) => readFileSync(join(cwd, name), "utf8");
  t.after(() => {
    try {
      for (const file of ["parent", "child"]) {
        try {
          process.kill(Number(read(file)), "SIGKILL");
        } catch (error) {
          if (!["ESRCH", "ENOENT"].includes((error as NodeJS.ErrnoException).code ?? "")) throw error;
        }
      }
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });
  await assert.rejects(
    runE2eCommands([["hang.mjs", "first"], ["next.mjs"]], {
      cwd,
      log: () => {},
      runSpec: (command, dir) => runSpecProcess(command, dir, 2000),
    }),
    { message: "Failing e2e specs:\nhang.mjs first (timed out)" },
  );
  assert.equal(read("term"), "received");
  assert.equal(read("next"), "ran");
  for (const file of ["parent", "child"]) {
    const pid = Number(read(file));
    assert.throws(() => process.kill(pid, 0), { code: "ESRCH" });
  }
});
