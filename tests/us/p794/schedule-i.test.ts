import assert from "node:assert/strict";
import test from "node:test";
import { filingStatusSchema } from "../../../src/us/contracts/values.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { type CreditInput, calculateStateCredits } from "../../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { pilotAmount, pilotFields, pilotPrograms } from "../p4-fed/pilot-parameters.ts";
import { type GoldenCase, inputFor, complete as value } from "../p6a-mw/helpers.ts";
import { child, complete, household, year } from "../p414-midwest/production.ts";
import golden from "./schedule-i.json" with { type: "json" };

function wisconsin() {
  const wi = year.jurisdictions.find(j => j.jurisdiction === "US-WI");
  assert.ok(wi);
  return { ...year, jurisdictions: [wi] };
}

for (const { status, threshold } of golden.boundaries) {
  test(`WI Schedule I Worksheet B line 6 and first whole-dollar reduction for ${status}`, () => {
    const data = wisconsin();
    const program = pilotPrograms(data.jurisdictions[0].incomeTax.credits).find(p => p.id === "wi-itemized-credit");
    assert.ok(program);
    assert.equal(pilotAmount(pilotFields(program.params["pease-agi-threshold"])[status]), threshold);
    if (status === "married-filing-separately") return; // State parameter only, outside household filing choices.
    // $10,010 gives an exact $500.50 credit until 3% of the excess rounds to $1.
    for (const excess of [-1, 0, 1, 16, 17, 50]) {
      const agi = threshold + excess;
      const s = household("US-WI", {
        status: filingStatusSchema.parse(status),
        wages: status === "married-filing-jointly" ? [agi - 200000, 200000] : [agi],
        dependents: status === "head-of-household" ? [child(10)] : [],
        entries: { annualCharitableGifts: 10010 },
      });
      const result = complete(s, data);
      assert.equal(result.income.federal.adjustedGrossIncome, agi);
      assert.equal(result.credit("wi-itemized-credit"), excess < 17 ? 501 : 500, String(agi));
    }
  });
}

for (const f of golden.owners) {
  test(`WI Worksheet C carries four places after both payment passes at first wage ${f.firstWage}`, () => {
    const profile = loadProfiles(2026).profiles.find(p => p.id === "mfj-high-itemizing");
    assert.ok(profile);
    const s = profileScenario(profile, "owner", "US-WI");
    delete s.seniorResidence;
    s.filingUnit.adults[0].grossAnnualWages = f.firstWage;
    s.household.annualCharitableGifts = 4000000;
    s.household.annualMortgageInterest = 0;
    s.homeOverrides = { home: s.home, year: s.year, annualPropertyBill: 5481, propertyReliefAlreadyIncluded: true };
    const result = complete(s, wisconsin());
    assert.equal(result.income.estimatedStateLocalIncomeTaxPaid.value, f.payment);
    assert.equal(result.credit("wi-itemized-credit"), f.credit);
    assert.equal(result.tax("state-income"), f.state);
    assert.equal(Number(result.bar.tax.netYearlyTax?.toFixed(2)), f.annual);
  });
}

const net = (value?: number | null) => Number(value?.toFixed(2));

function filed(s: ReturnType<typeof household>, { income, bar }: ReturnType<typeof complete>) {
  const { quantities } = calculateHousehold(s, wisconsin());
  return {
    data: wisconsin().jurisdictions[0],
    quantities,
    workers: value(quantities.workers),
    filingUnit: s.filingUnit,
    jurisdictionInputs: bar.inputs,
    elections: income.elections,
    pass: "final" as const,
    federal: { pass: "final" as const, lines: income.federal },
    federalTaxSubtraction: 0,
  };
}

function withoutPayment(input: ReturnType<typeof filed>) {
  const [base] = value(calculateStateBase(input));
  const schedule = value(calculateStateSchedule({ ...input, base }));
  return { ...input, base, schedule };
}

for (const f of golden.amt) {
  test(`WI Schedule I limitation at federal AMT ${f.amt} on ${f.wage} wages`, () => {
    const s = household("US-WI", {
      status: "head-of-household",
      wages: [f.wage],
      dependents: [child(10)],
      tenure: f.spending ? "renter" : "owner",
      entries: {
        annualCharitableGifts: f.gifts,
        ...(f.spending ? { annualTaxableSpending: f.spending } : { annualMortgageInterest: f.interest }),
      },
      overrides: f.spending ? {} : { annualPropertyBill: f.bill ?? 41000, propertyReliefAlreadyIncluded: true },
    });
    const result = complete(s, wisconsin());
    assert.equal(result.income.elections.federal, f.spending ? "itemized-sales-tax" : "itemized-income-tax");
    assert.equal(result.income.federal.alternativeMinimumTax, f.amt);
    assert.equal(result.credit("wi-itemized-credit"), f.credit);
    assert.equal(result.tax("state-income"), f.state);
    assert.equal(net(result.bar.tax.netYearlyTax), f.annual);
    const input = withoutPayment(filed(s, result));
    if (f.amt || f.spending) assert.deepEqual(itemizedCredit(input), [f.credit, f.state]);
    else {
      gap(input);
      input.federal.lines.alternativeMinimumTax = 0.01;
      assert.deepEqual(itemizedCredit(input), [12500, 16920]);
    }
    if (f.amt && !f.spending) {
      // A filed zero controls even when the underlying household computation was positive.
      input.federal.lines.alternativeMinimumTax = 0;
      gap(input);
    }
  });
}

