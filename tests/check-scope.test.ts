import assert from "node:assert/strict";
import { execFileSync, type SpawnSyncReturns, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { type TestContext, test } from "node:test";
import vm from "node:vm";
import { parse } from "yaml";
import { e2eFeatureShardNames, planBrowserJobs } from "../scripts/e2e-shards.ts";
import { discoverTests, planShards, shardNames } from "../scripts/test-shards.ts";
import "./us-source-capture-guard.ts";

const script = path.resolve(import.meta.dirname, "../scripts/check-scope.mjs");
function fixture(t: TestContext) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "tax-check-scope-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const repo = path.join(root, "repo");
  fs.mkdirSync(repo);
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  const write = (name: string, content = "changed\n") => {
    fs.mkdirSync(path.dirname(path.join(repo, name)), { recursive: true });
    fs.writeFileSync(path.join(repo, name), content);
  };
  const commit = () => {
    git("add", ".");
    git("commit", "-m", "Fixture change");
    return git("rev-parse", "HEAD");
  };
  git("init", "--initial-branch=main");
  git("config", "user.name", "Scope Test");
  git("config", "user.email", "test@example.invalid");
  write("README.md", "initial\n");
  write("src/app.ts", "export const value = 1;\n");
  write("docs/remove.md", "old documentation\n");
  const base = commit();
  const outputFile = path.join(root, "output.txt");
  let lastBrowser = { decision: "", reason: "" };
  const readOutputs = () =>
    Object.fromEntries(
      fs
        .readFileSync(outputFile, "utf8")
        .split("\n")
        .filter(Boolean)
        .map(line => {
          const index = line.indexOf("=");
          assert.ok(index > 0, line);
          return [line.slice(0, index), line.slice(index + 1)];
        }),
    );
  const publishes = () => readOutputs().publish === "true";
  const browser = () => lastBrowser;
  const run = (args: string[], eventName?: string, event?: unknown, cwd = repo, env: NodeJS.ProcessEnv = {}) => {
    const eventFile = path.join(root, "event.json");
    fs.writeFileSync(eventFile, typeof event === "string" ? event : JSON.stringify(event ?? {}));
    fs.writeFileSync(outputFile, "");
    const result = spawnSync(process.execPath, [script, ...args], {
      cwd,
      encoding: "utf8",
      env: {
        ...process.env,
        ...env,
        GITHUB_EVENT_NAME: eventName ?? "",
        GITHUB_EVENT_PATH: eventFile,
        GITHUB_OUTPUT: outputFile,
      },
    });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
    const match = result.stdout.match(
      /^scope=(docs|labeler|us|ca|shared)\nbrowser=(run|skip)\nbrowser_reason=([^\r\n]+)\n$/,
    );
    assert.ok(match, `unexpected check-scope stdout: ${JSON.stringify(result.stdout)}`);
    const [, scope, decision, reason] = match;
    lastBrowser = { decision, reason };
    if (args[0] === "--event") {
      const outputs = readOutputs();
      assert.deepEqual(outputs, {
        scope,
        publish: String(publishes()),
        browser: decision,
        browser_reason: reason,
      });
    }
    return scope;
  };
  const pr = (baseSha = base, headSha = git("rev-parse", "HEAD")) =>
    run(["--event"], "pull_request", { pull_request: { base: { sha: baseSha }, head: { sha: headSha } } });
  const push = (before = base, after = git("rev-parse", "HEAD")) => run(["--event"], "push", { before, after });
  return { repo, git, write, commit, base, run, pr, push, publishes, browser };
}

test("a Canadian results change runs the P2 adapter and build tests locally and in CI shards", t => {
  const f = fixture(t);
  f.write("src/canada/results.ts");
  const scope = f.run([f.base, "HEAD"]);
  assert.equal(scope, "ca");
  const selected = discoverTests(path.resolve(import.meta.dirname, ".."), scope);
  const sharded = planShards(selected).flatMap(shard => shard.files);
  for (const file of ["tests/us/p2/adapter.test.ts", "tests/us/p2/build.test.ts"]) {
    assert.ok(selected.includes(file), file);
    assert.equal(sharded.filter(entry => entry === file).length, 1, file);
  }
});

test("a US reference test that reads data through the filesystem gets full validation", t => {
  const f = fixture(t);
  const reference = "tests/reference/us/publication.test.ts";
  const countryTests = ["tests/reference/2026.test.ts", "tests/us/example.test.ts"];
  for (const file of countryTests) f.write(file, "");
  f.write("data/us/2026/publication/status.yaml", "year: 2026\n");
  const base = f.commit();
  f.write(
    reference,
    `import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const status = new URL("../../../data/us/2026/publication/status.yaml", import.meta.url);
assert.match(readFileSync(status, "utf8"), /^year: 2026$/m);
`,
  );
  assert.equal(f.run([base, "HEAD"]), "shared");
  f.commit();
  const scope = f.pr(base);
  assert.equal(scope, "shared");
  const sharded = planShards(discoverTests(f.repo, scope)).flatMap(shard => shard.files);
  assert.deepEqual(sharded.toSorted(), [...countryTests, reference].toSorted());

  f.write("scripts/us/acceptance/report.ts");
  f.commit();
  assert.equal(f.pr(base), "shared");
});

test("renaming the P2 adapter within the US tree still runs the membership guards", t => {
  const f = fixture(t);
  const guards = ["tests/check-scope.test.ts", "tests/test-shards.test.ts"];
  for (const file of [...guards, "tests/us/p2/adapter.test.ts"]) f.write(file, "");
  const before = f.commit();
  f.git("mv", "tests/us/p2/adapter.test.ts", "tests/us/p2/renamed.test.ts");
  const us = f.run([before, "HEAD"]);
  assert.equal(us, "us");
  for (const scope of [us, "ca", "shared"]) {
    const selected = discoverTests(f.repo, scope);
    const sharded = planShards(selected).flatMap(shard => shard.files);
    for (const guard of guards) {
      assert.ok(selected.includes(guard), `${scope}: ${guard}`);
      assert.equal(sharded.filter(file => file === guard).length, 1, `${scope}: ${guard}`);
    }
  }
});

test("root, nested docs and agent Markdown additions, edits, deletions and renames use the fast path", t => {
  const f = fixture(t);
  f.write("CLAUDE.md");
  f.write("README.md");
  f.write("docs/design/with spaces.md");
  f.write(".claude/agents/reviewer.md");
  f.git("mv", "docs/remove.md", "docs/renamed.md");
  f.commit();
  assert.equal(f.pr(), "docs");
  assert.equal(f.push(), "shared");
  assert.equal(f.publishes(), false);
  f.git("rm", "docs/renamed.md");
  f.commit();
  assert.equal(f.run([f.base, "HEAD"]), "docs");
});

const newUsPaths = [
  "scripts/us/acceptance/report.ts",
  "scripts/us/derive/driving.ts",
  "scripts/us/pilot/model.ts",
  "scripts/us/verify-publication/index.ts",
  ...["ma-form-1-2025.txt", "wi-limited-workbook.txt", "wi-pease-index.txt", "wi-rent-certificate.txt"].map(file =>
    ["docs", "verification", "2026", "sources", file].join("/"),
  ),
];

const labelerWorkflow = ".github/workflows/needs-human.yml";
const labelerTest = "tests/needs-human.test.ts";
const ownedPaths = {
  us: [
    "src/us/engine/federal.ts",
    "tests/us/sub/input.yaml",
    "data/us/2026/west/CA.yaml",
    "docs/verification/2026/sources/p4-mw-oh-law.txt",
    "docs/verification/2026/sources/p3a-publisher-pins.json",
    ...newUsPaths,
  ],
  ca: [
    "src/canada/build.ts",
    "src/engine/compute.ts",
    "src/ui/index.ts",
    "data/cpi.yaml",
    "data/years/2026/federal.yaml",
    "data/years/2026/provinces/ON.yaml",
    "tests/invariants.test.ts",
    "tests/golden/2026.json",
    "tests/reference/2026.test.ts",
    "tests/e2e/smoke.mjs",
    "tests/e2e/us/p12/pair-view.mjs",
    "src/ui/country/us-scenario.ts",
  ],
  shared: [
    "tests/check-scope.test.ts",
    "tests/test-shards.test.ts",
    "tests/us-source-capture-guard.ts",
    "tests/reference/us/2026.test.ts",
    "tests/fixture.md",
    "scripts/new.mjs",
    "scripts/usa/new.mjs",
    "scripts/e2e-shards.ts",
    "scripts/e2e-shard-timings.json",
    "scripts/us/pilot/benchmark.mjs",
    ".github/workflows/ci.yml",
    ".github/workflows/other.yml",
    ".claude/settings.json",
    "package-lock.json",
    "docs/verification/source.txt",
    "docs/verification/2026/sources/t4114-26.txt",
    "docs/verification/2026/sources/pension-guide.txt",
    "docs/verification/2026/sources/p4/nested.txt",
    "docs/verification/2026/us/p4.txt",
    "docs/verification/22-property-tax-relief/sources/p4.txt",
    ["docs", "verification", "2026", "sources", "wi-other.txt"].join("/"),
    ["docs", "verification", "2025", "sources", "ma-form-1-2025.txt"].join("/"),
    "src/docs-looking.md",
    "docs/looks.md\ncode.ts",
    "src/data/load.ts",
    "package.json",
    "biome.json",
    "tsconfig.json",
    "src/usa/new.ts",
    "unknown/path",
  ],
};
for (const [scope, files] of Object.entries(ownedPaths)) {
  test(`local edits and PRs select ${scope} for its paths with Markdown`, t => {
    const f = fixture(t);
    f.write("CLAUDE.md");
    for (const file of files) {
      f.write(file);
      assert.equal(f.run([f.base, "HEAD"]), scope, file);
      fs.unlinkSync(path.join(f.repo, file));
    }
    for (const file of files) f.write(file);
    f.commit();
    assert.equal(f.pr(), scope);
    assert.equal(f.push(), "shared");
    assert.equal(f.publishes(), true);
  });
}

