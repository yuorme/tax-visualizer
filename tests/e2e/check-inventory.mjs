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
assert.deepEqual(combined, serial, "shards must preserve the serial sequences, viewports, themes and contrast scans");

const states = serial.flatMap(page => page.states);
const scans = states.filter(state => state.contrast).length;
console.log(`e2e inventory matches: ${serial.length} sequences, ${states.length} states, ${scans} contrast scans`);
