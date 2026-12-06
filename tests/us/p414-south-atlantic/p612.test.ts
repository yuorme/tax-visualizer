import assert from "node:assert/strict";
import test from "node:test";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { earnedIncomeCredit } from "../../../src/us/engine/federal/tables.ts";
import { filedSeniorState } from "../filed-senior-state.ts";
import { child, complete, household, year } from "../p414-south-central/production.ts";
import golden from "./golden-p612.json" with { type: "json" };

const data = {
  ...year,
  jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-MD" || j.jurisdiction === "US-VA"),
};
type Locality = NonNullable<UsScenario["homeOverrides"]>["marylandLocality"];

for (const row of golden.marylandLocal) {
  test(`Maryland local return, ${row.locality} at ${row.wages}`, () => {
    const result = complete(
      household("US-MD", { wages: [row.wages], overrides: { marylandLocality: row.locality as Locality } }),
      data,
    );
    assert.equal(result.income.stateReturn.bases[0].taxableIncome, row.taxable);
    assert.equal(result.tax("county-income"), row.county);
    assert.equal(result.tax("city-income"), row.city);
    assert.equal(
      result.income.estimatedStateLocalIncomeTaxPaid.value,
      Math.max(0, result.line("incomeTaxAfterCredits")) + row.county + row.city,
    );
  });
}

test("Maryland filing starts at the first dollar required under each status, before the joint subtraction", () => {
  for (const [status, threshold] of [
    ["single", 16100],
    ["head-of-household", 24150],
    ["married-filing-jointly", 32200],
  ] as const) {
    for (const delta of [-1, 0]) {
      const joint = status === "married-filing-jointly";
      const input = household("US-MD", {
        status,
        wages: joint ? [threshold - 10000 + delta, 10000] : [threshold + delta],
      });
      const result = complete(input, data);
      assert.equal(result.income.stateReturn.bases[0].returnLines.belowFilingThreshold, Number(delta < 0));
      assert.equal(result.income.stateTaxes[0].taxBeforeCredits > 0, delta === 0);
      assert.equal((result.tax("county-income") ?? -1) > 0, delta === 0);
    }
  }
});

test("Maryland uses the age-adjusted federal filing threshold for January 1 birthdays", () => {
  for (const [status, adults, threshold] of [
    ["single", 1, 18150],
    ["head-of-household", 1, 26200],
    ["married-filing-jointly", 1, 33850],
    ["married-filing-jointly", 2, 35500],
  ] as const) {
    for (const delta of [-1, 0]) {
      const input = household("US-MD", {
        status,
        wages: status === "married-filing-jointly" ? [threshold + delta, 0] : [threshold + delta],
      });
      for (const adult of input.filingUnit.adults.slice(0, adults)) {
        adult.age = 64;
        adult.januaryFirstBirthday = true;
      }
      assert.equal(filedSeniorState(input, threshold + delta).schedule.taxBeforeCredits > 0, delta === 0);
    }
  }
});

test("Maryland applies the filing gate to federal income wages after qualifying payroll exclusions", () => {
  const input = household("US-MD", {
    wages: [17099],
    traditional401k: 1000,
    overrides: { marylandLocality: "baltimore-city" },
  });
  input.filingUnit.adults[0].careFullTimeStudent = false;
  const result = complete(input, data);
  assert.equal(result.income.stateTaxes[0].taxBeforeCredits, 0);
  assert.equal(result.tax("city-income"), 0);
});

test("Maryland senior dependents use the same phased allowance as other personal exemptions", () => {
  for (const row of golden.marylandSeniorDependent) {
    const input = household("US-MD", {
      wages: [row.wages],
      status: "head-of-household",
      dependents: [child(65, { relationship: "other", eligibleSsn: false })],
    });
    assert.equal(complete(input, data).income.stateReturn.bases[0].exemptions, row.exemptions);
    input.filingUnit.dependents[0].otherDependentCreditEligible = false;
    assert.equal(complete(input, data).income.stateReturn.bases[0].exemptions, row.exemptions / 3);
  }
});

test("Maryland local earned income credit extends the federal reference to an ITIN-only filer", () => {
  const input = household("US-MD", { wages: [18000], overrides: { marylandLocality: "allegany" } });
  input.filingUnit.adults[0].eligibleSsn = false;
  const result = complete(input, data);
  assert.equal(result.income.federal.earnedIncomeCredit, 0);
  assert.equal(result.tax("county-income"), 328);
});

test("Maryland local poverty credit clears a positive bill above the filing threshold", () => {
  const input = household("US-MD", {
    wages: [25000],
    status: "head-of-household",
    dependents: [child(20), child(21)],
    overrides: { marylandLocality: "baltimore-city" },
  });
  const result = complete(input, data);
  assert.equal(result.income.stateReturn.bases[0].taxableIncome, 8550);
  assert.equal(result.income.federal.earnedIncomeCredit, 0);
  assert.equal(result.tax("city-income"), 0);
});

