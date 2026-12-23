import assert from "node:assert/strict";
import test from "node:test";
import { complete, householdWithoutHousingClaim, near, year } from "../p414-midwest/production.ts";

const mo = () => ({ ...year, jurisdictions: year.jurisdictions.filter(d => d.jurisdiction === "US-MO") });
// RSMo §92.113: Kansas City (521,220) and St. Louis (278,144) each charge 1% over 6,270,541 residents.
const statewide = (covered: number) => ((covered / 100) * (521220 + 278144)) / 6270541;

// Hand calculation for capped MO-A SALT proration (2026 draft MO-A Part 2, RSMo §92.113):
// Single owner, $300,000 gross, $20,000 traditional 401(k), $25,000 mortgage interest, $33,939 property bill.
// Covered wages = $300,000 - $20,000 = $280,000 = federal AGI.
// City tax = $280,000 * 799,364 / 627,054,100 = $356.94196083 (whole-dollar retention $357).
// Employee FICA = 6.2% * $184,500 ($11,439) + 1.45% * $300,000 ($4,350) + 0.9% * $100,000 ($900) = $16,689.
// Preliminary MO taxable = $280,000 - ($25,000 + $33,939 + $16,689) = $204,372.
// Preliminary MO tax = round($263 + 4.7% * ($204,372 - $9,436)) = round($9,424.992) = $9,425.
// Schedule A line 5a = $9,425 + $356.94196083 = $9,781.94196083 (whole dollars $9,782).
// Schedule A line 5d = $9,781.94196083 + $33,939 = $43,720.94196083 (whole dollars $43,721 > $40,400 SALT cap).
// Federal Schedule A = $25,000 + $40,400 = $65,400 -> federal taxable = $214,600.
// Federal tax = $41,024 + 32% * ($214,600 - $201,775) = $45,128 (MO federal subtraction is $0 above $125,000 AGI).
// MO-A line 5 share = round(($9,782 - $357) / $43,721 * 100) = round(21.5571%) = 22%.
// MO-A line 7 removed = round($40,400 * 22%) = $8,888 -> MO-A deduction = $65,400 + $16,689 - $8,888 = $73,201.
// Final MO taxable = $280,000 - $73,201 = $206,799 -> MO tax = round($263 + 4.7% * ($206,799 - $9,436)) = $9,539.
// Signed annual total = $45,128 + $9,539 + $16,689 + $33,939 + $356.94196083 = $105,651.94196083 ($105,651.94).
// Mutation (gross wages $300,000 in MO-A retains $382): ($9,782 - $382) / $43,721 = 21.49997% -> 21%,
// removing $8,484, raising MO-A to $73,605, and cutting MO tax to $9,520 ($105,632.94, -$19.00).
test("MO capped MO-A proration retains covered-wage city tax and catches the -$19.00 gross-wage regression", () => {
  const s = householdWithoutHousingClaim("US-MO", {
    wages: [300000],
    tenure: "owner",
    entries: { annualMortgageInterest: 25000 },
    overrides: { annualPropertyBill: 33939 },
  });
  s.filingUnit.adults[0].traditional401kAnnual = 20000;
  const { bar, income, tax } = complete(s, mo());
  const city = statewide(280000);
  assert.deepEqual(income.elections, { federal: "itemized-income-tax", state: "itemized" });
  near(tax("city-income"), city, "covered-wage city tax");
  near(income.estimatedStateLocalIncomeTaxPaid.value, 9425 + city, "preliminary remittance");
  assert.equal(income.federal.deduction, 65400);
  assert.equal(income.stateReturn.bases[0].deduction, 73201);
  assert.equal(tax("state-income"), 9539);
  near(bar.tax.netYearlyTax, 45128 + 9539 + 16689 + 33939 + city, "signed annual tax");
  assert.equal(bar.tax.netYearlyTax?.toFixed(2), "105651.94");
});

