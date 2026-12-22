import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { type TestContext, test } from "node:test";
import { pathToFileURL } from "node:url";
import { parse } from "yaml";

const workflowPath = path.resolve(import.meta.dirname, "../.github/workflows/needs-human.yml");
const workflow = parse(fs.readFileSync(workflowPath, "utf8"));
const [step] = workflow.jobs.label.steps;
const addLabel = "api --silent --method POST repos/owner/repo/issues/42/labels -F labels[]=needs-human\n";

function fixture(t: TestContext) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "tax-needs-human-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const repo = path.join(root, "owner/repo.git");
  fs.mkdirSync(repo, { recursive: true });
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  const write = (name: string, content = "changed\n") => {
    fs.mkdirSync(path.dirname(path.join(repo, name)), { recursive: true });
    fs.writeFileSync(path.join(repo, name), content);
  };
  const commit = (message = "Fixture change") => {
    git("add", "-A");
    git("commit", "-m", message);
    return git("rev-parse", "HEAD");
  };
  git("init", "--initial-branch=main");
  git("config", "uploadpack.allowFilter", "true");
  git("config", "user.name", "Needs Human Test");
  git("config", "user.email", "test@example.invalid");
  write("README.md", "initial\n");
  write("docs/agents/existing.md", "initial\n");
  const base = commit("Initial");
  // Run the actual step against a local remote. Record gh calls without accessing GitHub.
  const runRaw = (baseSha: string, headSha: string) =>
    spawnSync("bash", ["-eo", "pipefail", "-c", `gh() { echo "$*"; }\n${step.run}`], {
      cwd: fs.mkdtempSync(path.join(root, "runner-")),
      encoding: "utf8",
      env: {
        PATH: process.env.PATH,
        HOME: root,
        GITHUB_SERVER_URL: pathToFileURL(root).href,
        GITHUB_REPOSITORY: "owner/repo",
        GH_TOKEN: "fixture",
        PR_NUMBER: "42",
        BASE_SHA: baseSha,
        HEAD_SHA: headSha,
      },
    });
  const pr = (baseSha = base, headSha = git("rev-parse", "HEAD")) => {
    const result = runRaw(baseSha, headSha);
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
    if (!result.stdout) return false;
    assert.equal(result.stdout, addLabel);
    return true;
  };
  return { repo, git, write, commit, base, runRaw, pr };
}

test("matches every human-merge path from AGENTS.md", t => {
  const matching = [
    "AGENTS.md",
    "CLAUDE.md",
    "docs/agents/orchestrator.md",
    "docs/agents/nested/deep.md",
    ".claude/settings.json",
    ".claude/agents/coder.md",
    ".claude/skills/foo/SKILL.md",
    ".codex/hooks.json",
    ".codex/nested/config.toml",
  ];
  for (const file of matching) {
    const f = fixture(t);
    f.write(file);
    const head = f.commit(`Touch ${file}`);
    assert.equal(f.pr(f.base, head), true, `expected ${file} to require needs-human`);
  }
});

test("ignores non-matching and prefix-colliding paths", t => {
  const f = fixture(t);
  const nonMatching = [
    "README.md",
    "docs/SCOPE.md",
    "docs/agents-extra/notes.md",
    "sub/AGENTS.md",
    "sub/CLAUDE.md",
    "AGENTS.md.bak",
    "CLAUDE.md.old",
    ".claude-other/settings.json",
    ".codex-other/hooks.json",
    "sub/.claude/settings.json",
    "sub/.codex/hooks.json",
    "src/engine/index.ts",
    ".github/workflows/ci.yml",
  ];
  for (const file of nonMatching) f.write(file);
  const head = f.commit("Touch unrelated files");
  assert.equal(f.pr(f.base, head), false);
});

