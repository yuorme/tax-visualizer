import assert from "node:assert/strict";
import test from "node:test";
import { calculateStateBase, stateBaseCandidates } from "../../../src/us/engine/state/base/index.ts";
import { editedScenario, profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { inputFor, complete as unpack } from "../p6a-sc/helpers.ts";
import { complete, household, year } from "../p414-south-central/production.ts";
import golden from "./golden.json" with { type: "json" };

const [ky] = year.jurisdictions.filter(j => j.jurisdiction === "US-KY");
assert.ok(ky);
const data = { ...year, jurisdictions: [ky] };
const options = { federalData: year.federal };
const launch = loadProfiles(2026);

for (const row of [...golden.launch, ...golden.edits]) {
  test(`KY Schedule A: ${row.profile} ${row.tenure}`, () => {
    const profile = launch.profiles.find(p => p.id === row.profile);
    assert.ok(profile);
    assert.ok(row.tenure === "owner" || row.tenure === "renter");
    const home = profileScenario(profile, row.tenure, "US-KY");
    if ("aligned" in row) {
      // Lawrenceburg has no occupational levy. The statewide pass adds both local payments.
      const aligned = structuredClone(home);
      aligned.homeOverrides = {
        home: "US-KY",
        year: 2026,
        countyEffectivePercentOfGross: 0,
        cityEffectivePercentOfGross: 0,
      };
      const { bar, income, tax } = complete(aligned, data);
      assert.equal(tax("state-income"), row.state);
      assert.equal(income.estimatedStateLocalIncomeTaxPaid.value, row.state);
      assert.equal(Number(bar.tax.netYearlyTax?.toFixed(2)), row.aligned);
    }
    const edit = launch.editableInputs.edits.find(e => e.id === "charitable-gifts");
    assert.ok(edit);
    const scenario = "aligned" in row ? home : editedScenario(home, edit);
    assert.ok(!("invalid" in scenario));
    const { bar, income, tax } = complete(scenario, data);
    assert.equal(income.elections.federal, "aligned" in row ? "itemized-income-tax" : "standard");
    assert.equal(income.elections.state, "itemized");
    assert.equal(tax("state-income"), row.state);
    assert.equal(Number(bar.tax.netYearlyTax?.toFixed(2)), row.home);
  });
}

for (const { agi, gift, allowed } of golden.limits) {
  test(`KY gift $${gift} at $${agi} AGI, both passes`, () => {
    for (const preliminary of [false, true]) {
      const input = inputFor({
        jurisdiction: "US-KY",
        wages: [agi],
        gifts: gift,
        mortgage: 10000,
        stateElection: "itemized",
        preliminary,
      });
      input.data = ky;
      const [base] = unpack(calculateStateBase(input, options));
      assert.equal(base.deduction, 10000 + allowed);
    }
  });
}

for (const { gift, joint, shares } of golden.split) {
  test(`KY applies the limits before dividing a $${gift} gift on one Schedule A`, () => {
    const input = inputFor({ jurisdiction: "US-KY", wages: [90000, 30000], stateElection: "itemized", gifts: gift });
    input.data = ky;
    const candidates = [...unpack(stateBaseCandidates(input, options))];
    assert.deepEqual(
      candidates.map(c => c.bases.map(b => b.deduction)),
      [[joint], shares],
    );
  });
}

test("Kentucky combined line 9 sums the separately rounded columns before the floor", () => {
  const input = inputFor({
    jurisdiction: "US-KY",
    wages: [50050.49, 50050.49],
    stateElection: "itemized",
    gifts: 8001,
  });
  input.data = ky;
  const [joint, split] = [...unpack(stateBaseCandidates(input, options))];
  assert.equal(joint.bases[0].deduction, 7500);
  assert.deepEqual(
    split.bases.map(b => b.deduction),
    [3751, 3751],
  );
});

test("Kentucky contribution base uses filed income after Schedule M, even with stale wages", () => {
  const input = inputFor({ jurisdiction: "US-KY", wages: [90000], stateElection: "itemized", gifts: 40000 });
  input.data = ky;
  input.filingUnit.adults[0].annualQualifyingPension = 20000;
  assert.equal(input.federal.pass, "final");
  input.federal.lines.adjustedGrossIncome = 70000;
  const [base] = unpack(calculateStateBase(input, options));
  assert.equal(base.adjustedGrossIncome, 50000);
  assert.equal(base.deduction, 29750);
});

test("Blank and zero gifts agree, and the floor can keep a return on the Kentucky standard deduction", () => {
  for (const annualCharitableGifts of [undefined, 0, 3800, 4000]) {
    const s = household("US-KY", { wages: [100000], entries: { annualCharitableGifts } });
    const { income } = complete(s, data);
    assert.equal(income.elections.state, annualCharitableGifts === 4000 ? "itemized" : "standard");
    assert.equal(income.stateReturn.bases[0].deduction, annualCharitableGifts === 4000 ? 3500 : 3360);
  }
});
