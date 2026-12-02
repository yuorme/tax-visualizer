// Select the validation path without dependencies. Renames count as deletion + addition so both paths are checked.
// Local: node scripts/check-scope.mjs <base-ref> <head-ref> (also includes working-tree and untracked changes).
// CI:    node scripts/check-scope.mjs --event (PR merge-base diff, or the entire before/after push).
// Pages: node scripts/check-scope.mjs --deploy <artifact-commit> <current-main>.
import { execFileSync } from "node:child_process";
import fs from "node:fs";

const git = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const paths = output => output.split("\0").filter(Boolean);
const commit = ref => git("rev-parse", "--verify", "--end-of-options", `${ref}^{commit}`).trim();
const markdown = file => /^(?:[^/]+|docs\/.+|\.claude\/agents\/[^/]+)\.md$/s.test(file);
const changedPaths = (...refs) => paths(git("diff", "--no-renames", "--name-only", "-z", ...refs, "--"));
const docsOnlyPaths = changed => changed.length > 0 && changed.every(markdown);

function docsOnly(args) {
  const eventMode = args.length === 1 && args[0] === "--event";
  let base;
  let head;
  let comparison = "...";
  if (eventMode) {
    const event = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
    if (process.env.GITHUB_EVENT_NAME === "pull_request") {
      base = event.pull_request?.base?.sha;
      head = event.pull_request?.head?.sha;
    } else if (process.env.GITHUB_EVENT_NAME === "push") {
      base = event.before;
      head = event.after;
      comparison = "..";
    } else throw new Error("Unsupported event");
    if (![base, head].every(ref => typeof ref === "string" && /^[a-f0-9]{40}$/.test(ref)))
      throw new Error("Missing event commit IDs");
  } else {
    if (args.length !== 2) throw new Error("Usage: check-scope.mjs <base-ref> <head-ref> | --event");
    [base, head] = args;
  }
  const changed = changedPaths(`${commit(base)}${comparison}${commit(head)}`);
  if (!eventMode) {
    changed.push(...changedPaths("--cached", commit(head)));
    changed.push(...changedPaths(commit(head)));
    changed.push(...paths(git("ls-files", "--others", "--exclude-standard", "-z")));
  }
  return docsOnlyPaths(changed);
}

function mayDeploy([baseRef, headRef, ...extra]) {
  if (!baseRef || !headRef || extra.length) throw new Error("Usage: check-scope.mjs --deploy <artifact-commit> <main>");
  const base = commit(baseRef);
  const head = commit(headRef);
  if (base === head) return true;
  // Walk main's first parents, checking what each commit introduced to main. A later revert cannot hide an app commit.
  const history = git("rev-list", "--first-parent", "--parents", `${base}..${head}`).trim().split("\n");
  if (history.at(-1).split(" ")[1] !== base) return false;
  return history.every(entry => {
    const [revision, parent] = entry.split(" ");
    return docsOnlyPaths(changedPaths(parent, revision));
  });
}

const [mode, ...rest] = process.argv.slice(2);
if (mode === "--deploy") {
  // If the history cannot be read, the deploy step fails before publishing.
  process.chdir(git("rev-parse", "--show-toplevel").trim());
  process.stdout.write(`deploy=${mayDeploy(rest)}\n`);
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