test("Markdown alongside either labeler path requires full checks", t => {
  for (const file of [labelerWorkflow, labelerTest]) {
    const f = fixture(t);
    f.write(file);
    f.git("mv", "docs/remove.md", "docs/renamed.md");
    assert.equal(f.run([f.base, "HEAD"]), "shared");
    f.commit();
    assert.equal(f.pr(), "shared");
    assert.equal(f.push(), "shared");
    assert.equal(f.publishes(), true);
  }
});

test("only the labeler workflow and its test may use focused validation", t => {
  for (const files of [[labelerWorkflow], [labelerTest], [labelerWorkflow, labelerTest]]) {
    const f = fixture(t);
    for (const file of files) f.write(file);
    assert.equal(f.run([f.base, "HEAD"]), "labeler");
    f.commit();
    assert.equal(f.pr(), "labeler");
    assert.equal(f.browser().decision, "skip");
    for (const extra of ["tests/another.test.ts", "src/us/app.ts", ".github/workflows/ci.yml", "unknown"]) {
      f.write(extra);
      assert.equal(f.run([f.base, "HEAD"]), "shared", extra);
      fs.unlinkSync(path.join(f.repo, extra));
    }
    f.write("src/engine/update.ts");
    f.commit();
    assert.equal(f.pr(), "shared");
    assert.equal(f.browser().decision, "run");
  }
});

test("deleting either labeler path alone requires full checks", t => {
  for (const file of [labelerWorkflow, labelerTest]) {
    const f = fixture(t);
    f.write(file);
    const base = f.commit();
    fs.unlinkSync(path.join(f.repo, file));
    assert.equal(f.run([base, "HEAD"]), "shared", file);
    f.commit();
    assert.equal(f.pr(base), "shared", file);
  }
});

test("renaming either labeler path out of the allowlist requires full checks, even into docs", t => {
  for (const [from, to] of [
    [labelerWorkflow, "docs/old.md"],
    [labelerTest, "tests/renamed.test.ts"],
    [labelerTest, "docs/old.md"],
  ]) {
    const f = fixture(t);
    f.write(from);
    const base = f.commit();
    f.git("mv", from, to);
    assert.equal(f.run([base, "HEAD"]), "shared");
    f.commit();
    assert.equal(f.pr(base), "shared");
    assert.equal(f.browser().decision, "run");
  }
});

const usCapture = "docs/verification/2026/sources/p4-mw-oh-law.txt";
for (const [description, files, scope] of [
  ["a US capture alone", [usCapture], "us"],
  ["a US capture with US code", [usCapture, "src/us/engine/federal.ts"], "us"],
  ["a US capture with Canadian code", [usCapture, "src/engine/compute.ts"], "shared"],
  ["Markdown in a source directory", ["docs/verification/2026/sources/INDEX.md", `${usCapture}.md`], "docs"],
] as const) {
  test(`${description} selects ${scope}`, t => {
    const f = fixture(t);
    for (const file of files) f.write(file);
    assert.equal(f.run([f.base, "HEAD"]), scope);
    f.commit();
    assert.equal(f.pr(), scope);
    assert.equal(f.push(), "shared");
    assert.equal(f.publishes(), scope !== "docs");
  });
}

test("a country-spanning rename and an unknown path alongside country changes require full validation", t => {
  const f = fixture(t);
  f.write("tests/us/sample.test.ts");
  const us = f.commit();
  assert.equal(f.pr(), "us");
  f.git("mv", "tests/us/sample.test.ts", "tests/sample.test.ts");
  f.commit();
  assert.equal(f.push(us), "shared");
  f.write("unknown.txt");
  assert.equal(f.run([f.base, "HEAD"]), "shared");
});

test("the automatic check dispatches each scope and propagates the selected command's exit status", t => {
  const f = fixture(t);
  const npm = path.join(f.repo, "../npm.mjs");
  fs.writeFileSync(npm, 'console.log(process.argv.slice(2).join(" ")); process.exitCode = 12;');
  f.write("scripts/check-docs.mjs", 'console.log("checked Markdown");');
  const base = f.commit();
  f.git("update-ref", "refs/remotes/origin/main", base);
  for (const [files, scope, output] of [
    [["docs/update.md"], "docs", "checked Markdown"],
    [[labelerTest], "labeler", "run check:labeler"],
    [[labelerTest, "docs/update.md"], "shared", "run check"],
    [[labelerWorkflow, "tests/update.test.ts"], "shared", "run check"],
    [["tests/us/update.ts"], "us", "run check:us"],
    [["src/engine/update.ts"], "ca", "run check:ca"],
    [["scripts/update.mjs"], "shared", "run check"],
    ...newUsPaths.flatMap(
      file =>
        [
          [[file], "us", "run check:us"],
          [[file, "package.json"], "shared", "run check"],
          [[file, "src/engine/update.ts"], "shared", "run check"],
        ] as const,
    ),
  ] as const) {
    for (const file of files) f.write(file);
    const result = spawnSync(process.execPath, [script, "--run"], {
      cwd: f.repo,
      encoding: "utf8",
      env: { ...process.env, npm_execpath: npm },
    });
    assert.equal(result.status, scope === "docs" ? 0 : 12, result.stderr);
    const lines = result.stdout.split("\n");
    assert.equal(lines[0], `scope=${scope}`, files.join(", "));
    assert.match(lines[1], /^browser=(run|skip)$/, files.join(", "));
    assert.match(lines[2], /^browser_reason=.+$/, files.join(", "));
    assert.equal(lines.slice(3).join("\n"), `${output}\n`, files.join(", "));
    for (const file of files) fs.unlinkSync(path.join(f.repo, file));
  }
});

test("the local US check runs Node and inventory checks without launching browser specs", () => {
  const { scripts } = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.deepEqual(scripts["check:us"].split(" && "), [
    "npm run lint",
    "npm run typecheck",
    "npm run test:shard -- all us",
    "npm run build",
    "npm run size",
    "npm run e2e:inventory",
  ]);
});

test("a newline in an allowed Markdown filename does not split it into unrelated paths", t => {
  const f = fixture(t);
  f.write("docs/first\nsecond.md");
  f.commit();
  assert.equal(f.pr(), "docs");
});

test("Markdown validation reads spaces and newlines in filenames and still rejects overlong prose", t => {
  const f = fixture(t);
  const name = "docs/first line\nsecond line.md";
  f.write(name, "Short policy prose.\n");
  f.commit();
  const check = () =>
    spawnSync(process.execPath, [path.resolve(import.meta.dirname, "../scripts/check-docs.mjs")], {
      cwd: f.repo,
      encoding: "utf8",
    });
  const valid = check();
  assert.equal(valid.status, 0, valid.stderr);
  f.write(name, `${"x".repeat(121)}\n`);
  const invalid = check();
  assert.equal(invalid.status, 1, invalid.stdout);
  assert.match(invalid.stderr, /121 characters/);
  assert.ok(invalid.stderr.includes(name));
});

test("renaming source into Markdown or Markdown into source retains full checks", t => {
  const f = fixture(t);
  f.git("mv", "src/app.ts", "docs/app.md");
  f.commit();
  assert.equal(f.pr(), "shared");
  const before = f.git("rev-parse", "HEAD");
  f.git("mv", "docs/app.md", "src/app.ts");
  f.commit();
  assert.equal(f.push(before), "shared");
});

test("push validation is always full and publishing considers the entire push range", t => {
  const f = fixture(t);
  f.write("src/app.ts");
  const code = f.commit();
  f.write("CLAUDE.md");
  f.commit();
  assert.equal(f.push(code), "shared");
  assert.equal(f.publishes(), false);
  assert.equal(f.push(), "shared");
  assert.equal(f.publishes(), true);
});

test("PR scope starts at the merge base while push publishing compares exact before and after trees", t => {
  const f = fixture(t);
  f.git("checkout", "-b", "policy");
  f.write("CLAUDE.md");
  const head = f.commit();
  f.git("checkout", "main");
  f.write("src/app.ts");
  const advancedBase = f.commit();
  f.git("checkout", "policy");
  assert.equal(f.pr(advancedBase, head), "docs");
  assert.equal(f.run([advancedBase, head]), "docs");
  assert.equal(f.push(advancedBase, head), "shared");
  assert.equal(f.publishes(), true);
});

