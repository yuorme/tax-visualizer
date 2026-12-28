// Page step 13 (#1210): local credits, North Dakota's separate refund and one question for each answer.
// Every amount is worked out here from the published rule. Statewide lines weight a city's return by its residents.
import assert from "node:assert/strict";
import test from "node:test";
import { cent, type FinishedState, finished, price, priced } from "../../../scripts/us/test-fixtures/state-result.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import type { StateCredit, StateResult } from "../../../src/us/results.ts";
import { child, household } from "../p414-midwest/production.ts";

type Options = Parameters<typeof household>[1];
/** Without entered local percentages, the state's own local returns apply. */
function resident(home: UsScenario["home"], options: Options) {
  const s = household(home, options);
  delete s.homeOverrides;
  return s;
}
const localCredits = (row: FinishedState) =>
  row.credits.filter(c => /^(nyc|md-local|montgomery|oh-school|oh-municipal|city-fee)/.test(c.id));
function listed(row: FinishedState, expected: StateCredit[]) {
  const found = localCredits(row);
  assert.deepEqual(
    found.map(c => [c.id, c.line]),
    expected.map(c => [c.id, c.line]),
  );
  for (const [i, { id, amount }] of expected.entries()) cent(found[i].amount, amount, id);
}
const family = (dependents = [child(4)]) => ({ status: "head-of-household" as const, dependents });

// 2024 population estimates: the five New York City counties, Yonkers and the state.
const nyc = (1406332 + 2653963 + 1664862 + 2358182 + 501290) / 20002427;
const yonkers = 212603 / 20002427;

test("New York City: $175 of credits against $1,891 of tax on $60,000", () => {
  const row = finished(resident("US-NY", { wages: [60000] }));
  // Taxable income is $52,000: $1,813 plus 3.876% of the last $2,000. Yonkers adds 16.75% of the $2,643 state tax.
  cent(row.ledger.local.amount, 1891 * nyc + 443 * yonkers, "tax before the refundable credits");
  // School tax credits: $63, and $21 plus 0.228% of the income above $12,000 ($91).
  listed(row, [{ id: "nyc-refundable-credits", amount: 175 * nyc, line: "benefits" }]);
  cent(row.ledger.benefits.amount, -75.11, "benefits");
});

test("New York City: a refund counts the part that cancels tax and the part paid, once each", () => {
  const s = resident("US-NY", { wages: [24000], ...family() });
  const [result] = price(s);
  const row = finished(s);
  // Taxable income is $11,800, for tax of $363. The credits are 15% of the $4,405 federal credit ($661), $63 and $20.
  cent(row.ledger.local.amount, 363 * nyc, "city tax");
  listed(row, [{ id: "nyc-refundable-credits", amount: 744 * nyc, line: "benefits" }]);
  cent(363 * nyc, 155.79, "the part that cancels tax");
  cent(-(result.tax.lines.find(l => l.id === "nyc-refundable-credits")?.amount ?? 0), 163.52, "the part paid");
});

test("New York City: the household credit lowers tax before the refundable credits", () => {
  // Taxable income is $4,000, for tax of $123 less $10. Then 25% of the $575 federal credit ($144), $63 and $7.
  // State credits cancel the state tax, so Yonkers charges nothing.
  const row = finished(resident("US-NY", { wages: [12000] }));
  listed(row, [
    { id: "nyc-household-credit", amount: 10 * nyc, line: "local" },
    { id: "nyc-refundable-credits", amount: 214 * nyc, line: "benefits" },
  ]);
  cent(row.ledger.local.amount, 113 * nyc, "city tax after the household credit");
  // On $200 of taxable income the tax is $6, so only $6 of the $15 credit applies.
  const small = finished(resident("US-NY", { wages: [8200] }));
  cent(small.credits.find(c => c.id === "nyc-household-credit")?.amount ?? 0, 6 * nyc, "the part applied");
  assert.equal(small.ledger.local.amount, 0);
});

