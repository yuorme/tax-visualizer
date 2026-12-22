// Select the validation path without dependencies. Renames count as deletion + addition so both paths are checked.
// Local: node scripts/check-scope.mjs <base-ref> <head-ref> (also includes working-tree and untracked changes).
// npm run check:auto -- [<base-ref> <head-ref>] also runs the selected check (defaults to origin/main HEAD).
// CI:    node scripts/check-scope.mjs --event (PR merge-base diff; full validation on every main push).
// Browser selection is reporting-only (#1058). Job gates use the validation scope.
// The main-push suite backs up the best-effort capture guard for recursive docs globs and reads in virtual-module loaders.
// Pages: node scripts/check-scope.mjs --deploy <artifact-commit> <current-main>.
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import { extname } from "node:path/posix";
import { setTimeout as delay } from "node:timers/promises";

const git = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const paths = output => output.split("\0").filter(Boolean);
const commit = ref => git("rev-parse", "--verify", "--end-of-options", `${ref}^{commit}`).trim();
const changedPaths = (...refs) => paths(git("diff", "--no-renames", "--name-only", "-z", ...refs, "--"));
const sha = value => typeof value === "string" && /^[a-f0-9]{40}$/.test(value);
const singleLine = value =>
  String(value)
    .replace(/[\r\n]+/g, " ")
    .trim();
const formatPath = file => (/[\r\n]/.test(file) ? JSON.stringify(file) : file);
const isDocsPath = file => /^(?:[^/]+|docs\/.+|\.claude\/agents\/[^/]+)\.md$/s.test(file);
const labelerPaths = new Set([".github/workflows/needs-human.yml", "tests/needs-human.test.ts"]);
const verificationPrefix = ["docs", "verification", ""].join("/");

// These US captures use descriptive names outside the phase-prefix convention.
const namedUsCaptures = new Set(
  ["ma-form-1-2025.txt", "wi-limited-workbook.txt", "wi-pease-index.txt", "wi-rent-certificate.txt"].map(file =>
    ["docs", "verification", "2026", "sources", file].join("/"),
  ),
);

const buildConfigPaths = new Set([
  "scripts/build.ts",
  "package.json",
  "package-lock.json",
  "tsconfig.json",
  ".node-version",
  ".npmrc",
]);

const browserHarnessPaths = new Set([
  ".github/workflows/ci.yml",
  "scripts/check-scope.mjs",
  "scripts/e2e-shards.ts",
  "scripts/e2e-shard-timings.json",
  "scripts/us/pilot/benchmark.mjs",
  "tests/golden/adapter.ts",
  "tests/us/p3/scenario.json",
  "tests/us/p8b/households.json",
]);

