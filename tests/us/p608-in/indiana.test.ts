import assert from "node:assert/strict";
import test from "node:test";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateCredits } from "../../../src/us/engine/state/credits/index.ts";
import { input as creditInput } from "../p6c-mw/helpers.ts";
import { child, complete, household, year } from "../p414-midwest/production.ts";
import golden from "./golden.json" with { type: "json" };

const state = year.jurisdictions.find(j => j.jurisdiction === "US-IN");
if (!state) throw new Error("Missing Indiana data");
const data = { ...year, jurisdictions: [state] };
const noRent = { monthlyQualifyingRent: 0, qualifyingRentMonths: 1 };

test("CT-40 uses the selected county, household deductions and decimal half-up rounding", () => {
  for (const [wages, rent, county, expected] of [
    [70000, 3000, "057", golden.hamilton],
    [21000, 0, "011", golden.booneHalf],
  ] as const) {
    const result = complete(
      household("US-IN", {
        wages: [wages],
        entries: { ...noRent, monthlyQualifyingRent: rent },
        overrides: { inCountyFips: county },
      }),
      data,
    );
    assert.equal(result.income.stateReturn.bases[0].taxableIncome, expected.taxable);
    assert.equal(result.tax("county-income"), expected.county);
  }
});

test("Clark CT-40 whole dollars reach the lower endpoint of the $75,000 federal row", () => {
  const options = { wages: [100001], tenure: "owner" as const, entries: { annualMortgageInterest: 18675 } };
  const { tax, income, bar } = complete(
    household("US-IN", { ...options, overrides: { annualPropertyBill: 1500, inCountyFips: "019" } }),
    data,
  );
  const expected = golden.clark;
  assert.equal(income.stateReturn.bases[0].taxableIncome, expected.taxable);
  assert.equal(tax("county-income"), expected.county);
  assert.equal(income.estimatedStateLocalIncomeTaxPaid.value, expected.payment);
  assert.equal(income.federal.taxableIncome, expected.federalTaxable);
  assert.equal(income.federal.regularIncomeTax, expected.federalRegular);
  assert.equal(Math.round(Number(bar.tax.netYearlyTax) * 100), expected.yearlyCents);
  const entered = complete(
    household("US-IN", { ...options, overrides: { annualPropertyBill: 1500, countyEffectivePercentOfGross: 1.95 } }),
    data,
  );
  assert.equal(entered.tax("county-income"), 1950.0195);
  assert.equal(Math.round((Number(bar.tax.netYearlyTax) - Number(entered.bar.tax.netYearlyTax)) * 100), 1098);
});

test("Guardianship adds the dependent exemption once and shares the reduction with CT-40", () => {
  for (const [attested, stateTax, countyTax] of [
    [undefined, golden.guardian.ordinaryState, golden.guardian.ordinaryCounty],
    ["previously-eligible", golden.guardian.guardianState, golden.guardian.guardianCounty],
    ["first-eligible-year", 1918, 715],
  ] as const) {
    const dependent = child(10, { relationship: "descendant", inLegalGuardianship: attested });
    const result = complete(
      household("US-IN", {
        wages: [70000],
        dependents: [dependent],
        entries: noRent,
        overrides: { inCountyFips: "057" },
      }),
      data,
    );
    assert.equal(result.tax("state-income"), stateTax);
    assert.equal(result.tax("county-income"), countyTax);
  }
});

test("A guardian's additional exemption ends at 19 unless a full-time student is under 24", () => {
  for (const [age, student, taxable] of [
    [18, false, 66500],
    [19, false, 68000],
    [19, true, 66500],
    [23, true, 66500],
    [24, true, 68000],
  ] as const) {
    const dependent = child(age, {
      relationship: "descendant",
      fullTimeStudent: student,
      inLegalGuardianship: "previously-eligible",
    });
    const result = complete(household("US-IN", { wages: [70000], entries: noRent, dependents: [dependent] }), data);
    assert.equal(result.income.stateReturn.bases[0].taxableIncome, taxable, `age ${age}, student ${student}`);
  }
});

