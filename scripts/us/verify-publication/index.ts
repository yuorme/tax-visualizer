// Publication check for the US year (#434). Computes every launch profile for each jurisdiction and compares the
// result with data/us/<year>/publication/status.yaml. tests/us/p10/status.test.ts runs the same comparison in CI.
//   npm run verify:publication                 check and print a summary; exit 1 if status.yaml is stale
//   npm run verify:publication -- --write      rewrite status.yaml from this run
//   npm run verify:publication -- --markdown   also print the jurisdiction table as Markdown
//   npm run verify:publication -- --bundle     also measure dist/index.html (run npm run build first) and zod copies

import fs from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { Document } from "yaml";
import { jurisdictionNames } from "../../../src/ui/country/jurisdiction-names.ts";
import { taxYearSchema } from "../../../src/us/contracts/values.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import type { PublicationStatusFile } from "../../../src/us/data/schema.ts";
import { checkJurisdiction, type JurisdictionCheck } from "../../../src/us/publication/check.ts";
import { loadProfiles, loadStatus, statusPath } from "../../../src/us/publication/load.ts";
import { publicationStatus } from "../../../src/us/publication/status.ts";
import { evidencedJurisdictions } from "../acceptance/compare.ts";
import { pageSize, zodCopies } from "./bundle.ts";
import { editorBlockers, editorSource } from "./editor.ts";

const args = new Set(process.argv.slice(2));
const year = taxYearSchema.value;
const data = loadYear(year);
const launch = loadProfiles(year);
const kib = (bytes: number) => `${(bytes / 1024).toFixed(0)} KiB`;

const launchBlockers = editorBlockers(launch, editorSource());
const timings: { code: string; slowest: number; median: number; over: number }[] = [];
const checks: JurisdictionCheck[] = [];
let skipped = 0;
const started = performance.now();
const budget = launch.performance.maxBarMilliseconds;
for (const column of data.jurisdictions) {
  const code = column.jurisdiction;
  // One untimed warm-up so the first jurisdiction does not pay for module compilation.
  if (!timings.length) checkJurisdiction(data, launch, code);
  const check = checkJurisdiction(data, launch, code, { clock: () => performance.now() });
  checks.push(check);
  skipped += check.skippedEdits;
  const sorted = [...check.barMilliseconds].sort((a, b) => a - b);
  timings.push({
    code,
    slowest: sorted.at(-1) ?? 0,
    median: sorted[Math.floor(sorted.length / 2)] ?? 0,
    over: sorted.filter(ms => ms > budget).length,
  });
}
// Timing stays out of the decision: it varies by machine and load, so status.yaml must not depend on it.
const evidence = evidencedJurisdictions(launch);
const unsupported = launch.acceptance.verifiedJurisdictions.filter(code => !evidence.has(code));
if (unsupported.length) {
  console.error(`Missing passing launch evidence for declared jurisdictions: ${unsupported.join(", ")}`);
  process.exitCode = 1;
}
const computed = publicationStatus(data, launch, checks, launchBlockers, evidence);

const codes = Object.keys(computed.jurisdictions) as (keyof typeof computed.jurisdictions)[];
// Own blockers leave out the acceptance blocker that every jurisdiction carries until the comparisons exist.
const own = (code: (typeof codes)[number]) =>
  computed.jurisdictions[code].blockers.filter(b => b.check !== "acceptance");
const passing = codes.filter(code => own(code).length === 0);
console.log(
  `${codes.length} jurisdictions × ${launch.profiles.reduce((n, p) => n + p.tenures.length, 0)} profile runs ` +
    `(home and column) plus ${launch.editableInputs.edits.length} editor entries; ${skipped} entries not offered.`,
);
console.log(
  `Jurisdiction checks other than acceptance pass: ${passing.length}; fail: ${codes.length - passing.length}.`,
);
console.log(`Launch blockers (every jurisdiction): ${launchBlockers.length}.`);
for (const b of launchBlockers) console.log(`  ${b.path}: ${b.reason}`);
const published = codes.filter(code => computed.jurisdictions[code].status === "published");
console.log(`Published: ${published.length ? published.join(", ") : "none"}.`);