// Change ownership follows the country module, data, tooling and test directories. Unlisted paths are shared.
function pathScope(file) {
  if (isDocsPath(file)) return "docs";
  if (labelerPaths.has(file)) return "labeler";
  // The shared browser planner checks this tool's source text.
  if (file === "scripts/us/pilot/benchmark.mjs") return "shared";
  if (/^(?:src|tests|data|scripts)\/us\//.test(file)) return "us";
  // US test discovery can miss reference tests that read data without importing it.
  if (file.startsWith("tests/reference/us/")) return "shared";
  // US source captures use an issue or phase prefix such as p624-, p4-mw-, or p3a-.
  if (/^docs\/verification\/\d{4}\/sources\/p\d[^/]*$/.test(file)) return "us";
  if (namedUsCaptures.has(file)) return "us";
  if (/^tests\/(?:check-scope|test-shards)\.test\.ts$/.test(file)) return "shared";
  if (
    /^(?:src\/(?:engine|canada|ui)|tests\/(?:golden|reference|e2e))\//.test(file) ||
    /^tests\/[^/]+\.test\.ts$/.test(file) ||
    /^data\/years\/\d{4}\/(?:federal|provinces\/[^/]+)\.yaml$/.test(file) ||
    file === "data/cpi.yaml"
  )
    return "ca";
  return "shared";
}

const goldenSnapshots = new Set([
  "tests/golden/2019.json",
  "tests/golden/2020.json",
  "tests/golden/2021.json",
  "tests/golden/2022.json",
  "tests/golden/2023.json",
  "tests/golden/2024.json",
  "tests/golden/2025.json",
  "tests/golden/2026.json",
  "tests/golden/bc-periods-2022.json",
  "tests/golden/bc-transition-2020.json",
  "tests/golden/history-rules-2019.json",
  "tests/golden/history-rules-2021.json",
  "tests/golden/nunavut-cwb-rates.json",
  "tests/golden/other-income-carbon.json",
  "tests/golden/other-income-original.json",
  "tests/golden/regional-carbon.json",
]);

// Fail-safe browser selection: allowlist only paths that cannot change dist/index.html or any browser test.
// Any other path, missing baseline or uncertainty reports "run".
function browserPathStatus(file) {
  if (file.startsWith(verificationPrefix) && file.length > verificationPrefix.length && !/[\r\n]/.test(file)) {
    // discoverCountryLinkFiles scans extensionless files and JS/TS modules, including Node tests.
    const extension = extname(file);
    if (!extension || /^\.[cm]?[jt]sx?$/i.test(extension)) return { relevant: true, category: "browser-harness" };
    return { relevant: false, category: "verification-docs" };
  }
  if (isDocsPath(file) && extname(file)) return { relevant: false, category: "docs" };
  if (goldenSnapshots.has(file)) return { relevant: false, category: "golden-data" };

  if (file.startsWith("src/")) return { relevant: true, category: "src" };
  if (file.startsWith("data/")) return { relevant: true, category: "data" };
  if (file.startsWith("assets/")) return { relevant: true, category: "assets" };
  if (buildConfigPaths.has(file)) return { relevant: true, category: "build-config" };
  if (file.startsWith("tests/e2e/") || /^tests\/us\/.+\.mjs$/.test(file) || browserHarnessPaths.has(file))
    return { relevant: true, category: "browser-harness" };
  if (/^tests\/.+\.test\.ts$/.test(file)) return { relevant: true, category: "node-tests" };
  return { relevant: true, category: "unknown" };
}

function classifyBrowser(changed) {
  if (!changed.length) return { decision: "run", reason: "no changed paths detected; failing safe to run" };
  const relevantByCategory = new Map();
  const safeCategories = new Set();
  for (const file of new Set(changed)) {
    const { relevant, category } = browserPathStatus(file);
    if (relevant) {
      let list = relevantByCategory.get(category);
      if (!list) {
        list = [];
        relevantByCategory.set(category, list);
      }
      list.push(formatPath(file));
    } else {
      safeCategories.add(category);
    }
  }
  if (relevantByCategory.size > 0) {
    const parts = [...relevantByCategory.entries()].map(([category, files]) => {
      const sample = files.slice(0, 5).join(", ");
      return files.length > 5 ? `${category}: ${sample} (+${files.length - 5} more)` : `${category}: ${sample}`;
    });
    return { decision: "run", reason: singleLine(parts.join("; ")) };
  }
  const categories = [...safeCategories].sort().join(", ");
  // TODO(#1058): compare built dist/index.html against a trusted, successful main baseline before enabling skips.
  return {
    decision: "skip",
    reason: `only non-browser paths changed (${categories}); TODO: byte-identical artifact baseline check not yet implemented`,
  };
}

function classify(changed) {
  if (!changed.length) return "shared";
  const scopes = new Set(changed.map(pathScope));
  if (scopes.has("labeler") && scopes.size > 1) return "shared";
  scopes.delete("docs");
  if (!scopes.size) return "docs";
  return scopes.size === 1 ? scopes.values().next().value : "shared";
}

const docsOnlyPush = (before, after) => classify(changedPaths(commit(before), commit(after))) === "docs";
const readEvent = () => JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));

