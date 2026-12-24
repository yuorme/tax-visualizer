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
  assert.equal(income.estimatedStateLocalIncomeTaxPaid.value, 535);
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

test("Lake credit wins with withholding before the credit on the same federal table row", () => {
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
  assert.equal(credit("in-lake-county"), 19);
  assert.equal(income.estimatedStateLocalIncomeTaxPaid.value, expected.payment);
  assert.equal(income.federal.taxableIncome, expected.taxable);
  assert.equal(income.federal.regularIncomeTax, expected.regular);
  assert.equal(income.score, expected.score);
});

for (const row of golden.lakeElection.fractionalTies) {
  test(`Lake election retains the $${row.credit} credit on the exact $${row.score} tie`, () => {
    const scenario = household("US-IN", {
      wages: [row.wages],
      adultAge: 24,
      tenure: "owner",
      overrides: { inCountyFips: row.county, annualPropertyBill: 400, cityEffectivePercentOfGross: row.cityRate },
    });
    const deduction = complete(scenario, data);
    assert.ok(scenario.homeOverrides);
    scenario.homeOverrides.inLakeResidentialCreditClaimed = true;
    const claimed = complete(scenario, data);
    assert.equal(claimed.credit("in-lake-county"), row.credit);
    assert.equal(claimed.tax("city-income"), row.cityTax);
    assert.equal(claimed.tax("county-income"), row.countyTax);
    assert.equal(claimed.tax("state-income"), row.state);
    assert.equal(claimed.income.score, row.score);
    assert.equal(deduction.income.score, row.score);
  });
}

function lakeOwner(wages: number, county: string | undefined, cityRate: number, claim: boolean) {
  return complete(
    household("US-IN", {
      wages: [wages],
      adultAge: 24,
      tenure: "owner",
      overrides: {
        annualPropertyBill: 400,
        inCountyFips: county,
        cityEffectivePercentOfGross: cityRate,
        inLakeResidentialCreditClaimed: claim,
      },
    }),
    data,
  );
}

for (const row of golden.lakeElection.filedTies) {
  test(`Lake retains the $${row.credit} credit with a ${row.cityRate}% city override`, () => {
    for (const claim of [false, true]) {
      const result = lakeOwner(row.wages, row.county, row.cityRate, claim);
      const expected = claim ? row.claim : row.deduction;
      assert.equal(result.credit("in-lake-county"), claim ? row.credit : 0);
      assert.equal(result.tax("federal-income"), row.federal);
      assert.equal(result.tax("state-income"), expected.state);
      assert.equal(result.tax("county-income"), expected.county);
      assert.equal(result.tax("city-income"), row.cityTax);
    }
  });
}

test("The same city charge preserves a filed tie across override precisions", () => {
  for (const row of golden.lakeElection.filedTies) {
    // Keep the standard deduction optimal while varying both the rate and its decimal precision.
    for (let places = 0; places <= 15; places++) {
      for (const rate of [row.cityRate, Math.PI, 1 / 7]) {
        const cityRate = Number(rate.toFixed(places));
        const result = lakeOwner(row.wages, row.county, cityRate, true);
        assert.equal(result.credit("in-lake-county"), row.credit, `${row.county}, ${cityRate}%`);
      }
    }
  }
});

test("Rounding the estimated county line preserves the $19 credit on a sub-dollar tie", () => {
  for (const claim of [false, true]) {
    const result = lakeOwner(19562, undefined, 0.00006, claim);
    assert.equal(result.credit("in-lake-county"), claim ? 19 : 0);
    assert.equal(result.tax("federal-income"), 348);
    assert.equal(result.tax("state-income"), claim ? 529 : 536);
    assert.equal(result.tax("county-income"), (claim ? 2269756284 : 2220878919) / 6973333);
    assert.equal(result.tax("city-income"), 0.0117372);
  }
});

test("Indiana's 10% EIC match has published 2026 Schedule 5 evidence", () => {
  assert.ok(state && state.incomeTax.credits.status === "available");
  const program = state.incomeTax.credits.programs.find(p => p.id === "in-eitc");
  assert.ok(program);
  const expected = { sources: ["p414-in-2026-return"], vintage: "2026", basis: "published", estimated: false };
  assert.deepEqual(program.evidence, expected);
  assert.deepEqual(program.params.rate, { status: "available", value: 0.1, unit: "fraction", evidence: expected });
});