test("Montgomery County: the local credit stops at the $376 of tax, apart from the $786 supplement", () => {
  // 3.2% of $11,750. The credit would be ten times 3.2% of the $4,246 federal credit, or $1,359.
  const s = household("US-MD", { wages: [25000], ...family(), overrides: { marylandLocality: "montgomery" } });
  const row = finished(s);
  listed(row, [
    { id: "md-local-earned-income-credit", amount: 376, line: "local" },
    { id: "montgomery-working-families-income-supplement", amount: 786, line: "benefits" },
  ]);
  assert.equal(row.ledger.local.amount, 0);
  // Across the state, each of the 24 localities taxes $11,750 at its own first rate and the credit cancels all of it.
  // Weighted by residents that is $2,254,264,213 / 6,265,347.
  const statewide = finished(resident("US-MD", { wages: [25000], ...family() }));
  listed(statewide, [
    { id: "md-local-earned-income-credit", amount: 2254264213 / 6265347, line: "local" },
    { id: "montgomery-working-families-income-supplement", amount: (786 * 1074582) / 6265347, line: "benefits" },
  ]);
  assert.equal(statewide.ledger.local.amount, 0);
});

test("Baltimore: a $37 local credit leaves $328 of tax", () => {
  // 3.2% of $11,400 is $365. The credit is ten times 3.2% of the $116 federal credit.
  const s = household("US-MD", { wages: [18000], overrides: { marylandLocality: "baltimore-city" } });
  const row = finished(s);
  listed(row, [{ id: "md-local-earned-income-credit", amount: 37, line: "local" }]);
  assert.equal(row.ledger.local.amount, 328);
});

test("a locality or percentage the visitor enters carries no statewide credit", () => {
  const entered = { countyEffectivePercentOfGross: 1, cityEffectivePercentOfGross: 1 };
  const cases: [UsScenario["home"], Options][] = [
    ["US-NY", { wages: [60000] }],
    ["US-MD", { wages: [25000], ...family() }],
    ["US-KY", { wages: [60000] }],
  ];
  for (const [home, options] of cases) {
    const row = finished(household(home, { ...options, overrides: entered }));
    listed(row, []);
    assert.equal(row.ledger.local.amount, options.wages[0] * 0.02, home);
  }
});

test("Kentucky: a city fee credited against the county fee is a local credit", () => {
  // On $60,000 the credit is the smaller fee in the 12 places whose county gives one: residents times dollars.
  const credited =
    587 * 600 + // 1% county fee
    (2231 + 1262 + 19428 + 989) * 300 + // 0.5%
    (1051 + 2137) * 1200 + // 2%
    (1565 + 963 + 7270 + 18453 + 852) * 600; // 1%
  const row = finished(resident("US-KY", { wages: [60000] }));
  listed(row, [{ id: "city-fee-credit-on-county-fee", amount: credited / 4606864, line: "local" }]);
});

test("Ohio: the $50 senior credit and the credit for a workplace district are local credits", () => {
  const s = resident("US-OH", { wages: [40000], adultAge: 66 });
  s.filingUnit.ohPriorLumpSumDistributionCredit = false;
  // 2,383,177 of 11,900,510 residents live in a district with a tax, and each tax on $40,000 is above $50.
  const senior = { id: "oh-school-district-senior-credit", amount: (50 * 2383177) / 11900510, line: "local" } as const;
  // Residents of a taxing city who also live in a joint district, times the credit the city gives.
  const overlap =
    (6 + 551 + 61 + 15 + 67 + 226) * 800 + // 2% district tax, credited in full
    (10 + 561 + 127 + 3) * 600 + // capped at 1.5%
    2944 * 300; // Perrysburg credits half of 1.5%
  const city = { id: "oh-municipal-overlap-credit", amount: overlap / 11900510, line: "local" } as const;
  listed(finished(s), [senior, city]);
  s.filingUnit.adults[0].age = 40;
  listed(finished(s), [city]);
});

test("Ohio: the senior credit stops at each district's own tax on $1,000", () => {
  const s = resident("US-OH", { wages: [1000], adultAge: 67 });
  s.filingUnit.ohPriorLumpSumDistributionCredit = false;
  // The $2,400 exemption leaves no income for a traditional district. An earned-income district taxes $1,000 at its
  // rate, in whole dollars. That is $20 at most, so the credit cancels all of it and never reaches $50.
  const credited =
    10450 * 3 + // 0.25%
    38470 * 5 + // 0.5%
    244535 * 8 + // 0.75%
    379907 * 10 + // 1%
    90553 * 13 + // 1.25%
    143441 * 15 + // 1.5%
    23420 * 18 + // 1.75%
    24306 * 20; // 2%
  const row = finished(s);
  const senior = row.credits.find(c => c.id === "oh-school-district-senior-credit");
  assert.equal(senior?.line, "local");
  cent(senior?.amount ?? 0, credited / 11900510, "the part applied");
  // At 40 the same districts collect what the credit cancels at 67.
  s.filingUnit.adults[0].age = 40;
  cent(finished(s).ledger.local.amount - row.ledger.local.amount, credited / 11900510, "tax cancelled");
});