test("catches deletions and renames into or out of human-merge paths", t => {
  const f1 = fixture(t);
  fs.unlinkSync(path.join(f1.repo, "docs/agents/existing.md"));
  assert.equal(f1.pr(f1.base, f1.commit("Delete agent doc")), true);

  const f2 = fixture(t);
  f2.git("mv", "docs/agents/existing.md", "docs/moved.md");
  assert.equal(f2.pr(f2.base, f2.commit("Move out of docs/agents")), true);

  const f3 = fixture(t);
  fs.mkdirSync(path.join(f3.repo, ".claude"), { recursive: true });
  f3.git("mv", "README.md", ".claude/moved.md");
  assert.equal(f3.pr(f3.base, f3.commit("Move into .claude")), true);
});

test("uses merge-base diff so unrelated base commits do not trigger needs-human", t => {
  const f = fixture(t);
  f.git("checkout", "-b", "feature");
  f.write("README.md", "feature change\n");
  const head = f.commit("Feature change");

  f.git("checkout", "main");
  f.write("AGENTS.md", "main change\n");
  const newBase = f.commit("Base touches AGENTS.md");

  assert.equal(f.pr(newBase, head), false);
});

test("labels the original event after a revert, even beyond 5,000 long changed paths", t => {
  const f = fixture(t);
  // Populate the index directly so the fixture needs only one blob and no extra working files.
  const blob = f.git("rev-parse", "HEAD:README.md");
  const entries = Array.from({ length: 5000 }, (_, i) => `100644 ${blob}\t000/${"x".repeat(215)}${i}\n`);
  execFileSync("git", ["update-index", "--index-info"], { cwd: f.repo, input: entries.join("") });
  f.git("commit", "--quiet", "-m", "Unrelated files");
  f.git("update-index", "--add", "--cacheinfo", `100644,${blob},CLAUDE.md`);
  f.git("commit", "-m", "Touch CLAUDE.md");
  const opened = f.git("rev-parse", "HEAD");
  f.git("update-index", "--force-remove", "CLAUDE.md");
  f.git("commit", "-m", "Revert CLAUDE.md");
  assert.equal(f.pr(f.base, opened), true);
  assert.equal(f.pr(), false);
});

test("a missing merge base fails the run without adding a label", t => {
  const f = fixture(t);
  f.git("checkout", "--orphan", "unrelated");
  const result = f.runRaw(f.base, f.commit());
  assert.ifError(result.error);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /no merge base/);
  assert.equal(result.stdout, "");
});

test("only PR CI requests label human-merge paths without running PR code", () => {
  assert.deepEqual(workflow.on, { workflow_run: { workflows: ["CI"], types: ["requested"] } });
  assert.deepEqual(workflow.permissions, { contents: "read", "pull-requests": "write" });
  assert.equal(workflow.concurrency, undefined);
  assert.deepEqual(Object.keys(workflow.jobs), ["label"]);
  const job = workflow.jobs.label;
  assert.equal(job.concurrency, undefined);
  assert.equal(job.if, "github.event.workflow_run.event == 'pull_request'");
  assert.equal(job.permissions, undefined);
  assert.equal(job.steps.length, 1);
  assert.equal(step.if, undefined);
  assert.equal(step.uses, undefined);
  assert.equal(step.shell, "bash");
  assert.deepEqual(step.env, {
    GH_TOKEN: `\${{ github.token }}`,
    PR_NUMBER: `\${{ github.event.workflow_run.pull_requests[0].number }}`,
    BASE_SHA: `\${{ github.event.workflow_run.pull_requests[0].base.sha }}`,
    HEAD_SHA: `\${{ github.event.workflow_run.head_sha }}`,
  });
  assert.match(step.run, /git init --bare/);
  assert.match(step.run, /git diff --quiet --no-renames/);
  assert.match(step.run, /select\(\.head\.sha == \$sha\)/);
  assert.match(step.run, /AGENTS\.md CLAUDE\.md docs\/agents\/ \.claude\/ \.codex\/ \|\| status=\$\?/);
  assert.doesNotMatch(step.run, /\$\{\{|checkout|switch|--depth|--shallow/);
  assert.doesNotMatch(step.run, /\b(?:eval|source|bash|sh|node|npm|python3?|download-artifact)\b|git (?:show|archive)/);
});
