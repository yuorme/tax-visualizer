// Page step 13 (#1210): local credits, North Dakota's separate refund, unknown parts and one question for each answer.
// Every amount is worked out here from the published rule. Statewide lines weight a city's return by its residents.
import assert from "node:assert/strict";
import test from "node:test";
import { cent, price, priced } from "../../../scripts/us/test-fixtures/state-result.ts";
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
const localCredits = (row: StateResult) =>
  row.credits.filter(c => /^(nyc|md-local|montgomery|oh-school|oh-municipal|city-fee)/.test(c.id));
function listed(row: StateResult, expected: StateCredit[]) {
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
  const row = priced(resident("US-NY", { wages: [60000] }));
  // Taxable income is $52,000: $1,813 plus 3.876% of the last $2,000. Yonkers adds 16.75% of the $2,643 state tax.
  cent(row.ledger.local.amount ?? 0, 1891 * nyc + 443 * yonkers, "tax before the refundable credits");
  // School tax credits: $63, and $21 plus 0.228% of the income above $12,000 ($91).
  listed(row, [{ id: "nyc-refundable-credits", amount: 175 * nyc, line: "benefits" }]);
  cent(row.ledger.benefits.amount ?? 0, -75.11, "benefits");
});

test("New York City: a refund counts the part that cancels tax and the part paid, once each", () => {
  const s = resident("US-NY", { wages: [24000], ...family() });
  const [result] = price(s);
  const row = priced(s);
  // Taxable income is $11,800, for tax of $363. The credits are 15% of the $4,405 federal credit ($661), $63 and $20.
  cent(row.ledger.local.amount ?? 0, 363 * nyc, "city tax");
  listed(row, [{ id: "nyc-refundable-credits", amount: 744 * nyc, line: "benefits" }]);
  cent(363 * nyc, 155.79, "the part that cancels tax");
  cent(-(result.tax.lines.find(l => l.id === "nyc-refundable-credits")?.amount ?? 0), 163.52, "the part paid");
});

test("New York City: the household credit lowers tax before the refundable credits", () => {
  // Taxable income is $4,000, for tax of $123 less $10. Then 25% of the $575 federal credit ($144), $63 and $7.
  // State credits cancel the state tax, so Yonkers charges nothing.
  const row = priced(resident("US-NY", { wages: [12000] }));
  listed(row, [
    { id: "nyc-household-credit", amount: 10 * nyc, line: "local" },
    { id: "nyc-refundable-credits", amount: 214 * nyc, line: "benefits" },
  ]);
  cent(row.ledger.local.amount ?? 0, 113 * nyc, "city tax after the household credit");
  // On $200 of taxable income the tax is $6, so only $6 of the $15 credit applies.
  const small = priced(resident("US-NY", { wages: [8200] }));
  cent(small.credits.find(c => c.id === "nyc-household-credit")?.amount ?? 0, 6 * nyc, "the part applied");
  assert.equal(small.ledger.local.amount, 0);
});

test("Montgomery County: the local credit stops at the $376 of tax, apart from the $786 supplement", () => {
  // 3.2% of $11,750. The credit would be ten times 3.2% of the $4,246 federal credit, or $1,359.
  const s = household("US-MD", { wages: [25000], ...family(), overrides: { marylandLocality: "montgomery" } });
  const row = priced(s);
  listed(row, [
    { id: "md-local-earned-income-credit", amount: 376, line: "local" },
    { id: "montgomery-working-families-income-supplement", amount: 786, line: "benefits" },
  ]);
  assert.equal(row.ledger.local.amount, 0);
  // Across the state, each of the 24 localities taxes $11,750 at its own first rate and the credit cancels all of it.
  // Weighted by residents that is $2,254,264,213 / 6,265,347.
  const statewide = priced(resident("US-MD", { wages: [25000], ...family() }));
  listed(statewide, [{ id: "md-local-earned-income-credit", amount: 2254264213 / 6265347, line: "local" }]);
  assert.equal(statewide.ledger.local.amount, 0);
});

