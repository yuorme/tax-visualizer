import test from "node:test";
import { controlProfiles } from "../../../../../scripts/us/acceptance/cases.ts";
import { type StateAssertions, stateAssertions } from "../../../../../scripts/us/acceptance/guard.ts";
import { readEvidence, withFacts } from "../../../../../scripts/us/acceptance/scope.ts";
import { loadYear } from "../../../../../src/us/data/load.ts";
import { calculateHousehold } from "../../../../../src/us/engine/household.ts";
import { profileScenario } from "../../../../../src/us/publication/check.ts";

const assert: StateAssertions = stateAssertions("LA");

test("LA Schedule J needs both certificate answers on joint claims at home and in a comparison column", () => {
  const data = loadYear(2026);
  const controls = controlProfiles();
  const staged = withFacts(controls, readEvidence("LA"));
  const index = data.jurisdictions.findIndex(c => c.jurisdiction === "US-LA");
  const la = data.jurisdictions[index];
  const neighbour = data.jurisdictions[index - 1];
  for (const tenure of ["owner", "renter"] as const)
    for (const home of [la, neighbour]) {
      const columns = home === la ? [la] : [home, la];
      const price = (launch: typeof staged, stars?: number[]) => {
        const profile = launch.profiles.find(p => p.id === "mfj-child-care");
        assert.ok(profile);
        const scenario = profileScenario(profile, tenure, home.jurisdiction, "US-LA");
        const children = scenario.filingUnit.dependents;
        if (stars)
          stars.forEach((value, i) => {
            children[i].laCertifiedCareStars = value;
          });
        else if (launch === staged)
          assert.deepEqual(
            children.map(c => c.laCertifiedCareStars),
            [0, 0],
          );
        const result = calculateHousehold(scenario, { ...data, jurisdictions: columns }).results.find(
          r => r.jurisdiction === "US-LA",
        );
        assert.ok(result);
        return result;
      };
      assert.notEqual(price(controls).tax.status, "complete");
      assert.notEqual(price(controls, [0]).tax.status, "complete");
      const baseline = price(staged);
      assert.equal(baseline.tax.status, "complete");
      const total = baseline.tax.netYearlyTax;
      // Federal $1,443 + IT-540 $2,281 + FICA and indirect taxes (p736-ms-la.md).
      if (home === la) assert.ok(assert.within(total, tenure === "owner" ? 15283.1892 : 14001.0488, 0.01));
      // $25 ordinary cap. Two stars plus five stars yields $62.50, rounded once.
      for (const [stars, extra] of [
        [[0, 0], 0],
        [[2, 5], 63],
        [[5, 5], 100],
      ] as const) {
        const result = price(staged, [...stars]);
        assert.equal(result.tax.status, "complete");
        assert.equal(result.incomeTax.status, "complete");
        const credits = result.incomeTax.value.stateTaxes.flatMap(t => t.nonrefundableCredits);
        const amount = (id: string) => credits.filter(c => c.programId === id).reduce((n, c) => n + c.amount, 0);
        assert.equal(amount("la-dependent-care:nonrefundable"), 25);
        assert.equal(amount("la-workforce-child-care:nonrefundable"), extra);
        assert.equal(result.tax.lines.find(l => l.id === "state-income")?.amount, 2281 - extra);
        assert.ok(assert.within(result.tax.netYearlyTax, total - extra, 0.01));
      }
    }
});
