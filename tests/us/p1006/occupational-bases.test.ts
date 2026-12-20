import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import test from "node:test";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";

const directory = "tests/us/p736/states/AL";
const joint = ["AL/mfj-two-children/owner/traditional-401k", "AL/mfj-two-children/renter/traditional-401k"];

test("AL worksheet prices Birmingham premiums and deferrals separately across all 58 edits (#1006)", () => {
  const input = execFileSync(process.execPath, ["--import", "tsx", `${directory}/state.test.ts`, "--export-edits"], {
    encoding: "utf8",
  });
  const replay = spawnSync("python3", ["-B", `${directory}/worksheet.py`, "--bounds"], { encoding: "utf8", input });
  assert.equal(replay.status, 0, replay.stderr);
  assert.equal(replay.stderr, "");
  const rows = replay.stdout.trim().split("\n");
  assert.equal(rows.length, 58);
  assert.deepEqual(
    rows.filter(row => row.includes("/traditional-401k ")),
    [
      "AL/single/owner/traditional-401k 12384.4955 +0.6307 +2.9835",
      "AL/single/renter/traditional-401k 11525.8117 +0.6307 +2.9835",
      `${joint[0]} 13242.3447 +2.8182 +8.3556`,
      `${joint[1]} 12383.6610 +2.8182 +8.3556`,
    ],
  );
  const other = rows
    .filter(row => !row.includes("/traditional-401k "))
    .flatMap(row => row.split(" ").slice(2).map(Number));
  assert.equal(other.length, 108);
  assert.equal(Math.min(...other), -2.1818);
  assert.equal(Math.max(...other), 4.3242);
  assert.ok(rows.includes("AL/mfj-two-children/owner/property-bill 21924.4810 -2.1818 -0.6758"));
  // This interval still crosses a $5 state step inside the supported range.
  assert.ok(rows.includes("AL/mfj-two-children/owner/medical-expenses 16518.1647 -1.5150 +3.4851"));

  const data = loadYear(2026);
  const jurisdictions = data.jurisdictions.filter(j => j.jurisdiction === "US-AL");
  const edits: { id: string; scenario: UsScenario }[] = input
    .trim()
    .split("\n")
    .map(line => JSON.parse(line));
  for (const [index, id] of joint.entries()) {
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
    // Preserve the former stress case before Birmingham's wage base was known.
    const gross = price(scenario, 557_661 / 5_193_088, 109);
    const alternative = price(scenario, (557_661 - (27_471 * 300_570) / 100_000) / 5_193_088, 93);
    assert.equal(alternative.toFixed(4), ["13226.4448", "12367.7611"][index], id);
    assert.equal((gross - alternative).toFixed(4), "15.8999", id);
    const discount = (7471 * 300_570 + 20_000 * (300_570 - 195_893)) / 519_308_800;
    const current = price(scenario, 557_661 / 5_193_088 - discount / 1000, 101);
    assert.equal(current.toFixed(4), ["13233.9892", "12375.3055"][index], id);
    assert.equal((gross - current).toFixed(4), "8.3555", id);
    const reopened = price(scenario, 557_661 / 5_193_088 - (discount + (27_471 * 35_765) / 519_308_800) / 1000, 99);
    assert.equal((gross - reopened).toFixed(4), "10.2475", id);
  }

  // This historical $108.50 step lies above both current endpoints. Probe it separately.
  const bill = edits.find(e => e.id === "AL/mfj-two-children/owner/property-bill")?.scenario;
  assert.ok(bill);
  const priceBill = (scenario: UsScenario) => calculateHousehold(scenario, { ...data, jurisdictions }).results[0];
  const baseline = priceBill(bill).tax;
  assert.equal(baseline.status, "complete");
  assert.equal(baseline.netYearlyTax.toFixed(4), "21924.4810");
  for (const [local, line8, state, bound] of [
    [108.499999, 108, 3573, -4.515],
    [108.5, 109, 3568, 0.4851],
  ]) {
    const cityEffectivePercentOfGross = (local - (100_000 * 8308) / 519_308_800) / 1000;
    const { tax, incomeTax } = priceBill({
      ...bill,
      homeOverrides: { ...bill.homeOverrides, home: bill.home, year: bill.year, cityEffectivePercentOfGross },
    });
    assert.equal(tax.status, "complete");
    assert.equal(incomeTax.status, "complete");
    assert.equal(incomeTax.value.stateReturn.bases[0].returnLines.occupationalDeduction, line8);
    assert.equal(tax.lines.find(l => l.id === "state-income")?.amount, state);
    const roundOut = bound < 0 ? Math.floor : Math.ceil;
    assert.equal(roundOut((baseline.netYearlyTax - tax.netYearlyTax) * 10_000) / 10_000, bound);
  }
});