test("Clark's itemized Schedule A payment includes the entered city percentage once", () => {
  const { tax, income } = complete(
    household("US-IN", {
      wages: [100001],
      tenure: "owner",
      entries: { annualMortgageInterest: 18675 },
      overrides: { annualPropertyBill: 1500, inCountyFips: "019", cityEffectivePercentOfGross: 1 },
    }),
    data,
  );
  assert.equal(income.elections.federal, "itemized-income-tax");
  assert.equal(tax("city-income"), 1000.01);
  assert.equal(income.estimatedStateLocalIncomeTaxPaid.value, 5826.01);
  assert.equal(Math.round(income.federal.taxableIncome * 100), 7399999);
});

test("Porter's refundable EIC exceeds the joint state and county liabilities", () => {
  const { tax, income, credit } = complete(
    household("US-IN", {
      wages: [25000, 0],
      status: "married-filing-jointly",
      dependents: [child(4), child(8), child(10)],
      entries: noRent,
      overrides: { inCountyFips: "127" },
    }),
    data,
  );
  assert.equal(credit("in-eitc"), 823);
  assert.equal(tax("state-income"), -366);
  assert.equal(tax("county-income"), 78);
  assert.equal(income.estimatedStateLocalIncomeTaxPaid.value, 0);
});

test("Lake County Schedule 5 uses modified line 7, paid tax and the rounded phaseout", () => {
  for (const [modified, bill, expected] of [
    ...golden.lake,
    golden.lakeElection.creditWins,
    golden.lakeElection.tie,
    golden.lakeElection.deductionWins,
  ]) {
    const result = complete(
      household("US-IN", {
        wages: [modified + 1000],
        tenure: "owner",
        overrides: { inCountyFips: "089", annualPropertyBill: bill, inLakeResidentialCreditClaimed: true },
      }),
      data,
    );
    assert.equal(result.credit("in-lake-county"), expected);
    const base = result.income.stateReturn.bases[0];
    const taxable = modified - (expected ? 0 : bill);
    assert.equal(base.taxableIncome, taxable);
    assert.equal(result.tax("county-income"), Math.round((taxable * 15) / 1000));
    assert.equal(result.tax("property"), bill);
  }
});

test("An attested Lake bill qualifies when Hamilton is the January 1 county", () => {
  const { credit, tax } = complete(
    household("US-IN", {
      wages: [19300],
      tenure: "owner",
      overrides: { inCountyFips: "057", annualPropertyBill: 400, inLakeResidentialCreditClaimed: true },
    }),
    data,
  );
  assert.equal(credit("in-lake-county"), 150);
  assert.equal(tax("county-income"), 201);
});

test("The federal table can make the homeowner deduction win even when Indiana's credit saves more", () => {
  const { credit, income } = complete(
    household("US-IN", {
      wages: [19562],
      adultAge: 24,
      tenure: "owner",
      entries: { annualMortgageInterest: 16355 },
      overrides: { inCountyFips: "089", annualPropertyBill: 400, inLakeResidentialCreditClaimed: true },
    }),
    data,
  );
  const expected = golden.lakeElection.itemized;
  assert.equal(credit("in-lake-county"), 0);
  assert.equal(income.estimatedStateLocalIncomeTaxPaid.value, expected.payment);
  assert.equal(income.federal.taxableIncome, expected.taxable);
  assert.equal(income.federal.regularIncomeTax, expected.regular);
  assert.equal(income.score, expected.score);
});

test("Refundable credits offset the filed county liability before weighting each balance", () => {
  for (const [cityRate, numerator] of [
    [0, 851720329],
    [0.01, 862256119.2],
  ]) {
    const result = complete(
      household("US-IN", {
        wages: [15500],
        dependents: [child(10)],
        entries: noRent,
        overrides: { cityEffectivePercentOfGross: cityRate },
      }),
      data,
    );
    assert.equal(result.income.stateReturn.bases[0].taxableIncome, 12000);
    assert.equal(result.tax("state-income"), -89);
    assert.equal(result.tax("county-income"), 1467241545 / 6973333);
    assert.ok(Math.abs(result.income.estimatedStateLocalIncomeTaxPaid.value - numerator / 6973333) < 1e-12);
  }
});

