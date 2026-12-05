import assert from "node:assert/strict";
import test from "node:test";
import { changeHome, parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import type { JurisdictionData } from "../../../src/us/data/schema.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import incompleteGolden from "../p414-northeast/golden-batch4.json" with { type: "json" };
import { household, moved, near, year } from "../p414-south-central/production.ts";
import golden from "./golden-2026.json" with { type: "json" };

const home = "US-PA";
const pa = year.jurisdictions.find(column => column.jurisdiction === home);
assert.ok(pa);
const incompletePa: JurisdictionData = {
  ...pa,
  localIncome: { status: "missing", reason: "Incomplete PA fixture before attaching the local supplement" },
};
const paOnly = { ...year, jurisdictions: [pa] };

function result(scenario: UsScenario, fixture = paOnly, destination: UsScenario["home"] = home) {
  const bar = calculateHousehold(scenario, fixture).results.find(column => column.jurisdiction === destination);
  assert.ok(bar, destination);
  return bar;
}

function line(bar: ReturnType<typeof result>, id: string) {
  return bar.tax.lines.find(line => line.id === id);
}

type Household = keyof typeof golden;
function verifyRanked(id: Household, scenario: UsScenario, fixture = paOnly) {
  const expected = golden[id];
  const bar = result(scenario, fixture);
  assert.equal(bar.tax.eligibleForRanking, true);
  assert.equal(bar.tax.status, "complete");
  assert.deepEqual(bar.selectedElections, { status: "complete", value: expected.elections });
  assert.equal(bar.incomeTax.status, "complete");
  const income = bar.incomeTax.value;
  near(income.estimatedStateLocalIncomeTaxPaid.value, expected.payment, "Schedule A income tax payment");
  near(income.federal.allowedSalt, expected.allowedSalt, "allowed SALT");
  near(income.federal.taxableIncome, expected.federalTaxable, "federal taxable income");
  assert.deepEqual(
    income.stateReturn.bases.map(base => base.taxableIncome),
    expected.stateTaxable,
  );
  near(income.score, expected.score, "combined income tax and local levies");
  near(bar.tax.netYearlyTax, expected.netYearlyTax, "yearly tax");
  near(bar.tax.knownTaxSubtotal, expected.netYearlyTax, "known subtotal");
  assert.deepEqual(bar.tax.lines.map(line => line.id).sort(), Object.keys(expected.lines).sort());
  for (const [id, amount] of Object.entries(expected.lines)) near(line(bar, id)?.amount, amount, id);
}

for (const id of ["ny-owner", "tx-renting-family"] as const) {
  test(`PA ranks the moved ${id} and excludes LST from the Schedule A payment`, () => {
    verifyRanked(id, moved(id, home));
  });

  test(`PA still reports the missing-data path for ${id} in an explicitly incomplete fixture`, () => {
    const expected = incompleteGolden.PA.households[id];
    const bar = result(moved(id, home), { ...year, jurisdictions: [incompletePa] });
    assert.equal(bar.incomeTax.status, "incomplete");
    assert.deepEqual(bar.incomeTax.gaps.map(gap => gap.path).sort(), ["city-income", "county-income"]);
    assert.equal(bar.tax.status, "incomplete");
    assert.equal(bar.tax.eligibleForRanking, false);
    assert.equal(bar.tax.netYearlyTax, null);
    for (const id of incompleteGolden.PA.missingLines) assert.equal(line(bar, id)?.status, "missing", id);
    for (const [id, amount] of Object.entries(expected.lines)) near(line(bar, id)?.amount, amount, id);
    near(bar.tax.knownTaxSubtotal, expected.knownTaxSubtotal, "known incomplete subtotal");
  });
}

for (const [id, cityRate, eitRate, interest] of [
  ["mixed-eit-lst-owner", 1.052, 1, 35810],
  ["bristol-fee-only-owner", 0.052, 0, 36810],
] as const) {
  test(`PA ranks the ${id} using its entered EIT split on Schedule A`, () => {
    verifyRanked(
      id,
      household(home, {
        wages: [100000],
        tenure: "owner",
        entries: { annualMortgageInterest: interest },
        overrides: {
          annualPropertyBill: 5000,
          cityEffectivePercentOfGross: cityRate,
          paCityIncomeTaxPercentOfGross: eitRate,
        },
      }),
    );
  });
}

test("PA county and city overrides are home-only and accept explicit zero and clearing", () => {
  const scenario = moved("ny-owner", home);
  const comparison = "US-NY";
  const baseline = result(scenario, year);
  const comparisonBaseline = result(scenario, year, comparison);
  const overrides = {
    home,
    year: 2026,
    countyEffectivePercentOfGross: 0.5,
    cityEffectivePercentOfGross: 2.25,
  } as const;
  const entered = { ...scenario, homeOverrides: overrides };
  const overridden = result(entered, year);
  near(line(overridden, "county-income")?.amount, 505, "county override");
  near(line(overridden, "city-income")?.amount, 2272.5, "city override");
  assert.equal(overridden.inputs.countyEffectivePercentOfGross.status, "available");
  assert.equal(overridden.inputs.cityEffectivePercentOfGross.status, "available");
  assert.equal(overridden.inputs.countyEffectivePercentOfGross.origin, "User-entered");
  assert.equal(overridden.inputs.cityEffectivePercentOfGross.origin, "User-entered");
  assert.equal(overridden.incomeTax.status, "complete");
  near(overridden.incomeTax.value.estimatedStateLocalIncomeTaxPaid.value, 5918.2, "full entered income tax");
  assert.deepEqual(result(entered, year, comparison), comparisonBaseline);

  const withFee = { ...entered, homeOverrides: { ...overrides, paCityIncomeTaxPercentOfGross: 2 } };
  const split = result(withFee, year);
  near(line(split, "city-income")?.amount, 2272.5, "city bill with the separately identified LST");
  assert.equal(split.incomeTax.status, "complete");
  near(split.incomeTax.value.estimatedStateLocalIncomeTaxPaid.value, 5665.7, "deductible city EIT is $2,020");
  assert.deepEqual(result(withFee, year, comparison), comparisonBaseline);

  const feeOnly = result({ ...entered, homeOverrides: { ...overrides, paCityIncomeTaxPercentOfGross: 0 } });
  near(line(feeOnly, "city-income")?.amount, 2272.5, "fee-only city bill remains payable");
  assert.equal(feeOnly.incomeTax.status, "complete");
  near(feeOnly.incomeTax.value.estimatedStateLocalIncomeTaxPaid.value, 3645.7, "zero EIT still deducts county");

  const zeroed = result({
    ...entered,
    homeOverrides: { ...overrides, countyEffectivePercentOfGross: 0, cityEffectivePercentOfGross: 0 },
  });
  for (const id of ["county-income", "city-income"]) assert.equal(line(zeroed, id)?.amount, 0);
  assert.equal(zeroed.inputs.cityEffectivePercentOfGross.status, "available");
  assert.equal(zeroed.inputs.cityEffectivePercentOfGross.origin, "User-entered");
  assert.equal(zeroed.incomeTax.status, "complete");
  near(zeroed.incomeTax.value.estimatedStateLocalIncomeTaxPaid.value, 3140.7, "state-only payment after zero");

  const cleared = result({ ...entered, homeOverrides: { home, year: 2026, countyEffectivePercentOfGross: 0.5 } });
  assert.deepEqual(cleared.inputs.cityEffectivePercentOfGross, baseline.inputs.cityEffectivePercentOfGross);
  near(line(cleared, "city-income")?.amount, golden["ny-owner"].lines["city-income"], "restored city estimate");
  near(line(cleared, "county-income")?.amount, 505, "county entry remains");

  const movedAway = changeHome(withFee, comparison);
  const away = result(movedAway, year);
  for (const id of ["county-income", "city-income"]) assert.deepEqual(line(away, id), line(baseline, id));
  assert.deepEqual(result(changeHome(movedAway, home), year), baseline);
});

test("PA's deductible city rate requires an entered city total and cannot exceed it", () => {
  const scenario = moved("ny-owner", home);
  const split = { home, year: 2026, paCityIncomeTaxPercentOfGross: 1 } as const;
  assert.throws(() => parseScenario({ ...scenario, homeOverrides: split }), /requires a PA city override/);
  assert.throws(
    () => parseScenario({ ...scenario, homeOverrides: { ...split, cityEffectivePercentOfGross: 0.999 } }),
    /must be at most the total rate/,
  );
  assert.doesNotThrow(() =>
    parseScenario({ ...scenario, homeOverrides: { ...split, cityEffectivePercentOfGross: 1 } }),
  );
});

test("classifying the PA worker fee as an income levy fails the Schedule A golden", () => {
  const changed = structuredClone(paOnly);
  const local = changed.jurisdictions[0].localIncome;
  assert.equal(local.status, "available");
  const lst = local.population?.areas[0].levies.find(levy => levy.statutoryBase.kind === "per-worker");
  assert.ok(lst);
  lst.statutoryBase.kind = "local-taxable-income";
  assert.throws(() => verifyRanked("ny-owner", moved("ny-owner", home), changed), /Schedule A income tax payment/);
});