test("empty comparisons and unavailable or malformed event history fall back to full checks", t => {
  const f = fixture(t);
  assert.equal(f.pr(), "shared");
  assert.equal(f.push(), "shared");
  assert.equal(f.run(["missing-base", "HEAD"]), "shared");
  assert.equal(f.run([]), "shared");
  assert.equal(f.run(["--event"], "pull_request", "{"), "shared");
  assert.equal(f.run(["--event"], "pull_request", {}), "shared");
  assert.equal(f.run(["--event"], "workflow_dispatch", {}), "shared");
  assert.equal(f.pr("f".repeat(40)), "shared");
  assert.equal(f.push("0".repeat(40)), "shared");
  f.git("checkout", "--orphan", "unrelated");
  f.git("rm", "-rf", ".");
  f.write("CLAUDE.md");
  f.commit();
  assert.equal(f.pr(), "shared", "unrelated histories cannot establish a Markdown-only PR");
});

test("local scope includes unstaged, staged and untracked changes, including renamed source", t => {
  const f = fixture(t);
  f.write("CLAUDE.md");
  f.commit();
  assert.equal(f.run([f.base, "HEAD"]), "docs");
  f.write("docs/new.md");
  assert.equal(f.run([f.base, "HEAD"]), "docs");
  f.write("src/app.ts");
  assert.equal(f.run([f.base, "HEAD"]), "shared");
  f.git("add", "src/app.ts");
  assert.equal(f.run([f.base, "HEAD"]), "shared");
  f.git("restore", "--source=HEAD", "--staged", "--worktree", "src/app.ts");
  f.write("untracked.mjs");
  assert.equal(f.run([f.base, "HEAD"]), "shared");
  fs.unlinkSync(path.join(f.repo, "untracked.mjs"));
  f.git("mv", "src/app.ts", "docs/moved.md");
  assert.equal(f.run([f.base, "HEAD"]), "shared");
});

test("local scope preserves staged code changes even when the worktree reverses them", t => {
  const f = fixture(t);
  f.write("CLAUDE.md");
  f.commit();
  f.write("src/app.ts", "export const value = 2;\n");
  f.git("add", "src/app.ts");
  f.write("src/app.ts", "export const value = 1;\n");
  assert.equal(f.git("diff", "HEAD", "--name-only"), "");
  assert.equal(f.git("diff", "--cached", "--name-only"), "src/app.ts");
  assert.equal(f.run([f.base, "HEAD"]), "shared");
});

test("local scope checks the whole repository when called from a subdirectory", t => {
  const f = fixture(t);
  f.write("CLAUDE.md");
  f.commit();
  f.write("src/notes.md");
  assert.equal(f.run([f.base, "HEAD"], undefined, undefined, path.join(f.repo, "src")), "shared");
  assert.equal(f.run([f.base, "HEAD"], undefined, undefined, path.join(f.repo, "docs")), "shared");
});

type Push = "app" | "docs" | "undo docs" | "reverted docs" | "reverted app with docs";
const deploymentScenarios: { name: string; pushes: Push[]; completion: number[]; published: number[] }[] = [
  { name: "app push followed by a docs push", pushes: ["app", "docs"], completion: [0, 1], published: [0] },
  { name: "two app pushes", pushes: ["app", "app"], completion: [0, 1], published: [1] },
  { name: "app, docs, then app pushes", pushes: ["app", "docs", "app"], completion: [0, 1, 2], published: [2] },
  { name: "out-of-order completion", pushes: ["app", "docs", "app"], completion: [2, 1, 0], published: [2] },
  {
    name: "separate docs pushes with an empty combined diff",
    pushes: ["app", "docs", "undo docs"],
    completion: [2, 1, 0],
    published: [0],
  },
  { name: "a newer push with an empty net diff", pushes: ["app", "reverted docs"], completion: [1, 0], published: [1] },
  {
    name: "a newer push with a reverted app edit and a net docs change",
    pushes: ["app", "reverted app with docs"],
    completion: [1, 0],
    published: [0],
  },
];

function pushedRevisions(f: ReturnType<typeof fixture>, pushes: Push[]) {
  let before = f.base;
  return pushes.map((kind, index) => {
    const content = `Change ${index}\n`;
    if (kind === "app") f.write("src/app.ts", content);
    if (kind === "docs") f.write("docs/updates.md", content);
    if (kind === "undo docs") f.git("restore", "--source", f.base, "docs/updates.md");
    if (kind === "reverted docs" || kind === "reverted app with docs") {
      const file = kind === "reverted docs" ? "README.md" : "src/app.ts";
      f.write(file, content);
      f.commit();
      f.git("restore", "--source", before, file);
      if (kind === "reverted app with docs") f.write("docs/updates.md", content);
    }
    const sha = f.commit();
    assert.equal(f.push(before, sha), "shared");
    const docs = !f.publishes();
    assert.equal(docs, kind === "docs" || kind === "undo docs" || kind === "reverted app with docs");
    const revision = { before, sha, docs };
    before = sha;
    return revision;
  });
}

const deploymentStatus = (
  state = "SUCCESS",
  seconds = 0,
  environmentUrl: string | null = "https://example.invalid/",
) => ({
  state,
  environmentUrl,
  createdAt: new Date(seconds * 1000).toISOString(),
});
const deploymentRecord = (commitOid: string, nodes = [deploymentStatus()]) => ({
  commitOid,
  statuses: { nodes, pageInfo: { hasNextPage: false } },
});
const deploymentHistory = (...pages: ReturnType<typeof deploymentRecord>[][]) => JSON.stringify(pages);

function pushApi(f: ReturnType<typeof fixture>, revisions: { before: string; sha: string }[]) {
  const bin = path.resolve(f.repo, "../bin");
  fs.mkdirSync(bin);
  const mock = path.join(bin, "github.mjs");
  fs.writeFileSync(path.join(bin, "gh"), '#!/bin/sh\nexec "$TEST_NODE" "$TEST_GITHUB" "$@"\n', { mode: 0o755 });
  fs.writeFileSync(
    mock,
    `import assert from "node:assert/strict";
import fs from "node:fs";
const [command, endpoint, ...args] = process.argv.slice(2);
assert.equal(command, "api");
if (endpoint === "graphql") {
  const [flag, query, ...fields] = args;
  assert.equal(flag, "-f");
  assert.deepEqual(fields.slice(0, 4), ["-f", "owner=owner", "-f", "name=repo"]);
  const summary = query.includes("latestCompletedDeployment");
  const cursor = fields.at(5)?.split("=")[1];
  const request = summary ? "latest" : cursor ?? "0";
  const trace = process.env.TEST_DEPLOYMENT_TRACE;
  let priorAttempts = 0;
  if (trace) {
    if (fs.existsSync(trace)) priorAttempts = fs.readFileSync(trace, "utf8").split("\\n").filter(value => value === request).length;
    fs.appendFileSync(trace, request + "\\n");
  }
  if (!process.env.TEST_DEPLOYMENTS || (request === process.env.TEST_FAIL_REQUEST && priorAttempts === 0)) {
    console.error("Deployments API unavailable");
    process.exit(1);
  }
  if (summary) {
    const latestCompletedDeployment = JSON.parse(process.env.TEST_LATEST_COMPLETED || "null");
    console.log(JSON.stringify({ data: { repository: { environment: { latestCompletedDeployment } } } }));
  } else {
    assert.ok(query.includes('deployments(environments: ["github-pages"]'));
    const pages = JSON.parse(process.env.TEST_DEPLOYMENTS);
    const index = Number(request);
    const nodes = pages[index];
    assert.ok(nodes, "unexpected request for deployment page " + request);
    const pageInfo = { hasNextPage: index < pages.length - 1, endCursor: String(index + 1) };
    console.log(JSON.stringify({ data: { repository: { deployments: { nodes, pageInfo } } } }));
  }
  process.exit();
}
const url = new URL(endpoint, "https://api.github.com/");
const revisions = JSON.parse(process.env.TEST_PUSHES);
const repo = "/repos/owner/repo";
if (url.pathname === repo + "/actions/workflows/ci.yml/runs") {
  assert.equal(url.searchParams.get("branch"), "main");
  assert.equal(url.searchParams.get("event"), "push");
  const index = revisions.findIndex(push => push.sha === url.searchParams.get("head_sha"));
  assert.ok(index >= 0, "expected a recorded push head");
  console.log(JSON.stringify({ workflow_runs: [{ check_suite_id: index + 1 }] }));
} else {
  assert.ok(url.pathname.startsWith(repo + "/check-suites/"));
  const { before, sha } = revisions[Number(url.pathname.split("/").at(-1)) - 1];
  console.log(JSON.stringify({ before, after: sha, head_branch: "main" }));
}`,
  );
  return {
    PATH: `${bin}${path.delimiter}${process.env.PATH}`,
    GITHUB_REPOSITORY: "owner/repo",
    TEST_NODE: process.execPath,
    TEST_GITHUB: mock,
    TEST_PUSHES: JSON.stringify(revisions),
    TEST_DEPLOYMENTS: deploymentHistory([deploymentRecord(f.base)]),
  };
}

