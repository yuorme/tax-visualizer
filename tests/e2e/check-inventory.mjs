import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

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
assert.equal(serial.length, 37, "browser sequences");
assert.deepEqual(Object.fromEntries(stateCounts), {
  "built 1000 light": 166,
  "built 1000 dark": 1,
  "built 430 light": 11,
  "built 430 dark": 1,
  "built 375 light": 69,
  "built 375 dark": 12,
  "legacy 1000 light": 6,
  "legacy 430 light": 6,
  "legacy 375 light": 13,
});
const statesAt = (width, theme) =>
  serial
    .filter(page => page.page === "built" && page.width === width && page.colorScheme === theme)
    .flatMap(page => page.states.map(state => state.name));
const longLedger = "layout: all income tax ledger columns fit without scrolling";
const negativeChart = "chart labels: single GIS senior";
assert.deepEqual(statesAt(1000, "dark"), [negativeChart]);
assert.deepEqual(statesAt(430, "dark"), [longLedger]);
// The six frozen-page comparisons are the first 430px light states. Keep all five focused layout checks after them.
assert.deepEqual(statesAt(430, "light").slice(6), [
  "layout: flags fit selectors and heading, with chart flags only on wide screens",
  "layout: scenario link can be copied with the clipboard unavailable",
  longLedger,
  "layout: on phones the chart stays in view above the field being edited, and is released on short screens",
  negativeChart,
]);
const mobileScans = [
  "axe fresh Basic page",
  "axe notice with Show",
  "contrast failed calculation",
  "contrast flagged portfolio allocation",
  "contrast history omission",
  "contrast invalid childcare",
  "contrast net owner bill",
  "contrast open comparison tooltip",
  "contrast pending results",
  "contrast retirement elections",
  "contrast stacked negative chart",
  "contrast unmodelled ledger cell",
];
assert.deepEqual(
  scans.toSorted(),
  ["dark", "light"]
    .flatMap(theme => [
      `1000 ${theme}: contrast stacked negative chart`,
      ...mobileScans.map(scan => `375 ${theme}: ${scan}`),
    ])
    .toSorted(),
);
const states = [...stateCounts.values()].reduce((sum, count) => sum + count, 0);
const full = scans.filter(scan => scan.includes(": axe ")).length;
console.log(
  `e2e inventory matches: ${serial.length} sequences, ${states} states, ` +
    `${scans.length - full} contrast scans, ${full} full axe scans`,
);
