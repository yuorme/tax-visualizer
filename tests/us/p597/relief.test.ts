import assert from "node:assert/strict";
import test from "node:test";
import { changeHome, parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { child, forState, household, incomplete, stateResult } from "../p414-northeast/production.ts";
import golden from "./golden.json" with { type: "json" };

const ct = "ct-property-tax-credit";
const nh = "nh-low-moderate-property-relief";
type Status = UsScenario["filingUnit"]["filingStatus"];
type Parcel = NonNullable<NonNullable<UsScenario["homeOverrides"]>["nhHomesteadRelief"]>;

const hooksett: Parcel = {
  assessedValueAfterExemptions: 220000,
  qualifyingHomesteadPercent: 100,
  equalizationRatio: 0.851,
  stateEducationTaxPerThousand: 1.15,
};

for (const c of golden.ct) {
  test(`CT Schedule 3 golden: ${c.id}`, () => {
    const scenario = household("US-CT", {
      status: c.wages.length === 2 ? "married-filing-jointly" : "single",
      wages: c.wages,
      tenure: c.bill === undefined ? "renter" : "owner",
      overrides: { annualPropertyBill: c.bill, ctVehiclePropertyTaxPaid: c.vehicles },
    });
    assert.equal(stateResult(scenario).credit(ct), c.credit);
  });
}

for (const c of golden.ctCeilings) {
  test(`CT Schedule 3 vehicle at the ${c.status} ceiling and one dollar above`, () => {
    for (const [income, credit] of [
      [c.income, c.at],
      [c.income + 1, c.above],
    ]) {
      const scenario = household("US-CT", {
        status: c.status as Status,
        wages: c.status === "married-filing-jointly" ? [income, 0] : [income],
        dependents: c.status === "head-of-household" ? [child(5)] : [],
        overrides: { ctVehiclePropertyTaxPaid: [300] },
      });
      assert.equal(stateResult(scenario).credit(ct), credit);
    }
  });
}

for (const c of golden.nh) {
  test(`NH DP-8 golden: ${c.id}`, () => {
    const bill = c.bill ?? 3000;
    const scenario = household("US-NH", {
      status: c.wages.length === 2 ? "married-filing-jointly" : "single",
      wages: c.wages,
      tenure: "owner",
      overrides: {
        annualPropertyBill: bill,
        propertyReliefAlreadyIncluded: false,
        nhHomesteadRelief: {
          assessedValueAfterExemptions: c.assessment,
          qualifyingHomesteadPercent: c.share,
          equalizationRatio: c.ratio,
          stateEducationTaxPerThousand: c.rate,
        },
      },
    });
    const result = stateResult(scenario);
    assert.equal(result.credit(nh), c.credit);
    assert.equal(result.line("incomeTaxAfterCredits"), 0);
    assert.equal(result.tax("state-income"), -c.credit);
    assert.equal(result.tax("property"), bill);
  });
}

test("DP-8 applies the income tables to household AGI down to the cent", () => {
  // A $100,000 eligible assessment at $1 per thousand makes the relief equal the table percentage in dollars.
  const parcel = { ...hooksett, assessedValueAfterExemptions: 100000, stateEducationTaxPerThousand: 1 };
  for (const status of ["single", "married-filing-jointly", "head-of-household"] as const) {
    const [first, second, third, ceiling] =
      status === "single" ? [23100, 27800, 32400, 37000] : [29400, 35300, 41100, 47000];
    for (const [income, credit] of [
      [first - 0.01, 100],
      [first, 60],
      [second - 0.01, 60],
      [second, 40],
      [third - 0.01, 40],
      [third, 20],
      [ceiling, 20],
      [ceiling + 0.01, 0],
    ]) {
      const scenario = household("US-NH", {
        status,
        wages: status === "married-filing-jointly" ? [income - 10000, 10000] : [income],
        tenure: "owner",
        dependents: status === "head-of-household" ? [child(5)] : [],
        overrides: { annualPropertyBill: 3000, propertyReliefAlreadyIncluded: false, nhHomesteadRelief: parcel },
      });
      assert.equal(stateResult(scenario).credit(nh), credit, `${status} $${income}`);
    }
  }
});

test("DP-8 is a separate refund claimed after the bill year", () => {
  const owner = household("US-NH", {
    wages: [35000],
    tenure: "owner",
    entries: { annualMortgageInterest: 15000 },
    overrides: { annualPropertyBill: 3000, propertyReliefAlreadyIncluded: false, nhHomesteadRelief: hooksett },
  });
  const { credit, income } = stateResult(owner);
  assert.equal(credit(nh), 43.06);
  assert.equal(income.estimatedStateLocalIncomeTaxPaid.value, 0);
  assert.equal(income.federal.allowedSalt, 3000);
  assert.equal(income.federal.taxableIncome, 17000);
});

test("DP-8 counts a resident adult dependent for Table 2 and combines both spouses' AGI after deferrals", () => {
  const overrides = { annualPropertyBill: 3000, propertyReliefAlreadyIncluded: false, nhHomesteadRelief: hooksett };
  for (const [age, monthsInHome, credit] of [
    [18, 12, 86.12],
    [17, 12, 0],
    [18, 0, 0],
  ]) {
    const owner = household("US-NH", {
      wages: [40000],
      tenure: "owner",
      overrides,
      dependents: [child(age, { monthsInHome })],
    });
    assert.equal(stateResult(owner).credit(nh), credit);
  }
  const spouses = household("US-NH", {
    status: "married-filing-jointly",
    wages: [25000, 25000],
    traditional401k: 3000,
    tenure: "owner",
    overrides,
  });
  spouses.filingUnit.adults[0].careFullTimeStudent = false;
  assert.equal(stateResult(spouses).credit(nh), 43.06);
});

for (const annualPropertyBill of [0, 3000]) {
  test(`An NH bill of $${annualPropertyBill} alone leaves a DP-8 coverage gap for an eligible homeowner`, () => {
    const owner = household("US-NH", { wages: [20000], tenure: "owner", overrides: { annualPropertyBill } });
    assert.ok(incomplete(owner, forState("US-NH")).some(gap => gap.path === nh));
  });

  test(`DP-8 pays separately on a $${annualPropertyBill} bill with either bill-relief setting or the default`, () => {
    for (const propertyReliefAlreadyIncluded of [undefined, true, false]) {
      const owner = household("US-NH", {
        wages: [20000],
        tenure: "owner",
        overrides: { annualPropertyBill, propertyReliefAlreadyIncluded, nhHomesteadRelief: hooksett },
      });
      const result = stateResult(owner);
      assert.equal(result.tax("property"), annualPropertyBill);
      assert.equal(result.credit(nh), 215.3);
    }
  });
}

test("DP-8 pays zero to a renter even with parcel details", () => {
  assert.equal(
    stateResult(household("US-NH", { wages: [20000], overrides: { nhHomesteadRelief: hooksett } })).credit(nh),
    0,
  );
});

test("Vehicle and parcel facts belong to the saved home and year", () => {
  const renter = household("US-CT", { wages: [40000], overrides: { ctVehiclePropertyTaxPaid: [300] } });
  const moved = changeHome(changeHome(renter, "US-NH"), "US-CT");
  assert.equal(stateResult(moved).credit(ct), 0);
  const owner = household("US-NH", { tenure: "owner", wages: [20000], overrides: { nhHomesteadRelief: hooksett } });
  for (const invalid of [
    { ...renter, homeOverrides: { ...renter.homeOverrides, ctVehiclePropertyTaxPaid: [-1] } },
    { ...renter, homeOverrides: { ...renter.homeOverrides, nhHomesteadRelief: hooksett } },
    { ...owner, homeOverrides: { ...owner.homeOverrides, ctVehiclePropertyTaxPaid: [5] } },
    {
      ...owner,
      homeOverrides: { ...owner.homeOverrides, nhHomesteadRelief: { ...hooksett, qualifyingHomesteadPercent: 101 } },
    },
    { ...owner, homeOverrides: { ...owner.homeOverrides, nhHomesteadRelief: { ...hooksett, equalizationRatio: 0 } } },
  ])
    assert.throws(() => parseScenario(invalid));
});
