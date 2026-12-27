import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  assertCountryLinkInventory,
  assertE2eShardCoverage,
  discoverCountryLinkFiles,
  householdContextsFor,
  planBrowserJobs,
  topicContextsFor,
} from "../../scripts/e2e-shards.ts";

const smoke = fileURLToPath(new URL("./smoke.mjs", import.meta.url));
const inventory = (...args) =>
  JSON.parse(execFileSync(process.execPath, [smoke, "--inventory", ...args], { encoding: "utf8" }));

const serial = inventory();
const combined = ["features", "desktop", "responsive"].flatMap(shard => {
  const pages = inventory("--shard", shard);
  assert.ok(pages.length > 0, `${shard} must run at least one browser sequence`);
  return pages;
});
assert.deepEqual(combined, serial, "shards must preserve the serial sequences, viewports, themes and axe scans");

const stateCounts = new Map();
const scans = [];
for (const { page, width, colorScheme, states } of serial) {
  const viewport = `${width} ${colorScheme}`;
  const key = `${page} ${viewport}`;
  stateCounts.set(key, (stateCounts.get(key) ?? 0) + states.length);
  for (const state of states) for (const { name, kind } of state.scans) scans.push(`${viewport}: ${kind} ${name}`);
}
assert.equal(serial.length, 39, "browser sequences");
assert.deepEqual(Object.fromEntries(stateCounts), {
  "built 1000 light": 175,
  "built 1000 dark": 6,
  "built 1280 light": 1,
  "built 1280 dark": 1,
  "built 430 light": 16,
  "built 430 dark": 6,
  "built 375 light": 75,
  "built 375 dark": 17,
  "legacy 1000 light": 6,
  "legacy 430 light": 6,
  "legacy 375 light": 14,
});
const statesAt = (plan, width, theme) =>
  plan
    .filter(page => page.page === "built" && page.width === width && page.colorScheme === theme)
    .flatMap(page => page.states);
const longLedger = "layout: all income tax ledger columns fit without scrolling";
const negativeChart = "chart labels: single GIS senior";
const focusRing = "layout: every segmented button shows its whole focus ring";
const freshBasic = "layout: a new visit opens Other income at Basic, with no accessibility violations";
const show = "layout: hidden advanced values are named for both adults, and Show opens the level, adult and field";
const payableFrom =
  "layout: the pension payable-from date shows only with a QPP stop, and #270's example shows $1,376 of QPP";
const payableFromScan = { kind: "contrast", name: "QPP payable-from date and tooltip" };

function assertRequiredCheckpoints(plan) {
  const expect = (width, theme, name, scan) => {
    const matches = statesAt(plan, width, theme).filter(state => state.name === name);
    assert.equal(matches.length, 1, `${width}px ${theme} must run ${name} exactly once`);
    if (scan)
      assert.deepEqual(
        matches[0].scans.find(entry => entry.name === scan.name),
        scan,
        name,
      );
  };
  const namesAt = (width, theme) => statesAt(plan, width, theme).map(state => state.name);
  const detail = "comparison: three views share a destination and restore the detailed ledgers";
  const afterTax = "Nationwide: after-tax income bars, scores, sorting and shared link";
  const history = "history: home and destination pairs, differences and accessible figures in all modes and bases";
  const negativeAfterTax = [
    "Nationwide: negative after-tax ticks and labels fit with $1,000 monthly spending",
    "Nationwide: negative after-tax ticks and labels fit with $150,000 monthly spending",
  ];
  for (const width of [375, 430, 1000]) {
    for (const theme of ["light", "dark"]) {
      expect(width, theme, detail);
      expect(width, theme, history);
      expect(width, theme, afterTax, width === 430 ? undefined : { kind: "contrast", name: "after-tax chart options" });
      for (const name of negativeAfterTax) expect(width, theme, name);
    }
  }
  for (const theme of ["light", "dark"]) expect(1280, theme, history);
  assert.deepEqual(namesAt(1000, "dark"), [negativeChart, detail, afterTax, ...negativeAfterTax, history]);
  assert.deepEqual(namesAt(430, "dark"), [longLedger, detail, afterTax, ...negativeAfterTax, history]);
  // The first six states are frozen-page comparisons. Keep the focused 430px light checks after them.
  assert.deepEqual(namesAt(430, "light").slice(6), [
    "layout: flags fit selectors and heading, with chart flags only on wide screens",
    "layout: scenario link can be copied with the clipboard unavailable",
    longLedger,
    "layout: on phones the chart stays in view above the field being edited, and is released on short screens",
    negativeChart,
    detail,
    afterTax,
    ...negativeAfterTax,
    history,
  ]);
  expect(375, "dark", focusRing);
  expect(1000, "light", show);
  expect(
    1000,
    "light",
    "municipal rates round consistently after editing, restoring a local save and opening a share link",
  );
  expect(1000, "light", payableFrom);
  expect(375, "light", payableFrom, payableFromScan);
  expect(375, "dark", "layout: retirement-age inputs fit with every field showing", payableFromScan);
  for (const theme of ["light", "dark"]) {
    expect(375, theme, freshBasic, { kind: "axe", name: "fresh Basic page" });
    const notice = theme === "light" ? show : "layout: the Advanced notice with a Show action is accessible";
    expect(375, theme, notice, { kind: "axe", name: "notice with Show" });
  }
}

