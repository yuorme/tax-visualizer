import assert from "node:assert/strict";
import test from "node:test";
import kyItemized from "../../../data/us/2026/south-central/ky-itemized.json" with { type: "json" };
import { group, number, program } from "../../../src/us/engine/federal/parameters.ts";
import { calculateStateBase, stateBaseCandidates } from "../../../src/us/engine/state/base/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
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
const lawrenceburg = { cityEffectivePercentOfGross: 0, countyEffectivePercentOfGross: 0 };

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
        ...lawrenceburg,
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

test("Kentucky standalone Schedule A parameters track the adopted federal limits", () => {
  const { charity, limitation } = kyItemized;
  for (const status of ["single", "head-of-household", "married-filing-jointly"] as const) {
    const p = program(year.federal, "incomeTax", "us-federal-itemized-deductions-v1", status).params;
    const gifts = group(p.charity, "charity");
    const limit = group(p["high-income-limitation"], "high-income-limitation");
    assert.equal(charity.cashCeilingRate, number(gifts, "cash-agi-ceiling-rate", "fraction"));
    assert.equal(charity.floorRate, number(gifts, "itemized-agi-floor-rate", "fraction"));
    assert.equal(limitation.numerator, number(limit, "numerator", "count"));
    assert.equal(limitation.denominator, number(limit, "denominator", "count"));
    assert.equal(
      limitation.threshold[status],
      number(group(limit["taxable-income-threshold"], "threshold"), status, "USD/year"),
    );
  }
});

test("Kentucky applies §68 after the gift floor, with federal SALT already capped", () => {
  const row = golden.highIncome;
  for (const overrides of [lawrenceburg, undefined]) {
    const s = household("US-KY", { wages: [row.wages], entries: { annualCharitableGifts: row.gifts }, overrides });
    const { bar, income, tax } = complete(s, data);
    assert.equal(income.stateReturn.bases[0].deduction, row.deduction);
    assert.equal(tax("state-income"), row.state);
    assert.equal(tax("federal-income"), row.federal);
    assert.equal(Number(bar.tax.netYearlyTax?.toFixed(2)), overrides ? row.aligned : row.home);
  }
});

test("Kentucky §68 limits interest as well as gifts, starting at the first rounded dollar", () => {
  for (const [wages, gifts, expected] of [
    [640600, 0, 10000],
    [640609, 0, 10000],
    [640610, 0, 9999],
    [650600, 8253, 14459],
  ]) {
    for (const status of ["single", "head-of-household"] as const) {
      const input = inputFor({
        jurisdiction: "US-KY",
        wages: [wages],
        status,
        dependents: status === "single" ? 0 : 1,
        mortgage: 10000,
        gifts,
        stateElection: "itemized",
      });
      input.data = ky;
      assert.equal(unpack(calculateStateBase(input))[0].deduction, expected);
    }
  }
});

test("Kentucky measures the §68 excess after the Schedule M pension subtraction", () => {
  const input = inputFor({ jurisdiction: "US-KY", wages: [640600], mortgage: 10000, stateElection: "itemized" });
  input.data = ky;
  input.filingUnit.adults[0].annualQualifyingPension = 20000;
  assert.equal(input.federal.pass, "final");
  input.federal.lines.adjustedGrossIncome = 660600;
  assert.equal(unpack(calculateStateBase(input))[0].deduction, 10000);
});

test("Kentucky joint and combined §68 deductions agree for these equal incomes", () => {
  const input = inputFor({
    jurisdiction: "US-KY",
    wages: [400000, 400000],
    mortgage: 37000,
    gifts: 4000,
    stateElection: "itemized",
  });
  input.data = ky;
  const [joint, split] = [...unpack(stateBaseCandidates(input, options))];
  assert.equal(joint.bases[0].deduction, 35308);
  assert.deepEqual(
    split.bases.map(b => b.deduction),
    [17654, 17654],
  );
});

test("Kentucky elects combined filing when only one spouse loses part of Schedule A to §68", () => {
  const row = golden.unevenIncome;
  for (const overrides of [lawrenceburg, undefined]) {
    const s = household("US-KY", {
      status: "married-filing-jointly",
      wages: row.wages,
      entries: { annualCharitableGifts: row.gifts },
      overrides,
    });
    const { bar, income, tax } = complete(s, data);
    assert.equal(income.elections.state, "itemized");
    assert.equal(income.stateReturn.filing, row.filing);
    assert.deepEqual(
      income.stateReturn.bases.map(b => b.deduction),
      row.deductions,
    );
    assert.equal(tax("state-income"), row.state);
    assert.equal(tax("federal-income"), row.federal);
    assert.equal(Number(bar.tax.netYearlyTax?.toFixed(2)), overrides ? row.aligned : row.home);
  }
});