test("An attested separate-return Lake worksheet reports its tracking issue", () => {
  const input = creditInput({
    id: "lake-separate",
    jurisdiction: "US-IN",
    status: "single",
    income: 9000,
    tax: 0,
    net: 0,
    expected: {},
  });
  input.data = data.jurisdictions[0];
  input.base.filingStatus = "married-filing-separately";
  input.base.returnLines = { lakeResidentialCredit: 150 };
  input.jurisdictionInputs.inLakeResidentialCreditClaimed = true;
  const result = calculateStateCredits(input);
  assert.equal(result.status, "incomplete");
  assert.ok(result.gaps.some(g => g.reason.includes("#680")));
});

test("The refundable EIC leaves the weighted county payment and fractional city tax intact", () => {
  for (const [cityRate, city] of [
    [0, 0],
    [0.01, 1.55],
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
    assert.ok(
      Math.abs(result.income.estimatedStateLocalIncomeTaxPaid.value - (354 + 1467241545 / 6973333 + city)) < 1e-12,
    );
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
  assert.ok(unknown.gaps.some(g => g.path.endsWith("inElderlyClaim") && g.reason.includes("#696")));
});

test("Schedule 5 distinguishes the claimant's prison days from joint table eligibility", () => {
  for (const row of golden.jointElderlyAt999) {
    for (const order of [
      [0, 1],
      [1, 0],
    ]) {
      const result = elderly(
        999,
        order.map(i => row.ages[i]),
        order.map(i => ({
          residentMonths: row.months[i],
          prisonDays: row.days[i],
        })),
      );
      assert.equal(result.status, "complete");
      assert.equal(result.value.refundableCredits.find(c => c.programId === "in-elderly")?.amount, row.award);
    }
  }
});

test("A known senior claimant needs the other senior's residence to choose Table A or B", () => {
  const claimant = { residentMonths: 6, prisonDays: 179 };
  for (const missing of [0, 1]) {
    const result = elderly(999, [65, 66], missing === 0 ? [undefined, claimant] : [claimant, undefined]);
    assert.equal(result.status, "incomplete");
    assert.ok(result.gaps.some(g => g.path === `adult-${missing}.inElderlyClaim` && g.reason.includes("#696")));
  }
});

test("Missing younger spouse facts matter when only that spouse can claim", () => {
  for (const days of [179, 180]) {
    const result = elderly(999, [64, 65], [undefined, { residentMonths: 6, prisonDays: days }]);
    if (days === 180) {
      assert.equal(result.status, "incomplete");
      assert.ok(result.gaps.some(g => g.path.endsWith("adult-0.inElderlyClaim")));
    } else {
      assert.equal(result.status, "complete");
      assert.equal(result.value.netIncomeTax, -100);
    }
  }
});

test("A January 1 birthday uses calendar age on Indiana Schedule 5", () => {
  const worksheet = elderly(999, [64], [undefined], true);
  assert.equal(worksheet.status, "complete");
  assert.equal(worksheet.value.netIncomeTax, 0);
});

for (const [status, wages, birthdayAdult] of [
  ["single", [40000], 0],
  ["married-filing-jointly", [20000, 20000], 1],
] as const) {
  test(`Verified senior destinations rank when adult ${birthdayAdult + 1} turns 65 on January 1`, () => {
    const scenario = household("US-IN", { wages: [...wages], status, entries: noRent });
    // Both $20,000 jobs cover all four quarter-ends in the NM comparison.
    if (status === "married-filing-jointly") scenario.nmCoveredQuarters = { "adult-0": 4, "adult-1": 4 };
    Object.assign(scenario.filingUnit.adults[birthdayAdult], { age: 64, januaryFirstBirthday: true });
    // At $40,000 a January 1 birthday alone does not establish the 538-S disability test.
    const ok = calculateHousehold(scenario, {
      ...year,
      jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-OK"),
    }).results[0];
    assert.equal(ok.incomeTax.status, "incomplete");
    assert.ok(ok.incomeTax.gaps.some(gap => gap.path === "okSalesClaim"));
    scenario.filingUnit.okSalesClaim = "ordinary";
    for (const adult of scenario.filingUnit.adults) Object.assign(adult, { hiDisability: false, hiPresenceMonths: 12 });
    for (const adult of scenario.filingUnit.adults)
      Object.assign(adult, { vaDisabilityIncome: 0, wvDisabled: false, wvSurvivor: "none" });
    // The younger wage earner does not claim Georgia's disability exclusion.
    if (status === "married-filing-jointly") scenario.filingUnit.adults[0].gaRetirementDisability = false;
    // Confirm the filing household's wages are the full AZ 140PTC line 10, with no other residents.
    scenario.filingUnit.azPtcHouseholdIncome = wages.reduce<number>((sum, wage) => sum + wage, 0);
    // Zero current rent leaves Connecticut's prior-year disability or survivor payment unknown.
    const ct = calculateHousehold(scenario, {
      ...year,
      jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-CT"),
    }).results[0];
    assert.equal(ct.incomeTax.status, "incomplete");
    assert.ok(ct.incomeTax.gaps.some(gap => gap.path === "ctRenterGrant"));
    scenario.filingUnit.ctRenterGrant = 0;
    // A January 1 birthday alone establishes neither prior NJ payments nor employer nonparticipation.
    const nj = () =>
      calculateHousehold(scenario, {
        ...year,
        jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-NJ"),
      }).results[0].incomeTax;
    const missingPayment = nj();
    assert.equal(missingPayment.status, "incomplete");
    assert.ok(missingPayment.gaps.some(gap => gap.path === "njPropertyPayments"));
    scenario.filingUnit.njPropertyPayments = 0;
    const missingExclusion = nj();
    assert.equal(missingExclusion.status, "incomplete");
    assert.ok(missingExclusion.gaps.some(gap => gap.path === "njSpecialExclusion"));
    scenario.filingUnit.njSpecialExclusion = false;
    const { results } = calculateHousehold(scenario, year);
    const claimStates = ["US-CA", "US-OR", "US-CO", "US-ID", "US-IA", "US-MO", "US-MT", "US-UT"];
    // Hold prior claims fixed in these destinations while preserving the original personal cases elsewhere.
    const claimed = calculateHousehold(
      {
        ...scenario,
        seniorResidence: "launch-2026",
        orWbfHours: Object.fromEntries(scenario.filingUnit.adults.map(a => [a.id, "untracked-flat"])),
      },
      {
        ...year,
        jurisdictions: year.jurisdictions.filter(j => claimStates.includes(j.jurisdiction)),
      },
    ).results;
    assert.equal(results.length, year.jurisdictions.length);
    for (const row of results) {
      const { jurisdiction, tax } = claimed.find(r => r.jurisdiction === row.jurisdiction) ?? row;
      if (
        [
          "US-CT",
          "US-NJ",
          "US-RI",
          "US-NY",
          "US-PA",
          "US-AL",
          "US-AR",
          "US-MS",
          "US-KY",
          "US-LA",
          "US-OK",
          "US-IA",
          "US-IL",
          "US-MI",
          "US-MO",
          "US-IN",
          "US-ND",
          "US-DC",
          "US-MD",
          "US-DE",
          "US-AZ",
          "US-CA",
          "US-HI",
          "US-OR",
          "US-ID",
          "US-NM",
          "US-KS",
          "US-NE",
          "US-MA",
          "US-ME",
          "US-VT",
          "US-GA",
          "US-NC",
          "US-SC",
          "US-VA",
          "US-WV",
          "US-MN",
          "US-WI",
          "US-CO",
          "US-MT",
          "US-UT",
          "US-AK",
          "US-FL",
          "US-NH",
          "US-NV",
          "US-TN",
          "US-TX",
          "US-WA",
          "US-WY",
        ].includes(jurisdiction)
      ) {
        assert.equal(tax.status, "complete");
        assert.equal(tax.eligibleForRanking, true);
        continue;
      }
      assert.equal(tax.status, "incomplete", jurisdiction);
      assert.equal(tax.eligibleForRanking, false, jurisdiction);
      assert.equal(tax.netYearlyTax, null, jurisdiction);
      if (jurisdiction === "US-OH") {
        assert.deepEqual(
          tax.gaps.map(g => g.path),
          ["income-election"],
        );
        assert.match(tax.gaps[0].reason, /ohPriorLumpSumRetirementCredit.*#664/);
        assert.ok(tax.gaps.every(g => !g.reason.includes("#696")));
        // The January 1 filer is still 64 at year end. See p1050-ohio-local.md for the two weighted returns.
        const school = status === "single" ? 941221064 : 906754328;
        assert.equal(tax.lines.find(l => l.id === "county-income")?.amount, school / 11900510);
        assert.equal(tax.lines.find(l => l.id === "city-income")?.amount, 6142377834 / 11900510);
        continue;
      }
      assert.ok(
        tax.gaps.some(g => g.reason.includes("#696")),
        jurisdiction,
      );
    }
  });
}
