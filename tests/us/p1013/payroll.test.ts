import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import golden from "./golden.json" with { type: "json" };

const year = loadYear(2026);
const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-OR") };
const profiles = loadProfiles(2026).profiles;
function household(tenure: UsScenario["tenure"], name = "mfj-two-children") {
  const profile = profiles.find(p => p.id === name);
  assert.ok(profile);
  const scenario = profileScenario(profile, tenure, "US-OR");
  delete scenario.orWbfHours;
  return scenario;
}
function price(s: UsScenario) {
  return calculateHousehold(parseScenario(JSON.parse(JSON.stringify(s))), data).results[0];
}
const wbf = "or-workers-benefit-fund";

for (const tenure of ["owner", "renter"] as const) {
  for (const row of golden.cases) {
    test(`Oregon WBF ${tenure} ${row.id}, statewide and Baker`, () => {
      const retired = row.id === "no-wages";
      const baseline = retired ? golden.retired : golden.joint;
      const s = household(tenure, retired ? "single-senior-retired" : "mfj-two-children");
      if (row.hours.length) {
        const orWbfHours = Object.fromEntries(row.hours.map((h, i) => [s.filingUnit.adults[i].id, h]));
        s.orWbfHours = parseScenario({ ...s, orWbfHours }).orWbfHours;
      }
      for (const baker of [false, true]) {
        if (baker)
          s.homeOverrides = {
            home: s.home,
            year: s.year,
            countyEffectivePercentOfGross: 0,
            cityEffectivePercentOfGross: 0,
          };
        const { tax, incomeTax } = price(s);
        const line = tax.lines.find(l => l.id === wbf);
        assert.ok(line);
        assert.equal(incomeTax.status, "complete");
        const previous = baseline[tenure] - (baker ? baseline.bakerReduction : 0);
        if (row.wbf === null) {
          assert.equal(line.status, "missing");
          assert.match(line.reason, /issues\/1015/);
          assert.ok(line.reason.includes(`$${row.conditional.toFixed(2)}`));
          assert.equal(tax.status, "incomplete");
          assert.deepEqual(tax.gaps, [{ path: wbf, reason: line.reason }]);
          assert.equal(tax.eligibleForRanking, false);
          assert.equal(tax.netYearlyTax, null);
          assert.ok(Math.abs(tax.knownTaxSubtotal - (previous - 37.44)) < 0.0001);
        } else {
          assert.equal(line.status, "estimated");
          assert.equal(line.amount, row.wbf);
          assert.equal(tax.status, "complete");
          assert.equal(tax.eligibleForRanking, true);
          assert.ok(Math.abs(tax.netYearlyTax - previous - row.delta) < 0.0001, String(tax.netYearlyTax));
        }
      }
    });
  }

  test(`Oregon WBF ${tenure} ignores stale hours on a nonworker and matches the wage earner by ID`, () => {
    const s = household(tenure, "mfj-eitc-two-children");
    const [paid, unpaid] = s.filingUnit.adults;
    assert.equal(unpaid.grossAnnualWages, 0);
    s.orWbfHours = { [unpaid.id]: 1200, [paid.id]: Array(40).fill(30) };
    assert.equal(price(s).tax.lines.find(l => l.id === wbf)?.amount, 10.8);
    // 34.5 × .009 = .3105. Rounding hours first would turn 35 × .009 into 32 cents.
    s.orWbfHours[paid.id] = [34.5];
    assert.equal(price(s).tax.lines.find(l => l.id === wbf)?.amount, 0.31);
    delete s.orWbfHours[paid.id];
    assert.equal(price(s).tax.lines.find(l => l.id === wbf)?.status, "missing");
  });
}

test("Oregon WBF rejects negative, empty and nonfinite hours", () => {
  const s = household("owner");
  for (const hours of [-1, [], [-1], Infinity, NaN, null])
    assert.throws(() => parseScenario({ ...s, orWbfHours: { "adult-1": hours } }), /orWbfHours/);
});