test("Kentucky limits each rounded share in both passes, leaving joint filing unchanged", () => {
  const { wages, gifts, deductions } = golden.unevenIncome;
  for (const preliminary of [true, false]) {
    const input = inputFor({ jurisdiction: "US-KY", wages, gifts, stateElection: "itemized", preliminary });
    input.data = ky;
    assert.equal(unpack(calculateStateBase(input))[0].deduction, 146622);
    const bases = unpack(calculateStateBase(input, { filing: "separate-on-one-return" }));
    assert.deepEqual(
      bases.map(b => b.deduction),
      deductions,
    );
    assert.deepEqual(
      bases.map(base => unpack(calculateStateSchedule({ ...input, base })).taxBeforeCredits),
      [22401, 7394],
    );
  }
});

test("Kentucky rounds half-dollar shares before limiting the higher second income", () => {
  const input = inputFor({
    jurisdiction: "US-KY",
    wages: [250000, 750000],
    gifts: 160002,
    stateElection: "itemized",
  });
  input.data = ky;
  const bases = unpack(calculateStateBase(input, { filing: "separate-on-one-return" }));
  assert.deepEqual(
    bases.map(b => b.deduction),
    [38751, 109968],
  );
});

test("Kentucky §68 starts in the second column even below the joint threshold", () => {
  // A $20,000 excluded pension and stale wages must not shift the second spouse's line 9.
  for (const [agi, expected] of [
    [384349, 38435],
    [384350, 38435],
    [384359, 38435],
    [384360, 38434],
  ]) {
    const input = inputFor({
      jurisdiction: "US-KY",
      wages: [200000, 350000],
      mortgage: 58435,
      stateElection: "itemized",
    });
    input.data = ky;
    input.filingUnit.adults[1].annualQualifyingPension = 20000;
    assert.equal(input.federal.pass, "final");
    input.federal.lines.adjustedGrossIncome = 220000 + agi;
    const bases = unpack(
      calculateStateBase(input, {
        filing: "separate-on-one-return",
        kyFederalAgiByAdult: { "adult-0": 200000, "adult-1": agi + 20000 },
      }),
    );
    assert.deepEqual(
      bases.map(b => b.deduction),
      [20000, expected],
    );
  }
});

test("Standalone Kentucky itemization works in both passes without federal data", () => {
  const wages = [97100];
  const entries = { annualCharitableGifts: 4375, annualMortgageInterest: 4510 };
  for (const preliminary of [true, false]) {
    const input = inputFor({
      jurisdiction: "US-KY",
      wages,
      gifts: 4375,
      mortgage: 4510,
      stateElection: "itemized",
      preliminary,
    });
    for (const column of [input.data, ky]) {
      input.data = column;
      const [base] = unpack(calculateStateBase(input));
      assert.equal(base.deduction, 8400);
      // The collector fixture only contains the base. Price both bases with the published schedule.
      assert.equal(unpack(calculateStateSchedule({ ...input, data: ky, base })).taxBeforeCredits, 3105);
    }
  }
  for (const overrides of [lawrenceburg, undefined]) {
    const { bar, income, tax } = complete(household("US-KY", { wages, entries, tenure: "owner", overrides }), data);
    assert.equal(income.elections.federal, "standard");
    assert.equal(income.elections.state, "itemized");
    assert.equal(tax("state-income"), 3105);
    assert.equal(Number(bar.tax.netYearlyTax?.toFixed(2)), overrides ? 24628.72 : 26221.72);
  }
});

test("Neither spouse can use mortgage interest when both Kentucky income shares round to zero", () => {
  const input = inputFor({ jurisdiction: "US-KY", wages: [0.1, 0.1], mortgage: 10000, stateElection: "itemized" });
  input.data = ky;
  const bases = unpack(calculateStateBase(input, { filing: "separate-on-one-return" }));
  assert.deepEqual(
    bases.map(b => b.taxableIncome),
    [0, 0],
  );
});

test("Excluded pensions leave zero Kentucky bases without a payment owner", () => {
  const wages = [0, 0];
  const status = "married-filing-jointly";
  for (const preliminary of [true, false]) {
    const input = inputFor({ jurisdiction: "US-KY", wages, gifts: 2000, stateElection: "itemized", preliminary });
    input.data = ky;
    for (const adult of input.filingUnit.adults) adult.annualQualifyingPension = 20000;
    const f = input.federal;
    const lines = f.pass === "final" ? f.lines : f.linesBeforeIncomeTaxSalt;
    lines.adjustedGrossIncome = 40000;
    const bases = unpack(calculateStateBase(input, { ...options, filing: "separate-on-one-return" }));
    assert.deepEqual(
      bases.map(b => [b.adjustedGrossIncome, b.deduction, b.taxableIncome]),
      [
        [0, 0, 0],
        [0, 0, 0],
      ],
    );
  }
  for (const overrides of [lawrenceburg, undefined]) {
    const s = household("US-KY", { wages, status, entries: { annualCharitableGifts: 2000 }, overrides });
    for (const adult of s.filingUnit.adults) adult.annualQualifyingPension = 20000;
    const { bar, tax } = complete(s, data);
    assert.equal(tax("state-income"), 0);
    assert.equal(bar.tax.netYearlyTax, 583);
  }
});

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
  test(`KY applies §170 before dividing a $${gift} gift on one Schedule A`, () => {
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