assertRequiredCheckpoints(serial);
test("inventory rejects replacing the dark focus-ring checkpoint with a ledger check", () => {
  const swapped = structuredClone(serial);
  const focus = statesAt(swapped, 375, "dark").find(state => state.name === focusRing);
  const ledger = statesAt(swapped, 430, "dark").find(state => state.name === longLedger);
  assert.ok(focus && ledger);
  assert.deepEqual(focus.scans, ledger.scans, "replacement preserves scan counts");
  Object.assign(focus, ledger);
  assert.throws(() => assertRequiredCheckpoints(swapped), /375px dark must run layout: every segmented button/);
});

const mobileScans = [
  "axe fresh Basic page",
  "axe notice with Show",
  "contrast after-tax chart options",
  "contrast failed calculation",
  "contrast flagged portfolio allocation",
  "contrast history omission",
  "contrast invalid childcare",
  "contrast net owner bill",
  "contrast open comparison tooltip",
  "contrast pending results",
  "contrast QPP payable-from date and tooltip",
  "contrast retirement elections",
  "contrast stacked negative chart",
  "contrast unmodelled ledger cell",
];
assert.deepEqual(
  scans.toSorted(),
  ["dark", "light"]
    .flatMap(theme => [
      `1000 ${theme}: contrast after-tax chart options`,
      `1000 ${theme}: contrast stacked negative chart`,
      ...mobileScans.map(scan => `375 ${theme}: ${scan}`),
    ])
    .toSorted(),
);
const states = [...stateCounts.values()].reduce((sum, count) => sum + count, 0);
const full = scans.filter(scan => scan.includes(": axe ")).length;
assertCountryLinkInventory();
const e2eFeaturePlan = planBrowserJobs("us");
const files = discoverCountryLinkFiles();
function featureCases([spec, ...args]) {
  if (spec === "tests/us/p9b/edit-household.mjs") {
    return householdContextsFor(args).map(({ width, colorScheme }) => `${spec} ${width} ${colorScheme}`);
  }
  if (spec === "tests/us/p9c/edit-topics.mjs") {
    return topicContextsFor(args).map(({ width, colorScheme }) => `${spec} ${width} ${colorScheme}`);
  }
  assert.deepEqual(args, [], spec);
  return [spec];
}
assertE2eShardCoverage(
  files.flatMap(file => featureCases([file])),
  e2eFeaturePlan.map(shard => shard.commands.flatMap(featureCases)),
);
assert.ok(e2eFeaturePlan.length > 0, "e2e-features shards must be non-empty");

console.log(
  `e2e inventory matches: ${serial.length} sequences, ${states} states, ` +
    `${scans.length - full} contrast scans, ${full} full axe scans, ` +
    `${files.length} country-link specs across ` +
    `${e2eFeaturePlan.length} shards`,
);