for (const row of golden.alleganyPovertyBoundary) {
  test(`Maryland state and local poverty credits at ${row.wages} of income`, () => {
    const result = complete(
      household("US-MD", {
        wages: [row.wages],
        status: "head-of-household",
        dependents: [child(20), child(21)],
        overrides: { marylandLocality: "allegany" },
      }),
      data,
    );
    assert.equal(result.income.stateReturn.bases[0].taxableIncome, row.taxable);
    assert.equal(result.income.stateTaxes[0].taxBeforeCredits, row.stateSchedule);
    assert.equal(result.income.federal.earnedIncomeCredit, 0);
    assert.equal(result.credit("md-poverty-credit"), row.povertyCredit);
    assert.equal(result.tax("state-income"), row.stateTax);
    assert.equal(result.tax("county-income"), row.county);
    assert.equal(result.income.estimatedStateLocalIncomeTaxPaid.value, row.stateTax + row.county);
  });
}

for (const row of golden.virginiaAge) {
  test(`Virginia January 1 worksheet at ${row.wages.join("/")}`, () => {
    const input = household("US-VA", {
      wages: row.wages,
      status: row.wages.length === 2 ? "married-filing-jointly" : "single",
    });
    input.filingUnit.adults.forEach(a => {
      a.age = 64;
      a.januaryFirstBirthday = true;
    });
    const { base } = filedSeniorState(
      input,
      row.wages.reduce((sum, wage) => sum + wage, 0),
    );
    assert.equal(base.subtractions, row.deduction);
    assert.equal(base.taxableIncome, row.taxable);
  });
}

test("Federal childless EITC counts January 1 at the lower age boundary and uses the actual upper birthday", () => {
  for (const [age, birthday, credit] of [
    [24, false, 0],
    [24, true, 575],
    [64, true, 575],
  ] as const) {
    const input = household("US-VA", { wages: [12000] });
    Object.assign(input.filingUnit.adults[0], { age, januaryFirstBirthday: birthday });
    const eitc =
      age === 64
        ? earnedIncomeCredit(input.filingUnit, 12000, 12000, year.federal)
        : complete(input, data).income.federal.earnedIncomeCredit;
    assert.equal(eitc, credit);
  }
});

test("Virginia compares an age claim with the refundable EITC on a low-wage return", () => {
  const input = household("US-VA", { wages: [12000] });
  input.filingUnit.adults[0].age = 64;
  input.filingUnit.adults[0].januaryFirstBirthday = true;
  const eitc = earnedIncomeCredit(input.filingUnit, 12000, 12000, year.federal);
  assert.equal(eitc, 575);
  const { base, tax } = filedSeniorState(input, 12000, eitc);
  assert.equal(base.returnLines.claimsAge, undefined);
  assert.equal(tax.taxBeforeCredits, 46);
  assert.equal(tax.netIncomeTax, -69);
});

test("Allegany keeps the county balance when the state EITC absorbs state tax", () => {
  const row = golden.alleganyAfterStateEitc;
  const result = complete(
    household("US-MD", {
      wages: [row.wages],
      status: "head-of-household",
      dependents: [5, 20, 21, 22, 23].map(age => child(age)),
      overrides: { marylandLocality: "allegany" },
    }),
    data,
  );
  assert.equal(result.income.stateReturn.bases[0].taxableIncome, row.taxable);
  assert.equal(result.income.stateTaxes[0].taxBeforeCredits, row.stateSchedule);
  assert.equal(result.credit("md-eitc-reconciliation:nonrefundable"), row.stateSchedule);
  assert.equal(result.credit("md-poverty-credit"), 0);
  assert.equal(result.tax("county-income"), row.county);
  assert.equal(result.income.estimatedStateLocalIncomeTaxPaid.value, row.county);
});

