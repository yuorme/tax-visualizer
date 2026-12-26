import assert from "node:assert/strict";
import test from "node:test";
import { complete as covered } from "../../../scripts/us/test-fixtures/complete.ts";
import { defaultUsScenario } from "../../../src/ui/country/us-scenario.ts";
import { changeHome, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { stateBaseCandidates } from "../../../src/us/engine/state/base/index.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { wageComparison } from "../../../src/us/ui/wages/estimate.ts";
import { child, near, year } from "../p414-midwest/production.ts";
import { actual, data, filed } from "../p841/support.ts";
import golden from "./golden.json" with { type: "json" };

function renter(home: "US-OR" | "US-NJ", age: number, wages: number) {
  const s = changeHome(defaultUsScenario(), home);
  s.tenure = "renter";
  s.household = { annualMiles: 0, annualTaxableSpending: 0, monthlyQualifyingRent: 1500 };
  Object.assign(s.filingUnit.adults[0], { age, grossAnnualWages: wages, annualHealthPremium: 0 });
  return s;
}

function page(s: UsScenario, total: number) {
  const saved = structuredClone(s);
  const home = wageComparison({ scenario: s }, year, []).home;
  const away = wageComparison({ scenario: changeHome(s, "US-TX"), destination: s.home }, year, []).destination;
  for (const column of [home, away]) {
    assert.equal(column.status, "available");
    assert.equal(column.tax.status, "complete");
    assert.equal(column.tax.netYearlyTax.toFixed(2), total.toFixed(2));
  }
  assert.deepEqual(s, saved);
  assert.equal(home.status, "available");
  return home.assumedAnswers;
}

for (const row of golden.oregon)
  test(`OR pension: ${row.id}`, () => {
    const s = renter("US-OR", row.age, 0);
    const unit = s.filingUnit;
    if (row.pensions.length === 2) unit.filingStatus = "married-filing-jointly";
    unit.adults = row.pensions.map((annualQualifyingPension, i) => ({
      ...unit.adults[0],
      id: `adult-${i + 1}`,
      orSevereDisability: false,
      annualQualifyingPension,
      ...(i === 0 && row.service !== undefined
        ? { orPension: "federal" as const, orPriorService: row.service, orTotalService: 120 }
        : { orPension: "ordinary" as const }),
    }));
    const city = (row.arts * 635109) / 4273586;
    const county = ((row.metro * 1833379 * 1670601) / 1837201 + row.pfa * 795391) / 4273586;
    const r = actual(s);
    assert.equal(r.income.stateReturn.bases[0].taxableIncome, row.taxable);
    near(r.income.preliminaryLocalPayment, city + county, "withholding");
    const credit = filed(s);
    assert.equal(credit.status, "complete");
    for (const [key, expected] of [
      ["city", city],
      ["county", county],
    ] as const) {
      near(r.tax(`${key}-income`), expected, key);
      near(credit.value.returnLines[`${key}IncomeTax`], expected, key);
    }
    const notes = page(s, row.total);
    assert.equal(
      notes.some(a => a.label.includes("PERS")),
      row.id !== "federal",
    );
    if (row.id === "second spouse") {
      delete unit.adults[1].orPension;
      assert.ok(page(s, row.total).some(a => a.control === "orPension-2"));
      unit.adults.reverse();
      page(s, row.total);
    }
  });

test("OR owner deducts preliminary pension tax once on Schedule A and OR-A", () => {
  const g = golden.owner;
  const s = renter("US-OR", 60, 0);
  s.tenure = "owner";
  delete s.household.monthlyQualifyingRent;
  s.homeOverrides = { home: s.home, year: s.year, annualPropertyBill: g.bill, propertyReliefAlreadyIncluded: true };
  Object.assign(s.filingUnit.adults[0], {
    annualQualifyingPension: g.pension,
    orPension: "ordinary",
    orSevereDisability: false,
  });
  const r = actual(s);
  assert.equal(r.income.elections.federal, "itemized-income-tax");
  assert.equal(r.income.elections.state, "itemized");
  near(r.income.preliminaryLocalPayment, g.preliminaryLocal, "OR-A line 5");
  assert.equal(r.income.stateReturn.bases[0].taxableIncome, g.taxable);
  near(r.line("cityIncomeTax") + r.line("countyIncomeTax"), g.finalLocal, "final local");
  assert.equal(r.bar.tax.netYearlyTax?.toFixed(2), g.total.toFixed(2));
});

test("OR entered local rates replace only their own taxes and name only the estimates", () => {
  const s = renter("US-OR", 60, 0);
  Object.assign(s.filingUnit.adults[0], { annualQualifyingPension: 165000, orPension: "ordinary" });
  s.homeOverrides = { home: s.home, year: s.year, cityEffectivePercentOfGross: 0 };
  const result = () => wageComparison({ scenario: s }, year, []).home;
  for (const [city, county, total, scope] of [
    [0, undefined, 42861.51, "county tax"],
    [undefined, 2, 42632.43, "city tax"],
    [0, 0, 42625, undefined],
  ] as const) {
    Object.assign(s.homeOverrides, { cityEffectivePercentOfGross: city, countyEffectivePercentOfGross: county });
    const h = result();
    assert.equal(h.status, "available");
    assert.equal(h.tax.netYearlyTax?.toFixed(2), total.toFixed(2));
    const note = h.assumedAnswers.find(a => a.label.includes("PERS"));
    assert.equal(note?.effective.split("for ")[1], scope);
  }
});

function jersey(ages: number[], students: boolean[]) {
  const s = renter("US-NJ", 45, 90000);
  s.filingUnit.filingStatus = "head-of-household";
  s.filingUnit.dependents = ages.map((age, i) =>
    child(age, { fullTimeStudent: students[i], eitcQualifyingChild: students[i] || age < 19 }),
  );
  return s;
}

for (const row of golden.jersey)
  test(`NJ college: ${row.id}`, () => {
    const s = jersey(row.ages, row.students);
    const notes = page(s, row.total);
    assert.equal(
      notes.some(a => a.label === "College attendance and support" && /18–21.*at least half/.test(a.effective)),
      row.extra > 0,
    );
    assert.equal(
      notes.some(a => a.label === "Early college attendance"),
      row.ages.includes(17),
    );
    const r = actual(s);
    const base = r.income.stateReturn.bases[0];
    assert.equal(base.exemptions, 4000 + row.extra);
    assert.equal(base.taxableIncome, 82760 - row.extra);
    assert.equal(r.bar.tax.netYearlyTax, row.total);
    // Replay both NJ Worksheet H candidates. Only column A deducts rent.
    const { quantities } = calculateHousehold(s, data(s));
    const input = {
      quantities,
      workers: covered(quantities.workers),
      jurisdictionInputs: r.bar.inputs,
      elections: r.income.elections,
      pass: "final" as const,
      federalTaxSubtraction: 0,
      filingUnit: s.filingUnit,
      data: data(s).jurisdictions[0],
      federal: { pass: "final" as const, lines: r.income.federal },
    };
    const [deduct, credit] = covered(stateBaseCandidates(input));
    assert.equal(credit.bases[0].taxableIncome, 86000 - row.extra);
    const selected = deduct.bases[0];
    assert.equal(selected.taxableIncome, 82760 - row.extra);
    const schedule = covered(calculateStateSchedule({ ...input, base: selected }));
    const replay = createStateCreditCalculator({ federalData: year.federal })({ ...input, base: selected, schedule });
    assert.equal(covered(replay).netIncomeTax, r.tax("state-income"));
  });

test("NJ college uses claimed dependents including ITIN holders", () => {
  const s = jersey([19, 21], [true, true]);
  const d = s.filingUnit.dependents[1];
  d.eitcQualifyingChild = false;
  d.eligibleSsn = false;
  d.januaryFirstBirthday = true;
  assert.equal(actual(s).income.stateReturn.bases[0].exemptions, 6000);
  d.otherDependentCreditEligible = false;
  assert.equal(actual(s).income.stateReturn.bases[0].exemptions, 3500);
});