// Hand calculation for capped MO-A SALT proration with $34,100 property bill (2026 draft MO-A Part 2, RSMo §92.113):
// Single owner, $300,000 gross, $20,000 traditional 401(k), $25,000 mortgage interest, $34,100 property bill.
// Covered wages = $300,000 - $20,000 = $280,000 = federal AGI.
// City tax = $280,000 * 799,364 / 627,054,100 = $356.94196083 (whole-dollar retention $357).
// Employee FICA = 6.2% * $184,500 ($11,439) + 1.45% * $300,000 ($4,350) + 0.9% * $100,000 ($900) = $16,689.
// Preliminary MO taxable = $280,000 - ($25,000 + $34,100 + $16,689) = $204,211.
// Preliminary MO tax = round($263 + 4.7% * ($204,211 - $9,436)) = round($9,417.425) = $9,417.
// Schedule A line 5a = $9,417 + $356.94196083 = $9,773.94196083 (whole dollars $9,774).
// Schedule A line 5d = $9,773.94196083 + $34,100 = $43,873.94196083 (whole dollars $43,874 > $40,400 SALT cap).
// Federal Schedule A = $25,000 + $40,400 = $65,400 -> federal taxable = $214,600.
// Federal tax = $41,024 + 32% * ($214,600 - $201,775) = $45,128 (MO federal subtraction is $0 above $125,000 AGI).
// MO-A line 5 share = round(($9,774 - $357) / $43,874 * 100) = round(21.4637%) = 21%.
// MO-A line 7 removed = round($40,400 * 21%) = $8,484 -> MO-A deduction = $65,400 + $16,689 - $8,484 = $73,605.
// Final MO taxable = $280,000 - $73,605 = $206,395 -> MO tax = round($263 + 4.7% * ($206,395 - $9,436)) = $9,520.
// Signed annual total = $45,128 + $9,520 + $16,689 + $34,100 + $356.94196083 = $105,793.94196083 ($105,793.94).
// Mutation (skipping city-tax subtraction in MO-A): $9,774 / $43,874 = 22.2774% -> 22%,
// removing $8,888, cutting MO-A to $73,201, and raising MO tax to $9,539 ($105,812.94, +$19.00).
test("MO capped MO-A proration at $34,100 property bill catches skipping the city-tax subtraction (+$19.00)", () => {
  const s = householdWithoutHousingClaim("US-MO", {
    wages: [300000],
    tenure: "owner",
    entries: { annualMortgageInterest: 25000 },
    overrides: { annualPropertyBill: 34100 },
  });
  s.filingUnit.adults[0].traditional401kAnnual = 20000;
  const { bar, income, tax } = complete(s, mo());
  const city = statewide(280000);
  assert.deepEqual(income.elections, { federal: "itemized-income-tax", state: "itemized" });
  near(tax("city-income"), city, "covered-wage city tax");
  near(income.estimatedStateLocalIncomeTaxPaid.value, 9417 + city, "preliminary remittance");
  assert.equal(income.federal.deduction, 65400);
  assert.equal(income.stateReturn.bases[0].deduction, 73605);
  assert.equal(tax("state-income"), 9520);
  near(bar.tax.netYearlyTax, 45128 + 9520 + 16689 + 34100 + city, "signed annual tax");
  assert.equal(bar.tax.netYearlyTax?.toFixed(2), "105793.94");
});

// Hand calculation for the missing-Roth scratch-data case (RSMo §92.113, 2026 federal & MO schedules):
// Single renter, $100,000 gross, $0 traditional 401(k), $0 premiums, $0 spending and miles.
// Roth 401(k) contributions stay in covered city wages ($100,000) and federal AGI ($100,000).
// City tax = $100,000 * 799,364 / 627,054,100 = $127.47927172 ($127.48).
// Federal taxable = $100,000 - $16,100 = $83,900 -> IRS table row midpoint $83,925:
//   round($5,800 + 22% * ($83,925 - $50,400)) = round($13,175.50) = $13,176.
// Employee FICA = 7.65% * $100,000 = $7,650.
// MO federal tax subtraction (15% at $100,000 AGI) = round(15% * $13,176) = $1,976.
// MO taxable = $100,000 - $16,100 - $1,976 = $81,924 -> MO tax = round($263 + 4.7% * ($81,924 - $9,436)) = $3,670.
// Signed annual total = $13,176 + $3,670 + $7,650 + $127.47927172 = $24,623.47927172 ($24,623.48) for $0 or $24,000 Roth.
test("MO city tax and annual total are invariant across $0 and $24,000 Roth values (#962)", () => {
  const data = structuredClone(mo());
  data.federal.defaults.roth401kAnnual = { status: "missing", unit: "USD/year", reason: "Unknown Roth" };
  const city = statewide(100000);
  const expectedTotal = 13176 + 3670 + 7650 + city;
  const runWithRoth = (roth401kAnnual: number) => {
    const s = householdWithoutHousingClaim("US-MO", { wages: [100000] });
    s.filingUnit.adults[0].traditional401kAnnual = 0;
    s.filingUnit.adults[0].roth401kAnnual = roth401kAnnual;
    return complete(s, data);
  };
  const zero = runWithRoth(0);
  const maxRoth = runWithRoth(24000);
  near(zero.tax("city-income"), city, "city tax at $0 Roth");
  near(maxRoth.tax("city-income"), city, "city tax at $24,000 Roth");
  assert.equal(zero.tax("city-income")?.toFixed(2), "127.48");
  assert.equal(maxRoth.tax("city-income")?.toFixed(2), "127.48");
  near(zero.bar.tax.netYearlyTax, expectedTotal, "annual total at $0 Roth");
  assert.equal(zero.bar.tax.netYearlyTax?.toFixed(2), "24623.48");
  assert.equal(maxRoth.bar.tax.netYearlyTax, zero.bar.tax.netYearlyTax);

  // Omitting roth401kAnnual under a missing default currently marks city-income missing; that gap is an open defect in #962.
});