test("Kentucky: Camargo's fee cancels only its own amount of the county fee in the year of a 65th birthday", () => {
  // Both exempt $10,000 of pay from 65, but Montgomery County goes by the age on January 1 and Camargo by the age at
  // year-end. The county charges 2% of $32,000, or $640. Camargo charges 2% of $22,000, or $440, and $200 stays due.
  const others =
    (587 + 1565 + 963 + 7270 + 18453 + 852) * 320 + // 1% county fee
    (2231 + 1262 + 19428 + 989) * 160 + // 0.5%
    2137 * 640; // Jeffersonville has no exemption, so its 2% cancels the whole county fee
  const s = resident("US-KY", { wages: [32000], adultAge: 65 });
  const at = (age: number, camargo: number) => {
    s.filingUnit.adults[0].age = age;
    listed(finished(s), [{ id: "city-fee-credit-on-county-fee", amount: camargo / 4606864, line: "local" }]);
  };
  at(65, others + 1051 * 440);
  at(64, others + 1051 * 640);
  // From 66 the county exempts $10,000 too, so both places owe it $440 and both city fees cover that.
  at(66, others - 2137 * 640 + (1051 + 2137) * 440);
});

const nd = "nd-income-return-housing-credit";
const applicant = { applicantAge: 67, permanentlyTotallyDisabled: false, adjustedHouseholdIncome: 31000 };

test("North Dakota: a lot refund paid apart from a net bill leaves the bill whole", () => {
  const s = household("US-ND", {
    wages: [31000],
    adultAge: 67,
    tenure: "owner",
    entries: { annualMortgageInterest: 21000 },
    overrides: {
      annualPropertyBill: 5000,
      propertyReliefAlreadyIncluded: true,
      ndPropertyRelief: {
        tenure: "owner",
        primaryResidenceApproved: false,
        mobileHomeLotRefund: { ...applicant, annualEligibleRent: 11400 },
      },
    },
  });
  const row = finished(s);
  assert.equal(row.ledger.property.amount, 5000);
  // 20% of the rent less 4% of the income is $1,040, above the $600 limit.
  assert.equal(row.ledger.benefits.amount, -600);
  assert.deepEqual(
    row.credits.filter(c => c.id === nd),
    [{ id: nd, amount: 600, line: "benefits" }],
  );
});

const asked = (row: StateResult) => (row.status === "complete" ? [] : row.questions.map(q => q.path));

test("Pennsylvania: one relationship answers both the state and the Philadelphia return", () => {
  const s = resident("US-PA", { wages: [6500], adultAge: 67, dependents: [child(10, { relationship: "descendant" })] });
  Object.assign(s.filingUnit.adults[0], {
    annualHealthPremium: 6500,
    annualQualifyingPension: 3300,
    paPension: "taxable",
    paLocalTaxablePension: 0,
  });
  s.household.monthlyQualifyingRent = 0;
  assert.equal(price(s)[0].tax.lines.filter(l => l.status === "missing").length, 2);
  assert.deepEqual(asked(priced(s)), ["paDescendantRelationships"]);
  const answered = (relationship: "grandchild" | "other-descendant") => {
    s.filingUnit.paDescendantRelationships = { "child-10": relationship };
    return finished(s);
  };
  const other = answered("other-descendant");
  const grandchild = answered("grandchild");
  cent(other.netTax, 136.91, "other descendant");
  cent(grandchild.netTax, 18.37, "grandchild");
  // Only a grandchild brings tax forgiveness: the $101 state tax on $3,300 at 3.07%, and part of the city's wage tax.
  cent(other.netTax - grandchild.netTax, 101 - grandchild.ledger.benefits.amount, "forgiveness");
});

test("Pennsylvania's city tax on a pension follows its local treatment", () => {
  const s = resident("US-PA", { wages: [0], adultAge: 68 });
  Object.assign(s.filingUnit.adults[0], { annualQualifyingPension: 55000, paPension: "taxable" });
  Object.assign(s.household, { monthlyQualifyingRent: 0, annualTaxableSpending: 0, annualMiles: 0 });
  assert.deepEqual(asked(priced(s)), ["paLocalTaxablePension"]);
  s.filingUnit.adults[0].paLocalTaxablePension = 0;
  const none = finished(s);
  assert.equal(none.ledger.local.amount, 0);
  // $3,457 of federal tax and 3.07% of $55,000.
  cent(none.netTax, 3457 + 1689, "no local pay");
  s.filingUnit.adults[0].paLocalTaxablePension = 55000;
  const all = finished(s);
  cent(all.ledger.local.amount, 845.68, "city tax on $55,000");
  cent(all.netTax, 5991.68, "all local pay");
});

