import assert from "node:assert/strict";
import test from "node:test";
import { ordinary, topicEdits } from "../../../scripts/us/test-fixtures/ordinary-edits.ts";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { withheldJurisdictions } from "../../../src/us/publication/load.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";

test("ordinary edits and 40 common pairs keep 50 published totals and the visitor's answers", t => {
  const data = productionYear(2026);
  const held = withheldJurisdictions(2026);
  const states = data.jurisdictions.map(j => j.jurisdiction).filter(h => !held.includes(h));
  assert.equal(states.length, 50);
  const full = process.env.US_ALL_EDITS === "1";
  // Discover and read back every binding even on the short CI run.
  const topics = [...topicEdits(states, scenario => topicEstimate({ scenario }, data, held))];
  const roster = [...ordinary(true)];
  const probes = full ? [...roster, ...topics] : [...ordinary(false)];
  let excluded = 0;
  for (const { name, scenario, controls, exception } of probes) {
    const before = structuredClone(scenario);
    const result = topicEstimate({ scenario, chartMembers: states }, data, held);
    assert.deepEqual(scenario, before, name);
    assert.equal(result.states.length, 50, name);
    for (const row of result.states) {
      const at = `${name} → ${row.jurisdiction}`;
      if (row.status === "blank" && (row.jurisdiction === exception?.[0] || exception?.[0] === "federal")) {
        assert.ok(row.questions.length && row.questions.every(q => q.path === exception[1] && q.reason), at);
        excluded++;
        continue;
      }
      assert.equal(row.status, "complete", `${at} ${"questions" in row ? JSON.stringify(row.questions) : ""}`);
      assert.ok(Number.isFinite(row.netTax), at);
      for (const answer of row.assumedAnswers) {
        assert.ok(
          result.chart.find(bar => bar.jurisdiction === row.jurisdiction)?.assumption?.includes(answer.note),
          at,
        );
        // Maine links the utility allowance to the actual gross rent box (#1239).
        // The entered rent is displayed unchanged, only the utilities are assumed.
        const rent = scenario.household.monthlyQualifyingRent;
        if (row.jurisdiction === "US-ME" && answer.control === "monthlyQualifyingRent" && rent !== undefined) {
          const monthly = result.quantities.monthlyQualifyingRent;
          assert.equal(monthly.status, "available", at);
          assert.equal(monthly.origin, "User-entered", at);
          assert.equal(monthly.value, rent, at);
          assert.equal(answer.effective, `$${rent.toLocaleString("en-US")}`, at);
          const gross = rent * (scenario.household.qualifyingRentMonths ?? 12);
          const utilities = Math.round((gross * 15) / 100);
          assert.ok(
            answer.note.includes(
              `$${utilities.toLocaleString("en-US")} for utilities (assumed 15%), $${(gross - utilities).toLocaleString("en-US")} qualifies`,
            ),
            at,
          );
        } else assert.ok(!controls.includes(answer.control), `${at} ${answer.note}`);
      }
    }
  }
  t.diagnostic(`${probes.length} edits × 50 states, ${excluded} out-of-scope questions`);
});