function resolveChanges(args) {
  const eventMode = args.length === 1 && args[0] === "--event";
  let base;
  let head;
  if (eventMode) {
    if (process.env.GITHUB_EVENT_NAME === "push") {
      return {
        scope: "shared",
        browser: { decision: "run", reason: "main push always runs all browser jobs" },
      };
    }
    if (process.env.GITHUB_EVENT_NAME !== "pull_request") throw new Error("Unsupported event");
    const event = readEvent();
    base = event.pull_request?.base?.sha;
    head = event.pull_request?.head?.sha;
    if (!sha(base) || !sha(head)) throw new Error("Missing event commit IDs");
  } else {
    if (args.length !== 2) throw new Error("Usage: check-scope.mjs <base-ref> <head-ref> | --event");
    [base, head] = args;
  }
  const headSha = commit(head);
  const comparisons = [[`${commit(base)}...${headSha}`]];
  if (!eventMode) comparisons.push(["--cached", headSha], [headSha]);
  const changed = comparisons.flatMap(refs => changedPaths(...refs));
  if (!eventMode) changed.push(...paths(git("ls-files", "--others", "--exclude-standard", "-z")));
  const scope = classify(changed);
  if (scope === "labeler") {
    // Focused validation requires both files to remain present.
    const removed = comparisons.some(refs =>
      changedPaths("--diff-filter=D", ...refs).some(file => labelerPaths.has(file)),
    );
    if (removed) return { scope: "shared", browser: classifyBrowser(changed) };
    return { scope, browser: { decision: "skip", reason: "labeler-only validation" } };
  }
  return { scope, browser: classifyBrowser(changed) };
}

function github(endpoint, ...args) {
  return JSON.parse(
    execFileSync("gh", ["api", endpoint, ...args], {
      encoding: "utf8",
      timeout: 15_000,
      stdio: ["ignore", "pipe", "pipe"],
    }),
  );
}

async function deploymentData(query, ...fields) {
  const [owner, name] = process.env.GITHUB_REPOSITORY.split("/");
  for (let attempt = 1; ; attempt++) {
    try {
      const { data, errors } = github(
        "graphql",
        "-f",
        `query=${query}`,
        "-f",
        `owner=${owner}`,
        "-f",
        `name=${name}`,
        ...fields,
      );
      if (errors?.length) throw new Error(errors.map(error => error.message).join(", "));
      if (!data?.repository) throw new Error("GitHub returned no repository deployment data");
      return data.repository;
    } catch (error) {
      const detail = error.stderr?.trim() || error.message;
      if (attempt === 3)
        throw new Error(`Could not verify Pages deployment history after ${attempt} attempts. ${detail}`);
      const backoff = attempt * 1000;
      console.error(`Pages deployment lookup attempt ${attempt} failed. Retrying in ${backoff} ms. ${detail}`);
      await delay(backoff);
    }
  }
}

function publicationTime(commitOid, status) {
  // A skipped deploy step can still complete the environment job successfully. Only publishing sets the URL.
  if (status?.state !== "SUCCESS" || !status.environmentUrl) return null;
  const time = Date.parse(status.createdAt);
  if (!sha(commitOid) || !Number.isFinite(time)) throw new Error("Invalid Pages publication status");
  return time;
}

async function lastPublishedCommit() {
  const { environment } = await deploymentData(`
    query($owner: String!, $name: String!) {
      repository(owner: $owner, name: $name) {
        environment(name: "github-pages") {
          latestCompletedDeployment {
            commitOid
            latestStatus { state environmentUrl createdAt }
          }
        }
      }
    }`);
  const completed = environment?.latestCompletedDeployment;
  if (completed && publicationTime(completed.commitOid, completed.latestStatus) !== null) return completed.commitOid;

  const query = `
    query($owner: String!, $name: String!, $cursor: String) {
      repository(owner: $owner, name: $name) {
        deployments(environments: ["github-pages"], first: 25, after: $cursor) {
          pageInfo { hasNextPage endCursor }
          nodes {
            commitOid
            statuses(first: 100) {
              pageInfo { hasNextPage }
              nodes { state environmentUrl createdAt }
            }
          }
        }
      }
    }`;
  let latest = -Infinity;
  const commits = new Set();
  let cursor;
  while (true) {
    const { deployments } = await deploymentData(query, ...(cursor ? ["-f", `cursor=${cursor}`] : []));
    if (!Array.isArray(deployments?.nodes) || typeof deployments.pageInfo?.hasNextPage !== "boolean") {
      throw new Error("GitHub returned incomplete Pages deployment history");
    }
    for (const { commitOid, statuses } of deployments.nodes) {
      if (statuses.pageInfo.hasNextPage) throw new Error(`Incomplete deployment statuses for ${commitOid}`);
      for (const status of statuses.nodes) {
        const time = publicationTime(commitOid, status);
        // Jobs can finish in a different order from the order their deployment records were created.
        if (time === null || time < latest) continue;
        if (time > latest) commits.clear();
        commits.add(commitOid);
        latest = time;
      }
    }
    const { hasNextPage, endCursor } = deployments.pageInfo;
    if (!hasNextPage) break;
    if (!endCursor || endCursor === cursor) throw new Error("GitHub returned an invalid Pages deployment cursor");
    cursor = endCursor;
  }
  if (commits.size > 1) throw new Error("Unable to identify the last successful Pages publication");
  return commits.values().next().value ?? null;
}

