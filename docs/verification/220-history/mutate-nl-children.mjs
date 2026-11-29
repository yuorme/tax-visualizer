// Run from the repository root with Node 26, with no other checks running. Always restores the source.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";

const file = "src/engine/senior-supplements.ts";
const original = fs.readFileSync(file, "utf8");
const target = "schedule.ordinaryChild * children.kids";
assert.equal(original.split(target).length - 1, 1, "unique child-component mutation target");
const args = [
  "--import", "tsx", "--test", "--test-reporter=spec",
  "--test-name-pattern=NL calendar children", "tests/senior-supplements-history.test.ts",
];
const run = () => spawnSync(process.execPath, args, { encoding: "utf8", timeout: 30000 });
const baseline = run();
assert.equal(baseline.error, undefined);
assert.equal(baseline.status, 0, baseline.stdout + baseline.stderr);
let mutant;
try {
  fs.writeFileSync(file, original.replace(target,
    '(rule.program === "nl-seniors-benefit-calendar" ? 0 : schedule.ordinaryChild * children.kids)'));
  mutant = run();
} finally {
  fs.writeFileSync(file, original);
}
assert.equal(fs.readFileSync(file, "utf8"), original, "source restored");
assert.equal(mutant.error, undefined);
assert.equal(mutant.status, 1, mutant.stdout + mutant.stderr);
assert.doesNotMatch(mutant.stdout + mutant.stderr, /TransformError|SyntaxError/);
assert.match(mutant.stdout, /combined: 1418\.27 != 1408\.27/);
console.log("Killed 1/1: removing only the NL calendar child component fails the new household golden.");
console.log(mutant.stdout.split("\n").find(line => line.includes("combined: 1418.27 != 1408.27")));
