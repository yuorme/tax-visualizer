import assert from "node:assert/strict";
import test from "node:test";
import { wvServiceFees } from "../../../src/us/engine/defaults/west-virginia.ts";
import { editedScenario, offered, profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { complete, household, near, year } from "../p414-south-central/production.ts";
import golden from "./golden.json" with { type: "json" };

const home = "US-WV";
const wv = { ...year, jurisdictions: year.jurisdictions.filter(d => d.jurisdiction === home) };
const [column] = wv.jurisdictions;
const launch = loadProfiles(2026);
// Census place totals across county lines. Weirton changes on May 17.
const weekly =
  ((46117 + 2678 + 30293) * 3 + 44815 * 5 + 28593 * 2.5 + 18133 * ((136 * 2 + 229 * 5) / 365) + 25680 * 2) / 1766147;

test("WV covers workers independently, including zero and partial weeks", () => {
  assert.equal(column.wvServiceFeeWeeks?.status, "available");
  assert.equal(column.wvServiceFeeWeeks.value, 52);
  for (const [coveredWeeks, fee] of golden.coverage) {
    const worker = { grossAnnualWages: 75000, coveredWeeks };
    const result = wvServiceFees(column, [worker, { grossAnnualWages: 0 }]);
    assert.equal(result.status, "available");
    near(result.value, fee, "covered weeks");
    const couple = wvServiceFees(column, [worker, { grossAnnualWages: 10000 }]);
    assert.equal(couple.status, "available");
    near(couple.value, weekly * (coveredWeeks + 52), "one full-year spouse");
  }
  for (const coveredWeeks of [-1, 0.5, 53])
    assert.equal(wvServiceFees(column, [{ grossAnnualWages: 1, coveredWeeks }]).status, "missing");
});

test("WV counts gross earners before salary reductions, regardless of order or aggregate wages", () => {
  for (const [wages, amount] of golden.wages) {
    assert.ok(Array.isArray(wages) && typeof amount === "number");
    const s = household(home, { wages, status: "married-filing-jointly" });
    near(complete(s, wv).tax("city-income"), amount, "worker count");
  }
  const s = household(home, { wages: [10000] });
  s.filingUnit.adults[0].traditional401kAnnual = 10000;
  near(complete(s, wv).tax("city-income"), weekly * 52, "zero Box 1");
});

test("WV county income tax remains deductible and entered city rates replace the entire fee", () => {
  const s = household(home, {
    wages: [80000],
    tenure: "owner",
    entries: { annualMortgageInterest: 18000 },
    overrides: { annualPropertyBill: 4224, countyEffectivePercentOfGross: 1 },
  });
  assert.ok(s.homeOverrides);
  for (const [rate, amount] of [
    [undefined, weekly * 52],
    [0, 0],
    [1.5, 1200],
  ] as const) {
    s.homeOverrides.cityEffectivePercentOfGross = rate;
    const { tax, income } = complete(s, wv);
    near(tax("city-income"), amount, "municipal service fee");
    near(tax("county-income"), 800, "county rate");
    near(income.estimatedStateLocalIncomeTaxPaid.value, 2776 + 800, "Schedule A line 5a");
    near(income.federal.taxableIncome, 54200, "fee excluded");
  }
});

test("WV launch failures agree with independent signed annual totals in both tenures", () => {
  let checked = 0;
  for (const profile of launch.profiles) {
    for (const tenure of profile.tenures) {
      const id = `${profile.id}/${tenure}`;
      const expected = golden.launch[id as keyof typeof golden.launch];
      if (!expected) continue;
      const [workers, payment, total] = expected;
      const { bar, tax, income } = complete(profileScenario(profile, tenure, home), wv);
      near(tax("city-income"), workers * 52 * weekly, id);
      near(income.estimatedStateLocalIncomeTaxPaid.value, payment, id);
      assert.equal(bar.tax.netYearlyTax?.toFixed(4), total.toFixed(4), id);
      checked++;
    }
  }
  assert.equal(checked, 6);
});

test("WV editor totals include the correct worker fees or the entered gross rate", () => {
  let checked = 0;
  for (const profile of launch.profiles.filter(p => launch.editableInputs.profiles.includes(p.id))) {
    for (const tenure of profile.tenures) {
      const id = `${profile.id}/${tenure}`;
      const totals: Record<string, number> = golden.edits[id as keyof typeof golden.edits];
      for (const edit of launch.editableInputs.edits.filter(e => offered(e, profile.id, tenure, home))) {
        const s = editedScenario(profileScenario(profile, tenure, home), edit);
        assert.ok(!("invalid" in s));
        const { bar, tax } = complete(s, wv);
        const gross = profile.id === "single" ? 60000 : 100000;
        near(tax("county-income"), edit.id === "county-rate" ? gross * 0.01 : 0, id);
        near(
          tax("city-income"),
          edit.id === "city-rate" ? gross * 0.015 : weekly * 52 * (profile.id === "single" ? 1 : 2),
          id,
        );
        assert.equal(bar.tax.netYearlyTax?.toFixed(4), totals[edit.id].toFixed(4), `${id}/${edit.id}`);
        checked++;
      }
    }
  }
  assert.equal(checked, 58);
});