function returned(f: Omit<GoldenCase, "id" | "expected" | "jurisdiction">, options = f.options) {
  const input = { ...inputFor({ ...f, jurisdiction: "US-WI" }), data: wisconsin().jurisdictions[0] };
  input.jurisdictionInputs.propertyReliefAlreadyIncluded = true;
  const [base] = value(calculateStateBase(input, options));
  const schedule = value(calculateStateSchedule({ ...input, base }));
  return { ...input, base, schedule };
}
const itemizedCredit = (input: CreditInput) => {
  const result = value(calculateStateCredits(input));
  return [result.returnLines["credit:wi-itemized-credit:applied"], result.netIncomeTax];
};
function gap(input: CreditInput) {
  const result = calculateStateCredits(input);
  assert.equal(result.status, "incomplete");
  assert.equal(result.gaps[0].path, "itemizedIncomeOrSalesTax");
}

for (const f of golden.omitted) {
  test(`WI Schedule I with the tax payment omitted at ${f.status} ${f.wages[0]} and bill ${f.ownerTax ?? 0}`, () => {
    const facts = {
      status: filingStatusSchema.parse(f.status),
      wages: f.wages,
      gifts: 10010,
      dependents: f.status === "head-of-household" ? 1 : 0,
      renter: f.ownerTax === undefined,
      ownerTax: f.ownerTax,
    };
    const zero = itemizedCredit(returned({ ...facts, options: { itemizedIncomeOrSalesTax: 0 } }));
    assert.equal(zero[0], f.credit);
    const large = itemizedCredit(returned({ ...facts, options: { itemizedIncomeOrSalesTax: 40000000 } }));
    const omitted = returned(facts);
    if (f.material) {
      assert.ok(large[0] - zero[0] > 15);
      gap(omitted);
    } else {
      assert.ok(large[0] - zero[0] <= 15);
      assert.deepEqual(zero, [f.credit, f.state]);
      if (f.withhold) {
        assert.notEqual(large[1], zero[1]);
        gap(omitted);
      } else {
        assert.deepEqual(large, zero);
        assert.deepEqual(itemizedCredit(omitted), zero);
      }
    }
  });
}

test("WI withholds even a $1 difference between payment endpoints", () => {
  const facts = { wages: [341300], renter: true, gifts: 10010 };
  assert.equal(itemizedCredit(returned(facts, { itemizedIncomeOrSalesTax: 0 }))[0], 499);
  assert.equal(itemizedCredit(returned(facts, { itemizedIncomeOrSalesTax: 400000 }))[0], 500);
  gap(returned(facts));
});

test("WI Worksheet B rounding gives a $16 range despite a $15 endpoint difference", () => {
  const { wage, gifts, medical, payments } = golden.interior;
  const facts = { wages: [wage], renter: true, gifts, medical };
  for (const { paid, credit, state } of payments)
    assert.deepEqual(itemizedCredit(returned(facts, { itemizedIncomeOrSalesTax: paid })), [credit, state]);
  gap(returned(facts));
});

test("an omitted WI payment combines with an open rent fact", () => {
  // At $340,617 both payments give $500 of itemized credit, but heat moves the school credit $25 → $32.
  const heat = returned({ wages: [340617], gifts: 10010, renter: true, rent: 1000 });
  gap(heat);
  heat.filingUnit.wiRentIncludesHeat = true;
  assert.deepEqual(itemizedCredit(heat), [500, 17056]);
  // At $351,250 the payment alone moves the credit $15.
  const input = returned({ wages: [351250], gifts: 10010, renter: true, rent: 1000 });
  gap(input);
  input.filingUnit.wiRentIncludesHeat = true;
  gap(input);
  const paid = returned({
    wages: [351250],
    gifts: 10010,
    renter: true,
    rent: 1000,
    options: { itemizedIncomeOrSalesTax: 0 },
  });
  assert.deepEqual(itemizedCredit(paid), [485, 17885]);
});

test("an omitted WI payment is at least the capped federal SALT and combines with an open pension", () => {
  const s = household("US-WI", {
    wages: [360500],
    adultAge: 55,
    tenure: "owner",
    entries: { annualCharitableGifts: 30000 },
    overrides: { annualPropertyBill: 30000, propertyReliefAlreadyIncluded: true, wiPropertyTaxPaid: 30000 },
  });
  s.filingUnit.adults[0].annualQualifyingPension = 100;
  s.filingUnit.adults[0].wiPension = "ordinary";
  const input = filed(s, complete(s, wisconsin()));
  const lines = input.federal.lines;
  assert.equal(lines.allowedSalt, lines.additionalLines.saltCap);
  const omitted = withoutPayment(input);
  // At $40,400 of tax the ratio is .9914 and the credit $1,487. No payment exceeds $1,500.
  gap(omitted);
  const [base] = value(calculateStateBase(input, { itemizedIncomeOrSalesTax: 10400 }));
  assert.deepEqual(itemizedCredit({ ...omitted, base }), [1487, 17323]);
  // A military pension saves $8 more. Either fact alone stays within $15.
  delete input.filingUnit.adults[0].wiPension;
  value(calculateStateBase(input, { itemizedIncomeOrSalesTax: 17000 }));
  const open = calculateStateBase(input);
  assert.equal(open.status, "incomplete");
  assert.equal(open.gaps[0].path, "itemizedIncomeOrSalesTax");
});

test("WI Worksheet B line 4 removes at most 80% of the pool", () => {
  // $20,000 of gifts and sales tax loses $16,000. The retained $2,000 of gifts earns $100.
  const { wage, gifts, salesTax, credit } = golden.cap;
  const options = { itemizedIncomeOrSalesTax: salesTax };
  const input = returned({ wages: [wage], gifts, federalElection: "itemized-sales-tax", options });
  assert.equal(itemizedCredit(input)[0], credit);
});