test("Baltimore: a $37 local credit leaves $328 of tax", () => {
  // 3.2% of $11,400 is $365. The credit is ten times 3.2% of the $116 federal credit.
  const s = household("US-MD", { wages: [18000], overrides: { marylandLocality: "baltimore-city" } });
  const row = priced(s);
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
    const row = priced(household(home, { ...options, overrides: entered }));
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
  const row = priced(resident("US-KY", { wages: [60000] }));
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
  listed(priced(s), [senior, city]);
  s.filingUnit.adults[0].age = 40;
  listed(priced(s), [city]);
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
  const row = priced(s);
  const senior = row.credits.find(c => c.id === "oh-school-district-senior-credit");
  assert.equal(senior?.line, "local");
  cent(senior?.amount ?? 0, credited / 11900510, "the part applied");
  // At 40 the same districts collect what the credit cancels at 67.
  s.filingUnit.adults[0].age = 40;
  cent((priced(s).ledger.local.amount ?? 0) - (row.ledger.local.amount ?? 0), credited / 11900510, "tax cancelled");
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
    listed(priced(s), [{ id: "city-fee-credit-on-county-fee", amount: camargo / 4606864, line: "local" }]);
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
  const row = priced(s);
  assert.equal(row.ledger.property.amount, 5000);
  // 20% of the rent less 4% of the income is $1,040, above the $600 limit.
  assert.equal(row.ledger.benefits.amount, -600);
  assert.deepEqual(
    row.credits.filter(c => c.id === nd),
    [{ id: nd, amount: 600, line: "benefits" }],
  );
});

test("North Dakota: a known rent refund stays listed while the return waits for a pension answer", () => {
  const s = household("US-ND", {
    wages: [90000, 40000],
    status: "married-filing-jointly",
    adultAge: 65,
    overrides: {
      ndPropertyRelief: { ...applicant, adjustedHouseholdIncome: 35000, tenure: "renter", annualEligibleRent: 9600 },
    },
  });
  s.filingUnit.adults[1].annualQualifyingPension = 30000;
  const row = priced(s);
  assert.equal(row.status, "blank");
  // 20% of $9,600 less 4% of $35,000. The other benefits are on the return, so this is only the known part.
  assert.deepEqual(row.credits, [{ id: nd, amount: 520, line: "benefits" }]);
  assert.deepEqual(row.ledger.benefits, { amount: -520, coverage: "missing", incomplete: true });
  assert.equal(row.ledger.property.amount, 0);
});

test("an unknown city tax is blank beside a $0 county line, and marks a known county tax as a part", () => {
  const pension = (s: UsScenario) => {
    s.filingUnit.adults[0].annualQualifyingPension = 44000;
    return s;
  };
  const renter = pension(resident("US-NY", { wages: [55000], adultAge: 57 }));
  assert.equal(price(renter)[0].tax.lines.find(l => l.id === "county-income")?.amount, 0);
  const row = priced(renter);
  assert.equal(row.status, "blank");
  assert.deepEqual(row.ledger.local, { amount: null, coverage: "missing" });
  // An entered 1% county tax is known.
  const county = household("US-NY", {
    wages: [55000],
    adultAge: 57,
    overrides: { countyEffectivePercentOfGross: 1 },
  });
  assert.deepEqual(priced(pension(county)).ledger.local, { amount: 550, coverage: "missing", incomplete: true });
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
    const row = priced(s);
    assert.equal(row.status, "complete");
    return row;
  };
  const other = answered("other-descendant");
  const grandchild = answered("grandchild");
  cent(other.netTax ?? 0, 136.91, "other descendant");
  cent(grandchild.netTax ?? 0, 18.37, "grandchild");
  // Only a grandchild brings tax forgiveness: the $101 state tax on $3,300 at 3.07%, and part of the city's wage tax.
  cent((other.netTax ?? 0) - (grandchild.netTax ?? 0), 101 - (grandchild.ledger.benefits.amount ?? 0), "forgiveness");
});

