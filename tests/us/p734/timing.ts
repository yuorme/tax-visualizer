// Time each #734 household's home estimate in Node against the 100 ms offline budget, as the #434 publication
// check (draft PR #735) does: one run, and two more for an estimate over budget, keeping the fastest.
//   node --import tsx tests/us/p734/timing.ts [--digests <file>]
// --digests writes each estimate's output digest (see digest.ts), as captured from origin/main in expected.json.
import { writeFileSync } from "node:fs";
import { loadYear } from "../../../src/us/data/load.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { outputDigest } from "./digest.ts";
import { budgetCases, maxBarMilliseconds } from "./profiles.ts";

const data = loadYear(2026);
const digests: Record<string, string> = {};
const rows: [string, number][] = [];
for (const { label, scenario } of budgetCases) {
  const columns = data.jurisdictions.filter(j => j.jurisdiction === scenario.home);
  const once = () => {
    const start = performance.now();
    const calculation = calculateHousehold(scenario, { ...data, jurisdictions: columns });
    return { calculation, elapsed: performance.now() - start };
  };
  let { calculation, elapsed } = once();
  for (let retry = 0; retry < 2 && elapsed > maxBarMilliseconds; retry++) elapsed = Math.min(elapsed, once().elapsed);
  digests[label] = outputDigest(calculation);
  rows.push([label, elapsed]);
}
for (const [label, elapsed] of rows)
  console.log(
    `${label.padEnd(36)} ${elapsed.toFixed(1).padStart(7)} ms${elapsed > maxBarMilliseconds ? "  OVER" : ""}`,
  );
const over = rows.filter(([, elapsed]) => elapsed > maxBarMilliseconds).length;
console.log(`${over} of ${rows.length} over the ${maxBarMilliseconds} ms budget`);
const out = process.argv.indexOf("--digests");
if (out > 0) writeFileSync(process.argv[out + 1], `${JSON.stringify(digests, null, 2)}\n`);