test("An unknown county or an unverified Lake County payment leaves a coverage gap", () => {
  for (const [overrides, path] of [
    [{ inCountyFips: "999" }, "in-area-999"],
    [{ inLakeResidentialCreditClaimed: true }, "annualPropertyBill"],
  ] as const) {
    const scenario = household("US-IN", { wages: [19000], tenure: "owner", overrides });
    const { tax } = calculateHousehold(scenario, data).results[0];
    assert.equal(tax.status, "incomplete");
    assert.ok(tax.status === "incomplete" && tax.gaps.some(g => g.reason.includes(path)));
    assert.equal(tax.netYearlyTax, null);
  }
});

function elderly(
  agi: number,
  ages: number[],
  facts = ages.map((): { residentMonths: number; prisonDays: number } | undefined => ({
    residentMonths: 6,
    prisonDays: 179,
  })),
  januaryFirstBirthday = false,
) {
  const input = creditInput({
    id: "schedule-5",
    jurisdiction: "US-IN",
    status: ages.length === 2 ? "married-filing-jointly" : "single",
    income: agi,
    stateAgi: 0,
    earned: 0,
    tax: 0,
    expected: {},
    net: 0,
  });
  input.data = data.jurisdictions[0];
  // The state credit stage receives the filed federal lines. The household parser covers working-age adults.
  input.filingUnit.adults = input.filingUnit.adults.map((a, i) => ({
    ...a,
    age: ages[i],
    inElderlyClaim: facts[i],
    januaryFirstBirthday,
  }));
  return calculateStateCredits(input);
}

test("Schedule 5 tables A/B use federal AGI, year-end age and each spouse's eligibility", () => {
  for (const [agi, one, both] of golden.elderly) {
    for (const [ages, expected] of [
      [[64], 0],
      [[65], one],
      [[64, 65], one],
      [[65, 66], both],
    ] as const) {
      const result = elderly(agi, [...ages]);
      assert.equal(result.status, "complete");
      assert.equal(result.value.refundableCredits.find(c => c.programId === "in-elderly")?.amount, expected);
      assert.equal(result.value.netIncomeTax, -expected || 0);
    }
  }
  for (const [months, days, expected] of [
    [5, 179, 0],
    [6, 179, 100],
    [6, 180, 0],
  ]) {
    const result = elderly(999, [65], [{ residentMonths: months, prisonDays: days }]);
    assert.equal(result.status, "complete");
    assert.equal(result.value.netIncomeTax, -expected || 0);
  }
  const unknown = elderly(999, [65], [undefined]);
  assert.equal(unknown.status, "incomplete");
  assert.ok(unknown.gaps.some(g => g.path.endsWith("inElderlyClaim") && g.reason.includes("#672")));
});

test("Joint Table A requires six resident months and fewer than 180 prison days for each spouse", () => {
  const qualifies = { residentMonths: 6, prisonDays: 179 };
  for (const fails of [
    { residentMonths: 5, prisonDays: 179 },
    { residentMonths: 6, prisonDays: 180 },
  ]) {
    for (const facts of [
      [qualifies, fails],
      [fails, qualifies],
      [fails, fails],
    ]) {
      const result = elderly(999, [65, 66], facts);
      assert.equal(result.status, "complete");
      assert.equal(result.value.netIncomeTax, facts.includes(qualifies) ? -100 : 0);
    }
  }
});

test("A January 1 birthday uses calendar age on Schedule 5 and flags the federal senior household gap", () => {
  const worksheet = elderly(999, [64], [undefined], true);
  assert.equal(worksheet.status, "complete");
  assert.equal(worksheet.value.netIncomeTax, 0);
  const scenario = household("US-IN", { wages: [999], adultAge: 64, entries: noRent });
  scenario.filingUnit.adults[0].januaryFirstBirthday = true;
  const { tax } = calculateHousehold(scenario, data).results[0];
  assert.equal(tax.status, "incomplete");
  assert.ok(tax.gaps.some(g => g.reason.includes("#672")));
  assert.equal(tax.netYearlyTax, null);
});
