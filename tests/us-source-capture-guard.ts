import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { transformSync } from "esbuild";

const root = path.resolve(import.meta.dirname, "..");
const buildScript = "scripts/build.ts";
const canadaBuild = "src/canada/build.ts";
const guardFile = "tests/us-source-capture-guard.ts";
const codeExtension = /\.[cm]?[jt]sx?$/;
const verificationReference = /\bdocs[\\/]+verification\b/;

// Approve only the reviewed line in each file. Other references in the same file still get checked.
const approvedReferences = new Map<string, readonly string[]>([
  // Markdown lint expands the tracked *.md inventory and reads those files only.
  [
    "scripts/check-docs.mjs",
    [
      String.raw`const files = execFileSync("git", ["ls-files", "-z", "--", "*.md"], { encoding: "utf8" }).split("\0").filter(Boolean);`,
    ],
  ],
  // Capture authoring writes the extract and reads the Markdown source index.
  ["scripts/fetch-source.ts", ['const dir = path.join(ROOT, "docs/verification", year, "sources");']],
  // Canadian reference test reads only the CRA T4114 worksheets.
  [
    "tests/nwt-child-benefit-sources.test.ts",
    [`new URL(\`../docs/verification/\${year}/sources/t4114-\${String(year).slice(-2)}.txt\`, import.meta.url),`],
  ],
  // Portfolio disclosure test reads only the cached Vanguard VBAL report.
  ["tests/portfolio.test.ts", ['new URL("../docs/verification/2026/sources/vanguard-vbal.txt", import.meta.url),']],
  // The selector classifies path strings supplied by Git.
  [
    "scripts/check-scope.mjs",
    [String.raw`if (/^docs\/verification\/\d{4}\/sources\/p\d[^/]*$/.test(file)) return "us";`],
  ],
  // The scope table writes synthetic captures within disposable Git repositories.
  [
    "tests/check-scope.test.ts",
    [
      '"docs/verification/2026/sources/p4-mw-oh-law.txt",',
      '"docs/verification/2026/sources/p3a-publisher-pins.json",',
      '"docs/verification/source.txt",',
      '"docs/verification/2026/sources/t4114-26.txt",',
      '"docs/verification/2026/sources/pension-guide.txt",',
      '"docs/verification/2026/sources/p4/nested.txt",',
      '"docs/verification/2026/us/p4.txt",',
      '"docs/verification/22-property-tax-relief/sources/p4.txt",',
      'const usCapture = "docs/verification/2026/sources/p4-mw-oh-law.txt";',
      `["Markdown in a source directory", ["docs/verification/2026/sources/INDEX.md", \`\${usCapture}.md\`], "docs"],`,
    ],
  ],
  // The audit records its source as provenance in generated fixture data.
  [
    "tests/golden/childcare-history-audit.py",
    ["'description': 'Independent 2019–2024 childcare goldens; see docs/verification/238-history/README.md.',"],
  ],
  // The audit records its source as provenance in generated fixture data.
  [
    "tests/golden/qc-health-fund-history-audit.py",
    [
      "fixture = dict(description='Independent historical Schedule F arithmetic; docs/verification/240-history/README.md.',",
    ],
  ],
  // The generator stores the derivation note as fixture provenance.
  [
    "tests/golden/generate-quebec-line-431.mjs",
    ['const fixture = { source: "Independent TP-1 arithmetic; docs/verification/205-qc-line-431.md", cases };'],
  ],
]);

function javascript(file: string, code: string, minifyWhitespace = false) {
  const loader = /\.tsx$/.test(file) ? "tsx" : /\.[cm]?ts$/.test(file) ? "ts" : /\.jsx$/.test(file) ? "jsx" : "js";
  return transformSync(code, { loader, legalComments: "none", minifyWhitespace, sourcefile: file }).code;
}