async function followsPublishedCommit(candidate) {
  const published = await lastPublishedCommit();
  if (published === null) return true;
  try {
    if (candidate !== published) {
      git("merge-base", "--is-ancestor", published, candidate);
      return true;
    }
  } catch (error) {
    if (error.status !== 1) {
      throw new Error(`Could not verify Pages deployment ancestry. ${error.stderr?.trim() || error.message}`);
    }
  }
  console.error(`Skipping Pages deploy. ${candidate} is not a strict descendant of published commit ${published}.`);
  return false;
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
  if (!(await followsPublishedCommit(base))) return false;
  let head = commit(headRef);
  while (head !== base) {
    if (git("merge-base", base, head).trim() !== base) return false;
    const before = await pushedFrom(head);
    if (git("merge-base", before, head).trim() !== before) throw new Error(`Non-fast-forward main push to ${head}`);
    if (!docsOnlyPush(before, head)) return false;
    head = before;
  }
  return true;
}

const [mode, ...rest] = process.argv.slice(2);
if (mode === "--deploy") {
  try {
    process.chdir(git("rev-parse", "--show-toplevel").trim());
    process.stdout.write(`deploy=${await mayDeploy(rest)}\n`);
  } catch (error) {
    console.error(`Pages deploy guard failed. ${error.message}`);
    process.exitCode = 1;
  }
} else {
  let scope = "shared";
  const push = mode === "--event" && process.env.GITHUB_EVENT_NAME === "push";
  let publish = push;
  let browser = push
    ? { decision: "run", reason: "main push always runs all browser jobs" }
    : { decision: "run", reason: "baseline unavailable; failing safe to run" };
  try {
    process.chdir(git("rev-parse", "--show-toplevel").trim());
    const args = mode === "--run" ? (rest.length ? rest : ["origin/main", "HEAD"]) : process.argv.slice(2);
    ({ scope, browser } = resolveChanges(args));
    if (push) {
      // The push diff controls only publishing. Every candidate artifact still requires the full check.
      const { before, after } = readEvent();
      if (!sha(before) || !sha(after)) throw new Error("Missing event commit IDs");
      publish = !docsOnlyPush(before, after);
    }
  } catch (error) {
    console.error(`Scope unavailable; using full validation: ${error.message}`);
    if (!push) {
      browser = {
        decision: "run",
        reason: singleLine(`missing or invalid baseline: ${error.message}`),
      };
    }
  }
  const result = `scope=${scope}\nbrowser=${browser.decision}\nbrowser_reason=${browser.reason}\n`;
  process.stdout.write(result);
  if (mode === "--event" && process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(
      process.env.GITHUB_OUTPUT,
      `scope=${scope}\npublish=${publish}\nbrowser=${browser.decision}\nbrowser_reason=${browser.reason}\n`,
    );
  }
  if (mode === "--run") {
    const command = { us: "check:us", ca: "check:ca", labeler: "check:labeler", shared: "check" }[scope];
    const args = scope === "docs" ? ["scripts/check-docs.mjs"] : [process.env.npm_execpath, "run", command];
    const child = spawnSync(process.execPath, args, { stdio: "inherit" });
    if (child.error) throw child.error;
    process.exitCode = child.status ?? 1;
  }
}