test("Pennsylvania's city tax stays open until the pension is classified", () => {
  const base = (wages: number) => {
    const s = resident("US-PA", { wages: [wages], adultAge: 68 });
    s.filingUnit.adults[0].annualQualifyingPension = 55000;
    Object.assign(s.household, { monthlyQualifyingRent: 0, annualTaxableSpending: 0, annualMiles: 0 });
    return s;
  };
  const answer = (s: UsScenario, facts: Partial<UsScenario["filingUnit"]["adults"][number]>) => {
    Object.assign(s.filingUnit.adults[0], facts);
    return priced(s);
  };
  const open = { amount: null, coverage: "missing" };
  // Nothing is known without wages, whether the kind of pension or only its local treatment is unanswered.
  const s = base(0);
  let row = priced(s);
  assert.deepEqual([row.ledger.local, asked(row), row.subtotal], [open, ["paPension"], 0]);
  row = answer(s, { paPension: "taxable" });
  assert.deepEqual([row.ledger.local, asked(row)], [open, ["paLocalTaxablePension"]]);
  // The visible subtotal still counts the city tax the page always showed.
  cent(row.subtotal, 845.68, "subtotal");
  const none = answer(s, { paLocalTaxablePension: 0 });
  assert.deepEqual(none.ledger.local, { amount: 0, coverage: "estimated" });
  // $3,457 of federal tax and 3.07% of $55,000.
  cent(none.netTax ?? 0, 3457 + 1689, "no local pay");
  const all = answer(s, { paLocalTaxablePension: 55000 });
  cent(all.ledger.local.amount ?? 0, 845.68, "city tax on $55,000");
  cent(all.netTax ?? 0, 5991.68, "all local pay");
  assert.equal(answer(base(0), { paPension: "ordinary" }).ledger.local.amount, 0);

  // Beside $30,000 of wages, the tax on the wages is a known part of the answer.
  const worker = base(30000);
  const wages = answer(base(30000), { paPension: "ordinary" }).ledger.local.amount;
  const part = { amount: wages, coverage: "missing", incomplete: true };
  assert.ok(wages);
  assert.deepEqual(priced(worker).ledger.local, part);
  assert.deepEqual(answer(worker, { paPension: "taxable" }).ledger.local, part);
  const both = answer(worker, { paLocalTaxablePension: 55000 }).ledger.local.amount ?? 0;
  assert.equal(Math.round(both), Math.round(wages + 845.68), "each city return is in whole dollars");

  // An entered 1% of pay is known too. On the pension it stays a question.
  const entered = (percent: number) => {
    const s = base(30000);
    s.homeOverrides = { home: "US-PA", year: 2026, cityEffectivePercentOfGross: percent };
    return s;
  };
  const known = { amount: 300, coverage: "missing", incomplete: true };
  const own = entered(1);
  assert.deepEqual(priced(own).ledger.local, known);
  assert.deepEqual(answer(own, { paPension: "taxable" }).ledger.local, known);
  assert.equal(answer(own, { paLocalTaxablePension: 55000 }).ledger.local.amount, 850);

  // A city percentage of zero settles the city's tax, whatever the pension is.
  row = priced(entered(0));
  assert.equal(row.status, "blank");
  assert.equal(row.ledger.local.amount, 0);
  assert.notEqual(row.ledger.local.coverage, "missing");
});

test("West Virginia's bill stays open while a disability could lower it", () => {
  const s = resident("US-WV", { wages: [55000], adultAge: 40, tenure: "owner" });
  const row = priced(s);
  assert.deepEqual(asked(row), ["wvSurvivor"]);
  assert.deepEqual(row.ledger.property, { amount: null, coverage: "missing" });
  s.filingUnit.adults[0].wvDisabled = false;
  const bill = price(s)[0].tax.lines.find(l => l.id === "property")?.amount;
  assert.deepEqual(priced(s).ledger.property, { amount: bill, coverage: "estimated" });
  s.filingUnit.adults[0].wvDisabled = true;
  assert.deepEqual(asked(priced(s)), ["annualPropertyBill"]);
  // An entered bill is known either way.
  delete s.filingUnit.adults[0].wvDisabled;
  s.homeOverrides = { home: "US-WV", year: 2026, annualPropertyBill: 1500 };
  assert.deepEqual(priced(s).ledger.property, { amount: 1500, coverage: "calculated" });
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