const eligibility = (f: ReturnType<typeof fixture>, base: string, head: string, api: NodeJS.ProcessEnv) =>
  execFileSync(process.execPath, [script, "--deploy", base, head], {
    cwd: f.repo,
    encoding: "utf8",
    env: { ...process.env, ...api },
  });

test("a US tooling push requires full validation and prevents deployment of an older artifact", t => {
  const f = fixture(t);
  const [artifact] = pushedRevisions(f, ["app"]);
  f.write("scripts/us/acceptance/report.ts");
  const head = f.commit();
  assert.equal(f.pr(artifact.sha, head), "us");
  assert.equal(f.push(artifact.sha, head), "shared");
  assert.equal(f.publishes(), true);
  const api = pushApi(f, [artifact, { before: artifact.sha, sha: head }]);
  assert.equal(eligibility(f, artifact.sha, head, api), "deploy=false\n");
});

for (const { name, pushes, completion, published } of deploymentScenarios) {
  test(`deploy scope handles ${name}`, t => {
    const f = fixture(t);
    const revisions = pushedRevisions(f, pushes);
    const api = pushApi(f, revisions);
    const live = revisions.at(-1)?.sha ?? f.base;
    for (const index of completion) {
      const { sha, docs } = revisions[index];
      if (!docs) assert.equal(eligibility(f, sha, live, api), `deploy=${published.includes(index)}\n`);
    }
  });
}

test("deploy scope uses the main push range for a docs merge", t => {
  const f = fixture(t);
  const [{ sha: app }] = pushedRevisions(f, ["app"]);
  f.git("checkout", "-b", "docs", f.base);
  f.write("docs/updates.md");
  const docs = f.commit();
  f.git("checkout", "main");
  f.git("merge", "--no-ff", "docs", "-m", "Merge docs");
  const api = pushApi(f, [{ before: app, sha: f.git("rev-parse", "main") }]);
  assert.equal(eligibility(f, app, "main", api), "deploy=true\n");
  assert.equal(eligibility(f, docs, "main", api), "deploy=false\n", "only a main push head can publish");
});