test("Pennsylvania: a city percentage of 0 needs no question about locally taxable pay", () => {
  const s = household("US-PA", {
    wages: [0, 21000],
    status: "married-filing-jointly",
    adultAge: 68,
    overrides: { cityEffectivePercentOfGross: 0 },
  });
  const [first, second] = s.filingUnit.adults;
  first.annualQualifyingPension = 41000;
  Object.assign(second, { annualQualifyingPension: 28000, paPension: "ordinary", paTaxablePension: 16000 });
  assert.deepEqual(asked(priced(s)), ["paPension"]);
  first.paPension = "ordinary";
  const totals = [undefined, 0, 16000].map(pay => {
    second.paLocalTaxablePension = pay;
    return finished(s).netTax;
  });
  assert.equal(new Set(totals).size, 1);
  // At 1% the same couple needs both answers.
  delete first.paPension;
  delete second.paLocalTaxablePension;
  s.homeOverrides = { home: "US-PA", year: 2026, cityEffectivePercentOfGross: 1 };
  assert.deepEqual(asked(priced(s)).toSorted(), ["paLocalTaxablePension", "paPension"]);
});

test("a bill entered before relief is never a part of the result while the bill after relief is a question", () => {
  const gross = (home: UsScenario["home"], adultAge: number, relieved = false) =>
    household(home, {
      wages: [52000],
      adultAge,
      tenure: "owner",
      overrides: { annualPropertyBill: 2700, propertyReliefAlreadyIncluded: relieved },
    });
  const disabled = gross("US-WV", 41);
  Object.assign(disabled.filingUnit.adults[0], { wvDisabled: true, wvSurvivor: "none" });
  const seniors = (["US-DE", "US-GA", "US-MD", "US-NC", "US-RI", "US-SC", "US-VA"] as const).map(s => gross(s, 71));
  // Virginia asks about disability pay before the bill.
  seniors[6].filingUnit.adults[0].vaDisabilityIncome = 0;
  for (const s of [disabled, ...seniors]) {
    // The shared check allows a blank state no ledger, credits or gross tax.
    const row = priced(s);
    assert.ok(asked(row).includes("annualPropertyBill"), s.home);
    assert.ok(row.subtotal > 2700, `${s.home} keeps the visible subtotal`);
  }
  assert.equal(finished(gross("US-NC", 71, true)).ledger.property.amount, 2700);
});

test("a pension or a bill that two lines need is one question", () => {
  const pensioner = (home: UsScenario["home"], options: Partial<Options> = {}) => {
    const s = resident(home, { wages: [30000], adultAge: 70, ...options });
    s.filingUnit.adults[0].annualQualifyingPension = 30000;
    return s;
  };
  assert.deepEqual(asked(priced(pensioner("US-IN"))), ["adult-0.inPension"]);
  assert.deepEqual(asked(priced(pensioner("US-IN", { tenure: "owner" }))), ["annualPropertyBill", "adult-0.inPension"]);
  assert.deepEqual(asked(priced(pensioner("US-MI", { tenure: "owner" }))), [
    "annualPropertyBill",
    "miCityQualifiedPension",
  ]);
  // Pennsylvania asks for the locally taxable amount only once a pension is known to be taxable.
  const pa = pensioner("US-PA");
  assert.deepEqual(asked(priced(pa)), ["paPension"]);
  pa.filingUnit.adults[0].paPension = "taxable";
  assert.deepEqual(asked(priced(pa)), ["paLocalTaxablePension"]);
  // With one spouse's pension taxable and the other's unknown, both answers are needed.
  const couple = resident("US-PA", { wages: [30000, 30000], status: "married-filing-jointly", adultAge: 70 });
  for (const adult of couple.filingUnit.adults) adult.annualQualifyingPension = 30000;
  couple.filingUnit.adults[0].paPension = "taxable";
  assert.deepEqual(asked(priced(couple)).toSorted(), ["paLocalTaxablePension", "paPension"]);
  pa.filingUnit.adults[0].paPension = "ordinary";
  assert.equal(priced(pa).status, "complete");
});