// Causes across jurisdictions, grouped by the issue the gap links.
const byIssue = new Map<string, Set<string>>();
for (const code of codes)
  for (const blocker of computed.jurisdictions[code].blockers) {
    const key = blocker.issues.length ? blocker.issues.map(n => `#${n}`).join(" ") : `unlinked ${blocker.check}`;
    byIssue.set(key, (byIssue.get(key) ?? new Set()).add(code.slice(3)));
  }
console.log("Failing jurisdictions by linked issue:");
for (const [key, set] of [...byIssue].sort((a, b) => b[1].size - a[1].size))
  console.log(`  ${key}: ${set.size} (${[...set].join(" ")})`);

const slowest = [...timings].sort((a, b) => b.slowest - a.slowest);
const medians = timings.map(t => t.median).sort((a, b) => a - b);
console.log(
  `Home estimate time (Node): median of jurisdiction medians ${(medians[Math.floor(medians.length / 2)] ?? 0).toFixed(1)} ms; ` +
    `slowest ${slowest
      .slice(0, 6)
      .map(t => `${t.code.slice(3)} ${t.slowest.toFixed(1)} ms`)
      .join(", ")}; budget ${budget} ms. ` +
    `Run took ${((performance.now() - started) / 1000).toFixed(1)} s.`,
);
const slow = timings.filter(t => t.over);
console.log(
  `Diagnostic only (browser timing is #734): ${slow.length ? slow.map(t => `${t.code.slice(3)} ${t.over}`).join(", ") : "no"} ` +
    "home estimates over budget.",
);

if (args.has("--markdown")) {
  const cell = (text: string) => text.replaceAll("|", "\\|");
  console.log(
    "\n| Jurisdiction | Result | Blockers other than acceptance (path, linked issue, profile runs) |\n| --- | --- | --- |",
  );
  for (const code of codes) {
    const detail = own(code)
      .map(b => {
        const issues = b.issues.length ? b.issues.map(n => `#${n}`).join(", ") : "no issue";
        return `${b.check} \`${cell(b.path)}\` (${issues}; ${b.profiles.length} runs)`;
      })
      .join("<br>");
    console.log(
      `| ${code.slice(3)} ${jurisdictionNames[code]} | ${own(code).length ? "fail" : "pass"} | ${detail || "—"} |`,
    );
  }
}

if (args.has("--bundle")) {
  const page = pageSize();
  console.log(
    `\ndist/index.html: ${kib(page.bytes)} (${page.bytes} bytes); gzip ${kib(page.gzipBytes)} (${page.gzipBytes} bytes).`,
  );
  const zod = await zodCopies();
  console.log(
    `US worker bundle: ${kib(zod.worker.total)}, of which zod ${kib(zod.worker.library)}. ` +
      `Page script: ${kib(zod.page.total)}, of which zod ${kib(zod.page.library)} (the worker is inlined as a string).`,
  );
}

const file = statusPath(year);
if (args.has("--write")) {
  const doc = new Document(computed);
  doc.commentBefore =
    " Generated by npm run verify:publication -- --write (#434). Do not edit by hand.\n" +
    " A jurisdiction is published only when it has no blockers and launchBlockers is empty.";
  fs.writeFileSync(file, doc.toString({ lineWidth: 0 }));
  console.log(`Wrote ${file}.`);
} else {
  let committed: PublicationStatusFile | undefined;
  try {
    committed = loadStatus(year);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
  }
  if (!committed || !isDeepStrictEqual(committed, computed)) {
    const changed = [
      ...(!isDeepStrictEqual(committed?.launchBlockers, computed.launchBlockers) ? ["launchBlockers"] : []),
      ...codes.filter(code => !isDeepStrictEqual(committed?.jurisdictions[code], computed.jurisdictions[code])),
    ];
    console.error(
      `${file} is stale${changed.length ? ` for ${changed.join(", ")}` : ""}. Review the change and run with --write.`,
    );
    process.exitCode = 1;
  } else console.log(`${file} matches this run.`);
}
