import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { type TestContext, test } from "node:test";
import { parse } from "yaml";

const script = path.resolve(import.meta.dirname, "../scripts/needs-human.mjs");
const workflowPath = path.resolve(import.meta.dirname, "../.github/workflows/needs-human.yml");

function fixture(t: TestContext) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "tax-needs-human-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const repo = path.join(root, "repo");
  fs.mkdirSync(repo);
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
  git("config", "user.name", "Needs Human Test");
  git("config", "user.email", "test@example.invalid");
  write("README.md", "initial\n");
  write("docs/agents/existing.md", "initial\n");
  const base = commit("Initial");
  const outputFile = path.join(root, "output.txt");
  const runRaw = (args: string[], eventName = "", event?: unknown) => {
    const eventFile = path.join(root, "event.json");
    fs.writeFileSync(eventFile, JSON.stringify(event ?? {}));
    fs.writeFileSync(outputFile, "");
    return spawnSync(process.execPath, [script, ...args], {
      cwd: repo,
      encoding: "utf8",
      env: {
        ...process.env,
        GITHUB_EVENT_NAME: eventName,
        GITHUB_EVENT_PATH: eventFile,
        GITHUB_OUTPUT: outputFile,
      },
    });
  };
  const pr = (baseSha = base, headSha = git("rev-parse", "HEAD")) => {
    const result = runRaw(["--event"], "pull_request", {
      pull_request: { base: { sha: baseSha }, head: { sha: headSha } },
    });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /^needed=(true|false)\n$/);
    assert.equal(fs.readFileSync(outputFile, "utf8"), result.stdout);
    return result.stdout.trim() === "needed=true";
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

test("supports two-ref local mode and rejects invalid event inputs", t => {
  const f = fixture(t);
  f.write("AGENTS.md");
  const head = f.commit("Touch AGENTS.md");

  const local = f.runRaw([f.base, head]);
  assert.equal(local.status, 0, local.stderr);
  assert.equal(local.stdout, "needed=true\n");

  const wrongEvent = f.runRaw(["--event"], "push", { before: f.base, after: head });
  assert.notEqual(wrongEvent.status, 0);

  const missingSha = f.runRaw(["--event"], "pull_request", { pull_request: {} });
  assert.notEqual(missingSha.status, 0);
});

test("needs-human workflow triggers on PR lifecycle, uses first-party tools, and never removes labels", () => {
  const workflow = parse(fs.readFileSync(workflowPath, "utf8")) as {
    on: { pull_request: { types: string[] } };
    permissions: Record<string, string>;
    jobs: Record<string, { steps: Array<{ uses?: string; run?: string }> }>;
  };
  assert.deepEqual(workflow.on.pull_request.types, ["opened", "synchronize", "reopened"]);
  assert.equal(workflow.permissions.contents, "read");
  assert.equal(workflow.permissions["pull-requests"], "write");

  const steps = workflow.jobs.label.steps;
  for (const step of steps) {
    if (step.uses) assert.match(step.uses, /^actions\//, `unexpected third-party action: ${step.uses}`);
    if (step.run) assert.doesNotMatch(step.run, /remove-label|DELETE/i);
  }
  assert.ok(steps.some(step => step.run?.includes("--add-label needs-human")));
});
