import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { buildSync, transformSync } from "esbuild";

const root = path.resolve(import.meta.dirname, "..");
const buildScript = "scripts/build.ts";
const canadaBuild = "src/canada/build.ts";
const guardFile = "tests/us-source-capture-guard.ts";
const codeExtension = /\.[cm]?[jt]sx?$/;
const verificationReference =
  /\bdocs[\\/]+verification\b|\bsources[\\/]|[\\/]sources\b|["'`](?:verification|sources)["'`]/;

// Pin files that can reach captures through variables. An edit to an existing read requires another look,
// even if the edit can reuse a path already present in that file.
const approvedReaders = new Map([
  // Markdown lint expands the tracked *.md inventory and reads those files only.
  ["scripts/check-docs.mjs", "c44299b3bb9e0ae04f266f9e543e76a7a87db9a30aea9318038a36323ab5dde7"],
  // Capture authoring writes the extract and reads the Markdown source index.
  ["scripts/fetch-source.ts", "09365c1403a7e8fee455a14502f6145bf495db2362bd5573813fadf078450d4e"],
  // Canadian reference test reads only the CRA T4114 worksheets.
  ["tests/nwt-child-benefit-sources.test.ts", "bcf57e948bc9e2c474b3bafd135b415a6f1cfd8ce3636cf6d1d30fbf7b3f18a9"],
  // Portfolio disclosure test reads only the cached Vanguard VBAL report.
  ["tests/portfolio.test.ts", "d4cb4a6c20c89d188a48f9063ddaa0c69173d460f828738871f248350f4ba03f"],
]);

const approvedReferences = new Map<string, readonly string[]>([
  // The selector classifies path strings supplied by Git.
  ["scripts/check-scope.mjs", [String.raw`/^docs\/verification\/\d{4}\/sources\/p\d[^/]*$/`]],
  // The scope table writes synthetic captures within disposable Git repositories.
  [
    "tests/check-scope.test.ts",
    [
      '"docs/verification/2026/sources/p4-mw-oh-law.txt"',
      '"docs/verification/2026/sources/p4-mw-oh-law.txt"',
      '"docs/verification/2026/sources/p3a-publisher-pins.json"',
      '"docs/verification/source.txt"',
      '"docs/verification/2026/sources/t4114-26.txt"',
      '"docs/verification/2026/sources/pension-guide.txt"',
      '"docs/verification/2026/sources/p4/nested.txt"',
      '"docs/verification/2026/us/p4.txt"',
      '"docs/verification/22-property-tax-relief/sources/p4.txt"',
      '"docs/verification/2026/sources/INDEX.md"',
    ],
  ],
  // The year diff excludes the YAML metadata key.
  ["scripts/year-diff.ts", ['new Set(["sources"])']],
  // This test enumerates the provincial schema keys.
  ["tests/quebec-pension-search.test.ts", ['"sources",']],
  // The audit records its source as provenance in generated fixture data.
  ["tests/golden/childcare-history-audit.py", ["docs/verification/238-history/README.md."]],
  // The audit records its source as provenance in generated fixture data.
  ["tests/golden/qc-health-fund-history-audit.py", ["docs/verification/240-history/README.md."]],
  // The generator stores the derivation note as fixture provenance.
  [
    "tests/golden/generate-quebec-line-431.mjs",
    ['"Independent TP-1 arithmetic; docs/verification/205-qc-line-431.md"'],
  ],
]);

function javascript(file: string, code: string, minifyWhitespace = false) {
  const loader = /\.tsx$/.test(file) ? "tsx" : /\.[cm]?ts$/.test(file) ? "ts" : /\.jsx$/.test(file) ? "jsx" : "js";
  return transformSync(code, { loader, legalComments: "none", minifyWhitespace, sourcefile: file }).code;
}

function assertVerificationBoundary(file: string, code: string) {
  const approvedHash = approvedReaders.get(file);
  if (approvedHash) {
    const hash = createHash("sha256").update(code.replaceAll("\r\n", "\n")).digest("hex");
    assert.equal(hash, approvedHash, `${file} changed. Review its file reads before updating the allowlist.`);
    return;
  }

  for (const reference of approvedReferences.get(file) ?? []) code = code.replace(reference, '""');
  if (!verificationReference.test(code)) return;
  // Discard provenance comments with a parser so comment-like text inside templates stays visible.
  if (codeExtension.test(file)) code = javascript(file, code, true);
  if (file.endsWith(".py") || file.endsWith(".sh")) code = code.replace(/^\s*#.*$/gm, "");
  const reference = code.match(verificationReference);
  assert.ok(!reference, `${file} references a verification or sources directory (${reference?.[0]})`);
}

function assertBuildEntries(build: string, canada: string) {
  const app = javascript(buildScript, build);
  const canadaConfig = javascript(canadaBuild, canada);

  // The main page and country workers are explicit files. Fail closed if a glob or directory walk selects them.
  const srcEntry = /^"src\/(?:[\w-]+\/)*[\w-]+\.[cm]?tsx?"$/;
  const entries = [...app.matchAll(/\bawait bundle\(\s*([^,]+),/g)].map(([, entry]) => entry.trim());
  assert.equal(entries.length, 2, "Expected one page bundle and one worker bundle");
  assert.equal(entries[0], "country.workerEntry", "Expected the country worker entry");
  assert.match(entries[1], srcEntry, "Page entry must be a literal file under src/");
  const sourceEntries = [JSON.parse(entries[1]) as string];

  for (const [file, code] of [
    [buildScript, app],
    [canadaBuild, canadaConfig],
  ]) {
    const workers = [...code.matchAll(/\bworkerEntry:\s*([^,\n]+)/g)].map(([, entry]) => entry.trim());
    assert.equal(workers.length, 1, `${file} must declare one worker entry`);
    assert.match(workers[0], srcEntry, `${file} worker entry must be a literal file under src/`);
    assert.doesNotMatch(code, /\bdocs[\\/]|["'`]docs["'`]/, `${file} cannot use documentation as a build input`);
    sourceEntries.push(JSON.parse(workers[0]));
  }
  assert.deepEqual(
    [...app.matchAll(/\bentryPoints:\s*([^\n]+)/g)].map(([, entry]) => entry.trim()),
    ["[path.resolve(root, entry)],"],
    "esbuild must receive the explicit entry",
  );
  return sourceEntries;
}

function assertBundleInputs(cwd: string, entryPoints: string[]) {
  // Traverse imports (including esbuild's computed import globs), with country data modules treated as virtual.
  const result = buildSync({
    absWorkingDir: cwd,
    entryPoints,
    bundle: true,
    platform: "node",
    format: "esm",
    external: ["virtual:*"],
    loader: { ".png": "dataurl" },
    outdir: "dist",
    write: false,
    metafile: true,
    logLevel: "silent",
  });
  for (const input of Object.keys(result.metafile.inputs)) {
    const relative = path.relative(cwd, path.resolve(cwd, input));
    assert.notEqual(relative.split(path.sep)[0], "docs", `The build picks up ${relative}`);
  }
}

// Imported by check-scope.test.ts so it runs in both country shards and the full suite.
test("non-US code stays outside verification directories and the build uses explicit source entries", () => {
  const files = fs.globSync(
    [
      "**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs,py,sh,html,css,jq,yaml,yml}",
      "**/*config*.{json,jsonc,toml}",
      "{*,.*}.{json,jsonc,toml}",
      "{.github,.codex,.claude}/**/*.{ts,tsx,js,mjs,cjs,py,sh,json,jsonc,yaml,yml,toml}",
    ],
    {
      cwd: root,
      exclude: [
        "src/us/**",
        "tests/us/**",
        "scripts/us/**",
        "docs/**",
        "data/**",
        "dist/**",
        ".preview/**",
        ".claude/worktrees/**",
        "**/node_modules",
      ],
    },
  );
  for (const entry of files) {
    const file = entry.split(path.sep).join("/");
    if (file !== guardFile) assertVerificationBoundary(file, fs.readFileSync(path.join(root, file), "utf8"));
  }
  const entries = assertBuildEntries(
    fs.readFileSync(path.join(root, buildScript), "utf8"),
    fs.readFileSync(path.join(root, canadaBuild), "utf8"),
  );
  assertBundleInputs(root, entries);
});

const verificationProbes = [
  [
    "a template-string capture read",
    [
      'const captureRoot = new URL("../docs/verification/2026/sources/", import.meta.url);',
      `fs.readFileSync(new URL(\`p\${issue}-scope-probe.txt\`, captureRoot));`,
    ].join("\n"),
  ],
  ["a recursive verification glob", 'fs.globSync("docs/verification/**/p4-mw-oh-law.txt");'],
  ["verification passed as separate path components", 'path.join(root, "docs", "verification", year, "sources");'],
] as const;

for (const [name, code] of verificationProbes) {
  test(`the guard rejects ${name}`, () => {
    assert.throws(
      () => assertVerificationBoundary("tests/probe.ts", code),
      /references a verification or sources directory/,
    );
  });
}

test("the guard rejects a build entry selected by a recursive glob", () => {
  const build = fs.readFileSync(path.join(root, buildScript), "utf8");
  const mutated = build.replace('"src/ui/app.ts"', 'fs.globSync("**/p658-page.ts", { cwd: root })[0]');
  assert.notEqual(mutated, build);
  assert.throws(
    () => assertBuildEntries(mutated, fs.readFileSync(path.join(root, canadaBuild), "utf8")),
    /Page entry must be a literal file under src/,
  );
});

test("the guard rejects a documentation file selected by a bundle import glob", t => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), "tax-capture-build-"));
  t.after(() => fs.rmSync(fixture, { recursive: true, force: true }));
  fs.mkdirSync(path.join(fixture, "src"));
  fs.mkdirSync(path.join(fixture, "docs"));
  fs.writeFileSync(
    path.join(fixture, "src/app.ts"),
    `export const load = (name: string) => import(\`../docs/\${name}.ts\`);`,
  );
  fs.writeFileSync(path.join(fixture, "docs/page.ts"), "export const page = true;");
  assert.throws(() => assertBundleInputs(fixture, ["src/app.ts"]), /The build picks up docs[\\/]page\.ts/);
});

test("an approved reader cannot add a read through its existing output path", () => {
  const file = "scripts/fetch-source.ts";
  const code = fs.readFileSync(path.join(root, file), "utf8");
  assert.throws(
    () => assertVerificationBoundary(file, `${code}\nfs.readFileSync(file);`),
    /Review its file reads before updating the allowlist/,
  );
});