function assertVerificationBoundary(file: string, code: string) {
  if (!verificationReference.test(code)) return;
  const approved = approvedReferences.get(file);
  if (approved) {
    code = code
      .split(/\r?\n/)
      .map(line => (approved.includes(line.trim()) ? line.replace(verificationReference, "reviewed-path") : line))
      .join("\n");
  }
  // Discard provenance comments with a parser so comment-like text inside templates stays visible.
  if (codeExtension.test(file)) code = javascript(file, code, true);
  if (file.endsWith(".py") || file.endsWith(".sh")) code = code.replace(/^\s*#.*$/gm, "");
  const reference = code.match(verificationReference);
  assert.ok(!reference, `${file} references a verification directory (${reference?.[0]})`);
}

function assertBuildEntries(build: string, canada: string) {
  const app = javascript(buildScript, build);
  const canadaConfig = javascript(canadaBuild, canada);

  // The page, the US script and Canada's worker are explicit files. Fail closed if a glob or directory walk selects them.
  const srcEntry = /^"src\/(?:[\w-]+\/)*[\w-]+\.[cm]?tsx?"$/;
  const entries = [...app.matchAll(/\bawait bundle\(\s*([^,]+),/g)].map(([, entry]) => entry.trim());
  assert.equal(entries.length, 3, "Expected a worker bundle, the US script and the page bundle");
  assert.equal(entries[0], "country.workerEntry", "Expected the country worker entry");
  assert.match(entries[1], srcEntry, "US script entry must be a literal file under src/");
  assert.match(entries[2], srcEntry, "Page entry must be a literal file under src/");
  // The US script is its own worker, so only Canada declares one.
  for (const [file, code, count] of [
    [buildScript, app, 0],
    [canadaBuild, canadaConfig, 1],
  ] as const) {
    const workers = [...code.matchAll(/\bworkerEntry:\s*([^,\n]+)/g)].map(([, entry]) => entry.trim());
    assert.equal(workers.length, count, `${file} must declare ${count} worker entries`);
    for (const worker of workers)
      assert.match(worker, srcEntry, `${file} worker entry must be a literal file under src/`);
    assert.doesNotMatch(code, /\bdocs[\\/]|["'`]docs["'`]/, `${file} cannot use documentation as a build input`);
  }
  assert.deepEqual(
    [...app.matchAll(/\bentryPoints:\s*([^\n]+)/g)].map(([, entry]) => entry.trim()),
    ["[path.resolve(root, entry)],"],
    "esbuild must receive the explicit entry",
  );
}

// Imported by check-scope.test.ts so it runs in both country shards and the full suite.
test("non-US code avoids direct verification paths and the build uses explicit source entries", () => {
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
  assertBuildEntries(
    fs.readFileSync(path.join(root, buildScript), "utf8"),
    fs.readFileSync(path.join(root, canadaBuild), "utf8"),
  );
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
] as const;

for (const [name, code] of verificationProbes) {
  test(`the guard rejects ${name}`, () => {
    assert.throws(() => assertVerificationBoundary("tests/probe.ts", code), /references a verification directory/);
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
  const script = build.replace('"src/us/ui/script.ts"', 'fs.globSync("**/p658-page.ts", { cwd: root })[0]');
  assert.notEqual(script, build);
  assert.throws(
    () => assertBuildEntries(script, fs.readFileSync(path.join(root, canadaBuild), "utf8")),
    /US script entry must be a literal file under src/,
  );
});

test("an approved reader can change comments but needs approval for another verification reference", () => {
  const file = "tests/portfolio.test.ts";
  const code = fs.readFileSync(path.join(root, file), "utf8");
  assert.doesNotThrow(() => assertVerificationBoundary(file, `${code}\n// Documentation for the disclosure test.`));
  assert.throws(
    () =>
      assertVerificationBoundary(file, `${code}\nfs.readFileSync("docs/verification/2026/sources/p658-probe.txt");`),
    /references a verification directory/,
  );
});