test("Montgomery pays its match on the refundable state EITC once, including refund-only returns", () => {
  const row = golden.montgomeryRefund;
  function parent(marylandLocality: Locality) {
    return complete(
      household("US-MD", {
        wages: [row.wages],
        status: "head-of-household",
        dependents: [child(5)],
        overrides: { marylandLocality },
      }),
      data,
    );
  }
  const county = parent("montgomery");
  const control = parent("allegany");
  const id = "montgomery-working-families-income-supplement";
  assert.equal(county.credit("md-eitc-reconciliation:refundable"), row.stateEitc);
  assert.equal(county.tax("state-income"), row.stateTax);
  assert.equal(county.tax("county-income"), 0);
  assert.equal(county.income.estimatedStateLocalIncomeTaxPaid.value, 0);
  assert.equal(county.tax(id), -row.supplement);
  const supplement = county.bar.tax.lines.find(line => line.id === id);
  assert.ok(supplement && supplement.status !== "missing" && supplement.category === "refundable-credit");
  assert.ok(supplement.evidence.some(e => e.sources.includes("p612-montgomery-budget")));
  assert.equal(control.tax(id), undefined);
  assert.equal(county.income.score, control.income.score - row.supplement);
  assert.equal(county.bar.tax.netYearlyTax, control.bar.tax.knownTaxSubtotal - row.supplement);

  const taxable = complete(
    household("US-MD", {
      wages: [golden.alleganyAfterStateEitc.wages],
      status: "head-of-household",
      dependents: [5, 20, 21, 22, 23].map(age => child(age)),
      overrides: { marylandLocality: "montgomery" },
    }),
    data,
  );
  assert.ok(taxable.credit("md-eitc-reconciliation:nonrefundable") > 0);
  assert.equal(taxable.credit("md-eitc-reconciliation:refundable"), 0);
  assert.equal(taxable.tax(id), 0);
});

test("Montgomery matches the refundable state EITC after pre-credit state tax", () => {
  const result = complete(
    household("US-MD", {
      wages: [25000],
      status: "head-of-household",
      dependents: [child(5)],
      overrides: { marylandLocality: "montgomery" },
    }),
    data,
  );
  assert.equal(result.income.stateTaxes[0].taxBeforeCredits, 507);
  assert.equal(result.credit("md-eitc-reconciliation:refundable"), 1404);
  assert.equal(result.tax("montgomery-working-families-income-supplement"), -786);
});

for (const row of golden.marylandJointAndHead) {
  for (const status of ["married-filing-jointly", "head-of-household"] as const) {
    test(`${row.locality} applies joint and head bands to ${status} at ${row.taxable}`, () => {
      const joint = status === "married-filing-jointly";
      const result = complete(
        household("US-MD", {
          status,
          wages: joint ? [row.wages, 0] : [row.wages],
          dependents: joint ? [] : [child(20)],
          overrides: { marylandLocality: row.locality as Locality },
        }),
        data,
      );
      assert.equal(result.income.stateReturn.bases[0].taxableIncome, row.taxable);
      assert.equal(result.tax("county-income"), row.county);
    });
  }
}

test("Virginia prices whole dependent allocations with either spouse earning more", () => {
  const row = golden.virginiaDependentAllocation;
  for (const wages of [
    [row.higher, row.lower],
    [row.lower, row.higher],
  ]) {
    const result = complete(
      household("US-VA", { wages, status: "married-filing-jointly", dependents: [child(5)] }),
      data,
    );
    assert.equal(result.tax("state-income"), row.stateTax);
    assert.equal(result.income.stateReturn.filing, "independent-returns");
    for (const [i, unit] of result.income.stateTaxes.entries()) {
      const higher = wages[i] === row.higher;
      assert.equal(unit.taxBeforeCredits, higher ? row.schedule : 0);
      assert.equal(
        unit.returnLines["credit:va-low-income-credit-election:refundable:applied"],
        row.refunds[higher ? 0 : 1],
      );
    }
  }
});

test("Virginia maximizes the refund when each spouse claims one of two dependents", () => {
  const row = golden.virginiaSharedDependents;
  const result = complete(
    household("US-VA", {
      status: "married-filing-jointly",
      wages: row.wages,
      dependents: row.dependentAges.map(age => child(age)),
    }),
    data,
  );
  assert.equal(result.tax("state-income"), row.stateTax);
  assert.equal(result.income.stateReturn.filing, "independent-returns");
  assert.deepEqual(
    result.income.stateReturn.bases.map(base => base.exemptions),
    row.exemptions,
  );
  assert.deepEqual(
    result.income.stateTaxes.map(unit => unit.taxBeforeCredits),
    row.schedule,
  );
  assert.deepEqual(
    result.income.stateTaxes.map(unit => unit.returnLines["credit:va-low-income-credit-election:refundable:applied"]),
    row.refundableEitc,
  );
});

test("Virginia spouse adjustment uses each spouse's own age deduction and age exemption", () => {
  const row = golden.virginiaAgeAdjustment;
  const input = household("US-VA", { wages: row.wages, status: "married-filing-jointly" });
  for (const adult of input.filingUnit.adults) Object.assign(adult, { age: 64, januaryFirstBirthday: true });
  const { base, tax } = filedSeniorState(
    input,
    row.wages.reduce((sum, wage) => sum + wage, 0),
  );
  assert.equal(base.taxableIncome, row.taxable);
  assert.equal(tax.returnLines["credit:va-spouse-tax-adjustment:applied"], row.adjustment);
  assert.equal(tax.netIncomeTax, row.stateTax);
});