interface Step {
  "continue-on-error"?: boolean | string;
  id?: string;
  uses?: string;
  run?: string;
  if?: string | boolean;
  with?: Record<string, unknown>;
  env?: Record<string, string>;
}
interface Concurrency {
  group: string;
  "cancel-in-progress"?: boolean | string;
  queue?: string;
}
interface Job {
  "continue-on-error"?: boolean | string;
  name?: string;
  needs?: string | string[];
  if?: Step["if"];
  outputs?: {
    browser_build?: string;
    dc_care_digest?: string;
    scope: string;
    validation_scope?: string;
    publish?: string;
    browser?: string;
    browser_reason?: string;
  };
  env?: Record<string, string>;
  permissions?: Record<string, string>;
  environment?: { name: string; url: string };
  concurrency?: Concurrency;
  steps: Step[];
}
const ci = parse(fs.readFileSync(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8")) as {
  on: { pull_request: unknown; push: { branches: string[] } };
  concurrency: Concurrency;
  jobs: Record<string, Job>;
};
const e2eFeatureJobs = [...e2eFeatureShardNames];
const smokeShards = ["features", "desktop", "responsive"];
const nodeShardJobs = shardNames;
const appJobs = ["node-static", ...nodeShardJobs, ...e2eFeatureJobs];
const dependencies = ["scope", "docs", ...appJobs];
const mainRef = "refs/heads/main";
const prRef = "refs/pull/1/merge";
const smokeScopes = ["ca", "shared"];
const appScopes = ["us", ...smokeScopes];
const allScopes = ["docs", "labeler", ...appScopes];
const scopeCommand = "node scripts/check-scope.mjs --event";
const docsCommand = "node scripts/check-docs.mjs";
const staticCommands = [
  "npm ci",
  "npm run lint",
  "npm run typecheck",
  "npm run build",
  "npm run size",
  "npm run e2e:inventory",
];
const labelerCommand = "node --import tsx --test tests/needs-human.test.ts";
const firstShardCommand = `if [[ "$TEST_SCOPE" == labeler ]]; then
  ${labelerCommand}
else
  node scripts/test-shards.ts "$GITHUB_JOB" "$TEST_SCOPE"
fi
`;
const nodeShardCommands = ["npm ci", 'npm run test:shard -- "$GITHUB_JOB" "$TEST_SCOPE"'];
const countryLinksCommand = 'npm run e2e:country-links -- "$GITHUB_JOB" "$TEST_SCOPE"';
const installCommand = "npx playwright install --with-deps --only-shell chromium";

const shardExpression = ci.jobs.scope.outputs?.scope;
assert.ok(shardExpression);
const shardScopes = new Map(
  allScopes.map(scope => [
    scope,
    vm.runInNewContext(shardExpression.slice(3, -2), { steps: { scope: { outputs: { scope } } } }),
  ]),
);

function active(
  condition: Step["if"],
  {
    scope,
    jobId = "",
    ref = mainRef,
    check = "success",
    cacheHit = "",
    publish = "",
    publishArtifact = "true",
  }: {
    jobId?: string;
    scope: string;
    ref?: string;
    check?: string;
    cacheHit?: string;
    publish?: string;
    publishArtifact?: string;
  },
  env: Job["env"] = {},
) {
  if (typeof condition !== "string") return condition ?? true;
  const expression = condition
    .replace(/^\s*\$\{\{([\s\S]*?)\}\}\s*$/, "$1")
    .replaceAll("steps.browser-cache.outputs.cache-hit", 'steps["browser-cache"].outputs["cache-hit"]');
  return Boolean(
    vm.runInNewContext(expression, {
      env,
      startsWith: (value: string, prefix: string) => value.startsWith(prefix),
      github: { job: jobId, ref, event_name: ref === mainRef ? "push" : "pull_request" },
      needs: {
        scope: { outputs: { scope: shardScopes.get(scope), validation_scope: scope, publish: publishArtifact } },
        check: { outputs: { scope, publish: publishArtifact }, result: check },
      },
      steps: { "browser-cache": { outputs: { "cache-hit": cacheHit } }, current: { outputs: { deploy: publish } } },
      success: () => true,
      failure: () => false,
      cancelled: () => false,
      always: () => true,
    }),
  );
}

function assertRequiredStepsRun(jobs: Record<string, Job>) {
  const requireStep = (jobId: string, commandOrId: string, scopes: string[], cacheMissOnly = false) => {
    const job = jobs[jobId];
    assert.equal(job["continue-on-error"], undefined, jobId);
    const label = `${jobId}: ${commandOrId}`;
    const step = job.steps.find(step => step.run === commandOrId || step.id === commandOrId);
    assert.ok(step, `${jobId}: missing ${commandOrId}`);
    assert.equal(step["continue-on-error"], undefined, label);
    if (commandOrId === countryLinksCommand) {
      const expected: Step = {
        run: countryLinksCommand,
        env: {
          // biome-ignore lint/suspicious/noTemplateCurlyInString: GitHub Actions expression.
          TEST_SCOPE: "${{ needs.scope.outputs.validation_scope }}",
          // biome-ignore lint/suspicious/noTemplateCurlyInString: GitHub Actions expression.
          DC_CARE_DIGEST: "${{ needs.node-static.outputs.dc_care_digest }}",
        },
      };
      assert.deepEqual(step, expected, label);
    }
    for (const ref of [prRef, mainRef]) {
      for (const scope of allScopes) {
        for (const cacheHit of ["", "false", "true"]) {
          const expected = scopes.includes(scope) && (!cacheMissOnly || cacheHit !== "true");
          const context = { jobId, ref, scope, cacheHit };
          assert.equal(
            active(job.if, context) && active(step.if, context, job.env),
            expected,
            `${label} must ${expected ? "run" : "skip"} on ${ref} (scope=${scope}, cache-hit=${cacheHit})`,
          );
        }
      }
    }
  };
  requireStep("scope", scopeCommand, allScopes);
  requireStep("docs", docsCommand, ["docs"]);
  for (const command of staticCommands) requireStep("node-static", command, ["labeler", ...appScopes]);
  for (const command of ["npm ci", firstShardCommand]) requireStep("node-tests-1", command, ["labeler", ...appScopes]);
  for (const job of nodeShardJobs.slice(1)) {
    for (const command of nodeShardCommands) requireStep(job, command, appScopes);
  }
  requireStep("node-static", "browser-build", appScopes);
  for (const jobId of e2eFeatureJobs) {
    for (const command of ["npm ci", "browser-build", "playwright", "browser-cache", countryLinksCommand]) {
      requireStep(jobId, command, appScopes);
    }
    requireStep(jobId, installCommand, appScopes, true);
  }
  for (const scope of allScopes) {
    const plan = appScopes.includes(scope) ? planBrowserJobs(scope) : [];
    const activeJobs = e2eFeatureJobs.filter(jobId => active(jobs[jobId].if, { scope, jobId }));
    assert.deepEqual(plan.map(job => job.name).sort(), activeJobs.sort(), scope);
    assertSmokeCommands(plan, scope);
  }
}

function assertSmokeCommands(plan: ReturnType<typeof planBrowserJobs>, scope: string) {
  const ran = plan.flatMap(job =>
    job.commands.filter(([path]) => path === "tests/e2e/smoke.mjs").map(command => [job.name, ...command]),
  );
  const expected = smokeScopes.includes(scope)
    ? smokeShards.map(shard => [
        shard === "desktop" ? "e2e-desktop" : "e2e-responsive",
        "tests/e2e/smoke.mjs",
        "--shard",
        shard,
      ])
    : [];
  assert.deepEqual(ran.sort(), expected.sort(), `${scope} must run each smoke shard exactly once`);
}

test("local and CI labeler checks run static validation and just the labeler test", () => {
  const { scripts } = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.deepEqual(scripts["check:labeler"].split(" && "), [...staticCommands.slice(1), labelerCommand]);
  assert.equal(scripts["test:shard"], "node scripts/test-shards.ts");
  for (const scope of allScopes) assert.equal(shardScopes.get(scope), scope === "labeler" ? "docs" : scope);
  const activeJobs = dependencies.filter(job => active(ci.jobs[job].if, { scope: "labeler" }));
  assert.deepEqual(activeJobs, ["scope", "node-static", "node-tests-1"]);
});

test("docs and application jobs are gated by scope, with static checks and parallel Node and browser shards", () => {
  assert.equal(ci.on.pull_request, null, "required workflow must not exclude Markdown paths");
  assert.deepEqual(ci.on.push, { branches: ["main"] });
  const { scope, docs, check, deploy } = ci.jobs;
  // biome-ignore lint/suspicious/noTemplateCurlyInString: GitHub Actions expression, not JavaScript interpolation.
  assert.equal(scope.outputs?.validation_scope, "${{ steps.scope.outputs.scope }}");
  // biome-ignore lint/suspicious/noTemplateCurlyInString: GitHub Actions expression.
  assert.equal(scope.outputs?.publish, "${{ steps.scope.outputs.publish }}");
  // biome-ignore lint/suspicious/noTemplateCurlyInString: GitHub Actions expression.
  assert.equal(check.outputs?.publish, "${{ needs.scope.outputs.publish }}");
  assert.equal(scope.steps.find(step => step.id === "scope")?.run, scopeCommand);
  assert.equal(scope.steps.find(step => step.uses?.startsWith("actions/checkout@"))?.with?.["fetch-depth"], 0);
  assert.equal(docs.needs, "scope");
  assert.deepEqual(
    docs.steps.flatMap(step => step.run ?? []),
    [docsCommand],
  );
  assert.equal(active(docs.if, { scope: "docs" }), true);
  for (const scope of appScopes) assert.equal(active(docs.if, { scope }), false);

  for (const job of appJobs) {
    const app = ci.jobs[job];
    assert.deepEqual(app.needs, e2eFeatureJobs.includes(job) ? ["scope", "node-static"] : "scope", job);
    assert.equal(active(app.if, { scope: "docs" }), false, job);
    assert.equal(active(app.if, { scope: "shared" }), true, job);
    const checkout = app.steps.find(step => step.uses?.startsWith("actions/checkout@"));
    assert.ok(checkout, job);
    assert.equal(checkout.with?.ref, undefined, `${job} must check out the workflow revision`);
  }
  for (const [jobId, commands] of [
    ["node-static", staticCommands] as const,
    ["node-tests-1", ["npm ci", firstShardCommand]] as const,
    ...nodeShardJobs.slice(1).map(job => [job, nodeShardCommands] as const),
  ]) {
    if (nodeShardJobs.includes(jobId)) {
      // biome-ignore lint/suspicious/noTemplateCurlyInString: GitHub Actions expression.
      assert.equal(ci.jobs[jobId].steps.at(-1)?.env?.TEST_SCOPE, "${{ needs.scope.outputs.validation_scope }}");
    }
    assert.deepEqual(
      ci.jobs[jobId].steps.flatMap(step => step.run ?? []),
      commands,
      jobId,
    );
  }
  for (const jobId of e2eFeatureJobs) {
    const job = ci.jobs[jobId];
    assert.equal(job.env?.E2E_COUNTRY_SHARD, undefined, jobId);
    assert.equal(job.env?.E2E_SHARD, undefined, jobId);
    const commands = job.steps.flatMap(step => step.run ?? []);
    assert.deepEqual(
      commands.filter(run => run.includes("npm run e2e")),
      [countryLinksCommand],
      jobId,
    );
    assert.equal(commands.at(-1), countryLinksCommand, jobId);
  }
  assertRequiredStepsRun(ci.jobs);

  assert.equal(deploy.needs, "check");
  const publish = check.steps.slice(1);
  assert.equal(publish.at(-1)?.with?.path, "dist");
  assert.ok(publish.at(-1)?.uses?.startsWith("actions/upload-pages-artifact@"));
  for (const condition of [...publish.map(step => step.if), deploy.if]) {
    for (const scope of allScopes) {
      assert.equal(active(condition, { scope }), scope === "shared");
      assert.equal(active(condition, { scope, ref: prRef }), false);
    }
    assert.equal(active(condition, { scope: "shared", publishArtifact: "false" }), false);
  }
  assert.equal(active(deploy.if, { scope: "shared", check: "failure" }), false);
});

test("main pushes validate independently while updates to the same PR supersede each other", () => {
  const { group, "cancel-in-progress": cancel } = ci.concurrency;
  const resolve = (event_name: string, ref: string, run_id: number) => {
    const context = { github: { event_name, ref, run_id } };
    const key = group.replace(/\$\{\{(.*?)\}\}/g, (_, expression) => String(vm.runInNewContext(expression, context)));
    const shouldCancel = typeof cancel === "string" ? vm.runInNewContext(cancel.slice(3, -2), context) : cancel;
    return { key, shouldCancel };
  };
  const first = resolve("push", mainRef, 41);
  const second = resolve("push", mainRef, 42);
  assert.notEqual(first.key, second.key);
  assert.equal(first.shouldCancel, false);
  assert.equal(second.shouldCancel, false);
  const pr = resolve("pull_request", prRef, 43);
  assert.equal(pr.shouldCancel, true);
  assert.equal(pr.key, resolve("pull_request", prRef, 44).key);
  assert.notEqual(pr.key, resolve("pull_request", "refs/pull/2/merge", 45).key);
  assert.notEqual(pr.key, first.key);
  for (const [name, job] of Object.entries(ci.jobs)) {
    if (name !== "deploy") assert.equal(job.concurrency, undefined, `${name} must not queue across runs`);
  }
});

const { deploy } = ci.jobs;
const [checkout, setup, current, deployment] = deploy.steps;
test("Pages deploys one at a time and checks main after checking out the artifact revision", () => {
  assert.deepEqual(deploy.concurrency, { group: "pages-deploy", queue: "max" });
  assert.equal(deploy.permissions?.contents, "read");
  assert.equal(deploy.permissions?.actions, "read");
  assert.equal(deploy.permissions?.checks, "read");
  assert.equal(deploy.permissions?.deployments, "read");
  assert.ok(checkout.uses?.startsWith("actions/checkout@"));
  assert.deepEqual(checkout.with, { "fetch-depth": 0 });
  assert.ok(setup.uses?.startsWith("actions/setup-node@"));
  assert.equal(setup.with?.["node-version-file"], ".node-version");
  assert.equal(current.id, "current");
  assert.equal(current.if, undefined);
  assert.ok(current.run);
  assert.ok(deployment.uses?.startsWith("actions/deploy-pages@"));
  assert.equal(deployment.if, "steps.current.outputs.deploy == 'true'");
  // biome-ignore lint/suspicious/noTemplateCurlyInString: GitHub Actions records the URL only when Pages publishes.
  assert.deepEqual(deploy.environment, { name: "github-pages", url: "${{ steps.deployment.outputs.page_url }}" });
});

function runDeployGuard(f: ReturnType<typeof fixture>, sha: string, api: NodeJS.ProcessEnv = {}) {
  assert.ok(current.run);
  f.git("checkout", "--detach", sha);
  f.write("scripts/check-scope.mjs", fs.readFileSync(script, "utf8"));
  const output = path.resolve(f.repo, "..", "output.txt");
  fs.writeFileSync(output, "");
  const result: SpawnSyncReturns<string> = spawnSync("bash", ["-e", "-c", `node() { "$NODE" "$@"; }\n${current.run}`], {
    cwd: f.repo,
    env: { ...process.env, ...api, NODE: process.execPath, GITHUB_SHA: sha, GITHUB_OUTPUT: output },
    encoding: "utf8",
  });
  assert.ifError(result.error);
  return { result, output: fs.readFileSync(output, "utf8") };
}

for (const { name, pushes, completion, published } of deploymentScenarios) {
  test(`Pages workflow handles ${name}`, t => {
    const f = fixture(t);
    const revisions = pushedRevisions(f, pushes);
    const api = pushApi(f, revisions);
    f.git("remote", "add", "origin", ".");
    const deployments = [];
    let lastPublished = f.base;
    for (const index of completion) {
      const { sha, docs } = revisions[index];
      f.git("update-ref", "refs/remotes/origin/main", f.base); // stale checkout before the locked fetch
      const scope = "shared";
      if (!active(deploy.if, { scope, publishArtifact: String(!docs) })) continue;
      const { result, output } = runDeployGuard(f, sha, {
        ...api,
        TEST_DEPLOYMENTS: deploymentHistory([deploymentRecord(lastPublished)]),
      });
      assert.equal(result.status, 0, result.stderr);
      assert.match(output, /^deploy=(true|false)\n$/);
      if (active(deployment.if, { scope, publish: output.trim().split("=")[1] })) {
        deployments.push(index);
        lastPublished = sha;
      }
    }
    assert.deepEqual(deployments, published);
  });
}

test("a docs push with an unavailable diff blocks an older deployment once published", t => {
  const f = fixture(t);
  const [app, docs] = pushedRevisions(f, ["app", "docs"]);
  f.git("remote", "add", "origin", ".");
  const api = pushApi(f, [app, docs]);
  const git = path.resolve(f.repo, "../bin/git");
  fs.writeFileSync(git, '#!/bin/sh\nif [ "$1" = diff ]; then exit 1; fi\nexec "$TEST_GIT" "$@"\n', { mode: 0o755 });
  const full = f.run(["--event"], "push", { before: app.sha, after: docs.sha }, f.repo, {
    PATH: api.PATH,
    TEST_GIT: execFileSync("which", ["git"], { encoding: "utf8" }).trim(),
  });
  fs.unlinkSync(git);
  assert.equal(full, "shared");
  assert.equal(f.publishes(), true, "an unavailable diff may publish after full validation");
  assert.equal(active(deploy.if, { scope: full, publishArtifact: String(f.publishes()) }), true);
  const newer = runDeployGuard(f, docs.sha, api);
  assert.equal(newer.result.status, 0, newer.result.stderr);
  assert.equal(newer.output, "deploy=true\n");
  assert.equal(f.push(app.sha, docs.sha), "shared");
  assert.equal(f.publishes(), false, "the push diff is available again");
  const older = runDeployGuard(f, app.sha, {
    ...api,
    TEST_DEPLOYMENTS: deploymentHistory([deploymentRecord(docs.sha, [deploymentStatus("SUCCESS", 1)])]),
  });
  assert.equal(older.result.status, 0, older.result.stderr);
  assert.equal(older.output, "deploy=false\n");
  assert.match(older.result.stderr, /not a strict descendant of published commit/);
});

test("Pages requires a strict descendant of the last real publication by completion time", t => {
  const f = fixture(t);
  const [older, published, next] = pushedRevisions(f, ["app", "docs", "app"]);
  f.git("checkout", "-b", "diverged", older.sha);
  f.write("docs/branch.md");
  const diverged = f.commit();
  f.git("checkout", "main");
  f.git("remote", "add", "origin", ".");
  const api = {
    ...pushApi(f, [older, published, next]),
    TEST_LATEST_COMPLETED: JSON.stringify({ commitOid: next.sha, latestStatus: deploymentStatus("SUCCESS", 5, null) }),
    TEST_DEPLOYMENTS: deploymentHistory(
      [
        deploymentRecord(next.sha, [deploymentStatus("SUCCESS", 5, null), deploymentStatus("FAILURE", 4)]),
        deploymentRecord(older.sha, [deploymentStatus("INACTIVE", 3, null), deploymentStatus("SUCCESS", 1)]),
      ],
      [deploymentRecord(published.sha, [deploymentStatus("SUCCESS", 2)])],
    ),
  };
  for (const sha of [older.sha, published.sha, diverged]) {
    const { result, output } = runDeployGuard(f, sha, api);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(output, "deploy=false\n", sha);
    assert.match(result.stderr, new RegExp(`not a strict descendant of published commit ${published.sha}`));
  }
  const { result, output } = runDeployGuard(f, next.sha, api);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(output, "deploy=true\n");
});

test("Pages permits the first eligible publication after complete history confirms there is no prior publication", t => {
  const f = fixture(t);
  const [older, app] = pushedRevisions(f, ["app", "app"]);
  f.git("remote", "add", "origin", ".");
  const api = pushApi(f, [older, app]);
  const skipped = deploymentRecord(older.sha, [deploymentStatus("SUCCESS", 1, null)]);
  const histories = [deploymentHistory([]), deploymentHistory([], [skipped])];
  for (const TEST_DEPLOYMENTS of histories) {
    const first = runDeployGuard(f, app.sha, { ...api, TEST_DEPLOYMENTS });
    assert.equal(first.result.status, 0, first.result.stderr);
    assert.equal(first.output, "deploy=true\n");
    const superseded = runDeployGuard(f, older.sha, { ...api, TEST_DEPLOYMENTS });
    assert.equal(superseded.result.status, 0, superseded.result.stderr);
    assert.equal(superseded.output, "deploy=false\n");
  }
});

test("Pages stops reading history when the latest completed deployment is a verified publication", t => {
  const f = fixture(t);
  const [app] = pushedRevisions(f, ["app"]);
  f.git("remote", "add", "origin", ".");
  const trace = path.resolve(f.repo, "../api-requests.txt");
  const { result, output } = runDeployGuard(f, app.sha, {
    ...pushApi(f, [app]),
    TEST_DEPLOYMENTS: "no history requests expected",
    TEST_DEPLOYMENT_TRACE: trace,
    TEST_LATEST_COMPLETED: JSON.stringify({ commitOid: f.base, latestStatus: deploymentStatus() }),
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(output, "deploy=true\n");
  assert.equal(fs.readFileSync(trace, "utf8"), "latest\n");
});

test("Pages walks history one page at a time and retries a transient error on the same page", t => {
  const f = fixture(t);
  const [app] = pushedRevisions(f, ["app"]);
  f.git("remote", "add", "origin", ".");
  const trace = path.resolve(f.repo, "../api-requests.txt");
  const { result, output } = runDeployGuard(f, app.sha, {
    ...pushApi(f, [app]),
    TEST_DEPLOYMENTS: deploymentHistory([], [deploymentRecord(f.base)]),
    TEST_DEPLOYMENT_TRACE: trace,
    TEST_FAIL_REQUEST: "1",
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(output, "deploy=true\n");
  assert.match(result.stderr, /lookup attempt 1 failed\. Retrying in 1000 ms/);
  assert.equal(fs.readFileSync(trace, "utf8"), "latest\n0\n1\n1\n");
});

test("Pages fails the deploy job if the deployment API is still unavailable after three attempts", t => {
  const f = fixture(t);
  const [app] = pushedRevisions(f, ["app"]);
  f.git("remote", "add", "origin", ".");
  const trace = path.resolve(f.repo, "../api-requests.txt");
  const { result, output } = runDeployGuard(f, app.sha, {
    ...pushApi(f, [app]),
    TEST_DEPLOYMENTS: "",
    TEST_DEPLOYMENT_TRACE: trace,
  });
  assert.equal(result.status, 1, result.stderr);
  assert.equal(output, "");
  assert.match(result.stderr, /lookup attempt 2 failed\. Retrying in 2000 ms/);
  assert.match(
    result.stderr,
    /Could not verify Pages deployment history after 3 attempts\. Deployments API unavailable/,
  );
  assert.equal(fs.readFileSync(trace, "utf8"), "latest\nlatest\nlatest\n");
});

test("Pages fails the deploy job when the published commit is missing locally", t => {
  const f = fixture(t);
  const [app] = pushedRevisions(f, ["app"]);
  f.git("remote", "add", "origin", ".");
  const { result, output } = runDeployGuard(f, app.sha, {
    ...pushApi(f, [app]),
    TEST_DEPLOYMENTS: deploymentHistory([deploymentRecord("f".repeat(40))]),
  });
  assert.equal(result.status, 1, result.stderr);
  assert.equal(output, "");
  assert.match(result.stderr, /Could not verify Pages deployment ancestry/);
});

test("Pages workflow fails before publication when the live main fetch fails", t => {
  const f = fixture(t);
  const { result, output } = runDeployGuard(f, f.base);
  assert.notEqual(result.status, 0);
  assert.equal(output, "");
});

test("Pages workflow fails before publication when a push boundary is invalid", t => {
  const f = fixture(t);
  const [app, docs] = pushedRevisions(f, ["app", "docs"]);
  f.git("remote", "add", "origin", ".");
  const api = pushApi(f, [{ before: docs.sha, sha: docs.sha }]);
  const { result, output } = runDeployGuard(f, app.sha, api);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Invalid main push range/);
  assert.equal(output, "");
});

for (const [description, condition] of [
  ["removed", undefined],
  ["disabled", false],
  // biome-ignore lint/suspicious/noTemplateCurlyInString: GitHub Actions expression, not JavaScript interpolation.
  ["guarded off on PRs", "${{ github.ref == 'refs/heads/main' }}"],
] as const) {
  test(`workflow step validation rejects a shard with its browser step ${description}`, () => {
    const jobs = structuredClone(ci.jobs);
    const job = jobs["e2e-desktop"];
    const index = job.steps.findIndex(step => step.run === countryLinksCommand);
    assert.ok(index >= 0);
    const replacement = condition === undefined ? [] : [{ ...job.steps[index], if: condition }];
    job.steps = job.steps.toSpliced(index, 1, ...replacement);
    assert.throws(() => assertRequiredStepsRun(jobs), {
      name: "AssertionError",
      message: condition === undefined ? /e2e-desktop: missing npm run e2e/ : /e2e-desktop: npm run e2e:country-links/,
    });
  });
}

for (const [description, change] of [
  ["dropped", () => []],
  ["masked", command => [[...command, "||", "true"]]],
  ["duplicated", command => [command, command]],
] as [string, (command: string[]) => string[][]][]) {
  test(`workflow step validation rejects the features smoke shard ${description}`, () => {
    const plan = planBrowserJobs("shared");
    for (const job of plan) {
      job.commands = job.commands.flatMap(command => (command[2] === "features" ? change(command) : [command]));
    }
    assert.throws(() => assertSmokeCommands(plan, "shared"), /must run each smoke shard exactly once/);
  });
}

test("a smoke shard repeated by another job is rejected", () => {
  const plan = planBrowserJobs("shared");
  const desktop = plan.find(job => job.name === "e2e-desktop");
  assert.ok(desktop);
  desktop.commands[0] = ["tests/e2e/smoke.mjs", "--shard", "responsive"];
  assert.throws(() => assertSmokeCommands(plan, "shared"), /must run each smoke shard exactly once/);
});

test("a full run starts at most 20 jobs at once, GitHub's limit for this account", () => {
  assert.ok(appJobs.length <= 20, `${appJobs.length} jobs start together`);
  // Include scope, the final gate and a possible main deployment.
  assert.ok(appJobs.length + 3 <= 20);
});

test("every browser job uses the exact build that passed static validation", () => {
  const producer = ci.jobs["node-static"];
  const upload = producer.steps.at(-1);
  assert.equal(upload?.id, "browser-build");
  assert.equal(upload.uses, "actions/upload-artifact@v7");
  assert.equal(upload.with?.path, "dist\ntest-results/dc-care.json");
  const build = producer.steps.find(step => step.id === "build");
  assert.equal(build?.run, "npm run build");
  assert.equal(build?.env?.PREPARE_DC_CARE, "1");
  // biome-ignore lint/suspicious/noTemplateCurlyInString: GitHub Actions expression.
  assert.equal(producer.outputs?.dc_care_digest, "${{ steps.build.outputs.dc_care_digest }}");
  assert.equal(upload.with?.["if-no-files-found"], "error");
  assert.equal(
    producer.outputs?.browser_build,
    // biome-ignore lint/suspicious/noTemplateCurlyInString: GitHub Actions expression.
    "${{ steps.browser-build.outputs.artifact-id }}",
  );
  for (const id of e2eFeatureJobs) {
    const job = ci.jobs[id];
    const download = job.steps.find(step => step.id === "browser-build");
    assert.equal(download?.uses, "actions/download-artifact@v8", id);
    const guard = job.steps[job.steps.indexOf(download) - 1];
    assert.equal(guard?.id, "require-browser-build", id);
    assert.equal(guard.if, undefined, id);
    assert.equal(guard["continue-on-error"], undefined, id);
    const script = guard.run;
    assert.ok(script, id);
    assert.equal(guard.env?.BROWSER_BUILD_ID, download.with?.["artifact-ids"], id);
    const check = (value: string) =>
      spawnSync("bash", ["-e", "-c", script], { encoding: "utf8", env: { BROWSER_BUILD_ID: value } });
    const missing = check("");
    assert.equal(missing.status, 1, id);
    assert.match(missing.stderr, /empty browser build artifact ID/, id);
    assert.equal(check("12345").status, 0, id);
    assert.deepEqual(download.with, {
      // biome-ignore lint/suspicious/noTemplateCurlyInString: GitHub Actions expression.
      "artifact-ids": "${{ needs.node-static.outputs.browser_build }}",
      "merge-multiple": true,
      path: ".",
    });
    assert.ok(job.steps.indexOf(download) < job.steps.findIndex(step => step.run === countryLinksCommand));
    assert.ok(!job.steps.some(step => step.run === "npm run build"));
  }
});

for (const [description, override] of [
  ["continue-on-error", { "continue-on-error": true }],
  ["masked exit", { run: `${countryLinksCommand} || true` }],
  ["always", { if: "always()" }],
  ["wrong scope", { env: { TEST_SCOPE: "us" } }],
  ["duplicate shard", { env: { E2E_COUNTRY_SHARD: "e2e-features-2" } }],
] as const) {
  test(`feature contract rejects ${description}`, () => {
    const jobs = structuredClone(ci.jobs);
    const job = jobs["e2e-features-3"];
    job.steps = job.steps.map(step => (step.run === countryLinksCommand ? { ...step, ...override } : step));
    assert.throws(() => assertRequiredStepsRun(jobs), /e2e-features-3/);
  });
}

test("the required check reports and requires exactly the successful jobs for the scope", () => {
  const { check } = ci.jobs;
  assert.equal(check.name ?? "check", "check");
  // biome-ignore lint/suspicious/noTemplateCurlyInString: GitHub Actions expression, not JavaScript interpolation.
  assert.equal(check.if, "${{ always() }}");
  assert.deepEqual(check.needs, dependencies);
  // biome-ignore lint/suspicious/noTemplateCurlyInString: GitHub Actions expression, not JavaScript interpolation.
  assert.equal(check.outputs?.scope, "${{ needs.scope.outputs.validation_scope }}");
  const gate = check.steps[0];
  assert.equal(check["continue-on-error"], undefined);
  assert.equal(gate["continue-on-error"], undefined);
  assert.equal(gate.if, undefined);
  assert.ok(gate.run);
  assert.ok(gate.env);
  const bindings = Object.entries(gate.env);
  const resultJobs = bindings.flatMap(([, value]) => value.match(/^\$\{\{ needs\.([\w-]+)\.result \}\}$/)?.[1] ?? []);
  assert.deepEqual(resultJobs.sort(), [...dependencies].sort());
  const verify = (scope: string, results: Record<string, string>) => {
    const env = Object.fromEntries(
      bindings.map(([key, value]) => {
        const job = value.match(/^\$\{\{ needs\.([\w-]+)\.result \}\}$/)?.[1];
        // biome-ignore lint/suspicious/noTemplateCurlyInString: GitHub Actions expression, not JavaScript interpolation.
        assert.ok(job || value === "${{ needs.scope.outputs.validation_scope }}", value);
        return [key, job ? results[job] : scope];
      }),
    );
    const result = spawnSync("bash", ["-e", "-o", "pipefail", "-c", gate.run ?? ""], {
      env: { ...process.env, ...env },
      encoding: "utf8",
    });
    assert.ifError(result.error);
    return result;
  };
  for (const scope of ["", "unexpected"]) {
    assert.equal(verify(scope, Object.fromEntries(dependencies.map(job => [job, "success"]))).status, 1);
  }
  for (const scope of allScopes) {
    const required = new Set(["scope"]);
    if (scope === "docs") required.add("docs");
    else if (scope === "labeler") required.add("node-static").add("node-tests-1");
    else {
      for (const job of ["node-static", ...nodeShardJobs]) required.add(job);
      for (const job of e2eFeatureJobs) required.add(job);
    }
    const expected = Object.fromEntries(dependencies.map(job => [job, required.has(job) ? "success" : "skipped"]));
    assert.equal(verify(scope, expected).status, 0);
    for (const job of dependencies) {
      for (const status of ["success", "skipped", "failure", "cancelled", ""].filter(
        value => value !== expected[job],
      )) {
        const result = verify(scope, { ...expected, [job]: status });
        assert.equal(result.status, 1, `${scope}: ${job} ${status || "missing"}`);
        assert.ok(result.stderr.startsWith(`${job}: expected ${expected[job]}`), result.stderr);
      }
    }
  }
});

test("browser selection reports skip only for provably non-browser PR changes and always runs on main", t => {
  const skipCases: [string, string[], RegExp][] = [
    ["golden JSON snapshot only", ["tests/golden/2026.json"], /golden-data.*TODO:/],
    [
      "verification docs and source captures only",
      [["docs", "verification", "2026", "us", "p730.md"].join("/"), usCapture],
      /verification-docs.*TODO:/,
    ],
    ["Markdown docs only", ["README.md", "docs/SCOPE.md"], /docs.*TODO:/],
    [
      "snapshot plus verification docs",
      ["tests/golden/regional-carbon.json", usCapture],
      /golden-data, verification-docs.*TODO:/,
    ],
  ];
  for (const [label, files, reasonPattern] of skipCases) {
    const f = fixture(t);
    for (const file of files) f.write(file);
    f.run([f.base, "HEAD"]);
    assert.equal(f.browser().decision, "skip", `${label} (local)`);
    assert.match(f.browser().reason, reasonPattern, `${label} (local reason)`);
    f.commit();
    f.pr();
    assert.equal(f.browser().decision, "skip", `${label} (PR)`);
    assert.match(f.browser().reason, reasonPattern, `${label} (PR reason)`);
    f.push();
    assert.equal(f.browser().decision, "run", `${label} (main push must always run)`);
    assert.match(f.browser().reason, /main push always runs all browser jobs/, `${label} (main push reason)`);
  }
});

test("browser selection runs for country-link inventory inputs by name or content", t => {
  const verification = ["docs", "verification"].join("/");
  // Construct the import so the planner does not discover this test itself as a browser spec.
  const loadBrowser = ["import", '"playwright";'].join(" ");
  for (const [file, content] of [
    ["tests/invariants.test.ts", "export {};"],
    ["tests/reference/us/2026.test.ts", "export {};"],
    ["tests/us/probe.test.ts", loadBrowser],
    ["tests/us/browser/probe.test.ts", "export {};"],
    [`${verification}/138-senior-credit-rules/calculate.mjs`, loadBrowser],
    [`${verification}/probe.spec.mjs`, "export {};"],
    [`${verification}/probe.CTS`, loadBrowser],
    [`${verification}/.probe`, loadBrowser],
    ["docs/nested/.md", loadBrowser],
  ]) {
    const f = fixture(t);
    f.write(file, content);
    f.commit();
    f.pr();
    assert.equal(f.browser().decision, "run", file);
  }
});

test("browser selection fails safe to run on src, data, build, browser harness, unknown paths and renames", t => {
  const runCases: [string, string, RegExp][] = [
    ["src engine change", "src/engine/compute.ts", /^src: src\/engine\/compute\.ts$/],
    ["src US change", "src/us/engine/federal.ts", /^src: src\/us\/engine\/federal\.ts$/],
    ["src UI change", "src/ui/app.ts", /^src: src\/ui\/app\.ts$/],
    ["CA data change", "data/years/2026/federal.yaml", /^data: data\/years\/2026\/federal\.yaml$/],
    ["CPI data change", "data/cpi.yaml", /^data: data\/cpi\.yaml$/],
    ["US data change", "data/us/2026/west/CA.yaml", /^data: data\/us\/2026\/west\/CA\.yaml$/],
    ["asset change", "assets/flags/ca.png", /^assets: assets\/flags\/ca\.png$/],
    ["build script change", "scripts/build.ts", /^build-config: scripts\/build\.ts$/],
    ["package.json change", "package.json", /^build-config: package\.json$/],
    ["lockfile change", "package-lock.json", /^build-config: package-lock\.json$/],
    ["e2e Node test", "tests/e2e/probe.test.ts", /^browser-harness: tests\/e2e\/probe\.test\.ts$/],
    ["golden package metadata", "tests/golden/package.json", /^unknown: tests\/golden\/package\.json$/],
    ["unknown golden JSON", "tests/golden/new.json", /^unknown: tests\/golden\/new\.json$/],
    ["e2e spec change", "tests/e2e/smoke.mjs", /^browser-harness: tests\/e2e\/smoke\.mjs$/],
    [
      "US browser spec change",
      "tests/us/p9b/edit-household.mjs",
      /^browser-harness: tests\/us\/p9b\/edit-household\.mjs$/,
    ],
    [
      "browser fixture JSON change",
      "tests/us/p8b/households.json",
      /^browser-harness: tests\/us\/p8b\/households\.json$/,
    ],
    ["golden adapter imported by e2e", "tests/golden/adapter.ts", /^browser-harness: tests\/golden\/adapter\.ts$/],
    ["e2e shard planner change", "scripts/e2e-shards.ts", /^browser-harness: scripts\/e2e-shards\.ts$/],
    ["CI workflow change", ".github/workflows/ci.yml", /^browser-harness: \.github\/workflows\/ci\.yml$/],
    ["check-scope script change", "scripts/check-scope.mjs", /^browser-harness: scripts\/check-scope\.mjs$/],
    ["unknown top-level path", "unknown/path", /^unknown: unknown\/path$/],
    ["unknown script path", "scripts/new.mjs", /^unknown: scripts\/new\.mjs$/],
    ["unknown non-test fixture under tests/us", "tests/us/sub/input.yaml", /^unknown: tests\/us\/sub\/input\.yaml$/],
    ["newline-injected filename", "docs/looks.md\ncode.ts", /^unknown: "docs\/looks\.md\\ncode\.ts"$/],
  ];
  for (const [label, file, reasonPattern] of runCases) {
    const f = fixture(t);
    // Combine with a safe document so a single browser-relevant or unknown file must still force run.
    f.write("README.md");
    f.write(file);
    f.run([f.base, "HEAD"]);
    assert.equal(f.browser().decision, "run", `${label} (local)`);
    assert.match(f.browser().reason, reasonPattern, `${label} (local reason)`);
    f.commit();
    f.pr();
    assert.equal(f.browser().decision, "run", `${label} (PR)`);
    assert.match(f.browser().reason, reasonPattern, `${label} (PR reason)`);
  }

  // Renaming a browser-relevant file into a verification doc still reports run.
  const f = fixture(t);
  const renamed = ["docs", "verification", "app.txt"].join("/");
  fs.mkdirSync(path.dirname(path.join(f.repo, renamed)), { recursive: true });
  f.git("mv", "src/app.ts", renamed);
  f.commit();
  f.pr();
  assert.equal(f.browser().decision, "run");
  assert.match(f.browser().reason, /^src: src\/app\.ts$/);
});

test("browser selection fails safe to run when the baseline or event is missing or invalid", t => {
  const f = fixture(t);
  // Empty diff (base === head)
  f.pr();
  assert.equal(f.browser().decision, "run");
  assert.match(f.browser().reason, /no changed paths detected/);

  // Missing local base ref
  f.run(["missing-base", "HEAD"]);
  assert.equal(f.browser().decision, "run");
  assert.match(f.browser().reason, /missing or invalid baseline/);

  // Missing PR event commit IDs, unreachable base SHA, malformed JSON, unsupported event
  f.run(["--event"], "pull_request", {});
  assert.equal(f.browser().decision, "run");
  assert.match(f.browser().reason, /missing or invalid baseline: Missing event commit IDs/);

  f.pr("f".repeat(40));
  assert.equal(f.browser().decision, "run");
  assert.match(f.browser().reason, /missing or invalid baseline/);

  f.run(["--event"], "pull_request", "{");
  assert.equal(f.browser().decision, "run");
  assert.match(f.browser().reason, /missing or invalid baseline/);

  f.run(["--event"], "workflow_dispatch", {});
  assert.equal(f.browser().decision, "run");
  assert.match(f.browser().reason, /missing or invalid baseline: Unsupported event/);

  // Unrelated histories have no merge base
  f.git("checkout", "--orphan", "unrelated");
  f.git("rm", "-rf", ".");
  f.write("tests/invariants.test.ts");
  f.commit();
  f.pr();
  assert.equal(f.browser().decision, "run");
  assert.match(f.browser().reason, /missing or invalid baseline/);
});

test("CI reports browser selection to the job summary in reporting-only mode without skipping browser jobs", t => {
  const { scope } = ci.jobs;
  // biome-ignore lint/suspicious/noTemplateCurlyInString: GitHub Actions expression, not JavaScript interpolation.
  assert.equal(scope.outputs?.browser, "${{ steps.scope.outputs.browser }}");
  // biome-ignore lint/suspicious/noTemplateCurlyInString: GitHub Actions expression, not JavaScript interpolation.
  assert.equal(scope.outputs?.browser_reason, "${{ steps.scope.outputs.browser_reason }}");
  const reportStep = scope.steps.find(step => step.id === "browser-report");
  assert.ok(reportStep?.run, "scope job must include the browser-report step");
  assert.equal(reportStep.env?.SCOPE, scope.outputs?.validation_scope);
  assert.equal(reportStep.env?.BROWSER, scope.outputs?.browser);
  assert.equal(reportStep.env?.BROWSER_REASON, scope.outputs?.browser_reason);
  // biome-ignore lint/suspicious/noTemplateCurlyInString: GitHub Actions expression, not JavaScript interpolation.
  assert.equal(reportStep.env?.EVENT_NAME, "${{ github.event_name }}");
  assert.equal(reportStep.if, undefined, "browser-report must run unconditionally in scope");
  assert.equal(reportStep["continue-on-error"], undefined);

  // Confirm no browser job references the browser-selection output in reporting-only mode.
  for (const jobId of e2eFeatureJobs) {
    assert.ok(!String(ci.jobs[jobId].if ?? "").includes("browser"), `${jobId} must not skip in reporting-only mode`);
  }

  // Execute the reporting step and verify it writes the decision, reasons, and artifact TODO to GITHUB_STEP_SUMMARY.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tax-browser-report-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const summaryFile = path.join(dir, "summary.md");
  const result = spawnSync("bash", ["-e", "-o", "pipefail", "-c", reportStep.run], {
    env: {
      ...process.env,
      GITHUB_STEP_SUMMARY: summaryFile,
      EVENT_NAME: "pull_request",
      SCOPE: "ca",
      BROWSER: "skip",
      BROWSER_REASON:
        "only non-browser paths changed (golden-data); TODO: byte-identical artifact baseline check not yet implemented",
    },
    encoding: "utf8",
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  const summary = fs.readFileSync(summaryFile, "utf8");
  assert.match(summary, /Browser selection \(reporting-only\)/);
  assert.match(summary, /\*\*Decision:\*\* `skip`/);
  assert.match(summary, /\*\*Reasons:\*\* only non-browser paths changed \(golden-data\)/);
  assert.match(summary, /\*\*Artifact baseline check:\*\* TODO/);
});
