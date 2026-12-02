// Select the validation path without dependencies. Renames count as deletion + addition so both paths are checked.
// Local: node scripts/check-scope.mjs <base-ref> <head-ref> (also includes working-tree and untracked changes).
// CI:    node scripts/check-scope.mjs --event (PR merge-base diff, or the entire before/after push).
// Pages: node scripts/check-scope.mjs --deploy <artifact-commit> <current-main>.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { setTimeout as delay } from "node:timers/promises";

const git = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const paths = output => output.split("\0").filter(Boolean);
const commit = ref => git("rev-parse", "--verify", "--end-of-options", `${ref}^{commit}`).trim();
const markdown = file => /^(?:[^/]+|docs\/.+|\.claude\/agents\/[^/]+)\.md$/s.test(file);
const changedPaths = (...refs) => paths(git("diff", "--no-renames", "--name-only", "-z", ...refs, "--"));
const docsOnlyPaths = changed => changed.length > 0 && changed.every(markdown);
const sha = value => typeof value === "string" && /^[a-f0-9]{40}$/.test(value);
const pushIsDocsOnly = (before, after) => docsOnlyPaths(changedPaths(commit(before), commit(after)));

function docsOnly(args) {
  const eventMode = args.length === 1 && args[0] === "--event";
  let base;
  let head;
  if (eventMode) {
    const event = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
    if (process.env.GITHUB_EVENT_NAME === "pull_request") {
      base = event.pull_request?.base?.sha;
      head = event.pull_request?.head?.sha;
    } else if (process.env.GITHUB_EVENT_NAME === "push") {
      if (!sha(event.before) || !sha(event.after)) throw new Error("Missing event commit IDs");
      return pushIsDocsOnly(event.before, event.after);
    } else throw new Error("Unsupported event");
    if (!sha(base) || !sha(head)) throw new Error("Missing event commit IDs");
  } else {
    if (args.length !== 2) throw new Error("Usage: check-scope.mjs <base-ref> <head-ref> | --event");
    [base, head] = args;
  }
  const changed = changedPaths(`${commit(base)}...${commit(head)}`);
  if (!eventMode) {
    changed.push(...changedPaths("--cached", commit(head)));
    changed.push(...changedPaths(commit(head)));
    changed.push(...paths(git("ls-files", "--others", "--exclude-standard", "-z")));
  }
  return docsOnlyPaths(changed);
}

function github(endpoint) {
  return JSON.parse(execFileSync("gh", ["api", endpoint], { encoding: "utf8", timeout: 15_000 }));
}

async function pushedFrom(after) {
  const { GITHUB_REPOSITORY: repo } = process.env;
  const runs = `repos/${repo}/actions/workflows/ci.yml/runs?branch=main&event=push&head_sha=${after}&per_page=2`;
  for (let attempt = 0; attempt < 15; attempt++) {
    // The ref may be visible just before Actions registers its workflow run.
    if (attempt > 0) await delay(2000);
    const { workflow_runs: matches } = github(runs);
    if (matches.length === 0) continue;
    if (matches.length !== 1) throw new Error(`Ambiguous main push for ${after}`);
    const suite = github(`repos/${repo}/check-suites/${matches[0].check_suite_id}`);
    if (suite.head_branch !== "main" || suite.after !== after || !sha(suite.before) || suite.before === after)
      throw new Error(`Invalid main push range for ${after}`);
    return suite.before;
  }
  throw new Error(`Main push for ${after} is unavailable`);
}

async function mayDeploy([baseRef, headRef, ...extra]) {
  if (!baseRef || !headRef || extra.length) throw new Error("Usage: check-scope.mjs --deploy <artifact-commit> <main>");
  const base = commit(baseRef);
  let head = commit(headRef);
  while (head !== base) {
    if (git("merge-base", base, head).trim() !== base) return false;
    const before = await pushedFrom(head);
    if (git("merge-base", before, head).trim() !== before) throw new Error(`Non-fast-forward main push to ${head}`);
    if (!pushIsDocsOnly(before, head)) return false;
    head = before;
  }
  return true;
}

const [mode, ...rest] = process.argv.slice(2);
if (mode === "--deploy") {
  // If the history cannot be read, the deploy step fails before publishing.
  process.chdir(git("rev-parse", "--show-toplevel").trim());
  process.stdout.write(`deploy=${await mayDeploy(rest)}\n`);
} else {
  let docs = false;
  try {
    process.chdir(git("rev-parse", "--show-toplevel").trim());
    docs = docsOnly(process.argv.slice(2));
  } catch (error) {
    console.error(`Scope unavailable; using full validation: ${error.message}`);
  }
  const result = `docs_only=${docs}\n`;
  process.stdout.write(result);
  if (mode === "--event" && process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, result);
}
