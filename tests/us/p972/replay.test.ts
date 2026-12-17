import assert from "node:assert/strict";
import test from "node:test";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { inputFor, complete as unpack } from "../p6a-sc/helpers.ts";
import { complete, household, year } from "../p414-south-central/production.ts";

const jurisdictions = year.jurisdictions.filter(j => j.jurisdiction === "US-KY");
const lawrenceburg = { cityEffectivePercentOfGross: 0, countyEffectivePercentOfGross: 0 };
const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", signDisplay: "always" });

for (const review of [
  { wages: [900000], gifts: 100000 },
  { wages: [97100], gifts: 4375, mortgage: 4510 },
  { wages: [0, 0], gifts: 2000, pension: 20000 },
  { wages: [750000, 250000], gifts: 160000 },
]) {
  const { wages, gifts, mortgage, pension } = review;
  const joint = wages.length === 2;
  test(`KY reviewer wages ${wages} agree across local views and filed passes`, () => {
    const replay = process.argv.includes("--replay");
    if (replay) console.log(review);
    const liabilities = [lawrenceburg, undefined].map(overrides => {
      const s = household("US-KY", {
        wages,
        status: joint ? "married-filing-jointly" : "single",
        tenure: mortgage ? "owner" : "renter",
        entries: { annualCharitableGifts: gifts, annualMortgageInterest: mortgage },
        overrides,
      });
      if (pension) for (const adult of s.filingUnit.adults) adult.annualQualifyingPension = pension;
      const { bar, income, tax } = complete(s, { ...year, jurisdictions });
      assert.ok(bar.tax.netYearlyTax !== null);
      if (replay)
        console.log(
          overrides ? "Lawrenceburg" : "Statewide",
          usd.format(bar.tax.netYearlyTax),
          "KY",
          tax("state-income"),
          income.stateReturn.filing,
        );
      return tax("state-income");
    });
    assert.equal(liabilities[0], liabilities[1]);
    const deductions = [true, false].map(preliminary => {
      const input = inputFor({ jurisdiction: "US-KY", wages, gifts, mortgage, stateElection: "itemized", preliminary });
      input.data = jurisdictions[0];
      if (pension) {
        for (const adult of input.filingUnit.adults) adult.annualQualifyingPension = pension;
        const f = input.federal;
        const lines = f.pass === "final" ? f.lines : f.linesBeforeIncomeTaxSalt;
        lines.adjustedGrossIncome = pension * 2;
      }
      const bases = unpack(
        joint ? calculateStateBase(input, { filing: "separate-on-one-return" }) : calculateStateBase(input),
      );
      const shares = bases.map(b => b.deduction);
      if (replay) console.log(input.federal.pass, "filed itemized deductions", shares);
      return shares;
    });
    assert.deepEqual(deductions[0], deductions[1]);
  });
}
