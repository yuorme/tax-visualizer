import assert from "node:assert/strict";
import test from "node:test";
import { restoreUsScenario } from "../../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { child, household, year } from "../p414-midwest/production.ts";

// A blank past lump sum retirement credit means No. See docs/verification/2026/us/p664-oh.md#blank-prior-credit.
const only = (...codes: string[]) => ({
  ...year,
  jurisdictions: year.jurisdictions.filter(j => codes.includes(j.jurisdiction)),
});
function bar(s: UsScenario) {
  const result = calculateHousehold(s, only(s.home, "US-OH")).results.find(r => r.jurisdiction === "US-OH");
  assert.ok(result);
  return result;
}
function answered(s: UsScenario, prior?: boolean, carry?: number) {
  const copy = structuredClone(s);
  delete copy.filingUnit.ohPriorLumpSumRetirementCredit;
  if (prior !== undefined) copy.filingUnit.ohPriorLumpSumRetirementCredit = prior;
  if (carry !== undefined) copy.filingUnit.ohAnnualLumpSumCarryforward = carry;
  return copy;
}
function note(s: UsScenario) {
  const line = bar(s).tax.lines.find(l => l.id === "state-income");
  return line && "assumption" in line ? line.assumption : undefined;
}
const disclosed = (s: UsScenario) => !!note(s)?.includes("Assumes no prior Ohio lump sum retirement credit.");

const places: UsScenario["homeOverrides"][] = [
  undefined,
  {
    home: "US-OH",
    year: 2026,
    cityEffectivePercentOfGross: 2.5,
    ohSchoolDistrict: { base: "traditional", ratePercent: 1 },
  },
  {
    home: "US-OH",
    year: 2026,
    cityEffectivePercentOfGross: 0,
    ohSchoolDistrict: { base: "earned", ratePercent: 1.25 },
  },
];

test("Blank equals No, and the assumption shows exactly when Yes could change the total", () => {
  let shown = 0;
  let hidden = 0;
  for (const home of ["US-OH", "US-NY"] as const)
    for (const status of ["single", "head-of-household", "married-filing-jointly"] as const)
      for (const age of [27, 45, 62, 65, 70])
        for (const income of [0, 14000, 30000, 60000, 105000, 260000])
          for (const pension of age > 60 ? [0, 9000] : [0])
            for (const tenure of ["owner", "renter"] as const)
              for (const place of home === "US-OH" ? places : [undefined]) {
                const joint = status === "married-filing-jointly";
                const s = household(home, {
                  wages: joint ? [income / 2, income / 2] : [income],
                  status,
                  tenure,
                  adultAge: age,
                  dependents: status === "head-of-household" ? [child(8)] : [],
                  ...(place && { overrides: place }),
                });
                s.filingUnit.ohPriorLumpSumDistributionCredit = false;
                if (pension)
                  Object.assign(s.filingUnit.adults[0], {
                    annualQualifyingPension: pension,
                    ohRetirementIncome: pension,
                  });
                const id = JSON.stringify({ home, status, age, income, pension, tenure, place });
                const blank = bar(answered(s)).tax;
                const no = bar(answered(s, false)).tax;
                assert.equal(blank.status, no.status, id);
                assert.equal(blank.netYearlyTax, no.netYearlyTax, id);
                assert.equal(blank.knownTaxSubtotal, no.knownTaxSubtotal, id);
                assert.equal(disclosed(answered(s, false)), false, id);
                if (no.netYearlyTax === null) {
                  assert.deepEqual(blank, no, id);
                  continue;
                }
                // Under 5 cents is Indian Hill's share of the statewide city average, where Yes ends a village pension deduction.
                const claimed = [0, 1000000].map(carry => bar(answered(s, true, carry)).tax.netYearlyTax);
                const matters = claimed.some(total => Math.abs((total ?? 0) - (no.netYearlyTax ?? 0)) >= 0.05);
                assert.equal(disclosed(answered(s)), matters, `${id} ${no.netYearlyTax} ${claimed}`);
                if (matters) shown++;
                else hidden++;
              }
  assert.ok(shown > 300 && hidden > 100, `${shown} shown, ${hidden} hidden`);
});

test("Five ordinary working-age households now have totals", () => {
  const { profiles } = loadProfiles(2026);
  // Totals from the independent worksheet, tests/us/p736/states/OH/hand.csv.
  for (const [name, tenure, expected] of [
    ["single", "renter", "12410.30"],
    ["hoh-one-child", "renter", "5690.64"],
    ["mfj-no-children", "owner", "26794.67"],
    ["mfj-two-children", "owner", "17638.19"],
    ["single-high-itemizing", "owner", "86963.51"],
  ] as const) {
    const profile = profiles.find(p => p.id === name);
    assert.ok(profile);
    // Restoring drops the example's in-memory facts, as any visitor's saved household does.
    const s = restoreUsScenario(JSON.parse(JSON.stringify(profileScenario(profile, tenure, "US-OH"))));
    assert.ok(s);
    delete s.seniorResidence;
    const { tax } = bar(s);
    assert.equal(tax.status, "complete");
    assert.equal(tax.netYearlyTax?.toFixed(2), expected, name);
    assert.ok(disclosed(s));
  }
});

test("The page names the assumption at home, as a destination and in the chart, and Yes still asks for the carry", () => {
  const field = (s: UsScenario) =>
    fieldsFor("Retirement", s, viewSchema.parse({})).find(f => f.id === "ohPriorLumpSumRetirementCredit");
  const s = answered(household("US-OH", { wages: [60000] }));
  assert.equal(field(s)?.effective, "No past claim assumed");
  assert.match(field(s)?.hint ?? "", /^Blank assumes no past claim\./);
  const ohio = (x: UsScenario) => {
    const page = topicEstimate({ scenario: x, destination: "US-OH", chartMembers: ["US-OH"] }, year);
    const column = x.home === "US-OH" ? page.home : page.destination;
    assert.equal(column.status, "available");
    return [column.ohioHistory, page.chart.find(c => c.jurisdiction === "US-OH")?.assumption];
  };
  const away = answered(household("US-NY", { wages: [60000] }));
  for (const x of [s, away]) {
    for (const text of ohio(x))
      assert.match(text ?? "", /Answer “Prior Ohio lump sum retirement credit” under Retirement/);
    assert.deepEqual(ohio(answered(x, false)), [undefined, undefined]);
  }
  const yes = bar(answered(s, true));
  assert.equal(yes.tax.status, "incomplete");
  assert.match(JSON.stringify(yes.tax.gaps), /ohAnnualLumpSumCarryforward/);
});
