import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import test from "node:test";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";

const directory = "tests/us/p736/states/AL";
const flagged = ["AL/mfj-two-children/owner/traditional-401k", "AL/mfj-two-children/renter/traditional-401k"];

test("AL worksheet withholds both joint deferral edits and checks the intermediate line 8 step (#1006)", () => {
  const input = execFileSync(process.execPath, ["--import", "tsx", `${directory}/state.test.ts`, "--export-edits"], {
    encoding: "utf8",
  });
  const replay = spawnSync("python3", ["-B", `${directory}/worksheet.py`, "--bounds"], { encoding: "utf8", input });
  assert.equal(replay.status, 1, replay.stderr);
  assert.equal(replay.stderr.trim(), `Withhold AL: wage-base range exceeds $15 for ${flagged.join(", ")}`);
  const rows = replay.stdout.trim().split("\n");
  assert.equal(rows.length, 58);
  assert.deepEqual(
    rows.filter(row => flagged.includes(row.split(" ")[0])),
    [`${flagged[0]} 13242.3447 +0.0000 +15.9000`, `${flagged[1]} 12383.6610 +0.0000 +15.9000`],
  );
  // At $108.50 the owner's Form 40 drops $5. Neither endpoint captures both extremes.
  assert.ok(rows.includes("AL/mfj-two-children/owner/property-bill 21924.4810 -4.5150 +0.4851"));

  const data = loadYear(2026);
  const jurisdictions = data.jurisdictions.filter(j => j.jurisdiction === "US-AL");
  const edits: { id: string; scenario: UsScenario }[] = input
    .trim()
    .split("\n")
    .map(line => JSON.parse(line));
  for (const [index, id] of flagged.entries()) {
    const scenario = edits.find(e => e.id === id)?.scenario;
    assert.ok(scenario, id);
    function price(base: UsScenario, cityEffectivePercentOfGross: number, line8: number) {
      const homeOverrides = { home: base.home, year: base.year, cityEffectivePercentOfGross };
      const { tax, incomeTax } = calculateHousehold({ ...base, homeOverrides }, { ...data, jurisdictions }).results[0];
      assert.equal(tax.status, "complete", id);
      assert.equal(incomeTax.status, "complete", id);
      assert.equal(incomeTax.value.stateReturn.bases[0].returnLines.occupationalDeduction, line8, id);
      assert.equal(incomeTax.value.federal.netIncomeTax, -457, id);
      assert.equal(tax.lines.find(l => l.id === "state-income")?.amount, [2943, 2988][index], id);
      return tax.netYearlyTax;
    }
    // Recreate the issue's pre-#999 comparison, including Opelika in the old uncertainty.
    const survey = price(scenario, 549_017 / 5_193_088, 107);
    const historical = price(scenario, 0.08959340033328918, 91);
    assert.equal((survey - historical).toFixed(4), "16.1273", id);
    // Now use 3% throughout and keep Opelika on gross pay under §14-26(f).
    const gross = price(scenario, 557_661 / 5_193_088, 109);
    const alternative = price(scenario, (557_661 - (27_471 * 300_570) / 100_000) / 5_193_088, 93);
    assert.equal(alternative.toFixed(4), ["13226.4448", "12367.7611"][index], id);
    assert.equal((gross - alternative).toFixed(4), "15.8999", id);
  }
});
