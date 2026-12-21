// Detect pull request diffs that touch human-merge paths from AGENTS.md "Merging".
// Local: node scripts/needs-human.mjs <base-ref> <head-ref>
// CI:    node scripts/needs-human.mjs --event
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const git = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const paths = output => output.split("\0").filter(Boolean);
const commit = ref => git("rev-parse", "--verify", "--end-of-options", `${ref}^{commit}`).trim();
const changedPaths = (...refs) => paths(git("diff", "--no-renames", "--name-only", "-z", ...refs, "--"));
const sha = value => typeof value === "string" && /^[a-f0-9]{40}$/.test(value);

const humanMergePattern = /^(?:AGENTS\.md|CLAUDE\.md|(?:docs\/agents|\.claude|\.codex)\/.+)$/s;

export function isHumanMergePath(file) {
  return humanMergePattern.test(file);
}

export function needsHumanLabel(files) {
  return files.some(isHumanMergePath);
}

function readRefs(args) {
  if (args.length === 1 && args[0] === "--event") {
    if (process.env.GITHUB_EVENT_NAME !== "pull_request") throw new Error("Unsupported event");
    const event = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
    const base = event.pull_request?.base?.sha;
    const head = event.pull_request?.head?.sha;
    if (!sha(base) || !sha(head)) throw new Error("Missing event commit IDs");
    return [base, head];
  }
  if (args.length !== 2) throw new Error("Usage: needs-human.mjs <base-ref> <head-ref> | --event");
  return args;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.chdir(git("rev-parse", "--show-toplevel").trim());
  const [base, head] = readRefs(process.argv.slice(2));
  const needed = needsHumanLabel(changedPaths(`${commit(base)}...${commit(head)}`));
  const result = `needed=${needed}\n`;
  process.stdout.write(result);
  if (process.argv[2] === "--event" && process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(process.env.GITHUB_OUTPUT, result);
  }
}
